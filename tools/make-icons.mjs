// Erzeugt die PWA-Icons aus einer SVG-Vorlage.
//   node tools/make-icons.mjs
// Braucht Playwright/Chromium nur zum Zeichnen. Die fertigen PNGs liegen im
// Repository, du musst das Skript also nur laufen lassen, wenn sich das Icon
// ändern soll.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// Playwright kann lokal oder global installiert sein – createRequire findet beides
const { chromium } = createRequire(import.meta.url)('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'icons');

// pad = Anteil Rand. Für „maskable“ mehr Rand, weil Android rund beschneidet.
const svg = (pad) => {
  const s = 512;
  const inner = s * (1 - 2 * pad);
  const o = s * pad;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">
  <rect width="${s}" height="${s}" fill="#004225"/>
  <g transform="translate(${o} ${o}) scale(${inner / 512})">
    <!-- Ring: der Eiweiß-Fortschritt, wie in der App -->
    <circle cx="256" cy="256" r="178" fill="none" stroke="#ffffff" stroke-opacity=".22" stroke-width="40"/>
    <circle cx="256" cy="256" r="178" fill="none" stroke="#e8c14a" stroke-width="40" stroke-linecap="round"
            stroke-dasharray="1118" stroke-dashoffset="330" transform="rotate(-90 256 256)"/>
    <!-- Bergzug: der große Gipfel trägt eine Schneekappe. Bewusst einfach –
         bei 192 px auf dem Homescreen muss die Form auf einen Blick lesbar
         sein, Feinheiten verschwinden dort ohnehin. -->
    <path d="M142 338 L242 180 L310 286 L352 222 L410 338 Z" fill="#3f7a5c"/>
    <path d="M242 180 L296 265 L268 250 L242 272 L212 248 L188 258 Z" fill="#eaf4ee"/>
    <!-- Zeltdach davor: das Basislager -->
    <path d="M196 338 L246 262 L296 338 Z" fill="#e8c14a"/>
    <path d="M246 262 L246 338" stroke="#004225" stroke-width="12" stroke-linecap="round"/>
  </g>
</svg>`;
};

const TARGETS = [
  { file: 'icon-192.png', size: 192, pad: 0.1 },
  { file: 'icon-512.png', size: 512, pad: 0.1 },
  { file: 'icon-maskable-512.png', size: 512, pad: 0.19 },
  { file: 'apple-touch-icon.png', size: 180, pad: 0.08 },
];

await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch();
try {
  for (const t of TARGETS) {
    const page = await browser.newPage({ viewport: { width: t.size, height: t.size }, deviceScaleFactor: 1 });
    await page.setContent(
      `<body style="margin:0;background:#00804f">${svg(t.pad).replace('width="512" height="512"', `width="${t.size}" height="${t.size}"`)}</body>`,
      { waitUntil: 'load' },
    );
    await page.screenshot({ path: path.join(out, t.file), omitBackground: false });
    await page.close();
    console.log('geschrieben:', path.join('icons', t.file));
  }
} finally {
  await browser.close();
}
