import express from 'express';
import cors from 'cors';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(ROOT, 'uploads');
const DIST_DIR = path.join(ROOT, 'dist');
const DB_PATH = path.join(DATA_DIR, 'files.json');
const PORT = Number(process.env.PORT) || 3001;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'sadik3d';
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024;
const SESSION_MS = 12 * 60 * 60 * 1000;
const MB = 1024 * 1024;

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

/* ------------------------------------------------------------------ */
/* Sample file generation                                              */
/* ------------------------------------------------------------------ */

function buildObj(name, nu, nv, surface) {
  const lines = [`# ${name}`, '# Sample mesh from the SADIK file hub', `o ${name.replace(/\s+/g, '_')}`];
  for (let i = 0; i < nu; i += 1) {
    for (let j = 0; j < nv; j += 1) {
      const [x, y, z] = surface(i / nu, j / nv);
      lines.push(`v ${x.toFixed(5)} ${y.toFixed(5)} ${z.toFixed(5)}`);
    }
  }
  const index = (i, j) => (i % nu) * nv + (j % nv) + 1;
  for (let i = 0; i < nu; i += 1) {
    for (let j = 0; j < nv; j += 1) {
      lines.push(`f ${index(i, j)} ${index(i + 1, j)} ${index(i + 1, j + 1)} ${index(i, j + 1)}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

function knotPoint(u) {
  const a = u * Math.PI * 4;
  const q = (3 / 2) * a;
  const r = 2 + Math.cos(q);
  return [r * Math.cos(a) * 0.5, r * Math.sin(a) * 0.5, Math.sin(q) * 0.5];
}

function normalize(v) {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return v.map((n) => n / length);
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function knotSurface(u, v) {
  const p1 = knotPoint(u);
  const p2 = knotPoint(u + 0.001);
  const tangent = p2.map((n, i) => n - p1[i]);
  const sum = p2.map((n, i) => n + p1[i]);
  const binormal = normalize(cross(tangent, sum));
  const normal = normalize(cross(binormal, tangent));
  const angle = v * Math.PI * 2;
  const cx = -0.24 * Math.cos(angle);
  const cy = 0.24 * Math.sin(angle);
  return p1.map((n, i) => n + cx * normal[i] + cy * binormal[i]);
}

function boulderSurface(u, v) {
  const theta = u * Math.PI * 2;
  const tube = v * Math.PI * 2;
  const bump = 0.08 * Math.sin(theta * 5 + tube * 3) + 0.05 * Math.sin(theta * 11 - tube * 4);
  const r = 0.62 + bump;
  return [(0.7 + r * Math.cos(tube)) * Math.cos(theta), r * Math.sin(tube) * 0.8, (0.7 + r * Math.cos(tube)) * Math.sin(theta)];
}

function writeSample(file) {
  const target = path.join(UPLOAD_DIR, file.storedName);
  if (file.format === '.obj') {
    const contents = file.id === 'liquid-knot'
      ? buildObj(file.title, 420, 56, knotSurface)
      : buildObj(file.title, 260, 72, boulderSurface);
    fs.writeFileSync(target, contents);
  } else {
    const note = [
      'SADIK FILE HUB: SAMPLE PLACEHOLDER',
      `Title: ${file.title}`,
      `Format: ${file.format}`,
      'This file exists to test downloads. Replace it with a real project from the admin dashboard.',
      ''
    ].join('\n');
    fs.writeFileSync(target, note);
    fs.truncateSync(target, file.sampleBytes);
  }
  return fs.statSync(target).size;
}

const SEEDS = [
  {
    id: 'glass-torus', title: 'Twisted Glass Torus', folder: 'Shaders & Glass', format: '.blend', version: '2.1', downloads: 3184, sampleBytes: Math.round(8.4 * MB),
    description: 'Cycles glass setup with a dispersion node group, three light rigs and the looping twist animation.', tags: ['glass', 'cycles', 'loop'], day: 3
  },
  {
    id: 'courtyard-5pm', title: 'Courtyard at 5pm', folder: '3D Scenes', format: '.blend', version: '1.3', downloads: 1926, sampleBytes: Math.round(14.7 * MB),
    description: 'Full courtyard environment with late sun, scattered foliage and camera moves already keyed.', tags: ['environment', 'lighting'], day: 9
  },
  {
    id: 'kinetic-type', title: 'Kinetic Type Pack', folder: 'After Effects', format: '.aep', version: '3.0', downloads: 4412, sampleBytes: Math.round(5.6 * MB),
    description: 'Twelve word-by-word text animations. Every timing control sits on one null layer.', tags: ['typography', 'text', 'presets'], day: 1
  },
  {
    id: 'liquid-knot', title: 'Liquid Knot Mesh', folder: 'Shaders & Glass', format: '.obj', version: '1.0', downloads: 872, sampleBytes: 0,
    description: 'Clean quad torus knot with even edge flow, ready for refraction tests in any renderer.', tags: ['mesh', 'quads', 'refraction'], day: 14
  },
  {
    id: 'perfume-rig', title: 'Perfume Bottle Rig', folder: 'Product Rigs', format: '.c4d', version: '1.8', downloads: 1547, sampleBytes: Math.round(11.2 * MB),
    description: 'Bottle, cap and liquid with fill-level controls plus a softbox stage for product shots.', tags: ['product', 'studio', 'liquid'], day: 6
  },
  {
    id: 'sneaker-turntable', title: 'Sneaker Turntable Rig', folder: 'Product Rigs', format: '.fbx', version: '1.2', downloads: 2280, sampleBytes: Math.round(9.1 * MB),
    description: 'Turntable with lace bones and a 120-frame spin. Swap in your own shoe model.', tags: ['turntable', 'rig', 'footwear'], day: 11
  },
  {
    id: 'boulder-ring', title: 'Sculpted Boulder Ring', folder: '3D Scenes', format: '.obj', version: '1.1', downloads: 641, sampleBytes: 0,
    description: 'Displaced rock ring for portals, plinths and set dressing. Quads throughout.', tags: ['rock', 'set dressing'], day: 20
  },
  {
    id: 'social-transitions', title: 'Reel Transition Kit', folder: 'After Effects', format: '.aep', version: '2.4', downloads: 3675, sampleBytes: Math.round(7.3 * MB),
    description: 'Eighteen vertical transitions built for 1080 by 1920 reels, each on its own adjustment layer.', tags: ['reels', 'vertical', 'transitions'], day: 4
  }
];

function slug(text) {
  return String(text).trim().replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '') || 'file';
}

let files = [];

function loadDatabase() {
  if (fs.existsSync(DB_PATH)) {
    files = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
    for (const file of files) {
      if (file.sample && !fs.existsSync(path.join(UPLOAD_DIR, file.storedName))) {
        file.size = writeSample(file);
      }
    }
  } else {
    files = SEEDS.map(({ day, ...seed }) => {
      const date = new Date(Date.now() - day * 86400000).toISOString();
      const file = {
        ...seed,
        fileName: `SADIK_${slug(seed.title)}${seed.format}`,
        storedName: `${seed.id}${seed.format}`,
        available: true,
        sample: true,
        createdAt: date,
        updatedAt: date
      };
      file.size = writeSample(file);
      return file;
    });
  }
  fs.writeFileSync(DB_PATH, JSON.stringify(files, null, 2));
}

let writeQueue = Promise.resolve();
function saveDatabase() {
  writeQueue = writeQueue
    .catch(() => {})
    .then(async () => {
      const temporary = `${DB_PATH}.tmp`;
      await fs.promises.writeFile(temporary, JSON.stringify(files, null, 2));
      await fs.promises.rename(temporary, DB_PATH);
    });
  return writeQueue;
}

loadDatabase();

/* ------------------------------------------------------------------ */
/* Authentication                                                      */
/* ------------------------------------------------------------------ */

const sessions = new Map();
const loginAttempts = new Map();

function isAuthorized(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const expiry = sessions.get(token);
  if (!expiry) return false;
  if (expiry < Date.now()) {
    sessions.delete(token);
    return false;
  }
  return true;
}

function requireAdmin(req, res, next) {
  if (!isAuthorized(req)) {
    res.status(401).json({ error: 'Your admin session has ended. Sign in again.' });
    return;
  }
  next();
}

function passwordMatches(input) {
  const a = crypto.createHash('sha256').update(String(input)).digest();
  const b = crypto.createHash('sha256').update(ADMIN_PASSWORD).digest();
  return crypto.timingSafeEqual(a, b);
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function toPublic(file) {
  const { storedName, sample, sampleBytes, ...rest } = file;
  return rest;
}

function parseTags(value) {
  const list = Array.isArray(value) ? value : String(value || '').split(',');
  return list.map((tag) => String(tag).trim()).filter(Boolean).slice(0, 12);
}

function cleanFormat(value) {
  const format = String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10);
  return format ? `.${format}` : '';
}

function cleanText(value, max) {
  return String(value ?? '').trim().slice(0, max);
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, callback) => callback(null, UPLOAD_DIR),
    filename: (req, file, callback) => {
      const extension = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 12);
      req.newFileId = crypto.randomBytes(5).toString('hex');
      callback(null, `${req.newFileId}${extension}`);
    }
  }),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 }
});

/* ------------------------------------------------------------------ */
/* Routes                                                              */
/* ------------------------------------------------------------------ */

const app = express();
app.disable('x-powered-by');
app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.get('/api/files', (req, res) => {
  const { folder, format, q, includeDisabled } = req.query;
  const showDisabled = includeDisabled === '1' && isAuthorized(req);
  let result = files.filter((file) => file.available || showDisabled);
  if (folder) result = result.filter((file) => file.folder === String(folder));
  if (format) result = result.filter((file) => file.format === cleanFormat(format));
  if (q) {
    const needle = String(q).toLowerCase();
    result = result.filter((file) =>
      [file.title, file.description, file.folder, file.format, ...file.tags].join(' ').toLowerCase().includes(needle)
    );
  }
  result = [...result].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.set('Cache-Control', 'no-store').json({ files: result.map(toPublic) });
});

app.get('/api/files/:id', (req, res) => {
  const file = files.find((item) => item.id === req.params.id);
  if (!file || (!file.available && !isAuthorized(req))) {
    res.status(404).json({ error: 'This file is not available.' });
    return;
  }
  res.set('Cache-Control', 'no-store').json({ file: toPublic(file) });
});

app.get('/api/files/:id/download', (req, res, next) => {
  const file = files.find((item) => item.id === req.params.id);
  if (!file || (!file.available && !isAuthorized(req))) {
    res.status(404).json({ error: 'This file is not available.' });
    return;
  }
  const fullPath = path.join(UPLOAD_DIR, file.storedName);
  if (!fs.existsSync(fullPath)) {
    res.status(410).json({ error: 'The stored file is missing. Upload it again from the admin dashboard.' });
    return;
  }
  const range = req.headers.range;
  if (req.method === 'GET' && (!range || /^bytes=0-/.test(range))) {
    file.downloads += 1;
    saveDatabase().catch((error) => console.error('Could not save download count:', error));
  }
  res.set('Cache-Control', 'no-store');
  res.download(fullPath, file.fileName, (error) => {
    if (error && !res.headersSent) next(error);
  });
});

// Old-style upload paths go through the same availability check.
app.get('/uploads/:name', (req, res) => {
  const file = files.find((item) => item.storedName === req.params.name);
  if (!file) {
    res.status(404).json({ error: 'This file is not available.' });
    return;
  }
  res.redirect(`/api/files/${encodeURIComponent(file.id)}/download`);
});

app.post('/api/admin/login', (req, res) => {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const recent = (loginAttempts.get(key) || []).filter((time) => now - time < 10 * 60 * 1000);
  if (recent.length >= 8) {
    res.status(429).json({ error: 'Too many attempts. Wait ten minutes and try again.' });
    return;
  }
  if (!passwordMatches(req.body?.password || '')) {
    recent.push(now);
    loginAttempts.set(key, recent);
    res.status(401).json({ error: 'That password is not correct.' });
    return;
  }
  loginAttempts.delete(key);
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, now + SESSION_MS);
  res.json({ token, expiresAt: now + SESSION_MS });
});

app.post('/api/files', requireAdmin, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'Choose a file to upload.' });
      return;
    }
    const original = path.basename(Buffer.from(req.file.originalname, 'latin1').toString('utf8'));
    const extension = path.extname(original);
    const now = new Date().toISOString();
    const file = {
      id: req.newFileId,
      title: cleanText(req.body.title, 120) || path.basename(original, extension),
      folder: cleanText(req.body.folder, 60) || '3D Scenes',
      format: cleanFormat(req.body.format) || cleanFormat(extension) || '.zip',
      description: cleanText(req.body.description, 1000),
      version: cleanText(req.body.version, 20) || '1.0',
      tags: parseTags(req.body.tags),
      size: req.file.size,
      downloads: 0,
      available: req.body.available !== 'false',
      fileName: original,
      storedName: req.file.filename,
      createdAt: now,
      updatedAt: now
    };
    files.unshift(file);
    await saveDatabase();
    res.status(201).json({ file: toPublic(file) });
  } catch (error) {
    next(error);
  }
});

app.patch('/api/files/:id', requireAdmin, async (req, res, next) => {
  try {
    const file = files.find((item) => item.id === req.params.id);
    if (!file) {
      res.status(404).json({ error: 'This file no longer exists.' });
      return;
    }
    const body = req.body || {};
    if (body.title !== undefined) file.title = cleanText(body.title, 120) || file.title;
    if (body.folder !== undefined) file.folder = cleanText(body.folder, 60) || file.folder;
    if (body.format !== undefined) file.format = cleanFormat(body.format) || file.format;
    if (body.description !== undefined) file.description = cleanText(body.description, 1000);
    if (body.version !== undefined) file.version = cleanText(body.version, 20) || file.version;
    if (body.tags !== undefined) file.tags = parseTags(body.tags);
    if (typeof body.available === 'boolean') file.available = body.available;
    file.updatedAt = new Date().toISOString();
    await saveDatabase();
    res.json({ file: toPublic(file) });
  } catch (error) {
    next(error);
  }
});

app.delete('/api/files/:id', requireAdmin, async (req, res, next) => {
  try {
    const index = files.findIndex((item) => item.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'This file no longer exists.' });
      return;
    }
    const [removed] = files.splice(index, 1);
    await fs.promises.rm(path.join(UPLOAD_DIR, removed.storedName), { force: true });
    await saveDatabase();
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Unknown API route.' });
});

if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR, { maxAge: '1h' }));
  app.get('*', (req, res) => res.sendFile(path.join(DIST_DIR, 'index.html')));
}

app.use((error, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  if (error instanceof multer.MulterError) {
    const tooLarge = error.code === 'LIMIT_FILE_SIZE';
    res.status(tooLarge ? 413 : 400).json({ error: tooLarge ? 'Files can be up to 2 GB.' : error.message });
    return;
  }
  console.error(error);
  res.status(500).json({ error: 'The server could not finish that request.' });
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`SADIK file hub API: http://127.0.0.1:${PORT}`);
  if (!process.env.ADMIN_PASSWORD) {
    console.log('Using the default admin password. Set ADMIN_PASSWORD before going public.');
  }
});

// Node stops requests after five minutes by default, which would cut off large uploads.
server.requestTimeout = 0;
