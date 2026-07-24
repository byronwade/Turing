import { createHash } from "node:crypto";
import { access, readFile, stat, writeFile, mkdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { deflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const brandSourcePath = resolve(here, "src/brand/nova-brand.json");
const conceptSourcePath = resolve(here, "src/brand/nova-logo-concept.png");
const brandOutputDir = resolve(here, "src/brand/generated");
const PNG_SIZES = [16, 24, 32, 44, 50, 64, 128, 150, 256, 512, 1024];

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex").toUpperCase();
}

function parseHex(hex) {
  const value = String(hex || "#000000").replace("#", "");
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
  ];
}

function mix(left, right, amount) {
  const t = Math.max(0, Math.min(1, amount));
  return [
    left[0] + (right[0] - left[0]) * t,
    left[1] + (right[1] - left[1]) * t,
    left[2] + (right[2] - left[2]) * t,
  ];
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1)));
  return t * t * (3 - 2 * t);
}

function blend(dst, offset, rgb, alpha) {
  if (alpha <= 0) return;
  const a = Math.max(0, Math.min(1, alpha));
  const outA = a + dst[offset + 3] / 255 * (1 - a);
  if (outA <= 0) return;
  dst[offset] = Math.round((rgb[0] * a + dst[offset] * (dst[offset + 3] / 255) * (1 - a)) / outA);
  dst[offset + 1] = Math.round((rgb[1] * a + dst[offset + 1] * (dst[offset + 3] / 255) * (1 - a)) / outA);
  dst[offset + 2] = Math.round((rgb[2] * a + dst[offset + 2] * (dst[offset + 3] / 255) * (1 - a)) / outA);
  dst[offset + 3] = Math.round(outA * 255);
}

function roundedSquareAlpha(x, y) {
  const margin = 0.035;
  const radius = 0.19;
  const left = margin;
  const right = 1 - margin;
  const top = margin;
  const bottom = 1 - margin;
  const cx = Math.max(left + radius, Math.min(right - radius, x));
  const cy = Math.max(top + radius, Math.min(bottom - radius, y));
  const dist = Math.hypot(x - cx, y - cy);
  return 1 - smoothstep(radius - 0.004, radius + 0.004, dist);
}

function ellipseRingAlpha(x, y, centerX, centerY, axisX, axisY, rotation, width) {
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const dx = x - centerX;
  const dy = y - centerY;
  const rx = dx * cos + dy * sin;
  const ry = -dx * sin + dy * cos;
  const d = Math.abs(Math.hypot(rx / axisX, ry / axisY) - 1);
  return 1 - smoothstep(width * 0.72, width, d);
}

function starAlpha(x, y) {
  const dx = x - 0.5;
  const dy = y - 0.515;
  const horizontal = 1 - smoothstep(0.72, 1, Math.abs(dx) / 0.35 + Math.abs(dy) / 0.043);
  const vertical = 1 - smoothstep(0.72, 1, Math.abs(dx) / 0.047 + Math.abs(dy) / 0.36);
  const center = 1 - smoothstep(0.15, 0.25, Math.hypot(dx, dy));
  return Math.max(horizontal, vertical, center);
}

function diagonalStarAlpha(x, y) {
  const dx = x - 0.5;
  const dy = y - 0.515;
  const a = Math.SQRT1_2 * (dx + dy);
  const b = Math.SQRT1_2 * (-dx + dy);
  const first = 1 - smoothstep(0.82, 1, Math.abs(a) / 0.26 + Math.abs(b) / 0.055);
  const second = 1 - smoothstep(0.82, 1, Math.abs(a) / 0.055 + Math.abs(b) / 0.26);
  return Math.max(first, second);
}

