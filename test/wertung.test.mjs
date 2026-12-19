// Tests für die Tagesbewertung im Kalender: Cut/Bulk, ±5 % und ±10 %,
// Zeiträume, Ziel-Verlauf, eingefrorene Tage, Serien und Essenskosten.
import test from 'node:test';
import assert from 'node:assert/strict';
import { core, setItems, item, offsetDay } from './core.mjs';

const {
  wertStufe, tagWertung, phaseAm, phasenClean, verlaufClean, verlaufMerken, verlaufAm,
  tageClean, tageEinfrieren, tagInfo, serie, kostenSpanne, getState, modusNorm, KOSTEN_FAKTOR, today,
} = core;

/* ---------- ein einzelner Wert ---------- */

test('mindestens: genau 95 % ist sehr genau, genau 90 % ungefähr, darunter nicht erreicht', () => {
  assert.equal(wertStufe(152, 160, 'min'), 'genau', '95 % von 160');
  assert.equal(wertStufe(144, 160, 'min'), 'ungefaehr', '90 % von 160');
  assert.equal(wertStufe(143.9, 160, 'min'), 'verfehlt');
  assert.equal(wertStufe(400, 160, 'min'), 'genau', 'mehr ist bei „mindestens“ immer gut');
  // Gleitkomma: 0.95 * 2600 ist nicht exakt darstellbar
  assert.equal(wertStufe(2470, 2600, 'min'), 'genau');
  assert.equal(wertStufe(2340, 2600, 'min'), 'ungefaehr');
});

test('höchstens: genau 105 % ist sehr genau, genau 110 % ungefähr, darüber nicht erreicht', () => {
  assert.equal(wertStufe(52.5, 50, 'max'), 'genau');
  assert.equal(wertStufe(55, 50, 'max'), 'ungefaehr');
  assert.equal(wertStufe(55.1, 50, 'max'), 'verfehlt');
  assert.equal(wertStufe(0, 50, 'max'), 'genau', 'gar kein Zucker ist bei „höchstens“ gut');
});

test('Band (Kalorien im Cut): zu wenig zählt genauso wie zu viel', () => {
  assert.equal(wertStufe(2000, 2000, 'band'), 'genau');
  assert.equal(wertStufe(1900, 2000, 'band'), 'genau', '95 %');
  assert.equal(wertStufe(2100, 2000, 'band'), 'genau', '105 %');
  assert.equal(wertStufe(1800, 2000, 'band'), 'ungefaehr', '90 %');
  assert.equal(wertStufe(2200, 2000, 'band'), 'ungefaehr', '110 %');
  assert.equal(wertStufe(1780, 2000, 'band'), 'verfehlt', '89 %: zu wenig gegessen');
  assert.equal(wertStufe(2220, 2000, 'band'), 'verfehlt', '111 %');
});

test('ein Ziel von 0 oder ohne Ziel zählt nicht mit', () => {
  assert.equal(wertStufe(50, 0, 'min'), null);
  assert.equal(wertStufe(50, undefined, 'max'), null);
  assert.equal(wertStufe(50, -3, 'band'), null);
});

/* ---------- der ganze Tag ---------- */

const ziel = { kcal: 2000, prot: 160, carb: 200, fat: 70, sugar: 50 };

test('Cut: Kalorien im Band, Eiweiß mindestens, KH und Zucker höchstens, Fett zählt nicht', () => {
  const w = tagWertung({ kcal: 2000, prot: 170, carb: 150, fat: 200, sugar: 20 }, ziel, 'cut');
  assert.equal(w.stufe, 'genau', 'viel Fett stört im Cut nicht');
  assert.deepEqual(w.werte.map((x) => x.k), ['kcal', 'prot', 'carb', 'sugar']);
});

test('Bulk: Kalorien, Eiweiß, KH und Fett mindestens, Zucker höchstens', () => {
  const w = tagWertung({ kcal: 2600, prot: 170, carb: 260, fat: 90, sugar: 30 }, ziel, 'bulk');
  assert.equal(w.stufe, 'genau');
  assert.deepEqual(w.werte.map((x) => x.k), ['kcal', 'prot', 'carb', 'fat', 'sugar']);
  // Dieselben Werte im Cut: 130 % Kalorien sind dort nicht erreicht
  assert.equal(tagWertung({ kcal: 2600, prot: 170, carb: 260, fat: 90, sugar: 30 }, ziel, 'cut').stufe, 'verfehlt');
});

