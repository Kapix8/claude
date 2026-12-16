// Tests für parseLabel(): liest die Nährwerttabelle aus dem erkannten Text.
// Die Texte sind so geschrieben, wie Tesseract sie typischerweise liefert –
// mit Komma als Dezimalzeichen, Tausenderpunkt beim kJ-Wert und manchmal
// verrutschten Zeichen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { core } from './core.mjs';

const { parseLabel, pickNumber, plausible } = core;

test('einspaltige Tabelle, wie auf den meisten Packungen', () => {
  const txt = `
Nährwertangaben pro 100 g
Energie 1.450 kJ / 345 kcal
Fett 6,5 g
davon gesättigte Fettsäuren 1,2 g
Kohlenhydrate 55,0 g
davon Zucker 4,0 g
Ballaststoffe 8,0 g
Eiweiß 13,5 g
Salz 0,05 g`;
  assert.deepEqual(parseLabel(txt), { kcal: 345, fat: 6.5, carb: 55, sugar: 4, fiber: 8, prot: 13.5 });
});

test('zwei Spalten: pro 100 g steht vorne, die muss genommen werden', () => {
  const txt = `
Nährwerte          pro 100 g    pro Portion (30 g)
Energie            1.450 kJ / 345 kcal   435 kJ / 104 kcal
Fett               6,5 g        2,0 g
davon gesättigte   1,2 g        0,4 g
Kohlenhydrate      55,0 g       16,5 g
davon Zucker       4,0 g        1,2 g
Ballaststoffe      8,0 g        2,4 g
Eiweiß             13,5 g       4,1 g`;
  const n = parseLabel(txt);
  assert.equal(n.kcal, 345, '100-g-Spalte, nicht die Portion');
  assert.equal(n.prot, 13.5);
  assert.equal(n.fat, 6.5);
  assert.equal(n.carb, 55);
  assert.equal(n.sugar, 4);
  assert.equal(n.fiber, 8);
});

test('zwei Spalten umgekehrt: Portion vorne, 100 g hinten', () => {
  const txt = `
Nährwerte          pro Portion   pro 100 g
Energie            435 kJ / 104 kcal   1.450 kJ / 345 kcal
Fett               2,0 g         6,5 g
Kohlenhydrate      16,5 g        55,0 g
davon Zucker       1,2 g         4,0 g
Eiweiß             4,1 g         13,5 g`;
  const n = parseLabel(txt);
  assert.equal(n.kcal, 345, 'die hintere Spalte ist hier die 100-g-Spalte');
  assert.equal(n.prot, 13.5);
  assert.equal(n.fat, 6.5);
  assert.equal(n.carb, 55);
  assert.equal(n.sugar, 4);
});

test('Tausenderpunkt beim kJ-Wert wird nicht als Komma gelesen', () => {
  // Ohne Behandlung würde aus „1.450 kJ“ der Wert 1,45 kJ = 0 kcal
  const n = parseLabel('Energie 1.450 kJ\nEiweiß 13,5 g');
  assert.equal(n.kcal, 347, '1450 kJ / 4,184 ≈ 347 kcal');
});

test('nur kJ angegeben → wird umgerechnet', () => {
  assert.equal(parseLabel('Brennwert 2000 kJ').kcal, 478);
  // kcal hat Vorrang vor kJ
  assert.equal(parseLabel('Energie 2000 kJ / 478 kcal').kcal, 478);
});

test('„Fett“ wird nicht mit „gesättigte Fettsäuren“ verwechselt', () => {
  const n = parseLabel(`
Fett 12,0 g
davon gesättigte Fettsäuren 2,1 g`);
  assert.equal(n.fat, 12);
});

test('Fett und gesättigte Fettsäuren in einer Zeile (OCR hat zusammengezogen)', () => {
  const n = parseLabel('Fett 12,0 g davon gesättigte Fettsäuren 2,1 g');
  assert.equal(n.fat, 12, 'die Zahl direkt nach „Fett“ zählt');
});

test('Beschriftung in der Zeile vor der Zahl wird nicht mitgezählt', () => {
  // „pro 100 g“ in derselben Zeile darf nicht als Eiweißwert gelesen werden
  const n = parseLabel('pro 100 g Eiweiß 13,5 g');
  assert.equal(n.prot, 13.5);
});

