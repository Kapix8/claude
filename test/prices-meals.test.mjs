// Tests für die Lebensmittel-Erkennung, die Preis-Richtwerte und die
// Aufteilung auf Mahlzeiten.
import test from 'node:test';
import assert from 'node:assert/strict';
import { core, setItems, item } from './core.mjs';

const { findFood, priceAt, priceAuto, logPrice, guessMeal, mealKeys, normMeals, mealPlan, mealTotals, today, addDays, FOODS, STORES, MEALS, r1 } = core;

/* ---------- Lebensmittel finden ---------- */

test('findFood erkennt die gängigen Namen', () => {
  assert.equal(findFood('Reis (Langkorn)').name, 'Reis (Langkorn)');
  assert.equal(findFood('Magerquark').name, 'Magerquark');
  assert.equal(findFood('Topfen').name, 'Magerquark', 'österreichisch');
  assert.equal(findFood('Hühnerbrust').name, 'Hühnerbrust');
  assert.equal(findFood('Hendlbrust').name, 'Hühnerbrust', 'Dialekt');
  assert.equal(findFood('Faschiertes').name, 'Rinderhack');
  assert.equal(findFood('Erdäpfel').name, 'Kartoffeln');
  assert.equal(findFood('Haferflocken').name, 'Haferflocken');
});

test('findFood ist bei Unbekanntem ehrlich', () => {
  assert.equal(findFood('Schokokuchen mit Streuseln'), null);
  assert.equal(findFood(''), null);
  assert.equal(findFood(null), null);
  assert.equal(findFood('xyz'), null);
});

test('findFood gibt immer denselben Eintrag zurück (für den Preisvergleich)', () => {
  // priceAt vergleicht mit === , darum muss es dieselbe Referenz sein
  assert.equal(findFood('Topfen'), findFood('Magerquark'));
  assert.ok(FOODS.includes(findFood('Reis')));
});

test('die eingebaute Liste ist in sich stimmig', () => {
  assert.ok(FOODS.length >= 40, 'rund 45 Grundnahrungsmittel');
  for (const f of FOODS) {
    assert.ok(f.name && typeof f.name === 'string', 'Name');
    assert.ok(f.pack > 0, `Packungsgröße fehlt: ${f.name}`);
    assert.ok(['g', 'ml', 'stk'].includes(f.unit), `Einheit: ${f.name}`);
    assert.ok(f.at > 0 && f.kl > 0, `Preise: ${f.name}`);
    assert.ok(f.kl <= f.at, `Kaufland sollte nicht teurer sein: ${f.name}`);
    for (const k of ['kcal', 'prot', 'carb', 'sugar', 'fat']) {
      assert.ok(f.n[k] >= 0 && f.n[k] <= 950, `${k} unplausibel: ${f.name}`);
    }
    assert.ok(f.n.sugar <= f.n.carb + 0.01, `mehr Zucker als Kohlenhydrate: ${f.name}`);
    if (f.unit === 'stk') assert.ok(f.piece > 0, `Gramm pro Stück fehlen: ${f.name}`);
    // Grobe Plausibilität der Energie aus den Makros (±25 %)
    const kcalCalc = f.n.carb * 4 + f.n.prot * 4 + f.n.fat * 9;
    if (f.n.kcal > 50) {
      assert.ok(Math.abs(kcalCalc - f.n.kcal) / f.n.kcal < 0.25, `kcal passen nicht zu den Makros: ${f.name} (${f.n.kcal} vs. ${Math.round(kcalCalc)})`);
    }
  }
});

/* ---------- Preise ---------- */

test('priceAt schätzt aus der eingebauten Liste', () => {
  setItems([]);
  const p = priceAt('Reis', 'Spar', 1000);
  assert.equal(p.src, 'schätzung');
  assert.equal(r1(p.p), 2, 'Richtwert 1,99 € für 1 kg');
});

test('priceAt rechnet die Menge anteilig', () => {
  setItems([]);
  assert.equal(r1(priceAt('Reis', 'Spar', 500).p), 1, 'halbe Packung, halber Preis');
  assert.equal(r1(priceAt('Reis', 'Spar', 2000).p), 4);
});

test('priceAt kennt die Preisniveaus der Geschäfte', () => {
  setItems([]);
  const spar = priceAt('Reis', 'Spar', 1000).p;
  const hofer = priceAt('Reis', 'Hofer', 1000).p;
  const sutterluety = priceAt('Reis', 'Sutterlüty', 1000).p;
  const kaufland = priceAt('Reis', 'Kaufland Lindau', 1000).p;
  assert.ok(hofer < spar, 'Diskonter billiger als Spar');
  assert.ok(sutterluety > spar, 'Sutterlüty teurer');
  assert.ok(kaufland < hofer, 'Kaufland Lindau am billigsten');
});

