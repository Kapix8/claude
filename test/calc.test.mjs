// Tests für die Rechenlogik: grams, coverDays, activeOn, dayFactor, dayTotals
// und die Datumsrechnung über lokale YYYY-MM-DD-Strings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { core, setItems, item, offsetDay } from './core.mjs';

const {
  grams, perDayG, coverDays, activeOn, dayFactor, emptyOn, dayTotals,
  addDays, diffDays, parseYmd, safeYmd, today, fmtDay, r1,
} = core;

/* ---------- Mengen ---------- */

test('grams: Gramm, Milliliter, Stückware', () => {
  assert.equal(grams({ qty: 1000, unit: 'g' }), 1000);
  assert.equal(grams({ qty: 500, unit: 'ml' }), 500);
  assert.equal(grams({ qty: 10, unit: 'stk', piece: 60 }), 600, 'Eier: 10 × 60 g');
  assert.equal(grams({ qty: 6, unit: 'stk', piece: 120 }), 720, 'Bananen: 6 × 120 g');
});

test('grams: Stückware ohne Gramm pro Stück rechnet mit 60 g', () => {
  assert.equal(grams({ qty: 10, unit: 'stk' }), 600);
  assert.equal(grams({ qty: 10, unit: 'stk', piece: 0 }), 600);
});

test('grams: fehlende oder unsinnige Mengen ergeben 0', () => {
  assert.equal(grams({}), 0);
  assert.equal(grams({ qty: '', unit: 'g' }), 0);
  assert.equal(grams({ qty: 'abc', unit: 'g' }), 0);
  assert.equal(grams({ qty: -5, unit: 'g' }), 0);
  assert.equal(grams(null), 0);
  assert.equal(grams(undefined), 0);
});

test('grams nimmt deutsche Kommazahlen an', () => {
  assert.equal(grams({ qty: '1,5', unit: 'g' }), 1.5);
});

/* ---------- Aufteilung ---------- */

test('perDayG: Portion mal Portionen pro Tag', () => {
  assert.equal(perDayG({ portion: 150, per: 2 }), 300);
  assert.equal(perDayG({ portion: 150, per: 1 }), 150);
});

test('perDayG: Portion 0 oder Portionen 0 heißt „nur Vorrat“', () => {
  assert.equal(perDayG({ portion: 0, per: 2 }), 0, 'Portion 0');
  assert.equal(perDayG({ portion: 150, per: 0 }), 0, 'Portionen pro Tag 0');
  assert.equal(perDayG({ portion: 0, per: 0 }), 0);
  assert.equal(perDayG({}), 0);
  assert.equal(perDayG(null), 0);
});

test('coverDays: wie lange reicht es', () => {
  assert.equal(coverDays(item({ qty: 1000, portion: 100, per: 2 })), 5);
  assert.equal(coverDays(item({ qty: 1000, portion: 150, per: 1 })), 1000 / 150);
  assert.equal(coverDays(item({ qty: 10, unit: 'stk', piece: 60, portion: 120, per: 1 })), 5, '10 Eier à 60 g, 2 Stück am Tag');
});

test('coverDays: ohne Aufteilung oder ohne Menge ist es 0', () => {
  assert.equal(coverDays(item({ portion: 0 })), 0);
  assert.equal(coverDays(item({ per: 0 })), 0);
  assert.equal(coverDays(item({ qty: 0 })), 0);
  assert.equal(coverDays({}), 0);
});

test('Division durch 0 kommt nirgends vor', () => {
  // Portion 0 war der Fall aus der Anleitung
  const it = item({ portion: 0, per: 0, qty: 0 });
  assert.equal(coverDays(it), 0);
  assert.equal(activeOn(it, today()), false);
  assert.equal(dayFactor(it, today()), 0);
  assert.equal(emptyOn(it), '');
});

/* ---------- Welcher Tag zählt ---------- */

test('activeOn: vom Starttag bis zum letzten Tag', () => {
  const it = item({ qty: 1000, portion: 100, per: 2, start: today() }); // reicht 5 Tage
  assert.equal(activeOn(it, offsetDay(0)), true, 'Tag 1');
  assert.equal(activeOn(it, offsetDay(4)), true, 'Tag 5 ist der letzte');
  assert.equal(activeOn(it, offsetDay(5)), false, 'Tag 6 nicht mehr');
  assert.equal(activeOn(it, offsetDay(-1)), false, 'vor dem Start nicht');
});

test('activeOn: Startdatum in der Zukunft', () => {
  const it = item({ qty: 1000, portion: 100, per: 2, start: offsetDay(3) });
  assert.equal(activeOn(it, today()), false);
  assert.equal(activeOn(it, offsetDay(2)), false);
  assert.equal(activeOn(it, offsetDay(3)), true, 'ab dem Starttag');
  assert.equal(activeOn(it, offsetDay(7)), true, 'Tag 5 ab Start');
  assert.equal(activeOn(it, offsetDay(8)), false);
});

