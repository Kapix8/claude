// Prüft die Farben aus index.html auf Lesbarkeit (WCAG 2.1 AA).
// Hintergrund: die App wird draußen beim Einkaufen benutzt, oft mit
// Sonne auf dem Display. Darum wird hier nachgerechnet statt geschätzt.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { htmlPath } from './core.mjs';

const css = fs.readFileSync(htmlPath, 'utf8');

/** Liest die --variablen aus einem :root-Block. */
function vars(block) {
  const out = {};
  for (const m of block.matchAll(/--([\w-]+)\s*:\s*(#[0-9a-fA-F]{3,8})/g)) out[m[1]] = m[2];
  return out;
}
// Nur im <style>-Blatt suchen. Im <head> steht inzwischen ein kleines Skript,
// das selbst ein ':root{...}' als Text zusammenbaut – das ist hier nicht gemeint.
const blatt = css.slice(css.indexOf('<style>'), css.indexOf('</style>'));
const rootBlock = /:root\{([^}]*)\}/.exec(blatt);
const darkBlock = /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root\{([^}]*)\}/.exec(blatt);
assert.ok(rootBlock, ':root-Block nicht gefunden');
assert.ok(darkBlock, 'Dunkelmodus-Block nicht gefunden');

const light = vars(rootBlock[1]);
const dark = { ...light, ...vars(darkBlock[1]) };

function luminance(hex) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
function ratio(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

// [Vordergrund, Hintergrund, Mindestverhältnis, wofür]
const PAIRS = (v) => [
  [v.ink, v.bg, 4.5, 'Text auf dem Seitenhintergrund'],
  [v.ink, v.card, 4.5, 'Text auf einer Karte'],
  [v.mute, v.bg, 4.5, 'graue Hinweise auf dem Hintergrund'],
  [v.mute, v.card, 4.5, 'graue Hinweise auf einer Karte'],
  [v['on-acc'], v.acc, 4.5, 'Schrift auf dem Hauptknopf'],
  [v['on-brand'], v.brand, 4.5, 'Schrift in der Kopfzeile'],
  [v['acc-t'], v.bg, 4.5, 'Akzentfarbe als Text'],
  [v['acc-t'], v.card, 4.5, 'Akzentfarbe als Text auf einer Karte'],
  // Gold trägt nur auf dunkelgrünem Grund – dort sitzt es auch
  [v.gold, v.hero, 4.5, 'Eiweißzahl im Ring (Gold auf Dunkelgrün)'],
  [v['hero-ink'], v.hero, 4.5, 'Text auf der dunklen Datenkarte'],
  [v['hero-mute'], v.hero, 4.5, 'kleine Hinweise auf der dunklen Datenkarte'],
  // Gold als Schrift auf hellen Flächen ist eine eigene, abgedunkelte Farbe
  [v['gold-t'], v.bg, 4.5, 'Goldschrift auf dem Hintergrund'],
  [v['gold-t'], v.card, 4.5, 'Goldschrift auf einer Karte'],
  [v['gold-t'], v.acc2, 4.5, 'Goldschrift in der Zusammenfassung (auf blassem Gold)'],
  [v.ink, v.acc2, 4.5, 'Buchstabe im Produktsymbol, angekreuzte Mahlzeit'],
  [v.bad, v.bg, 4.5, 'Löschen-Knopf'],
  [v.bad, v.card, 4.5, 'Löschen-Knopf auf einer Karte'],
  [v.warn, v.bg, 4.5, 'Warnhinweis'],
  [v.warn, v.card, 4.5, 'Warnhinweis auf einer Karte'],
  // Flächen ohne Text brauchen nur 3:1
  [v.acc, v.card, 3, 'Fortschrittsbalken gegen die Karte'],
  [v.gold, v.hero, 3, 'Ring und Wochenbalken gegen die dunkle Karte'],
  [v['acc-t'], v.bg, 3, 'Fokusrahmen'],
  [v.line, v.bg, 1.35, 'Trennlinien sind überhaupt zu sehen'],
];

for (const [name, v] of [['Hellmodus', light], ['Dunkelmodus', dark]]) {
  test(`Kontrast: ${name}`, () => {
    for (const [fg, bg, min, what] of PAIRS(v)) {
      assert.ok(fg && bg, `Farbe fehlt für: ${what}`);
      const r = ratio(fg, bg);
      assert.ok(r >= min, `${what}: ${fg} auf ${bg} nur ${r.toFixed(2)}:1, gebraucht ${min}:1`);
    }
  });
}

test('light-dark() wird nicht verwendet', () => {
  // light-dark() kennen ältere iPhones (Safari vor 17.5) nicht – dann wären
  // alle Farben kaputt. Darum zwei getrennte Blöcke.
  const ohneKommentare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(/light-dark\s*\(/.test(ohneKommentare), false, 'light-dark() gefunden – bitte durch prefers-color-scheme ersetzen');
});

test('Berührflächen sind groß genug', () => {
  // 44 px ist die übliche Mindestgröße für Finger
  assert.match(css, /button,\.btn\{[^}]*min-height:44px/);
  assert.match(css, /input,select,textarea\{[^}]*min-height:44px/);
});

// Seit es eigene Farben gibt, stehen die Standardwerte an zwei Stellen: im
// <style>-Blatt (damit die Seite ohne JavaScript richtig aussieht) und als
// PALETTE im Rechenteil (damit „Zurück auf Grün und Gold“ dorthin
// zurückführt). Laufen die beiden auseinander, ändert sich das Aussehen,
// sobald jemand die Farben einmal angefasst hat. Darum hier verglichen.
test('Blatt und PALETTE sagen dasselbe', async () => {
  const { core } = await import('./core.mjs');
  for (const [name, imBlatt, inJs] of [['hell', light, core.PALETTE.light], ['dunkel', dark, core.PALETTE.dark]]) {
    for (const k of Object.keys(inJs)) {
      if (String(inJs[k]).startsWith('rgba')) continue;   // die stehen nicht als Hex im Blatt
      assert.equal(imBlatt[k], inJs[k], `${name}: --${k} steht im Blatt als ${imBlatt[k]}, in PALETTE als ${inJs[k]}`);
    }
  }
});

test('der Standard führt genau auf die eingebaute Palette zurück', async () => {
  const { core } = await import('./core.mjs');
  for (const schema of ['light', 'dark']) {
    assert.deepEqual(core.themePalette(core.THEME_STD, schema), core.PALETTE[schema],
      `Standard in ${schema} weicht von der eingebauten Palette ab`);
  }
});
