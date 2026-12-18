// Membuat ikon PNG Hikari tanpa dependensi eksternal.
// Jalankan: node scripts/make-icons.mjs
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, "../public/icons");

// ---------- encoder PNG minimal ----------

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

const chunk = (type, data) => {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
};

const encodePng = (size, rgba) => {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA

  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
};

// ---------- menggambar ----------

const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (edge0, edge1, x) => {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};
const mix = (color, target, t) => color.map((c, i) => lerp(c, target[i], t));

function roundedRectAlpha(x, y, size, radius) {
  const half = size / 2;
  const dx = Math.abs(x + 0.5 - half) - (half - radius);
  const dy = Math.abs(y + 0.5 - half) - (half - radius);
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inside = Math.min(Math.max(dx, dy), 0);
  const dist = outside + inside - radius;
  return 1 - smooth(-1, 1, dist);
}

function drawIcon(size, { maskable = false, rounded = true } = {}) {
  const px = Buffer.alloc(size * size * 4);
  const center = size / 2;
  const scale = maskable ? 0.72 : 0.84;
  const reach = size * 0.34 * scale;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - center;
      const dy = y + 0.5 - center;
      const dist = Math.hypot(dx, dy);

      // latar hangat, selaras dengan halaman
      const t = y / size;
      let color = [lerp(26, 18, t), lerp(21, 16, t), lerp(18, 14, t)];

      // pendar tipis di tengah
      const glow = Math.max(0, 1 - dist / (size * 0.5));
      color = mix(color, [62, 30, 20], Math.pow(glow, 2) * 0.5);

      // sparkle ✦ berlekuk, sama seperti brand mark di halaman
      const star = Math.sqrt(Math.abs(dx) / reach) + Math.sqrt(Math.abs(dy) / reach);
      const coverage = 1 - smooth(0.94, 1.06, star);
      color = mix(color, [240, 118, 58], coverage);

      const alpha =
        rounded && !maskable
          ? Math.round(255 * roundedRectAlpha(x, y, size, size * 0.2))
          : 255;

      const i = (y * size + x) * 4;
      px[i] = clamp(color[0]);
      px[i + 1] = clamp(color[1]);
      px[i + 2] = clamp(color[2]);
      px[i + 3] = alpha;
    }
  }
  return px;
}

// ---------- output ----------

mkdirSync(outDir, { recursive: true });

const jobs = [
  ["icon-192.png", 192, {}],
  ["icon-512.png", 512, {}],
  ["icon-maskable-512.png", 512, { maskable: true }],
  ["apple-touch-icon.png", 180, { maskable: true, rounded: false }],
];

for (const [name, size, options] of jobs) {
  writeFileSync(resolve(outDir, name), encodePng(size, drawIcon(size, options)));
  console.log(`✓ public/icons/${name}`);
}
