// Prüft die Farbrechnerei: aus zwei gewählten Farben muss in jedem Fall eine
// lesbare Palette werden – nicht nur bei Grün und Gold.
//
// Hintergrund: In der Runde davor sind zwei Farbfehler durchgerutscht, weil
// nur der Standard je angesehen wurde. Eigene Farben machen diese Lücke
// beliebig groß: es gibt sechzehn Millionen davon. Darum geht dieser Test
// systematisch durch den Farbkreis, statt Beispiele zu prüfen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { core } from './core.mjs';

const { hexNorm, hexToHsl, hslToHex, kontrast, luminanz, lesbarAuf,
  themePalette, pruefePalette, themeSanitize, THEME_STD, PALETTE, FREIE_FARBEN } = core;

test('Farbcodes lesen und schreiben', () => {
  assert.equal(hexNorm('#004225'), '#004225');
  assert.equal(hexNorm('004225'), '#004225', 'ohne Raute geht auch');
  assert.equal(hexNorm('#ABC'), '#aabbcc', 'Kurzform wird ausgeschrieben');
  assert.equal(hexNorm('abc'), '#aabbcc');
  assert.equal(hexNorm('  #E8C14A  '), '#e8c14a', 'Leerzeichen und Großschrift');
  for (const müll of ['', null, undefined, 'rot', '#12', '#1234567', 'url(x)', 'javascript:1',
    '#00ff00;background:red', {}, [], 42, '#gggggg']) {
    assert.equal(hexNorm(müll), null, `${JSON.stringify(müll)} ist kein Farbcode`);
  }
});

test('HSL hin und zurück trifft wieder dieselbe Farbe', () => {
  for (const hex of ['#004225', '#e8c14a', '#ffffff', '#000000', '#7f7f80', '#ff0000',
    '#00ff00', '#0000ff', '#123456', '#fedcba']) {
    const { h, s, l } = hexToHsl(hex);
    const zurück = hslToHex(h, s, l);
    // Rundung auf eine Nachkommastelle darf einen Hauch kosten
    const abstand = [1, 3, 5].map((i) =>
      Math.abs(parseInt(hex.slice(i, i + 2), 16) - parseInt(zurück.slice(i, i + 2), 16)));
    assert.ok(Math.max(...abstand) <= 2, `${hex} → ${zurück}, Abstand ${Math.max(...abstand)}`);
  }
});

test('Kontrast rechnet nach WCAG', () => {
  assert.equal(Math.round(kontrast('#ffffff', '#000000')), 21);
  assert.equal(Math.round(kontrast('#ffffff', '#ffffff')), 1);
  // Bekannter Wert: Grün #004225 gegen Weiß
  assert.ok(kontrast('#004225', '#ffffff') > 11, 'British Racing Green trägt auf Weiß');
  assert.equal(kontrast('#aabbcc', '#112233'), kontrast('#112233', '#aabbcc'), 'Reihenfolge egal');
});

test('lesbarAuf wählt die Schrift, die wirklich trägt', () => {
  assert.equal(lesbarAuf('#000000'), '#ffffff');
  assert.equal(lesbarAuf('#ffffff').toLowerCase(), '#10140f');
  for (const grund of ['#004225', '#e8c14a', '#ff4f00', '#f5e6a8', '#1d4ed8', '#808080']) {
    const schrift = lesbarAuf(grund);
    const andere = schrift === '#ffffff' ? '#10140f' : '#ffffff';
    assert.ok(kontrast(schrift, grund) >= kontrast(andere, grund),
      `auf ${grund} ist ${schrift} nicht die bessere Wahl`);
  }
});

test('der Standard bleibt Wort für Wort der Standard', () => {
  for (const schema of ['light', 'dark']) {
    assert.deepEqual(themePalette(THEME_STD, schema), PALETTE[schema]);
    assert.deepEqual(themePalette({}, schema), PALETTE[schema], 'leeres Thema auch');
    assert.deepEqual(themePalette(null, schema), PALETTE[schema], 'gar kein Thema auch');
  }
  assert.deepEqual(pruefePalette(PALETTE.light), [], 'die eingebaute helle Palette ist lesbar');
  assert.deepEqual(pruefePalette(PALETTE.dark), [], 'die eingebaute dunkle Palette ist lesbar');
});

