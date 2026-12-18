/* Service Worker für „Base Camp“.
 *
 * Was hier passiert:
 *  - Die App selbst (index.html, manifest, Icons) wird beim Installieren
 *    gespeichert und läuft danach auch ohne Internet.
 *  - Die Seite wird trotzdem zuerst aus dem Netz geholt, damit Updates ankommen.
 *    Nur wenn das Netz nicht geht, kommt die gespeicherte Fassung.
 *  - Große Fremd-Bibliotheken (ZXing für Barcodes, Tesseract für die
 *    Texterkennung, die Schrift) liegen unter fester Versionsnummer im Netz.
 *    Die werden einmal geholt und danach immer aus dem Speicher genommen.
 *  - Die Produktsuche bei Open Food Facts wird NICHT gespeichert: das sind
 *    Daten, die aktuell sein sollen. Ohne Verbindung fragt die App selbst nach.
 *
 * Beim Ändern der App die Versionsnummer erhöhen, dann wird der alte Speicher
 * aufgeräumt.
 *
 * Der Bibliotheks-Speicher hat BEWUSST eine eigene, feste Nummer und hängt
 * nicht an VERSION. Die Bibliotheken liegen im Netz unter fester Adresse, ihr
 * Inhalt ändert sich also nie. Hinge der Name an VERSION, würde jede
 * App-Änderung die rund 10 MB Texterkennung wegwerfen, und das nächste
 * Nährwert-Foto müsste sie bei schlechtem Netz erst wieder holen.
 * Diese Nummer nur erhöhen, wenn die Adressen in LIB_HOSTS wechseln.
 */
const VERSION = 'v11';
const SHELL = 'basislager-shell-' + VERSION;
const LIBS = 'basislager-libs-v3';
// Hier liegt ein Bild nur so lange, bis die Seite es abgeholt hat. Eigener,
// fester Name, damit das Aufräumen beim Aktivieren es nicht wegwirft.
const TEILEN = 'basislager-teilen';

// Dateien der App. Relativ, damit es auch in einem Unterordner läuft
// (z. B. benutzername.github.io/repo/).
const SHELL_FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'icons/icon-192-v2.png',
  'icons/icon-512-v2.png',
  'icons/icon-maskable-512-v2.png',
  'icons/apple-touch-icon.png',
];

// Fremde Hosts, von denen dauerhaft gespeichert werden darf. Alle liefern
// Dateien unter fester Version, die sich nicht mehr ändern.
const LIB_HOSTS = [
  'unpkg.com',                   // ZXing (Barcode)
  'cdn.jsdelivr.net',            // Tesseract (Texterkennung) und dessen Kern
  'tessdata.projectnaptha.com',  // Sprachdaten für die Texterkennung
  'fonts.googleapis.com',
  'fonts.gstatic.com',
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    // Einzeln, damit eine fehlende Datei nicht die ganze Installation kippt
    await Promise.all(SHELL_FILES.map((f) => cache.add(new Request(f, { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== SHELL && k !== LIBS && k !== TEILEN).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
});

/** Erst Netz, bei Fehler aus dem Speicher. Für die App-Dateien. */
async function networkFirst(req, cacheName, fallback) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = (await cache.match(req)) || (fallback && (await cache.match(fallback)));
    if (hit) return hit;
    throw err;
  }
}

/** Erst Speicher, sonst holen und merken. Für Bibliotheken mit fester Version. */
async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  // Auch „opaque“ Antworten (ohne CORS) speichern – besser als nichts
  if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
  return res;
}

/** Ein Bild, das über „Teilen“ ankommt: ablegen, dann die App öffnen. Die
    Seite holt es dort ab. Läuft etwas schief, öffnet sich die App trotzdem –
    mit dem Hinweis, dass nichts angekommen ist. */
async function teilenAnnehmen(req) {
  let ok = false;
  try {
    const form = await req.formData();
    const datei = form.get('bild');
    if (datei && typeof datei !== 'string' && datei.size > 0) {
      const cache = await caches.open(TEILEN);
      await cache.put('geteiltes-bild', new Response(datei, { headers: { 'Content-Type': datei.type || 'image/jpeg' } }));
      ok = true;
    }
  } catch (err) { ok = false; }
  return Response.redirect('./?geteilt=' + (ok ? '1' : '0'), 303);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method === 'POST') {
    try {
      if (new URL(req.url).pathname.endsWith('/teilen')) { e.respondWith(teilenAnnehmen(req)); }
    } catch (err) { /* keine Adresse, nicht unsere Sache */ }
    return;
  }
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (!/^https?:$/.test(url.protocol)) return;

  // Produktdaten nie speichern
  if (url.hostname.endsWith('openfoodfacts.org')) return;

  // Aufruf der Seite selbst
  if (req.mode === 'navigate') {
    e.respondWith(networkFirst(req, SHELL, 'index.html').catch(
      () => caches.match('index.html').then((r) => r || new Response(
        '<!doctype html><meta charset="utf-8"><p>Die App ist gerade nicht verfügbar. Bitte noch einmal laden.',
        { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
      )),
    ));
    return;
  }

  if (LIB_HOSTS.includes(url.hostname)) {
    e.respondWith(cacheFirst(req, LIBS).catch(() => caches.match(req)));
    return;
  }

  if (url.origin === self.location.origin) {
    e.respondWith(networkFirst(req, SHELL).catch(() => caches.match(req)));
  }
});
