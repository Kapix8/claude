# Base Camp

> Vorrat, Nährwerte und Wochen-Protein planen – für Vorarlberg und das
> benachbarte Allgäu. Läuft ohne Konto, ohne Abo und ohne Server.

Eine kleine Web-App, um Vorrat, Nährwerte und das Wochen-Eiweiß zu planen.
Läuft im Handy-Browser, kostet nichts, braucht kein Abo und keinen Server.
Alle Daten bleiben auf dem Gerät.

- **Barcode scannen** – live über die Kamera. Die Nährwerte kommen von
  [Open Food Facts](https://world.openfoodfacts.org), einer offenen,
  kostenlosen Datenbank.
- **Foto lesen** – ein Knopf für Kamera oder Galerie. Die App sucht im Bild
  zuerst einen Barcode. Findet sie keinen, kennt die Datenbank das Produkt
  nicht oder fehlen dort die Nährwerte, liest sie die Nährwerttabelle auf
  demselben Foto. Die Texterkennung läuft auf dem Gerät (Tesseract.js,
  deutsch).
- **Teilen an die App** – ein Bild aus Google Fotos mit „Teilen → Base Camp“
  schicken. Die App sucht zuerst einen Barcode und liest sonst die
  Nährwerttabelle (Web Share Target, der Service Worker nimmt das Bild an).
- **Monatskalender** – unter „Diese Woche“. Jeder Tag in einer von vier
  Farben: sehr genau (±5 %), ungefähr (±10 %), nicht erreicht, nichts
  eingetragen; dazu ein Punkt je gezähltem Wert und die Essenskosten des Tages.
  Öffnet sich über den ganzen Bildschirm und schließt mit dem Kreuz oder
  der Zurück-Geste. Monate mit den Pfeilen oder per Wischen zur Seite
  blättern, Tag antippen für die Werte gegen sein Ziel und einen
  ehrlichen Satz dazu, Serie der Tage am Stück, Jahresüberblick mit einem
  Kästchen je Tag, Essenskosten im Schnitt pro Tag, Woche, Monat oder Jahr.
- **Cut oder Bulk** – unter „Ziele“ ein Standard und beliebige Zeiträume, die
  ihn schlagen (der kürzere gewinnt). Im Cut zählen Kalorien als Band,
  Eiweiß mindestens, Kohlenhydrate und Zucker höchstens; im Bulk Kalorien,
  Eiweiß, Kohlenhydrate und Fett mindestens, Zucker höchstens. Jeder Tag
  behält die Ziele, die an ihm galten, und vergangene Tage frieren ein.
- **Sprechen oder tippen** – „Reis 2 kg 2,49 Hofer und Magerquark 500 g 1,58 Spar“.
- **Aufteilen** – Menge, Portionen pro Tag und Portionsgröße oder Tage. Daraus
  ergeben sich Tagesbedarf, Wochen-Eiweiß und der Ring „Heute“.
- **Mahlzeiten** – die Tagesportionen nach Frühstück, Mittag, Abend und Snack.
- **Einkaufsliste** mit geschätzter Summe pro Geschäft (Vorarlberg und Kaufland
  Lindau). Eigene eingetragene Preise ersetzen die Schätzung.
- **Gewicht** – beliebig viele Wägungen pro Tag, jede mit Uhrzeit und keine
  überschreibt die andere. Ein Zahnrad über der Kurve bestimmt, welche Zahl
  je Tag zählt: Durchschnitt des Tages (Standard), nur die erste oder die
  niedrigste. Kurve über Woche bis Gesamt, und je Kalenderwoche (ISO 8601)
  der Durchschnitt der Tageswerte im Vergleich zur letzten Woche, in der
  etwas steht.
- **Startanimation** – zwei Fassungen, beide mit im Code erzeugtem Klang:
  ein Aufstieg am Berg (3,5 s, kurz 1,5 s) oder **Logo** (3 s). Beim Logo
  setzt sich das App-Symbol zusammen: der Gipfel ganz nah, das Bild zieht
  mit Bewegungsunschärfe zurück, der Ring läuft herum, das Zelt springt
  auf, „BASE CAMP“ kommt Buchstabe für Buchstabe, und zum Schluss öffnet
  sich der Ring wie eine Luke zur App. Alles mit Pfaden auf einer
  2D-Leinwand gezeichnet, keine Bilddatei. Wählbar unter dem Zahnrad, oder
  aus; läuft einmal je App-Start und lässt sich mit einem Tipp
  überspringen. Bei „Bewegung reduzieren“ bleibt sie weg. Der Aufstieg:
  gerechnet auf der Grafikeinheit (WebGL 2, ein Strahl je Bildpunkt): echtes
  Rauschen für Fels und Schnee, geworfene Schatten, Verdeckungslicht, ein
  Wolkenmeer in den fernen Tälern, Luftperspektive und eine Sonne, die mit
  dem Aufstieg wandert, damit jeder Hang eine helle und eine dunkle Seite
  hat. Fehlt WebGL, ist es nur in Software da oder zu langsam, übernimmt ein
  Spalten-Raymarcher auf dem Hauptprozessor.
- **Zuletzt benutzt** – die sechs zuletzt gespeicherten Produkte als
  Schnellzugriff beim Hinzufügen.
- **Speichern** nur im Browser (`localStorage`), Sichern und Wiederherstellen
  als JSON-Datei. Unter „Ziele“ stehen die laufende Version und wie lange die
  letzte Sicherung her ist.

## Dateien

| Datei | wofür |
| --- | --- |
| `index.html` | die ganze App: Oberfläche, Logik, Nährwert-Liste. Eine Datei, kein Build. |
| `manifest.webmanifest` | macht die App auf dem Handy installierbar |
| `sw.js` | Service Worker: speichert die App fürs Offline-Arbeiten |
| `icons/` | App-Symbole (aus `tools/make-icons.mjs` erzeugt) |
| `test/` | Tests für die Parser und die Rechenlogik |
| `tools/` | kleiner Server zum Ausprobieren, Icon-Erzeugung |
| `TESTEN.md` | Checkliste für das, was nur am echten Gerät geht |

## Veröffentlichen (kostenlos, mit HTTPS)

Die Kamera (`getUserMedia`) funktioniert **nur über HTTPS** oder über
`localhost`. Darum muss die App veröffentlicht werden. Drei kostenlose Wege –
einer reicht.

### GitHub Pages (am einfachsten, wenn der Code schon hier liegt)

Pages muss **einmal von Hand eingeschaltet** werden. Das kann kein Workflow
und kein Skript übernehmen: GitHub lässt das Anlegen der Pages-Seite nur mit
Besitzerrechten zu, nicht mit dem Token, mit dem Actions läuft. Der Versuch
endet sonst mit `Create Pages site failed. Error: Resource not accessible by
integration`.

1. Im Repository auf **Settings → Pages**.
2. Bei **Source** **„GitHub Actions“** wählen. Mehr ist nicht einzustellen –
   es gibt kein Speichern-Feld, die Auswahl greift sofort.
3. Auf **Actions → Pages → Run workflow** den Standard-Branch wählen und
   starten (oder einfach den nächsten Push abwarten).
4. Nach ein bis zwei Minuten ist die App unter
   `https://<benutzername>.github.io/<repository>/` erreichbar.

Die Datei `.github/workflows/pages.yml` ist schon dabei. Sie läuft bei jedem
Push auf den Standard-Branch (wie der heißt, ist ihr egal) und veröffentlicht
nur, wenn vorher alle Tests durchlaufen.

Alternative ohne Actions: bei **Source** „Deploy from a branch“ wählen, dort
den Standard-Branch und Ordner `/ (root)`, dann **Save**. Die App liegt im
Wurzelverzeichnis, die nötige Datei `.nojekyll` ist dabei. Dann veröffentlicht
GitHub allerdings ungeprüft, also auch bei roten Tests.

> GitHub Pages aus einem **privaten** Repository gibt es nur in bezahlten
> Tarifen. Dieses Repository ist public, damit geht es kostenlos. Die App
> enthält keine persönlichen Daten – die liegen nur im Handy. Wer das
> Repository privat halten will, nimmt Netlify oder Cloudflare Pages: die
> veröffentlichen auch aus privaten Repositories kostenlos.

### Netlify

1. Auf [netlify.com](https://www.netlify.com) anmelden (kostenloser Tarif).
2. **Add new site → Import an existing project** und das Repository wählen.
3. Build-Befehl **leer lassen**, Publish directory auf `.` setzen.

Schneller geht **Drop**, ganz ohne Repository: den entpackten Ordner (oder die
ZIP-Datei) auf [app.netlify.com/drop](https://app.netlify.com/drop) ziehen.
Die Adresse ist sofort da. Ohne Anmeldung ist sie allerdings nur vorübergehend
– Netlify bietet danach an, die Seite mit einem kostenlosen Konto zu
übernehmen; erst dann bleibt sie bestehen.

### Cloudflare Pages

1. Auf [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages →
   Create → Pages → Connect to Git**.
2. Framework preset **None**, Build command leer, Output directory `/`.

## Auf dem Handy installieren

- **Android (Chrome):** Menü ⋮ → „App installieren“ bzw. „Zum Startbildschirm
  hinzufügen“. Oder in der App unter **Ziele → App** auf „Auf dem Handy
  installieren“.
- **iPhone (Safari):** Teilen-Symbol → „Zum Home-Bildschirm“. Safari zeigt
  keinen Installations-Knopf in der Seite, das geht nur über das Teilen-Menü.

Danach startet die App ohne Browserleiste und funktioniert auch ohne Internet.

### Was offline geht und was nicht

| | ohne Internet |
| --- | --- |
| App öffnen, Vorrat, Tagesansicht, Einkaufsliste, Gewicht, Ziele | ✅ |
| Startanimation samt Klang (beide Fassungen) | ✅ alles entsteht im Code |
| Barcode **scannen** (die Nummer lesen) | ✅ nach dem ersten Mal |
| Nährwerte zu einem **neuen** Barcode holen | ❌ braucht Open Food Facts |
| Barcode, der schon einmal gescannt wurde | ✅ wird im Gerät gemerkt |
| Nährwerttabelle vom Foto (Texterkennung) | ✅ nach dem ersten Mal¹ |
| Diktieren über das Mikrofon | ❌ die Spracherkennung läuft beim Browser-Hersteller |

¹ Der Service Worker speichert die Tesseract-Programmdatei. Die rund 10 MB
deutschen Sprachdaten legt Tesseract selbst in der Datenbank des Browsers ab,
sobald sie einmal geladen wurden. Beides zusammen heißt: das erste Lesen einer
Nährwerttabelle braucht Internet, danach nicht mehr.

## Entwickeln

```bash
npm run serve     # http://localhost:8080 – dort gehen Kamera und Service Worker
npm test          # alle Tests
```

Es gibt keine Abhängigkeiten zu installieren. Die Tests laufen mit dem
Test-Runner von Node (ab Node 18). Die Browser-Tests brauchen Playwright; ist es
nicht da, werden sie übersprungen.

```bash
node --test "test/calc.test.mjs"       # nur die Rechenlogik
node --test "test/intro.test.mjs"      # nur die Startanimation
node tools/make-icons.mjs              # Icons neu erzeugen (braucht Playwright)
```

Die Startanimation legt sich beim ersten Öffnen über die ganze App. Damit die
übrigen Browser-Tests sofort die Oberfläche vor sich haben, setzen sie per
`addInitScript` vorab den Merker `basecamp.introGesehen` in `sessionStorage`.
`test/intro.test.mjs` ist die einzige Datei ohne diesen Merker – sie sieht die
App also so, wie der Benutzer sie beim Öffnen sieht, und prüft auch die beiden
Notbremsen: scheitert `getContext`, verschwindet die Decke sofort; bleibt das
Zeichnen stehen, blendet eine CSS-Animation sie nach sieben Sekunden aus.

### Wie die Tests an den Code kommen

Die App soll eine einzige Datei bleiben. Damit die Tests trotzdem genau den Code
prüfen, der im Browser läuft, ist der reine Rechen- und Parser-Teil in
`index.html` zwischen zwei Markierungen eingefasst:

```js
/* @core-start */
…  Nährwert-Liste, Datumsrechnung, parseEntry, parseLabel, Preise, Mahlzeiten
/* @core-end */
```

`test/core.mjs` schneidet diesen Block aus der HTML-Datei aus und führt ihn in
Node aus. Es gibt also keinen zweiten Stand, der veralten könnte. Alles, was mit
dem DOM zu tun hat, steht unterhalb von `@core-end`.

Im Browser sind dieselben Funktionen über `window.__app` erreichbar, zum
Ausprobieren in der Konsole:

```js
__app.parseEntry('zwei Kilo Reis 2,49 beim Hofer')
__app.parseLabel('Eiweiß 24,0 g')
__app.coverDays({qty: 1000, unit: 'g', portion: 100, per: 2})
__app.S()                      // der gespeicherte Zustand
```

## Was bewusst nicht gemacht wird

- **Keine Supermarkt-Webseiten auslesen.** Die Preise sind Richtwerte aus einer
  eingebauten Liste (Spar/Billa-Niveau für Vorarlberg, dazu ein Faktor je
  Geschäft, und eigene Preise für Kaufland Lindau). Für einen Wocheneinkauf
  liegt die Schätzung ungefähr auf ± 5 € – mehr soll sie nicht können. Sobald du
  beim Kauf einen echten Preis einträgst, rechnet die App mit deinem Preis.
- **Keine kostenpflichtigen Dienste, keine KI-Schnittstelle, kein Konto.**
  Texterkennung und Barcode-Lesen laufen auf dem Gerät.
- **Keine Daten an uns.** Es gibt keinen Server. Das Einzige, was die App nach
  außen fragt, ist Open Food Facts – und zwar nur die Barcode-Nummer.

## Datenschutz

Alles liegt unter dem Schlüssel `einkaufProtein.v1` im `localStorage` des
Browsers. Beim Löschen der Browserdaten ist es weg – darum ab und zu unter
**Ziele → Daten → Sichern (Datei)** eine Kopie anlegen.