test('die Farbe des Tages ist der schlechteste Wert', () => {
  const w = tagWertung({ kcal: 2000, prot: 146, carb: 150, fat: 60, sugar: 20 }, ziel, 'cut');
  assert.equal(w.stufe, 'ungefaehr', 'Eiweiß 91 % zieht den Tag auf „ungefähr“');
  const w2 = tagWertung({ kcal: 2000, prot: 146, carb: 150, fat: 60, sugar: 70 }, ziel, 'cut');
  assert.equal(w2.stufe, 'verfehlt', 'Zucker 140 % zieht ihn auf „nicht erreicht“');
  assert.equal(w2.werte.find((x) => x.k === 'prot').stufe, 'ungefaehr', 'jeder Punkt behält seine eigene Farbe');
});

test('ein leerer Tag ist grau, nicht „sehr genau“ (0 KH und 0 Zucker wären sonst perfekt)', () => {
  assert.equal(tagWertung(null, ziel, 'cut').stufe, 'leer');
  assert.equal(tagWertung({ kcal: 0, prot: 0, carb: 0, fat: 0, sugar: 0 }, ziel, 'cut').stufe, 'leer');
  assert.equal(tagWertung({ kcal: 500 }, {}, 'bulk').stufe, 'leer', 'ganz ohne Ziele gibt es nichts zu bewerten');
});

test('unbekannter Modus fällt auf den Standard zurück', () => {
  assert.equal(modusNorm('halten'), 'bulk');
  assert.equal(modusNorm('cut'), 'cut');
});

/* ---------- Zeiträume ---------- */

test('Zeiträume: der kürzeste gewinnt – Cut Jänner bis April, zwei Wochen Bulk im April', () => {
  const ph = phasenClean([
    { id: 'a', von: '2027-01-01', bis: '2027-04-30', modus: 'cut' },
    { id: 'b', von: '2027-04-10', bis: '2027-04-23', modus: 'bulk' },
  ]);
  assert.equal(phaseAm(ph, '2027-02-15').modus, 'cut');
  assert.equal(phaseAm(ph, '2027-04-15').modus, 'bulk');
  assert.equal(phaseAm(ph, '2027-04-24').modus, 'cut');
  assert.equal(phaseAm(ph, '2027-04-30').modus, 'cut', 'letzter Tag gehört dazu');
  assert.equal(phaseAm(ph, '2027-05-01'), null, 'danach gilt der Standard');
});

test('Zeiträume: gleich lang – der später beginnende, dann der später angelegte', () => {
  const ph = phasenClean([
    { id: 'a', von: '2027-03-01', bis: '2027-03-10', modus: 'cut' },
    { id: 'b', von: '2027-03-05', bis: '2027-03-14', modus: 'bulk' },
  ]);
  assert.equal(phaseAm(ph, '2027-03-07').id, 'b');
  const gleich = phasenClean([
    { id: 'a', von: '2027-03-01', bis: '2027-03-10', modus: 'cut' },
    { id: 'b', von: '2027-03-01', bis: '2027-03-10', modus: 'bulk' },
  ]);
  assert.equal(phaseAm(gleich, '2027-03-07').id, 'b');
});

test('Zeiträume aufräumen: vertauschte Daten werden gedreht, Unsinn fällt weg', () => {
  const ph = phasenClean([
    { von: '2027-04-30', bis: '2027-01-01', modus: 'cut' },
    { von: 'gestern', bis: '2027-01-01', modus: 'cut' },
    { von: '2027-01-01', bis: '2027-01-02', modus: 'halten' },
    null, 'x',
  ]);
  assert.equal(ph.length, 1);
  assert.equal(ph[0].von, '2027-01-01');
  assert.equal(ph[0].bis, '2027-04-30');
  assert.ok(ph[0].id, 'bekommt eine Nummer');
});

/* ---------- Ziel-Verlauf ---------- */

test('jeder Tag behält die Ziele, die an ihm galten', () => {
  let v = verlaufClean([{ ab: '', ziel: { kcal: 2600, prot: 160 }, modus: 'bulk' }]);
  v = verlaufMerken(v, '2027-03-01', { kcal: 2000, prot: 180 }, 'cut');
  assert.equal(verlaufAm(v, '2027-02-28').ziel.kcal, 2600, 'vor der Änderung');
  assert.equal(verlaufAm(v, '2027-02-28').modus, 'bulk');
  assert.equal(verlaufAm(v, '2027-03-01').ziel.kcal, 2000, 'ab dem Tag der Änderung');
  assert.equal(verlaufAm(v, '2027-09-01').modus, 'cut');
  // Zweimal am selben Tag geändert: der letzte Stand zählt, kein doppelter Eintrag
  v = verlaufMerken(v, '2027-03-01', { kcal: 2100, prot: 180 }, 'cut');
  assert.equal(v.length, 2);
  assert.equal(verlaufAm(v, '2027-03-01').ziel.kcal, 2100);
});

