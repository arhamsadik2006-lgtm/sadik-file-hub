import { useEffect, useRef } from 'react';

export const FOLDERS = ['3D Scenes', 'After Effects', 'Shaders & Glass', 'Product Rigs'];
export const FORMATS = ['.blend', '.aep', '.obj', '.fbx', '.c4d', '.mp4', '.zip'];

export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  const units = ['KB', 'MB', 'GB'];
  let size = value / 1024;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }
  return `${size >= 100 ? Math.round(size) : size.toFixed(1)} ${units[unit]}`;
}

export function formatCount(value) {
  return new Intl.NumberFormat('en-US').format(Number(value) || 0);
}

export function directLink(id) {
  return `${window.location.origin}${window.location.pathname}?file=${encodeURIComponent(id)}`;
}

const staticDownloads = new Map();
export function registerStaticDownloads(files) {
  staticDownloads.clear();
  for (const file of files || []) {
    if (file?.id && file?.storedName) {
      staticDownloads.set(file.id, file.downloadUrl || `./downloads/${encodeURIComponent(file.storedName)}`);
    }
  }
}

export function downloadUrl(id) {
  if (staticDownloads.has(id)) return staticDownloads.get(id);
  return `/api/files/${encodeURIComponent(id)}/download`;
}

export function seedFrom(text) {
  let hash = 2166136261;
  const source = String(text || 'sadik');
  for (let i = 0; i < source.length; i += 1) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Some in-app browsers block the Clipboard API, so continue to the fallback.
    }
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.top = '0';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  area.setSelectionRange(0, text.length);
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  area.remove();
  return copied;
}

export function useDialog(ref, onClose) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const selector = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex="0"]';
    const first = ref.current?.querySelector(selector);
    first?.focus({ preventScroll: true });

    const onKey = (event) => {
      if (event.key === 'Escape') {
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab' || !ref.current) return;
      const items = [...ref.current.querySelectorAll(selector)].filter((item) => item.offsetParent !== null);
      if (!items.length) return;
      const start = items[0];
      const end = items[items.length - 1];
      if (event.shiftKey && document.activeElement === start) {
        event.preventDefault();
        end.focus();
      } else if (!event.shiftKey && document.activeElement === end) {
        event.preventDefault();
        start.focus();
      }
    };

    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    };
  }, [ref]);
}