test('activeOn: angebrochener letzter Tag zählt noch mit', () => {
  // 250 g, 100 g am Tag → reicht 2,5 Tage: Tag 1, 2 voll, Tag 3 halb
  const it = item({ qty: 250, portion: 100, per: 1, start: today() });
  assert.equal(coverDays(it), 2.5);
  assert.equal(activeOn(it, offsetDay(0)), true);
  assert.equal(activeOn(it, offsetDay(1)), true);
  assert.equal(activeOn(it, offsetDay(2)), true, 'Resttag');
  assert.equal(activeOn(it, offsetDay(3)), false);
});

test('activeOn: Vorrat reicht nicht einmal einen Tag', () => {
  const it = item({ qty: 30, portion: 100, per: 1, start: today() });
  assert.equal(coverDays(it), 0.3);
  assert.equal(activeOn(it, offsetDay(0)), true, 'der angebrochene Tag zählt');
  assert.equal(activeOn(it, offsetDay(1)), false);
  assert.equal(dayFactor(it, offsetDay(0)), 0.3);
});

test('activeOn: genau ganze Tage, kein Tag zu viel', () => {
  const it = item({ qty: 500, portion: 100, per: 1, start: today() });
  assert.equal(coverDays(it), 5);
  assert.equal(activeOn(it, offsetDay(4)), true, 'Tag 5');
  assert.equal(activeOn(it, offsetDay(5)), false, 'Tag 6 wäre leer');
});

test('dayFactor: voller Tag = 1, Resttag = Bruchteil', () => {
  const it = item({ qty: 250, portion: 100, per: 1, start: today() });
  assert.equal(dayFactor(it, offsetDay(0)), 1);
  assert.equal(dayFactor(it, offsetDay(1)), 1);
  assert.equal(dayFactor(it, offsetDay(2)), 0.5, 'halber Resttag');
  assert.equal(dayFactor(it, offsetDay(3)), 0, 'danach nichts mehr');
  assert.equal(dayFactor(it, offsetDay(-1)), 1, 'vor dem Start ist egal, activeOn blockt');
});

test('emptyOn: erster Tag ohne Vorrat', () => {
  assert.equal(emptyOn(item({ qty: 500, portion: 100, per: 1, start: today() })), offsetDay(5));
  assert.equal(emptyOn(item({ qty: 250, portion: 100, per: 1, start: today() })), offsetDay(3), '2,5 Tage → am 3. Tag (ab 0) leer');
  assert.equal(emptyOn(item({ portion: 0 })), '', 'ohne Aufteilung gibt es kein Enddatum');
});

test('fehlendes Startdatum wird wie heute behandelt', () => {
  // So etwas kommt aus alten Sicherungen
  const it = { qty: 1000, unit: 'g', portion: 100, per: 2, n: { prot: 10 } };
  assert.equal(activeOn(it, today()), true);
  assert.equal(dayFactor(it, today()), 1);
  assert.equal(emptyOn(it), offsetDay(5));
});

/* ---------- Tagessummen ---------- */

test('dayTotals: Nährwerte eines Tages', () => {
  setItems([item({ name: 'Magerquark', qty: 1000, portion: 250, per: 2, n: { kcal: 67, prot: 12, carb: 4, sugar: 4, fat: 0.3, fiber: 0 } })]);
  const { t, rows } = dayTotals(today());
  assert.equal(rows.length, 1);
  assert.equal(r1(t.prot), 60, '500 g am Tag × 12 g/100 g');
  assert.equal(r1(t.kcal), 335);
  assert.equal(r1(t.carb), 20);
  assert.equal(r1(t.fat), 1.5);
});

test('dayTotals: Kosten pro Tag anteilig', () => {
  setItems([item({ qty: 1000, portion: 100, per: 1, price: 10 })]);
  const { t } = dayTotals(today());
  assert.equal(r1(t.cost), 1, '10 € für 1000 g, 100 g am Tag');
});

test('dayTotals: Produkte, die nur im Vorrat liegen, zählen nicht', () => {
  setItems([item({ portion: 0 }), item({ per: 0 })]);
  const { t, rows } = dayTotals(today());
  assert.equal(rows.length, 0);
  assert.equal(t.prot, 0);
});

test('dayTotals: Resttag wird anteilig gerechnet', () => {
  setItems([item({ qty: 150, portion: 100, per: 1, n: { prot: 20 } })]);
  const d2 = dayTotals(offsetDay(1));
  assert.equal(d2.rows.length, 1);
  assert.equal(d2.rows[0].f, 0.5);
  assert.equal(r1(d2.t.prot), 10, 'halbe Portion = halbes Eiweiß');
});

