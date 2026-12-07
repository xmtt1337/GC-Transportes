/**
 * Gera os ícones e a imagem de abertura a partir do monograma XM (mesmos polígonos
 * de src/ui/Brand.tsx). Sem dependências: rasteriza com suavização e grava PNG com zlib.
 *
 *   npm run icones
 *
 * Saída em assets/: icon.png, android-icon-foreground.png, android-icon-monochrome.png,
 * splash-icon.png, favicon.png (o fundo do ícone adaptável é a cor grafite, no app.config)
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'assets');

const GRAFITE = [0x11, 0x13, 0x15];
const VERDE = [0x3d, 0xd6, 0x8c];

// monograma XM, caixa 1095 × 575
const W = 1095;
const H = 575;
const X = [0, 0, 147, 0, 296, 196, 445, 0, 592, 0, 376, 290, 590, 575, 441, 575, 296, 384, 151, 575, 2, 575, 216, 290];
const M = [594, 82, 655, 82, 790, 274, 984, 0, 1095, 0, 1095, 575, 974, 575, 974, 227, 790, 485, 607, 227, 607, 527, 485, 369, 485, 227];
const POLYS = [X, M].map((flat) => {
  const pts = [];
  for (let i = 0; i < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
  return pts;
});

/** Cobertura (0..1) do monograma em cada pixel, com 4×4 amostras por pixel. */
function coverage(size, markWidth, offsetY = 0) {
  const S = 4;
  const scale = markWidth / W;
  const ox = (size - markWidth) / 2;
  const oy = (size - H * scale) / 2 + offsetY;
  const cov = new Float32Array(size * size);
  const edges = POLYS.map((p) => p.map((pt, i) => [pt, p[(i + 1) % p.length]]));
  for (let sy = 0; sy < size * S; sy++) {
    const y = (sy + 0.5) / S;
    const py = (y - oy) / scale; // em coordenadas da marca
    if (py < 0 || py > H) continue;
    const row = Math.floor(y);
    for (const poly of edges) {
      const xs = [];
      for (const [[x1, y1], [x2, y2]] of poly) {
        if (y1 === y2) continue;
        if ((py >= Math.min(y1, y2)) && (py < Math.max(y1, y2))) xs.push(x1 + ((py - y1) * (x2 - x1)) / (y2 - y1));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const a = ox + xs[k] * scale;
        const b = ox + xs[k + 1] * scale;
        for (let sx = Math.max(0, Math.ceil(a * S - 0.5)); sx < size * S && (sx + 0.5) / S < b; sx++) {
          cov[row * size + Math.floor(sx / S)] += 1 / (S * S);
        }
      }
    }
  }
  return cov;
}

function render(size, { bg, fg, markWidth, offsetY = 0 }) {
  const cov = coverage(size, markWidth, offsetY);
  const px = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const a = Math.min(1, cov[i]);
    let r, g, b, alpha;
    if (bg) {
      r = bg[0] + (fg[0] - bg[0]) * a;
      g = bg[1] + (fg[1] - bg[1]) * a;
      b = bg[2] + (fg[2] - bg[2]) * a;
      alpha = 255;
    } else {
      [r, g, b] = fg;
      alpha = a * 255;
    }
    px[i * 4] = Math.round(r);
    px[i * 4 + 1] = Math.round(g);
    px[i * 4 + 2] = Math.round(b);
    px[i * 4 + 3] = Math.round(alpha);
  }
  return png(size, size, px);
}

/* ---------- PNG ---------- */

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bits
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ---------- saída ---------- */

const files = {
  // ícone de loja / iOS: fundo grafite, XM verde ocupando ~54% da largura
  'icon.png': render(1024, { bg: GRAFITE, fg: VERDE, markWidth: 552 }),
  // ícone adaptável do Android: a área segura é o círculo central de 66%
  'android-icon-foreground.png': render(1024, { fg: VERDE, markWidth: 430 }),
  'android-icon-monochrome.png': render(1024, { fg: [255, 255, 255], markWidth: 430 }),
  // abertura: só a marca, centralizada (o app.config define 132 dp de largura)
  'splash-icon.png': render(512, { fg: VERDE, markWidth: 512 }),
  'favicon.png': render(48, { bg: GRAFITE, fg: VERDE, markWidth: 30 }),
};

fs.mkdirSync(OUT, { recursive: true });
for (const [name, buf] of Object.entries(files)) {
  fs.writeFileSync(path.join(OUT, name), buf);
  console.log(`${name}  ${(buf.length / 1024).toFixed(1)} KB`);
}
