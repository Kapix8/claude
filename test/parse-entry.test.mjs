// Tests für die Spracheingabe: „Reis 2 kg 2,49 Hofer und Magerquark 500 g 1,58 Spar“
import test from 'node:test';
import assert from 'node:assert/strict';
import { core } from './core.mjs';

const { parseEntry, splitEntries, wordsToDigits, num } = core;

/** Kurzform: prüft nur die Felder, die im Test genannt sind. */
function check(input, expected) {
  const got = parseEntry(input);
  for (const [k, v] of Object.entries(expected)) {
    assert.equal(got[k], v, `„${input}“ → ${k}: ${JSON.stringify(got[k])} statt ${JSON.stringify(v)}`);
  }
}

test('num: deutsche Zahlen', () => {
  assert.equal(num('2,49'), 2.49);
  assert.equal(num('2.49'), 2.49);
  assert.equal(num('1.234,56'), 1234.56, 'Tausenderpunkt und Dezimalkomma');
  assert.equal(num('1.234'), 1234, 'reiner Tausenderpunkt');
  assert.equal(num('0,5'), 0.5);
  assert.equal(num(''), 0);
  assert.equal(num(null), 0);
  assert.equal(num(undefined), 0);
  assert.equal(num('abc'), 0);
  assert.equal(num(12.5), 12.5);

  // Eine echte Zahl darf nicht durch die Tausender-Erkennung laufen. Genau
  // das ist passiert: Die Einkaufsliste summierte auf 13.332 Euro und zeigte
  // „€ 13.332,00“ an, weil String(13.332) wie „dreizehntausend“ aussieht.
  assert.equal(num(13.332), 13.332, 'drei Nachkommastellen bleiben Nachkommastellen');
  assert.equal(num(0.995), 0.995);
  assert.equal(num(1.234), 1.234);
  assert.equal(num(NaN), 0);
  assert.equal(num(Infinity), 0);
  // als Text gelesen gilt die deutsche Schreibweise weiter
  assert.equal(num('13.332'), 13332, 'getippt ist derselbe Text eine Tausenderzahl');
});

test('Grundfall aus der Anleitung', () => {
  check('Reis 2 kg 2,49 Hofer', { name: 'Reis', qty: 2000, unit: 'g', price: 2.49, store: 'Hofer' });
  check('Magerquark 500 g 1,58 Spar', { name: 'Magerquark', qty: 500, unit: 'g', price: 1.58, store: 'Spar' });
});

test('Zahlwörter werden zu Zahlen', () => {
  assert.equal(wordsToDigits('zwei Kilo Reis'), '2 Kilo Reis');
  assert.equal(wordsToDigits('ein Kilo Reis'), '1 Kilo Reis');
  assert.equal(wordsToDigits('zehn Stück Eier'), '10 Stück Eier');

  check('zwei Kilo Reis', { name: 'Reis', qty: 2000, unit: 'g' });
  check('drei Kilo Kartoffeln', { name: 'Kartoffeln', qty: 3000, unit: 'g' });
  check('fünfhundert Gramm Topfen', { name: 'Topfen', qty: 500, unit: 'g' });
  check('zehn Stück Eier', { name: 'Eier', qty: 10, unit: 'stk' });
  check('ein Kilo Hühnerbrust', { name: 'Hühnerbrust', qty: 1000, unit: 'g' });
  check('zwanzig Deka Schinken', { name: 'Schinken', qty: 200, unit: 'g' });
  check('fünfundzwanzig Gramm Mandeln', { name: 'Mandeln', qty: 25, unit: 'g' });
});

test('„ein“ nur vor einer Einheit als Anzahl, sonst Artikel', () => {
  // „ein Kilo“ ist eine Menge, „ein Brot“ ist Umgangssprache und darf nicht zu „1“ werden
  check('ein Kilo Reis', { qty: 1000, name: 'Reis' });
  check('ein Vollkornbrot', { qty: 0, name: 'Vollkornbrot' });
  check('eine Packung Nudeln', { qty: 1, unit: 'stk', name: 'Nudeln' });
});

