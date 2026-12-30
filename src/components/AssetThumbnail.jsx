import { useEffect, useRef } from 'react';
import { seedFrom } from '../lib/utils.js';

export const FORMAT_STYLES = {
  blend: { color: '#e06a17', tag: '#bd4d08', text: '#ffffff', app: 'Blender' },
  aep: { color: '#a21fe0', tag: '#9415d2', text: '#ffffff', app: 'After Effects' },
  obj: { color: '#2c7a50', tag: '#256c46', text: '#ffffff', app: 'Any 3D app' },
  fbx: { color: '#a3161f', tag: '#8f131b', text: '#ffffff', app: 'Any 3D app' },
  c4d: { color: '#1a16f0', tag: '#1a16f0', text: '#ffffff', app: 'Cinema 4D' },
  mp4: { color: '#f6b40d', tag: '#f6b40d', text: '#17171a', app: 'Video player' },
  zip: { color: '#17171a', tag: '#17171a', text: '#ffffff', app: 'Archive' }
};

export function formatKey(format) {
  return String(format || '').replace('.', '').toLowerCase();
}

export function formatStyle(format) {
  return FORMAT_STYLES[formatKey(format)] || FORMAT_STYLES.zip;
}

const TAU = Math.PI * 2;
const rgb = (c) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
const mixColor = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);

function background(ctx, w, h, from, to) {
  const gradient = ctx.createLinearGradient(0, 0, w * 0.6, h);
  gradient.addColorStop(0, from);
  gradient.addColorStop(1, to);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
}

function pill(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function glassBall(ctx, x, y, r) {
  const body = ctx.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.05, x, y, r);
  body.addColorStop(0, 'rgba(255,255,255,0.55)');
  body.addColorStop(0.45, 'rgba(255,255,255,0.08)');
  body.addColorStop(0.82, 'rgba(255,255,255,0.14)');
  body.addColorStop(0.95, 'rgba(255,255,255,0.82)');
  body.addColorStop(1, 'rgba(255,255,255,0.3)');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.ellipse(x - r * 0.38, y - r * 0.46, r * 0.2, r * 0.1, -0.7, 0, TAU);
  ctx.fill();
}

function createTorus(nu, nv, lobes) {
  const vertices = [];
  const faces = [];
  for (let i = 0; i < nu; i += 1) {
    const u = (i / nu) * TAU;
    const tube = 0.36 * (1 + 0.22 * Math.sin(u * lobes));
    for (let j = 0; j < nv; j += 1) {
      const v = (j / nv) * TAU + u;
      const r = 0.85 + tube * Math.cos(v);
      vertices.push([r * Math.cos(u), r * Math.sin(u), tube * Math.sin(v)]);
      const next = (i + 1) % nu;
      const side = (j + 1) % nv;
      faces.push([i * nv + j, next * nv + j, next * nv + side, i * nv + side]);
    }
  }
  return { vertices, faces };
}

function createIcosahedron() {
  const g = (1 + Math.sqrt(5)) / 2;
  const s = 1 / Math.hypot(1, g);
  const vertices = [
    [-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g],
    [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]
  ].map((vertex) => vertex.map((n) => n * s));
  const faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]
  ];
  return { vertices, faces };
}

const TORUSES = [createTorus(38, 12, 0), createTorus(38, 12, 3), createTorus(38, 12, 5)];
const ICOSAHEDRON = createIcosahedron();