test('Verlauf aufräumen: sortiert, kaputte Einträge weg, ohne Eintrag gelten die jetzigen Ziele', () => {
  const v = verlaufClean([
    { ab: '2027-05-01', ziel: { kcal: 1 }, modus: 'cut' },
    { ab: 'irgendwann', ziel: {} },
    { ab: '2027-01-01', ziel: { kcal: 'abc', prot: -5 }, modus: 'bulk' },
  ]);
  assert.deepEqual(v.map((e) => e.ab), ['2027-01-01', '2027-05-01']);
  assert.equal(v[0].ziel.kcal, 0);
  assert.equal(v[0].ziel.prot, 0);
  assert.equal(verlaufAm([], '2027-01-01', { kcal: 1800 }, 'cut').ziel.kcal, 1800);
  assert.equal(verlaufAm(v, '2026-01-01').ziel.kcal, 0, 'vor dem ersten Eintrag gilt der erste');
});

/* ---------- eingefrorene Tage ---------- */

test('vergangene Tage frieren ein: aufgegessene Packung löschen ändert den Tag nicht', () => {
  setItems([item({ id: 'q', start: offsetDay(-3), qty: 600, portion: 100, per: 2 })]);
  assert.equal(tageEinfrieren(), true);
  const S = getState();
  assert.ok(S.tage[offsetDay(-3)], 'vorgestern … eingefroren');
  assert.ok(S.tage[offsetDay(-1)]);
  assert.equal(S.tage[today()], undefined, 'heute bleibt live');
  const vorher = tagInfo(offsetDay(-2));
  assert.equal(vorher.quelle, 'gespeichert');
  S.items = [];
  const nachher = tagInfo(offsetDay(-2));
  assert.equal(nachher.n.kcal, vorher.n.kcal, 'Löschen färbt alte Tage nicht um');
  assert.equal(tagInfo(today()).stufe, 'leer', 'heute rechnet live und ist jetzt leer');
  assert.equal(tageEinfrieren(), false, 'nichts Neues');
});

test('ein leerer vergangener Tag bleibt offen und lässt sich nachtragen', () => {
  setItems([]);
  tageEinfrieren();
  assert.deepEqual(getState().tage, {});
  getState().items = [item({ start: offsetDay(-5), qty: 200, portion: 100, per: 2 })];
  assert.equal(tagInfo(offsetDay(-5)).quelle, 'live', 'nachgetragen');
});

test('eingefrorene Tage aufräumen: nur gültige Tage, nur Zahlen', () => {
  const t = tageClean({ '2027-01-01': { kcal: '2000', prot: 'x', cost: 6.123 }, 'quatsch': { kcal: 1 }, '2027-01-02': 5 });
  assert.deepEqual(Object.keys(t), ['2027-01-01']);
  assert.equal(t['2027-01-01'].kcal, 2000);
  assert.equal(t['2027-01-01'].prot, 0);
  assert.equal(t['2027-01-01'].cost, 6.12);
  assert.deepEqual(tageClean([1, 2]), {});
});

test('Tage nach heute sind „geplant“ und werden nicht bewertet', () => {
  setItems([item({ start: today(), qty: 2000, portion: 100, per: 2 })]);
  const i = tagInfo(offsetDay(2));
  assert.equal(i.quelle, 'plan');
  assert.equal(i.stufe, 'plan');
});

test('tagInfo nimmt den Modus aus dem Zeitraum, sonst aus dem Verlauf', () => {
  setItems([item({ start: today(), qty: 2000, portion: 100, per: 2 })], {
    goals: { kcal: 200, prot: 20, carb: 20, fat: 2, sugar: 2 }, modus: 'bulk',
    phasen: phasenClean([{ von: today(), bis: today(), modus: 'cut' }]),
  });
  assert.equal(tagInfo(today()).modus, 'cut');
  assert.equal(tagInfo(today()).stufe, 'genau', '200 kcal genau getroffen');
});