test('halbe Mengen', () => {
  check('ein halbes Kilo Magerquark', { qty: 500, unit: 'g', name: 'Magerquark' });
  check('eineinhalb Kilo Hühnerbrust', { qty: 1500, unit: 'g', name: 'Hühnerbrust' });
  check('anderthalb Liter Milch', { qty: 1500, unit: 'ml', name: 'Milch' });
  check('zweieinhalb Kilo Kartoffeln', { qty: 2500, unit: 'g', name: 'Kartoffeln' });
});

test('Dezimalmengen', () => {
  check('1,5 Kilo Reis', { qty: 1500, unit: 'g', name: 'Reis' });
  check('1.5 kg Reis', { qty: 1500, unit: 'g', name: 'Reis' });
  check('0,5 l Milch', { qty: 500, unit: 'ml', name: 'Milch' });
  check('250g Butter', { qty: 250, unit: 'g', name: 'Butter' });
});

test('Einheiten', () => {
  check('Reis 2 kg', { qty: 2000, unit: 'g' });
  check('Reis 2 Kilogramm', { qty: 2000, unit: 'g' });
  check('Milch 1 Liter', { qty: 1000, unit: 'ml' });
  check('Milch 500 ml', { qty: 500, unit: 'ml' });
  check('Eier 6 Stück', { qty: 6, unit: 'stk' });
  check('Eier 6 Stk', { qty: 6, unit: 'stk' });
  check('Schinken 20 dag', { qty: 200, unit: 'g' }, 'österreichisches Deka');
  check('Schinken 20 dkg', { qty: 200, unit: 'g' });
  check('Haferflocken 500 Gramm', { qty: 500, unit: 'g' });
  check('Haferflocken 500 gr', { qty: 500, unit: 'g' });
});

test('Preisangaben in allen Varianten', () => {
  check('Reis 2,49 €', { price: 2.49, name: 'Reis' });
  check('Reis € 2,49', { price: 2.49, name: 'Reis' });
  check('Reis 2.49 Euro', { price: 2.49, name: 'Reis' });
  check('Reis 2 Euro 49', { price: 2.49, name: 'Reis' });
  check('Reis 2 euro 5', { price: 2.5, name: 'Reis' }, '„zwei Euro fünfzig“');
  check('Reis 3 Euro', { price: 3, name: 'Reis' });
  check('Reis 2,49', { price: 2.49, name: 'Reis' }, 'Zahl mit Komma ohne Einheit');
  check('Hühnerbrust 1 kg 11,99 Euro bei Billa', { qty: 1000, price: 11.99, store: 'Billa', name: 'Hühnerbrust' });
});

test('Prozentangaben im Namen sind kein Preis', () => {
  // Das Produkt „Milch 3,5 %“ steht so in der eingebauten Liste
  check('Milch 3,5 %', { price: 0, name: 'Milch 3,5 %' });
  check('Milch 3,5 % 1,29 Hofer', { price: 1.29, store: 'Hofer', name: 'Milch 3,5 %' });
  check('Joghurt 1,5 % Fett', { price: 0 });
});

test('Geschäfte, auch mit „beim“ / „im“ / „von“', () => {
  const cases = [
    ['Topfen beim Spar', 'Spar'],
    ['Topfen bei Spar', 'Spar'],
    ['Topfen im Hofer', 'Hofer'],
    ['Topfen vom Lidl', 'Lidl'],
    ['Topfen von Penny', 'Penny'],
    ['Topfen bei Billa', 'Billa'],
    ['Topfen Interspar', 'Interspar'],
    ['Topfen Eurospar', 'Spar'],
    ['Topfen Kaufland', 'Kaufland Lindau'],
    ['Topfen bei Aldi', 'Hofer'],
    ['Topfen MPreis', 'MPreis'],
    ['Topfen Sutterlüty', 'Sutterlüty'],
  ];
  for (const [txt, store] of cases) check(txt, { store, name: 'Topfen' });
});

test('„beim“ bleibt nicht im Namen hängen', () => {
  // Fall aus der Anleitung
  check('500 Gramm Topfen beim Spar', { name: 'Topfen', qty: 500, unit: 'g', store: 'Spar' });
  check('2 kg Reis im Hofer für 2,49', { name: 'Reis', qty: 2000, price: 2.49, store: 'Hofer' });
});