test('priceAt gibt null, wenn es nichts zu schätzen gibt', () => {
  setItems([]);
  assert.equal(priceAt('Schokokuchen', 'Spar', 500), null);
  assert.equal(priceAt('Reis', 'Spar', 0), null, 'ohne Menge kein Preis');
  assert.equal(priceAt('Reis', 'Spar', -1), null);
});

test('eigene Preise schlagen die Schätzung', () => {
  setItems([]);
  logPrice('Reis', 'Hofer', 1.2, 1000);
  const p = priceAt('Reis', 'Hofer', 1000);
  assert.equal(p.src, 'eigen');
  assert.equal(r1(p.p), 1.2);
  // und sie gelten auch für eine andere Menge
  assert.equal(r1(priceAt('Reis', 'Hofer', 500).p), 0.6);
  // aber nicht für ein anderes Geschäft
  assert.equal(priceAt('Reis', 'Spar', 1000).src, 'schätzung');
});

test('eigene Preise gelten auch für Synonyme desselben Produkts', () => {
  setItems([]);
  logPrice('Topfen', 'Spar', 0.5, 250);
  const p = priceAt('Magerquark', 'Spar', 250);
  assert.equal(p.src, 'eigen', 'Topfen und Magerquark sind dasselbe');
  assert.equal(r1(p.p), 0.5);
});

test('der zuletzt eingetragene Preis gilt', () => {
  setItems([]);
  logPrice('Reis', 'Hofer', 1.2, 1000);
  logPrice('Reis', 'Hofer', 1.5, 1000);
  assert.equal(r1(priceAt('Reis', 'Hofer', 1000).p), 1.5);
});

test('alte Preise (älter als 120 Tage) zählen nicht mehr', () => {
  setItems([], { prices: [{ k: 'reis', store: 'Hofer', price: 0.5, g: 1000, date: addDays(today(), -200) }] });
  assert.equal(priceAt('Reis', 'Hofer', 1000).src, 'schätzung');
});

test('logPrice schreibt nur brauchbare Einträge', () => {
  setItems([]);
  logPrice('Reis', 'Hofer', 0, 1000);
  logPrice('Reis', 'Hofer', 1.2, 0);
  logPrice('Reis', '', 1.2, 1000);
  assert.equal(core.getState().prices.length, 0);
  logPrice('Reis', 'Hofer', 1.2, 1000);
  assert.equal(core.getState().prices.length, 1);
});

test('priceAt überlebt kaputte Preiseinträge', () => {
  setItems([], { prices: [{ k: 'reis', store: 'Hofer', price: 1.2, g: 0, date: today() }, null, {}] });
  const p = priceAt('Reis', 'Hofer', 1000);
  assert.equal(p.src, 'schätzung', 'ein Eintrag mit 0 g wird übersprungen');
  assert.ok(Number.isFinite(p.p));
});

test('alle Geschäfte liefern einen Preis für ein bekanntes Produkt', () => {
  setItems([]);
  for (const st of STORES) {
    const p = priceAt('Haferflocken', st, 500);
    assert.ok(p && p.p > 0, st);
  }
});

/* ---------- Mahlzeiten ---------- */

test('guessMeal ordnet nach dem Namen zu', () => {
  assert.equal(guessMeal('Haferflocken'), 'f');
  assert.equal(guessMeal('Magerquark'), 'f');
  assert.equal(guessMeal('Vollkornbrot'), 'f');
  assert.equal(guessMeal('Whey Proteinpulver'), 's');
  assert.equal(guessMeal('Mandeln'), 's');
  assert.equal(guessMeal('Bananen'), 's');
  assert.equal(guessMeal('Reis (Langkorn)'), 'x', 'Beilagen über den Tag verteilt');
  assert.equal(guessMeal('Kartoffeln'), 'x');
  assert.equal(guessMeal('Hühnerbrust'), 'x', 'nichts Passendes → verteilt');
  assert.equal(guessMeal(''), 'x');
});

test('eigene Wahl schlägt die Vermutung', () => {
  assert.deepEqual(mealKeys({ name: 'Haferflocken', meal: ['a'] }), ['a']);
  assert.deepEqual(mealKeys({ name: 'Haferflocken', meal: [] }), ['f'], 'leer heißt automatisch');
  assert.deepEqual(mealKeys({ name: 'Haferflocken', meal: ['quatsch'] }), ['f'], 'nur Unsinn → automatisch');
  assert.deepEqual(mealKeys({ name: 'Reis', meal: [], per: 2 }), ['m', 'a'], 'Beilage automatisch auf Mittag und Abend');
  assert.deepEqual(mealKeys({ name: 'Reis', meal: [], per: 3 }), ['f', 'm', 'a'], 'drei Portionen → drei Mahlzeiten');
});

