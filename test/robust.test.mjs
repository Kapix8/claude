/**
 * Belastungsprobe: bewusst unsinnige, feindselige und extreme Eingaben.
 *
 * Nichts davon darf eine Ausnahme werfen, NaN, Infinity, undefined oder
 * "[object Object]" in die Anzeige bringen. Die App rechnet mit Zahlen, die
 * aus Spracherkennung, Texterkennung und fremden Dateien kommen – da ist
 * alles möglich.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { core, setItems, item, htmlPath } from './core.mjs';

const {
  parseEntry, splitEntries, parseLabel, wordsToDigits, num,
  grams, perDayG, coverDays, activeOn, dayFactor, emptyOn, dayTotals,
  guessMeal, mealKeys, normMeals, mealPlan, mealTotals,
  findFood, priceAt, priceAuto, produktName,
  addDays, diffDays, parseYmd, safeYmd, today, fmtDay, r0, r1,
} = core;

/** Alles, was eine Funktion niemals ausspucken darf. */
function istSauber(x, wo, eingabe) {
  if (typeof x === 'number') {
    assert.ok(Number.isFinite(x), `${wo}: ${x} ist keine endliche Zahl`);
    return;
  }
  if (typeof x === 'string') {
    // „Infinity“ und „NaN“ darf jemand als Text eintippen – das ist dann ein
    // Produktname, kein Rechenfehler. Nur erfundener Schrott zählt.
    const roh = String(eingabe ?? '');
    for (const w of ['NaN', 'Infinity', 'undefined', '[object']) {
      if (x.includes(w) && !roh.includes(w)) assert.fail(`${wo}: „${x}“ enthält ${w}`);
    }
    return;
  }
  if (Array.isArray(x)) { x.forEach((e, i) => istSauber(e, `${wo}[${i}]`, eingabe)); return; }
  if (x && typeof x === 'object') {
    for (const [k, v] of Object.entries(x)) istSauber(v, `${wo}.${k}`, eingabe);
  }
}

/* Eingaben, die wirklich vorkommen können – plus einige, die nur ärgern. */
const BOESE = [
  '', ' ', '\n\t ', null, undefined, 0, 1, true, [], {},
  'a'.repeat(5000),
  '1'.repeat(400),
  '🥛🥚 zwei Kilo Müsli 🧀',
  'Reis'.repeat(300),
  '-5 kg Reis -3,00 €',
  '0 kg Reis 0 €',
  '999999999999 kg Reis',
  '1e309 g Reis',
  'Infinity Kilo Reis',
  'NaN Gramm Topfen',
  '2,49 € 3,99 € 1,29 € Milch',
  'Reis 1 kg 1 kg 1 kg',
  '  Spar  Hofer  Billa  ',
  'constructor prototype __proto__ toString',
  '<script>alert(1)</script> 1 kg',
  '"; DROP TABLE items; --',
  '½ Kilo Reis',
  '1,,5 kg Reis',
  '1.2.3 kg Reis',
  ',5 kg Reis',
  'Milch 3,5 % 1 l 1,29',
  'zweiundvierzig Kilo Reis',
  'ein ein ein Kilo Reis',
  'Reis beim beim Spar',
  'Topfen 500g2,49€Spar',
];

test('parseEntry verkraftet jede Eingabe', () => {
  for (const e of BOESE) {
    let r;
    assert.doesNotThrow(() => { r = parseEntry(e); }, `parseEntry(${JSON.stringify(String(e).slice(0, 40))}) wirft`);
    istSauber(r, `parseEntry(${JSON.stringify(String(e).slice(0, 30))})`, e);
    assert.equal(typeof r.name, 'string');
    assert.ok(r.qty === undefined || r.qty === null || Number.isFinite(r.qty), 'Menge ist endlich oder leer');
    assert.ok(!(r.qty < 0), `negative Menge bei „${String(e).slice(0, 30)}“: ${r.qty}`);
    assert.ok(!(r.price < 0), `negativer Preis bei „${String(e).slice(0, 30)}“: ${r.price}`);
  }
});

test('splitEntries verkraftet jede Eingabe', () => {
  for (const e of BOESE) {
    let r;
    assert.doesNotThrow(() => { r = splitEntries(e); });
    assert.ok(Array.isArray(r), 'immer eine Liste');
    istSauber(r, 'splitEntries', e);
    assert.ok(r.length < 500, `zu viele Teile: ${r.length}`);
  }
});