test('jede Farbe des Farbkreises ergibt eine lesbare App', () => {
  let geprüft = 0;
  const schlecht = [];
  for (let h = 0; h < 360; h += 15) {
    for (const l of [15, 35, 55, 75, 92]) {
      for (const s of [20, 90]) {
        const main = hslToHex(h, s, l);
        for (let ah = 0; ah < 360; ah += 90) {
          for (const al of [40, 70]) {
            const acc = hslToHex(ah, 80, al);
            for (const schema of ['light', 'dark']) {
              geprüft++;
              const f = pruefePalette(themePalette({ main, acc }, schema));
              if (f.length) schlecht.push(`${main}/${acc} ${schema}: ` +
                f.map((x) => `${x.was} ${x.ist}<${x.soll}`).join(', '));
            }
          }
        }
      }
    }
  }
  assert.ok(geprüft > 3000, `nur ${geprüft} Kombinationen geprüft`);
  assert.deepEqual(schlecht.slice(0, 10), [], `${schlecht.length} von ${geprüft} nicht lesbar`);
});

test('auch die unangenehmen Farben gehen', () => {
  // Pastell, Knallorange, Fastschwarz, reines Grau: die Fälle, an denen ein
  // fest verdrahtetes Weiß auffliegt.
  const schlecht = [];
  for (const main of ['#ffffff', '#000000', '#f5e6a8', '#ff4f00', '#111111', '#808080',
    '#7f7f80', '#fefefe', '#010101', '#00ff00', '#ff00ff']) {
    for (const acc of ['#e8c14a', '#ffffff', '#000000', '#ff4f00']) {
      for (const schema of ['light', 'dark']) {
        const f = pruefePalette(themePalette({ main, acc }, schema));
        if (f.length) schlecht.push(`${main}/${acc} ${schema}: ${f.map((x) => x.was).join(', ')}`);
      }
    }
  }
  assert.deepEqual(schlecht, []);
});

test('Schrift auf Knopf und Kopfleiste trägt immer', () => {
  for (let h = 0; h < 360; h += 10) {
    for (const l of [10, 30, 50, 70, 90]) {
      for (const schema of ['light', 'dark']) {
        const p = themePalette({ main: hslToHex(h, 70, l), acc: '#e8c14a' }, schema);
        assert.ok(kontrast(p['on-acc'], p.acc) >= 4.45,
          `Knopfschrift bei Farbton ${h}, Helligkeit ${l}, ${schema}: ${kontrast(p['on-acc'], p.acc).toFixed(2)}`);
        assert.ok(kontrast(p['on-brand'], p.brand) >= 4.45,
          `Kopfleiste bei Farbton ${h}, Helligkeit ${l}, ${schema}`);
        assert.ok(kontrast(p['hero-ink'], p.hero) >= 4.45,
          `Datenkarte bei Farbton ${h}, Helligkeit ${l}, ${schema}`);
      }
    }
  }
});

test('die gewählte Farbe bleibt als Farbe erkennbar', () => {
  // Die App darf eine Farbe heller oder dunkler setzen, damit man liest –
  // aber ein gewähltes Blau darf nicht als Grün herauskommen.
  for (let h = 0; h < 360; h += 30) {
    const main = hslToHex(h, 70, 45);
    for (const schema of ['light', 'dark']) {
      const p = themePalette({ main, acc: '#e8c14a' }, schema);
      for (const k of ['acc', 'brand', 'hero']) {
        let abstand = Math.abs(hexToHsl(p[k]).h - h) % 360;
        if (abstand > 180) abstand = 360 - abstand;
        assert.ok(abstand < 20,
          `--${k} bei Farbton ${h}° (${schema}) ist ${hexToHsl(p[k]).h}° geworden, ${abstand}° daneben`);
      }
    }
  }
});