test('mehrere Mahlzeiten lassen sich zugleich wählen', () => {
  // Der Wunsch: „Wenn ich Frühstück und abends will, klicke ich beide an.“
  assert.deepEqual(mealKeys({ name: 'Magerquark', meal: ['f', 'a'] }), ['f', 'a']);
  assert.deepEqual(mealKeys({ name: 'Irgendwas', meal: ['f', 'm', 'a', 's'] }), ['f', 'm', 'a', 's'],
    'alle vier sind erlaubt');
  // Die Reihenfolge ist immer die des Tages, egal wie angeklickt wurde
  assert.deepEqual(mealKeys({ name: 'Irgendwas', meal: ['s', 'f'] }), ['f', 's']);
  // Doppelte Angaben zählen einmal
  assert.deepEqual(normMeals(['a', 'a', 'f']), ['f', 'a']);
});

test('alte Mahlzeit-Angaben werden übersetzt', () => {
  // Früher war meal ein einzelner Buchstabe. Alte Daten und alte
  // Sicherungsdateien müssen weiter stimmen.
  assert.deepEqual(normMeals('f'), ['f'], 'einzelner Buchstabe wird Liste');
  assert.deepEqual(normMeals('s'), ['s']);
  assert.deepEqual(normMeals(''), [], 'leer bleibt automatisch');
  assert.deepEqual(normMeals('quatsch'), [], 'Unsinn wird automatisch');
  assert.deepEqual(normMeals(undefined), []);
  // „über den Tag verteilt“ behält genau die alte Bedeutung
  assert.deepEqual(normMeals('x', 2), ['m', 'a'], 'zwei Portionen: Mittag und Abend');
  assert.deepEqual(normMeals('x', 3), ['f', 'm', 'a'], 'ab drei Portionen: drei Mahlzeiten');
});

test('mealPlan teilt eine Tagesration auf die gewählten Mahlzeiten', () => {
  // 300 g am Tag auf Frühstück und Abend → 150 g je Mahlzeit
  setItems([item({ name: 'Magerquark', qty: 3000, portion: 150, per: 2, meal: ['f', 'a'],
    n: { prot: 12, kcal: 67 } })]);
  const plan = mealPlan(today());
  assert.equal(plan.f.length, 1);
  assert.equal(plan.a.length, 1);
  assert.equal(plan.f[0].g, 150);
  assert.equal(plan.a[0].g, 150);
  assert.equal(plan.m.length, 0, 'Mittag bleibt frei');
  assert.equal(plan.s.length, 0);
  assert.equal(r1(mealTotals(plan.f).prot), 18, '150 g mal 12 g/100 g');
});

test('priceAuto nimmt den günstigsten Schätzwert über alle Geschäfte', () => {
  const g = 1000;
  const auto = priceAuto('Magerquark', g);
  assert.ok(auto, 'es kommt ein Preis heraus');
  const alle = STORES.map((st) => priceAt('Magerquark', st, g)).filter(Boolean).map((p) => p.p);
  assert.ok(alle.length > 1, 'mehrere Geschäfte haben einen Preis');
  assert.equal(auto.p, Math.min(...alle), 'und zwar der niedrigste');
  assert.ok(STORES.includes(auto.store), 'das Geschäft wird mitgeliefert');
  assert.equal(priceAuto('Gibtesnichtgibtesnicht', g), null, 'Unbekanntes ergibt keinen Preis');
});

test('mealPlan verteilt die Tagesportionen', () => {
  setItems([
    item({ name: 'Haferflocken', qty: 1000, portion: 100, per: 1, n: { prot: 13.5, kcal: 370 } }),
    item({ name: 'Hühnerbrust', qty: 1000, portion: 150, per: 2, n: { prot: 23, kcal: 110 } }),
  ]);
  const plan = mealPlan(today());
  assert.equal(plan.f.length, 1, 'Haferflocken zum Frühstück');
  assert.equal(plan.f[0].it.name, 'Haferflocken');
  assert.equal(plan.m.length, 1, 'Hühnerbrust auf Mittag');
  assert.equal(plan.a.length, 1, '… und Abend');
  assert.equal(plan.m[0].g, 150, '300 g am Tag, halbiert');
  assert.equal(plan.a[0].g, 150);
  assert.equal(plan.s.length, 0);
});

