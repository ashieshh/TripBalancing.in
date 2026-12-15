import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const distDir = path.resolve('dist');
const expected = [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['icon-maskable-192.png', 192],
  ['icon-maskable-512.png', 512],
  ['apple-touch-icon.png', 180],
  ['favicon-32x32.png', 32]
];
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

for (const [filename, size] of expected) {
  const filePath = path.join(distDir, filename);
  const bytes = await fs.readFile(filePath);
  const metadata = await sharp(bytes).metadata();

  if (!bytes.subarray(0, 8).equals(pngSignature) ||
      metadata.format !== 'png' ||
      metadata.width !== size ||
      metadata.height !== size) {
    throw new Error(`Invalid production PWA icon: ${filename}`);
  }

  console.log(`Verified dist/${filename} (${size}x${size}, PNG, ${bytes.length} bytes)`);
}

console.log('All production PWA icons are present and valid.');