function renderIconPng(size, colors) {
  const scale = size >= 512 ? 2 : 4;
  const width = size * scale;
  const height = width;
  const high = Buffer.alloc(width * height * 4);
  const ink = parseHex(colors.ink);
  const ink2 = parseHex(colors.ink_2);
  const blue = parseHex(colors.blue);
  const cyan = parseHex(colors.cyan);
  const ice = parseHex(colors.ice);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const nx = (x + 0.5) / width;
      const ny = (y + 0.5) / height;
      const offset = (y * width + x) * 4;
      const iconAlpha = roundedSquareAlpha(nx, ny);
      if (iconAlpha <= 0) continue;
      const glow = Math.max(0, 1 - Math.hypot(nx - 0.5, ny - 0.52) / 0.42);
      blend(high, offset, mix(ink, ink2, ny * 0.8), iconAlpha);
      blend(high, offset, mix(blue, cyan, 0.45), iconAlpha * glow * 0.42);

      const backOrbit = ellipseRingAlpha(nx, ny, 0.51, 0.58, 0.43, 0.18, -0.42, 0.072);
      blend(high, offset, mix(cyan, blue, nx), iconAlpha * backOrbit * 0.74);

      const diag = diagonalStarAlpha(nx, ny);
      blend(high, offset, mix(cyan, blue, 0.24), iconAlpha * diag * 0.48);

      const star = starAlpha(nx, ny);
      blend(high, offset, ice, iconAlpha * star);

      const frontOrbit = ellipseRingAlpha(nx, ny, 0.51, 0.59, 0.47, 0.2, -0.42, 0.047);
      const frontMask = ny > 0.53 || nx < 0.28 || nx > 0.7;
      blend(high, offset, mix(cyan, blue, 0.6 + ny * 0.2), iconAlpha * frontOrbit * (frontMask ? 0.92 : 0.18));

      const planet = 1 - smoothstep(0.035, 0.046, Math.hypot(nx - 0.763, ny - 0.352));
      blend(high, offset, ice, iconAlpha * planet);
    }
  }

  const low = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < scale; sy += 1) {
        for (let sx = 0; sx < scale; sx += 1) {
          const src = (((y * scale + sy) * width) + (x * scale + sx)) * 4;
          r += high[src];
          g += high[src + 1];
          b += high[src + 2];
          a += high[src + 3];
        }
      }
      const samples = scale * scale;
      const dst = (y * size + x) * 4;
      low[dst] = Math.round(r / samples);
      low[dst + 1] = Math.round(g / samples);
      low[dst + 2] = Math.round(b / samples);
      low[dst + 3] = Math.round(a / samples);
    }
  }
  return encodePng(size, size, low);
}

