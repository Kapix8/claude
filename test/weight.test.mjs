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

test('weightClean wirft Unmoegliches raus', () => {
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

test('zwei Waegungen am selben Tag stehen nebeneinander', () => {
  // Das war frueher anders: die zweite hat die erste ueberschrieben. Genau das
  // soll sie nicht mehr – wer sich morgens und abends wiegt, verliert nichts.
  const c = weightClean([w('2026-12-16', 83.0, '07:00'), w('2026-12-16', 82.4, '19:00')]);
  assert.equal(c.length, 2, 'beide bleiben');
  assert.deepEqual(c.map((e) => e.kg), [83.0, 82.4], 'nach Uhrzeit sortiert');
  assert.deepEqual(c.map((e) => e.t), ['07:00', '19:00']);
});

test('eine Waegung ohne Uhrzeit sortiert ans Ende des Tages', () => {
  // Ihre echte Uhrzeit ist unbekannt; eine bekannte soll immer vorgehen, sonst
  // waere ein Eintrag aus einer alten Sicherung „die erste am Tag“.
  const c = weightClean([w('2026-12-16', 90, ''), w('2026-12-16', 80, '07:00')]);
  assert.deepEqual(c.map((e) => e.kg), [80, 90]);
});

test('dieselbe Messung zweimal notiert faellt zusammen', () => {
  // Gleicher Tag, gleiche Uhrzeit, gleiches Gewicht – das ist ein Eintrag,
  // kein zweiter. Sonst verdoppelt ein versehentlicher Doppeltipp die Zeile.
  const c = weightClean([w('2026-12-16', 82.4, '07:00'), w('2026-12-16', 82.4, '07:00')]);
  assert.equal(c.length, 1);
  // Mit eigenen Nummern bleiben es dagegen zwei – die vergibt die App beim
  // Eintragen, und dann ist es der ausdrueckliche Wille des Benutzers.
  const zwei = weightClean([
    { id: 'a', d: '2026-12-16', kg: 82.4, t: '07:00' },
    { id: 'b', d: '2026-12-16', kg: 82.4, t: '07:00' },
  ]);
  assert.equal(zwei.length, 2);
});

test('eine eigene Nummer bleibt erhalten, sonst wird eine berechnet', () => {
  const mit = weightClean([{ id: 'abc123', d: '2026-12-16', kg: 82.4, t: '07:00' }]);
  assert.equal(mit[0].id, 'abc123', 'eine vorhandene Nummer wird nicht ersetzt');
  const ohne = weightClean([w('2026-12-16', 82.4, '07:00')]);
  assert.ok(ohne[0].id, 'und eine fehlende wird gebildet');
  // Entscheidend: zweimal dasselbe ergibt zweimal dieselbe Nummer. Sonst
  // zielten Bearbeiten und Loeschen nach dem naechsten Neuzeichnen ins Leere.
  assert.equal(weightClean([w('2026-12-16', 82.4, '07:00')])[0].id, ohne[0].id);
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

/* ---------- Mehrere Waegungen am Tag: welche Zahl zaehlt? ---------- */
/* Der Benutzer darf sich so oft wiegen, wie er will, ohne dass etwas verloren
 * geht. Fuer Kurve, Wochenschnitt und die grosse Zahl oben braucht ein Tag aber
 * genau eine Zahl. Welche das ist, entscheidet das Zahnrad ueber der Kurve. */
const { weightTagEintraege, weightTagWert, weightTage, weightModus, W_MODI } = core;

test('weightModus laesst nur die drei bekannten Regeln durch', () => {
  for (const [k] of W_MODI) assert.equal(weightModus(k), k);
  assert.equal(W_MODI.length, 3, 'Durchschnitt, erste, niedrigste');
  for (const falsch of ['hoechste', '', null, undefined, 42, 'SCHNITT']) {
    assert.equal(weightModus(falsch), 'schnitt', `${falsch} faellt auf den Durchschnitt zurueck`);
  }
});

test('weightTagEintraege gibt alle Waegungen eines Tages, in der Reihenfolge des Tages', () => {
  const liste = [w('2026-12-16', 82.0, '19:00'), w('2026-12-16', 83.0, '07:00'),
                 w('2026-12-15', 84.0, '07:00')];
  const tag = weightTagEintraege(liste, '2026-12-16');
  assert.deepEqual(tag.map((e) => e.t), ['07:00', '19:00']);
  assert.deepEqual(tag.map((e) => e.kg), [83.0, 82.0]);
  assert.equal(weightTagEintraege(liste, '2026-12-01').length, 0, 'ein Tag ohne Waegung ist leer');
  assert.equal(weightTagEintraege(liste, '').length, 0);
});

test('weightTagWert: Durchschnitt, erste und niedrigste', () => {
  const tag = weightTagEintraege(
    [w('2026-12-16', 83.0, '07:00'), w('2026-12-16', 81.4, '13:00'), w('2026-12-16', 82.2, '20:00')],
    '2026-12-16');

  const schnitt = weightTagWert(tag, 'schnitt');
  assert.equal(schnitt.kg, 82.2, '(83,0 + 81,4 + 82,2) / 3 = 82,2');
  assert.equal(schnitt.n, 3);
  assert.equal(schnitt.t, '', 'ein Durchschnitt hat keine Uhrzeit');
  assert.equal(schnitt.id, '', 'und zeigt auf keine einzelne Waegung');

  const erste = weightTagWert(tag, 'erste');
  assert.equal(erste.kg, 83.0);
  assert.equal(erste.t, '07:00', 'sie zeigt auf die Morgenwaegung');
  assert.ok(erste.id, 'und nennt sie beim Namen');

  const min = weightTagWert(tag, 'min');
  assert.equal(min.kg, 81.4);
  assert.equal(min.t, '13:00');

  assert.equal(weightTagWert([], 'schnitt'), null);
  assert.equal(weightTagWert(null, 'schnitt'), null);
});

test('bei nur einer Waegung am Tag sind alle drei Regeln gleich', () => {
  const tag = weightTagEintraege([w('2026-12-16', 82.4, '07:56')], '2026-12-16');
  for (const [k] of W_MODI) {
    const v = weightTagWert(tag, k);
    assert.equal(v.kg, 82.4, k);
    assert.equal(v.n, 1, k);
    assert.equal(v.t, '07:56', `${k}: die Uhrzeit steht da, weil es nur die eine gibt`);
    assert.ok(v.id, `${k}: und sie ist einzeln zu treffen`);
  }
});

test('weightTage macht aus vielen Waegungen einen Punkt je Tag', () => {
  const liste = [
    w('2026-12-15', 83.0, '07:00'), w('2026-12-15', 84.0, '19:00'),
    w('2026-12-16', 82.0, '07:30'),
  ];
  const tage = weightTage(liste, 'schnitt');
  assert.equal(tage.length, 2, 'zwei Tage, nicht drei Waegungen');
  assert.deepEqual(tage.map((t) => t.d), ['2026-12-15', '2026-12-16'], 'aelteste zuerst');
  assert.equal(tage[0].kg, 83.5);
  assert.equal(tage[0].n, 2, 'der Tag weiss, aus wie vielen Waegungen er besteht');
  assert.equal(tage[1].n, 1);
  assert.equal(weightTage([], 'schnitt').length, 0);

  assert.equal(weightTage(liste, 'erste')[0].kg, 83.0);
  assert.equal(weightTage(liste, 'min')[0].kg, 83.0);
  assert.equal(weightTage(liste, 'min')[0].t, '07:00');
});

test('der Wochenschnitt mittelt ueber Tage, nicht ueber Waegungen', () => {
  // Zwei Tage in KW 51. Am ersten einmal 90, am zweiten dreimal um die 80.
  // Ueber Waegungen gerechnet kaeme 82,5 heraus, weil der zweite Tag dreifach
  // zaehlte. Ueber Tage sind es 85 – und das ist richtig.
  const liste = [
    w('2026-12-14', 90.0, '07:00'),
    w('2026-12-15', 80.0, '07:00'), w('2026-12-15', 80.0, '13:00'), w('2026-12-15', 80.0, '20:00'),
  ];
  const kw = weightWeeks(liste, 'schnitt');
  assert.equal(kw.length, 1);
  assert.equal(kw[0].kg, 85.0, '(90 + 80) / 2');
  assert.equal(kw[0].n, 2, 'n sind die Tage');
  assert.equal(kw[0].waegungen, 4, 'und daneben steht, wie oft gewogen wurde');
});

test('die Regel aendert den Wochenvergleich', () => {
  // Woche davor: ein glatter Tag. Diese Woche: morgens leicht, abends schwer.
  const liste = [
    w('2026-12-08', 83.0, '07:00'),
    w('2026-12-15', 82.0, '07:00'), w('2026-12-15', 84.0, '20:00'),
  ];
  const heute = '2026-12-17';
  assert.equal(weightTrend(liste, heute, 'schnitt').akt.kg, 83.0, 'Durchschnitt: 83,0');
  assert.equal(weightTrend(liste, heute, 'schnitt').diff, 0);
  assert.equal(weightTrend(liste, heute, 'erste').akt.kg, 82.0);
  assert.equal(weightTrend(liste, heute, 'erste').diff, -1, 'nach der Morgenwaegung ein Kilo weniger');
  assert.equal(weightTrend(liste, heute, 'min').akt.kg, 82.0);
  // Ohne Angabe gilt der Durchschnitt – so steht es auch in DEF().
  assert.equal(weightTrend(liste, heute).akt.kg, 83.0);
  assert.equal(core.DEF().wmode, 'schnitt');
});

test('die Kurve bekommt einen Punkt je Tag, mit Anzahl', () => {
  const tage = weightTage([
    w('2026-12-01', 84, '07:00'), w('2026-12-01', 86, '20:00'), w('2026-12-08', 83, '07:00'),
  ], 'schnitt');
  const c = weightChart(tage, '2026-12-01', '2026-12-08', 360, 210);
  assert.equal(c.pts.length, 2, 'drei Waegungen, zwei Punkte');
  assert.equal(c.pts[0].n, 2, 'daran erkennt die Kurve, wo mehr als eine steckt');
  assert.equal(c.pts[1].n, 1);
  assert.equal(c.pts[0].kg, 85);
});

/* ---------- Startanimation: die Einstellung ---------- */
const { introSanitize, introDauer, INTRO_STD, INTRO_ARTEN } = core;

test('introSanitize nimmt nur bekannte Fassungen an', () => {
  for (const [k] of INTRO_ARTEN) assert.equal(introSanitize({ art: k, ton: true }).art, k);
  assert.equal(INTRO_ARTEN.length, 4, 'lang, logo, kurz, aus');
  for (const falsch of ['episch', '', null, 7, undefined]) {
    assert.equal(introSanitize({ art: falsch }).art, INTRO_STD.art, String(falsch));
  }
  assert.equal(introSanitize(null).art, 'lang', 'ab Werk die lange Fassung');
  assert.equal(introSanitize(null).ton, true, 'und mit Musik');
  assert.equal(introSanitize({ ton: false }).ton, false);
  assert.equal(introSanitize({ ton: 'ja' }).ton, true, 'kein Boolean faellt auf den Standard');
  assert.deepEqual(Object.keys(introSanitize({ art: 'kurz', boeses: 1 })).sort(), ['art', 'ton'],
    'nichts Fremdes rutscht durch');
});

test('introDauer gibt Millisekunden, aus gibt null', () => {
  assert.equal(introDauer('lang'), 3500);
  assert.equal(introDauer('logo'), 3100);
  assert.equal(introDauer('kurz'), 1500);
  assert.equal(introDauer('aus'), 0);
  assert.equal(introDauer('quatsch'), 0, 'was nicht laeuft, dauert nicht');
});