test('wordsToDigits verkraftet jede Eingabe', () => {
  for (const e of BOESE) {
    let r;
    assert.doesNotThrow(() => { r = wordsToDigits(e); });
    assert.equal(typeof r, 'string');
    istSauber(r, 'wordsToDigits', e);
  }
  // Prototyp-Schlüssel dürfen nicht zu Quelltext werden
  for (const w of ['constructor', 'toString', '__proto__', 'valueOf', 'hasOwnProperty']) {
    const r = wordsToDigits(`2 Kilo ${w}`);
    assert.ok(r.includes(w), `„${w}“ soll stehen bleiben, war: ${r}`);
    assert.ok(!/function|native code/.test(r), `„${w}“ wurde zu Quelltext: ${r}`);
  }
});

test('parseLabel verkraftet jede Eingabe', () => {
  const texte = [...BOESE,
    'Eiweiß Eiweiß Eiweiß', 'kcal kcal kcal', 'Energie 999999 kJ',
    'Eiweiß -12 g', 'Eiweiß 1e400 g', 'Fett 0,0000001 g',
    'pro 100 g pro Portion pro 100 ml pro Stück',
    'Eiweiß 13,5 g',             // geschütztes Leerzeichen
    'E I W E I ß  1 3 , 5',
    'Brennwert 1.450 kJ / 345 kcal\nEiweiß 13,5 g\nKohlenhydrate 59 g\ndavon Zucker 1,1 g\nFett 7 g',
  ];
  for (const t of texte) {
    let r;
    assert.doesNotThrow(() => { r = parseLabel(t); }, `parseLabel wirft bei ${JSON.stringify(String(t).slice(0, 40))}`);
    assert.ok(r && typeof r === 'object', 'immer ein Objekt');
    istSauber(r, 'parseLabel', t);
    for (const [k, v] of Object.entries(r)) {
      if (v == null) continue;
      assert.ok(Number.isFinite(v), `${k} ist ${v}`);
      assert.ok(v >= 0, `${k} ist negativ: ${v}`);
      assert.ok(v <= 1000, `${k} ist unplausibel groß: ${v}`);
    }
  }
});

test('die Rechenlogik bleibt bei Unsinn endlich', () => {
  const unsinn = [
    {}, null, undefined,
    { qty: NaN, per: NaN, portion: NaN },
    { qty: Infinity, per: 1, portion: 1 },
    { qty: -1000, per: 2, portion: 100 },
    { qty: 1000, per: -2, portion: -100 },
    { qty: 1000, per: 0, portion: 100 },
    { qty: 1000, per: 1e9, portion: 1e9 },
    { qty: 1e-9, per: 1e-9, portion: 1e-9 },
    { qty: 10, unit: 'stk', piece: 0 },
    { qty: 10, unit: 'stk', piece: -60 },
    { qty: '1000', per: '2', portion: '100' },
    { qty: 1000, per: 2, portion: 100, start: 'Unsinn' },
    { qty: 1000, per: 2, portion: 100, start: '0000-00-00' },
    { qty: 1000, per: 2, portion: 100, start: '9999-12-31' },
    { qty: 1000, per: 2, portion: 100, start: '1900-01-01' },
  ];
  for (const it of unsinn) {
    const wo = JSON.stringify(it);
    for (const [name, f] of [['grams', grams], ['perDayG', perDayG], ['coverDays', coverDays]]) {
      let v;
      assert.doesNotThrow(() => { v = f(it); }, `${name}(${wo}) wirft`);
      assert.ok(Number.isFinite(v), `${name}(${wo}) = ${v}`);
      assert.ok(v >= 0, `${name}(${wo}) ist negativ: ${v}`);
    }
    assert.doesNotThrow(() => activeOn(it, today()), `activeOn(${wo}) wirft`);
    const fac = dayFactor(it, today());
    assert.ok(Number.isFinite(fac) && fac >= 0 && fac <= 1, `dayFactor(${wo}) = ${fac}`);
    const e = emptyOn(it);
    assert.equal(typeof e, 'string');
    istSauber(e, `emptyOn(${wo})`);
  }
});