function crc32(buffer) {
  const table = crc32.table ||= Array.from({ length: 256 }, (_, index) => {
    let c = index;
    for (let bit = 0; bit < 8; bit += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  let crc = 0xFFFFFFFF;
  for (const byte of buffer) crc = table[(crc ^ byte) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(width, height, rgba) {
  const rows = [];
  for (let y = 0; y < height; y += 1) {
    const row = Buffer.alloc(1 + width * 4);
    row[0] = 0;
    rgba.copy(row, 1, y * width * 4, (y + 1) * width * 4);
    rows.push(row);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(rows), { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function makeIco(images) {
  const entries = images.map((image) => ({ ...image, data: image.data }));
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  const directory = Buffer.alloc(entries.length * 16);
  let offset = header.length + directory.length;
  entries.forEach((entry, index) => {
    const pos = index * 16;
    directory[pos] = entry.size >= 256 ? 0 : entry.size;
    directory[pos + 1] = entry.size >= 256 ? 0 : entry.size;
    directory[pos + 2] = 0;
    directory[pos + 3] = 0;
    directory.writeUInt16LE(1, pos + 4);
    directory.writeUInt16LE(32, pos + 6);
    directory.writeUInt32LE(entry.data.length, pos + 8);
    directory.writeUInt32LE(offset, pos + 12);
    offset += entry.data.length;
  });
  return Buffer.concat([header, directory, ...entries.map((entry) => entry.data)]);
}

function makeIcns(images) {
  const typeForSize = new Map([[128, "ic07"], [256, "ic08"], [512, "ic09"], [1024, "ic10"]]);
  const chunks = images
    .filter((image) => typeForSize.has(image.size))
    .map((image) => {
      const data = image.data;
      const item = Buffer.alloc(8);
      item.write(typeForSize.get(image.size), 0, 4, "ascii");
      item.writeUInt32BE(data.length + 8, 4);
      return Buffer.concat([item, data]);
    });
  const total = 8 + chunks.reduce((sum, item) => sum + item.length, 0);
  const header = Buffer.alloc(8);
  header.write("icns", 0, 4, "ascii");
  header.writeUInt32BE(total, 4);
  return Buffer.concat([header, ...chunks]);
}

function svgForBrand(brand) {
  const c = brand.colors;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" role="img" aria-label="${brand.product_name} logo">
  <defs>
    <linearGradient id="bg" x1="160" y1="64" x2="864" y2="960" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="${c.ink}"/>
      <stop offset="1" stop-color="${c.ink_2}"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="52%" r="46%">
      <stop offset="0" stop-color="${c.blue}" stop-opacity=".7"/>
      <stop offset="1" stop-color="${c.blue}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="orbit" x1="146" y1="734" x2="896" y2="320" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="${c.cyan}"/>
      <stop offset=".55" stop-color="${c.blue}"/>
      <stop offset="1" stop-color="#dff7ff"/>
    </linearGradient>
  </defs>
  <rect x="36" y="36" width="952" height="952" rx="196" fill="url(#bg)"/>
  <rect x="36" y="36" width="952" height="952" rx="196" fill="url(#glow)"/>
  <ellipse cx="520" cy="590" rx="432" ry="184" transform="rotate(-24 520 590)" fill="none" stroke="url(#orbit)" stroke-width="74" opacity=".76"/>
  <path d="M512 178c24 204 43 282 93 331 49 50 127 69 331 93-204 24-282 43-331 93-50 49-69 127-93 331-24-204-43-282-93-331-49-50-127-69-331-93 204-24 282-43 331-93 50-49 69-127 93-331Z" fill="${c.ice}"/>
  <path d="M354 356c95 66 140 87 192 84 52-2 94-28 183-101-66 95-87 140-84 192 2 52 28 94 101 183-95-66-140-87-192-84-52 2-94 28-183 101 66-95 87-140 84-192-2-52-28-94-101-183Z" fill="${c.cyan}" opacity=".48"/>
  <ellipse cx="520" cy="590" rx="472" ry="202" transform="rotate(-24 520 590)" fill="none" stroke="url(#orbit)" stroke-width="48"/>
  <circle cx="782" cy="354" r="46" fill="${c.ice}"/>
</svg>
`;
}

async function writeIfChanged(path, bytes) {
  let current = null;
  try {
    current = await readFile(path);
  } catch {
    current = null;
  }
  if (!current || !Buffer.from(bytes).equals(current)) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
  }
  const info = await stat(path);
  return { path, size: info.size, sha256: sha256(await readFile(path)) };
}

async function fileInfoIfPresent(path) {
  try {
    await access(path);
    const bytes = await readFile(path);
    const info = await stat(path);
    return { path, size: info.size, sha256: sha256(bytes) };
  } catch {
    return null;
  }
}

export async function ensureNovaBrandAssets() {
  const sourceBytes = await readFile(brandSourcePath);
  const brand = JSON.parse(sourceBytes.toString("utf8"));
  await mkdir(brandOutputDir, { recursive: true });
  const conceptInfo = await fileInfoIfPresent(conceptSourcePath);

  const svg = Buffer.from(svgForBrand(brand));
  const svgInfo = await writeIfChanged(join(brandOutputDir, "nova-logo.svg"), svg);
  const pngs = [];
  for (const size of PNG_SIZES) {
    const data = renderIconPng(size, brand.colors);
    const file = await writeIfChanged(join(brandOutputDir, `nova-logo-${size}.png`), data);
    pngs.push({ size, path: file.path, bytes: file.size, sha256: file.sha256, data });
  }
  const icoInfo = await writeIfChanged(join(brandOutputDir, "nova-logo.ico"), makeIco(
    pngs.filter((image) => [16, 24, 32, 64, 128, 256].includes(image.size)),
  ));
  const icnsInfo = await writeIfChanged(join(brandOutputDir, "NovaBrowser.icns"), makeIcns(pngs));
  const manifest = {
    schema_version: 1,
    generated_by: "apps/nova-shell/generate-brand-assets.mjs",
    source: "apps/nova-shell/src/brand/nova-brand.json",
    source_sha256: sha256(sourceBytes),
    product_name: brand.product_name,
    short_name: brand.short_name,
    description: brand.description,
    app_id: brand.app_id,
    executable_name: brand.executable_name,
    windows_identity: brand.windows_identity,
    publisher_display_name: brand.publisher_display_name,
    publisher_subject: brand.publisher_subject,
    bundle_identifier: brand.bundle_identifier,
    concept_source: conceptInfo,
    assets: {
      svg: svgInfo,
      ico: icoInfo,
      icns: icnsInfo,
      png: pngs.map(({ data, ...image }) => image),
    },
  };
  const manifestInfo = await writeIfChanged(
    join(brandOutputDir, "brand-assets.json"),
    Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`),
  );
  return { ...manifest, manifest: manifestInfo, outputDir: brandOutputDir, root };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const manifest = await ensureNovaBrandAssets();
  console.log(JSON.stringify({
    product_name: manifest.product_name,
    outputDir: manifest.outputDir,
    source_sha256: manifest.source_sha256,
    svg: manifest.assets.svg.path,
    ico: manifest.assets.ico.path,
    icns: manifest.assets.icns.path,
    pngCount: manifest.assets.png.length,
  }, null, 2));
}
