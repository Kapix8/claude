// Erzeugt die PWA-Icons aus einer SVG-Vorlage.
//   node tools/make-icons.mjs
// Braucht Playwright/Chromium nur zum Zeichnen. Die fertigen PNGs liegen im
// Repository, du musst das Skript also nur laufen lassen, wenn sich das Icon
// ändern soll. Ändert sich das Bild, bekommen die Dateien einen neuen Namen
// (…-v2, -v3): Android merkt sich das Symbol vom Tag der Installation und
// erkennt an gleichem Namen nicht zuverlässig, dass es ein neues gibt.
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
  <defs>
    <!-- Nachthimmel: oben dunkler als unten, das gibt Tiefe ohne Spielerei -->
    <linearGradient id="himmel" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#071428"/>
      <stop offset="1" stop-color="#143a63"/>
    </linearGradient>
    <!-- Der Ring läuft von Eisblau nach Weiß – die „epische“ Note -->
    <linearGradient id="eis" x1="0" y1="1" x2="1" y2="0">
      <stop offset="0" stop-color="#4fb3f0"/>
      <stop offset="1" stop-color="#eaf7ff"/>
    </linearGradient>
  </defs>
  <rect width="${s}" height="${s}" fill="url(#himmel)"/>
  <g transform="translate(${o} ${o}) scale(${inner / 512})">
    <!-- drei winzige Sterne. Bei 192 px sind sie kaum mehr als ein Hauch,
         und genau so sollen sie sein. -->
    <circle cx="96" cy="112" r="5" fill="#eaf7ff" fill-opacity=".55"/>
    <circle cx="418" cy="96" r="4" fill="#eaf7ff" fill-opacity=".45"/>
    <circle cx="384" cy="430" r="4" fill="#eaf7ff" fill-opacity=".35"/>
    <!-- Ring: der Eiweiß-Fortschritt, wie in der App -->
    <circle cx="256" cy="256" r="178" fill="none" stroke="#ffffff" stroke-opacity=".16" stroke-width="40"/>
    <circle cx="256" cy="256" r="178" fill="none" stroke="url(#eis)" stroke-width="40" stroke-linecap="round"
            stroke-dasharray="1118" stroke-dashoffset="330" transform="rotate(-90 256 256)"/>
    <!-- Bergzug. Bewusst wenige, große Flächen: bei 192 px auf dem
         Homescreen muss die Form auf einen Blick lesbar sein. Das Licht
         kommt von rechts – beschattete und besonnte Flanke getrennt, das
         macht aus zwei Dreiecken ein Gebirge. -->
    <!-- hinterer, kleinerer Gipfel. Nur eine Flaeche: bei 192 px faellt eine
         zweite Flanke hier ohnehin in sich zusammen. -->
    <path d="M296 344 L352 208 L404 344 Z" fill="#2a608f"/>
    <path d="M352 208 L376 253 L362 246 L349 259 L333 243 Z" fill="#cfe8fb"/>
    <!-- Hauptgipfel: erst die Schattenflanke, dann die Lichtflanke darüber -->
    <path d="M124 344 L238 148 L346 344 Z" fill="#1b4a78"/>
    <path d="M238 148 L346 344 L238 344 Z" fill="#3b84bf"/>
    <!-- Schneekappe, am Grat entlang gebrochen. Bewusst knapp: ein weißes
         Dreieck ueber den halben Berg sieht nicht nach Schnee aus. -->
    <path d="M238 148 L280 220 L262 208 L243 231 L221 206 L200 226 Z" fill="#ffffff"/>
    <path d="M238 148 L280 220 L262 208 L245 228 L238 219 Z" fill="#dcefff"/>
    <!-- Zeltdach davor: das Lager am Fuß des Bergs. Dunkler Rand und
         Eingang, sonst verschwimmt das Weiß mit dem Schnee darueber. -->
    <path d="M184 346 L244 254 L304 346 Z" fill="#ffffff" stroke="#0d2644" stroke-width="8" stroke-linejoin="round"/>
    <path d="M244 254 L304 346 L244 346 Z" fill="#c3dff4"/>
    <path d="M244 282 L266 330 L222 330 Z" fill="#12345c"/>
  </g>
</svg>`;
};

const TARGETS = [
  { file: 'icon-192-v2.png', size: 192, pad: 0.1 },
  { file: 'icon-512-v2.png', size: 512, pad: 0.1 },
  { file: 'icon-maskable-512-v2.png', size: 512, pad: 0.19 },
  { file: 'apple-touch-icon.png', size: 180, pad: 0.08 },
];

await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch();
try {
  for (const t of TARGETS) {
    const page = await browser.newPage({ viewport: { width: t.size, height: t.size }, deviceScaleFactor: 1 });
    await page.setContent(
      `<body style="margin:0;background:#071428">${svg(t.pad).replace('width="512" height="512"', `width="${t.size}" height="${t.size}"`)}</body>`,
      { waitUntil: 'load' },
    );
    await page.screenshot({ path: path.join(out, t.file), omitBackground: false });
    await page.close();
    console.log('geschrieben:', path.join('icons', t.file));
  }
} finally {
  await browser.close();
}
