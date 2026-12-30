import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, MotionConfig, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { ArrowDown, Box, Check, Clapperboard, Folder, Gem, LayoutGrid, List, Lock, Package, Search, Upload, X } from 'lucide-react';
import AdminDashboard from './components/AdminDashboard.jsx';
import AssetThumbnail, { formatStyle } from './components/AssetThumbnail.jsx';
import FileCard from './components/FileCard.jsx';
import LiquidGlassFilters, { detectRefraction, LensGlass } from './components/LiquidGlassFilters.jsx';
import ShareModal from './components/ShareModal.jsx';
import { copyText, directLink, FOLDERS, FORMATS, formatCount, registerStaticDownloads } from './lib/utils.js';

const LiquidGlassScene = lazy(() => import('./components/LiquidGlassScene.jsx'));

const FOLDER_ICONS = {
  '3D Scenes': Box,
  'After Effects': Clapperboard,
  'Shaders & Glass': Gem,
  'Product Rigs': Package
};

const wait = (milliseconds) => new Promise((resolve) => window.setTimeout(resolve, milliseconds));

function WordReveal({ text, delay = 0, inView = false }) {
  const visible = { opacity: 1, y: 0, filter: 'blur(0px)' };
  return text.split(' ').map((word, index) => (
    <span key={`${word}-${index}`}>
      <motion.span
        className="inline-block"
        initial={{ opacity: 0, y: 22, filter: 'blur(12px)' }}
        {...(inView ? { whileInView: visible, viewport: { once: true, amount: 0.6 } } : { animate: visible })}
        transition={{ duration: 0.75, delay: delay + index * 0.085, ease: [0.22, 1, 0.36, 1] }}
      >
        {word}
      </motion.span>{' '}
    </span>
  ));
}

function DockItem({ mouseX, icon: Icon, label, active = false, onClick }) {
  const ref = useRef(null);
  const distance = useTransform(mouseX, (value) => {
    const rect = ref.current?.getBoundingClientRect();
    return rect ? value - (rect.left + rect.width / 2) : 9999;
  });
  const target = useTransform(distance, [-105, 0, 105], [1, 1.36, 1]);
  const scale = useSpring(target, { stiffness: 320, damping: 24, mass: 0.5 });
  const y = useTransform(scale, [1, 1.36], [0, -9]);

  return (
    <motion.button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      style={{ scale, y }}
      className={`group relative grid h-11 w-11 flex-none place-items-center rounded-[15px] transition-colors sm:h-12 sm:w-12 ${
        active
          ? 'bg-ink text-lime shadow-[inset_0_1px_0_rgba(255,255,255,0.5),0_8px_16px_-8px_rgba(0,0,0,0.6)]'
          : 'bg-white/70 text-ink shadow-[inset_0_1px_0_#fff,0_4px_10px_-5px_rgba(30,33,56,0.4)]'
      }`}
    >
      <Icon size={20} strokeWidth={1.9} />
      <span className="pointer-events-none absolute -top-8 whitespace-nowrap rounded-full bg-ink px-2.5 py-1 text-[11px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
        {label}
      </span>
    </motion.button>
  );
}

function BottomDock({ folder, onFolder, onSearch, onAdmin }) {
  const mouseX = useMotionValue(-9999);
  return (
    <motion.nav
      aria-label="Folders"
      className="fixed inset-x-0 bottom-[max(14px,env(safe-area-inset-bottom))] z-40 mx-auto w-max max-w-[calc(100vw-16px)]"
      initial={{ y: 110 }}
      animate={{ y: 0 }}
      exit={{ y: 110 }}
      transition={{ type: 'spring', stiffness: 240, damping: 25 }}
    >
      <LensGlass
        radius={24}
        edge={11}
        strength={52}
        className="flex items-center gap-1.5 bg-white/30 p-2"
        onPointerMove={(event) => {
          if (event.pointerType === 'mouse') mouseX.set(event.clientX);
        }}
        onPointerLeave={() => mouseX.set(-9999)}
      >
        <DockItem mouseX={mouseX} icon={LayoutGrid} label="All files" active={!folder} onClick={() => onFolder('')} />
        {FOLDERS.map((name) => (
          <DockItem key={name} mouseX={mouseX} icon={FOLDER_ICONS[name]} label={name} active={folder === name} onClick={() => onFolder(name)} />
        ))}
        <span aria-hidden="true" className="mx-0.5 h-7 w-px bg-ink/20" />
        <DockItem mouseX={mouseX} icon={Search} label="Search" onClick={onSearch} />
        <span className="hidden sm:block">
          <DockItem mouseX={mouseX} icon={Upload} label="Upload" onClick={onAdmin} />
        </span>
      </LensGlass>
    </motion.nav>
  );
}

