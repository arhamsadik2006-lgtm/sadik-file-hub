import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Link2, Lock, LogOut, Pencil, Trash2, Upload, X } from 'lucide-react';
import AssetThumbnail from './AssetThumbnail.jsx';
import { LensGlass } from './LiquidGlassFilters.jsx';
import { FOLDERS, FORMATS, formatBytes, formatCount, useDialog } from '../lib/utils.js';

const TOKEN_KEY = 'sadik-admin-token';
const MAX_BYTES = 2 * 1024 * 1024 * 1024;
const EMPTY_META = { title: '', folder: FOLDERS[0], format: '.blend', description: '', version: '1.0', tags: '' };

function readToken() {
  try {
    return sessionStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

function storeToken(token) {
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // The session still works in memory when storage is blocked.
  }
}

function MetaFields({ value, onChange, prefix }) {
  const set = (key) => (event) => onChange({ ...value, [key]: event.target.value });
  const formats = FORMATS.includes(value.format) ? FORMATS : [...FORMATS, value.format];
  const folders = FOLDERS.includes(value.folder) ? FOLDERS : [...FOLDERS, value.folder];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="sm:col-span-2" htmlFor={`${prefix}-title`}>
        <span className="mb-1.5 block text-sm font-medium">Title</span>
        <input id={`${prefix}-title`} className="field" value={value.title} onChange={set('title')} maxLength={120} required />
      </label>
      <label htmlFor={`${prefix}-folder`}>
        <span className="mb-1.5 block text-sm font-medium">Folder</span>
        <select id={`${prefix}-folder`} className="field" value={value.folder} onChange={set('folder')}>
          {folders.map((folder) => <option key={folder}>{folder}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label htmlFor={`${prefix}-format`}>
          <span className="mb-1.5 block text-sm font-medium">Format</span>
          <select id={`${prefix}-format`} className="field" value={value.format} onChange={set('format')}>
            {formats.map((format) => <option key={format}>{format}</option>)}
          </select>
        </label>
        <label htmlFor={`${prefix}-version`}>
          <span className="mb-1.5 block text-sm font-medium">Version</span>
          <input id={`${prefix}-version`} className="field" value={value.version} onChange={set('version')} maxLength={20} />
        </label>
      </div>
      <label className="sm:col-span-2" htmlFor={`${prefix}-description`}>
        <span className="mb-1.5 block text-sm font-medium">Description</span>
        <textarea id={`${prefix}-description`} className="field min-h-[88px] resize-y" value={value.description} onChange={set('description')} maxLength={1000} />
      </label>
      <label className="sm:col-span-2" htmlFor={`${prefix}-tags`}>
        <span className="mb-1.5 block text-sm font-medium">Tags, separated by commas</span>
        <input id={`${prefix}-tags`} className="field" value={value.tags} onChange={set('tags')} />
      </label>
    </div>
  );
}

function LoginForm({ onLogin }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not reach the server.');
      onLogin(data.token);
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mx-auto w-full max-w-sm px-3 pb-10 pt-6">
      <Lock size={30} strokeWidth={1.8} />
      <h2 id="admin-title" className="mt-5 text-4xl font-semibold tracking-[-0.055em]">Admin sign in</h2>
      <p className="mt-2 text-ink/75">Upload projects and choose which files people can download.</p>
      <label className="mt-7 block" htmlFor="admin-password">
        <span className="mb-1.5 block text-sm font-medium">Password</span>
        <input
          id="admin-password"
          type="password"
          autoComplete="current-password"
          className="field"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          aria-describedby="password-hint"
          required
        />
      </label>
      <p id="password-hint" className="mt-2 text-sm text-ink/70">
        The default is <code className="font-mono font-semibold text-ink">sadik3d</code>. Set <code className="font-mono">ADMIN_PASSWORD</code> on the server to change it.
      </p>
      {error && <p role="alert" className="mt-3 text-sm font-semibold text-crimson">{error}</p>}
      <button type="submit" disabled={busy} className="btn-ink mt-5 w-full">
        {busy ? 'Signing in' : 'Sign in'}
      </button>
    </form>
  );
}

function UploadPanel({ token, onUploaded, onExpired, notify }) {
  const inputRef = useRef(null);
  const requestRef = useRef(null);
  const [selected, setSelected] = useState(null);
  const [meta, setMeta] = useState(EMPTY_META);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => () => requestRef.current?.abort(), []);

  const choose = (file) => {
    if (!file || progress !== null) return;
    setError('');
    if (file.size > MAX_BYTES) {
      setError('That file is larger than 2 GB.');
      return;
    }
    const dot = file.name.lastIndexOf('.');
    const extension = dot > 0 ? file.name.slice(dot).toLowerCase() : '.zip';
    const name = dot > 0 ? file.name.slice(0, dot) : file.name;
    setSelected(file);
    setMeta({ ...EMPTY_META, title: name.replace(/[_-]+/g, ' ').trim(), format: extension });
  };

  const submit = (event) => {
    event.preventDefault();
    if (!selected) return;
    const body = new FormData();
    Object.entries(meta).forEach(([key, value]) => body.append(key, value));
    body.append('file', selected);

    const request = new XMLHttpRequest();
    requestRef.current = request;
    request.open('POST', '/api/files');
    request.setRequestHeader('Authorization', `Bearer ${token}`);
    request.upload.onprogress = (progressEvent) => {
      if (progressEvent.lengthComputable) setProgress(progressEvent.loaded / progressEvent.total);
    };
    request.onload = () => {
      requestRef.current = null;
      setProgress(null);
      let data = {};
      try {
        data = JSON.parse(request.responseText);
      } catch {
        data = {};
      }
      if (request.status === 201) {
        notify(`${data.file.title} is uploaded`);
        setSelected(null);
        setMeta(EMPTY_META);
        onUploaded();
      } else if (request.status === 401) {
        onExpired();
      } else {
        setError(data.error || 'The upload did not finish. Try again.');
      }
    };
    request.onerror = () => {
      requestRef.current = null;
      setProgress(null);
      setError('The connection dropped during the upload. Try again.');
    };
    request.onabort = () => {
      requestRef.current = null;
      setProgress(null);
    };
    setError('');
    setProgress(0);
    request.send(body);
  };

  const percent = Math.round((progress || 0) * 100);

  return (
    <section aria-labelledby="upload-heading">
      <h3 id="upload-heading" className="text-2xl font-semibold tracking-[-0.045em]">Upload a file</h3>
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          choose(event.dataTransfer.files?.[0]);
        }}
        className={`mt-4 grid place-items-center rounded-[26px] border-2 border-dashed px-5 py-9 text-center transition-colors ${
          dragging ? 'border-ink bg-lime' : 'border-ink/25 bg-white/40'
        }`}
      >
        <Upload size={28} strokeWidth={1.8} />
        <p className="mt-3 max-w-full break-words font-semibold">{selected ? selected.name : 'Drop a project file here'}</p>
        <p className="mt-1 text-sm text-ink/70">{selected ? formatBytes(selected.size) : 'Any format, up to 2 GB'}</p>
        <button type="button" disabled={progress !== null} onClick={() => inputRef.current?.click()} className="liquid-glass-pill btn-clear mt-4">
          {selected ? 'Choose another file' : 'Choose a file'}
        </button>
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          onChange={(event) => {
            choose(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
      </div>
      {error && <p role="alert" className="mt-3 text-sm font-semibold text-crimson">{error}</p>}

      {selected && (
        <form onSubmit={submit} className="mt-5">
          <MetaFields value={meta} onChange={setMeta} prefix="upload" />
          {progress !== null && (
            <div className="mt-5">
              <div className="mb-2 flex justify-between text-sm font-semibold">
                <span>{percent >= 100 ? 'Saving the file' : 'Uploading'}</span>
                <span className="font-mono">{percent}%</span>
              </div>
              <div
                role="progressbar"
                aria-label="Upload progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                className="h-4 overflow-hidden rounded-full bg-white/60 p-[3px] shadow-[inset_0_1px_3px_rgba(30,33,56,0.25)]"
              >
                <div
                  className="h-full w-full origin-left rounded-full bg-cobalt shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] transition-transform duration-150"
                  style={{ transform: `scaleX(${progress})` }}
                />
              </div>
            </div>
          )}
          <div className="mt-5 flex gap-2">
            <button type="submit" disabled={progress !== null} className="btn-ink flex-1">
              <Upload size={18} />
              Upload file
            </button>
            {progress !== null && (
              <button type="button" onClick={() => requestRef.current?.abort()} className="liquid-glass-pill btn-clear">
                Cancel
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}

function AdminRow({ file, request, onChanged, onCopy, notify }) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState(EMPTY_META);

  const run = async (action, message) => {
    setBusy(true);
    try {
      await action();
      notify(message);
      onChanged();
      return true;
    } catch (error) {
      notify(error.message, 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const patch = (body) =>
    request(`/api/files/${encodeURIComponent(file.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });

  const openEditor = () => {
    setDraft({
      title: file.title,
      folder: file.folder,
      format: file.format,
      description: file.description || '',
      version: file.version || '1.0',
      tags: (file.tags || []).join(', ')
    });
    setEditing((value) => !value);
  };

  const save = async (event) => {
    event.preventDefault();
    const saved = await run(() => patch(draft), 'Details saved');
    if (saved) setEditing(false);
  };

  return (
    <li className="border-b border-ink/10 py-3 last:border-0">
      <div className="flex flex-wrap items-center gap-3">
        <div className={`h-14 w-16 flex-none overflow-hidden rounded-2xl ${file.available ? '' : 'opacity-40 grayscale'}`}>
          <AssetThumbnail file={file} interactive={false} />
        </div>
        <div className="min-w-0 flex-1 basis-40">
          <p className="truncate font-semibold tracking-[-0.025em]">{file.title}</p>
          <p className="truncate text-sm text-ink/70">
            {file.format}, {formatBytes(file.size)}, {formatCount(file.downloads)} downloads
          </p>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            role="switch"
            aria-checked={file.available}
            aria-label={`Allow downloads of ${file.title}`}
            title={file.available ? 'Downloads on' : 'Downloads off'}
            disabled={busy}
            onClick={() => run(() => patch({ available: !file.available }), file.available ? 'Downloads turned off' : 'Downloads turned on')}
            className={`relative mr-1 h-8 w-14 flex-none rounded-full transition-colors ${file.available ? 'bg-ink' : 'bg-ink/25'} shadow-[inset_0_1px_3px_rgba(0,0,0,0.35)]`}
          >
            <span
              className={`absolute left-1 top-1 h-6 w-6 rounded-full shadow-md transition-transform ${
                file.available ? 'translate-x-6 bg-lime' : 'bg-white'
              }`}
            />
          </button>
          <button type="button" onClick={() => onCopy(file)} className="grid h-11 w-10 place-items-center rounded-xl hover:bg-white/70" aria-label={`Copy link to ${file.title}`}>
            <Link2 size={18} />
          </button>
          <button type="button" onClick={openEditor} aria-expanded={editing} className="grid h-11 w-10 place-items-center rounded-xl hover:bg-white/70" aria-label={`Edit ${file.title}`}>
            <Pencil size={17} />
          </button>
          <button type="button" onClick={() => setConfirming(true)} className="grid h-11 w-10 place-items-center rounded-xl text-crimson hover:bg-white/70" aria-label={`Delete ${file.title}`}>
            <Trash2 size={18} />
          </button>
        </div>
      </div>

      {confirming && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-white/65 p-3">
          <p className="mr-auto text-sm font-medium">Delete this file permanently? Its link will stop working.</p>
          <button type="button" onClick={() => setConfirming(false)} className="min-h-[44px] rounded-full px-4 font-semibold hover:bg-white">
            Keep file
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => request(`/api/files/${encodeURIComponent(file.id)}`, { method: 'DELETE' }), 'File deleted')}
            className="min-h-[44px] rounded-full bg-crimson px-4 font-semibold text-white disabled:opacity-50"
          >
            Delete file
          </button>
        </div>
      )}

      <AnimatePresence initial={false}>
        {editing && (
          <motion.form
            onSubmit={save}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="p-1 pt-4">
              <MetaFields value={draft} onChange={setDraft} prefix={`edit-${file.id}`} />
              <button type="submit" disabled={busy} className="btn-ink mt-4">Save details</button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </li>
  );
}

export default function AdminDashboard({ onClose, onChanged, onCopy, notify }) {
  const dialogRef = useRef(null);
  const [token, setToken] = useState(readToken);
  const [files, setFiles] = useState(null);
  const [error, setError] = useState('');
  useDialog(dialogRef, onClose);

  const updateToken = useCallback((next) => {
    storeToken(next);
    setToken(next);
    if (!next) setFiles(null);
  }, []);

  const expire = useCallback(() => {
    updateToken('');
    notify('Your session ended. Sign in again.', 'error');
  }, [notify, updateToken]);

  const request = useCallback(
    async (url, options = {}) => {
      const response = await fetch(url, {
        ...options,
        headers: { ...(options.headers || {}), Authorization: `Bearer ${token}` }
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 401) updateToken('');
      if (!response.ok) throw new Error(data.error || 'The server did not respond.');
      return data;
    },
    [token, updateToken]
  );

  const load = useCallback(async () => {
    setError('');
    try {
      // The public list ignores bad tokens, so confirm the session before showing the dashboard.
      const data = await request('/api/files?includeDisabled=1');
      setFiles(data.files);
    } catch (reason) {
      setError(reason.message);
    }
  }, [request]);

  useEffect(() => {
    if (token) load();
  }, [token, load]);

  const changed = () => {
    load();
    onChanged();
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto overscroll-contain">
      <motion.div
        className="fixed inset-0 bg-[#eceef3]/60 backdrop-blur-[5px]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <div className="pointer-events-none relative grid min-h-full place-items-center px-3 py-6 sm:p-8">
        <LensGlass
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-title"
          radius={34}
          edge={16}
          strength={72}
          className={`pointer-events-auto w-full bg-white/50 p-4 sm:p-7 ${token ? 'max-w-[1120px]' : 'max-w-[520px]'}`}
          initial={{ opacity: 0, y: 70, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 40, scale: 0.97 }}
          transition={{ type: 'spring', stiffness: 200, damping: 25 }}
        >
          <div className="flex items-center justify-end gap-2">
            {token && <h2 id="admin-title" className="mr-auto text-3xl font-semibold tracking-[-0.055em] sm:text-4xl">Manage files</h2>}
            {token && (
              <button type="button" onClick={() => updateToken('')} className="liquid-glass-pill btn-clear">
                <LogOut size={17} />
                <span className="hidden sm:inline">Sign out</span>
                <span className="sr-only sm:hidden">Sign out</span>
              </button>
            )}
            <button type="button" onClick={onClose} aria-label="Close admin" className="liquid-glass-pill icon-btn">
              <X size={20} />
            </button>
          </div>

          {!token ? (
            <LoginForm onLogin={updateToken} />
          ) : (
            <div className="mt-7 grid gap-10 lg:grid-cols-[0.86fr_1.14fr]">
              <UploadPanel token={token} onUploaded={changed} onExpired={expire} notify={notify} />
              <section aria-labelledby="files-heading" className="min-w-0">
                <h3 id="files-heading" className="text-2xl font-semibold tracking-[-0.045em]">Stored files</h3>
                {error && (
                  <p role="alert" className="mt-4 text-sm font-semibold text-crimson">
                    {error}{' '}
                    <button type="button" onClick={load} className="underline">Try again</button>
                  </p>
                )}
                {!files && !error && <p className="mt-4 text-ink/70">Loading files</p>}
                {files && files.length === 0 && <p className="mt-4 text-ink/70">Nothing stored yet. Upload your first project.</p>}
                {files && files.length > 0 && (
                  <ul className="mt-2">
                    {files.map((file) => (
                      <AdminRow key={file.id} file={file} request={request} onChanged={changed} onCopy={onCopy} notify={notify} />
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
        </LensGlass>
      </div>
    </div>
  );
}