test('dayTotals: mehrere Produkte addieren sich', () => {
  setItems([
    item({ name: 'A', qty: 1000, portion: 100, per: 1, n: { prot: 20 } }),
    item({ name: 'B', qty: 1000, portion: 200, per: 1, n: { prot: 10 } }),
  ]);
  const { t, rows } = dayTotals(today());
  assert.equal(rows.length, 2);
  assert.equal(r1(t.prot), 40, '20 g + 20 g');
});

test('dayTotals: leerer Vorrat', () => {
  setItems([]);
  const { t, rows } = dayTotals(today());
  assert.equal(rows.length, 0);
  for (const k of ['kcal', 'prot', 'carb', 'sugar', 'fat', 'fiber', 'cost']) assert.equal(t[k], 0, k);
});

test('dayTotals: kaputte Einträge bringen nichts durcheinander', () => {
  setItems([
    item({ qty: 1000, portion: 100, per: 1, n: { prot: 20 } }),
    { id: 'x', qty: 'abc', unit: 'g', portion: 'x', per: null },
    { id: 'y' },
  ]);
  const { t, rows } = dayTotals(today());
  assert.equal(rows.length, 1);
  assert.equal(r1(t.prot), 20);
  assert.ok(Number.isFinite(t.kcal));
});

test('dayTotals: Stückware', () => {
  // 10 Eier à 60 g, 2 Stück (120 g) am Tag → 5 Tage
  setItems([item({ name: 'Eier', qty: 10, unit: 'stk', piece: 60, portion: 120, per: 1, n: { prot: 12.5, kcal: 145 } })]);
  assert.equal(coverDays(core.getState().items[0]), 5);
  const { t } = dayTotals(today());
  assert.equal(r1(t.prot), 15, '120 g × 12,5 g/100 g');
});

/* ---------- Datum ---------- */

test('addDays und diffDays passen zusammen', () => {
  assert.equal(addDays('2026-01-01', 1), '2026-01-02');
  assert.equal(addDays('2026-01-31', 1), '2026-02-01');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(diffDays('2026-01-01', '2026-01-08'), 7);
  assert.equal(diffDays('2026-01-08', '2026-01-01'), -7);
  assert.equal(diffDays('2026-01-01', '2026-01-01'), 0);
});

test('Schaltjahr', () => {
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2028-02-29', 1), '2028-03-01');
  assert.equal(diffDays('2028-02-01', '2028-03-01'), 29);
  assert.equal(addDays('2026-02-28', 1), '2026-03-01', 'kein Schaltjahr');
});

test('Zeitumstellung verschiebt keinen Tag', () => {
  // Ende März und Ende Oktober haben in Mitteleuropa 23- und 25-Stunden-Tage.
  // Die Rechnung läuft über lokale Datumsstrings, darum darf nichts verrutschen.
  assert.equal(addDays('2026-03-28', 1), '2026-03-29');
  assert.equal(addDays('2026-03-29', 1), '2026-03-30');
  assert.equal(diffDays('2026-03-28', '2026-03-30'), 2);
  assert.equal(addDays('2026-10-24', 1), '2026-10-25');
  assert.equal(addDays('2026-10-25', 1), '2026-10-26');
  assert.equal(diffDays('2026-10-24', '2026-10-26'), 2);
  // über die ganze Umstellung hinweg
  assert.equal(diffDays('2026-03-01', '2026-11-01'), 245);
  assert.equal(addDays('2026-03-01', 245), '2026-11-01');
});

test('ein Produkt über die Zeitumstellung hinweg', () => {
  const it = item({ qty: 1000, portion: 100, per: 1, start: '2026-03-27' }); // 10 Tage
  assert.equal(activeOn(it, '2026-03-27'), true);
  assert.equal(activeOn(it, '2026-03-29'), true, 'Tag der Umstellung');
  assert.equal(activeOn(it, '2026-04-05'), true, 'Tag 10');
  assert.equal(activeOn(it, '2026-04-06'), false, 'Tag 11');
  assert.equal(emptyOn(it), '2026-04-06');
});

test('parseYmd lehnt Unsinn ab, safeYmd fängt ihn auf', () => {
  assert.equal(parseYmd('2026-01-01') instanceof Date, true);
  assert.equal(parseYmd(''), null);
  assert.equal(parseYmd('heute'), null);
  assert.equal(parseYmd(null), null);
  assert.equal(parseYmd(undefined), null);
  // Ein Datum, das es nicht gibt, ist keines. Vorher wurde der 30. Februar
  // klaglos übernommen und dann als 2. März gerechnet – gespeichert stand
  // etwas anderes als angezeigt wurde.
  assert.equal(parseYmd('2026-13-45'), null, '13. Monat, 45. Tag');
  assert.equal(parseYmd('2026-02-30'), null, 'den 30. Februar gibt es nicht');
  assert.equal(parseYmd('2026-04-31'), null, 'der April hat 30 Tage');
  assert.equal(parseYmd('2026-02-29'), null, '2026 ist kein Schaltjahr');
  assert.equal(parseYmd('2028-02-29') instanceof Date, true, '2028 schon');
  assert.equal(safeYmd('2026-02-30'), today(), 'und wird auf heute zurückgesetzt');
  assert.equal(safeYmd('2026-01-01'), '2026-01-01');
  assert.equal(safeYmd('Unsinn'), today());
  assert.equal(safeYmd(undefined), today());
});

