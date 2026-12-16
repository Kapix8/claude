# Einkauf und Protein

Eine kleine Web-App, um Vorrat, Nährwerte und das Wochen-Eiweiß zu planen.
Läuft im Handy-Browser, kostet nichts, braucht kein Abo und keinen Server.
Alle Daten bleiben auf dem Gerät.

- **Barcode scannen** – live über die Kamera oder aus einem Foto. Die Nährwerte
  kommen von [Open Food Facts](https://world.openfoodfacts.org), einer offenen,
  kostenlosen Datenbank.
- **Nährwert-Foto** – die Nährwerttabelle abfotografieren, die Texterkennung
  läuft auf dem Gerät (Tesseract.js, deutsch).
- **Sprechen oder tippen** – „Reis 2 kg 2,49 Hofer und Magerquark 500 g 1,58 Spar“.
- **Aufteilen** – Menge, Portionen pro Tag und Portionsgröße oder Tage. Daraus
  ergeben sich Tagesbedarf, Wochen-Eiweiß und der Ring „Heute“.
- **Mahlzeiten** – die Tagesportionen nach Frühstück, Mittag, Abend und Snack.
- **Einkaufsliste** mit geschätzter Summe pro Geschäft (Vorarlberg und Kaufland
  Lindau). Eigene eingetragene Preise ersetzen die Schätzung.
- **Speichern** nur im Browser (`localStorage`), Sichern und Wiederherstellen
  als JSON-Datei.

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

1. Im Repository auf **Settings → Pages**.
2. Bei **Source** „Deploy from a branch“ wählen.
3. Als Branch den **Standard-Branch** und als Ordner `/ (root)` wählen,
   dann **Save**.
4. Nach ein bis zwei Minuten ist die App unter
   `https://<benutzername>.github.io/<repository>/` erreichbar.

Die Datei `.github/workflows/pages.yml` ist schon dabei. Wer lieber über
GitHub Actions veröffentlicht, stellt bei **Source** stattdessen „GitHub
Actions“ ein. Der Workflow läuft dann bei jedem Push auf den Standard-Branch
(wie der heißt, ist ihm egal) und auch von Hand über **Actions → Pages → Run
workflow**. Er veröffentlicht nur, wenn vorher alle Tests durchlaufen.

> Das Repository ist privat. GitHub Pages aus einem privaten Repository gibt es
> nur in bezahlten Tarifen. Für den kostenlosen Weg entweder das Repository
> unter **Settings → General → Change repository visibility** auf **public**
> stellen (die App enthält keine persönlichen Daten – die liegen nur im Handy),
> oder Netlify bzw. Cloudflare Pages nehmen: die veröffentlichen auch aus
> privaten Repositories kostenlos.

### Netlify

1. Auf [netlify.com](https://www.netlify.com) anmelden (kostenloser Tarif).
2. **Add new site → Import an existing project** und das Repository wählen.
3. Build-Befehl **leer lassen**, Publish directory auf `.` setzen.
4. Fertig. Ohne Konto geht auch **Drop**: den Projektordner auf
   [app.netlify.com/drop](https://app.netlify.com/drop) ziehen.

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
| App öffnen, Vorrat, Tagesansicht, Einkaufsliste, Ziele | ✅ |
| Barcode **scannen** (die Nummer lesen) | ✅ nach dem ersten Mal |
| Nährwerte zu einem **neuen** Barcode holen | ❌ braucht Open Food Facts |
| Barcode, der schon einmal gescannt wurde | ✅ wird im Gerät gemerkt |
| Nährwert-Foto (Texterkennung) | ✅ nach dem ersten Mal¹ |
| Diktieren über das Mikrofon | ❌ die Spracherkennung läuft beim Browser-Hersteller |

¹ Der Service Worker speichert die Tesseract-Programmdatei. Die rund 10 MB
deutschen Sprachdaten legt Tesseract selbst in der Datenbank des Browsers ab,
sobald sie einmal geladen wurden. Beides zusammen heißt: das erste Nährwert-Foto
braucht Internet, danach nicht mehr.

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
node tools/make-icons.mjs              # Icons neu erzeugen (braucht Playwright)
```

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
