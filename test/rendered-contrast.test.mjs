// Prüft die Lesbarkeit an dem, was wirklich auf dem Schirm landet.
//
// Warum es diesen Test zusätzlich zu contrast.test.mjs gibt: jener rechnet mit
// den --Variablen aus dem :root-Block. Was davon beim Benutzer ankommt, ändert
// die Kaskade aber noch. Genau so ist die Plakette „noch 5 T“ durchgerutscht:
// „.item .tx span“ (Spezifität 0,2,1) hat „.pill.g“ (0,2,0) überstimmt und die
// weiße Schrift grau gefärbt – 2,0 statt 12 zu eins, und keine Variable war
// daran schuld. Deckkraft ist die zweite Falle: ein Gold mit opacity .45 über
// dunklem Grün ist rechnerisch Gold, auf dem Schirm aber Oliv.
//
// Darum geht dieser Test durch jeden sichtbaren Text, nimmt die berechnete
// Farbe, sucht den ersten wirklich deckenden Hintergrund dahinter und rechnet
// jede Deckkraft auf dem Weg mit ein.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.log('Playwright ist nicht installiert – dieser Test wird übersprungen.');
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };

function startServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const file = path.join(root, rel === '/' ? 'index.html' : rel);
      fs.readFile(file, (err, data) => {
        if (err) return res.writeHead(404).end('nope');
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(data);
      });
    });
    srv.listen(0, '127.0.0.1', () => resolve({ srv, url: `http://127.0.0.1:${srv.address().port}/` }));
  });
}

// Wird im Browser ausgeführt: sammelt jeden sichtbaren Text mit seinem
// tatsächlichen Vorder- und Hintergrund.
const SAMMLER = () => {
  const zahl = (s) => (s.match(/[\d.]+/g) || []).map(Number);
  const parse = (c) => {
    // Nur den Farbteil nehmen: „rgb(232, 193, 74) 0px 0px 0px 2px inset“ ist
    // ein box-shadow, die 0px dahinter sind Längen und kein Alphawert.
    const m = /rgba?\(([^)]*)\)/.exec(c || '');
    if (!m) return { r: 0, g: 0, b: 0, a: 0 };
    const n = zahl(m[1]);
    return { r: n[0], g: n[1], b: n[2], a: n.length > 3 ? n[3] : 1 };
  };
  const ueber = (vorn, hinten) => ({            // vorn über hinten legen
    r: vorn.r * vorn.a + hinten.r * (1 - vorn.a),
    g: vorn.g * vorn.a + hinten.g * (1 - vorn.a),
    b: vorn.b * vorn.a + hinten.b * (1 - vorn.a),
    a: 1,
  });
  const lum = ({ r, g, b }) => {
    const l = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 };
    return 0.2126 * l(r) + 0.7152 * l(g) + 0.0722 * l(b);
  };
  const verhaeltnis = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };

  // Der echte Hintergrund hinter einem Element: so lange nach oben, bis eine
  // deckende Farbe kommt. Deckkraft der Vorfahren wird mitgerechnet.
  function grundVon(el) {
    let grund = { r: 255, g: 255, b: 255, a: 1 };
    const kette = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) kette.push(n);
    for (const n of kette.reverse()) {
      const cs = getComputedStyle(n);
      let f = parse(cs.backgroundColor);
      const o = parseFloat(cs.opacity);
      if (o < 1) f = { ...f, a: f.a * o };
      if (f.a > 0) grund = ueber(f, grund);
    }
    return grund;
  }
  function gesamtDeckkraft(el) {
    let o = 1;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) o *= parseFloat(getComputedStyle(n).opacity);
    return o;
  }
  function sichtbar(el) {
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }
  const pfad = (el) => {
    const t = [];
    for (let n = el; n && n.nodeType === 1 && t.length < 4; n = n.parentElement) {
      t.push(n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (n.className && typeof n.className === 'string' ? '.' + n.className.trim().split(/\s+/).join('.') : ''));
    }
    return t.join(' < ');
  };

  const text = [];
  const flaechen = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!sichtbar(el)) continue;
    const cs = getComputedStyle(el);

    // a) Farbflächen ohne Text (Balkenfüllungen, Ringbogen): 3:1
    const istFuellung = el.matches('.bar .t i, .week .d i');
    if (istFuellung) {
      let f = parse(cs.backgroundColor);
      const schatten = cs.boxShadow && cs.boxShadow !== 'none' ? parse(cs.boxShadow) : null;
      if (f.a === 0 && schatten) f = schatten;       // hohl gezeichnet: der Rand zählt
      const o = gesamtDeckkraft(el);
      if (f.a > 0) {
        const grund = grundVon(el.parentElement);
        const vorn = ueber({ ...f, a: f.a * o }, grund);
        flaechen.push({ wo: pfad(el), v: verhaeltnis(vorn, grund), farbe: cs.backgroundColor, schatten: cs.boxShadow });
      }
      continue;
    }

    // b) eigener Text (nicht der der Kinder)
    const eigen = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!eigen) continue;
    const inhalt = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim();
    if (!inhalt) continue;

    const o = gesamtDeckkraft(el);
    const vorder = parse(cs.color);
    // Das Element selbst zählt mit: ein weißer Knopfbeschriftung liegt auf dem
    // grünen Grund des Knopfes, nicht auf dem der Karte dahinter.
    const grund = grundVon(el);
    const wirklich = ueber({ ...vorder, a: vorder.a * o }, grund);

    const px = parseFloat(cs.fontSize);
    const fett = parseInt(cs.fontWeight, 10) >= 700;
    const gross = px >= 24 || (px >= 18.66 && fett);
    text.push({
      wo: pfad(el),
      inhalt: inhalt.slice(0, 40),
      v: verhaeltnis(wirklich, grund),
      noetig: gross ? 3 : 4.5,
      px, fett,
      farbe: cs.color,
    });
  }
  return { text, flaechen };
};

