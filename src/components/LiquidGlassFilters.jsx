import { forwardRef, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring } from 'framer-motion';

let refractionSupport;

// WebKit parses url() in backdrop-filter but does not draw it, so support is limited to desktop Chromium.
export function detectRefraction() {
  if (refractionSupport !== undefined) return refractionSupport;
  const agent = navigator.userAgent;
  const chromium = /Chrome\/|Chromium\//.test(agent) && !/Mobile|Android/.test(agent);
  refractionSupport = chromium && Boolean(window.CSS?.supports?.('backdrop-filter', 'url(#x) blur(1px)'));
  return refractionSupport;
}

export default function LiquidGlassFilters() {
  return (
    <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute', pointerEvents: 'none' }}>
      <defs>
        <filter id="liquid-refract" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.008 0.013" numOctaves="1" seed="7" result="noise" />
          <feGaussianBlur in="noise" stdDeviation="2" result="liquid" />
          <feDisplacementMap in="SourceGraphic" in2="liquid" scale="44" xChannelSelector="R" yChannelSelector="G" result="bent" />
          <feSpecularLighting in="liquid" surfaceScale="5" specularConstant="0.55" specularExponent="34" lightingColor="#ffffff" result="glint">
            <feDistantLight azimuth="235" elevation="58" />
          </feSpecularLighting>
          <feComposite in="bent" in2="glint" operator="arithmetic" k1="0" k2="1" k3="0.16" k4="0" />
        </filter>
        <filter id="liquid-soft" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.005 0.008" numOctaves="1" seed="21" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="58" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    </svg>
  );
}

// Red bends x and blue bends y. The neutral grey centre leaves the middle of the lens undistorted.
function buildLensMap(width, height, radius, edge) {
  const innerWidth = Math.max(1, width - edge * 2);
  const innerHeight = Math.max(1, height - edge * 2);
  const innerRadius = Math.max(2, radius - edge * 0.5);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <linearGradient id="r" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#000"/></linearGradient>
      <linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#00f"/><stop offset="1" stop-color="#000"/></linearGradient>
    </defs>
    <rect width="${width}" height="${height}" fill="#000"/>
    <rect width="${width}" height="${height}" fill="url(#r)"/>
    <rect width="${width}" height="${height}" fill="url(#b)" style="mix-blend-mode:screen"/>
    <rect x="${edge}" y="${edge}" width="${innerWidth}" height="${innerHeight}" rx="${innerRadius}" fill="rgb(128,128,128)" style="filter:blur(${edge * 0.6}px)"/>
  </svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const RED_ONLY = '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0';
const GREEN_ONLY = '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0';
const BLUE_ONLY = '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0';

/** Glass panel with a size-matched lens edge and slight chromatic dispersion. */
export const LensGlass = forwardRef(function LensGlass(
  { radius = 28, edge = 13, strength = 58, className = '', style, children, ...rest },
  forwardedRef
) {
  const localRef = useRef(null);
  const [size, setSize] = useState(null);
  const filterId = `lens-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const active = detectRefraction();

  const setRefs = useCallback(
    (node) => {
      localRef.current = node;
      if (typeof forwardedRef === 'function') forwardedRef(node);
      else if (forwardedRef) forwardedRef.current = node;
    },
    [forwardedRef]
  );

  useEffect(() => {
    const element = localRef.current;
    if (!active || !element) return undefined;
    const measure = () => {
      const w = element.offsetWidth;
      const h = element.offsetHeight;
      if (w && h) setSize((old) => (old && old.w === w && old.h === h ? old : { w, h }));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, [active]);

  const map = useMemo(
    () => (size ? buildLensMap(size.w, size.h, Math.min(radius, size.h / 2), edge) : null),
    [size, radius, edge]
  );

  const lensStyle = map
    ? { backdropFilter: `url(#${filterId}) blur(2.5px) saturate(1.6) brightness(1.08)` }
    : {};

  return (
    <motion.div ref={setRefs} className={`liquid-glass ${className}`} style={{ borderRadius: radius, ...lensStyle, ...style }} {...rest}>
      {map && (
        <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute', pointerEvents: 'none' }}>
          <defs>
            <filter id={filterId} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
              <feImage href={map} x="0" y="0" width={size.w} height={size.h} preserveAspectRatio="none" result="map" />
              <feDisplacementMap in="SourceGraphic" in2="map" scale={strength} xChannelSelector="R" yChannelSelector="B" result="d1" />
              <feColorMatrix in="d1" type="matrix" values={RED_ONLY} result="red" />
              <feDisplacementMap in="SourceGraphic" in2="map" scale={strength * 0.92} xChannelSelector="R" yChannelSelector="B" result="d2" />
              <feColorMatrix in="d2" type="matrix" values={GREEN_ONLY} result="green" />
              <feDisplacementMap in="SourceGraphic" in2="map" scale={strength * 0.84} xChannelSelector="R" yChannelSelector="B" result="d3" />
              <feColorMatrix in="d3" type="matrix" values={BLUE_ONLY} result="blue" />
              <feBlend in="red" in2="green" mode="screen" result="rg" />
              <feBlend in="rg" in2="blue" mode="screen" />
            </filter>
          </defs>
        </svg>
      )}
      {children}
    </motion.div>
  );
});

/** Glass card that tilts in 3D and moves its specular sheen with the cursor. */
export const GlassCard = forwardRef(function GlassCard({ tilt = 6, className = '', style, children, ...rest }, ref) {
  const targetX = useMotionValue(0);
  const targetY = useMotionValue(0);
  const rotateX = useSpring(targetX, { stiffness: 190, damping: 20 });
  const rotateY = useSpring(targetY, { stiffness: 190, damping: 20 });

  const handleMove = (event) => {
    if (event.pointerType !== 'mouse') return;
    const element = event.currentTarget;
    const rect = element.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    targetX.set((0.5 - y) * tilt * 2);
    targetY.set((x - 0.5) * tilt * 2);
    element.style.setProperty('--mx', `${x * 100}%`);
    element.style.setProperty('--my', `${y * 100}%`);
  };

  const handleLeave = () => {
    targetX.set(0);
    targetY.set(0);
  };

  return (
    <motion.div
      ref={ref}
      className={`liquid-glass-card ${className}`}
      style={{ rotateX, rotateY, transformPerspective: 950, ...style }}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      {...rest}
    >
      {children}
    </motion.div>
  );
});
