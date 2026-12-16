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
    assert.equal(await page.title(), 'Einkauf und Protein');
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
    await page.setInputFiles('#fBar', {
      name: 'barcode.png', mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'),
    });
    await page.waitForSelector('#ed[open]');
    assert.equal(await page.inputValue('#fName'), 'Aus Foto');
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

    // etwas eintragen, damit wir sehen, dass die Daten die Trennung überleben
    await page.evaluate(() => {
      const t = window.__app.today();
      window.__app.setS({ items: [{ id: 'z', name: 'Offline-Reis', qty: 1000, unit: 'g', portion: 100, per: 2, start: t, n: { kcal: 350, prot: 7, carb: 78, sugar: 0.2, fat: 0.6, fiber: 0 } }] });
    });

    await ctx.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__app, null, { timeout: 20000 });
    assert.equal(await page.title(), 'Einkauf und Protein', 'App startet ohne Netz');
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
    assert.match(download.suggestedFilename(), /^einkauf-protein-\d{4}-\d{2}-\d{2}\.json$/,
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
    assert.match(geteilt.name, /^einkauf-protein-\d{4}-\d{2}-\d{2}\.json$/);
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
    assert.match(dl.suggestedFilename(), /^einkauf-protein-\d{4}-\d{2}-\d{2}\.json$/,
      'Notweg: gewöhnlicher Download');
    await ctx.close();
  });

  await t.test('insgesamt keine Skriptfehler', () => {
    assert.deepEqual(errors, [], 'Skriptfehler:\n' + errors.join('\n'));
  });

  await browser.close();
  srv.close();
});