function FolderTile({ name, files, active, onClick }) {
  const Icon = FOLDER_ICONS[name] || Folder;
  const previews = files.slice(0, 3);
  const poses = ['left-[7%] -rotate-[9deg] group-hover:-translate-y-3', 'left-[29%] rotate-[2deg] group-hover:-translate-y-5', 'left-[50%] rotate-[10deg] group-hover:-translate-y-3'];
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className="group relative block h-[184px] w-full text-left sm:h-[212px]">
      {previews.map((file, index) => (
        <span
          key={file.id}
          className={`absolute top-3 h-[108px] w-[42%] overflow-hidden rounded-[17px] shadow-[0_12px_22px_-12px_rgba(20,22,44,0.65)] transition-transform duration-500 ease-out sm:h-[126px] ${poses[index]}`}
        >
          <AssetThumbnail file={file} interactive={false} />
        </span>
      ))}
      <span
        className={`liquid-glass !absolute inset-x-0 bottom-0 flex h-[112px] flex-col justify-between rounded-[24px] p-4 sm:h-[126px] ${
          active ? 'bg-lime/75' : 'bg-white/25'
        }`}
      >
        <Icon size={21} strokeWidth={1.9} />
        <span>
          <span className="block text-[1.05rem] font-semibold leading-tight tracking-[-0.035em] sm:text-lg">{name}</span>
          <span className="text-sm text-ink/80">{files.length} {files.length === 1 ? 'file' : 'files'}</span>
        </span>
      </span>
    </button>
  );
}