test('alle Farben einzeln: die Vorgaben werden genau übernommen', () => {
  const eigen = { bg: '#101010', card: '#1c1c1c', ink: '#f0f0f0', mute: '#a0a0a0',
    line: '#333333', acc: '#2266cc', gold: '#ddaa33', brand: '#112244', hero: '#112244',
    warn: '#ffaa00' };
  const p = themePalette({ ...THEME_STD, full: true, colors: eigen }, 'light');
  for (const [k, v] of Object.entries(eigen)) {
    assert.equal(p[k], v, `--${k} wurde verändert`);
  }
  assert.deepEqual(pruefePalette(p), [], 'diese Zusammenstellung ist lesbar');
  // Die abgeleiteten Farben müssen trotzdem passen
  assert.ok(kontrast(p['on-acc'], p.acc) >= 4.4);
  assert.ok(kontrast(p['hero-ink'], p.hero) >= 4.4);
});

test('alle Farben einzeln: eine schlechte Wahl wird gemeldet, nicht verschwiegen', () => {
  const p = themePalette({ ...THEME_STD, full: true,
    colors: { bg: '#000000', ink: '#111111', card: '#050505', mute: '#0a0a0a' } }, 'light');
  const f = pruefePalette(p);
  assert.ok(f.length >= 2, 'schwarze Schrift auf schwarzem Grund muss auffallen');
  assert.ok(f.some((x) => x.vorn === 'ink'), 'die Schrift selbst wird genannt');
});

// Unter „alle einzeln“ gelten die Farben woertlich – auch der Akzent. Die App
// darf ihn nicht im Stillen verschieben, nur damit die Pruefung schweigt:
// gemeldet, nicht verschwiegen, und die Korrektur auf Knopfdruck.
test('alle Farben einzeln: ein unlesbarer Akzent wird gemeldet, nicht korrigiert', () => {
  const frei = {};
  for (const [k] of FREIE_FARBEN) frei[k] = PALETTE.light[k];
  frei.hero = '#ffaa00';
  frei.gold = '#ffcc00';
  const p = themePalette({ ...THEME_STD, full: true, colors: frei }, 'light');
  assert.equal(p['hero-gold'], '#ffcc00',
    'der gewaehlte Akzent steht woertlich da, ungeschoben');
  const f = pruefePalette(p);
  assert.ok(f.some((x) => x.vorn === 'hero-gold' && x.hinten === 'hero'),
    `Gelb auf Gelb muss auffallen – gemeldet wurde: ${JSON.stringify(f)}`);
});

test('themeSanitize lässt nur durch, was eine Farbe ist', () => {
  assert.deepEqual(themeSanitize(null), THEME_STD);
  assert.deepEqual(themeSanitize('kaputt'), THEME_STD);
  assert.deepEqual(themeSanitize({ main: 'url(evil)', acc: 'x' }), THEME_STD,
    'unlesbare Werte fallen auf den Standard zurück');

  const t = themeSanitize({ main: '#ABC', acc: 'def', mode: 'dark', full: true,
    colors: { bg: '#123456', böse: '#ffffff', ink: 'expression(x)' } });
  assert.equal(t.main, '#aabbcc');
  assert.equal(t.acc, '#ddeeff');
  assert.equal(t.mode, 'dark');
  assert.deepEqual(t.colors, { bg: '#123456' }, 'nur bekannte Namen, nur echte Farben');

  assert.equal(themeSanitize({ mode: 'bunt' }).mode, 'auto', 'unbekannter Modus wird auto');
  assert.equal(themeSanitize({ full: 'ja' }).full, false, 'full ist nur echt true');
  assert.equal(themeSanitize({ full: true, colors: null }).full, false,
    'ohne eigene Farben gibt es die ausführliche Ansicht nicht');
  // Ein Angriff über eine Sicherungsdatei darf nichts in das Blatt schreiben
  for (const böse of ['#fff;}</style><script>alert(1)</script>', 'red;background:url(//x)',
    '#004225 !important']) {
    assert.equal(themeSanitize({ main: böse }).main, THEME_STD.main, `${böse} muss abprallen`);
  }
  assert.equal(themeSanitize({ colors: { bg: '__proto__' } }).colors, null);
  assert.equal(({}).polluted, undefined, 'kein Prototyp beschädigt');
});