test('dayTotals bleibt endlich, auch bei kaputtem Vorrat', () => {
  setItems([
    { id: 'a', name: 'Kaputt', qty: NaN, per: NaN, portion: NaN, start: 'Unsinn', n: null },
    { id: 'b', name: 'Leer' },
    { id: 'c', name: 'Riesig', qty: 1e12, per: 1e6, portion: 1e6, start: today(),
      n: { kcal: 1e6, prot: 1e6, carb: 0, sugar: 0, fat: 0, fiber: 0 } },
    { id: 'd', name: 'Negativ', qty: -500, per: -1, portion: -50, start: today(),
      n: { kcal: -100, prot: -10, carb: 0, sugar: 0, fat: 0, fiber: 0 } },
  ]);
  for (const tag of [today(), addDays(today(), -400), addDays(today(), 400), 'Unsinn', '']) {
    let r;
    assert.doesNotThrow(() => { r = dayTotals(tag); }, `dayTotals(${tag}) wirft`);
    for (const [k, v] of Object.entries(r.t)) {
      assert.ok(Number.isFinite(v), `dayTotals(${tag}).t.${k} = ${v}`);
    }
    assert.ok(Array.isArray(r.rows));
  }
});

test('mealPlan und mealKeys bleiben bei Unsinn heil', () => {
  for (const m of [null, undefined, '', 'x', 'f', 'quatsch', [], ['f'], ['quatsch'], ['f', 'f', 'f'],
    ['f', 'm', 'a', 's'], 123, {}, [null, undefined, 'a'], new Array(100).fill('f')]) {
    let k;
    assert.doesNotThrow(() => { k = mealKeys({ name: 'Reis', meal: m, per: 2 }); }, `mealKeys(${JSON.stringify(m)}) wirft`);
    assert.ok(Array.isArray(k) && k.length >= 1 && k.length <= 4, `mealKeys(${JSON.stringify(m)}) = ${JSON.stringify(k)}`);
    assert.equal(new Set(k).size, k.length, 'keine Mahlzeit doppelt');
    assert.doesNotThrow(() => normMeals(m, 2));
  }
  setItems([item({ name: 'Reis', meal: ['f', 'm', 'a', 's'], qty: 4000, portion: 100, per: 4 })]);
  const plan = mealPlan(today());
  const summe = ['f', 'm', 'a', 's'].reduce((a, k) => a + plan[k].reduce((x, y) => x + y.g, 0), 0);
  assert.equal(r1(summe), 400, 'aufgeteilt bleibt die Tagesmenge gleich');
  for (const k of ['f', 'm', 'a', 's']) {
    assert.ok(Number.isFinite(mealTotals(plan[k]).prot), `mealTotals.${k}`);
  }
});

test('Preise bleiben endlich und nicht negativ', () => {
  for (const name of ['', null, 'Gibtesnicht', 'a'.repeat(1000), '__proto__', 'Reis']) {
    for (const g of [0, -1, NaN, Infinity, 1, 1e9]) {
      let a; let b;
      assert.doesNotThrow(() => { a = priceAuto(name, g); });
      assert.doesNotThrow(() => { b = priceAt(name, 'Spar', g); });
      for (const p of [a, b]) {
        if (!p) continue;
        assert.ok(Number.isFinite(p.p) && p.p >= 0, `Preis ${p.p} für „${name}“ / ${g} g`);
      }
    }
  }
});

test('produktName und findFood verkraften alles', () => {
  for (const a of ['', null, undefined, 'a'.repeat(900), '__proto__', 'Spar', '🥛']) {
    for (const b of ['', null, undefined, 'Spar', '🥛 Käse']) {
      const n = produktName(a, b, '123');
      assert.equal(typeof n, 'string');
      assert.ok(n.length > 0, 'nie leer');
      assert.equal(n, n.trim(), `„${n}“ hat Leerzeichen am Rand`);
      istSauber(n, 'produktName');
    }
    assert.doesNotThrow(() => findFood(a));
  }
});

test('Datumsrechnung bleibt heil', () => {
  const daten = ['', null, undefined, 'Unsinn', '2026-13-45', '0000-00-00', '9999-12-31',
    '1900-01-01', '2026-2-3', '2026-02-29', 123, {}, '2026-01-01T00:00:00Z'];
  for (const d of daten) {
    assert.doesNotThrow(() => safeYmd(d), `safeYmd(${d})`);
    assert.doesNotThrow(() => parseYmd(d), `parseYmd(${d})`);
    assert.doesNotThrow(() => fmtDay(d), `fmtDay(${d})`);
    istSauber(fmtDay(d), `fmtDay(${d})`);
    for (const n of [0, 1, -1, 1e6, -1e6, NaN, Infinity]) {
      const r = addDays(d, n);
      assert.equal(typeof r, 'string');
      istSauber(r, `addDays(${d},${n})`);
      assert.ok(Number.isFinite(diffDays(d, r)), `diffDays(${d},${r})`);
    }
  }
  assert.equal(safeYmd('2026-02-30'), today(), 'den 30. Februar gibt es nicht');
});