test('Produktnamen mit „Spar“ darin werden nicht zerschnitten', () => {
  // „Spargel“ enthält „spar“, ist aber kein Geschäft
  const got = parseEntry('Spargel 500 g');
  assert.equal(got.store, '');
  assert.equal(got.name, 'Spargel');
  assert.equal(got.qty, 500);
});

test('Füllwörter verschwinden aus dem Namen', () => {
  check('eine Packung Nudeln für 0,99', { name: 'Nudeln', price: 0.99 });
  check('noch 2 kg Reis dazu bitte', { name: 'Reis', qty: 2000 });
  check('bitte 500 g Hühnerbrust aus dem Hofer', { name: 'Hühnerbrust', qty: 500, store: 'Hofer' });
});

test('Name wird groß geschrieben und sauber begrenzt', () => {
  assert.equal(parseEntry('reis 2 kg').name, 'Reis');
  assert.equal(parseEntry('  reis  ').name, 'Reis');
  assert.equal(parseEntry('reis.').name, 'Reis');
});

test('leere oder unsinnige Eingabe stürzt nicht ab', () => {
  for (const v of ['', '   ', null, undefined, '2 kg', '???']) {
    const got = parseEntry(v);
    assert.equal(typeof got.name, 'string');
    assert.ok(Number.isFinite(got.qty));
    assert.ok(Number.isFinite(got.price));
  }
});

test('Wörter wie „constructor“ bleiben Text', () => {
  // Zahlwörter werden in einer Map nachgeschlagen, nicht in einem Objekt
  assert.equal(wordsToDigits('constructor'), 'constructor');
  assert.equal(parseEntry('toString 500 g').name, 'ToString');
});

test('splitEntries: mehrere Produkte in einem Satz', () => {
  assert.deepEqual(
    splitEntries('Reis 2 kg 2,49 Hofer und Magerquark 500 g 1,58 Spar'),
    ['Reis 2 kg 2,49 Hofer', 'Magerquark 500 g 1,58 Spar'],
  );
  assert.deepEqual(splitEntries('Reis\nNudeln\nMilch'), ['Reis', 'Nudeln', 'Milch']);
  assert.deepEqual(splitEntries('Reis; Nudeln'), ['Reis', 'Nudeln']);
  assert.deepEqual(splitEntries('Reis, Nudeln, Milch'), ['Reis', 'Nudeln', 'Milch']);
  assert.deepEqual(splitEntries('Reis sowie Nudeln'), ['Reis', 'Nudeln']);
  assert.deepEqual(splitEntries('Reis plus Nudeln'), ['Reis', 'Nudeln']);
  assert.deepEqual(splitEntries(''), []);
  assert.deepEqual(splitEntries(null), []);
});

test('splitEntries lässt Dezimalkommas in Ruhe', () => {
  // „3,5“ hat kein Leerzeichen nach dem Komma und darf nicht trennen
  assert.deepEqual(splitEntries('Milch 3,5 % 1,29'), ['Milch 3,5 % 1,29']);
});

test('ganze Kette: Satz → mehrere fertige Produkte', () => {
  const got = splitEntries('zwei Kilo Reis 2,49 Hofer und ein halbes Kilo Topfen beim Spar').map(parseEntry);
  assert.equal(got.length, 2);
  assert.deepEqual(
    got.map((x) => [x.name, x.qty, x.unit, x.price, x.store]),
    [['Reis', 2000, 'g', 2.49, 'Hofer'], ['Topfen', 500, 'g', 0, 'Spar']],
  );
});

test('Packungsangaben von Open Food Facts', () => {
  // lookupBarcode schickt p.quantity durch parseEntry, wenn product_quantity fehlt
  check('500 g', { qty: 500, unit: 'g' });
  check('1 l', { qty: 1000, unit: 'ml' });
  check('250ml', { qty: 250, unit: 'ml' });
  check('1,5 kg', { qty: 1500, unit: 'g' });
});
