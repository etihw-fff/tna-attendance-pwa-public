// Render the static iOS startup images from the same layout as both HTML
// loaders. Called before local development and production builds, so the
// native splash cannot retain an older unrelated design.
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const screens = [
  ['iphone-se-1st', 640, 1136, 2],
  ['iphone-6-7-8-se2-se3', 750, 1334, 2],
  ['iphone-6plus-7plus-8plus', 1242, 2208, 3],
  ['iphone-x-xs-11pro-12mini-13mini', 1125, 2436, 3],
  ['iphone-xr-11', 828, 1792, 2],
  ['iphone-xsmax-11promax', 1242, 2688, 3],
  ['iphone-12-13-14', 1170, 2532, 3],
  ['iphone-12promax-13promax-14plus', 1284, 2778, 3],
  ['iphone-14pro-15-16', 1179, 2556, 3],
  ['iphone-14promax-15plus-15promax-16plus', 1290, 2796, 3],
  ['iphone-air', 1260, 2736, 3],
  ['iphone-16pro', 1206, 2622, 3],
  ['iphone-16promax', 1320, 2868, 3],
];

const targetDirectory = path.join(process.cwd(), 'public', 'splash');
await mkdir(targetDirectory, { recursive: true });

function startupSvg(width, height, devicePixelRatio) {
  const cssWidth = width / devicePixelRatio;
  const cssHeight = height / devicePixelRatio;
  const cardLeft = 20;
  const cardTop = cssHeight - 108 - 150;
  const panelWidth = Math.min(cssWidth - 40, 368);
  const panelTop = cardTop + 92;
  const panelRight = cardLeft + panelWidth;
  const cornerRadius = 21.6;
  const spinnerX = cardLeft + 24;
  const spinnerY = panelTop + 29;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="#0a0a0a"/>
  <g transform="scale(${devicePixelRatio})">
    <text x="${cardLeft}" y="${cardTop + 10.5}" font-family="Arial, Helvetica, sans-serif" font-size="10" font-weight="800" letter-spacing="2.2" fill="#747474">ATTENDANCE</text>
    <text x="${cardLeft}" y="${cardTop + 76}" font-family="Arial, Helvetica, sans-serif" font-size="50" font-weight="800" letter-spacing="-4.25" fill="#fff">TNA</text>
    <path d="M${cardLeft} ${panelTop} H${panelRight - cornerRadius} Q${panelRight} ${panelTop} ${panelRight} ${panelTop + cornerRadius} V${panelTop + 58} H${cardLeft + cornerRadius} Q${cardLeft} ${panelTop + 58} ${cardLeft} ${panelTop + 58 - cornerRadius} Z" fill="#1c1c1c"/>
    <circle cx="${spinnerX}" cy="${spinnerY}" r="7" stroke="#545454" stroke-width="2" fill="none"/>
    <path d="M${spinnerX + 7} ${spinnerY} A7 7 0 0 0 ${spinnerX} ${spinnerY - 7}" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>
    <text x="${cardLeft + 44}" y="${panelTop + 34}" font-family="Noto Sans CJK JP, Noto Sans JP, sans-serif" font-size="12" font-weight="700" letter-spacing=".96" fill="#b4b4b4">起動中</text>
  </g>
</svg>`;
}

for (const [device, portraitWidth, portraitHeight, pixelRatio] of screens) {
  for (const orientation of ['portrait', 'landscape']) {
    const width = orientation === 'portrait' ? portraitWidth : portraitHeight;
    const height = orientation === 'portrait' ? portraitHeight : portraitWidth;
    const svg = startupSvg(width, height, pixelRatio);
    await sharp(Buffer.from(svg))
      .png({ palette: true, colours: 16, dither: 0, compressionLevel: 9 })
      .toFile(path.join(targetDirectory, `${device}-${orientation}.png`));
  }
}
