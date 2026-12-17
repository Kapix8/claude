/**
 * Live-Scan mit der eingebauten Barcode-Erkennung (BarcodeDetector).
 *
 * Diese Tests gibt es, weil auf Android genau dieser Weg genommen wird – und
 * nicht der ZXing-Weg, den die übrigen Browser-Tests abdecken. Der Chromium
 * in dieser Testumgebung kennt BarcodeDetector nicht (den gibt es nur auf
 * Android, ChromeOS und macOS), darum wird er hier nachgestellt.
 *
 * Die Kamera liefert Chromium selbst: --use-fake-device-for-media-stream
 * erzeugt ein synthetisches Videobild. Was darauf zu sehen ist, spielt keine
 * Rolle, weil die Erkennung ja die Attrappe ist – geprüft wird, welcher Weg
 * gewählt wird und ob ein Fehlschlag sauber auf ZXing ausweicht.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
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

/** Eine ZXing-Attrappe, die immer denselben Code liefert. */
const ZXING_ATTRAPPE = `window.ZXing={
  DecodeHintType:{TRY_HARDER:1,POSSIBLE_FORMATS:2},
  BarcodeFormat:{EAN_13:1,EAN_8:2,UPC_A:3,UPC_E:4},
  HybridBinarizer:function(){},GlobalHistogramBinarizer:function(){},
  BinaryBitmap:function(){},HTMLCanvasElementLuminanceSource:function(){},
  MultiFormatReader:function(){this.setHints=function(){};
    this.decode=function(){return {getText:function(){return '9999999999999'}}}}};`;