test('Schreibweisen von Eiweiß, die die Texterkennung liefert', () => {
  for (const w of ['Eiweiß', 'Eiweiss', 'EiweiB', 'Eiweis', 'Protein', 'eiweiß']) {
    assert.equal(parseLabel(`${w} 24,0 g`).prot, 24, w);
  }
});

test('„weniger als“-Angaben', () => {
  assert.equal(parseLabel('davon Zucker < 0,5 g\nKohlenhydrate 2,0 g').sugar, 0.5);
  assert.equal(parseLabel('Ballaststoffe <0,5 g').fiber, 0.5);
});

test('unplausible Werte werden verworfen, nicht übernommen', () => {
  // 2000 kcal pro 100 g gibt es nicht – lieber nichts als Unsinn
  assert.equal(parseLabel('Energie 2000 kcal').kcal, undefined);
  assert.equal(parseLabel('Eiweiß 450 g').prot, undefined);
  assert.equal(parseLabel('Fett 300 g').fat, undefined);
  // Zucker kann nicht mehr sein als Kohlenhydrate
  assert.equal(parseLabel('Kohlenhydrate 5,0 g\ndavon Zucker 40,0 g').sugar, undefined);
});

test('echtes Beispiel: Magerquark', () => {
  const n = parseLabel(`
NÄHRWERTE          pro 100 g
Energie            280 kJ / 67 kcal
Fett               0,3 g
  davon gesättigte Fettsäuren  0,2 g
Kohlenhydrate      4,0 g
  davon Zucker     4,0 g
Eiweiß             12,0 g
Salz               0,05 g`);
  assert.deepEqual(n, { kcal: 67, fat: 0.3, carb: 4, sugar: 4, prot: 12 });
});

test('echtes Beispiel: Haferflocken mit Portionsspalte', () => {
  const n = parseLabel(`
Durchschnittliche Nährwerte   pro 100 g   pro Portion (40 g)
Energie                       1.560 kJ    624 kJ
                              370 kcal    148 kcal
Fett                          7,0 g       2,8 g
  davon gesättigte Fettsäuren 1,3 g       0,5 g
Kohlenhydrate                 58,7 g      23,5 g
  davon Zucker                1,0 g       0,4 g
Ballaststoffe                 10,0 g      4,0 g
Eiweiß                        13,5 g      5,4 g`);
  assert.equal(n.kcal, 370);
  assert.equal(n.prot, 13.5);
  assert.equal(n.carb, 58.7);
  assert.equal(n.sugar, 1);
  assert.equal(n.fat, 7);
  assert.equal(n.fiber, 10);
});

test('verrutschte Zeichen bei kcal', () => {
  assert.equal(parseLabel('Energie 345 kca1').kcal, 345);
  assert.equal(parseLabel('Energie 345 kcaI').kcal, 345);
});

test('Kohlenhydrate mit Trennung oder Zeilenumbruch im Wort', () => {
  assert.equal(parseLabel('Kohlen hydrate 55,0 g').carb, 55);
  assert.equal(parseLabel('Kohlenhydrat 55,0 g').carb, 55);
});

test('leerer oder unbrauchbarer Text gibt ein leeres Ergebnis', () => {
  assert.deepEqual(parseLabel(''), {});
  assert.deepEqual(parseLabel(null), {});
  assert.deepEqual(parseLabel('Zutaten: Wasser, Salz, Aroma'), {});
  assert.deepEqual(parseLabel('%&§ ???'), {});
});

test('pickNumber liest die gewünschte Spalte', () => {
  assert.equal(pickNumber(' 6,5 g 2,0 g'.replace(/,/g, '.'), 0), 6.5);
  assert.equal(pickNumber(' 6.5 g 2.0 g', 1), 2);
  // weniger Spalten als gewünscht → letzte vorhandene
  assert.equal(pickNumber(' 6.5 g', 1), 6.5);
  assert.equal(pickNumber(' keine Zahl ', 0), null);
});

test('plausible prüft die Grenzen', () => {
  assert.equal(plausible('kcal', 345), true);
  assert.equal(plausible('kcal', 0), false);
  assert.equal(plausible('kcal', 1000), false);
  assert.equal(plausible('prot', 0), true);
  assert.equal(plausible('prot', 101), false);
  assert.equal(plausible('kcal', null), false);
  assert.equal(plausible('kcal', NaN), false);
});
