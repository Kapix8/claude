/**
 * Belastungsprobe für die Oberfläche.
 *
 * Geprüft wird, was im Alltag schiefgehen kann und was ein böswilliger oder
 * kaputter Datenstand anrichtet: sehr lange Namen, sehr viele Produkte,
 * schmale Bildschirme, feindselige Sicherungsdateien, schnelles Klicken.
 * Nichts davon darf einen Skriptfehler, waagrechtes Scrollen oder „NaN“ in
 * der Anzeige erzeugen.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium = null;
try {
  ({ chromium } = require('/opt/node-tools/node_modules/playwright'));
} catch {
  try { ({ chromium } = require('playwright')); } catch { /* ohne Playwright wird übersprungen */ }
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png',
};

function startServer() {
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/' || p === '') p = '/index.html';
    const f = path.join(root, p);
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
      res.writeHead(404); res.end('nicht gefunden'); return;
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1',
    () => r({ srv, url: `http://127.0.0.1:${srv.address().port}/` })));
}

const LANG = 'Bio-Vollkorn-Haferflocken zart gewalzt aus österreichischem Anbau Großpackung Vorteilspack';

test('Oberfläche unter Last', { skip: !chromium, concurrency: false }, async (t) => {
  const { srv, url } = await startServer();
  const browser = await chromium.launch();
  // Platzt etwas ausserhalb eines Untertests, muss der Browser trotzdem
  // zugehen – sonst haengt node --test am offenen Browser statt zu scheitern.
  t.after(async () => { await browser.close().catch(() => {}); srv.close() });
  const errors = [];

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
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      if (/Failed to load resource|net::ERR_|MIME type/.test(m.text())) return;
      errors.push(m.text());
    });
    await page.route('**://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await page.route('**://fonts.gstatic.com/**', (r) => r.abort());
    await page.route('**://unpkg.com/**', (r) => r.abort());
    await page.route('**://cdn.jsdelivr.net/**', (r) => r.abort());
    await page.route('**://world.openfoodfacts.org/**', (r) => r.abort());
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__app);
    return { ctx, page };
  }

  /** Steht irgendwo sichtbar NaN, undefined oder Infinity? */
  const schrott = (page) => page.evaluate(() => {
    const t = document.body.innerText;
    const treffer = (t.match(/NaN|undefined|Infinity|\[object Object\]/g) || []);
    return treffer.length ? { treffer: [...new Set(treffer)], probe: t.slice(0, 400) } : null;
  });

  /** Läuft etwas waagrecht über? */
  const ueberlauf = (page) => page.evaluate(() => {
    const de = document.documentElement;
    if (de.scrollWidth <= de.clientWidth + 1) return null;
    const breit = [...document.querySelectorAll('body *')]
      .filter((e) => e.getBoundingClientRect().right > de.clientWidth + 1)
      .slice(0, 3)
      .map((e) => `${e.tagName}.${e.className}`.slice(0, 50));
    return { scrollWidth: de.scrollWidth, clientWidth: de.clientWidth, breit };
  });

  await t.test('Zahlenfelder: „1.500“ ist eineinhalb, nicht tausendfünfhundert', async () => {
    const { ctx, page } = await open();
    await page.click('.tabs button[data-v="add"]');
    await page.click('#aManual');
    await page.waitForSelector('#ed[open]');
    await page.fill('#fName', 'Punktprobe');
    await page.fill('#fQty', '1.500');
    await page.selectOption('#fUnit', 'g');
    await page.fill('#fPer', '1');
    await page.fill('#fPortion', '0.5');
    await page.click('#edSave');
    await page.waitForFunction(() => !document.getElementById('ed').open);
    const it = await page.evaluate(() => window.__app.S().items[0]);
    assert.equal(it.qty, 1.5, '1.500 im Zahlenfeld sind 1,5 – nicht 1500');
    assert.equal(it.portion, 0.5);
    await ctx.close();
  });

  await t.test('sehr lange Namen laufen nirgends über', async () => {
    const { ctx, page } = await open();
    await page.evaluate((n) => {
      const s = window.__app.S();
      const t = window.__app.today();
      s.items = [{ id: 'a', name: n, qty: 1000, unit: 'g', per: 2, portion: 100, price: 9.99, store: 'Sutterlüty',
        meal: ['f', 'm', 'a', 's'], n: { kcal: 370, prot: 13.5, carb: 59, sugar: 1, fat: 7, fiber: 10 }, start: t }];
      s.list = [{ id: 'l1', name: n, qty: 1000, unit: 'g', done: false }];
      window.__app.setS(s);
    }, LANG);
    for (const breite of [320, 360, 390, 414, 768]) {
      await page.setViewportSize({ width: breite, height: 740 });
      for (const v of ['heute', 'vorrat', 'einkauf', 'ziele']) {
        await page.click(`.tabs button[data-v="${v}"]`);
        await page.waitForTimeout(80);
        assert.equal(await ueberlauf(page), null, `${v} bei ${breite} px läuft über`);
        assert.equal(await schrott(page), null, `${v} bei ${breite} px zeigt Schrott`);
      }
    }
    await ctx.close();
  });

  await t.test('80 Produkte bleiben bedienbar', async () => {
    const { ctx, page } = await open();
    const dauer = await page.evaluate(() => {
      const s = window.__app.S();
      const t = window.__app.today();
      s.items = [...Array(80)].map((_, i) => ({
        id: 'p' + i, name: 'Produkt Nummer ' + i, qty: 500 + i * 13, unit: i % 7 === 0 ? 'stk' : 'g',
        piece: 60, per: (i % 3) + 1, portion: 40 + (i % 5) * 20, price: 1 + i / 10,
        store: ['Hofer', 'Spar', 'Billa', ''][i % 4], meal: [['f'], ['m', 'a'], [], ['f', 'm', 'a', 's']][i % 4],
        n: { kcal: 50 + i, prot: i % 30, carb: i % 40, sugar: i % 10, fat: i % 15, fiber: i % 8 },
        start: window.__app.addDays(t, -(i % 9)),
      }));
      const t0 = performance.now();
      window.__app.setS(s);
      return performance.now() - t0;
    });
    assert.ok(dauer < 3000, `Aufbau dauerte ${Math.round(dauer)} ms`);
    for (const v of ['heute', 'vorrat', 'einkauf']) {
      await page.click(`.tabs button[data-v="${v}"]`);
      await page.waitForTimeout(120);
      assert.equal(await ueberlauf(page), null, `${v} läuft über`);
      assert.equal(await schrott(page), null, `${v} zeigt Schrott`);
    }
    assert.ok(await page.evaluate(() => document.querySelectorAll('#stockList .item').length) >= 80,
      'alle Produkte sind da');
    await ctx.close();
  });

  await t.test('feindselige Sicherungsdateien richten nichts an', async () => {
    const { ctx, page } = await open();
    await page.click('.tabs button[data-v="ziele"]');
    const boese = [
      { items: [{ __proto__: { geklaut: true }, name: 'Prototyp' }] },
      { items: [{ name: 'Tief', n: { kcal: { boese: 1 } } }] },
      { items: [{ name: 'Zahlen', qty: 'viel', per: 'zwei', portion: null, start: 42 }] },
      { items: [{ name: 123, unit: 'Tonnen', meal: 'quatsch' }] },
      { items: [{ name: 'Kaputte Zahlen', qty: NaN, portion: Infinity }] },   // wird in der Datei zu null
      { items: [], goals: { prot: 'viel', kcal: null }, prices: 'keine Liste', products: [] },
      { items: [{ name: '<img src=x onerror=alert(1)>', qty: 100, per: 1, portion: 50 }] },
      { items: [{ name: 'Lang', qty: 1e30, per: 1e-30, portion: 1e-30 }] },
    ];
    for (const o of boese) {
      const datei = path.join(os.tmpdir(), 'b-' + Math.random().toString(36).slice(2) + '.json');
      fs.writeFileSync(datei, JSON.stringify(o));
      await page.setInputFiles('#imp', datei);
      await page.waitForTimeout(150);
      fs.unlinkSync(datei);
      // Nach jeder Datei müssen alle Ansichten heil bleiben
      for (const v of ['heute', 'vorrat', 'einkauf']) {
        await page.click(`.tabs button[data-v="${v}"]`);
        await page.waitForTimeout(60);
        assert.equal(await schrott(page), null, `nach ${JSON.stringify(o).slice(0, 60)} zeigt ${v} Schrott`);
        assert.equal(await ueberlauf(page), null, `nach ${JSON.stringify(o).slice(0, 60)} läuft ${v} über`);
      }
      assert.equal(await page.evaluate(() => Object.prototype.geklaut), undefined,
        'der Prototyp bleibt unberührt');
      assert.equal(await page.evaluate(() => !!window.alertGerufen), false);
      await page.click('.tabs button[data-v="ziele"]');
    }
    await ctx.close();
  });

  await t.test('weit in die Zukunft und Vergangenheit blättern', async () => {
    const { ctx, page } = await open();
    await page.evaluate(() => {
      const s = window.__app.S();
      s.items = [{ id: 'a', name: 'Reis', qty: 1000, unit: 'g', per: 2, portion: 100,
        n: { kcal: 350, prot: 7, carb: 77, sugar: 0, fat: 1, fiber: 1 }, start: window.__app.today() }];
      window.__app.setS(s);
    });
    await page.click('.tabs button[data-v="heute"]');
    for (const [knopf, mal] of [['#dNext', 60], ['#dPrev', 120]]) {
      for (let i = 0; i < mal; i++) await page.click(knopf);
      await page.waitForTimeout(150);
      assert.equal(await schrott(page), null, `nach ${mal}× ${knopf} steht Schrott da`);
      assert.match(await page.textContent('#dLabel'), /\S/, 'der Tag ist beschriftet');
    }
    await ctx.close();
  });

  await t.test('schnelles Klicken bringt nichts durcheinander', async () => {
    const { ctx, page } = await open();
    const reiter = ['heute', 'vorrat', 'add', 'einkauf', 'ziele'];
    for (let i = 0; i < 40; i++) {
      await page.click(`.tabs button[data-v="${reiter[i % 5]}"]`, { delay: 0 });
    }
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() =>
      document.querySelectorAll('.view:not([hidden])').length), 1, 'genau eine Ansicht ist offen');
    // Editor mehrfach hintereinander auf und zu
    for (let i = 0; i < 10; i++) {
      await page.click('.tabs button[data-v="add"]');
      await page.click('#aManual');
      await page.waitForSelector('#ed[open]');
      await page.click('#edClose');
      await page.waitForFunction(() => !document.getElementById('ed').open);
    }
    assert.equal(await page.evaluate(() => window.__app.S().items.length), 0, 'nichts versehentlich angelegt');
    assert.equal(await schrott(page), null);
    await ctx.close();
  });

  await t.test('Produkt löschen, während der Editor offen ist', async () => {
    const { ctx, page } = await open();
    await page.evaluate(() => {
      const s = window.__app.S();
      s.items = [{ id: 'weg', name: 'Verschwindibus', qty: 1000, unit: 'g', per: 2, portion: 100,
        n: { kcal: 100, prot: 10, carb: 10, sugar: 1, fat: 1, fiber: 0 }, start: window.__app.today() }];
      window.__app.setS(s);
    });
    await page.click('.tabs button[data-v="vorrat"]');
    await page.click('#stockList .item .tx');
    await page.waitForSelector('#ed[open]');
    // Das Produkt verschwindet im Hintergrund (z. B. durch eine Wiederherstellung)
    await page.evaluate(() => { const s = window.__app.S(); s.items = []; window.__app.setS(s); });
    await page.fill('#fQty', '2000');
    await page.click('#edSave');
    await page.waitForFunction(() => !document.getElementById('ed').open);
    const items = await page.evaluate(() => window.__app.S().items.map((i) => i.name));
    assert.deepEqual(items, ['Verschwindibus'], 'es wird einmal angelegt, nicht auf Index -1 geschrieben');
    assert.equal(await schrott(page), null);
    await ctx.close();
  });

  await t.test('leeres Formular speichert nicht', async () => {
    const { ctx, page } = await open();
    await page.click('.tabs button[data-v="add"]');
    await page.click('#aManual');
    await page.waitForSelector('#ed[open]');
    await page.click('#edSave');
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => document.getElementById('ed').open), true, 'der Dialog bleibt offen');
    assert.equal(await page.evaluate(() => window.__app.S().items.length), 0, 'nichts angelegt');
    // Das Namensfeld ist als Pflichtfeld ausgezeichnet, darum hält schon der
    // Browser den Versand an und zeigt seine eigene Meldung. Die App käme mit
    // „Bitte einen Namen eingeben“ hinterher, wird hier aber gar nicht erst
    // aufgerufen – beides ist richtig, Hauptsache nichts wird angelegt.
    assert.equal(await page.evaluate(() => document.getElementById('fName').validity.valueMissing), true,
      'der Browser kennzeichnet das Namensfeld als fehlend');

    // Mit Namen, aber ohne alles andere: speichern geht, nichts rechnet NaN
    await page.fill('#fName', 'Nur ein Name');
    await page.click('#edSave');
    await page.waitForFunction(() => !document.getElementById('ed').open);
    const nur = await page.evaluate(() => window.__app.S().items[0]);
    assert.equal(nur.name, 'Nur ein Name');
    assert.equal(await schrott(page), null, 'ein Produkt ohne Zahlen zeigt keinen Schrott');
    await page.click('.tabs button[data-v="vorrat"]');
    await page.waitForTimeout(80);
    assert.equal(await schrott(page), null, 'auch im Vorrat nicht');
    await ctx.close();
  });

  await t.test('Tastatur allein reicht zum Bedienen', async () => {
    const { ctx, page } = await open();
    await page.click('.tabs button[data-v="add"]');
    await page.click('#aManual');
    await page.waitForSelector('#ed[open]');
    // Der Fokus muss im Dialog landen und dort bleiben
    const drin = await page.evaluate(() => document.getElementById('ed').contains(document.activeElement));
    assert.equal(drin, true, 'der Fokus steht im Dialog');
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press('Tab');
      const raus = await page.evaluate(() => {
        const a = document.activeElement;
        return !(a === document.body || document.getElementById('ed').contains(a));
      });
      assert.equal(raus, false, `nach ${i + 1}× Tab ist der Fokus aus dem Dialog gefallen`);
    }
    await ctx.close();
  });

  await t.test('insgesamt keine Skriptfehler', () => {
    assert.deepEqual(errors, [], 'Skriptfehler:\n' + errors.join('\n'));
  });

});