// Füllt die App mit Daten, damit auch Listen, Plaketten und Balken dabei sind.
const DATEN = (theme) => {
  const a = window.__app;
  const s = JSON.parse(JSON.stringify(a.S()));
  s.goals = { prot: 160, kcal: 2600, carb: 300, fat: 80, sugar: 50, weight: 82 };
  s.items = [
    { id: 'a1', name: 'Hühnerbrust', qty: 1000, unit: 'g', piece: 0, price: 9.99, store: 'Spar',
      n: { kcal: 110, prot: 23, carb: 0, sugar: 0, fat: 2.4, fib: 0 }, per: 2, portion: 100, start: a.today(), meal: ['m', 'a'] },
    { id: 'a2', name: 'Magertopfen', qty: 500, unit: 'g', piece: 0, price: 1.79, store: 'Hofer',
      n: { kcal: 67, prot: 12, carb: 4, sugar: 4, fat: 0.3, fib: 0 }, per: 2, portion: 50, start: a.today(), meal: ['f'] },
    // ein aufgebrauchtes und ein künftiges Produkt: andere Plaketten
    { id: 'a3', name: 'Reis', qty: 100, unit: 'g', piece: 0, price: 2.49, store: 'Hofer',
      n: { kcal: 350, prot: 7, carb: 78, sugar: 0, fat: 1, fib: 1 }, per: 2, portion: 100, start: a.addDays(a.today(), -30), meal: [] },
    { id: 'a4', name: 'Haferflocken', qty: 1000, unit: 'g', piece: 0, price: 1.29, store: 'Lidl',
      n: { kcal: 370, prot: 13.5, carb: 59, sugar: 1, fat: 7, fib: 10 }, per: 1, portion: 80, start: a.addDays(a.today(), 7), meal: [] },
    { id: 'a5', name: 'Eier', qty: 10, unit: 'stk', piece: 60, price: 3.49, store: 'Billa',
      n: { kcal: 143, prot: 13, carb: 1, sugar: 1, fat: 10, fib: 0 }, per: 2, portion: 0, start: a.today(), meal: [] },
    // drei gleiche Becher: daraus wird eine Gruppe mit der Zahl-Plakette
    { id: 'a6', name: 'Skyr', qty: 450, unit: 'g', piece: 0, price: 1.99, store: 'Hofer',
      n: { kcal: 63, prot: 11, carb: 4, sugar: 4, fat: 0.2, fib: 0 }, per: 1, portion: 150, start: a.today(), meal: ['f'] },
    { id: 'a7', name: 'Skyr', qty: 450, unit: 'g', piece: 0, price: 1.99, store: 'Hofer',
      n: { kcal: 63, prot: 11, carb: 4, sugar: 4, fat: 0.2, fib: 0 }, per: 1, portion: 150, start: a.today(), meal: ['f'] },
    { id: 'a8', name: 'Skyr', qty: 450, unit: 'g', piece: 0, price: 1.99, store: 'Hofer',
      n: { kcal: 63, prot: 11, carb: 4, sugar: 4, fat: 0.2, fib: 0 }, per: 1, portion: 150, start: a.today(), meal: ['f'] },
  ];
  s.list = [
    { id: 'l1', name: 'Skyr', qty: 1000, unit: 'g', done: false },
    { id: 'l2', name: 'Thunfisch', qty: 3, unit: 'stk', done: true },
  ];
  // Gewicht: genug Tage fuer mehrere Kalenderwochen, damit Kurve, Achsen,
  // Wochenvergleich und die Liste wirklich etwas zu zeichnen haben.
  s.weights = [];
  for (let i = 40; i >= 0; i -= 1) {
    const d = a.addDays(a.today(), -i);
    s.weights.push({ id: `wa${i}`, d, t: '07:30',
      kg: Math.round((84 - (40 - i) * 0.05) * 10) / 10 });
    // Jeder dritte Tag hat eine zweite, abendliche Waegung. Damit stehen die
    // Plakette „zaehlt“, der zweite Ring auf der Kurve und die Zeile „3 Tage ·
    // 5 Waegungen“ wirklich auf dem Schirm, wenn die Farben gemessen werden.
    if (i % 3 === 0) {
      s.weights.push({ id: `wb${i}`, d, t: '20:15',
        kg: Math.round((85 - (40 - i) * 0.05) * 10) / 10 });
    }
  }
  // Schnellzugriff auf der Neu-Seite
  s.recent = [
    { name: 'Skyr', qty: 450, unit: 'g', price: 1.99, store: 'Hofer',
      n: { kcal: 63, prot: 11 }, per: 1, portion: 150 },
    { name: 'Haferflocken', qty: 1000, unit: 'g', price: 1.29, store: 'Lidl',
      n: { kcal: 370, prot: 13.5 }, per: 1, portion: 80 },
  ];
  // Vor zwei Monaten gesichert: damit die orange Erinnerung mitgeprueft wird.
  s.lastBackup = a.addDays(a.today(), -60);
  if (theme) s.theme = theme;
  a.setS(s);
  if (window.__app.applyTheme) window.__app.applyTheme();
};