test('kaputte Datumsangaben rechnen keine NaN-Tage', () => {
  assert.equal(diffDays('Unsinn', '2026-01-01'), 0);
  assert.equal(diffDays('2026-01-01', null), 0);
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(addDays('Unsinn', 3)), 'fällt auf heute zurück');
});

test('fmtDay beschriftet gestern, heute, morgen', () => {
  assert.equal(fmtDay(today()), 'Heute');
  assert.equal(fmtDay(offsetDay(1)), 'Morgen');
  assert.equal(fmtDay(offsetDay(-1)), 'Gestern');
  assert.match(fmtDay('2026-01-05'), /^Mo, 5\.1\.$/);
  assert.equal(fmtDay('Unsinn'), '—');
});

// Wer fünf Becher Magerquark im Vorrat hat, soll nicht fünf gleiche Zeilen
// sehen. Gleich heisst: derselbe Name UND dieselbe Packungsgroesse – ein Kilo
// Magerquark ist etwas anderes als ein 500-g-Becher, auch wenn dasselbe
// drinsteckt.
test('Vorrat: gleiche Packungen landen in einer Gruppe', () => {
  const g = core.vorratGruppen([
    { id: '1', name: 'Magerquark', qty: 500, unit: 'g' },
    { id: '2', name: 'Magerquark', qty: 500, unit: 'g' },
    { id: '3', name: 'Magerquark', qty: 1000, unit: 'g' },
    { id: '4', name: 'Haferflocken', qty: 1000, unit: 'g' },
  ]);
  assert.deepEqual(g.map((x) => x.items.length), [2, 1, 1],
    'zwei 500er zusammen, das Kilo und die Haferflocken je für sich');
  assert.deepEqual(g[0].items.map((i) => i.id), ['1', '2']);
});

test('Vorrat: Gross- und Kleinschreibung und Leerzeichen trennen nicht', () => {
  const g = core.vorratGruppen([
    { id: '1', name: 'Magerquark', qty: 500, unit: 'g' },
    { id: '2', name: '  magerquark ', qty: 500, unit: 'g' },
    { id: '3', name: 'Mager  quark', qty: 500, unit: 'g' },
  ]);
  assert.equal(g.length, 2, '„Magerquark“ und „ magerquark “ sind dasselbe');
  assert.equal(g[0].items.length, 2);
  assert.equal(g[1].items.length, 1, '„Mager quark“ mit Lücke ist etwas anderes');
});

test('Vorrat: verschiedene Einheiten bleiben getrennt', () => {
  const g = core.vorratGruppen([
    { id: '1', name: 'Ei', qty: 6, unit: 'stk' },
    { id: '2', name: 'Ei', qty: 6, unit: 'g' },
  ]);
  assert.equal(g.length, 2, '6 Stück und 6 Gramm sind nicht dasselbe');
});

// Dieselbe Regel muss auch über Heute und die Mahlzeiten laufen. Dort sind die
// Eintraege keine Produkte, sondern Portionen mit dem Produkt daran – deshalb
// nimmt vorratGruppen einen Zugriff entgegen. Ein Format, nicht zwei.
test('dieselbe Gruppierung laeuft auch ueber Portionen', () => {
  const skyr = (id) => ({ it: { id, name: 'Skyr', qty: 500, unit: 'g' }, g: 150, f: 1 });
  const g = core.vorratGruppen(
    [skyr('1'), skyr('2'), { it: { id: '3', name: 'Reis', qty: 1000, unit: 'g' }, g: 80, f: 1 }],
    (e) => e.it,
  );
  assert.deepEqual(g.map((x) => x.items.length), [2, 1]);
  assert.deepEqual(g[0].items.map((e) => e.it.id), ['1', '2'],
    'die Portionen bleiben als Portionen in der Gruppe stehen');
  assert.equal(g[0].items.reduce((a, e) => a + e.g, 0), 300, 'und lassen sich zusammenzaehlen');
});

test('Vorrat: ohne Eintraege keine Gruppen, und nichts stürzt ab', () => {
  assert.deepEqual(core.vorratGruppen([]), []);
  assert.deepEqual(core.vorratGruppen(null), []);
  assert.deepEqual(core.vorratGruppen([{}]).length, 1, 'auch ein leerer Eintrag bekommt eine Gruppe');
});
