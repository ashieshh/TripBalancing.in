import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const publicDir = path.join(root, 'public');
const svgPath = path.join(publicDir, 'logo.svg');
const background = '#0f172a';

const svg = await fs.readFile(svgPath);
if (!svg.toString('utf8').includes('<svg')) {
  throw new Error('PWA icon source public/logo.svg is missing or invalid.');
}

async function renderIcon(filename, size, artworkRatio) {
  const artworkSize = Math.round(size * artworkRatio);
  const artwork = await sharp(svg)
    .resize(artworkSize, artworkSize, { fit: 'contain' })
    .png()
    .toBuffer();

  const png = await sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background
    }
  })
    .composite([{
      input: artwork,
      left: Math.floor((size - artworkSize) / 2),
      top: Math.floor((size - artworkSize) / 2)
    }])
    .png()
    .toBuffer();

  const outputPath = path.join(publicDir, filename);
  await fs.writeFile(outputPath, png);

  const metadata = await sharp(outputPath).metadata();
  const signature = await fs.readFile(outputPath);
  const validSignature = signature.subarray(0, 8).equals(
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  );

  if (!validSignature || metadata.format !== 'png' ||
      metadata.width !== size || metadata.height !== size) {
    throw new Error(`Generated icon failed validation: ${filename}`);
  }

  console.log(`Generated and verified ${filename} (${size}x${size}).`);
}

await renderIcon('icon-192.png', 192, 0.82);
await renderIcon('icon-512.png', 512, 0.82);
await renderIcon('icon-maskable-192.png', 192, 0.68);
await renderIcon('icon-maskable-512.png', 512, 0.68);
await renderIcon('apple-touch-icon.png', 180, 0.82);
await renderIcon('favicon-32x32.png', 32, 0.82);
