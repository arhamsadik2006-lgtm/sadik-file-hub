import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Download, Link2, X } from 'lucide-react';
import AssetThumbnail, { formatStyle } from './AssetThumbnail.jsx';
import { FormatTag } from './FileCard.jsx';
import { LensGlass } from './LiquidGlassFilters.jsx';
import { directLink, downloadUrl, formatBytes, formatCount, useDialog } from '../lib/utils.js';

export default function ShareModal({ file, onClose, onCopy, onDownload }) {
  const dialogRef = useRef(null);
  const [copied, setCopied] = useState(false);
  useDialog(dialogRef, onClose);

  const link = directLink(file.id);
  const inInstagram = /Instagram/i.test(navigator.userAgent);
  const details = [
    ['Size', formatBytes(file.size)],
    ['Opens in', formatStyle(file.format).app],
    ['Version', file.version || '1.0'],
    ['Downloads', formatCount(file.downloads)]
  ];

  const handleCopy = async () => {
    const success = await onCopy(file);
    if (!success) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto overscroll-contain">
      <motion.div
        className="fixed inset-0 bg-[#eceef3]/55 backdrop-blur-[4px]"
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
          aria-labelledby="share-title"
          radius={34}
          edge={16}
          strength={74}
          className="pointer-events-auto w-full max-w-[880px] bg-white/45 p-3"
          initial={{ opacity: 0, y: 60, scale: 0.92, rotateX: 12 }}
          animate={{ opacity: 1, y: 0, scale: 1, rotateX: 0 }}
          exit={{ opacity: 0, y: 34, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 210, damping: 24 }}
          style={{ transformPerspective: 1200 }}
        >
          <button type="button" onClick={onClose} aria-label="Close" className="liquid-glass-pill icon-btn !absolute right-5 top-5 z-10">
            <X size={20} />
          </button>
          <div className="grid gap-5 md:grid-cols-[1.05fr_1fr]">
            <div className="aspect-[4/3] overflow-hidden rounded-[24px] md:aspect-auto md:min-h-[430px]">
              <AssetThumbnail file={file} />
            </div>
            <div className="flex min-w-0 flex-col px-2 pb-3 md:py-5 md:pr-5">
              <div className="pr-14">
                <FormatTag format={file.format} className="-rotate-3" />
              </div>
              <h2 id="share-title" className="mt-5 text-balance text-[2rem] font-semibold leading-[1.02] tracking-[-0.05em]">
                {file.title}
              </h2>
              <p className="mt-2 text-ink/70">{file.folder}</p>
              {file.description && <p className="mt-4 leading-relaxed text-ink/80">{file.description}</p>}

              <dl className="mt-5 grid grid-cols-2 gap-x-5 border-t border-ink/10">
                {details.map(([label, value]) => (
                  <div key={label} className="flex items-baseline justify-between gap-2 border-b border-ink/10 py-2.5 text-sm">
                    <dt className="text-ink/70">{label}</dt>
                    <dd className="text-right font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>

              <div className="mt-auto pt-6">
                <a href={downloadUrl(file.id)} download onClick={() => onDownload(file)} className="btn-ink w-full !min-h-[54px] text-lg">
                  <Download size={20} strokeWidth={2.3} />
                  Download {file.format}
                </a>
                <div className="mt-2.5 flex gap-2">
                  <input
                    readOnly
                    value={link}
                    onFocus={(event) => event.target.select()}
                    aria-label="Direct link"
                    className="field min-w-0 flex-1 font-mono !text-[13px]"
                  />
                  <button type="button" onClick={handleCopy} className="liquid-glass-pill btn-clear flex-none">
                    {copied ? <Check size={18} /> : <Link2 size={18} />}
                    {copied ? 'Copied' : 'Copy link'}
                  </button>
                </div>
                {inInstagram && (
                  <p className="mt-3 text-sm text-ink/75">
                    If the download doesn't start, open this page in your browser from Instagram's menu.
                  </p>
                )}
              </div>
            </div>
          </div>
        </LensGlass>
      </div>
    </div>
  );
}
