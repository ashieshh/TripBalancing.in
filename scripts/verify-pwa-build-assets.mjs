import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const distDir = path.join(process.cwd(), 'dist');
const expectedIcons = new Map([
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['icon-maskable-192.png', 192],
  ['icon-maskable-512.png', 512],
  ['apple-touch-icon.png', 180],
  ['favicon-32x32.png', 32]
]);
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

for (const [filename, expectedSize] of expectedIcons) {
  const filePath = path.join(distDir, filename);
  const bytes = await fs.readFile(filePath);
  if (!bytes.subarray(0, 8).equals(pngSignature)) {
    throw new Error(`Production PWA asset is not a valid PNG: dist/${filename}`);
  }

  const metadata = await sharp(bytes).metadata();
  if (metadata.format !== 'png' ||
      metadata.width !== expectedSize ||
      metadata.height !== expectedSize) {
    throw new Error(
      `Invalid production PWA asset dist/${filename}: expected ${expectedSize}x${expectedSize} PNG, received ${metadata.format} ${metadata.width}x${metadata.height}`
    );
  }

  console.log(`Verified production asset dist/${filename} (${expectedSize}x${expectedSize}, image/png).`);
}

console.log('All production PWA PNG assets are present and valid.');