function drawMesh(ctx, mesh, options) {
  const { x, y, scale, ax, ay, dark, light, edge, lineWidth } = options;
  const cx = Math.cos(ax);
  const sx = Math.sin(ax);
  const cy = Math.cos(ay);
  const sy = Math.sin(ay);
  const points = mesh.vertices.map(([vx, vy, vz]) => {
    const x1 = vx * cy + vz * sy;
    const z1 = -vx * sy + vz * cy;
    const y1 = vy * cx - z1 * sx;
    const z2 = vy * sx + z1 * cx;
    const k = 4 / (4 - z2);
    return { sx: x + x1 * k * scale, sy: y - y1 * k * scale, x: x1, y: y1, z: z2 };
  });
  const sorted = mesh.faces
    .map((face) => ({ face, z: face.reduce((sum, index) => sum + points[index].z, 0) / face.length }))
    .sort((a, b) => a.z - b.z);

  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = edge;
  for (const { face } of sorted) {
    const a = points[face[0]];
    const b = points[face[1]];
    const c = points[face[2]];
    const ux = b.x - a.x;
    const uy = b.y - a.y;
    const uz = b.z - a.z;
    const wx = c.x - a.x;
    const wy = c.y - a.y;
    const wz = c.z - a.z;
    let nx = uy * wz - uz * wy;
    let ny = uz * wx - ux * wz;
    let nz = ux * wy - uy * wx;
    const length = Math.hypot(nx, ny, nz) || 1;
    const flip = nz < 0 ? -1 : 1;
    nx = (nx / length) * flip;
    ny = (ny / length) * flip;
    nz = (nz / length) * flip;
    const lit = Math.max(0, nx * -0.45 + ny * 0.65 + nz * 0.61);
    ctx.fillStyle = rgb(mixColor(dark, light, Math.pow(lit, 1.35)));
    ctx.beginPath();
    face.forEach((index, i) => {
      if (i === 0) ctx.moveTo(points[index].sx, points[index].sy);
      else ctx.lineTo(points[index].sx, points[index].sy);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  return points;
}

function drawBlend(ctx, w, h, seed, t, px, py) {
  const s = Math.min(w, h);
  background(ctx, w, h, '#f28a35', '#cf5309');
  drawMesh(ctx, TORUSES[seed % TORUSES.length], {
    x: w * 0.5, y: h * 0.51, scale: s * 0.31,
    ax: 0.75 + py * 0.5, ay: t * 0.35 + px * 0.8,
    dark: [111, 32, 2], light: [255, 236, 205], edge: 'rgba(110,36,4,0.28)', lineWidth: Math.max(0.6, s * 0.0025)
  });
  glassBall(ctx, w * 0.5 + s * 0.42, h * 0.27, s * 0.12);
  glassBall(ctx, w * 0.5 - s * 0.43, h * 0.76, s * 0.075);
}

function drawAep(ctx, w, h, seed, t, px) {
  background(ctx, w, h, '#b832f0', '#7610c6');
  const left = w * 0.09;
  const width = w * 0.82;
  const rowHeight = h * 0.088;
  const colors = ['#e4ff67', '#ffffff', '#ff9ee8', '#6e35ff', '#ffffff'];
  for (let i = 0; i < 5; i += 1) {
    const y = h * 0.14 + i * rowHeight * 1.32;
    ctx.fillStyle = 'rgba(48,0,92,0.24)';
    pill(ctx, left, y, width, rowHeight, rowHeight);
    ctx.fill();
    const start = ((seed >> (i * 3)) % 8) / 20;
    const length = 0.28 + ((seed >> (i * 2 + 4)) % 7) / 22;
    const x = left + width * Math.min(start, 0.96 - length);
    ctx.fillStyle = colors[(i + seed) % colors.length];
    pill(ctx, x, y, width * length, rowHeight, rowHeight);
    ctx.fill();
    ctx.fillStyle = '#280049';
    for (const offset of [0.12, 0.88]) {
      const kx = x + width * length * offset;
      const ky = y + rowHeight / 2;
      const k = rowHeight * 0.22;
      ctx.beginPath();
      ctx.moveTo(kx, ky - k);
      ctx.lineTo(kx + k, ky);
      ctx.lineTo(kx, ky + k);
      ctx.lineTo(kx - k, ky);
      ctx.closePath();
      ctx.fill();
    }
  }
  const bars = 46;
  const barWidth = width / bars;
  for (let i = 0; i < bars; i += 1) {
    const value = Math.abs(Math.sin(i * 0.55 + seed) * Math.sin(i * 0.21 + t * 1.6)) * 0.88 + 0.12;
    const height = value * h * 0.17;
    ctx.fillStyle = 'rgba(255,255,255,0.86)';
    pill(ctx, left + i * barWidth + barWidth * 0.2, h * 0.83 - height / 2, barWidth * 0.55, height, barWidth);
    ctx.fill();
  }
  const progress = (0.42 + px * 0.25 + Math.sin(t * 0.5) * 0.12 + 1) % 1;
  const headX = left + width * progress;
  ctx.fillStyle = '#e4ff67';
  ctx.fillRect(headX - w * 0.004, h * 0.09, w * 0.008, h * 0.84);
  pill(ctx, headX - w * 0.022, h * 0.055, w * 0.044, h * 0.055, w * 0.012);
  ctx.fill();
}

function drawObj(ctx, w, h, seed, t, px, py) {
  const s = Math.min(w, h);
  background(ctx, w, h, '#3f9969', '#1e5c3a');
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = Math.max(0.7, s * 0.003);
  for (let i = 1; i < 5; i += 1) {
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, s * 0.14 * i, 0, TAU);
    ctx.stroke();
  }
  const points = drawMesh(ctx, ICOSAHEDRON, {
    x: w / 2, y: h / 2, scale: s * 0.35,
    ax: 0.35 + (seed % 7) * 0.1 + py * 0.5, ay: t * 0.4 + px * 0.9,
    dark: [10, 58, 34], light: [218, 255, 228], edge: 'rgba(255,255,255,0.86)', lineWidth: Math.max(1, s * 0.006)
  });
  for (const point of points) {
    if (point.z < -0.1) continue;
    ctx.fillStyle = '#e4ff67';
    ctx.beginPath();
    ctx.arc(point.sx, point.sy, s * 0.016, 0, TAU);
    ctx.fill();
  }
}

function drawFbx(ctx, w, h, seed, t, px) {
  const s = Math.min(w, h);
  background(ctx, w, h, '#bf2630', '#78090f');
  const horizon = h * 0.68;
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = Math.max(0.7, s * 0.003);
  for (let i = -9; i <= 9; i += 1) {
    ctx.beginPath();
    ctx.moveTo(w / 2 + i * w * 0.045, horizon);
    ctx.lineTo(w / 2 + i * w * 0.2, h);
    ctx.stroke();
  }
  for (let i = 0; i < 6; i += 1) {
    const y = horizon + (h - horizon) * Math.pow(i / 5, 1.8);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  const phase = t * 1.7 + (seed % 6);
  const at = (x, y) => [w / 2 + x * s, h * 0.5 + y * s];
  const limb = (from, angle, length) => [from[0] + Math.sin(angle) * length * s, from[1] + Math.cos(angle) * length * s];
  const swing = Math.sin(phase) * 0.55;
  const hip = at(0, 0.07);
  const chest = at(0.02 + px * 0.05, -0.15);
  const head = at(0.04 + px * 0.08, -0.32);
  const elbowA = limb(chest, -0.75 + swing, 0.17);
  const handA = limb(elbowA, 0.25 + swing, 0.17);
  const elbowB = limb(chest, 0.75 - swing, 0.17);
  const handB = limb(elbowB, 1.45 - swing, 0.17);
  const kneeA = limb(hip, 0.38 + swing * 0.8, 0.19);
  const footA = limb(kneeA, -0.12 + swing * 0.35, 0.2);
  const kneeB = limb(hip, -0.38 - swing * 0.8, 0.19);
  const footB = limb(kneeB, -0.5 - swing * 0.35, 0.2);
  const bones = [[hip, chest], [chest, head], [chest, elbowA], [elbowA, handA], [chest, elbowB], [elbowB, handB], [hip, kneeA], [kneeA, footA], [hip, kneeB], [kneeB, footB]];
  for (const [a, b] of bones) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const length = Math.hypot(dx, dy) || 1;
    const nx = (-dy / length) * s * 0.033;
    const ny = (dx / length) * s * 0.033;
    const mx = a[0] + dx * 0.22;
    const my = a[1] + dy * 0.22;
    ctx.fillStyle = '#fff4ef';
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(mx + nx, my + ny);
    ctx.lineTo(b[0], b[1]);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f2a9a0';
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(mx - nx, my - ny);
    ctx.lineTo(b[0], b[1]);
    ctx.closePath();
    ctx.fill();
  }
  for (const joint of [hip, chest, elbowA, handA, elbowB, handB, kneeA, footA, kneeB, footB]) {
    ctx.fillStyle = '#17171a';
    ctx.beginPath();
    ctx.arc(joint[0], joint[1], s * 0.021, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#e4ff67';
    ctx.beginPath();
    ctx.arc(joint[0], joint[1], s * 0.011, 0, TAU);
    ctx.fill();
  }
  glassBall(ctx, head[0], head[1] - s * 0.035, s * 0.085);
}

function drawC4d(ctx, w, h, seed, t, px, py) {
  const s = Math.min(w, h);
  background(ctx, w, h, '#2b36ff', '#0c06cf');
  const count = 46;
  const turns = 2.1 + (seed % 3) * 0.35;
  const balls = [];
  for (let i = 0; i < count; i += 1) {
    const u = i / (count - 1);
    const angle = u * TAU * turns * 0.75 + t * 0.5 + px;
    balls.push({
      x: w / 2 + Math.sin(angle) * s * 0.21,
      y: h * 0.2 + u * h * 0.6 + py * s * 0.03 * Math.cos(angle),
      z: Math.cos(angle),
      u
    });
  }
  balls.sort((a, b) => a.z - b.z);
  for (const ball of balls) {
    const r = s * (0.115 + ball.z * 0.018);
    const gradient = ctx.createRadialGradient(ball.x - r * 0.35, ball.y - r * 0.45, r * 0.05, ball.x, ball.y, r);
    const shade = mixColor([112, 183, 255], [255, 207, 232], ball.u);
    gradient.addColorStop(0, '#ffffff');
    gradient.addColorStop(0.42, rgb(mixColor(shade, [255, 255, 255], 0.55)));
    gradient.addColorStop(1, rgb(mixColor(shade, [28, 54, 230], ball.z < 0 ? 0.5 : 0.18)));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, r, 0, TAU);
    ctx.fill();
  }
}

function drawMp4(ctx, w, h, seed, t, px, py) {
  const s = Math.min(w, h);
  background(ctx, w, h, '#ffc832', '#eda000');
  const x = w * 0.5 + px * s * 0.03;
  const y = h * 0.5 - py * s * 0.03;
  for (let i = 8; i > 0; i -= 1) {
    ctx.fillStyle = i % 2 ? '#f8b911' : '#17171a';
    ctx.beginPath();
    ctx.arc(x + Math.sin(t + i * 0.4) * s * 0.012 * i, y, s * 0.065 * i, 0, TAU);
    ctx.fill();
  }
  glassBall(ctx, x, y, s * 0.17);
  ctx.fillStyle = '#17171a';
  ctx.beginPath();
  ctx.moveTo(x - s * 0.045, y - s * 0.07);
  ctx.lineTo(x + s * 0.075, y);
  ctx.lineTo(x - s * 0.045, y + s * 0.07);
  ctx.closePath();
  ctx.fill();
}

function drawZip(ctx, w, h, seed, t, px, py) {
  background(ctx, w, h, '#202026', '#0b0b0d');
  const step = Math.min(w, h) / 11;
  const columns = Math.ceil(w / step) + 1;
  const rows = Math.ceil(h / step) + 1;
  const focusX = w / 2 + px * w * 0.25;
  const focusY = h / 2 - py * h * 0.25;
  ctx.strokeStyle = 'rgba(255,255,255,0.13)';
  ctx.lineWidth = Math.max(0.5, step * 0.025);
  for (let i = 0; i < columns; i += 1) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step, h);
    ctx.stroke();
  }
  for (let j = 0; j < rows; j += 1) {
    ctx.beginPath();
    ctx.moveTo(0, j * step);
    ctx.lineTo(w, j * step);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < columns; i += 1) {
    for (let j = 0; j < rows; j += 1) {
      const x = i * step;
      const y = j * step;
      const distance = Math.hypot(x - focusX, y - focusY) / Math.min(w, h);
      const r = step * 0.55 * Math.max(0, 1 - distance * 1.9) * (0.86 + 0.14 * Math.sin(t * 2 + i + j));
      if (r < 0.4) continue;
      const inner = r * 0.28;
      ctx.beginPath();
      for (let k = 0; k < 8; k += 1) {
        const angle = (k / 8) * TAU;
        const radius = k % 2 ? inner : r;
        const vx = x + Math.cos(angle) * radius;
        const vy = y + Math.sin(angle) * radius;
        if (k === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.fill();
    }
  }
}

const PAINTERS = { blend: drawBlend, aep: drawAep, obj: drawObj, fbx: drawFbx, c4d: drawC4d, mp4: drawMp4, zip: drawZip };

export function drawAssetArt(ctx, w, h, format, seed = 1, t = 0, px = 0, py = 0) {
  const painter = PAINTERS[formatKey(format)] || drawZip;
  painter(ctx, w, h, seed, t, px, py);
}

export default function AssetThumbnail({ file, className = '', interactive = true }) {
  const canvasRef = useRef(null);
  const { id, format, title, thumbnailUrl } = file;

  useEffect(() => {
    if (thumbnailUrl) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    const seed = seedFrom(id || title);
    let width = 0;
    let height = 0;
    let ratio = 1;
    let time = (seed % 120) / 10;
    let last = 0;
    let frame = 0;
    let targetX = 0;
    let targetY = 0;
    let x = 0;
    let y = 0;

    const paint = () => {
      if (!width || !height) return;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      drawAssetArt(ctx, width, height, format, seed, time, x, y);
    };

    const resize = () => {
      ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      paint();
    };

    const tick = (now) => {
      const delta = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
      last = now;
      time += delta;
      x += (targetX - x) * 0.1;
      y += (targetY - y) * 0.1;
      paint();
      frame = requestAnimationFrame(tick);
    };

    const enter = (event) => {
      if (event.pointerType !== 'mouse' || frame) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      last = 0;
      frame = requestAnimationFrame(tick);
    };

    const move = (event) => {
      const rect = canvas.getBoundingClientRect();
      targetX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      targetY = 1 - ((event.clientY - rect.top) / rect.height) * 2;
    };

    const leave = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      targetX = 0;
      targetY = 0;
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    if (interactive) {
      canvas.addEventListener('pointerenter', enter);
      canvas.addEventListener('pointermove', move);
      canvas.addEventListener('pointerleave', leave);
    }
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener('pointerenter', enter);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerleave', leave);
    };
  }, [id, format, title, interactive, thumbnailUrl]);

  if (thumbnailUrl) {
    return (
      <img
        src={thumbnailUrl}
        alt={title || 'Project preview'}
        loading="lazy"
        className={`block h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105 ${className}`}
      />
    );
  }

  return <canvas ref={canvasRef} aria-hidden="true" className={`block h-full w-full ${className}`} />;
}