test('FREIE_FARBEN deckt sich mit dem, was die Palette kennt', () => {
  const p = PALETTE.light;
  for (const [k, name] of FREIE_FARBEN) {
    assert.ok(k in p, `--${k} gibt es in der Palette nicht`);
    assert.ok(name && name.length > 2, `${k} braucht einen lesbaren Namen`);
  }
});

test('luminanz liefert bekannte Werte', () => {
  assert.equal(Math.round(luminanz('#ffffff') * 1000), 1000);
  assert.equal(Math.round(luminanz('#000000') * 1000), 0);
  assert.ok(luminanz('#808080') > 0.2 && luminanz('#808080') < 0.3);
});

// Im Einstellungsdialog steht neben jedem Regler ein grosses Viereck, das die
// eingestellte Farbe zeigt. Die App darf daraus nicht etwas ganz anderes
// machen, sonst luegt das Viereck. Vor allem muss der Hell-Regler sichtbar
// etwas bewirken: Stand hier frueher eine feste Helligkeit, konnte man ihn
// von einem Ende zum anderen ziehen, ohne dass sich die Kopfleiste ruehrte.
test('der Hell-Regler bewegt die Kopfleiste wirklich', () => {
  for (const h of [0, 90, 154, 210, 280, 330]) {
    const werte = [];
    for (let l = 10; l <= 90; l += 10) {
      const p = themePalette({ main: hslToHex(h, 80, l), acc: THEME_STD.acc }, 'light');
      werte.push(luminanz(p.brand));
    }
    for (let i = 1; i < werte.length; i++) {
      assert.ok(werte[i] > werte[i - 1],
        `Farbton ${h}: die Kopfleiste wird nicht heller, wenn man den Regler hochzieht ` +
        `(${werte.map((v) => v.toFixed(3)).join(' ')})`);
    }
    const spanne = werte[werte.length - 1] - werte[0];
    assert.ok(spanne > 0.5,
      `Farbton ${h}: der Regler bewegt die Kopfleiste kaum (Spanne ${spanne.toFixed(2)})`);
  }
});

test('die eingestellte Farbe ist auch die, die man sieht', () => {
  // Kopfleiste und Datenkarte SIND die Hauptfarbe – ausser die Lesbarkeit
  // zwingt zu einer Abweichung, und dann nur zu einer kleinen.
  let gleich = 0, geprueft = 0;
  for (let h = 0; h < 360; h += 20) {
    for (const l of [12, 25, 40, 60, 80, 92]) {
      for (const s of [30, 70, 100]) {
        const main = hslToHex(h, s, l);
        const p = themePalette({ main, acc: THEME_STD.acc }, 'light');
        geprueft++;
        if (p.brand === main) { gleich++; continue; }
        const a = hexToHsl(main), b = hexToHsl(p.brand);
        // Bei sehr blassen Farben ist der Farbton ohnehin kaum bestimmt,
        // darum nur bei kraeftigen Farben darauf bestehen.
        if (a.s >= 20) {
          let d = Math.abs(a.h - b.h) % 360; if (d > 180) d = 360 - d;
          assert.ok(d <= 4, `${main}: der Farbton der Kopfleiste wurde verdreht (${p.brand})`);
        }
        // In Luminanz messen, nicht in HSL-Helligkeit: bei gesaettigtem Gelb
        // liegen die beiden weit auseinander, und die Zahl taeuschte dann
        // einen Sprung vor, den man gar nicht sieht.
        const weg = Math.abs(luminanz(p.brand) - luminanz(main));
        assert.ok(weg <= 0.15,
          `${main}: die Kopfleiste weicht zu weit ab (${p.brand}, Luminanz um ${weg.toFixed(2)})`);
      }
    }
  }
  // Gemessen: 91 % exakt, Median der uebrigen 0,01 Luminanz. Die Abweichungen
  // treffen nur fast weisse Toene, die sich sonst nicht von der Seite abheben.
  assert.ok(gleich / geprueft > 0.85,
    `die Kopfleiste ist meist genau die gewaehlte Farbe (war ${gleich}/${geprueft})`);
});
