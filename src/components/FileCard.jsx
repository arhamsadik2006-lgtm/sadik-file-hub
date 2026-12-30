import { useState } from 'react';
import { Check, Download, Link2 } from 'lucide-react';
import AssetThumbnail, { formatStyle } from './AssetThumbnail.jsx';
import { GlassCard } from './LiquidGlassFilters.jsx';
import { downloadUrl, formatBytes, formatCount } from '../lib/utils.js';

export function FormatTag({ format, className = '' }) {
  const style = formatStyle(format);
  return (
    <span className={`tag-bubble ${className}`} style={{ backgroundColor: style.tag, color: style.text }}>
      {format}
    </span>
  );
}

function CopyButton({ file, onCopy }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const success = await onCopy(file);
    if (!success) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="liquid-glass-pill icon-btn"
      aria-label={`Copy direct link to ${file.title}`}
      title="Copy direct link"
    >
      {copied ? <Check size={19} strokeWidth={2.4} /> : <Link2 size={19} strokeWidth={2.1} />}
    </button>
  );
}

export default function FileCard({ file, view, index, onOpen, onCopy, onDownload }) {
  const entrance = {
    initial: { opacity: 0, y: 34, scale: 0.97 },
    animate: { opacity: 1, y: 0, scale: 1 },
    transition: { type: 'spring', stiffness: 150, damping: 21, delay: Math.min(index * 0.045, 0.32) }
  };

  if (view === 'list') {
    return (
      <GlassCard tilt={1.4} className="flex flex-wrap items-center gap-3 p-2.5 sm:flex-nowrap sm:gap-5 sm:pr-4" {...entrance}>
        <button
          type="button"
          onClick={() => onOpen(file)}
          className="h-[72px] w-[92px] flex-none overflow-hidden rounded-[19px]"
          aria-label={`Preview ${file.title}`}
        >
          <AssetThumbnail file={file} />
        </button>
        <div className="min-w-0 flex-1">
          <button type="button" onClick={() => onOpen(file)} className="block max-w-full truncate text-left text-lg font-semibold tracking-[-0.035em]">
            {file.title}
          </button>
          <p className="truncate text-sm text-ink/70">
            {file.folder}, {formatBytes(file.size)}
          </p>
          <p className="text-sm text-ink/70 lg:hidden">{formatCount(file.downloads)} downloads</p>
        </div>
        <FormatTag format={file.format} className="hidden -rotate-3 sm:inline-block" />
        <p className="hidden w-36 text-right text-sm text-ink/70 lg:block">
          <span className="font-semibold text-ink">{formatCount(file.downloads)}</span> downloads
        </p>
        <div className="flex w-full gap-2 sm:w-auto">
          <a href={downloadUrl(file.id)} download onClick={() => onDownload(file)} className="btn-ink flex-1 sm:flex-none">
            <Download size={18} strokeWidth={2.3} />
            Download
          </a>
          <CopyButton file={file} onCopy={onCopy} />
        </div>
      </GlassCard>
    );
  }

  return (
    <GlassCard className="flex flex-col p-2.5" {...entrance}>
      <FormatTag format={file.format} className={`!absolute -top-3 left-5 z-[3] ${index % 2 ? 'rotate-3' : '-rotate-3'}`} />
      <button
        type="button"
        onClick={() => onOpen(file)}
        className="block aspect-[4/3] w-full overflow-hidden rounded-[20px] shadow-[0_10px_24px_-14px_rgba(20,22,44,0.6)]"
        aria-label={`Preview ${file.title}`}
      >
        <AssetThumbnail file={file} />
      </button>
      <div className="flex flex-1 flex-col px-2 pb-1 pt-4">
        <h3 className="text-[1.2rem] font-semibold leading-tight tracking-[-0.04em]">
          <button type="button" onClick={() => onOpen(file)} className="text-left">
            {file.title}
          </button>
        </h3>
        <p className="mt-1 text-sm text-ink/70">{file.folder}</p>
        <dl className="mt-4 flex items-baseline justify-between text-sm">
          <div className="flex gap-1.5">
            <dt className="sr-only">File size</dt>
            <dd className="font-mono text-[0.82rem] font-medium tracking-tight">{formatBytes(file.size)}</dd>
          </div>
          <div className="flex gap-1.5">
            <dd className="font-semibold">{formatCount(file.downloads)}</dd>
            <dt className="text-ink/70">downloads</dt>
          </div>
        </dl>
        <div className="mt-4 flex gap-2">
          <a href={downloadUrl(file.id)} download onClick={() => onDownload(file)} className="btn-ink min-w-0 flex-1">
            <Download size={18} strokeWidth={2.3} />
            Download
          </a>
          <CopyButton file={file} onCopy={onCopy} />
        </div>
      </div>
    </GlassCard>
  );
}
