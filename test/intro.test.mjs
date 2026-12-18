/* Die Startanimation im Browser.
 *
 * Diese Datei ist die einzige, die den Merker `basecamp.introGesehen` NICHT
 * vorab setzt – sie sieht die App also so, wie der Benutzer sie beim Öffnen
 * sieht. Alle anderen Browser-Tests setzen ihn, sonst läge bei jedem von
 * ihnen eine Decke über der Oberfläche.
 *
 * Das Wichtigste steht ganz unten: Wenn das Zeichnen scheitert, muss die Decke
 * trotzdem verschwinden. Sonst sitzt der Benutzer vor einem blauen Bildschirm
 * und kommt nicht in seine App.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium = null;
try { ({ chromium } = require('/opt/node-tools/node_modules/playwright')) } catch (e) {
  try { ({ chromium } = require('playwright')) } catch (e2) { chromium = null }
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };

function startServer() {
  const srv = http.createServer((req, res) => {
    const rel = (req.url || '/').split('?')[0];
    const datei = path.join(root, rel === '/' ? 'index.html' : rel);
    try {
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(datei)] || 'text/plain' });
      res.end(fs.readFileSync(datei));
    } catch (e) { res.writeHead(404); res.end('nicht da') }
  });
  return new Promise((ok) => srv.listen(0, () => ok({ srv, url: `http://127.0.0.1:${srv.address().port}/` })));
}

test('Startanimation', { skip: !chromium, concurrency: false }, async (t) => {
  const { srv, url } = await startServer();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close().catch(() => {}); srv.close() });
  const errors = [];

  /** Eine frische Sitzung – ohne Merker, also mit Animation. */
  async function open(opts = {}, vorher = null) {
    const ctx = await browser.newContext({
      viewport: { width: 360, height: 740 }, locale: 'de-AT', serviceWorkers: 'block', ...opts,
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
    if (vorher) await ctx.addInitScript(vorher);
    return { ctx, page };
  }

  /** Liegt die Decke gerade über der App? */
  const deckeDa = (page) => page.evaluate(() => {
    const el = document.getElementById('splash');
    if (!el) return false;
    const st = getComputedStyle(el);
    return st.display !== 'none' && st.visibility !== 'hidden';
  });

  /** Warten, bis die Decke weg ist. Gibt zurück, wie lange es gedauert hat. */
  async function warteBisWeg(page, grenze = 9000) {
    const t0 = Date.now();
    while (Date.now() - t0 < grenze) {
      if (!(await deckeDa(page))) return Date.now() - t0;
      await page.waitForTimeout(40);
    }
    throw new Error('Die Decke ist nach ' + grenze + ' ms immer noch da');
  }

  await t.test('beim ersten Öffnen läuft sie, beim Neuladen nicht mehr', async () => {
    const { ctx, page } = await open();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    assert.ok(await deckeDa(page), 'eine frische Sitzung bekommt die Animation');
    assert.ok(await page.evaluate(() => document.documentElement.classList.contains('mitIntro')));
    // Die Entscheidung fällt im Kopf der Seite – also noch bevor irgendetwas
    // von der App zu sehen war. Sonst blitzt sie kurz auf.
    const dauer = await warteBisWeg(page);
    assert.ok(dauer > 2500 && dauer < 6000, `die lange Fassung dauert rund 3,5 s, gemessen ${dauer} ms`);

    // Neu laden heißt nicht neu starten: derselbe Merker gilt weiter.
    await page.reload({ waitUntil: 'domcontentloaded' });
    assert.equal(await deckeDa(page), false, 'kein zweiter Durchlauf beim Neuladen');
    await ctx.close();
  });

  await t.test('die App läuft schon, während die Animation noch über ihr liegt', async () => {
    // Die Animation ist eine Decke, keine Ladezeit. Wer sie überspringt, steht
    // sofort in einer fertigen App – es darf nichts nachgeladen werden.
    const { ctx, page } = await open();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__app);
    assert.ok(await deckeDa(page), 'sie läuft noch');
    assert.ok(await page.evaluate(() => document.querySelectorAll('.tabs button').length === 6),
      'die Oberfläche darunter steht');
    await ctx.close();
  });

  await t.test('ein Tipp überspringt sie sofort', async () => {
    const { ctx, page } = await open();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(250);
    assert.ok(await deckeDa(page));
    await page.mouse.click(180, 400);
    const dauer = await warteBisWeg(page, 2000);
    assert.ok(dauer < 900, `nach dem Tipp sofort weg, gemessen ${dauer} ms`);
    // Und die App ist danach wirklich bedienbar.
    await page.click('.tabs button[data-v="gewicht"]');
    assert.ok(await page.locator('#wKg').isVisible());
    await ctx.close();
  });

  await t.test('der Knopf „Überspringen“ tut dasselbe', async () => {
    const { ctx, page } = await open();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(250);
    await page.click('#splash .introWeg');
    await warteBisWeg(page, 2000);
    await ctx.close();
  });

  await t.test('die kurze Fassung ist kurz', async () => {
    const { ctx, page } = await open({}, () => {
      localStorage.setItem('einkaufProtein.v1', JSON.stringify({ intro: { art: 'kurz', ton: false } }));
    });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    assert.ok(await deckeDa(page));
    const dauer = await warteBisWeg(page);
    assert.ok(dauer > 900 && dauer < 3000, `rund 1,5 s erwartet, gemessen ${dauer} ms`);
    await ctx.close();
  });

  await t.test('auf „Aus“ gestellt kommt gar nichts', async () => {
    const { ctx, page } = await open({}, () => {
      localStorage.setItem('einkaufProtein.v1', JSON.stringify({ intro: { art: 'aus', ton: true } }));
    });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    assert.equal(await deckeDa(page), false);
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains('mitIntro')), false);
    await page.click('.tabs button[data-v="ziele"]');
    assert.ok(await page.locator('#appVer').isVisible(), 'die App ist ohne Umweg da');
    await ctx.close();
  });

  await t.test('„Bewegung reduzieren“ am Gerät schaltet sie ab', async () => {
    const { ctx, page } = await open({ reducedMotion: 'reduce' });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    assert.equal(await deckeDa(page), false, 'wer wenig Bewegung will, bekommt keine');
    // In den Einstellungen muss es trotzdem erklärt werden, sonst sucht man
    // den Fehler in der App.
    await page.click('#cogBtn');
    await page.waitForSelector('#introPick button[data-intro]');
    assert.match(await page.textContent('#introHint'), /Bewegung reduzieren/);
    await ctx.close();
  });

  await t.test('die Einstellung lässt sich umstellen und bleibt', async () => {
    const { ctx, page } = await open();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.mouse.click(180, 400);
    await warteBisWeg(page, 3000);

    await page.click('#cogBtn');
    await page.waitForSelector('#introPick button[data-intro="kurz"]');
    assert.equal(await page.getAttribute('#introPick button[data-intro="lang"]', 'aria-pressed'), 'true',
      'ab Werk die lange Fassung');
    assert.equal(await page.isChecked('#introTon'), true, 'und mit Musik');

    await page.click('#introPick button[data-intro="kurz"]');
    await page.uncheck('#introTon');
    let s = await page.evaluate(() => JSON.parse(localStorage.getItem('einkaufProtein.v1') || '{}'));
    assert.deepEqual(s.intro, { art: 'kurz', ton: false });

    await page.click('#introPick button[data-intro="aus"]');
    assert.equal(await page.isDisabled('#introTon'), true, 'ohne Animation gibt es nichts zu vertonen');
    assert.equal(await page.isDisabled('#introProbe'), true);
    assert.match(await page.textContent('#introHint'), /ohne Vorspann/);

    // Nach dem Neustart steht sie noch so da – und läuft nicht.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__app);
    await page.click('#cogBtn');
    await page.waitForSelector('#introPick button[data-intro="aus"]');
    assert.equal(await page.getAttribute('#introPick button[data-intro="aus"]', 'aria-pressed'), 'true');
    await ctx.close();
  });

  await t.test('„Jetzt ansehen“ zeigt sie, auch wenn sie schon gelaufen ist', async () => {
    const { ctx, page } = await open();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.mouse.click(180, 400);
    await warteBisWeg(page, 3000);

    await page.click('#cogBtn');
    await page.waitForSelector('#introProbe');
    await page.click('#introPick button[data-intro="kurz"]');
    await page.click('#introProbe');
    // Der Dialog liegt in der obersten Ebene des Browsers; keine Decke käme
    // darüber. Darum muss er sich vorher schließen.
    assert.equal(await page.evaluate(() => document.getElementById('setup').open), false,
      'der Einstellungs-Dialog ist zu');
    assert.ok(await deckeDa(page), 'und die Animation läuft');
    await warteBisWeg(page);
    await ctx.close();
  });

  await t.test('eine Sicherung nimmt die Einstellung mit', async () => {
    const { ctx, page } = await open({}, () => {
      localStorage.setItem('einkaufProtein.v1', JSON.stringify({ intro: { art: 'aus', ton: false } }));
    });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__app);
    const datei = await page.evaluate(() => JSON.stringify(window.__app.S()));
    assert.deepEqual(JSON.parse(datei).intro, { art: 'aus', ton: false });
    // Und sie überlebt das Wiederherstellen.
    await page.evaluate(() => window.__app.setS({ ...window.__app.S(), intro: { art: 'kurz', ton: true } }));
    assert.deepEqual(await page.evaluate(() => window.__app.S().intro), { art: 'kurz', ton: true });
    // Unsinn aus einer fremden Datei fällt auf den Standard zurück.
    await page.evaluate(() => window.__app.setS({ ...window.__app.S(), intro: { art: 'episch', ton: 'ja' } }));
    assert.deepEqual(await page.evaluate(() => window.__app.S().intro), { art: 'lang', ton: true });
    await ctx.close();
  });

  await t.test('mit Musik läuft sie genauso – auch wenn der Ton gesperrt ist', async () => {
    // Im Browser darf eine Seite ohne Berührung meist nicht tönen. Das ist
    // kein Grund, die Animation abzubrechen: sie läuft dann eben stumm.
    const { ctx, page } = await open({}, () => {
      localStorage.setItem('einkaufProtein.v1', JSON.stringify({ intro: { art: 'kurz', ton: true } }));
    });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    assert.ok(await deckeDa(page));
    await warteBisWeg(page);
    await ctx.close();
  });

  /* ---------- Die Notbremsen ---------- */

  await t.test('kann die Seite gar nicht zeichnen, ist die Decke sofort weg', async () => {
    // Ein Browser ohne 2D-Zeichenfläche ist selten, aber möglich – und wenn,
    // dann darf die App nicht dahinter verschwinden.
    const { ctx, page } = await open({}, () => {
      HTMLCanvasElement.prototype.getContext = function () { throw new Error('kein Zeichnen') };
    });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__app);
    assert.equal(await deckeDa(page), false, 'ohne Zeichenfläche gibt es keine Decke');
    await page.click('.tabs button[data-v="gewicht"]');
    assert.ok(await page.locator('#wKg').isVisible(), 'die App ist ganz normal bedienbar');
    await ctx.close();
  });

  await t.test('bleibt das Zeichnen stehen, räumt das Stylesheet die Decke weg', async () => {
    // Die letzte Sicherung: eine Animation in CSS blendet die Decke nach rund
    // sieben Sekunden aus. Die läuft auch dann, wenn kein einziges Bild mehr
    // gerechnet wird – hier nachgestellt, indem requestAnimationFrame nie
    // zurückruft.
    const { ctx, page } = await open({}, () => {
      window.requestAnimationFrame = function () { return 1 };
    });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__app);
    assert.ok(await deckeDa(page), 'zunächst liegt sie da und nichts bewegt sich');
    const dauer = await warteBisWeg(page, 12000);
    assert.ok(dauer < 11000, `die Notbremse greift, gemessen ${dauer} ms`);
    // Und zwar so, dass man wirklich wieder durchkommt.
    await page.click('.tabs button[data-v="ziele"]');
    assert.ok(await page.locator('#appVer').isVisible());
    await ctx.close();
  });

  await t.test('der Weg über die Grafikeinheit lässt sich übersetzen', async () => {
    // Im Testbrowser gibt es nur Software-WebGL; die App lehnt das ab,
    // weil es langsamer wäre als der Spaltenweg. Zum Prüfen wird es
    // erzwungen: der Shader muss sich übersetzen lassen und ein Bild
    // zeichnen. Sonst merkt niemand, wenn er kaputtgeht.
    const { ctx, page } = await open();
    await page.addInitScript(() => { window.__introGLerzwingen = true });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(300);
    const got = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 128;
      if (!c.getContext('webgl2')) return { übersprungen: 'kein WebGL 2' };
      const g = window.GLBerg(c);
      if (!g) return { fehler: 'GLBerg gab null zurück' };
      g.setz(64, 128);
      const ok = g.zeichne(window.__app.introKamera(0.9), 0);
      // Etwas muss auf der Fläche stehen – nicht nur Schwarz.
      const gl = c.getContext('webgl2');
      const px = new Uint8Array(64 * 128 * 4);
      gl.readPixels(0, 0, 64, 128, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let summe = 0;
      for (let i = 0; i < px.length; i += 4) summe += px[i] + px[i + 1] + px[i + 2];
      g.frei();
      return { ok, mittel: Math.round(summe / (64 * 128 * 3)) };
    });
    if (!got.übersprungen) {
      assert.ok(!got.fehler, String(got.fehler));
      assert.ok(got.ok, 'zeichne() gab false zurück');
      assert.ok(got.mittel > 12, `das Bild ist fast schwarz, Mittel ${got.mittel}`);
    }
    await ctx.close();
  });

  await t.test('ohne Grafikeinheit läuft es trotzdem', async () => {
    // Software-WebGL muss abgelehnt werden – sonst rechnet der
    // Hauptprozessor den Shader nach und es stockt.
    const { ctx, page } = await open();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(300);
    const breite = await page.evaluate(() => {
      const c = document.querySelector('#splash canvas');
      return c ? c.width : 0;
    });
    // Der Spaltenweg rechnet mit Gerätepixeln (Breite mal bis zu 1,5),
    // der WebGL-Weg mit 0,95 der CSS-Breite. Hier muss Ersteres stehen.
    assert.ok(breite >= 360, `Leinwand ${breite} – sieht nach WebGL aus, erwartet war der Spaltenweg`);
    await warteBisWeg(page, 9000);
    await ctx.close();
  });

  await t.test('insgesamt keine Skriptfehler', () => {
    assert.deepEqual(errors, []);
  });
});