function Toasts({ items }) {
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-[84px] z-[60] flex flex-col items-center gap-2 px-4">
      <AnimatePresence>
        {items.map((toast) => (
          <motion.div
            key={toast.id}
            className={`flex max-w-full items-center gap-2.5 rounded-full px-5 py-3 font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_18px_34px_-16px_rgba(0,0,0,0.65)] ${
              toast.type === 'error' ? 'bg-crimson' : 'bg-ink'
            }`}
            initial={{ opacity: 0, y: -24, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -14, scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 330, damping: 25 }}
          >
            {toast.type === 'error' ? <X size={18} /> : <Check size={18} className="text-lime" />}
            <span className="min-w-0 truncate">{toast.message}</span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  const [files, setFiles] = useState([]);
  const [status, setStatus] = useState('loading');
  const [folder, setFolder] = useState('');
  const [format, setFormat] = useState('');
  const [query, setQuery] = useState('');
  const [view, setView] = useState('grid');
  const [activeFile, setActiveFile] = useState(null);
  const [adminOpen, setAdminOpen] = useState(false);
  const [dockVisible, setDockVisible] = useState(false);
  const [webgl, setWebgl] = useState(true);
  const [toasts, setToasts] = useState([]);
  const searchRef = useRef(null);
  const toastId = useRef(0);

  const notify = useCallback((message, type = 'success') => {
    toastId.current += 1;
    const id = toastId.current;
    setToasts((items) => [...items.slice(-2), { id, message, type }]);
    window.setTimeout(() => setToasts((items) => items.filter((item) => item.id !== id)), 2800);
  }, []);

  const loadFiles = useCallback(async () => {
    try {
      const response = await fetch('/api/files');
      const ct = response.headers.get('content-type') || '';
      if (response.ok && ct.includes('application/json')) {
        const data = await response.json();
        setFiles(data.files || data);
        setStatus('ready');
        return;
      }
    } catch {
      // Fall back to static GitHub Pages manifest
    }
    try {
      const staticRes = await fetch('./files.json');
      if (!staticRes.ok) throw new Error('Manifest unavailable');
      const staticData = await staticRes.json();
      const list = Array.isArray(staticData) ? staticData : staticData.files || [];
      const active = list.filter((f) => f.available !== false);
      registerStaticDownloads(active);
      setFiles(active);
      setStatus('ready');
      return;
    } catch {
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('refract', detectRefraction());
    loadFiles();
  }, [loadFiles]);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('file');
    if (!id) return undefined;
    let cancelled = false;
    const openLinkedFile = async () => {
      try {
        const response = await fetch(`/api/files/${encodeURIComponent(id)}`);
        const ct = response.headers.get('content-type') || '';
        if (response.ok && ct.includes('application/json')) {
          const data = await response.json();
          if (!cancelled) setActiveFile(data.file);
          return;
        }
      } catch {
        // Fall back to static GitHub Pages manifest
      }
      try {
        const staticRes = await fetch('./files.json');
        if (staticRes.ok) {
          const staticData = await staticRes.json();
          const list = Array.isArray(staticData) ? staticData : staticData.files || [];
          const found = list.find((f) => f.id === id && f.available !== false);
          if (found) {
            registerStaticDownloads(list);
            if (!cancelled) setActiveFile(found);
            return;
          }
        }
      } catch {
        // ignore
      }
      if (!cancelled) {
        notify('That file is no longer available', 'error');
        window.history.replaceState(null, '', window.location.pathname);
      }
    };
    openLinkedFile();
    return () => {
      cancelled = true;
    };
  }, [notify]);

  useEffect(() => {
    const update = () => setDockVisible(window.scrollY > window.innerHeight * 0.42);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);

  const openFile = useCallback((file) => {
    setActiveFile(file);
    window.history.replaceState(null, '', `${window.location.pathname}?file=${encodeURIComponent(file.id)}`);
  }, []);

  const closeFile = useCallback(() => {
    setActiveFile(null);
    window.history.replaceState(null, '', window.location.pathname);
  }, []);

  const copyLink = useCallback(async (file) => {
    const success = await copyText(directLink(file.id));
    notify(success ? 'Link copied' : 'Copying was blocked. Open the file and copy its link.', success ? 'success' : 'error');
    return success;
  }, [notify]);

  const trackDownload = useCallback((file) => {
    const increment = (item) => (item.id === file.id ? { ...item, downloads: item.downloads + 1 } : item);
    setFiles((items) => items.map(increment));
    setActiveFile((item) => (item ? increment(item) : item));
    notify(`Downloading ${file.title}`);
  }, [notify]);

  const scrollToFiles = useCallback(() => {
    document.getElementById('files')?.scrollIntoView({ block: 'start' });
  }, []);

  const chooseFolder = useCallback((name) => {
    setFolder(name);
    scrollToFiles();
  }, [scrollToFiles]);

  const focusSearch = useCallback(() => {
    searchRef.current?.focus({ preventScroll: true });
    searchRef.current?.scrollIntoView({ block: 'center' });
  }, []);

  const clearFilters = () => {
    setFolder('');
    setFormat('');
    setQuery('');
  };

  const visibleFiles = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return files.filter((file) => {
      if (folder && file.folder !== folder) return false;
      if (format && file.format !== format) return false;
      if (!needle) return true;
      return [file.title, file.description, file.folder, file.format, ...(file.tags || [])].join(' ').toLowerCase().includes(needle);
    });
  }, [files, folder, format, query]);

  const availableFormats = useMemo(() => {
    const present = new Set(files.map((file) => file.format));
    return [...FORMATS.filter((item) => present.has(item)), ...[...present].filter((item) => !FORMATS.includes(item))];
  }, [files]);

  const totalDownloads = files.reduce((sum, file) => sum + file.downloads, 0);
  const newest = files[0];
  const filtered = Boolean(folder || format || query.trim());

  return (
    <MotionConfig reducedMotion="user">
      <LiquidGlassFilters />
      {webgl ? (
        <Suspense fallback={null}>
          <LiquidGlassScene onUnavailable={() => setWebgl(false)} />
        </Suspense>
      ) : (
        <div aria-hidden="true" className="fixed inset-0 z-0 bg-gradient-to-br from-white via-paper to-mist" />
      )}

      <header className="pointer-events-none fixed inset-x-0 top-0 z-40 px-3 pt-3 sm:px-6 sm:pt-5">
        <div className="mx-auto flex max-w-[1320px] items-center justify-between">
          <a href="#top" className="pointer-events-auto rounded-full" aria-label="SADIK, back to top">
            <LensGlass radius={26} edge={10} strength={44} className="flex h-[52px] items-center bg-white/45 px-6">
              <span className="font-display text-xl font-extrabold tracking-[-0.04em]">SADIK</span>
            </LensGlass>
          </a>
          <nav aria-label="Main" className="pointer-events-auto">
            <LensGlass radius={26} edge={10} strength={44} className="flex h-[52px] items-center gap-1 bg-white/45 px-1.5">
              <a href="#files" className="grid h-10 place-items-center rounded-full px-4 font-semibold tracking-[-0.02em] transition-colors hover:bg-white/80">
                Files
              </a>
              <button
                type="button"
                onClick={() => setAdminOpen(true)}
                className="flex h-10 items-center gap-2 rounded-full bg-ink px-4 font-semibold tracking-[-0.02em] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.45)]"
              >
                <Lock size={15} strokeWidth={2.3} />
                Admin
              </button>
            </LensGlass>
          </nav>
        </div>
      </header>

      <main id="top" className="relative z-10">
        <section className="mx-auto flex min-h-[100svh] max-w-[1320px] flex-col px-5 pb-7 sm:px-8">
          <div className="grid h-[52svh] flex-none place-items-center pt-16 md:h-[57svh]">
            {!webgl && (
              <span aria-hidden="true" className="font-display text-[23vw] font-extrabold leading-none tracking-[-0.07em] md:text-[17vw]">
                SADIK
              </span>
            )}
          </div>
          <div className="grid items-end gap-6 md:grid-cols-[1.35fr_1fr] md:gap-12">
            <h1 className="text-balance text-[clamp(2.45rem,4.7vw,4.7rem)] font-medium leading-[0.98] tracking-[-0.06em]">
              <span className="sr-only">SADIK: </span>
              <WordReveal text="The project files behind the renders." delay={0.45} />
            </h1>
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 0.95, ease: [0.22, 1, 0.36, 1] }}
            >
              <p className="max-w-[46ch] text-[1.05rem] leading-relaxed text-ink/80">
                Blender scenes, After Effects projects, meshes and rigs. Pick a file and download it, no account needed.
              </p>
              <div className="mt-5 flex flex-wrap gap-2.5">
                <a href="#files" className="btn-ink">
                  Browse files
                  <ArrowDown size={18} strokeWidth={2.3} />
                </a>
                {newest && (
                  <button type="button" onClick={() => openFile(newest)} className="liquid-glass-pill btn-clear">
                    See the newest file
                  </button>
                )}
              </div>
            </motion.div>
          </div>
          <dl className="mt-auto grid grid-cols-3 pt-8 text-sm sm:text-base">
            <div className="border-t border-ink/20 pt-3">
              <dd className="text-xl font-semibold tracking-[-0.045em] sm:text-2xl">{status === 'ready' ? formatCount(files.length) : '–'}</dd>
              <dt className="text-ink/75">Files</dt>
            </div>
            <div className="border-t border-ink/20 pt-3">
              <dd className="text-xl font-semibold tracking-[-0.045em] sm:text-2xl">{status === 'ready' ? formatCount(totalDownloads) : '–'}</dd>
              <dt className="text-ink/75">Downloads</dt>
            </div>
            <div className="border-t border-ink/20 pt-3">
              <dd className="flex items-center gap-2 text-xl font-semibold tracking-[-0.045em] sm:text-2xl">
                <span className={`h-2.5 w-2.5 rounded-full ${status === 'ready' ? 'bg-[#1f9d59]' : status === 'error' ? 'bg-crimson' : 'bg-ink/35'}`} />
                {status === 'ready' ? 'Live' : status === 'error' ? 'Offline' : 'Checking'}
              </dd>
              <dt className="text-ink/75">Direct links</dt>
            </div>
          </dl>
        </section>

        <section id="files" aria-labelledby="files-title" className="mx-auto max-w-[1320px] scroll-mt-20 px-4 pb-36 pt-20 sm:px-8 sm:pt-28">
          <h2 id="files-title" className="text-[clamp(2.4rem,5.4vw,4.8rem)] font-medium leading-none tracking-[-0.06em]">
            <WordReveal text="Open a folder." inView />
          </h2>

          <div className="mt-9 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
            {FOLDERS.map((name) => (
              <FolderTile
                key={name}
                name={name}
                files={files.filter((file) => file.folder === name)}
                active={folder === name}
                onClick={() => setFolder((current) => (current === name ? '' : name))}
              />
            ))}
          </div>

          <LensGlass radius={28} edge={12} strength={50} className="mt-8 flex flex-wrap items-center gap-2 bg-white/35 p-2 lg:flex-nowrap">
            <label className="relative min-w-0 flex-1 basis-[230px]">
              <span className="sr-only">Search files</span>
              <Search size={19} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink/70" />
              <input
                ref={searchRef}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search files or tags"
                className="field !rounded-[20px] !pl-12"
              />
            </label>
            <div className="flex flex-none rounded-[20px] bg-white/55 p-1 shadow-[inset_0_1px_3px_rgba(30,33,56,0.14)] lg:order-3" role="group" aria-label="View">
              {[['grid', LayoutGrid, 'Grid view'], ['list', List, 'List view']].map(([value, Icon, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-label={label}
                  aria-pressed={view === value}
                  onClick={() => setView(value)}
                  className="relative grid h-[38px] w-11 place-items-center rounded-2xl"
                >
                  {view === value && (
                    <motion.span
                      layoutId="view-toggle"
                      className="absolute inset-0 rounded-2xl bg-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.45)]"
                      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    />
                  )}
                  <Icon size={18} className={`relative ${view === value ? 'text-white' : 'text-ink'}`} />
                </button>
              ))}
            </div>
            <div className="no-scrollbar flex w-full gap-1 overflow-x-auto lg:order-2 lg:w-auto" role="group" aria-label="File format">
              {['', ...availableFormats].map((item) => {
                const selected = format === item;
                return (
                  <button
                    key={item || 'all'}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setFormat(item)}
                    className={`flex h-11 flex-none items-center gap-2 rounded-[18px] px-3.5 text-sm font-semibold transition-colors ${
                      selected ? 'bg-ink text-white' : 'hover:bg-white/75'
                    } ${item ? 'font-mono tracking-tight' : ''}`}
                  >
                    {item && <span className="h-2.5 w-2.5 rounded-full ring-1 ring-white/60" style={{ backgroundColor: formatStyle(item).color }} />}
                    {item || 'All formats'}
                  </button>
                );
              })}
            </div>
          </LensGlass>

          <div className="mb-7 mt-9 flex min-h-[44px] items-center justify-between gap-4">
            <p aria-live="polite" className="text-lg font-semibold tracking-[-0.03em]">
              {status === 'ready' && `${folder || 'All files'}, ${visibleFiles.length} ${visibleFiles.length === 1 ? 'result' : 'results'}`}
              {status === 'loading' && 'Loading files'}
            </p>
            {filtered && (
              <button type="button" onClick={clearFilters} className="liquid-glass-pill btn-clear !min-h-[44px]">
                <X size={16} />
                Clear filters
              </button>
            )}
          </div>

          {status === 'error' && (
            <div className="liquid-glass-card p-8 sm:p-12">
              <h3 className="text-3xl font-semibold tracking-[-0.05em]">The file server isn't responding</h3>
              <p className="mt-2 max-w-[55ch] text-ink/75">Your files are safe. Check that the server is running, then try again.</p>
              <button
                type="button"
                className="btn-ink mt-6"
                onClick={() => {
                  setStatus('loading');
                  loadFiles();
                }}
              >
                Try again
              </button>
            </div>
          )}

          {status === 'ready' && visibleFiles.length === 0 && (
            <div className="liquid-glass-card p-8 sm:p-12">
              <h3 className="text-3xl font-semibold tracking-[-0.05em]">{filtered ? 'No matching files' : 'No files yet'}</h3>
              <p className="mt-2 text-ink/75">
                {filtered ? 'Try a different word, folder or format.' : 'Sign in to the admin dashboard to upload the first one.'}
              </p>
            </div>
          )}

          {status === 'ready' && visibleFiles.length > 0 && (
            <div
              key={`${view}-${folder}-${format}`}
              className={view === 'grid' ? 'grid gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4' : 'grid gap-3'}
            >
              {visibleFiles.map((file, index) => (
                <FileCard
                  key={file.id}
                  file={file}
                  view={view}
                  index={index}
                  onOpen={openFile}
                  onCopy={copyLink}
                  onDownload={trackDownload}
                />
              ))}
            </div>
          )}
        </section>
      </main>

      <AnimatePresence>
        {dockVisible && !activeFile && !adminOpen && (
          <BottomDock key="dock" folder={folder} onFolder={chooseFolder} onSearch={focusSearch} onAdmin={() => setAdminOpen(true)} />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {activeFile && (
          <ShareModal key="share" file={activeFile} onClose={closeFile} onCopy={copyLink} onDownload={trackDownload} />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {adminOpen && (
          <AdminDashboard key="admin" onClose={() => setAdminOpen(false)} onChanged={loadFiles} onCopy={copyLink} notify={notify} />
        )}
      </AnimatePresence>
      <Toasts items={toasts} />
    </MotionConfig>
  );
}
