import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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

function renderIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const s = size;
  const scale = maskable ? 0.68 : 0.88;
  const half = (s * scale) / 2;
  const radius = s * (maskable ? 0.0 : 0.22);
  const cx = s / 2;
  const cy = s / 2;

  const uScale = s * scale;
  const strokeW = uScale * 0.044;
  const segs = [
    [-0.25, -0.21, -0.25, 0.21],
    [-0.25, 0.03, -0.05, -0.21],
    [-0.16, -0.07, -0.04, 0.21],
    [0.10, 0.23, 0.25, -0.23],
  ];

  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const idx = (y * s + x) * 4;

      let bgAlpha = 1;
      if (!maskable) {
        const dBg = roundedRectSdf(px, py, cx, cy, half, half, radius);
        bgAlpha = Math.max(0, Math.min(1, 0.5 - dBg));
      }

      let minDist = Infinity;
      for (const [ax, ay, bx, by] of segs) {
        const d = distToSegment(
          px,
          py,
          cx + ax * uScale,
          cy + ay * uScale,
          cx + bx * uScale,
          cy + by * uScale
        );
        if (d < minDist) minDist = d;
      }
      const fgAlpha = Math.max(0, Math.min(1, strokeW + 0.6 - minDist));

      const tGrad = Math.max(0, Math.min(1, py / s));
      const bgR = 234 - tGrad * 18;
      const bgG = 88 - tGrad * 14;
      const bgB = 12;

      buf[idx] = Math.round(bgR * (1 - fgAlpha) + 255 * fgAlpha);
      buf[idx + 1] = Math.round(bgG * (1 - fgAlpha) + 255 * fgAlpha);
      buf[idx + 2] = Math.round(bgB * (1 - fgAlpha) + 255 * fgAlpha);
      buf[idx + 3] = Math.round(bgAlpha * 255);
    }
  }
  return encodePng(s, s, buf);
}

const outDir = path.join(__dirname, '..', 'public');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'icon-192.png'), renderIcon(192, false));
fs.writeFileSync(path.join(outDir, 'icon-512.png'), renderIcon(512, false));
fs.writeFileSync(path.join(outDir, 'icon-maskable-512.png'), renderIcon(512, true));
console.log('Generated PWA PNG icons in', outDir);