test('Live-Scan mit eingebauter Barcode-Erkennung (Android)', { skip: !chromium, concurrency: false }, async (t) => {
  const { srv, url } = await startServer();
  // Ohne diese Schalter fragt Chromium nach der Kamera und hat keine.
  const browser = await chromium.launch({
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
  // Platzt etwas ausserhalb eines Untertests, muss der Browser trotzdem
  // zugehen – sonst haengt node --test am offenen Browser statt zu scheitern.
  t.after(async () => { await browser.close().catch(() => {}); srv.close() });
  const errors = [];

  /**
   * Seite mit nachgestellter Kamera und nachgestelltem BarcodeDetector.
   * detektor ist der Rumpf einer Klasse, der vor dem App-Skript gesetzt wird.
   */
  async function open(detektorQuelle) {
    const ctx = await browser.newContext({
      viewport: { width: 360, height: 740 }, locale: 'de-AT',
      serviceWorkers: 'block', permissions: ['camera'],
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

    let zxingGeholt = false;
    await page.route('**://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await page.route('**://fonts.gstatic.com/**', (r) => r.abort());
    await page.route('**://cdn.jsdelivr.net/**', (r) => r.abort());
    await page.route('**://unpkg.com/**', (r) => {
      zxingGeholt = true;
      return r.fulfill({ status: 200, contentType: 'text/javascript', body: ZXING_ATTRAPPE });
    });
    await page.route('**://world.openfoodfacts.org/api/v2/product/**', (r) => {
      const code = (r.request().url().match(/product\/(\d+)\.json/) || [])[1] || '?';
      return r.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({ status: 1, product: { product_name: 'Gescannt ' + code, product_quantity: 500, nutriments: { 'energy-kcal_100g': 60, proteins_100g: 10 } } }),
      });
    });

    if (detektorQuelle) await page.addInitScript(detektorQuelle);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__app);
    await page.click('.tabs button[data-v="add"]');
    return { ctx, page, zxing: () => zxingGeholt };
  }

  await t.test('eingebaute Erkennung wird genommen, ZXing bleibt ungeladen', async () => {
    const { ctx, page, zxing } = await open(() => {
      window.BarcodeDetector = class {
        static async getSupportedFormats() { return ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'qr_code']; }
        constructor(o) { window.__formate = o && o.formats; }
        async detect() { return [{ rawValue: '4000000000017' }]; }
      };
    });
    await page.click('#aScan');
    await page.waitForSelector('#ed[open]', { timeout: 20000 });
    assert.equal(await page.inputValue('#fName'), 'Gescannt 4000000000017',
      'der Code der eingebauten Erkennung landet in der Suche');
    assert.deepEqual(await page.evaluate(() => window.__formate), ['ean_13', 'ean_8', 'upc_a', 'upc_e'],
      'nur die unterstützten Strichcode-Formate werden angefordert');
    assert.equal(zxing(), false, 'ZXing wird gar nicht erst geladen');
    assert.equal(await page.evaluate(() => document.getElementById('scanCard').hidden), true,
      'die Kamera wird nach dem Treffer wieder abgeschaltet');
    await ctx.close();
  });

  await t.test('Gerät kennt die Strichcode-Formate nicht: ZXing springt ein', async () => {
    const { ctx, page, zxing } = await open(() => {
      window.BarcodeDetector = class {
        static async getSupportedFormats() { return ['qr_code']; }   // nur QR, keine Strichcodes
        constructor() { throw new Error('darf nie gebaut werden'); }
        async detect() { return []; }
      };
    });
    await page.click('#aScan');
    await page.waitForSelector('#ed[open]', { timeout: 20000 });
    assert.equal(await page.inputValue('#fName'), 'Gescannt 9999999999999', 'ZXing hat gelesen');
    assert.equal(zxing(), true, 'ZXing wurde nachgeladen');
    await ctx.close();
  });

  await t.test('Konstruktor wirft: ZXing springt ein, der Scan bricht nicht ab', async () => {
    const { ctx, page, zxing } = await open(() => {
      window.BarcodeDetector = class {
        static async getSupportedFormats() { return ['ean_13', 'ean_8', 'upc_a', 'upc_e']; }
        constructor() { throw new TypeError('Format nicht unterstützt'); }
      };
    });
    await page.click('#aScan');
    await page.waitForSelector('#ed[open]', { timeout: 20000 });
    assert.equal(await page.inputValue('#fName'), 'Gescannt 9999999999999');
    assert.equal(zxing(), true);
    await ctx.close();
  });

  await t.test('Play-Services-Modul fehlt noch: nach drei Fehlschlägen auf ZXing', async () => {
    const { ctx, page, zxing } = await open(() => {
      window.__versuche = 0;
      window.BarcodeDetector = class {
        static async getSupportedFormats() { return ['ean_13', 'ean_8', 'upc_a', 'upc_e']; }
        constructor() {}
        async detect() { window.__versuche++; throw new Error('Barcode-Modul wird noch geladen'); }
      };
    });
    await page.click('#aScan');
    await page.waitForSelector('#ed[open]', { timeout: 20000 });
    assert.equal(await page.inputValue('#fName'), 'Gescannt 9999999999999',
      'es wird trotzdem gelesen, statt ewig „nichts erkannt“ zu zeigen');
    assert.equal(zxing(), true, 'ZXing wurde mitten im Scannen nachgeladen');
    assert.ok(await page.evaluate(() => window.__versuche) >= 3,
      'erst nach mehreren Fehlschlägen wird gewechselt, nicht beim ersten');
    await ctx.close();
  });

  await t.test('Abbrechen schaltet die Kamera ab', async () => {
    const { ctx, page } = await open(() => {
      window.BarcodeDetector = class {
        static async getSupportedFormats() { return ['ean_13']; }
        constructor() {}
        async detect() { return []; }          // findet nie etwas
      };
    });
    await page.click('#aScan');
    // Die Karte wird sichtbar, BEVOR getUserMedia zurückkommt – also auf den
    // Kamerastrom selbst warten, nicht auf die Karte.
    const ende = Date.now() + 20000;
    let laeuft = false;
    while (Date.now() < ende) {
      laeuft = await page.evaluate(() => {
        const v = document.getElementById('vid');
        return !!(v.srcObject && v.srcObject.getTracks().some((t2) => t2.readyState === 'live'));
      });
      if (laeuft) break;
      await page.waitForTimeout(100);
    }
    assert.equal(laeuft, true, 'die Kamera läuft');
    await page.click('#scanStop');
    // Nicht waitForSelector('#scanCard[hidden]'): das wartet darauf, dass das
    // Element SICHTBAR wird – ein verstecktes wird es nie. Also selbst prüfen.
    const bis = Date.now() + 10000;
    let zu = false;
    while (Date.now() < bis) {
      zu = await page.evaluate(() => document.getElementById('scanCard').hidden === true);
      if (zu) break;
      await page.waitForTimeout(100);
    }
    assert.equal(zu, true, 'die Kamera-Karte ist wieder zu');
    assert.equal(await page.evaluate(() => document.getElementById('vid').srcObject), null,
      'der Kamerastrom ist gelöst');
    await ctx.close();
  });

  await t.test('insgesamt keine Skriptfehler', () => {
    assert.deepEqual(errors, [], 'Skriptfehler:\n' + errors.join('\n'));
  });

});
