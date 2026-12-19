// Schneidet den reinen Rechen- und Parser-Teil aus index.html aus und führt ihn
// in Node aus. So bleibt die App eine einzige Datei und die Tests prüfen trotzdem
// genau den Code, der im Browser läuft (kein zweiter Stand, der veralten kann).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const htmlPath = path.join(root, 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');

const START = '/* @core-start';
const END = '/* @core-end */';
const s = html.indexOf(START);
const e = html.indexOf(END);
if (s < 0 || e < 0 || e < s) {
  throw new Error('In index.html fehlen die Markierungen @core-start / @core-end');
}
const source = html.slice(html.indexOf('*/', s) + 2, e);

const EXPORTS = [
  'FOODS', 'STORES', 'FACTOR', 'MEALS', 'UNITS',
  'num', 'r0', 'r1', 'ymd', 'today', 'parseYmd', 'safeYmd', 'addDays', 'diffDays', 'norm', 'fmtDay',
  'DEF', 'setState', 'getState',
  'grams', 'perDayG', 'coverDays', 'activeOn', 'dayFactor', 'emptyOn', 'dayTotals',
  'guessMeal', 'mealKeys', 'normMeals', 'mealPlan', 'mealTotals',
  'findFood', 'logPrice', 'priceAt', 'priceAuto', 'produktName',
  'vorratSchluessel', 'vorratGruppen',
  // Gewicht
  'isoWeek', 'isoWeekKey', 'wochenStart', 'weightClean', 'weightVon', 'weightSpanne',
  'weightWeeks', 'weightTrend', 'weightChart', 'weightNaechster', 'W_RANGES', 'istUhrzeit',
  'weightId', 'weightTagEintraege', 'weightTagWert', 'weightTage',
  'weightModus', 'W_MODI', 'W_MODUS_KURZ',
  // Startanimation
  'INTRO_ARTEN', 'INTRO_STD', 'introSanitize', 'introDauer',
  'wordsToDigits', 'parseEntry', 'splitEntries', 'parseLabel', 'plausible', 'pickNumber',
  // Farben
  'hexNorm', 'hexToHsl', 'hslToHex', 'luminanz', 'kontrast', 'lesbarAuf', 'sicherAuf',
  'themePalette', 'paletteAus', 'mischen','pruefePalette', 'themeSanitize',
  'THEME_STD', 'PALETTE', 'PAARE',
  // Ziele, Cut/Bulk, Bewertung, Kosten
  'MODI', 'MODUS_STD', 'modusNorm', 'REGELN', 'zielClean', 'verlaufClean', 'verlaufMerken', 'verlaufAm',
  'phasenClean', 'phaseAm', 'wertStufe', 'tagWertung', 'tagSumme', 'tageClean', 'tageEinfrieren', 'tagInfo',
  'serie', 'kostenSpanne', 'KOSTEN_FAKTOR', 'tagSatz', 'tageFreigeben',
];

export const core = new Function(`${source}\nreturn {${EXPORTS.join(',')}};`)();

/** Zustand für einen Test setzen (items/prices/goals ...). */
export function setItems(items = [], extra = {}) {
  core.setState({ ...core.DEF(), ...extra, items });
  return core.getState();
}

/** Lesbares Datum relativ zu heute, z. B. offsetDay(-2). */
export const offsetDay = (n) => core.addDays(core.today(), n);

/** Produkt mit sinnvollen Vorgaben, damit die Tests kurz bleiben. */
export function item(over = {}) {
  return {
    id: over.id || Math.random().toString(36).slice(2),
    name: 'Testprodukt',
    qty: 1000,
    unit: 'g',
    piece: 0,
    price: 0,
    store: '',
    per: 2,
    portion: 100,
    start: core.today(),
    n: { kcal: 100, prot: 10, carb: 10, sugar: 1, fat: 1, fiber: 0 },
    ...over,
    n: { kcal: 100, prot: 10, carb: 10, sugar: 1, fat: 1, fiber: 0, ...(over.n || {}) },
  };
}
