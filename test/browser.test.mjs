// Oberflächen-Tests im echten Browser (Chromium über Playwright).
// Diese Tests starten einen kleinen Server und laden index.html wie am Handy.
// Was hier NICHT geprüft werden kann: echte Kamera, echtes Mikrofon, echte
// Open-Food-Facts-Antworten und die Texterkennung – dafür gibt es die
// Checkliste in TESTEN.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.log('Playwright ist nicht installiert – Browser-Tests werden übersprungen.');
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

test('Oberfläche im Browser', { skip: !chromium, concurrency: false }, async (t) => {
  const { srv, url } = await startServer();
  const browser = await chromium.launch();
  // Platzt etwas ausserhalb eines Untertests, muss der Browser trotzdem
  // zugehen – sonst haengt node --test am offenen Browser statt zu scheitern.
  t.after(async () => { await browser.close().catch(() => {}); srv.close() });
  const errors = [];

  /**
   * Warten, bis eine Bedingung stimmt – auch wenn sie im Browser asynchron ist.
   * Wichtig: page.waitForFunction wartet NICHT auf ein zurückgegebenes Promise.
   * Ein async-Prädikat liefert dort immer ein Promise-Objekt, und das gilt als
   * „wahr“ – der Test wartet dann in Wirklichkeit gar nicht. page.evaluate
   * dagegen löst Promises auf, darum wird hier selbst gepollt.
   */
  async function waitFor(page, fn, message, timeout = 30000) {
    const ende = Date.now() + timeout;
    for (;;) {
      if (await page.evaluate(fn)) return;
      if (Date.now() > ende) throw new Error(`Zeitüberschreitung beim Warten auf: ${message}`);
      await page.waitForTimeout(100);
    }
  }

  /** Nur echte Skriptfehler sammeln, keine absichtlich geblockten Dateien. */
  function watch(page) {
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      if (/Failed to load resource|net::ERR_|MIME type/.test(m.text())) return;
      errors.push(m.text());
    });
  }

  /**
   * Frische Seite mit leerem Speicher.
   * serviceWorkers: 'block' ist wichtig: Anfragen, die ein Service Worker
   * stellt, gehen an page.route vorbei – dann würden die Attrappen unten
   * umgangen und die Tests gingen wirklich ins Netz. Der Service Worker
   * bekommt weiter unten einen eigenen Test.
   */
  async function open(opts = {}) {
    const ctx = await browser.newContext({
      viewport: { width: 360, height: 740 }, locale: 'de-AT', serviceWorkers: 'block', ...opts,
    });
    // Die Startanimation legt sich beim ersten Öffnen über die ganze App. Sie
    // merkt sich in sessionStorage, dass sie schon lief – dieser Merker wird
    // hier vorab gesetzt, damit jeder Test sofort die Oberfläche vor sich hat.
    // Die Animation selbst prüft test/intro.test.mjs, ohne diesen Merker.
    await ctx.addInitScript(() => {
      try { sessionStorage.setItem('basecamp.introGesehen', '1') } catch (e) {}
    });
    const page = await ctx.newPage();
    watch(page);
    // Nichts darf versehentlich ins Netz gehen
    await page.route('**://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await page.route('**://fonts.gstatic.com/**', (r) => r.abort());
    await page.route('**://unpkg.com/**', (r) => r.abort());
    await page.route('**://cdn.jsdelivr.net/**', (r) => r.abort());
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__app);
    return { ctx, page };
  }

  await t.test('lädt ohne Skriptfehler und zeigt den leeren Zustand', async () => {
    const { ctx, page } = await open();
    assert.equal(await page.title(), 'Base Camp');
    await assert.doesNotReject(page.waitForSelector('#dayItems .empty'));
    assert.match(await page.textContent('#dLabel'), /Heute/);
    await ctx.close();
  });

  await t.test('Spracheingabe: mehrere Produkte nacheinander', async () => {
    const { ctx, page } = await open();
    await page.click('.tabs button[data-v="add"]');
    await page.fill('#voiceIn', 'zwei Kilo Reis 2,49 Hofer und ein halbes Kilo Topfen beim Spar');
    await page.click('#voiceGo');
    await page.waitForSelector('#ed[open]');
    assert.equal(await page.inputValue('#fName'), 'Reis');
    assert.equal(await page.inputValue('#fQty'), '2000');
    assert.equal(await page.inputValue('#fPrice'), '2.49');
    assert.equal(await page.inputValue('#fStore'), 'Hofer');
    assert.match(await page.textContent('#edSrc'), /noch 1 weitere/);
    await page.click('#edSave');
    // zweites Produkt aus der Warteschlange
    await page.waitForFunction(() => document.getElementById('fName').value === 'Topfen');
    assert.equal(await page.inputValue('#fQty'), '500');
    assert.equal(await page.inputValue('#fStore'), 'Spar');
    await page.click('#edSave');
    await page.waitForFunction(() => !document.getElementById('ed').open);
    assert.equal(await page.evaluate(() => window.__app.S().items.length), 2);
    await ctx.close();
  });

  await t.test('Aufteilen: Tage und Portion rechnen sich gegenseitig aus', async () => {
    const { ctx, page } = await open();
    await page.click('.tabs button[data-v="add"]');
    await page.click('#aManual');
    await page.waitForSelector('#ed[open]');
    await page.fill('#fName', 'Testreis');
    await page.fill('#fQty', '1000');
    await page.fill('#fPer', '2');
    await page.fill('#fDays', '5');
    await page.waitForFunction(() => document.getElementById('fPortion').value === '100');
    // andersherum
    await page.fill('#fPortion', '250');
    await page.waitForFunction(() => document.getElementById('fDays').value === '2');
    assert.match(await page.textContent('#edSum'), /reicht/);
    await ctx.close();
  });

  await t.test('ein Foto-Knopf, der Kamera UND Galerie anbietet (kein capture)', async () => {
    const { ctx, page } = await open();
    assert.equal(await page.locator('#aFoto').count(), 1, 'der eine Foto-Knopf');
    assert.equal(await page.locator('#aLabel, #aBarPhoto, #fBar').count(), 0, 'die zwei alten Knöpfe sind weg');
    assert.match(await page.textContent('#aFoto'), /Barcode oder Nährwerttabelle/);
    for (const id of ['fFoto', 'fLabel']) {
      assert.equal(await page.getAttribute('#' + id, 'capture'), null, `#${id} darf nicht nur die Kamera öffnen`);
      assert.match(await page.getAttribute('#' + id, 'accept'), /image/);
    }
    await ctx.close();
  });

  await t.test('Teilen: ein nicht angekommenes Bild meldet sich, ohne Startanimation', async () => {
    // Bewusst OHNE den Intro-Merker: mit ?geteilt= darf kein Berg kommen.
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, locale: 'de-AT', serviceWorkers: 'block' });
    const page = await ctx.newPage();
    watch(page);
    await page.route('**://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await page.route('**://fonts.gstatic.com/**', (r) => r.abort());
    await page.goto(url + '?geteilt=0', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__app);
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains('mitIntro')), false, 'keine Animation');
    await page.waitForFunction(() => /nicht angekommen/.test(document.getElementById('toast').textContent));
    assert.equal(await page.evaluate(() => location.search), '', 'der Hinweis in der Adresse ist weg');
    await ctx.close();
  });

  await t.test('Teilen: geteiltes Bild mit Barcode öffnet das Produkt', async () => {
    const { ctx, page } = await open();
    await page.route('**://world.openfoodfacts.org/api/v2/product/**', (route) => route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ status: 1, product: {
        product_name_de: 'Skyr', brands: 'Testmarke', quantity: '450 g', product_quantity: 450, product_quantity_unit: 'g',
        nutriments: { 'energy-kcal_100g': 63, proteins_100g: 11, carbohydrates_100g: 4, sugars_100g: 4, fat_100g: 0.2, fiber_100g: 0 },
      } }),
    }));
    // Nachgestellter BarcodeDetector (den hat dieses Chromium nicht).
    await ctx.addInitScript(() => {
      window.BarcodeDetector = class { async detect() { return [{ rawValue: '9001234567890' }] } };
    });
    // So legt der Service Worker das geteilte Bild ab.
    await page.evaluate(async () => {
      const cv = document.createElement('canvas'); cv.width = 40; cv.height = 20;
      cv.getContext('2d').fillRect(0, 0, 40, 20);
      const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
      const c = await caches.open('basislager-teilen');
      await c.put('geteiltes-bild', new Response(blob, { headers: { 'Content-Type': 'image/png' } }));
    });
    await page.goto(url + '?geteilt=1', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#ed[open]');
    assert.equal(await page.inputValue('#fName'), 'Testmarke Skyr');
    assert.equal(await page.inputValue('#nProt'), '11');
    assert.equal(await page.evaluate(() => location.search), '');
    assert.equal(await page.evaluate(async () => !!(await (await caches.open('basislager-teilen')).match('geteiltes-bild'))), false,
      'das Bild bleibt nicht liegen');
    await ctx.close();
  });

  await t.test('Cut oder Bulk: Standard wählen, Zeitraum anlegen und löschen', async () => {
    const { ctx, page } = await open();
    await page.click('.tabs button[data-v="ziele"]');
    assert.equal(await page.getAttribute('#modusPick [data-modus="bulk"]', 'aria-pressed'), 'true', 'Standard ist Bulk');
    await page.click('#modusPick [data-modus="cut"]');
    const s = await page.evaluate(() => window.__app.S());
    assert.equal(s.modus, 'cut');
    const heute = await page.evaluate(() => window.__app.today());
    assert.equal(s.verlauf.at(-1).ab, heute, 'ab heute festgehalten');
    assert.equal(s.verlauf.at(-1).modus, 'cut');
    assert.equal(s.verlauf[0].modus, 'bulk', 'die Zeit davor bleibt Bulk');

    await page.fill('#phVon', '2027-04-10');
    await page.fill('#phBis', '2027-04-23');
    await page.selectOption('#phModus', 'bulk');
    await page.click('#phAdd');
    assert.match(await page.textContent('#phasenListe'), /Bulk/);
    assert.equal(await page.evaluate(() => window.__app.tagInfo('2027-04-15').modus), 'bulk');
    assert.equal(await page.evaluate(() => window.__app.tagInfo('2027-05-15').modus), 'cut');
    await page.click('#phasenListe button[data-ph]');
    assert.equal(await page.evaluate(() => window.__app.S().phasen.length), 0);
    // überlebt das Neuladen
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__app);
    assert.equal(await page.evaluate(() => window.__app.S().modus), 'cut');
    await ctx.close();
  });

  await t.test('Monatsblatt: Tage gefärbt, blättern, wischen, Tag ansehen, Kosten im Schnitt', async () => {
    const { ctx, page } = await open();
    await page.evaluate(() => {
      const a = window.__app, t = a.today();
      // 200 g pro Tag à 100 kcal/100 g: 200 kcal, 20 g Eiweiß, 2 € pro Tag
      a.setS({
        goals: { kcal: 200, prot: 20, carb: 20, fat: 2, sugar: 2, weight: 0 }, modus: 'bulk',
        items: [{ id: 'm1', name: 'Reis', qty: 1000, unit: 'g', portion: 100, per: 2, start: a.addDays(t, -2), price: 10,
          n: { kcal: 100, prot: 10, carb: 10, sugar: 1, fat: 1, fiber: 0 } }],
      });
    });
    await page.click('#monatAuf');
    await page.waitForSelector('#monat[open]');
    const info = await page.evaluate(() => {
      const t = window.__app.today();
      const d = new Date(+t.slice(0, 4), +t.slice(5, 7), 0).getDate();
      const zelle = document.querySelector(`#mGrid [data-mtag="${t}"]`);
      return { tage: document.querySelectorAll('#mGrid [data-mtag]').length, soll: d, heute: zelle.className, kosten: zelle.textContent };
    });
    assert.equal(info.tage, info.soll, 'jeder Tag des Monats hat ein Feld');
    assert.match(info.heute, /\bgenau\b/, 'heute ist sehr genau getroffen');
    assert.match(info.heute, /\bsel\b/, 'und gewählt');
    assert.match(info.kosten, /2 €/, 'Essenskosten des Tages');
    assert.equal(await page.locator(`#mGrid [data-mtag="${await page.evaluate(() => window.__app.today())}"] .pk i`).count(), 5,
      'im Bulk fünf Punkte, je Wert einer');
    assert.match(await page.textContent('#mInfo'), /sehr genau/);
    assert.match(await page.textContent('#mInfo'), /Kalorien/);

    // Kosten im Schnitt: 2 € pro Tag, als Woche 14 €
    assert.match(await page.textContent('#kZahl'), /2,00/);
    await page.click('#kSeg [data-k="woche"]');
    assert.match(await page.textContent('#kZahl'), /14,00/);
    assert.equal(await page.evaluate(() => localStorage.getItem('einkaufProtein.v1.kosten')), 'woche', 'Wahl bleibt');

    // blättern und wischen
    const titel = await page.textContent('#mTitel');
    await page.click('#mNach');
    assert.notEqual(await page.textContent('#mTitel'), titel);
    const box = await page.locator('#mFlaeche').boundingBox();
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width - 30, y);
    await page.mouse.down();
    await page.mouse.move(box.x + 40, y, { steps: 6 });
    await page.mouse.up();
    assert.notEqual(await page.textContent('#mTitel'), titel, 'Wischen nach links blättert vor');
    await page.mouse.move(box.x + 30, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 40, y, { steps: 6 });
    await page.mouse.up();
    await page.mouse.move(box.x + 30, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 40, y, { steps: 6 });
    await page.mouse.up();
    assert.equal(await page.textContent('#mTitel'), titel, 'zweimal zurück: wieder der Monat von heute');

    // gestern antippen und öffnen
    const gestern = await page.evaluate(() => window.__app.addDays(window.__app.today(), -1));
    if (await page.locator(`#mGrid [data-mtag="${gestern}"]`).count()) {
      await page.click(`#mGrid [data-mtag="${gestern}"]`);
      await page.click('#mOeffnen');
      assert.equal(await page.isVisible('#monat'), false);
      assert.match(await page.textContent('#dLabel'), /Gestern|\d/);
    } else {
      await page.click('#mZu');
    }
    assert.equal(await page.evaluate(() => document.getElementById('monat').open), false);
    await ctx.close();
  });

  await t.test('Monatsblatt: ganz offen, zu nur mit dem Kreuz', async () => {
    const { ctx, page } = await open();
    await page.click('#monatAuf');
    await page.waitForSelector('#monat[open]');
    await page.waitForTimeout(400);   // das Blatt fährt kurz hoch
    const lage = await page.evaluate(() => {
      const r = document.getElementById('monat').getBoundingClientRect();
      return { top: r.top, left: r.left, w: r.width, h: r.height, vw: innerWidth, vh: innerHeight };
    });
    assert.ok(Math.abs(lage.top) < 1 && Math.abs(lage.left) < 1, `oben links bündig (${lage.top}/${lage.left})`);
    assert.ok(lage.w >= lage.vw - 1 && lage.h >= lage.vh - 1, `füllt den Schirm (${lage.w}×${lage.h} von ${lage.vw}×${lage.vh})`);
    assert.equal(await page.locator('#mGriff, .griff').count(), 0, 'kein Griff mehr');

    // Ganz nach unten gescrollt: Kreuz und Pfeile bleiben oben erreichbar
    await page.evaluate(() => { const d = document.getElementById('monat'); d.scrollTop = d.scrollHeight });
    await page.waitForTimeout(100);
    const kreuz = await page.evaluate(() => {
      const r = document.getElementById('mZu').getBoundingClientRect();
      const d = document.getElementById('monat');
      return { top: r.top, bottom: r.bottom, gescrollt: d.scrollTop };
    });
    assert.ok(kreuz.gescrollt > 100, 'das Blatt ist wirklich gescrollt');
    assert.ok(kreuz.top >= 0 && kreuz.bottom < 120, `Kreuz steht oben (${kreuz.top})`);
    await page.click('#mNach');
    assert.equal(await page.evaluate(() => document.getElementById('monat').open), true, 'Pfeil blättert, schließt nicht');

    // Ein Tipp auf eine Lücke (das Dialog-Element selbst) schließt nicht
    await page.evaluate(() => document.getElementById('monat').dispatchEvent(new MouseEvent('click', { bubbles: true })));
    assert.equal(await page.evaluate(() => document.getElementById('monat').open), true, 'Lücke schließt nicht');
    // Nach unten wischen schließt nicht
    const box = await page.locator('.mkopf').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + 10);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + 400, { steps: 8 });
    await page.mouse.up();
    assert.equal(await page.evaluate(() => document.getElementById('monat').open), true, 'Wischen nach unten schließt nicht');

    await page.click('#mZu');
    assert.equal(await page.evaluate(() => document.getElementById('monat').open), false, 'das Kreuz schließt');
    await ctx.close();
  });

  await t.test('Tagesabschluss auf Heute, Serie und Jahresüberblick', async () => {
    const { ctx, page } = await open();
    await page.evaluate(() => {
      const a = window.__app, t = a.today();
      a.setS({
        goals: { kcal: 200, prot: 20, carb: 20, fat: 2, sugar: 2, weight: 0 }, modus: 'bulk',
        items: [{ id: 's1', name: 'Reis', qty: 1000, unit: 'g', portion: 100, per: 2, start: a.addDays(t, -3),
          n: { kcal: 100, prot: 10, carb: 10, sugar: 1, fat: 1, fiber: 0 } }],
      });
    });
    assert.equal(await page.textContent('#hSatz'), 'Alle Werte im Ziel.');
    assert.equal(await page.textContent('#hSerie'), '4 Tage am Stück');
    await page.click('#monatAuf');
    const jahr = await page.evaluate(() => {
      const j = +window.__app.today().slice(0, 4);
      return { n: document.querySelectorAll('#mJahr [data-jtag]').length, soll: (j % 4 === 0 && j % 100 !== 0) || j % 400 === 0 ? 366 : 365 };
    });
    assert.equal(jahr.n, jahr.soll, 'ein Kästchen je Tag des Jahres');
    assert.match(await page.textContent('#mSerie'), /4 Tage am Stück/);
    // Ein Tipp ins Jahr springt zum Tag
    const ziel = await page.evaluate(() => {
      const t = window.__app.today();
      return t.slice(5, 7) === '01' ? t.slice(0, 4) + '-02-10' : t.slice(0, 4) + '-01-10';
    });
    // Ohne Koordinaten: das Blatt fährt beim Öffnen noch hoch, und ein
    // Kästchen ist nur ein paar Pixel groß – ein Klick auf eine Stelle träfe
    // unter Last das Nachbarkästchen.
    await page.dispatchEvent(`#mJahr [data-jtag="${ziel}"]`, 'click');
    assert.equal(await page.getAttribute('#mGrid .mz.sel', 'data-mtag'), ziel);
    await ctx.close();
  });

  await t.test('Barcode-Suche mit nachgestellter Antwort', async () => {
    const { ctx, page } = await open();
    await page.route('**://world.openfoodfacts.org/api/v2/product/**', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 1,
        product: {
          product_name_de: 'Magerquark', brands: 'Schärdinger', quantity: '500 g',
          product_quantity: 500, product_quantity_unit: 'g',
          nutriments: { 'energy-kcal_100g': 67, proteins_100g: 12, carbohydrates_100g: 4, sugars_100g: 4, fat_100g: 0.3, fiber_100g: 0 },
        },
      }),
    }));
    await page.click('.tabs button[data-v="add"]');
    await page.fill('#eanIn', '9001234567890');
    await page.click('#eanGo');
    await page.waitForSelector('#ed[open]');
    assert.equal(await page.inputValue('#fName'), 'Schärdinger Magerquark');
    assert.equal(await page.inputValue('#fQty'), '500');
    assert.equal(await page.inputValue('#nProt'), '12');
    assert.equal(await page.isVisible('#edHint'), false, 'alles da, kein Hinweis nötig');
    await ctx.close();
  });

  await t.test('Barcode ohne Nährwerte und ohne Packungsgröße fragt nach', async () => {
    const { ctx, page } = await open();
    await page.route('**://world.openfoodfacts.org/api/v2/product/**', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ status: 1, product: { product_name: 'Irgendwas', brands: '', nutriments: {} } }),
    }));
    await page.click('.tabs button[data-v="add"]');
    await page.fill('#eanIn', '9001234567890');
    await page.click('#eanGo');
    await page.waitForSelector('#ed[open]');
    assert.equal(await page.isVisible('#edHint'), true);
    const hint = await page.textContent('#edHint');
    assert.match(hint, /Werte aus Foto lesen/, 'weist auf das Nährwert-Foto hin');
    assert.match(hint, /Packungsgröße|Menge/);
    await ctx.close();
  });

  await t.test('Produkt nicht gefunden', async () => {
    const { ctx, page } = await open();
    await page.route('**://world.openfoodfacts.org/api/v2/product/**', (route) => route.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify({ status: 0 }),
    }));
    await page.click('.tabs button[data-v="add"]');
    await page.fill('#eanIn', '9001234567890');
    await page.click('#eanGo');
    await page.waitForSelector('#ed[open]');
    assert.match(await page.textContent('#edSrc'), /nicht in der Datenbank/);
    await ctx.close();
  });

  await t.test('offline: die App bleibt bedienbar', async () => {
    const { ctx, page } = await open();
    await page.route('**://world.openfoodfacts.org/**', (route) => route.abort());
    await page.click('.tabs button[data-v="add"]');
    await page.fill('#eanIn', '9001234567890');
    await page.click('#eanGo');
    await page.waitForSelector('#ed[open]');
    assert.match(await page.textContent('#edSrc'), /Keine Verbindung/);
    await ctx.close();
  });

  await t.test('Barcode aus Foto über ZXing (nachgestellte Bibliothek)', async () => {
    const { ctx, page } = await open();
    // ZXing durch eine Attrappe ersetzen, die immer denselben Code liefert
    await page.route('**://unpkg.com/**', (route) => route.fulfill({
      status: 200, contentType: 'text/javascript',
      body: `window.ZXing={DecodeHintType:{TRY_HARDER:1,POSSIBLE_FORMATS:2},BarcodeFormat:{EAN_13:1,EAN_8:2,UPC_A:3,UPC_E:4},
        HybridBinarizer:function(){},GlobalHistogramBinarizer:function(){},BinaryBitmap:function(){},HTMLCanvasElementLuminanceSource:function(){},
        MultiFormatReader:function(){this.setHints=function(){};this.decode=function(){return {getText:function(){return '4001234567890'}}}}};`,
    }));
    await page.route('**://world.openfoodfacts.org/api/v2/product/**', (route) => route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ status: 1, product: { product_name: 'Aus Foto', product_quantity: 250, nutriments: { 'energy-kcal_100g': 100, proteins_100g: 9 } } }),
    }));
    await page.click('.tabs button[data-v="add"]');
    // 1×1-PNG als Foto
    await page.setInputFiles('#fFoto', {
      name: 'barcode.png', mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'),
    });
    await page.waitForSelector('#ed[open]');
    assert.equal(await page.inputValue('#fName'), 'Aus Foto');
    await ctx.close();
  });

  /** Nachgestellte Texterkennung: liefert eine österreichische Tabelle. */
  const TESS_ATTRAPPE = `window.Tesseract={recognize:async function(){window.__ocrLief=(window.__ocrLief||0)+1;
    return {data:{text:'Durchschnittliche Nährwerte pro 100 g\\nEnergie 1046 kJ / 250 kcal\\nFett 8 g\\ndavon gesättigte Fettsäuren 2 g\\nKohlenhydrate 30 g\\ndavon Zucker 5 g\\nEiweiß 12 g\\nSalz 0,5 g'}}}};`;
  const PIXEL = { name: 'foto.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') };

  await t.test('Foto lesen: Barcode unbekannt – die Tabelle auf demselben Foto wird gelesen', async () => {
    const { ctx, page } = await open();
    await ctx.addInitScript(() => { window.BarcodeDetector = class { async detect() { return [{ rawValue: '9009999999990' }] } } });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__app);
    await page.route('**://world.openfoodfacts.org/api/v2/product/**', (r) => r.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify({ status: 0 }) }));
    await page.route('**://cdn.jsdelivr.net/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: TESS_ATTRAPPE }));
    await page.click('.tabs button[data-v="add"]');
    await page.setInputFiles('#fFoto', PIXEL);
    await page.waitForSelector('#ed[open]');
    assert.equal(await page.evaluate(() => window.__ocrLief), 1, 'die Texterkennung lief');
    assert.equal(await page.inputValue('#nProt'), '12');
    assert.equal(await page.inputValue('#nKcal'), '250');
    assert.match(await page.textContent('#edSrc'), /nicht in der Datenbank/);
    assert.match(await page.textContent('#edSrc'), /Nährwerttabelle auf dem Foto/);
    // Der Barcode bleibt am Produkt: beim nächsten Mal kennt die App es
    await page.fill('#fName', 'Testriegel');
    await page.fill('#fQty', '50');
    await page.click('#edSave');
    assert.equal(await page.evaluate(() => window.__app.S().products['9009999999990'].n.prot), 12);
    await ctx.close();
  });

  await t.test('Foto lesen: Produkt bekannt, aber ohne Nährwerte – Name von dort, Werte vom Foto', async () => {
    const { ctx, page } = await open();
    await ctx.addInitScript(() => { window.BarcodeDetector = class { async detect() { return [{ rawValue: '9008888888880' }] } } });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__app);
    await page.route('**://world.openfoodfacts.org/api/v2/product/**', (r) => r.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ status: 1, product: { product_name: 'Bergkäse', brands: 'Alma', product_quantity: 200, nutriments: {} } }) }));
    await page.route('**://cdn.jsdelivr.net/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: TESS_ATTRAPPE }));
    await page.click('.tabs button[data-v="add"]');
    await page.setInputFiles('#fFoto', PIXEL);
    await page.waitForSelector('#ed[open]');
    assert.equal(await page.inputValue('#fName'), 'Alma Bergkäse', 'Name aus der Datenbank');
    assert.equal(await page.inputValue('#fQty'), '200', 'Packung aus der Datenbank');
    assert.equal(await page.inputValue('#nProt'), '12', 'Werte vom Foto');
    assert.match(await page.textContent('#edSrc'), /Name aus Open Food Facts, Nährwerte aus der Tabelle/);
    await ctx.close();
  });

  await t.test('Foto lesen: kein Barcode – gleich die Nährwerttabelle', async () => {
    const { ctx, page } = await open();
    await ctx.addInitScript(() => { window.BarcodeDetector = class { async detect() { return [] } } });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__app);
    let offGefragt = 0;
    await page.route('**://world.openfoodfacts.org/**', (r) => { offGefragt++; r.abort() });
    await page.route('**://cdn.jsdelivr.net/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: TESS_ATTRAPPE }));
    await page.click('.tabs button[data-v="add"]');
    await page.setInputFiles('#fFoto', PIXEL);
    await page.waitForSelector('#ed[open]');
    assert.equal(await page.inputValue('#nCarb'), '30');
    assert.equal(offGefragt, 0, 'ohne Barcode wird die Datenbank nicht gefragt');
    assert.match(await page.textContent('#edSrc'), /Aus dem Foto gelesen/);
    await ctx.close();
  });

  await t.test('Einkaufsliste und Preisvergleich', async () => {
    const { ctx, page } = await open();
    await page.click('.tabs button[data-v="einkauf"]');
    await page.fill('#shopIn', 'Hühnerbrust 1 kg und Magerquark 500 g');
    await page.click('#shopAdd');
    await page.waitForSelector('#shopList .item');
    assert.equal(await page.locator('#shopList .item').count(), 2);
    const cmp = await page.textContent('#shopCmp');
    assert.match(cmp, /Am günstigsten/);
    assert.match(cmp, /Kaufland Lindau/);
    // Abhaken
    await page.locator('#shopList input[type=checkbox]').first().check();
    assert.equal(await page.locator('#shopList .done').count(), 1);
    await ctx.close();
  });

  await t.test('Mahlzeiten-Ansicht', async () => {
    const { ctx, page } = await open();
    await page.evaluate(() => {
      const t = window.__app.today();
      window.__app.setS({
        items: [
          { id: 'a', name: 'Haferflocken', qty: 1000, unit: 'g', portion: 100, per: 1, start: t, n: { kcal: 370, prot: 13.5, carb: 59, sugar: 1, fat: 7, fiber: 10 } },
          { id: 'b', name: 'Hühnerbrust', qty: 1000, unit: 'g', portion: 150, per: 2, start: t, n: { kcal: 110, prot: 23, carb: 0, sugar: 0, fat: 1.5, fiber: 0 } },
        ],
      });
    });
    const meals = await page.textContent('#meals');
    assert.match(meals, /Frühstück/);
    assert.match(meals, /Mittag/);
    assert.match(meals, /Abend/);
    assert.match(await page.textContent('#dayItems'), /Haferflocken/);
    await ctx.close();
  });

  await t.test('bleibt nach dem Neuladen gespeichert', async () => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, locale: 'de-AT', serviceWorkers: 'block' });
    const page = await ctx.newPage();
    watch(page);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__app);
    await page.click('.tabs button[data-v="add"]');
    await page.fill('#voiceIn', 'Haferflocken 500 g 0,99 Hofer');
    await page.click('#voiceGo');
    await page.waitForSelector('#ed[open]');
    await page.click('#edSave');
    await page.waitForFunction(() => !document.getElementById('ed').open);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__app);
    assert.equal(await page.evaluate(() => window.__app.S().items.length), 1);
    assert.equal(await page.evaluate(() => window.__app.S().items[0].name), 'Haferflocken');
    await ctx.close();
  });

  await t.test('Tastaturbedienung und Fokus im Dialog', async () => {
    const { ctx, page } = await open();
    await page.click('.tabs button[data-v="add"]');
    await page.click('#aManual');
    await page.waitForSelector('#ed[open]');
    // Der Name ist leer → dorthin soll der Fokus
    await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'fName');
    // Escape schließt und leert die Warteschlange
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('ed').open);
    await ctx.close();
  });

  await t.test('Dunkelmodus und 360 px: nichts läuft über', async () => {
    for (const scheme of ['light', 'dark']) {
      for (const width of [360, 414, 720]) {
        const ctx = await browser.newContext({ viewport: { width, height: 740 }, colorScheme: scheme, locale: 'de-AT', serviceWorkers: 'block' });
        const page = await ctx.newPage();
        watch(page);
        await page.goto(url, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => !!window.__app);
        await page.evaluate(() => {
          const t = window.__app.today();
          window.__app.setS({
            items: [{
              id: 'a',
              name: 'Ein ausgesprochen langer Produktname ohne Leerzeichen: Supermarktmarkenmagertopfenbecher',
              qty: 1000, unit: 'g', portion: 250, per: 2, price: 3.49, store: 'Sutterlüty', start: t,
              n: { kcal: 67, prot: 12, carb: 4, sugar: 4, fat: 0.3, fiber: 0 },
            }],
          });
        });
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(over <= 1, `waagrechtes Scrollen bei ${width} px / ${scheme}: ${over} px zu breit`);
        await ctx.close();
      }
    }
  });

  await t.test('PWA: Service Worker speichert die App, sie startet offline', async () => {
    // Hier ist der Service Worker ausdrücklich erlaubt (sonst überall geblockt).
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, locale: 'de-AT' });
    const page = await ctx.newPage();
    watch(page);
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.__app);
    // Warten, bis der Service Worker wirklich übernommen hat UND genau die
    // Adresse gespeichert ist, die beim Neuladen gebraucht wird.
    await waitFor(page, async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg || !reg.active || reg.active.state !== 'activated') return false;
      if (!navigator.serviceWorker.controller) return false;
      const keys = await caches.keys();
      const shell = keys.find((k) => k.includes('shell'));
      if (!shell) return false;
      const c = await caches.open(shell);
      return !!(await c.match(location.href)) && !!(await c.match('index.html'));
    }, 'Service Worker aktiv und App gespeichert');

    // Teilen an die App: Android schickt das Bild als POST an ./teilen.
    const geteilt = await page.evaluate(async () => {
      const fd = new FormData();
      fd.append('bild', new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }), 'x.png');
      const r = await fetch('./teilen', { method: 'POST', body: fd });
      const c = await caches.open('basislager-teilen');
      const b = await c.match('geteiltes-bild');
      const n = b ? (await b.arrayBuffer()).byteLength : -1;
      await c.delete('geteiltes-bild');
      return { url: r.url, n, typ: b && b.headers.get('Content-Type') };
    });
    assert.match(geteilt.url, /\?geteilt=1$/, 'weiter zur App mit Hinweis');
    assert.equal(geteilt.n, 4, 'das Bild liegt für die App bereit');
    assert.equal(geteilt.typ, 'image/png');

    // etwas eintragen, damit wir sehen, dass die Daten die Trennung überleben
    await page.evaluate(() => {
      const t = window.__app.today();
      window.__app.setS({ items: [{ id: 'z', name: 'Offline-Reis', qty: 1000, unit: 'g', portion: 100, per: 2, start: t, n: { kcal: 350, prot: 7, carb: 78, sugar: 0.2, fat: 0.6, fiber: 0 } }] });
    });

    await ctx.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__app, null, { timeout: 20000 });
    assert.equal(await page.title(), 'Base Camp', 'App startet ohne Netz');
    assert.match(await page.textContent('#dayItems'), /Offline-Reis/, 'Daten sind noch da');
    await ctx.setOffline(false);
    await ctx.close();
  });

  await t.test('Datensicherung: sichern, alles löschen, wiederherstellen', async () => {
    const { ctx, page } = await open({ acceptDownloads: true });

    // Etwas zu sichern anlegen: Vorrat, Einkaufsliste, Ziele und ein Preis.
    await page.evaluate(() => {
      const s = window.__app.S();
      s.items = [
        { id: 'a1', name: 'Magerquark', qty: 1000, unit: 'g', per: 1, portion: 250,
          n: { kcal: 67, prot: 12, carb: 4, sugar: 4, fat: 0.3, fiber: 0 },
          start: window.__app.today(), store: 'spar', price: 1.79 },
        { id: 'a2', name: 'Eier', qty: 10, unit: 'stk', piece: 60, per: 1, portion: 120,
          n: { kcal: 137, prot: 12.6, carb: 0.7, sugar: 0.7, fat: 9.3, fiber: 0 },
          start: window.__app.today(), store: 'hofer', price: 3.49 },
      ];
      s.list = [{ id: 'l1', name: 'Haferflocken', done: false }];
      s.goals = { ...s.goals, prot: 185, weight: 92 };
      // Kalender-Gedächtnis: Zeitraum, Ziel-Verlauf und ein eingefrorener Tag
      s.modus = 'cut';
      s.phasen = [{ id: 'ph1', von: '2026-01-01', bis: '2026-04-30', modus: 'bulk' }];
      s.verlauf = [{ ab: '', ziel: { kcal: 2600, prot: 160, carb: 300, fat: 80, sugar: 50 }, modus: 'bulk' },
        { ab: '2026-06-01', ziel: { kcal: 2100, prot: 185, carb: 200, fat: 70, sugar: 40 }, modus: 'cut' }];
      s.tage = { '2026-03-03': { kcal: 2222, prot: 150, carb: 250, fat: 70, sugar: 30, cost: 7.5 } };
      window.__app.setS(s);
    });
    const vorher = await page.evaluate(() => {
      const s = window.__app.S();
      return { anzahl: s.items.length, liste: s.list.length, ziel: s.goals.prot,
        prot: +window.__app.dayTotals(window.__app.today()).t.prot.toFixed(1) };
    });
    assert.equal(vorher.anzahl, 2);
    assert.equal(vorher.prot, 45.1, '250 g Quark + 120 g Ei = 30 + 15,1 g Eiweiß');

    // Sichern: die Datei wirklich auffangen und lesen.
    await page.click('nav button[data-v=ziele]');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('#exp'),
    ]);
    assert.match(download.suggestedFilename(), /^base-camp-\d{4}-\d{2}-\d{2}\.json$/,
      'Dateiname trägt das Datum');
    const datei = path.join(os.tmpdir(), 'sicherung-' + Date.now() + '.json');
    await download.saveAs(datei);
    const gesichert = JSON.parse(fs.readFileSync(datei, 'utf8'));
    assert.equal(gesichert.items.length, 2, 'beide Produkte sind in der Datei');
    assert.equal(gesichert.items[1].name, 'Eier');
    assert.equal(gesichert.goals.prot, 185, 'Ziele sind mitgesichert');
    assert.equal(gesichert.list.length, 1, 'Einkaufsliste ist mitgesichert');

    // Alles löschen – erster Tipp fragt nur nach.
    await page.click('#wipe');
    assert.match(await page.textContent('#wipe'), /Sicher/, 'erster Tipp löscht noch nicht');
    assert.equal(await page.evaluate(() => window.__app.S().items.length), 2, 'noch nichts weg');
    await page.click('#wipe');
    assert.equal(await page.evaluate(() => window.__app.S().items.length), 0, 'jetzt ist alles leer');

    // Wiederherstellen.
    await page.setInputFiles('#imp', datei);
    await waitFor(page, () => window.__app.S().items.length === 2, 'Wiederherstellung');
    const nachher = await page.evaluate(() => {
      const s = window.__app.S();
      return { anzahl: s.items.length, namen: s.items.map((i) => i.name), liste: s.list.length,
        ziel: s.goals.prot, prot: +window.__app.dayTotals(window.__app.today()).t.prot.toFixed(1) };
    });
    assert.deepEqual(nachher.namen, ['Magerquark', 'Eier'], 'beide Produkte sind zurück');
    assert.equal(nachher.liste, 1, 'Einkaufsliste ist zurück');
    assert.equal(nachher.ziel, 185, 'Ziele sind zurück');
    assert.equal(nachher.prot, vorher.prot, 'die Rechnung stimmt wieder genauso');
    const kal = await page.evaluate(() => {
      const s = window.__app.S();
      return { modus: s.modus, phase: s.phasen[0] && s.phasen[0].von, verlauf: s.verlauf.length,
        tag: s.tage['2026-03-03'] && s.tage['2026-03-03'].kcal };
    });
    assert.deepEqual(kal, { modus: 'cut', phase: '2026-01-01', verlauf: 2, tag: 2222 },
      'Modus, Zeiträume, Ziel-Verlauf und eingefrorene Tage sind mitgesichert');

    // Überlebt auch das Neuladen, ist also wirklich gespeichert.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__app);
    assert.equal(await page.evaluate(() => window.__app.S().items.length), 2,
      'nach dem Neuladen immer noch da');

    fs.unlinkSync(datei);
    await ctx.close();
  });

  await t.test('Datensicherung: kaputte Datei zerstört nichts', async () => {
    const { ctx, page } = await open();
    await page.evaluate(() => {
      const s = window.__app.S();
      s.items = [{ id: 'b1', name: 'Reis', qty: 1000, unit: 'g', per: 1, portion: 100,
        n: { kcal: 350, prot: 7, carb: 77, sugar: 0, fat: 1, fiber: 1 }, start: window.__app.today() }];
      window.__app.setS(s);
    });
    await page.click('nav button[data-v=ziele]');

    for (const [inhalt, was] of [
      ['kein json', 'Text statt JSON'],
      ['{"items":"keine Liste"}', 'items ist keine Liste'],
      ['null', 'null'],
      ['[1,2,3]', 'Liste statt Objekt'],
    ]) {
      const datei = path.join(os.tmpdir(), 'kaputt-' + Date.now() + '.json');
      fs.writeFileSync(datei, inhalt);
      await page.setInputFiles('#imp', datei);
      await page.waitForTimeout(150);
      assert.match(await page.textContent('#toast'), /passt nicht/, was + ': Hinweis erscheint');
      assert.equal(await page.evaluate(() => window.__app.S().items[0]?.name), 'Reis',
        was + ': der Vorrat ist unversehrt');
      fs.unlinkSync(datei);
    }
    await ctx.close();
  });

  await t.test('Datensicherung auf dem iPhone: Teilen-Blatt statt Download', async () => {
    const { ctx, page } = await open({
      acceptDownloads: true,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15'
        + ' (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    });
    await page.evaluate(() => {
      const s = window.__app.S();
      s.items = [{ id: 'i1', name: 'Skyr', qty: 450, unit: 'g', per: 1, portion: 150,
        n: { kcal: 63, prot: 11, carb: 4, sugar: 4, fat: 0.2, fiber: 0 }, start: window.__app.today() }];
      window.__app.setS(s);
    });
    await page.click('nav button[data-v=ziele]');

    // 1. Das Gerät kann Dateien teilen -> Teilen-Blatt, kein Download.
    await page.evaluate(() => {
      window.__geteilt = [];
      Object.defineProperty(navigator, 'canShare', {
        value: (d) => !!(d && d.files && d.files.length), configurable: true });
      Object.defineProperty(navigator, 'share', {
        value: async (d) => { window.__geteilt.push({
          name: d.files[0].name, typ: d.files[0].type, inhalt: await d.files[0].text() }); },
        configurable: true });
    });
    const keinDownload = page.waitForEvent('download', { timeout: 1500 })
      .then(() => 'download gekommen').catch(() => 'kein download');
    await page.click('#exp');
    await waitFor(page, () => window.__geteilt.length === 1, 'Teilen-Blatt');
    const geteilt = await page.evaluate(() => window.__geteilt[0]);
    assert.match(geteilt.name, /^base-camp-\d{4}-\d{2}-\d{2}\.json$/);
    assert.equal(geteilt.typ, 'application/json');
    assert.equal(JSON.parse(geteilt.inhalt).items[0].name, 'Skyr', 'die Daten sind in der Datei');
    assert.equal(await keinDownload, 'kein download', 'es wird nicht zusätzlich heruntergeladen');

    // 2. Teilen abgebrochen -> kein Fehler, kein Download.
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'share', { configurable: true, value: async () => {
        const e = new Error('abgebrochen'); e.name = 'AbortError'; throw e; } });
    });
    const nachAbbruch = page.waitForEvent('download', { timeout: 1500 })
      .then(() => 'download gekommen').catch(() => 'kein download');
    await page.click('#exp');
    assert.equal(await nachAbbruch, 'kein download', 'Abbruch löst keinen Download aus');

    // 3. Teilen geht schief -> es wird doch heruntergeladen, nichts geht verloren.
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'share', { configurable: true,
        value: async () => { throw new Error('geht nicht'); } });
    });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exp')]);
    assert.match(dl.suggestedFilename(), /^base-camp-\d{4}-\d{2}-\d{2}\.json$/,
      'Notweg: gewöhnlicher Download');
    await ctx.close();
  });

  await t.test('Einkaufsliste: Bearbeiten legt nichts in den Vorrat', async () => {
    const { ctx, page } = await open();
    await page.evaluate(() => {
      const s = window.__app.S();
      s.list = [{ id: 'l1', name: 'Magerquark', qty: 1000, unit: 'g', done: false }];
      window.__app.setS(s);
    });
    await page.click('.tabs button[data-v="einkauf"]');
    await page.click('[data-edit="l1"]');
    await page.waitForSelector('#ed[open]');

    assert.equal(await page.textContent('#edTitle'), 'Eintrag bearbeiten');
    assert.equal(await page.evaluate(() => document.getElementById('fsNutri').hidden), true,
      'Nährwerte sind hier nicht im Weg');
    assert.equal(await page.evaluate(() => document.getElementById('fsSplit').hidden), true,
      'Aufteilen ebenso wenig');

    await page.fill('#fName', 'Magerquark mager');
    await page.fill('#fQty', '1500');
    await page.click('#edSave');
    await waitFor(page, () => !document.getElementById('ed').open, 'Dialog zu');

    const nach = await page.evaluate(() => {
      const s = window.__app.S();
      return { vorrat: s.items.length, liste: s.list.map((e) => `${e.name} ${e.qty} ${e.done ? 'erledigt' : 'offen'}`) };
    });
    assert.equal(nach.vorrat, 0, 'der Vorrat bleibt leer – darum ging es');
    assert.deepEqual(nach.liste, ['Magerquark mager 1500 offen'],
      'die Änderung steht auf der Liste, der Eintrag bleibt offen');
    await ctx.close();
  });

  await t.test('Einkaufsliste: zweimal „In den Vorrat“ ergibt ein Produkt', async () => {
    const { ctx, page } = await open();
    await page.evaluate(() => {
      const s = window.__app.S();
      s.list = [{ id: 'l1', name: 'Magerquark', qty: 1000, unit: 'g', done: false }];
      window.__app.setS(s);
    });
    await page.click('.tabs button[data-v="einkauf"]');

    await page.click('[data-buy="l1"]');
    await page.waitForSelector('#ed[open]');
    assert.equal(await page.textContent('#edSave'), 'In den Vorrat', 'der Knopf sagt, was passiert');
    await page.click('#edSave');
    await waitFor(page, () => !document.getElementById('ed').open, 'Dialog zu');
    assert.equal(await page.evaluate(() => window.__app.S().list[0].done), true,
      'erst jetzt gilt der Eintrag als erledigt');

    // Noch einmal – jetzt muss das vorhandene Produkt aufgehen, kein zweites.
    await page.evaluate(() => { const s = window.__app.S(); s.list[0].done = false; window.__app.setS(s); });
    await page.click('[data-buy="l1"]');
    await page.waitForSelector('#ed[open]');
    assert.match(await page.textContent('#edSrc'), /schon im Vorrat/, 'die App sagt, dass es das schon gibt');
    await page.fill('#fQty', '2000');
    await page.click('#edSave');
    await waitFor(page, () => !document.getElementById('ed').open, 'Dialog zu');

    const v = await page.evaluate(() => window.__app.S().items.map((i) => `${i.name} ${i.qty}`));
    assert.deepEqual(v, ['Magerquark 2000'], 'ein Produkt mit der neuen Menge, nicht zwei');
    await ctx.close();
  });

  await t.test('Der Fokus springt nicht unter den tippenden Fingern weg', async () => {
    // Der Editor setzte den Fokus erst im nächsten Bild. Wer den Dialog
    // öffnete und sofort losschrieb, verlor mitten im Wort den Cursor an das
    // Namensfeld – aus „2000“ in der Menge wurde „Magerquark2000“ im Namen.
    // Dieser Test hat den Fehler als Wackler in jedem dritten Lauf gezeigt;
    // hier wird er mit Absicht herbeigeführt.
    const { ctx, page } = await open();
    await page.evaluate(() => {
      const s = window.__app.S();
      s.items = [{
        id: 'p1', name: 'Magerquark', qty: 1000, unit: 'g', piece: 0, price: 1.49, store: 'Hofer',
        n: { kcal: 67, prot: 12, carb: 4, sugar: 4, fat: 0.3, fib: 0 }, per: 2, portion: 50,
        start: window.__app.today(), meal: [],
      }];
      window.__app.setS(s);
    });
    await page.click('.tabs button[data-v="vorrat"]');
    await page.click('#stockList .item');
    await page.waitForSelector('#ed[open]');

    // Zwei Bilder abwarten: danach hat der Dialog den Fokus endgültig gesetzt
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const fokus = await page.evaluate(() => document.activeElement.id || document.activeElement.tagName);
    assert.notEqual(fokus, 'fName',
      'bei einem vollständig ausgefüllten Produkt darf der Fokus nirgends hinspringen');

    // Und was der Benutzer tippt, bleibt dort, wo er es hintippt
    await page.focus('#fQty');
    await page.evaluate(() => { document.getElementById('fQty').value = '' });
    await page.keyboard.type('2000', { delay: 1 });
    const stand = await page.evaluate(() => ({
      menge: document.getElementById('fQty').value,
      name: document.getElementById('fName').value,
    }));
    assert.deepEqual(stand, { menge: '2000', name: 'Magerquark' },
      'alles Getippte bleibt im Mengenfeld, der Name unberührt');
    await ctx.close();
  });

  await t.test('Bei fehlenden Angaben springt der Fokus trotzdem dorthin', async () => {
    const { ctx, page } = await open();
    await page.click('.tabs button[data-v="add"]');
    await page.click('#aManual');
    await page.waitForSelector('#ed[open]');
    await waitFor(page, () => document.activeElement.id === 'fName',
      'ein leeres neues Produkt setzt den Fokus in das Namensfeld');
    await ctx.close();
  });

  await t.test('Einkaufsliste: Abbrechen ändert nichts', async () => {
    const { ctx, page } = await open();
    await page.evaluate(() => {
      const s = window.__app.S();
      s.list = [{ id: 'l1', name: 'Reis', qty: 1000, unit: 'g', done: false }];
      window.__app.setS(s);
    });
    await page.click('.tabs button[data-v="einkauf"]');
    await page.click('[data-buy="l1"]');
    await page.waitForSelector('#ed[open]');
    await page.fill('#fQty', '5000');
    await page.click('#edClose');
    await waitFor(page, () => !document.getElementById('ed').open, 'Dialog zu');

    const nach = await page.evaluate(() => {
      const s = window.__app.S();
      return { vorrat: s.items.length, erledigt: s.list[0].done, menge: s.list[0].qty };
    });
    assert.deepEqual(nach, { vorrat: 0, erledigt: false, menge: 1000 },
      'nichts im Vorrat, nichts abgehakt, nichts verändert');
    await ctx.close();
  });

  await t.test('Vorgabe: 2 Portionen am Tag, 5 Tage – aber nur bei Neuem', async () => {
    const { ctx, page } = await open();
    await page.click('.tabs button[data-v="add"]');
    await page.fill('#voiceIn', 'Haferflocken 1 kg');
    await page.click('#voiceGo');
    await page.waitForSelector('#ed[open]');
    assert.equal(await page.inputValue('#fPer'), '2', 'zwei Portionen am Tag');
    assert.equal(await page.inputValue('#fDays'), '5', 'Vorrat für fünf Tage');
    assert.equal(await page.inputValue('#fPortion'), '100', '1000 g auf 5 Tage à 2 Portionen');
    await page.click('#edClose');
    await waitFor(page, () => !document.getElementById('ed').open, 'Dialog zu');

    // Ein bestehendes Produkt darf die Vorgabe NICHT überschrieben bekommen.
    await page.evaluate(() => {
      const s = window.__app.S();
      s.items = [{ id: 'v1', name: 'Reis', qty: 2000, unit: 'g', per: 1, portion: 200,
        n: { kcal: 350, prot: 7, carb: 77, sugar: 0, fat: 1, fiber: 1 }, start: window.__app.today() }];
      window.__app.setS(s);
    });
    await page.click('.tabs button[data-v="vorrat"]');
    await page.click('#stockList .item .tx');
    await page.waitForSelector('#ed[open]');
    assert.equal(await page.inputValue('#fPer'), '1', 'eigene Einstellung bleibt');
    assert.equal(await page.inputValue('#fPortion'), '200');
    assert.equal(await page.inputValue('#fDays'), '10', '2000 g bei 200 g am Tag');
    await ctx.close();
  });

  await t.test('Mahlzeiten: mehrere ankreuzen, Automatisch schließt sie aus', async () => {
    const { ctx, page } = await open();
    await page.evaluate(() => {
      const s = window.__app.S();
      s.items = [{ id: 'v1', name: 'Magerquark', qty: 3000, unit: 'g', per: 2, portion: 150,
        n: { kcal: 67, prot: 12, carb: 4, sugar: 4, fat: 0.3, fiber: 0 }, start: window.__app.today() }];
      window.__app.setS(s);
    });
    await page.click('.tabs button[data-v="vorrat"]');
    await page.click('#stockList .item .tx');
    await page.waitForSelector('#ed[open]');
    assert.equal(await page.isChecked('#mAuto'), true, 'anfangs automatisch');

    await page.check('#fMeal input[data-meal="f"]');
    await page.check('#fMeal input[data-meal="a"]');
    assert.equal(await page.isChecked('#mAuto'), false, 'Automatisch geht aus, sobald man wählt');
    assert.match(await page.textContent('#edSum'), /Frühstück \+ Abend/, 'beide stehen in der Zusammenfassung');

    await page.click('#edSave');
    await waitFor(page, () => !document.getElementById('ed').open, 'Dialog zu');
    assert.deepEqual(await page.evaluate(() => window.__app.S().items[0].meal), ['f', 'a']);

    // Auf der Seite „Heute“ muss die Tagesration halbiert ankommen.
    await page.click('.tabs button[data-v="heute"]');
    const mahl = await page.evaluate(() => {
      const p = window.__app.mealPlan(window.__app.today());
      return { f: p.f.map((x) => x.g), m: p.m.length, a: p.a.map((x) => x.g) };
    });
    assert.deepEqual(mahl, { f: [150], m: 0, a: [150] }, '300 g am Tag, je 150 g');

    // Zurück auf Automatisch
    await page.click('.tabs button[data-v="vorrat"]');
    await page.click('#stockList .item .tx');
    await page.waitForSelector('#ed[open]');
    await page.check('#mAuto');
    assert.equal(await page.isChecked('#fMeal input[data-meal="f"]'), false,
      'Automatisch räumt die Einzelwahl ab');
    assert.equal(await page.isChecked('#fMeal input[data-meal="a"]'), false);
    await ctx.close();
  });

  await t.test('Woche zeigt den Schnitt pro Tag, nicht die Summe', async () => {
    const { ctx, page } = await open();
    await page.evaluate(() => {
      const s = window.__app.S();
      s.goals = { ...s.goals, prot: 160 };
      // 1400 g Eiweißquelle: 200 g am Tag, genau 7 Tage lang
      s.items = [{ id: 'v1', name: 'Hühnerbrust', qty: 1400, unit: 'g', per: 2, portion: 100,
        n: { kcal: 110, prot: 23, carb: 0, sugar: 0, fat: 1.5, fiber: 0 },
        start: window.__app.addDays(window.__app.today(), -3) }];
      window.__app.setS(s);
    });
    await page.click('.tabs button[data-v="heute"]');
    const txt = (await page.textContent('#weekSum')).replace(/\s+/g, ' ').trim();
    assert.match(txt, /^Ø \d+ \/ 160 g Eiweiß$/, `erwartet „Ø … / 160 g Eiweiß“, war: ${txt}`);
    const schnitt = Number(txt.match(/Ø (\d+)/)[1]);
    assert.ok(schnitt > 0 && schnitt <= 160, `der Schnitt liegt im Tagesbereich, war ${schnitt}`);
    assert.match(await page.textContent('#sub'), /^Woche Ø \d+ g$/, 'auch oben steht der Schnitt');
    assert.equal(await page.evaluate(() => document.querySelectorAll('#week .d').length), 7,
      'die sieben Balken bleiben');
    await ctx.close();
  });

  await t.test('Geschäft steht auf Automatisch', async () => {
    const { ctx, page } = await open();
    await page.click('.tabs button[data-v="add"]');
    await page.fill('#voiceIn', 'Magerquark 1 kg');
    await page.click('#voiceGo');
    await page.waitForSelector('#ed[open]');
    assert.equal(await page.inputValue('#fStore'), '', 'kein Geschäft festgelegt');
    assert.equal(await page.evaluate(() => {
      const s = document.getElementById('fStore');
      return s.options[s.selectedIndex].textContent;
    }), 'Automatisch', 'und es steht auch „Automatisch“ da');
    await ctx.close();
  });

  // Das Kopf-Skript malt die gespeicherten Farben, bevor die App läuft – sonst
  // blitzt bei jedem Start kurz Grün auf. Es prüft dabei jeden Eintrag und
  // bricht beim kleinsten Zweifel ab. Lehnt es ab, was die App selbst
  // geschrieben hat, wirkt es nie, und niemand merkt es: die App malt gleich
  // darauf ohnehin richtig. Darum hier der echte gespeicherte Text gegen die
  // echten Regeln aus dem Kopf.
  await t.test('das Kopf-Skript nimmt an, was die App speichert', async () => {
    const quelle = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const kopf = quelle.slice(0, quelle.indexOf('<style>'));
    const rahmen = new RegExp(/var m=\/(\^.*?)\/\.exec/.exec(kopf)[1]);
    const erlaubt = new RegExp(/var erlaubt=\/(\^.*?)\/;/.exec(kopf)[1]);
    const wert = new RegExp(/var wert=\/(\^.*?)\/i;/.exec(kopf)[1], 'i');

    const faelle = [
      ['Standard', { main: '#004225', acc: '#e8c14a', mode: 'auto' }],
      ['eigene Farben', { main: '#4a2b5c', acc: '#ff9e6d', mode: 'auto' }],
      ['fest hell', { main: '#2c0042', acc: '#e8c14a', mode: 'light' }],
      ['fest dunkel', { main: '#ff4f00', acc: '#14b8b8', mode: 'dark' }],
    ];
    for (const dunkel of [false, true]) {
      for (const [name, theme] of faelle) {
        const { ctx, page } = await open({ colorScheme: dunkel ? 'dark' : 'light' });
        const gespeichert = await page.evaluate((th) => {
          const a = window.__app, s = a.S();
          s.theme = th; a.setS(s);
          return localStorage.getItem('basislager.themeCss.v1');
        }, theme);
        const wo = `${name}, Handy ${dunkel ? 'dunkel' : 'hell'}`;
        assert.ok(gespeichert, `${wo}: es wurde überhaupt etwas gespeichert`);
        const m = rahmen.exec(gespeichert);
        assert.ok(m, `${wo}: der Rahmen passt – war: ${gespeichert.slice(0, 80)}`);
        for (const stueck of m[2].split(';')) {
          if (!stueck) continue;
          const i = stueck.indexOf(':');
          const k = stueck.slice(0, i), v = stueck.slice(i + 1);
          assert.ok(erlaubt.test(k), `${wo}: „${k}“ steht in der Erlaubnisliste des Kopf-Skripts`);
          assert.ok(wert.test(v), `${wo}: „${k}: ${v}“ ist eine Form, die das Kopf-Skript annimmt`);
        }
        await ctx.close();
      }
    }
  });

  // Nach dem Einlesen einer Sicherung und nach „Alles löschen“ muss die App die
  // Farben neu auftragen. Fehlt das, bleiben die alten bis zum Neuladen stehen.
  await t.test('Wiederherstellen und Löschen tragen die Farben neu auf', async () => {
    const { ctx, page } = await open();
    const kopfFarbe = () => page.evaluate(() =>
      getComputedStyle(document.querySelector('.top')).backgroundColor);

    await page.evaluate(() => {
      const a = window.__app, s = a.S();
      s.theme = { main: '#2c0042', acc: '#e8c14a', mode: 'auto' };
      a.setS(s);
    });
    const violett = await kopfFarbe();
    assert.notEqual(violett, 'rgb(0, 66, 37)', 'die eigene Farbe steht');

    // Eine echte Sicherungsdatei über den echten Knopf einlesen – nicht über
    // window.__app, sonst prüft der Test den Pfad gar nicht, um den es geht.
    const sicherung = JSON.parse(await page.evaluate(() => JSON.stringify(window.__app.S())));
    sicherung.theme = { main: '#004225', acc: '#e8c14a', mode: 'auto' };
    const datei = path.join(os.tmpdir(), `basislager-test-${process.pid}.json`);
    fs.writeFileSync(datei, JSON.stringify(sicherung));
    await page.setInputFiles('#imp', datei);
    await page.waitForFunction(() =>
      getComputedStyle(document.querySelector('.top')).backgroundColor === 'rgb(0, 66, 37)',
      null, { timeout: 4000 }).catch(() => {});
    fs.unlinkSync(datei);
    assert.equal(await kopfFarbe(), 'rgb(0, 66, 37)',
      'nach dem Einlesen steht sofort die Farbe aus der Sicherung, nicht die alte');

    // Und „Alles löschen“ (zweimal tippen) muss ebenfalls sofort zurückfärben
    await page.evaluate(() => {
      const a = window.__app, s = a.S();
      s.theme = { main: '#2c0042', acc: '#e8c14a', mode: 'auto' };
      a.setS(s);
    });
    assert.notEqual(await kopfFarbe(), 'rgb(0, 66, 37)', 'wieder eine eigene Farbe');
    await page.click('.tabs button[data-v="ziele"]');
    await page.click('#wipe');
    await page.click('#wipe');
    assert.equal(await kopfFarbe(), 'rgb(0, 66, 37)',
      'nach „Alles löschen“ steht sofort wieder Grün, nicht die eigene Farbe');
    await ctx.close();
  });

  // Die App rechnet die ganze Oberflaeche aus zwei Farben und weicht dabei
  // manchmal von der Wahl ab. Dann zeigt das Vorschaufeld etwas anderes als
  // die App – das muss sie sagen, nicht stumm tun.
  await t.test('die App sagt es, wenn sie eine Farbe anders malt', async () => {
    const { ctx, page } = await open();
    await page.click('#cogBtn');
    await page.click('#farbenAuf');
    const haupt = page.locator('#picks .pick').first().locator('input[type=text]');
    await haupt.fill('#ff4f00'); await haupt.dispatchEvent('input');
    const w = page.locator('#setupWarn');
    await w.waitFor({ state: 'visible', timeout: 3000 });
    const text = (await w.textContent()).replace(/\s+/g, ' ');
    assert.match(text, /So sieht es in der App aus/,
      `ruhiger Hinweis statt Alarm – stand da: ${text.slice(0, 160)}`);
    assert.match(text, /lesbar/, 'und es steht dabei, warum');
    await ctx.close();
  });

  // Fünf gleiche Becher sollen eine Zeile mit „×5“ sein, nicht fünf Zeilen.
  // Antippen klappt auf, dann ist jede Packung einzeln zu bearbeiten.
  await t.test('Vorrat fasst gleiche Packungen zu einer Zeile zusammen', async () => {
    const { ctx, page } = await open();
    await page.evaluate(() => {
      const a = window.__app, s = a.S();
      const becher = (i) => ({ id: 'q' + i, name: 'Magerquark', qty: 500, unit: 'g',
        price: 1.19, store: 'Hofer', n: { kcal: 67, prot: 12, carb: 4, fat: 0.2 } });
      s.items = [becher(1), becher(2), becher(3), becher(4), becher(5),
        { id: 'h', name: 'Haferflocken', qty: 1000, unit: 'g', n: { kcal: 370, prot: 13 } }];
      a.setS(s);
    });
    await page.click('.tabs button[data-v="vorrat"]');
    assert.equal(await page.locator('#stockList .item').count(), 2,
      'aus sechs Eintraegen werden zwei Zeilen');
    assert.match(await page.textContent('#stockList .item[data-grp]'), /×5/,
      'und an der Gruppe steht, wie viele es sind');

    await page.click('#stockList .item[data-grp]');
    assert.equal(await page.locator('#stockList .item.sub').count(), 5,
      'aufgeklappt stehen die fuenf einzeln da');
    assert.equal(await page.getAttribute('#stockList .item[data-grp]', 'aria-expanded'), 'true');
    const dritte = page.locator('#stockList .item.sub').nth(2);
    assert.match(await dritte.textContent(), /3\. Packung/,
      'nummeriert statt fuenfmal denselben Namen');

    await dritte.click();
    await page.waitForSelector('#ed[open]');
    assert.equal(await page.inputValue('#fName'), 'Magerquark',
      'und jede einzelne laesst sich bearbeiten wie zuvor');
    await page.click('#edClose');

    await page.click('#stockList .item[data-grp]');
    assert.equal(await page.locator('#stockList .item.sub').count(), 0, 'und wieder zuklappen');
    await ctx.close();
  });

  await t.test('Vorrat: eine einzelne Packung bleibt eine gewoehnliche Zeile', async () => {
    const { ctx, page } = await open();
    await page.evaluate(() => {
      const a = window.__app, s = a.S();
      s.items = [{ id: 'h', name: 'Haferflocken', qty: 1000, unit: 'g', n: { kcal: 370, prot: 13 } }];
      a.setS(s);
    });
    await page.click('.tabs button[data-v="vorrat"]');
    assert.equal(await page.locator('#stockList .item[data-grp]').count(), 0,
      'kein Aufklapper, wo es nichts aufzuklappen gibt');
    assert.match(await page.textContent('#stockList .item'), /Haferflocken/);
    await page.click('#stockList .item');
    await page.waitForSelector('#ed[open]');
    assert.equal(await page.inputValue('#fName'), 'Haferflocken');
    await ctx.close();
  });

  // In die Kopfzeile darf nur, was fuer alle Packungen stimmt. „10 Stueck“
  // heisst nicht ueberall gleich viel Gramm – das Stueckgewicht steht je
  // Packung. Dann waere „2x 600 g = 1 300 g“ schlicht falsch gerechnet.
  await t.test('die Kopfzeile rechnet nur vor, was wirklich aufgeht', async () => {
    const { ctx, page } = await open();
    await page.evaluate(() => {
      const a = window.__app, s = a.S();
      const ei = (id, piece) => ({ id, name: 'Eier', qty: 10, unit: 'stk', piece, price: 3.49,
        store: 'Billa', per: 2, portion: 0, start: a.today(),
        n: { kcal: 143, prot: 13, carb: 1, sugar: 1, fat: 10, fiber: 0 } });
      const quark = (id) => ({ id, name: 'Quark', qty: 500, unit: 'g', piece: 0, price: 1.19,
        store: 'Hofer', per: 1, portion: 150, start: a.today(),
        n: { kcal: 67, prot: 12, carb: 4, sugar: 4, fat: 0.3, fiber: 0 } });
      s.items = [ei('e1', 60), ei('e2', 70), quark('q1'), quark('q2')];
      a.setS(s);
    });
    await page.click('.tabs button[data-v="vorrat"]');
    const zeile = async (name) => (await page.locator('#stockList .item[data-grp]')
      .filter({ hasText: name }).locator('.tx > span').textContent()).replace(/\s+/g, ' ');

    assert.match(await zeile('Quark'), /2× 500 g = 1 000 g/,
      'gleich schwere Packungen: die Rechnung steht da');
    const eier = await zeile('Eier');
    assert.match(eier, /1 300 g/, 'verschieden schwere: nur die Summe, und die stimmt');
    assert.doesNotMatch(eier, /=/, 'und keine Rechnung, die nicht aufgeht');
    await ctx.close();
  });

  // Das durchgaengige Format: Gleiches steht ueberall als eine Zeile mit „xN“
  // da – im Vorrat, auf Heute und in jeder Mahlzeitenkarte. Und jede Stelle
  // klappt fuer sich auf: Unter Fruehstueck aufzumachen darf die Tagesliste
  // nicht mit aufreissen.
  await t.test('Heute und die Mahlzeiten fassen Gleiches genauso zusammen', async () => {
    const { ctx, page } = await open();
    await page.evaluate(() => {
      const a = window.__app, s = a.S();
      const becher = (id) => ({ id, name: 'Skyr', qty: 500, unit: 'g', piece: 0, price: 1.19,
        store: 'Hofer', per: 1, portion: 150, start: a.today(), meal: ['f'],
        n: { kcal: 63, prot: 11, carb: 4, sugar: 4, fat: 0.2, fiber: 0 } });
      s.items = [becher('b1'), becher('b2'), becher('b3'), becher('b4'), becher('b5'),
        { id: 'h', name: 'Haferflocken', qty: 1000, unit: 'g', piece: 0, price: 1.29, store: 'Spar',
          per: 1, portion: 80, start: a.today(), meal: ['f'],
          n: { kcal: 370, prot: 13, carb: 60, sugar: 1, fat: 7, fiber: 10 } }];
      a.setS(s);
    });
    await page.click('.tabs button[data-v="heute"]');

    // Tagesliste: eine Zeile statt fuenf
    assert.equal(await page.locator('#dayItems .item').count(), 2,
      'fuenf gleiche Becher und die Haferflocken sind zwei Zeilen');
    const tag = page.locator('#dayItems .item[data-grp]');
    assert.equal(await tag.count(), 1);
    assert.match(await tag.locator('.pill.zahl').textContent(), /×5/);
    assert.match((await tag.locator('.tx > span').textContent()).replace(/\s+/g, ' '),
      /5× 150 g = 750 g/, 'und sie rechnet vor, woher die Menge kommt');

    // Fruehstueckskarte: dasselbe Format
    const fr = page.locator('#meals .card').first();
    assert.match(await fr.locator('h3').textContent(), /Frühstück/);
    assert.equal(await fr.locator('.item').count(), 2);
    assert.match(await fr.locator('.item[data-grp] .pill.zahl').textContent(), /×5/);

    // Unter Fruehstueck aufklappen – die Tagesliste bleibt zu
    await fr.locator('.item[data-grp]').click();
    assert.equal(await fr.locator('.item.sub').count(), 5, 'fuenf Packungen darunter');
    assert.equal(await page.locator('#dayItems .item.sub').count(), 0,
      'die Tagesliste klappt nicht mit auf');
    assert.match(await fr.locator('.item.sub').first().textContent(), /1\. Packung/);

    // und von dort aus laesst sich eine einzelne Packung bearbeiten
    await fr.locator('.item.sub').nth(2).click();
    await page.waitForSelector('#ed[open]');
    assert.equal(await page.inputValue('#fName'), 'Skyr');
    await page.click('#edClose');
    await ctx.close();
  });

  // DER Fehler, der es bis aufs Handy geschafft hat: Eigene Farben waren nach
  // jedem Neustart wieder weg – aber nur im Dunkelmodus. Das Farbblatt wurde
  // vom Kopf-Skript VOR dem eingebauten angelegt, und dessen @media-Regel für
  // den Dunkelmodus gewann dann bei gleicher Stärke. Sichtbar war nur noch die
  // Statusleiste des Handys, die aus einem Meta-Tag kommt.
  // Jede Prüfung davor lief mit leerem Speicher und hat das nie gesehen.
  await t.test('eigene Farben überleben den Neustart, hell wie dunkel', async () => {
    for (const schema of ['light', 'dark']) {
      const { ctx, page } = await open({ colorScheme: schema });
      await page.evaluate(() => {
        const a = window.__app, s = a.S();
        s.theme = { main: '#c62828', acc: '#1565c0', mode: 'auto' };
        a.setS(s);
      });
      const kopf = () => page.evaluate(() =>
        getComputedStyle(document.querySelector('.top')).backgroundColor);
      const vorher = await kopf();
      assert.notEqual(vorher, 'rgb(0, 66, 37)', `${schema}: die eigene Farbe steht erst mal`);

      await page.reload({ waitUntil: 'load' });
      await page.waitForFunction(() => !!window.__app);
      assert.equal(await kopf(), vorher,
        `${schema}: nach dem Neustart steht sie immer noch da`);

      // und auch wirklich das eigene Blatt, nicht zufällig dieselbe Farbe
      const v = await page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue('--brand').trim());
      assert.equal(v.toLowerCase(), '#c72828', `${schema}: --brand kommt aus der eigenen Wahl`);
      await ctx.close();
    }
  });

  // Auf dem Handy liegt schon ein Speicherstand aus der Fassung mit zehn
  // Einzelfarben. Der muss ohne Datenverlust auf zwei Regler zurückfallen:
  // Hintergrund und Balken hat die App immer mitgeführt, die zehn Einzelwerte
  // gibt es nicht mehr. Dazu steht dort noch ein Farbblatt im alten Format
  // (einfaches :root), das im Dunkelmodus verlieren würde – auch das muss die
  // App im Vorbeigehen auf die stärkere Form heben.
  await t.test('ein alter Speicherstand faellt sauber auf zwei Regler zurueck', async () => {
    const { ctx, page } = await open({ colorScheme: 'dark' });
    await page.evaluate(() => {
      localStorage.setItem('einkaufProtein.v1', JSON.stringify({
        items: [], list: [], prices: [], goals: { prot: 150, kcal: 2400, carb: 250, fat: 80, sugar: 50, weight: 0 },
        theme: {
          main: '#c62828', acc: '#1565c0', mode: 'auto', full: true,
          colors: { bg: '#000000', card: '#050505', ink: '#111111', hero: '#112244' },
        },
      }));
      localStorage.setItem('basislager.themeCss.v1',
        ':root{color-scheme:light dark;--bg:#000000;--brand:#112244}');
    });
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => !!window.__app);

    const hole = (n) => page.evaluate((k) =>
      getComputedStyle(document.documentElement).getPropertyValue(k).trim(), n);
    assert.equal((await hole('--brand')).toLowerCase(), '#c72828',
      'der gewaehlte Hintergrund gilt weiter');
    assert.notEqual((await hole('--bg')).toLowerCase(), '#000000',
      'die alten Einzelfarben sind weg, die Seite wird neu gerechnet');
    assert.deepEqual(await page.evaluate(() => Object.keys(window.__app.S().theme).sort()),
      ['acc', 'main', 'mode'], 'im Speicher stehen nur noch die drei Felder');

    await page.click('#cogBtn');
    await page.waitForSelector('#setup[open]');
    assert.equal(await page.locator('#picks').isVisible(), false,
      'die Farbregler sind zu, bis man „Farben bearbeiten“ antippt');
    await page.click('#farbenAuf');
    assert.deepEqual(
      (await page.locator('#picks .pick .nm').allTextContents()).map((x) => x.trim()),
      ['Hintergrund', 'Balken und Zahlen'], 'und genau zwei Regler');

    // Und jetzt genau die Geste, die am Handy nichts bewirkt hat: Farbe
    // waehlen, unten auf „Fertig“ – das muss SOFORT zu sehen sein. Genau hier
    // lag der Fehler: Das Farbblatt stand beim Laden vor dem eingebauten, und
    // dessen Dunkelmodus-Regel gewann. Sichtbar wurde nur die Statusleiste.
    const feld = page.locator('#picks .pick').first().locator('input[type=text]');
    await feld.fill('#1d4ed8');
    await feld.dispatchEvent('input');
    await page.click('#setupDone');
    await page.waitForTimeout(250);
    assert.equal(await page.evaluate(() =>
      getComputedStyle(document.querySelector('.top')).backgroundColor),
    'rgb(29, 78, 216)', 'nach „Fertig“ ist die Kopfleiste wirklich blau');
    await ctx.close();
  });

  /** Den Speicher füllen und neu laden. */
  async function seed(page, daten) {
    await page.evaluate((d) => {
      const s = JSON.parse(localStorage.getItem('einkaufProtein.v1') || '{}');
      localStorage.setItem('einkaufProtein.v1', JSON.stringify({ ...s, ...d }));
    }, daten);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__app);
  }
  /** Der Zustand, den die App gerade im Kopf hat – also nach sanitize().
      Nicht dasselbe wie der Speicher: der wird erst beim Ändern geschrieben. */
  const zustand = (page) => page.evaluate(() => window.__app.S());
  /** Der Zustand, wie er wirklich im Speicher des Browsers liegt. */
  const gespeichert = (page) => page.evaluate(
    () => JSON.parse(localStorage.getItem('einkaufProtein.v1') || '{}'));
  /** Warten, bis der Produkt-Dialog wieder zu ist. Ein geschlossenes <dialog>
      ist unsichtbar, darum greift waitForSelector hier nicht. */
  const edZu = (page) => page.waitForFunction(() => !document.getElementById('ed').open);
  /** Ein Datum relativ zu heute, als YYYY-MM-DD. */
  const tag = (n) => {
    const d = new Date(); d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  await t.test('Gewicht: mit Komma eintragen, und das Ziel zieht mit', async () => {
    const { ctx, page } = await open();
    await page.click('.tabs button[data-v="gewicht"]');
    // Auf dem Handy tippt man 82,4 und nicht 82.4 – ein type="number"-Feld
    // wirft das je nach Tastatur weg. Darum ein Textfeld mit num().
    await page.fill('#wKg', '82,4');
    await page.click('#wSave');
    await page.waitForFunction(() => document.querySelector('#wHero').textContent.includes('82,4'));
    const s = await gespeichert(page);
    assert.equal(s.weights.length, 1);
    assert.equal(s.weights[0].kg, 82.4, 'das Komma wird gelesen');
    assert.match(s.weights[0].t, /^\d\d:\d\d$/, 'die Uhrzeit wird mitgeschrieben');
    assert.equal(s.goals.weight, 82.4, 'das Körpergewicht in den Zielen zieht mit');

    // Eine zweite Wägung am selben Tag kommt dazu – sie löscht die erste nicht.
    // Genau das war vorher anders und ist der Kern dieser Fassung.
    await page.fill('#wKg', '81,9');
    await page.click('#wSave');
    await page.waitForFunction(() => window.__app.S().weights.length === 2);
    const s2 = await gespeichert(page);
    assert.equal(s2.weights.length, 2, 'beide Wägungen bleiben stehen');
    assert.deepEqual(s2.weights.map((x) => x.kg).sort(), [81.9, 82.4]);
    assert.equal(new Set(s2.weights.map((x) => x.id)).size, 2, 'jede mit eigener Nummer');
    // Oben steht jetzt der Tageswert, voreingestellt der Durchschnitt.
    assert.match(await page.textContent('#wHero'), /82,2 kg/, '(82,4 + 81,9) / 2 = 82,15 → 82,2');
    assert.match(await page.textContent('#wHero'), /2 Wägungen im Schnitt/);
    assert.equal(s2.goals.weight, 82.2, 'und das Körpergewicht folgt dem Tageswert');
    await ctx.close();
  });

  await t.test('Gewicht: drei Wägungen an einem Tag, einzeln zu treffen', async () => {
    const { ctx, page } = await open();
    await seed(page, { weights: [
      { id: 'a', d: tag(0), t: '07:00', kg: 83.0 },
      { id: 'b', d: tag(0), t: '13:00', kg: 84.2 },
      { id: 'c', d: tag(0), t: '20:00', kg: 84.8 },
    ] });
    await page.click('.tabs button[data-v="gewicht"]');
    await page.click(`#wList [data-wsel="${tag(0)}"]`);
    await page.waitForSelector('#wPick .ein');

    assert.equal(await page.locator('#wPick .ein').count(), 3, 'alle drei stehen untereinander');
    assert.equal(await page.locator('#wList .wrow').count(), 3, 'und in der Liste auch');
    assert.match(await page.textContent('#wPick'), /3 Wägungen/);
    assert.match(await page.textContent('#wPick'), /84,0 kg/, 'der Tageswert: (83,0 + 84,2 + 84,8) / 3');

    // Die Kurve zeichnet einen Punkt, nicht drei – mit dem zweiten Ring daran.
    assert.equal(await page.locator('#wSvg circle.dot').count(), 1, 'ein Punkt je Tag');
    assert.equal(await page.locator('#wSvg circle.dot2').count(), 1, 'der Ring sagt: mehr als eine');

    // Die mittlere löschen – die anderen beiden bleiben.
    page.once('dialog', (d) => d.accept());
    await page.click('#wPick [data-wdel="b"]');
    await page.waitForFunction(() => window.__app.S().weights.length === 2);
    const s = await gespeichert(page);
    assert.deepEqual(s.weights.map((x) => x.id).sort(), ['a', 'c']);
    assert.equal(s.goals.weight, 83.9, 'der Tageswert rechnet sich neu: (83,0 + 84,8) / 2');
    await ctx.close();
  });

  await t.test('Gewicht: das Zahnrad schaltet um, was an einem Tag zählt', async () => {
    const { ctx, page } = await open();
    await seed(page, { weights: [
      { id: 'a', d: tag(0), t: '07:00', kg: 80.0 },
      { id: 'b', d: tag(0), t: '20:00', kg: 84.0 },
    ] });
    await page.click('.tabs button[data-v="gewicht"]');
    assert.match(await page.textContent('#wModeInfo'), /Durchschnitt des Tages/,
      'die geltende Regel steht ausgeschrieben neben dem Zahnrad');
    assert.match(await page.textContent('#wHero'), /82,0 kg/);

    // Das Feld ist zu, bis man das Zahnrad antippt.
    assert.ok(await page.locator('#wModePanel').isHidden());
    await page.click('#wGear');
    await page.waitForSelector('#wModePanel button[data-wmode="erste"]');
    assert.equal(await page.getAttribute('#wGear', 'aria-expanded'), 'true');

    await page.click('#wModePanel button[data-wmode="erste"]');
    await page.waitForFunction(() => document.querySelector('#wHero').textContent.includes('80,0'));
    assert.match(await page.textContent('#wModeInfo'), /erste Wägung am Tag/);
    let s = await gespeichert(page);
    assert.equal(s.wmode, 'erste', 'die Einstellung wird gespeichert');
    assert.equal(s.weights.length, 2, 'und es geht keine Wägung verloren');
    assert.equal(s.goals.weight, 80, 'das Körpergewicht zieht sofort nach');

    await page.click('#wModePanel button[data-wmode="min"]');
    await page.waitForFunction(() => window.__app.S().wmode === 'min');
    assert.match(await page.textContent('#wHero'), /80,0 kg/, 'die niedrigste ist hier dieselbe');

    // Und die Einstellung überlebt den Neustart.
    await page.reload();
    await page.waitForFunction(() => window.__app);
    await page.click('.tabs button[data-v="gewicht"]');
    assert.match(await page.textContent('#wModeInfo'), /niedrigste am Tag/);
    await ctx.close();
  });

  await t.test('Gewicht: zweimal derselbe Wert in derselben Minute bleibt zweimal', async () => {
    // Der härteste Fall für die Nummernvergabe: gleicher Tag, gleiche Uhrzeit,
    // gleiches Gewicht. Aus Tag und Uhrzeit allein liesse sich kein
    // Unterschied bilden – darum bekommt jede Wägung eine eigene Nummer.
    const { ctx, page } = await open();
    await page.click('.tabs button[data-v="gewicht"]');
    for (let i = 0; i < 2; i++) {
      await page.fill('#wKg', '82,4');
      await page.click('#wSave');
      await page.waitForFunction((n) => window.__app.S().weights.length === n, i + 1);
    }
    const s = await gespeichert(page);
    assert.equal(s.weights.length, 2, 'beide stehen da');
    assert.equal(new Set(s.weights.map((x) => x.id)).size, 2);
    assert.equal(s.goals.weight, 82.4, 'der Durchschnitt zweier gleicher Werte ist derselbe Wert');
    await ctx.close();
  });

  await t.test('Gewicht: alte Wägungen ohne Nummer bekommen eine', async () => {
    // Wer die App vor dieser Fassung benutzt hat, hat Einträge ohne `id`.
    // Ohne eigene Nummer zielen Bearbeiten und Löschen auf eine berechnete,
    // die sich beim Ändern des Gewichts verschiebt – darum wird sie beim
    // ersten Start nachgetragen und gespeichert.
    const { ctx, page } = await open();
    await seed(page, { weights: [{ d: tag(-1), t: '07:00', kg: 83.2 }, { d: tag(0), t: '07:00', kg: 82.8 }] });
    const s = await gespeichert(page);
    assert.equal(s.weights.length, 2);
    assert.ok(s.weights.every((x) => x.id), 'beide haben jetzt eine eigene Nummer');
    assert.equal(new Set(s.weights.map((x) => x.id)).size, 2, 'und zwar verschiedene');
    await ctx.close();
  });

  await t.test('Gewicht: unmögliche Eingaben kommen nicht durch', async () => {
    const { ctx, page } = await open();
    await page.click('.tabs button[data-v="gewicht"]');
    for (const unsinn of ['', 'achtzig', '4', '900', '-82']) {
      await page.fill('#wKg', unsinn);
      await page.click('#wSave');
    }
    assert.equal((await zustand(page)).weights.length, 0, 'nichts davon ist ein Gewicht');
    assert.match(await page.textContent('#wHero'), /Noch kein Gewicht/);
    await ctx.close();
  });

  await t.test('Gewicht: Kalenderwochen werden verglichen', async () => {
    const { ctx, page } = await open();
    // Zwei volle Wochen zurück, damit mindestens zwei Kalenderwochen entstehen.
    const weights = [];
    for (let i = 20; i >= 0; i--) weights.push({ d: tag(-i), t: '07:30', kg: 84 - (20 - i) * 0.1 });
    await seed(page, { weights });
    await page.click('.tabs button[data-v="gewicht"]');
    await page.waitForSelector('#wWeeks .item');

    const hero = await page.textContent('#wHero');
    assert.match(hero, /im Schnitt/);
    assert.match(hero, /abgenommen|zugenommen|gleich geblieben/);
    assert.match(hero, /KW \d+/, 'die Vorwoche wird beim Namen genannt');
    assert.ok(!/-0,0|−0,0/.test(hero), 'niemals „-0,0 kg“');

    const wochen = await page.locator('#wWeeks .item').count();
    assert.ok(wochen >= 3, `drei Wochen erwartet, ${wochen} gefunden`);
    assert.match(await page.textContent('#wWeeks'), /läuft/, 'die laufende Woche ist markiert');
    await ctx.close();
  });

  await t.test('Gewicht: Zeitraum-Knöpfe sind der Zoom', async () => {
    const { ctx, page } = await open();
    const weights = [];
    for (let i = 300; i >= 0; i--) weights.push({ d: tag(-i), t: '07:30', kg: 90 - (300 - i) * 0.02 });
    await seed(page, { weights });
    await page.click('.tabs button[data-v="gewicht"]');
    await page.waitForSelector('#wSvg');

    await page.click('#wRange button[data-range="woche"]');
    const nahe = await page.locator('#wSvg circle.dot').count();
    assert.equal(nahe, 7, 'sieben Tage, sieben Punkte');

    await page.click('#wRange button[data-range="jahr"]');
    const fern = await page.locator('#wSvg circle.dot').count();
    assert.equal(fern, 0, 'bei einem Jahr bleibt nur die Linie – sonst wäre es ein Band');
    assert.ok(await page.locator('#wSvg polyline.lin').count() === 1, 'die Linie ist aber da');
    assert.equal(await page.getAttribute('#wRange button[data-range="jahr"]', 'aria-pressed'), 'true');
    await ctx.close();
  });

  await t.test('Gewicht: einen einzelnen Tag antippen, ändern und löschen', async () => {
    const { ctx, page } = await open();
    await seed(page, { weights: [
      { d: tag(-4), t: '07:10', kg: 83.2 },
      { d: tag(-2), t: '07:20', kg: 82.8 },
      { d: tag(0), t: '07:30', kg: 82.4 },
    ] });
    await page.click('.tabs button[data-v="gewicht"]');
    await page.click('#wRange button[data-range="woche"]');
    await page.waitForSelector('#wSvg circle.dot');

    // Links auf die Kurve tippen trifft die älteste Wägung. Vorher in den
    // sichtbaren Bereich holen: boundingBox misst ab dem Fensterrand, und auf
    // 740 px Höhe liegt die Kurve sonst darunter – der Klick ginge daneben.
    await page.locator('#wSvg').scrollIntoViewIfNeeded();
    const box = await page.locator('#wSvg').boundingBox();
    await page.mouse.click(box.x + 2, box.y + box.height / 2);
    await page.waitForSelector('#wPick [data-wedit]');
    assert.match(await page.textContent('#wPick'), /83,2 kg/);

    // Bearbeiten füllt das Formular
    await page.click('#wPick [data-wedit]');
    assert.equal(await page.inputValue('#wKg'), '83,2');
    assert.equal(await page.inputValue('#wTime'), '07:10');
    assert.match(await page.textContent('#wDateEcho'), /\d\d\.\d\d\.\d{4}/,
      'der Tag steht ausgeschrieben da, egal welche Schreibweise das Feld benutzt');

    // Geändert speichern – es bleiben drei Wägungen, nicht vier
    await page.fill('#wKg', '83,9');
    await page.click('#wSave');
    await page.waitForFunction(() => window.__app.S().weights.some((w) => w.kg === 83.9));
    let s = await gespeichert(page);
    assert.equal(s.weights.length, 3, 'bearbeiten legt keinen vierten Eintrag an');

    // Löschen
    page.once('dialog', (d) => d.accept());
    await page.click('#wPick [data-wdel]');
    await page.waitForFunction(() => window.__app.S().weights.length === 2);
    s = await gespeichert(page);
    assert.equal(s.goals.weight, 82.4, 'nach dem Löschen gilt wieder die neueste verbliebene Wägung');
    await ctx.close();
  });

  await t.test('Gewicht: nach dem Bearbeiten steht das Formular wieder auf heute', async () => {
    // Der gefährlichste Fall des ganzen Bereichs: einen vergangenen Tag
    // korrigieren und gleich danach das Gewicht von heute eintippen. Bleibt
    // das alte Datum im Feld stehen, überschreibt die zweite Eingabe stumm
    // genau die Korrektur, die man eben gemacht hat.
    const { ctx, page } = await open();
    await seed(page, { weights: [
      { d: tag(-3), t: '07:00', kg: 84.0 },
      { d: tag(-2), t: '07:00', kg: 83.5 },
      { d: tag(-1), t: '07:00', kg: 83.0 },
    ] });
    await page.click('.tabs button[data-v="gewicht"]');
    await page.click(`#wList [data-wsel="${tag(-2)}"]`);
    await page.click('#wPick [data-wedit]');
    assert.equal(await page.inputValue('#wDate'), tag(-2));

    await page.fill('#wKg', '83,8');
    await page.click('#wSave');
    await page.waitForFunction((d) => window.__app.S().weights.some((w) => w.d === d && w.kg === 83.8), tag(-2));
    assert.equal(await page.inputValue('#wDate'), await page.evaluate(() => window.__app.today()),
      'nach dem Speichern steht wieder heute im Feld');

    // Und jetzt die zweite Eingabe – sie muss auf HEUTE landen
    await page.fill('#wKg', '82,6');
    await page.click('#wSave');
    await page.waitForFunction(() => window.__app.S().weights.some((w) => w.kg === 82.6));
    const w = await zustand(page);
    assert.equal(w.weights.length, 4, 'drei alte plus heute');
    assert.equal(w.weights.find((x) => x.d === tag(-2)).kg, 83.8, 'die Korrektur steht noch');
    assert.equal(w.weights[w.weights.length - 1].d, await page.evaluate(() => window.__app.today()));
    assert.equal(w.weights[w.weights.length - 1].kg, 82.6);
    await ctx.close();
  });

  await t.test('Gewicht: ein liegengebliebenes Datum im Feld zählt nicht', async () => {
    // Android holt eine App aus den zuletzt geöffneten zurück, ohne sie neu zu
    // laden. Wer sie abends auf dieser Seite liegen lässt und sich morgens
    // wiegt, darf den Eintrag nicht auf gestern bekommen.
    const { ctx, page } = await open();
    await page.click('.tabs button[data-v="gewicht"]');
    // Felder direkt setzen, ohne Ereignisse – genau so sieht ein alter
    // Vorschlag aus, den niemand angefasst hat.
    await page.evaluate((d) => {
      document.getElementById('wDate').value = d;
      document.getElementById('wTime').value = '19:45';
    }, tag(-1));
    await page.fill('#wKg', '82,2');
    await page.click('#wSave');
    await page.waitForFunction(() => window.__app.S().weights.length === 1);
    const w = (await zustand(page)).weights[0];
    assert.equal(w.d, await page.evaluate(() => window.__app.today()),
      'gespeichert wird auf heute, nicht auf den liegengebliebenen Tag');
    assert.notEqual(w.t, '19:45', 'und mit der Uhrzeit von jetzt');
    await ctx.close();
  });

  await t.test('Gewicht: das Datum beim Bearbeiten ändern verschiebt den Eintrag', async () => {
    const { ctx, page } = await open();
    await seed(page, { weights: [{ d: tag(-2), t: '07:00', kg: 83.5 }, { d: tag(0), t: '07:00', kg: 82.9 }] });
    await page.click('.tabs button[data-v="gewicht"]');
    await page.click(`#wList [data-wsel="${tag(-2)}"]`);
    await page.click('#wPick [data-wedit]');
    // Vertippt: es war der Tag davor
    await page.fill('#wDate', tag(-3));
    await page.click('#wSave');
    await page.waitForFunction((d) => window.__app.S().weights.some((w) => w.d === d), tag(-3));
    const w = await zustand(page);
    assert.equal(w.weights.length, 2, 'verschoben, nicht verdoppelt');
    assert.ok(!w.weights.some((x) => x.d === tag(-2)), 'der alte Tag ist weg');
    assert.equal(w.weights.find((x) => x.d === tag(-3)).kg, 83.5);
    await ctx.close();
  });

  await t.test('Gewicht: die letzte Wägung löschen lässt das Körpergewicht stehen', async () => {
    const { ctx, page } = await open();
    await seed(page, { weights: [], goals: { prot: 160, kcal: 2600, carb: 300, fat: 80, sugar: 50, weight: 79 } });
    await page.click('.tabs button[data-v="gewicht"]');
    await page.fill('#wKg', '82,4');
    await page.click('#wSave');
    await page.waitForFunction(() => window.__app.S().goals.weight === 82.4);
    page.once('dialog', (d) => d.accept());
    await page.click('#wPick [data-wdel]');
    await page.waitForFunction(() => window.__app.S().weights.length === 0);
    assert.equal((await zustand(page)).goals.weight, 82.4,
      'kein Zurücksetzen auf 0 – das würde ein von Hand eingetragenes Gewicht löschen');
    await ctx.close();
  });

  await t.test('Gewicht: ein Tag aus der Liste holt den Zeitraum nach', async () => {
    const { ctx, page } = await open();
    await seed(page, { weights: [{ d: tag(-60), t: '07:00', kg: 86 }, { d: tag(0), t: '07:00', kg: 82 }] });
    await page.click('.tabs button[data-v="gewicht"]');
    await page.click('#wRange button[data-range="woche"]');
    // Der 60 Tage alte Tag liegt ausserhalb der Woche. Tippt man ihn in der
    // Liste an, muss der Zeitraum mitwachsen – sonst verschwindet die Auswahl.
    await page.click(`#wList [data-wsel="${tag(-60)}"]`);
    await page.waitForSelector('#wPick [data-wedit]');
    assert.match(await page.textContent('#wPick'), /86,0 kg/);
    assert.equal(await page.getAttribute('#wRange button[data-range="qu"]', 'aria-pressed'), 'true',
      '3 Monate ist der kleinste Zeitraum, der 60 Tage umfasst');
    await ctx.close();
  });

  await t.test('Version und Sicherungs-Erinnerung stehen auf der Ziele-Seite', async () => {
    const { ctx, page } = await open();
    await page.click('.tabs button[data-v="ziele"]');
    // Ohne Daten gibt es nichts zu verlieren, also auch nichts zu mahnen.
    assert.equal((await page.textContent('#backupState')).trim(), '');
    const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
    const version = /const VERSION\s*=\s*'([^']+)'/.exec(sw)[1];
    assert.match(await page.textContent('#appVer'), new RegExp(`Base Camp ${version}\\b`),
      'die angezeigte Version ist die des Service Workers');

    await seed(page, { weights: [{ d: tag(0), t: '07:00', kg: 82 }], lastBackup: tag(-40) });
    await page.click('.tabs button[data-v="ziele"]');
    assert.match(await page.textContent('#backupState'), /vor 40 Tagen/);
    assert.ok((await page.getAttribute('#backupState', 'class')).includes('warnline'),
      'nach einem Monat wird der Hinweis farbig');

    await seed(page, { weights: [{ d: tag(0), t: '07:00', kg: 82 }], lastBackup: tag(-3) });
    await page.click('.tabs button[data-v="ziele"]');
    assert.match(await page.textContent('#backupState'), /vor 3 Tagen/);
    assert.ok(!(await page.getAttribute('#backupState', 'class')).includes('warnline'),
      'frisch gesichert wird nicht gemahnt');
    await ctx.close();
  });

  await t.test('Sichern merkt sich den Tag', async () => {
    const { ctx, page } = await open();
    await seed(page, { weights: [{ d: tag(0), t: '07:00', kg: 82 }], lastBackup: tag(-99) });
    await page.click('.tabs button[data-v="ziele"]');
    assert.match(await page.textContent('#backupState'), /vor 99 Tagen/);
    const dl = page.waitForEvent('download');
    await page.click('#exp');
    const datei = await dl;
    await page.waitForFunction(() => document.querySelector('#backupState').textContent.includes('heute'));
    const s = await gespeichert(page);
    const heute = await page.evaluate(() => window.__app.today());
    assert.equal(s.lastBackup, heute);

    // Das Datum muss SCHON in der Datei stehen. Sonst trägt jede Sicherung das
    // Datum der vorherigen in sich, und nach dem Wiederherstellen auf einem
    // neuen Handy mahnt die App eine Sicherung an, die gerade gemacht wurde.
    const pfad = path.join(os.tmpdir(), `base-camp-test-${process.pid}.json`);
    await datei.saveAs(pfad);
    const inhalt = JSON.parse(fs.readFileSync(pfad, 'utf8'));
    fs.unlinkSync(pfad);
    assert.equal(inhalt.lastBackup, heute, 'die Datei kennt ihr eigenes Sicherungsdatum');
    await ctx.close();
  });

  await t.test('Zuletzt benutzt: ein Tipp legt dieselbe Packung noch einmal an', async () => {
    const { ctx, page } = await open();
    await page.click('.tabs button[data-v="add"]');
    assert.ok(await page.locator('#recentCard').isHidden(), 'ohne Vorgeschichte steht da nichts');

    // Ein Produkt anlegen
    await page.fill('#voiceIn', 'Skyr 450 g 1,99 Hofer');
    await page.click('#voiceGo');
    await page.waitForSelector('#ed[open]');
    await page.click('#edSave');
    await edZu(page);

    await page.click('.tabs button[data-v="add"]');
    await page.waitForSelector('#recent button');
    assert.match(await page.textContent('#recent'), /Skyr/);

    // Tippen: Editor öffnet sich mit denselben Werten, aber als neues Stück
    await page.click('#recent button >> nth=0');
    await page.waitForSelector('#ed[open]');
    assert.equal(await page.inputValue('#fName'), 'Skyr');
    assert.equal(await page.inputValue('#fQty'), '450');
    assert.equal(await page.inputValue('#fPrice'), '1.99');
    await page.click('#edSave');
    await edZu(page);

    const s = await gespeichert(page);
    assert.equal(s.items.length, 2, 'zwei Packungen, nicht eine überschriebene');
    assert.notEqual(s.items[0].id, s.items[1].id, 'und zwei verschiedene Nummern');
    assert.equal(s.recent.length, 1, 'dieselbe Packung steht nur einmal im Schnellzugriff');
    assert.ok(!('id' in s.recent[0]) || !s.recent[0].id,
      'der Schnellzugriff schleppt keine alte Nummer mit');
    await ctx.close();
  });

  await t.test('eine alte Sicherung ohne Gewichte lädt trotzdem', async () => {
    const { ctx, page } = await open();
    // So sah der Speicher vor diesem Umbau aus: keine weights, kein recent.
    await seed(page, { items: [], list: [], prices: [], products: {},
      goals: { prot: 160, kcal: 2600, carb: 300, fat: 80, sugar: 50, weight: 0 } });
    await page.click('.tabs button[data-v="gewicht"]');
    await page.waitForSelector('#wHero');
    assert.match(await page.textContent('#wHero'), /Noch kein Gewicht/);
    assert.match(await page.textContent('#wList'), /Noch nichts eingetragen/);
    const s = await zustand(page);
    assert.deepEqual(s.weights, [], 'sanitize ergaenzt die fehlenden Felder beim Laden');
    assert.deepEqual(s.recent, []);
    await ctx.close();
  });

  await t.test('kaputte Gewichte aus einer fremden Datei fliegen raus', async () => {
    const { ctx, page } = await open();
    await seed(page, { weights: [
      { d: tag(0), kg: 82.4, t: '07:00' },
      { d: '2026-02-30', kg: 80 }, { d: 'irgendwann', kg: 80 },
      { d: tag(-1), kg: 2 }, { d: tag(-2), kg: 5000 },
      null, 'bloedsinn', { d: tag(-3), kg: 81, t: '99:99' },
    ] });
    await page.click('.tabs button[data-v="gewicht"]');
    const s = await zustand(page);
    assert.deepEqual(s.weights.map((w) => w.kg), [81, 82.4], 'nur die zwei möglichen bleiben');
    assert.equal(s.weights[0].t, '', 'die unmögliche Uhrzeit fällt weg, der Eintrag bleibt');
    await ctx.close();
  });

  await t.test('sechs Knöpfe unten, und jeder führt irgendwohin', async () => {
    const { ctx, page } = await open();
    const tabs = await page.locator('.tabs button').evaluateAll(
      (bs) => bs.map((b) => ({ v: b.dataset.v, text: b.textContent.trim() })));
    assert.deepEqual(tabs.map((x) => x.v), ['heute', 'vorrat', 'add', 'einkauf', 'gewicht', 'ziele']);
    for (const { v } of tabs) {
      await page.click(`.tabs button[data-v="${v}"]`);
      assert.ok(await page.locator(`#v-${v}`).isVisible(), `${v} wird sichtbar`);
      assert.equal(await page.getAttribute(`.tabs button[data-v="${v}"]`, 'aria-current'), 'page');
      // Und nach dem Neuladen muss derselbe Bereich wieder dastehen. Steht er
      // nicht in der Startliste, faellt die App wortlos auf „Heute“ zurueck.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !!window.__app);
      assert.ok(await page.locator(`#v-${v}`).isVisible(),
        `nach dem Neuladen steht ${v} nicht mehr da – fehlt der Bereich in VIEWS?`);
    }
    await ctx.close();
  });

  await t.test('insgesamt keine Skriptfehler', () => {
    assert.deepEqual(errors, [], 'Skriptfehler:\n' + errors.join('\n'));
  });

});
