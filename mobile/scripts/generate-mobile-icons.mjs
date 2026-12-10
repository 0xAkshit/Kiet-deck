import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const assetsDir = path.join(__dirname, '..', 'assets');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0;
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function roundedRectSdf(px, py, cx, cy, halfW, halfH, r) {
  const qx = Math.abs(px - cx) - (halfW - r);
  const qy = Math.abs(py - cy) - (halfH - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function renderSolidPng(size, r, g, b, a = 255) {
  const buf = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const idx = i * 4;
    buf[idx] = r;
    buf[idx + 1] = g;
    buf[idx + 2] = b;
    buf[idx + 3] = a;
  }
  return encodePng(size, size, buf);
}

function renderEmblem(size, options = {}) {
  const {
    transparentOuter = false,
    pillScale = 0.72,
    glyphScale = 0.72,
    pillRadiusRatio = 0.24,
    monochrome = false,
  } = options;

  const buf = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  const pillHalf = (size * pillScale) / 2;
  const pillRadius = size * pillRadiusRatio;
  const u = size * glyphScale;
  const strokeW = u * 0.048;

  const segs = [
    [-0.24, -0.20, -0.24, 0.20],
    [-0.24, 0.03, -0.04, -0.20],
    [-0.15, -0.07, -0.03, 0.20],
    [0.10, 0.22, 0.24, -0.22],
  ];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const idx = (y * size + x) * 4;

      let r = 0;
      let g = 0;
      let b = 0;
      let a = transparentOuter ? 0 : 255;

      const dPill = roundedRectSdf(px, py, cx, cy, pillHalf, pillHalf, pillRadius);
      if (dPill < 1.2) {
        const t = Math.max(0, Math.min(1, (0.6 - dPill) / 1.2));
        if (monochrome) {
          r = 255;
          g = 255;
          b = 255;
          a = Math.round(t * 255);
        } else {
          const grad = (px / size) * 0.5 + (py / size) * 0.5;
          const pr = Math.round(255 - grad * 28);
          const pg = Math.round(115 - grad * 36);
          const pb = Math.round(28 - grad * 16);
          r = pr;
          g = pg;
          b = pb;
          a = transparentOuter ? Math.round(t * 255) : 255;
        }
      }

      let minD = Infinity;
      for (const [x1, y1, x2, y2] of segs) {
        const d = distToSegment(px, py, cx + x1 * u, cy + y1 * u, cx + x2 * u, cy + y2 * u);
        if (d < minD) minD = d;
      }

      if (minD < strokeW + 1.2) {
        const gt = Math.max(0, Math.min(1, (strokeW + 0.6 - minD) / 1.2));
        if (monochrome) {
          a = Math.round(a * (1 - gt));
        } else {
          r = Math.round(r * (1 - gt) + 255 * gt);
          g = Math.round(g * (1 - gt) + 255 * gt);
          b = Math.round(b * (1 - gt) + 255 * gt);
          a = Math.max(a, Math.round(gt * 255));
        }
      }

      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = a;
    }
  }

  return encodePng(size, size, buf);
}

fs.mkdirSync(assetsDir, { recursive: true });
fs.writeFileSync(
  path.join(assetsDir, 'icon.png'),
  renderEmblem(512, { transparentOuter: false, pillScale: 0.78, glyphScale: 0.78, pillRadiusRatio: 0.22 })
);
fs.writeFileSync(
  path.join(assetsDir, 'splash-icon.png'),
  renderEmblem(512, { transparentOuter: true, pillScale: 0.66, glyphScale: 0.66, pillRadiusRatio: 0.18 })
);
fs.writeFileSync(
  path.join(assetsDir, 'android-icon-foreground.png'),
  renderEmblem(512, { transparentOuter: true, pillScale: 0.56, glyphScale: 0.56, pillRadiusRatio: 0.16 })
);
fs.writeFileSync(path.join(assetsDir, 'android-icon-background.png'), renderSolidPng(512, 0, 0, 0, 255));
fs.writeFileSync(
  path.join(assetsDir, 'android-icon-monochrome.png'),
  renderEmblem(512, { transparentOuter: true, pillScale: 0.56, glyphScale: 0.56, pillRadiusRatio: 0.16, monochrome: true })
);

console.log('Generated branded AMOLED K/ icons in', assetsDir);