test('mealPlan: drei Portionen am Tag gehen auf drei Mahlzeiten', () => {
  setItems([item({ name: 'Reis', qty: 3000, portion: 100, per: 3, n: { prot: 7 } })]);
  const plan = mealPlan(today());
  assert.equal(plan.f.length, 1);
  assert.equal(plan.m.length, 1);
  assert.equal(plan.a.length, 1);
  assert.equal(r1(plan.f[0].g), 100, '300 g auf drei Mahlzeiten');
});

test('mealPlan: fest zugeordnete Produkte landen nur dort', () => {
  setItems([item({ name: 'Proteinpudding', qty: 1000, portion: 200, per: 1, meal: 's', n: { prot: 10 } })]);
  const plan = mealPlan(today());
  assert.equal(plan.s.length, 1);
  assert.equal(plan.s[0].g, 200);
  for (const k of ['f', 'm', 'a']) assert.equal(plan[k].length, 0, k);
});

test('mealPlan: die Summe bleibt die Tagesmenge', () => {
  setItems([
    item({ name: 'Reis', qty: 3000, portion: 100, per: 3, n: { prot: 7 } }),
    item({ name: 'Magerquark', qty: 1000, portion: 250, per: 2, n: { prot: 12 } }),
  ]);
  const plan = mealPlan(today());
  const sumG = MEALS.reduce((a, [k]) => a + plan[k].reduce((b, x) => b + x.g, 0), 0);
  assert.equal(r1(sumG), 800, '300 g Reis + 500 g Quark');
  const sumProt = MEALS.reduce((a, [k]) => a + mealTotals(plan[k]).prot, 0);
  assert.equal(r1(sumProt), r1(core.dayTotals(today()).t.prot), 'nichts geht verloren, nichts kommt dazu');
});

test('mealPlan: leerer Tag', () => {
  setItems([]);
  const plan = mealPlan(today());
  for (const [k] of MEALS) assert.deepEqual(plan[k], [], k);
  assert.deepEqual(mealTotals([]), { kcal: 0, prot: 0 });
});

test('mealTotals rechnet Eiweiß und Kalorien', () => {
  const list = [{ it: item({ n: { prot: 20, kcal: 200 } }), g: 150 }];
  const t = mealTotals(list);
  assert.equal(r1(t.prot), 30);
  assert.equal(r1(t.kcal), 300);
});

/* ---------------------------------------------------------------------------
 * Anzeigename aus Open Food Facts.
 * Entstanden aus einer echten Abfrage: Barcode 7622300318109 liefert Marke
 * „Philadelphia“ und Produktname „Philadelphia“ – stumpf aneinandergehängt
 * stand „Philadelphia Philadelphia“ im Editor.
 * ------------------------------------------------------------------------ */
test('produktName: Marke nur voranstellen, wenn sie nicht schon drinsteht', () => {
  const { produktName } = core;
  // Der Fall aus der echten Abfrage
  assert.equal(produktName('Philadelphia', 'Philadelphia', '7622300318109'), 'Philadelphia');
  // Marke steht schon vorne / hinten / in der Mitte
  assert.equal(produktName('Philadelphia', 'Philadelphia Original', '1'), 'Philadelphia Original');
  assert.equal(produktName('Spar', 'Kefir Natur Spar', '1'), 'Kefir Natur Spar');
  assert.equal(produktName('Spar', 'Joghurt Spar Natur', '1'), 'Joghurt Spar Natur');
  // Groß-/Kleinschreibung und Sonderzeichen dürfen nicht täuschen
  assert.equal(produktName('NÖM', 'nöm Fasten Topfen', '1'), 'nöm Fasten Topfen');
  // Normalfall: Marke gehört davor
  assert.equal(produktName('Felix', 'Ketchup', '1'), 'Felix Ketchup');
  assert.equal(produktName('Spar', 'Kefir Natur', '1'), 'Spar Kefir Natur');
  // „Spargel“ enthält „Spar“, ist aber ein anderes Wort – Marke muss davor
  assert.equal(produktName('Spar', 'Spargel', '1'), 'Spar Spargel');
  // Nur eines von beidem vorhanden
  assert.equal(produktName('', 'Topfen', '1'), 'Topfen');
  assert.equal(produktName('Hofer', '', '1'), 'Hofer');
  // Gar nichts: Platzhalter mit Barcode
  assert.equal(produktName('', '', '9001234567890'), 'Produkt 9001234567890');
  assert.equal(produktName(null, undefined, ''), 'Produkt');
});