test('Lesbarkeit der gerenderten Oberfläche', { skip: !chromium, concurrency: false }, async (t) => {
  const { srv, url } = await startServer();
  const browser = await chromium.launch();

  // Platzt ein Schritt weiter unten, muss der Browser trotzdem zugehen. Sonst
  // bleibt node --test am offenen Browser hängen, und der Lauf in der
  // Werkstatt läuft stumm in seine Zeitgrenze statt mit einem Fehler zu enden.
  t.after(async () => { await browser.close().catch(() => {}); srv.close() });

  const befunde = [];
  let geprueft = 0, flaechenGeprueft = 0;

  // Jeder Durchgang: welches Thema, und was das Handy sagt.
  // Die eigenen Farben sind mit Absicht die unangenehmen: ein helles Pastell
  // (da fliegt jedes fest verdrahtete Weiß auf), ein grelles Orange und ein
  // Fastschwarz. Dazu zweimal ein erzwungener Modus gegen die Geräteeinstellung.
  const DURCHGAENGE = [
    ['Standard', null, 'light'],
    ['Standard', null, 'dark'],
    ['Pastell #f5e6a8', { main: '#f5e6a8', acc: '#7a3b00', mode: 'auto' }, 'light'],
    ['Pastell #f5e6a8', { main: '#f5e6a8', acc: '#7a3b00', mode: 'auto' }, 'dark'],
    ['Orange #ff4f00', { main: '#ff4f00', acc: '#004b6e', mode: 'auto' }, 'light'],
    ['Orange #ff4f00', { main: '#ff4f00', acc: '#004b6e', mode: 'auto' }, 'dark'],
    ['Fastschwarz #111', { main: '#111111', acc: '#9fd356', mode: 'auto' }, 'light'],
    ['Fastschwarz #111', { main: '#111111', acc: '#9fd356', mode: 'auto' }, 'dark'],
    ['fest hell am dunklen Handy', { main: '#1d4ed8', acc: '#f59e0b', mode: 'light' }, 'dark'],
    ['fest dunkel am hellen Handy', { main: '#1d4ed8', acc: '#f59e0b', mode: 'dark' }, 'light'],
  ];

  for (const [name, theme, modus] of DURCHGAENGE) {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, colorScheme: modus, locale: 'de-AT' });
    // Die Startanimation legt sich beim ersten Öffnen über die ganze App. Sie
    // merkt sich in sessionStorage, dass sie schon lief – dieser Merker wird
    // hier vorab gesetzt, damit jeder Test sofort die Oberfläche vor sich hat.
    // Die Animation selbst prüft test/intro.test.mjs, ohne diesen Merker.
    await ctx.addInitScript(() => {
      try { sessionStorage.setItem('basecamp.introGesehen', '1') } catch (e) {}
    });
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.__app);
    await page.evaluate(DATEN, theme);
    await page.waitForTimeout(200);

    // Erst nachrechnen: sagt die Rechnerei, das passt? Dann MUSS das gerenderte
    // Bild auch sauber sein. Genau diese Zusage prüft der Test.
    const rechnerisch = await page.evaluate(() => {
      const a = window.__app;
      return a.pruefePalette(a.themePalette(a.S().theme, a.aktuellesSchema())).map((x) => x.was);
    });
    const vorher = befunde.length;

    // Das Zahnrad ist ein Umschalter: zweimal tippen schliesst das Feld wieder.
    // Darum nur oeffnen, wenn es wirklich zu ist.
    const zahnradAuf = async () => {
      if (await page.locator('#wModePanel').isHidden()) await page.click('#wGear');
      await page.waitForSelector('#wModePanel button[data-wmode]', { state: 'visible' });
    };

    const stellen = [
      ['heute', async () => { await page.click('.tabs button[data-v="heute"]') }],
      ['vorrat', async () => { await page.click('.tabs button[data-v="vorrat"]') }],
      ['neu', async () => { await page.click('.tabs button[data-v="add"]') }],
      ['einkauf', async () => { await page.click('.tabs button[data-v="einkauf"]') }],
      ['gewicht', async () => { await page.click('.tabs button[data-v="gewicht"]') }],
      ['gewicht, ein Tag ausgewählt', async () => {
        await page.click('.tabs button[data-v="gewicht"]');
        await page.click('#wRange button[data-range="woche"]');
        await page.waitForTimeout(120);
        // Auf einen Tag in der Liste tippen statt auf die Kurve: das trifft
        // sicher, egal wie hoch das Fenster gerade ist.
        const zeile = await page.$('#wList [data-wsel]');
        if (zeile) await zeile.click();
      }],
      ['gewicht, alles zeigen', async () => {
        await page.click('.tabs button[data-v="gewicht"]');
        await page.click('#wRange button[data-range="alles"]');
        const mehr = await page.$('#wMore');
        if (mehr) await mehr.click();
      }],
      ['gewicht, Zahnrad offen', async () => {
        await page.click('.tabs button[data-v="gewicht"]');
        await zahnradAuf();
      }],
      ['gewicht, niedrigste am Tag', async () => {
        await page.click('.tabs button[data-v="gewicht"]');
        await zahnradAuf();
        await page.click('#wModePanel button[data-wmode="min"]');
        await page.click('#wRange button[data-range="woche"]');
        const zeile = await page.$('#wList [data-wsel]');
        if (zeile) await zeile.click();
      }],
      ['ziele', async () => { await page.click('.tabs button[data-v="ziele"]') }],
      ['Heute, Gruppen aufgeklappt', async () => {
        await page.click('.tabs button[data-v="heute"]');
        for (let i = 0; i < 8; i += 1) {
          // Nur die sichtbaren: #stockList steht zu dem Zeitpunkt schon im
          // Dokument, ist aber ausgeblendet – darauf klicken geht nicht.
          const zu = await page.$('#dayItems .item[data-grp]:not(.auf), #meals .item[data-grp]:not(.auf)');
          if (!zu) break;
          await zu.click();
          await page.waitForTimeout(80);
        }
      }],
      ['Vorrat aufgeklappt', async () => {
        await page.click('.tabs button[data-v="vorrat"]');
        await page.click('#stockList .item[data-grp]');
      }],
      ['Produkt bearbeiten', async () => {
        await page.click('.tabs button[data-v="vorrat"]');
        await page.click('#stockList .item[data-id]');
      }],
      ['Listeneintrag bearbeiten', async () => {
        await page.click('#edClose', { timeout: 1000 }).catch(() => {});
        await page.click('.tabs button[data-v="einkauf"]');
        await page.click('#shopList [data-edit]');
      }],
      ['Monatsblatt', async () => {
        await page.click('#edClose', { timeout: 1000 }).catch(() => {});
        await page.click('.tabs button[data-v="heute"]');
        await page.click('#monatAuf');
        await page.waitForSelector('#monat[open]');
        // ein Tag mit Werten, damit die Zeilen mit Punkten dastehen
        const z = await page.$('#mGrid .mz.genau, #mGrid .mz.ungefaehr, #mGrid .mz.verfehlt');
        if (z) await z.click();
      }],
      ['Einstellungen', async () => {
        await page.click('#mZu', { timeout: 1000 }).catch(() => {});
        await page.click('#edClose', { timeout: 1000 }).catch(() => {});
        await page.click('#cogBtn');
        await page.waitForSelector('#setup[open]');
      }],
    ];

    for (const [stelle, hin] of stellen) {
      await hin();
      await page.waitForTimeout(250);
      const { text, flaechen } = await page.evaluate(SAMMLER);
      geprueft += text.length;
      flaechenGeprueft += flaechen.length;
      for (const e of text) {
        if (e.v + 0.05 < e.noetig) {
          befunde.push(`${name}/${stelle}: „${e.inhalt}“ ${e.v.toFixed(2)}:1 (nötig ${e.noetig}, ${e.px}px${e.fett ? ' fett' : ''}, ${e.farbe}) – ${e.wo}`);
        }
      }
      for (const f of flaechen) {
        if (f.v + 0.05 < 3) {
          befunde.push(`${name}/${stelle}: Fläche ${f.v.toFixed(2)}:1 (nötig 3) ${f.farbe} – ${f.wo}`);
        }
      }
    }
    await page.click('#setupClose', { timeout: 1000 }).catch(() => {});
    await page.click('#edClose', { timeout: 1000 }).catch(() => {});
    // Die Zusage: meldet die Rechnerei nichts, darf auch das Bild nichts hergeben.
    if (!rechnerisch.length && befunde.length > vorher) {
      befunde.push(`${name}: pruefePalette meldet nichts, gerendert aber ${befunde.length - vorher} Befunde`);
    }
    await ctx.close();
  }

  await t.test('jeder sichtbare Text trägt genug Kontrast', () => {
    assert.deepEqual(befunde, [], '\n' + befunde.join('\n') + '\n');
  });
  await t.test('es wurde wirklich etwas angesehen', () => {
    assert.ok(geprueft > 300, `nur ${geprueft} Textstellen geprüft – der Sammler greift nicht`);
    assert.ok(flaechenGeprueft > 10, `nur ${flaechenGeprueft} Farbflächen geprüft`);
  });
  console.log(`  ${geprueft} Textstellen und ${flaechenGeprueft} Farbflächen in hell und dunkel nachgerechnet.`);
});