test('runden liefert immer eine Zahl', () => {
  for (const v of [NaN, Infinity, -Infinity, null, undefined, '', 'abc', 1e308, -1e308, '12,5']) {
    assert.ok(Number.isFinite(r0(num(v))), `r0(num(${v}))`);
    assert.ok(Number.isFinite(r1(num(v))), `r1(num(${v}))`);
    assert.ok(Number.isFinite(num(v)), `num(${v})`);
  }
});

// Jede Datei, die der Service Worker oder das Manifest nennt, muss es auch
// geben. Wird ein Symbol umbenannt und eine Stelle vergessen, faellt die
// Installation am Handy still auf das alte Bild zurueck oder bleibt leer –
// und das sieht man hier, nicht erst dort.
test('Service Worker und Manifest nennen nur Dateien, die es gibt', () => {
  const wurzel = path.dirname(htmlPath);
  const da = (p) => fs.existsSync(path.join(wurzel, p));

  const sw = fs.readFileSync(path.join(wurzel, 'sw.js'), 'utf8');
  const liste = /const SHELL_FILES = \[([\s\S]*?)\]/.exec(sw);
  assert.ok(liste, 'SHELL_FILES steht im Service Worker');
  const dateien = [...liste[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((f) => f !== './');
  assert.ok(dateien.length >= 4, `nur ${dateien.length} Dateien gefunden`);
  for (const f of dateien) assert.ok(da(f), `sw.js nennt ${f}, die Datei fehlt`);

  const mf = JSON.parse(fs.readFileSync(path.join(wurzel, 'manifest.webmanifest'), 'utf8'));
  const bilder = [...mf.icons.map((i) => i.src),
    ...(mf.shortcuts || []).flatMap((s) => (s.icons || []).map((i) => i.src))];
  assert.ok(bilder.length >= 3);
  for (const f of bilder) {
    assert.ok(da(f), `das Manifest nennt ${f}, die Datei fehlt`);
    assert.ok(dateien.includes(f) || f === 'icons/apple-touch-icon.png',
      `${f} steht im Manifest, aber nicht im Speicher des Service Workers`);
  }
  // Die Startfarbe darf kein Gruen mehr erzwingen: theme_color faerbt am
  // Handy die Leiste mit den Systemknoepfen, und die soll dem Telefon folgen.
  assert.equal(mf.theme_color, undefined, 'kein festes theme_color im Manifest');
  assert.equal(mf.short_name, 'Base Camp');
  assert.equal(mf.name, 'Base Camp', 'auch der lange Name ist kurz – er steht in Androids App-Info');
});

test('die angezeigte Versionsnummer ist dieselbe wie im Service Worker', () => {
  // Diese Zeile gibt es nur, damit am Handy ablesbar ist, welcher Stand
  // laeuft. Liefe sie der echten Version hinterher, waere sie schlimmer als
  // keine Zeile: sie wuerde ein angekommenes Update behaupten, das fehlt.
  const wurzel = path.dirname(htmlPath);
  const html = fs.readFileSync(htmlPath, 'utf8');
  const sw = fs.readFileSync(path.join(wurzel, 'sw.js'), 'utf8');

  const inHtml = /const APP_VERSION\s*=\s*'([^']+)'/.exec(html);
  const inSw = /const VERSION\s*=\s*'([^']+)'/.exec(sw);
  assert.ok(inHtml, 'APP_VERSION steht in index.html');
  assert.ok(inSw, 'VERSION steht in sw.js');
  assert.equal(inHtml[1], inSw[1],
    `index.html sagt ${inHtml[1]}, sw.js sagt ${inSw[1]} – beim Aendern beide hochzaehlen`);

  const datum = /const APP_VERSION[^;]*APP_DATE\s*=\s*'(\d{4}-\d{2}-\d{2})'/.exec(html);
  assert.ok(datum, 'APP_DATE steht daneben und ist ein Datum');
  assert.ok(core.parseYmd(datum[1]), `${datum[1]} ist kein gueltiges Datum`);
});
