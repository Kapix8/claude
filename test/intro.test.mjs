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

  /* ---------- Die Logo-Fassung ---------- */

  const MIT_LOGO = () => {
    localStorage.setItem('einkaufProtein.v1', JSON.stringify({ intro: { art: 'logo', ton: false } }));
  };

  await t.test('die Logo-Fassung läuft und gibt am Ende die App frei', async () => {
    const { ctx, page } = await open({}, MIT_LOGO);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    assert.ok(await deckeDa(page), 'der Kopf der Seite kennt die Fassung');
    await page.waitForFunction(() => !!document.querySelector('#splash canvas.logo'));
    const waehrend = await page.evaluate(() => ({
      grund: document.getElementById('splash').style.background,
      alt: getComputedStyle(document.querySelector('#splash canvas:not(.logo)')).visibility,
    }));
    // Die Decke selbst wird durchsichtig – nur so scheint am Schluss die App
    // durch den Ring. Die Leinwand des Aufstiegs bleibt so lange verborgen.
    assert.equal(waehrend.grund, 'transparent');
    assert.equal(waehrend.alt, 'hidden');
    const dauer = await warteBisWeg(page);
    assert.ok(dauer > 2200 && dauer < 5500, `rund 3 s erwartet, gemessen ${dauer} ms`);
    const nach = await page.evaluate(() => ({
      leinwand: document.querySelectorAll('#splash canvas.logo').length,
      grund: getComputedStyle(document.getElementById('splash')).backgroundColor,
      alt: getComputedStyle(document.querySelector('#splash canvas')).visibility,
    }));
    assert.equal(nach.leinwand, 0, 'die eigene Leinwand ist wieder weg');
    assert.equal(nach.grund, 'rgb(7, 20, 40)', 'die Decke ist fürs nächste Mal wieder deckend');
    assert.equal(nach.alt, 'visible');
    await ctx.close();
  });

  await t.test('ein Tipp überspringt auch das Logo', async () => {
    const { ctx, page } = await open({}, MIT_LOGO);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!document.querySelector('#splash canvas.logo'));
    await page.waitForTimeout(250);
    await page.mouse.click(180, 400);
    const dauer = await warteBisWeg(page, 2000);
    assert.ok(dauer < 900, `nach dem Tipp sofort weg, gemessen ${dauer} ms`);
    assert.equal(await page.evaluate(() => document.querySelectorAll('#splash canvas.logo').length), 0);
    await page.click('.tabs button[data-v="gewicht"]');
    assert.ok(await page.locator('#wKg').isVisible(), 'die App ist danach bedienbar');
    await ctx.close();
  });

  await t.test('kommt das Gerät nicht mit, verwischt das Logo weniger', async () => {
    // Nachgestellt wie am Handy: die ersten Bilder (ganz nah, noch ohne
    // Unschärfe) sind billig, erst das Verwischen kostet. Hier braucht jedes
    // Teilbild 8 ms. Gemessen werden darf darum nur, solange verwischt wird –
    // wer die billigen Bilder mitzählt, schaltet nie zurück.
    const { ctx, page } = await open({}, () => {
      localStorage.setItem('einkaufProtein.v1', JSON.stringify({ intro: { art: 'logo', ton: false } }));
      const echt = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (...a) {
        const t = performance.now();
        while (performance.now() - t < 8) { /* langsames Gerät */ }
        return echt.apply(this, a);
      };
    });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!document.querySelector('#splash canvas.logo'));
    await page.waitForFunction(() => {
      const c = document.querySelector('#splash canvas.logo');
      return c && c.dataset.teilbilder === '1';
    }, null, { timeout: 2500 });
    await warteBisWeg(page);
    await ctx.close();
  });

  await t.test('in den Einstellungen wählbar, „Jetzt ansehen“ zeigt das Logo', async () => {
    const { ctx, page } = await open();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.mouse.click(180, 400);
    await warteBisWeg(page, 3000);

    await page.click('#cogBtn');
    await page.waitForSelector('#introPick button[data-intro="logo"]');
    // Vier Knöpfe, keiner abgeschnitten – auch auf einem schmalen Handy
    const knoepfe = await page.$$eval('#introPick button', (bs) => bs.map((b) => ({
      art: b.dataset.intro, passt: b.scrollWidth <= b.clientWidth + 1, h: b.getBoundingClientRect().height,
    })));
    assert.deepEqual(knoepfe.map((k) => k.art), ['lang', 'logo', 'kurz', 'aus']);
    for (const k of knoepfe) {
      assert.ok(k.passt, `der Text im Knopf „${k.art}“ ragt hinaus`);
      assert.ok(k.h >= 44, `der Knopf „${k.art}“ ist mit ${k.h} px zu klein zum Tippen`);
    }
    await page.click('#introPick button[data-intro="logo"]');
    assert.equal(await page.getAttribute('#introPick button[data-intro="logo"]', 'aria-pressed'), 'true');
    assert.equal(await page.getAttribute('#introPick button[data-intro="lang"]', 'aria-pressed'), 'false');
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('einkaufProtein.v1')).intro),
      { art: 'logo', ton: true });

    await page.click('#introProbe');
    assert.ok(await deckeDa(page), 'die Animation läuft');
    await page.waitForFunction(() => !!document.querySelector('#splash canvas.logo'));
    await warteBisWeg(page);

    // Danach läuft auch der Aufstieg wieder wie gewohnt – auf seiner Leinwand
    await page.click('#cogBtn');
    await page.click('#introPick button[data-intro="lang"]');
    await page.click('#introProbe');
    assert.ok(await deckeDa(page));
    assert.equal(await page.evaluate(() => document.querySelectorAll('#splash canvas.logo').length), 0);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#splash canvas')).visibility), 'visible');
    await warteBisWeg(page);
    await ctx.close();
  });

  await t.test('Bild für Bild: das Logo setzt sich zusammen und öffnet sich', async () => {
    const { ctx, page } = await open({}, () => {
      localStorage.setItem('einkaufProtein.v1', JSON.stringify({ intro: { art: 'aus', ton: false } }));
    });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__app);
    const r = await page.evaluate(() => {
      const A = window.__app, B = 360, H = 740;
      const c = document.createElement('canvas'); c.width = B; c.height = H;
      const lage = document.createElement('canvas'); lage.width = B; lage.height = H;
      const x = c.getContext('2d');
      const bild = (t) => {
        x.setTransform(1, 0, 0, 1, 0, 0);
        x.clearRect(0, 0, B, H);
        A.introLogoBild(x, B, H, t, { lage, schrift: 'sans-serif' });
        return x.getImageData(0, 0, B, H).data;
      };
      const px = (d, X, Y) => { const i = (Math.round(Y) * B + Math.round(X)) * 4; return [d[i], d[i + 1], d[i + 2], d[i + 3]] };
      const hell = (p) => Math.round(0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]);
      // Ein Punkt des Symbols (0 bis 512) auf dem Schirm, sobald es gerade steht
      const auf = (t, sx, sy) => { const L = A.introLogoLage(B, H, t); return [L.cx + L.s * (sx - 256), L.cy + L.s * (sy - 256)] };
      const bogen = (t) => { const L = A.introLogoLage(B, H, t), w = 160 * Math.PI / 180; return [L.cx + 142.7 * L.s * Math.cos(w), L.cy + 142.7 * L.s * Math.sin(w)] };
      const alle = (d, f) => { for (let i = 3; i < d.length; i += 4 * 97) if (!f(d[i])) return false; return true };
      const out = {};
      const d0 = bild(0);
      out.start = px(d0, B / 2, H / 2);
      const d06 = bild(0.6), d13 = bild(1.3);
      out.bogenFrueh = hell(px(d06, ...bogen(0.6)));
      out.bogenSpaet = hell(px(d13, ...bogen(1.3)));
      const d07 = bild(0.7), d12 = bild(1.2);
      out.zeltFrueh = hell(px(d07, ...auf(0.7, 218, 318)));
      out.zeltSpaet = hell(px(d12, ...auf(1.2, 218, 318)));
      const d23 = bild(2.3), T = A.introLogoText(B, H);
      let name = 0;
      for (let y = Math.round(T.yName - T.gross * 0.7); y < T.yName; y++) {
        for (let X = 0; X < B; X++) if (hell(px(d23, X, y)) > 200) name++;
      }
      out.name = name;
      out.deckendMitte = alle(bild(2.0), (a) => a === 255);
      const d28 = bild(2.8), L28 = A.introLogoLage(B, H, 2.8);
      out.luke = px(d28, L28.cx, L28.cy)[3];
      out.ecke = px(d28, 2, H - 3)[3];
      out.amEnde = alle(bild(A.LOGO_DAUER), (a) => a === 0);
      const e1 = bild(1.5), e2 = bild(1.5);
      let gleich = e1.length === e2.length;
      for (let i = 0; gleich && i < e1.length; i++) if (e1[i] !== e2[i]) gleich = false;
      out.gleich = gleich;
      out.dauer = A.introDauer('logo') === A.LOGO_DAUER * 1000;
      return out;
    });
    assert.deepEqual(r.start, [7, 20, 40, 255], 'beginnt genau im Blau des Startbildschirms');
    assert.ok(r.bogenFrueh < 110, `bei 0,6 s ist der Ring noch nicht herum (Helligkeit ${r.bogenFrueh})`);
    assert.ok(r.bogenSpaet > 170, `bei 1,3 s ist er geschlossen (Helligkeit ${r.bogenSpaet})`);
    assert.ok(r.zeltFrueh < 120, `bei 0,7 s steht noch kein Zelt (Helligkeit ${r.zeltFrueh})`);
    assert.ok(r.zeltSpaet > 220, `bei 1,2 s steht es weiß da (Helligkeit ${r.zeltSpaet})`);
    assert.ok(r.name > 150, `der Name steht da (${r.name} helle Punkte)`);
    assert.ok(r.deckendMitte, 'mitten drin deckt das Bild alles ab');
    assert.equal(r.luke, 0, 'bei 2,8 s ist die Mitte des Rings offen');
    assert.equal(r.ecke, 255, 'außen herum noch nicht');
    assert.ok(r.amEnde, 'am Ende ist alles durchsichtig – die App liegt frei');
    assert.ok(r.gleich, 'dieselbe Zeit gibt dasselbe Bild');
    assert.ok(r.dauer, 'introDauer und LOGO_DAUER passen zusammen');
    await ctx.close();
  });

  await t.test('der Klang zum Logo lässt sich rechnen, ist hörbar und übersteuert nicht', async () => {
    const { ctx, page } = await open({}, () => {
      localStorage.setItem('einkaufProtein.v1', JSON.stringify({ intro: { art: 'aus', ton: false } }));
    });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__app);
    const r = await page.evaluate(async () => {
      const spitze = (b) => { let m = 0; for (let k = 0; k < b.numberOfChannels; k++) { const d = b.getChannelData(k); for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i])) } return m };
      const oc = new OfflineAudioContext(2, 44100 * 4, 44100);
      window.__app.introLogoTon(oc, 0);
      const voll = spitze(await oc.startRendering());
      // Kommt der Ton erst später frei, fehlt nur das Vergangene
      const oc2 = new OfflineAudioContext(1, 44100 * 3, 44100);
      window.__app.introLogoTon(oc2, 1.5);
      const spaet = spitze(await oc2.startRendering());
      return { voll, spaet };
    });
    assert.ok(r.voll > 0.05, `zu leise: Spitze ${r.voll}`);
    assert.ok(r.voll < 0.99, `übersteuert: Spitze ${r.voll}`);
    assert.ok(r.spaet > 0.01, `verspätet gestartet ist er stumm: Spitze ${r.spaet}`);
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