/* ---------- Serie ---------- */

test('Serie: Tage am Stück mit Ziel erreicht, heute zählt erst, wenn geschafft', () => {
  // 100 kcal/100 g, 2 × 100 g = 200 kcal, 20 g Eiweiß pro Tag
  const goals = { kcal: 200, prot: 20, carb: 20, fat: 2, sugar: 2 };
  setItems([item({ start: offsetDay(-4), qty: 1000, portion: 100, per: 2 })], { goals, modus: 'bulk' });
  assert.equal(serie(), 5, 'vorgestern … heute: 5 Tage');
  // Heute schlecht: dann zählt ab gestern
  setItems([item({ start: offsetDay(-4), qty: 800, portion: 100, per: 2 })], { goals, modus: 'bulk' });
  assert.equal(serie(), 4);
  setItems([], { goals });
  assert.equal(serie(), 0);
});

/* ---------- Essenskosten ---------- */

test('Kosten: Summe, Tage mit Einträgen und Schnitt, nie über heute hinaus', () => {
  // 1000 g für 10 € → 200 g pro Tag = 2 € pro Tag, 5 Tage lang
  setItems([item({ start: offsetDay(-2), qty: 1000, portion: 100, per: 2, price: 10 })]);
  const k = kostenSpanne(offsetDay(-10), offsetDay(10));
  assert.equal(k.tage, 3, 'vorgestern, gestern, heute – die Zukunft zählt nicht');
  assert.ok(Math.abs(k.summe - 6) < 1e-9);
  assert.ok(Math.abs(k.schnitt - 2) < 1e-9);
  assert.deepEqual(kostenSpanne(offsetDay(-30), offsetDay(-20)), { summe: 0, tage: 0, schnitt: 0 });
  assert.equal(KOSTEN_FAKTOR.woche, 7);
  assert.equal(KOSTEN_FAKTOR.jahr, 365);
});

/* ---------- Tagesabschluss ---------- */

test('Tagesabschluss: ein ehrlicher Satz, das Schlimmste zuerst', () => {
  const { tagSatz } = core;
  const z = { kcal: 2000, prot: 160, carb: 200, fat: 70, sugar: 50 };
  assert.equal(tagSatz(tagWertung({ kcal: 2000, prot: 170, carb: 150, fat: 60, sugar: 20 }, z, 'cut')), 'Alle Werte im Ziel.');
  assert.equal(tagSatz(tagWertung({ kcal: 2000, prot: 170, carb: 150, fat: 60, sugar: 56 }, z, 'cut')),
    'Eiweiß gedeckt, aber Zucker 12 % drüber.');
  assert.equal(tagSatz(tagWertung({ kcal: 2300, prot: 140, carb: 150, fat: 60, sugar: 20 }, z, 'cut')),
    'Kalorien 15 % drüber, Eiweiß 13 % drunter.');
  assert.equal(tagSatz(tagWertung(null, z, 'cut')), '', 'leerer Tag: kein Satz');
  assert.equal(tagSatz({ stufe: 'plan', werte: [] }), '');
});

test('Nachtragen an einem schon eingefrorenen Tag ändert ihn, Löschen nicht', () => {
  const { tageFreigeben } = core;
  const reis = item({ id: 'r', start: offsetDay(-3), qty: 1000, portion: 100, per: 2 });
  setItems([reis]);
  tageEinfrieren();
  const S = getState();
  const vorher = S.tage[offsetDay(-1)].kcal;
  // Vergessene Packung für gestern nachgetragen (so ruft es der Editor auf)
  const quark = item({ id: 'q', start: offsetDay(-1), qty: 100, portion: 100, per: 1 });
  assert.equal(tageFreigeben(null, quark), true);
  S.items.push(quark);
  assert.equal(S.tage[offsetDay(-1)], undefined, 'gestern wird neu gerechnet');
  assert.ok(S.tage[offsetDay(-2)], 'vorgestern bleibt eingefroren');
  tageEinfrieren();
  assert.equal(S.tage[offsetDay(-1)].kcal, vorher + 100);
  // Gelöscht wird ohne tageFreigeben: die Tage bleiben, wie sie waren
  S.items = [];
  tageEinfrieren();
  assert.equal(tagInfo(offsetDay(-1)).n.kcal, vorher + 100);
  // Eine Packung, die erst heute beginnt, berührt keine alten Tage
  assert.equal(tageFreigeben(null, item({ start: today() })), false);
});
