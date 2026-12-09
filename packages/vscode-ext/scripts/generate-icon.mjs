/**
 * Deterministic 128x128 RGBA PNG Icon Generator for JLJ ShipFuse (`media/icon.png`)
 * Uses pure Node `node:zlib` (IHDR + IDAT + IEND with IEEE CRC32). Zero external dependencies.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const WIDTH = 128;
const HEIGHT = 128;

// Precompute IEEE 802.3 CRC32 lookup table
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);

  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);

  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function mixRgb(c1, c2, t) {
  const k = clamp01(t);
  return [lerp(c1[0], c2[0], k), lerp(c1[1], c2[1], k), lerp(c1[2], c2[2], k)];
}

function blendPixel(buf, idx, r, g, b, alpha) {
  const a = clamp01(alpha);
  if (a <= 0) return;
  const inv = 1 - a;
  const oldA = buf[idx + 3] / 255;
  const outA = a + oldA * inv;
  if (outA <= 0) return;

  buf[idx] = Math.round((r * a + buf[idx] * oldA * inv) / outA);
  buf[idx + 1] = Math.round((g * a + buf[idx + 1] * oldA * inv) / outA);
  buf[idx + 2] = Math.round((b * a + buf[idx + 2] * oldA * inv) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

/** Signed distance to a rounded rectangle centered at (cx, cy) */
function sdRoundedBox(px, py, cx, cy, halfW, halfH, radius) {
  const dx = Math.abs(px - cx) - (halfW - radius);
  const dy = Math.abs(py - cy) - (halfH - radius);
  const ox = Math.max(dx, 0);
  const oy = Math.max(dy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(dx, dy), 0) - radius;
}

/** Point-in-polygon test + minimum edge distance for crisp anti-aliased vector shapes */
function polygonSdf(px, py, pts) {
  let inside = false;
  let minDistSq = Infinity;

  for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];

    const intersect = (yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;

    const vx = xj - xi;
    const vy = yj - yi;
    const wx = px - xi;
    const wy = py - yi;
    const lenSq = vx * vx + vy * vy;
    const t = lenSq > 0 ? clamp01((wx * vx + wy * vy) / lenSq) : 0;
    const dx = px - (xi + t * vx);
    const dy = py - (yi + t * vy);
    const dSq = dx * dx + dy * dy;
    if (dSq < minDistSq) minDistSq = dSq;
  }

  const dist = Math.sqrt(minDistSq);
  return inside ? -dist : dist;
}

function segmentDist(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const lenSq = vx * vx + vy * vy;
  const t = lenSq > 0 ? clamp01(((px - x1) * vx + (py - y1) * vy) / lenSq) : 0;
  return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
}

export function renderIconRgba() {
  const rgba = Buffer.alloc(WIDTH * HEIGHT * 4);

  const obsidianTop = [15, 23, 42];     // #0F172A
  const obsidianBot = [10, 15, 30];     // deep slate-obsidian
  const slateBorder = [51, 65, 85];     // #334155
  const emerald = [16, 185, 129];       // #10B981
  const amber = [245, 158, 11];         // #F59E0B
  const gold = [251, 191, 36];          // #FBBF24

  // Shield / circuit-breaker inner frame polygon
  const boltPoly = [
    [68, 25],
    [40, 68],
    [61, 68],
    [53, 103],
    [88, 57],
    [66, 57]
  ];

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const px = x + 0.5;
      const py = y + 0.5;
      const idx = (y * WIDTH + x) * 4;

      // 1. Rounded obsidian squircle (#0F172A) with subtle #334155 border
      const outerDist = sdRoundedBox(px, py, 64, 64, 58, 58, 26);
      const outerAlpha = clamp01(0.5 - outerDist);
      if (outerAlpha <= 0) continue;

      const bgColor = mixRgb(obsidianTop, obsidianBot, y / HEIGHT);
      // Subtle radial glow behind center emblem
      const distCenter = Math.hypot(px - 64, py - 64);
      const glow = Math.exp(-(distCenter * distCenter) / (2 * 30 * 30)) * 0.22;
      const glowColor = mixRgb(bgColor, emerald, glow);
      blendPixel(rgba, idx, glowColor[0], glowColor[1], glowColor[2], outerAlpha);

      // Border ring (3px inside outer edge)
      const borderBand = clamp01(0.5 - Math.abs(outerDist + 2.5) + 1.1);
      if (borderBand > 0) {
        blendPixel(rgba, idx, slateBorder[0], slateBorder[1], slateBorder[2], borderBand * outerAlpha);
      }

      // 2. Subtle circuit-breaker ring (emerald + slate)
      const ringDist = Math.abs(distCenter - 43) - 1.25;
      // Leave small gaps on top/bottom for breaker terminal pads
      const inGap = Math.abs(px - 64) < 10 && Math.abs(py - 64) > 34;
      if (!inGap) {
        const ringAlpha = clamp01(0.5 - ringDist) * 0.55;
        if (ringAlpha > 0) {
          blendPixel(rgba, idx, emerald[0], emerald[1], emerald[2], ringAlpha);
        }
      }

      // Horizontal circuit trace bars on left & right
      const leftBar = segmentDist(px, py, 16, 64, 29, 64) - 2.0;
      const rightBar = segmentDist(px, py, 99, 64, 112, 64) - 2.0;
      const barAlpha = Math.max(clamp01(0.5 - leftBar), clamp01(0.5 - rightBar)) * 0.85;
      if (barAlpha > 0) {
        blendPixel(rgba, idx, emerald[0], emerald[1], emerald[2], barAlpha);
      }

      // Terminal dots at circuit trace ends
      const leftDot = Math.hypot(px - 31, py - 64) - 3.2;
      const rightDot = Math.hypot(px - 97, py - 64) - 3.2;
      const dotAlpha = Math.max(clamp01(0.5 - leftDot), clamp01(0.5 - rightDot));
      if (dotAlpha > 0) {
        blendPixel(rgba, idx, gold[0], gold[1], gold[2], dotAlpha);
      }

      // 3. Luminous amber-to-emerald lightning-fuse bolt in center
      const boltDist = polygonSdf(px, py, boltPoly);
      if (boltDist < 4) {
        // Soft amber halo
        const haloAlpha = clamp01((4 - Math.max(boltDist, 0)) / 4) * 0.25;
        if (haloAlpha > 0) {
          blendPixel(rgba, idx, amber[0], amber[1], amber[2], haloAlpha);
        }
      }
      const boltAlpha = clamp01(0.5 - boltDist);
      if (boltAlpha > 0) {
        const gradT = clamp01((py - 25) / 78);
        const boltColor = gradT < 0.55 ? mixRgb(gold, amber, gradT / 0.55) : mixRgb(amber, emerald, (gradT - 0.55) / 0.45);
        blendPixel(rgba, idx, boltColor[0], boltColor[1], boltColor[2], boltAlpha);
      }
    }
  }

  return rgba;
}

export function encodePngRgba(width, height, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type 0 (None)
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

export function generateIconPng(outputPath) {
  const dir = path.dirname(outputPath);
  fs.mkdirSync(dir, { recursive: true });
  const rgba = renderIconRgba();
  const png = encodePngRgba(WIDTH, HEIGHT, rgba);
  fs.writeFileSync(outputPath, png);
  return png;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const outPath = path.resolve(__dirname, '../media/icon.png');
  const buf = generateIconPng(outPath);
  console.log(`Generated ${outPath} (${buf.length} bytes, ${WIDTH}x${HEIGHT} RGBA PNG)`);
}
