/* Gewicht: Kalenderwochen, Durchschnitte und die Kurve.
 *
 * Die Kalenderwoche ist hier der heikle Teil. Sie laeuft nicht mit dem
 * Kalenderjahr gleich: der 1. Januar 2027 gehoert noch zur KW 53 von 2026.
 * Wer stattdessen nach Jahr und Woche getrennt gruppiert, zerreisst genau
 * diese Woche – darum stehen unten echte Daten rund um den Jahreswechsel.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { core } from './core.mjs';

const {
  isoWeek, isoWeekKey, wochenStart, weightClean, weightVon, weightSpanne,
  weightWeeks, weightTrend, weightChart, weightNaechster, istUhrzeit, W_RANGES,
} = core;

const w = (d, kg, t = '07:30') => ({ d, kg, t });

test('isoWeek zaehlt wie ISO 8601 – auch ueber den Jahreswechsel', () => {
  const faelle = [
    ['2026-12-17', 2026, 51, 'ein Donnerstag mitten im Jahr'],
    ['2026-12-14', 2026, 51, 'der Montag derselben Woche'],
    ['2026-12-20', 2026, 51, 'der Sonntag derselben Woche gehoert noch dazu'],
    ['2026-12-21', 2026, 52, 'am Montag beginnt die naechste'],
    ['2026-12-28', 2026, 53, '2026 hat 53 Wochen, weil der 1. Jaenner ein Donnerstag ist'],
    ['2027-01-01', 2026, 53, 'Neujahr 2027 faellt noch in die letzte Woche von 2026'],
    ['2027-01-03', 2026, 53, 'und der Sonntag darauf auch'],
    ['2027-01-04', 2027, 1, 'erst der Montag beginnt die KW 1 von 2027'],
    ['2026-01-01', 2026, 1, 'der 1. Jaenner 2026 ist ein Donnerstag, also schon KW 1'],
    ['2025-12-29', 2026, 1, 'der Montag davor gehoert darum schon zu 2026'],
  ];
  for (const [d, jahr, woche, warum] of faelle) {
    assert.deepEqual(isoWeek(d), { jahr, woche }, `${d}: ${warum}`);
  }
  assert.equal(isoWeek('kein Datum'), null);
  assert.equal(isoWeek('2026-02-30'), null, 'den 30. Februar gibt es nicht');
});

test('isoWeekKey haelt eine Woche ueber den Jahreswechsel zusammen', () => {
  assert.equal(isoWeekKey('2026-12-28'), '2026-W53');
  assert.equal(isoWeekKey('2027-01-01'), '2026-W53');
  assert.equal(isoWeekKey('2026-12-28'), isoWeekKey('2027-01-03'),
    'Montag und Sonntag derselben Woche muessen denselben Schluessel haben');
  assert.equal(isoWeekKey('2027-01-04'), '2027-W01', 'fuehrende Null, damit sich sortieren laesst');
  assert.ok('2026-W53' < '2027-W01', 'und die Reihenfolge stimmt als Text');
  assert.ok('2027-W01' < '2027-W02');
  assert.equal(isoWeekKey('nix'), '');
});

test('wochenStart gibt immer den Montag', () => {
  assert.equal(wochenStart('2026-12-17'), '2026-12-14');
  assert.equal(wochenStart('2026-12-14'), '2026-12-14', 'ein Montag bleibt er selbst');
  assert.equal(wochenStart('2026-12-20'), '2026-12-14', 'der Sonntag gehoert zum Montag davor');
  assert.equal(wochenStart('2027-01-01'), '2026-12-28', 'auch ueber den Jahreswechsel');
});

test('istUhrzeit laesst nur echte Uhrzeiten durch', () => {
  for (const t of ['00:00', '07:56', '23:59', '09:05']) assert.ok(istUhrzeit(t), t);
  for (const t of ['24:00', '7:56', '07:60', '0756', '', null, 'morgens']) {
    assert.ok(!istUhrzeit(t), String(t));
  }
});

test('weightClean wirft Unmoegliches raus und laesst pro Tag einen Eintrag', () => {
  const roh = [
    w('2026-12-15', 83.2),
    { d: '2026-12-16', kg: '82,8', t: '07:10' },   // Komma wie getippt
    w('2026-12-14', 83.5),
    { d: '2026-02-30', kg: 80 },                   // Tag gibt es nicht
    { d: 'heute', kg: 80 },                        // kein Datum
    { d: '2026-12-13', kg: 4 },                    // kein Mensch wiegt 4 kg
    { d: '2026-12-13', kg: 900 },                  // und keiner 900
    { d: '2026-12-12', kg: 81, t: '25:00' },       // Uhrzeit kaputt
    null, 'bloedsinn', 42,
  ];
  const c = weightClean(roh);
  assert.deepEqual(c.map((e) => e.d),
    ['2026-12-12', '2026-12-14', '2026-12-15', '2026-12-16'], 'sortiert und gefiltert');
  assert.equal(c.find((e) => e.d === '2026-12-16').kg, 82.8, 'Komma wird gelesen');
  assert.equal(c.find((e) => e.d === '2026-12-12').t, '',
    'eine kaputte Uhrzeit faellt weg, der Eintrag bleibt');
  assert.deepEqual(weightClean(null), []);
  assert.deepEqual(weightClean('nein'), []);
});

test('zwei Waegungen am selben Tag: die spaetere gewinnt', () => {
  const c = weightClean([w('2026-12-16', 83.0, '07:00'), w('2026-12-16', 82.4, '19:00')]);
  assert.equal(c.length, 1, 'pro Tag genau ein Eintrag');
  assert.equal(c[0].kg, 82.4);
  assert.equal(c[0].t, '19:00');
});

test('die Uhrzeit wird mitgefuehrt', () => {
  const c = weightClean([w('2026-12-16', 82.4, '07:56')]);
  assert.equal(c[0].t, '07:56', 'sie steht spaeter neben dem Gewicht');
});

test('weightVon und weightSpanne schneiden den Zeitraum ab', () => {
  const heute = '2026-12-17';
  assert.equal(weightVon('woche', heute), '2026-12-11', 'sieben Tage, heute eingerechnet');
  assert.equal(weightVon('monat', heute), '2026-11-18');
  assert.equal(weightVon('qu', heute), '2026-09-18');
  assert.equal(weightVon('jahr', heute), '2025-12-18');
  assert.equal(weightVon('alles', heute), '', 'Gesamt schneidet nichts ab');
  assert.equal(weightVon('quatsch', heute), weightVon('monat', heute), 'Unbekanntes faellt auf Monat');

  const liste = [w('2025-06-01', 90), w('2026-11-01', 85), w('2026-12-15', 83), w('2026-12-17', 82.6)];
  assert.equal(weightSpanne(liste, 'woche', heute).length, 2);
  assert.equal(weightSpanne(liste, 'monat', heute).length, 2);
  assert.equal(weightSpanne(liste, 'jahr', heute).length, 3);
  assert.equal(weightSpanne(liste, 'alles', heute).length, 4);
  assert.equal(W_RANGES.length, 5, 'Woche, Monat, 3 Monate, Jahr, Gesamt');
});

test('weightWeeks rechnet je Kalenderwoche den Durchschnitt', () => {
  // KW 51: Mo 14.12. bis So 20.12.2026
  const liste = [w('2026-12-14', 83.0), w('2026-12-16', 82.8), w('2026-12-20', 82.4),
                 w('2026-12-21', 82.0)];   // schon KW 52
  const kw = weightWeeks(liste);
  assert.equal(kw.length, 2);
  assert.equal(kw[0].key, '2026-W51');
  assert.equal(kw[0].woche, 51);
  assert.equal(kw[0].n, 3);
  assert.equal(kw[0].kg, 82.7, '(83,0 + 82,8 + 82,4) / 3 = 82,733 → 82,7');
  assert.equal(kw[0].von, '2026-12-14');
  assert.equal(kw[0].bis, '2026-12-20');
  assert.equal(kw[1].key, '2026-W52');
  assert.equal(kw[1].kg, 82.0);
});

test('eine Woche ueber den Jahreswechsel bleibt eine Woche', () => {
  const kw = weightWeeks([w('2026-12-30', 83.0), w('2027-01-02', 82.0)]);
  assert.equal(kw.length, 1, 'der 30.12. und der 2.1. liegen in derselben Kalenderwoche');
  assert.equal(kw[0].key, '2026-W53');
  assert.equal(kw[0].kg, 82.5);
  assert.equal(kw[0].von, '2026-12-28');
  assert.equal(kw[0].bis, '2027-01-03');
});

test('weightTrend vergleicht mit der letzten Woche, in der etwas steht', () => {
  const heute = '2026-12-17';
  // KW 50 (7.–13.12.) und KW 51 (14.–20.12.)
  const t = weightTrend([w('2026-12-08', 83.4), w('2026-12-10', 83.2),
                         w('2026-12-15', 82.6), w('2026-12-17', 82.4)], heute);
  assert.equal(t.akt.woche, 51);
  assert.equal(t.akt.kg, 82.5);
  assert.equal(t.vor.woche, 50);
  assert.equal(t.vor.kg, 83.3);
  assert.equal(t.diff, -0.8, '82,5 minus 83,3');
  assert.equal(t.laufend, true, 'die aktuelle Woche laeuft noch');
});

test('eine ausgelassene Woche wird uebersprungen, nicht als Null gezaehlt', () => {
  // KW 48, dann nichts in 49 und 50, dann KW 51
  const t = weightTrend([w('2026-11-25', 85.0), w('2026-12-16', 82.0)], '2026-12-17');
  assert.equal(t.akt.woche, 51);
  assert.equal(t.vor.woche, 48, 'verglichen wird mit der letzten Woche MIT Waegung');
  assert.equal(t.diff, -3);
});

test('der Vergleich traegt auch ueber den Jahreswechsel', () => {
  // KW 53 von 2026 gegen KW 1 von 2027 – nicht „Woche 53 minus 1 = Woche 52“
  const t = weightTrend([w('2026-12-30', 83.0), w('2027-01-05', 82.3)], '2027-01-05');
  assert.equal(t.akt.key, '2027-W01');
  assert.equal(t.vor.key, '2026-W53');
  assert.equal(t.diff, -0.7);
});

test('weightTrend bei zu wenig Daten', () => {
  assert.equal(weightTrend([], '2026-12-17'), null, 'ohne Waegung gibt es nichts zu zeigen');
  const t = weightTrend([w('2026-12-16', 82.4)], '2026-12-17');
  assert.equal(t.vor, null, 'eine einzige Woche hat keine Vorwoche');
  assert.equal(t.diff, null);
});

test('liegt die letzte Waegung zurueck, steht die alte Woche da – aber nicht als laufend', () => {
  const t = weightTrend([w('2026-11-02', 85.0), w('2026-11-09', 84.4)], '2026-12-17');
  assert.equal(t.laufend, false);
  assert.equal(t.akt.von, '2026-11-09', 'die letzte Woche mit Daten');
  assert.equal(t.diff, -0.6);
});

test('getippte Nachkommastellen werden auf das gerundet, was eine Waage zeigt', () => {
  const c = weightClean([w('2026-12-15', 82.44), w('2026-12-16', 82.46)]);
  assert.equal(c[0].kg, 82.4);
  assert.equal(c[1].kg, 82.5);
});

test('zwei gleiche Wochen geben glatt null, nie minus null', () => {
  // Math.round(-0.0) ist in JavaScript -0, und Intl macht daraus „-0“.
  // Auf dem Bildschirm staende dann „-0,0 kg abgenommen“.
  const t = weightTrend([w('2026-12-08', 82.4), w('2026-12-15', 82.4)], '2026-12-17');
  assert.equal(t.diff, 0);
  assert.ok(Object.is(t.diff, 0), 'und zwar positives Null');
  assert.ok(!new Intl.NumberFormat('de-AT', { maximumFractionDigits: 1 })
    .format(t.diff).startsWith('-'), 'sonst steht ein Minus vor der Null');
});

test('weightChart setzt die Punkte nach dem Datum, nicht nach der Reihenfolge', () => {
  // Drei Waegungen, aber die mittlere liegt dicht an der ersten.
  const tage = weightClean([w('2026-12-01', 84), w('2026-12-03', 83), w('2026-12-31', 82)]);
  const c = weightChart(tage, '2026-12-01', '2026-12-31', 360, 160);
  assert.equal(c.pts.length, 3);
  const [a, b, d] = c.pts;
  assert.ok(b.x - a.x < (d.x - b.x) / 5,
    'zwei Tage Abstand duerfen nicht so aussehen wie 28 Tage');
  assert.equal(a.x, 38, 'der erste Punkt sitzt am linken Rand');
  assert.ok(Math.abs(d.x - 350) < 0.5, 'der letzte am rechten');
  // In SVG zeigt y nach unten: mehr Kilo gehoeren weiter oben, also kleineres y.
  assert.ok(a.y < d.y, '84 kg muss ueber 82 kg gezeichnet werden');
});

test('die Kurve bekommt Luft, auch wenn sich nichts bewegt', () => {
  const flach = weightClean([w('2026-12-15', 82.4), w('2026-12-16', 82.4)]);
  const c = weightChart(flach, '2026-12-15', '2026-12-16', 360, 160);
  assert.ok(c.hi > c.lo, 'sonst wird durch null geteilt');
  assert.ok(c.lo < 82.4 && c.hi > 82.4, 'und die Linie klebt nicht am Rand');
  assert.ok(c.pts.every((p) => isFinite(p.y)));

  const einer = weightChart(weightClean([w('2026-12-16', 82.4)]), '', '', 360, 160);
  assert.equal(einer.pts.length, 1);
  assert.ok(isFinite(einer.pts[0].x) && isFinite(einer.pts[0].y), 'eine einzige Waegung stuerzt nicht ab');
});

test('bei vielen Tagen bleibt nur die Linie, bei wenigen kommen Punkte dazu', () => {
  const viele = [];
  for (let i = 0; i < 365; i++) viele.push(w(core.addDays('2026-01-01', i), 82 + (i % 7) * 0.1));
  const jahr = weightChart(weightClean(viele), '2026-01-01', '2026-12-31', 360, 160);
  assert.equal(jahr.punkte, false, '365 Tupfen auf 312 Pixel waeren Brei');

  const woche = weightChart(weightClean(viele.slice(0, 7)), '2026-01-01', '2026-01-07', 360, 160);
  assert.equal(woche.punkte, true, 'sieben Tage haben Platz');
  assert.ok(woche.pxProTag >= 8);
});

test('weightChart ohne Daten gibt null statt einer leeren Kurve', () => {
  assert.equal(weightChart([], '2026-12-01', '2026-12-31', 360, 160), null);
  assert.equal(weightChart(null, '', '', 360, 160), null);
});

test('weightNaechster findet den Punkt unter dem Finger', () => {
  const tage = weightClean([w('2026-12-01', 84), w('2026-12-15', 83), w('2026-12-31', 82)]);
  const c = weightChart(tage, '2026-12-01', '2026-12-31', 360, 160);
  assert.equal(weightNaechster(c.pts, 0).d, '2026-12-01', 'links daneben zaehlt der erste');
  assert.equal(weightNaechster(c.pts, 9999).d, '2026-12-31', 'rechts daneben der letzte');
  assert.equal(weightNaechster(c.pts, c.pts[1].x + 2).d, '2026-12-15');
  assert.equal(weightNaechster([], 10), null);
  assert.equal(weightNaechster(null, 10), null);
});
