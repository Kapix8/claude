# Base Camp – was nur am echten Gerät geht

`npm test` prüft die Parser, die Rechenlogik, die Farben und die Oberfläche im
Chromium. Fünf Dinge kann die Testumgebung **nicht** prüfen, weil sie Kamera,
Mikrofon oder Internet brauchen. Die folgende Liste am Handy durchgehen,
nachdem die App veröffentlicht ist (siehe README, Abschnitt „Veröffentlichen“).

> **Zielgerät ist ein Google Pixel 9a, also Android/Chrome.** Die
> iPhone-Spalten stehen nur der Vollständigkeit halber dabei; wer kein iPhone
> hat, überspringt sie. Der wichtige Unterschied: auf Android liest
> `BarcodeDetector` den Barcode direkt im Browser, ZXing wird dort gar nicht
> geladen.

Vorbereitung: App über **HTTPS** öffnen und auf den Home-Bildschirm legen.
Über `http://` bleibt die Kamera gesperrt – das ist eine Regel des Browsers,
kein Fehler der App.

---

## 1. Live-Scan mit der Kamera

| | Android Chrome | iPhone Safari |
| --- | --- | --- |
| Welcher Weg läuft | `BarcodeDetector` (im Browser eingebaut) | ZXing, Einzelbilder aus dem Video |

- [ ] **Neu → Barcode scannen** antippen. Der Browser fragt nach der Kamera → erlauben.
- [ ] Das Bild der **Rückkamera** erscheint (nicht die Selfie-Kamera).
- [ ] Einen EAN-Barcode in den grünen Rahmen halten. Erkennung in **unter 3 Sekunden**?
- [ ] Beim Erkennen vibriert das Handy kurz, die Kamera geht aus, der Editor öffnet sich.
- [ ] **Android, wichtigster Punkt:** bleibt sekundenlang „Noch nichts erkannt“
      stehen, obwohl der Barcode gut im Rahmen liegt? Dann fehlt dem Gerät
      vermutlich noch das Barcode-Modul der Google Play Services. Die App
      merkt das inzwischen selbst und schaltet nach drei Fehlversuchen still
      auf ZXing um – es sollte also trotzdem klappen, nur etwas langsamer.
      Wenn gar nichts geht, bitte melden.
- [ ] Auf dem iPhone: dauert es länger als ~5 Sekunden, mit mehr Licht und
      5–15 cm Abstand erneut probieren. Bleibt es zäh, ist das der erwartete
      Unterschied – dann lieber **Foto lesen** nehmen.
- [ ] **Abbrechen** antippen: Bild weg, Kamera-Lämpchen aus.
- [ ] Auf einen anderen Reiter wechseln, während der Scan läuft → Kamera geht aus.
- [ ] Kamera **ablehnen** → verständliche Meldung, App läuft weiter.

Wenn der Live-Scan auf dem iPhone unbrauchbar ist, steht in `index.html` in
`startScan()` die Schleife mit `zxDecodeBitmap(v)`. Dort lässt sich die Pause
zwischen zwei Bildern (`350` ms) verkürzen oder in `zxDecodeBitmap` die Liste
der Bildgrößen (`[1200, 800, 1800]`) kürzen, damit jedes Bild schneller fertig wird.

## 2. Foto lesen: Barcode aus einem Foto

- [ ] **Neu → Foto lesen**, ein Foto von einem Barcode machen.
- [ ] Der Code wird erkannt, auch wenn das Foto **hochkant** aufgenommen wurde
      (die Drehung aus dem Foto wird berücksichtigt).
- [ ] Ein Foto ohne Barcode → „Kein Barcode, ich lese die Nährwerttabelle …“,
      dann läuft die Texterkennung (Abschnitt 4), kein Absturz.
- [ ] Ein Foto mit Barcode **und** Nährwerttabelle von einem Produkt, das
      Open Food Facts nicht kennt (oder nur ohne Nährwerte) → die Werte
      kommen aus der Tabelle auf demselben Foto, ohne zweites Foto.
- [ ] Auf dem iPhone ein Foto aus der **Fotos-App** wählen (HEIC) → wird gelesen.

## 3. Nährwerte von Open Food Facts

> **Dieser Abschnitt ist inzwischen gegen die echte Datenbank geprüft** – mit
> vier österreichischen Artikeln von der veröffentlichten Adresse aus. Name,
> Packungsgröße und alle sechs Nährwerte kamen richtig an (Philadelphia
> 226,67 → 227 kcal, Felix Ketchup 101 kcal / 22 g KH, Spar Kefir 62 kcal /
> 3,4 g Eiweiß), „1kg“ wurde zu 1000 g, ml blieb ml, und ein achtstelliger
> Code funktionierte ebenso. Die Punkte unten lohnen trotzdem, weil sie am
> echten Gerät mit echter Kamera laufen.

- [x] Einen bekannten Artikel scannen (z. B. eine Packung Magerquark).
      Name, Marke, Packungsgröße und Nährwerte stehen im Editor.
- [ ] Ein Produkt **ohne Nährwerte** in der Datenbank → oranger Hinweis mit
      „Werte aus Foto lesen“.
- [ ] Ein Produkt **ohne Packungsgröße** → Hinweis, die Menge einzutragen.
- [x] Eine **ausgedachte** Nummer (z. B. 9999999999999) → „ist nicht in der Datenbank“,
      dazu der orange Hinweis „Nährwerte und Packungsgröße fehlen“.
- [ ] **Flugmodus an**, scannen → „Keine Verbindung zur Datenbank“, Editor geht trotzdem auf.
- [ ] Denselben Barcode zweimal scannen → beim zweiten Mal kommt er aus dem
      Gerät („schon einmal gescannt“), auch im Flugmodus.

## 4. Nährwerttabelle vom Foto (Texterkennung)

Beim ersten Mal werden rund 10 MB geladen – im WLAN testen.

- [ ] **Neu → Foto lesen**, die Nährwerttabelle einer österreichischen
      Packung fotografieren (ohne Barcode im Bild).
- [ ] Während des Ladens steht „Texterkennung wird geladen …“, danach
      „Erkenne Text … 42 %“. **Abbrechen** funktioniert.
- [ ] Die erkannten Werte landen in den Feldern. **Jeden Wert kurz prüfen** –
      die Texterkennung liegt manchmal daneben, deshalb steht da auch
      „bitte kurz prüfen“.

Diese Fälle bewusst durchspielen:

- [ ] Tabelle mit **zwei Spalten** („pro 100 g“ und „pro Portion“) →
      es muss die **100-g-Spalte** übernommen werden.
- [ ] Tabelle, bei der die **Portionsspalte vorne** steht → trotzdem 100 g.
- [ ] Packung mit **„Eiweiß“** und eine mit **„Protein“**.
- [ ] Energie als **„1.450 kJ / 345 kcal“** → es kommen 345 kcal an, nicht 1,45.
- [ ] **„davon gesättigte Fettsäuren“** → landet nicht im Feld „Fett“.
- [ ] **„davon Zucker“** → landet im Feld Zucker, nicht bei Kohlenhydraten.
- [ ] Ein schiefes, unscharfes Foto → „Keine Nährwerte erkannt“, kein Unsinn
      in den Feldern.
- [ ] Nach dem ersten Mal: **Flugmodus an**, noch eine Tabelle fotografieren →
      funktioniert weiter (die Sprachdaten liegen im Gerät).

Kommen trotz gutem Foto falsche Zahlen an, hilft der Blick in die Konsole:
`__app.parseLabel('<erkannter Text>')`. Den Text liefert Tesseract in
`res.data.text`.

## 5. Sprechen

- [ ] **Neu → Sprechen**, Mikrofon erlauben.
- [ ] „Reis zwei Kilo zwei Euro neunundvierzig beim Hofer“ sagen.
      Im Feld steht der Text, nach **Übernehmen** stimmen Name, Menge,
      Preis und Geschäft.
- [ ] Zwei Produkte in einem Satz mit „und“ → es kommen zwei Editoren
      nacheinander, mit Zähler („Danach noch 1 weitere.“).
- [ ] Mikrofon ablehnen → „Mikrofon nicht erlaubt“, Tippen geht weiter.
- [ ] **iPhone:** Safari kann die Diktierfunktion auf manchen Geräten nicht
      über die Webseite anbieten. Dann ist der Knopf ausgeblendet und darunter
      steht der Hinweis, zu tippen. Die Tastatur des iPhones hat ein eigenes
      Mikrofon-Symbol – damit geht es trotzdem.

## 6. Als App installieren und offline

- [ ] **Android:** Menü ⋮ → „App installieren“. Oder in der App
      **Ziele → App → Auf dem Handy installieren**.
- [ ] **iPhone:** Teilen → „Zum Home-Bildschirm“.
- [ ] App vom Home-Bildschirm starten: keine Browserleiste, Symbol stimmt.
- [ ] **Flugmodus an**, App starten → öffnet sich, alle Daten sind da.
- [ ] Unter **Ziele → App** steht dann „läuft als installierte App“.
- [ ] Etwas ändern, App schließen, neu öffnen → Änderung ist noch da.

## 7. Gewicht am echten Handy

Die Rechnerei ist durchgetestet, die Tastatur und die Datumsauswahl sind es
nicht – die gehören dem Betriebssystem.

- [ ] **Gewicht → Feld „Gewicht (kg)“** antippen: es kommt eine Tastatur mit
      Zahlen **und Komma**. `82,4` eintippen → nach dem Speichern steht oben
      `82,4 kg`, nicht `824` und nicht `82`.
- [ ] Das Feld **Tag** zeigt das Datum in **österreichischer** Schreibweise
      (`17.12.2026`). Darunter steht derselbe Tag ausgeschrieben – beide
      müssen übereinstimmen.
- [ ] Das Feld **Uhrzeit** zeigt **24 Stunden** (`07:56`), kein AM/PM.
- [ ] Einen **vergangenen Tag** nachtragen: Datum zurückstellen, speichern →
      der Punkt sitzt in der Kurve an der richtigen Stelle.
- [ ] Für **denselben Tag** noch einmal speichern → es entsteht ein **zweiter**
      Eintrag („2. Wägung an diesem Tag“), der erste bleibt stehen. Ein drittes
      Mal: derselbe Punkt in der Kurve bekommt einen Ring, und darunter stehen
      alle drei Wägungen einzeln mit Uhrzeit.
- [ ] Das **Zahnrad** über der Kurve antippen → drei Möglichkeiten. Von
      „Durchschnitt des Tages“ auf „Die niedrigste am Tag“ stellen → der Hero
      oben und die Kalenderwochen rechnen sofort um. App schließen und neu
      öffnen → die Einstellung steht noch so.
- [ ] **Auf die Kurve tippen**: trifft der Finger den Tag, den du meinst?
      Bei „Woche“ sollte das genau gehen, bei „Gesamt“ nur ungefähr.
- [ ] **Über die Kurve wischen** scrollt die Seite weiter, bleibt nicht hängen.
- [ ] Nach zwei Wochen Einträgen: stimmt der **Wochenvergleich** mit dem,
      was du selbst ausrechnest?

## 8. Zwischendurch

- [ ] **Über Mitternacht:** App offen lassen (oder die Uhr des Handys
      vorstellen) → „Heute“ springt auf den neuen Tag.
- [ ] **Zeitumstellung:** Ende März / Ende Oktober stimmen die Restlaufzeiten
      („noch 5 T“) weiterhin.
- [ ] **Sichern und Wiederherstellen:** Datei exportieren, alles löschen,
      Datei wieder einlesen → alles ist zurück.
- [ ] **Dunkelmodus** am Handy einschalten → alles bleibt lesbar.
- [ ] **Große Schrift** am Handy einstellen → nichts wird abgeschnitten.
- [ ] Ein Produkt mit **sehr langem Namen** anlegen → Zeilenumbruch, kein
      seitliches Scrollen.
- [ ] **Sechs Knöpfe unten:** passen alle sechs Beschriftungen nebeneinander,
      ohne abgeschnitten zu werden? Mit großer Systemschrift noch einmal.
- [ ] Unter **Ziele → App** steht die Versionsnummer. Stimmt sie mit dem
      überein, was zuletzt veröffentlicht wurde?

---

## 9. Der Aufstieg beim Start

Das Wichtigste hier ist **wie es sich anfühlt**. Dass er läuft, prüfen die
Tests; ob er flüssig und schön ist, kann nur ein Mensch auf einem echten
Gerät beurteilen. Die App dafür wirklich schließen (aus der Übersicht
wischen) und neu öffnen – ein Antippen reicht nicht, der Aufstieg läuft
nur einmal je Start.

- [ ] **Läuft er durchgehend flüssig?** Keine Stelle, an der es hakt,
      springt oder stehenbleibt. Besonders in der ersten halben Sekunde:
      dort wird der Shader übersetzt.
- [ ] **Kippt die Helligkeit?** Es wird unterwegs dunkler und wieder
      heller – das ist Absicht (Schattenseite, Sonnenseite). Aber es
      soll fließen, nicht blinken.
- [ ] **Passt der Ton zum Bild?** Der große Schlag muss genau dann
      kommen, wenn das Bild aufhellt und „BASE CAMP“ erscheint. Der
      Schlussakkord klingt in die App hinein, er darf nicht abreißen.
- [ ] **Ohne Ton** (Häkchen „Mit Musik“ weg) noch einmal: stört die
      Stille?
- [ ] **Kurz** einstellen → 1,5 Sekunden, beginnt im Eis. Danach wieder
      auf **Aufstieg** stellen.
- [ ] Mitten im Aufstieg **irgendwohin tippen** → sofort in der App, die
      Musik verlöscht in einem Augenblick statt abzubrechen.
- [ ] Bei **„Jetzt ansehen“** (unter dem Zahnrad) dasselbe – da kann man
      es beliebig oft wiederholen, ohne die App neu zu starten.
- [ ] Am Ende steht das **Gipfelkreuz** auf dem Grat, nicht daneben und
      nicht halb im Boden.
- [ ] **Sieht es nach Berg aus?** Unten grüne Matten, darüber Fels,
      dann Firn und blaues Gletschereis, oben Schnee. Der Himmel tief
      blau mit ein paar hellen Federwolken, weit draußen in den Tälern
      ein Wolkenmeer. Wenn irgendetwas aussieht wie Stoff, wie Sand oder
      wie Nebel: sag an welcher Stelle.
- [ ] **Keine schwarze Wand.** Es geht zweimal an einer Flanke vorbei;
      die darf dunkel sein, aber man muss sie noch sehen.

Wenn es ruckelt: schreib dazu, **an welcher Stelle** (Anfang, Mitte,
kurz vor dem Gipfel), ob die **Schärfe dabei sichtbar umspringt** (dann
hat die Notbremse gegriffen und schaltet auf gröber) und ob der Akku
gerade schwach war – Android drosselt dann die Grafik.

### Das Logo

- [ ] Unter dem Zahnrad **Logo** wählen, dann **Jetzt ansehen**. Läuft es
      flüssig, auch ganz am Anfang, wo das Bild schnell zurückzieht und
      verwischt?
- [ ] **Passt der Ton?** Ein Stoß beim Zurückziehen, helle Töne mit dem
      Ring, ein Plopp, wenn das Zelt aufspringt, ein warmer Akkord unter
      dem Namen, ein Luftzug, wenn sich der Ring öffnet.
- [ ] Steht „BASE CAMP“ in derselben Schrift wie oben in der App? Beim
      allerersten Start ohne Internet kann es die Handy-Schrift sein – das
      ist gewollt, sie wechselt dann nicht mittendrin.
- [ ] Am Schluss öffnet sich der Ring, und dahinter liegt die App – ohne
      blauen Blitz und ohne Sprung.
- [ ] Mittendrin **tippen** → sofort in der App.
- [ ] Die App wirklich schließen und neu öffnen → das Logo läuft auch
      beim Start. Danach nach Geschmack wieder auf **Aufstieg** stellen.

---

## 10. Fotos aus der Galerie und Teilen an die App

- [ ] **Galerie:** Unter „Neu“ auf „Foto lesen“ tippen. Android fragt
      nach Kamera oder Dateien/Galerie. Ein Bild einer Nährwerttabelle aus
      der Galerie wählen – die Werte kommen im Editor an.
- [ ] Dasselbe mit einem Bild, auf dem ein Barcode zu sehen ist – dann
      kommen die Werte aus der Datenbank.
- [ ] **Teilen:** App einmal neu installieren und einmal öffnen (siehe
      ANLEITUNG). Dann in Google Fotos ein Bild mit Barcode öffnen,
      „Teilen“ → „Base Camp“. Die App geht auf, ohne Startanimation, und
      zeigt das Produkt.
- [ ] Dasselbe mit einem Bild nur von der Nährwerttabelle: kurz „Kein
      Barcode …“, dann liest sie die Tabelle.
- [ ] Taucht „Base Camp“ im Teilen-Menü nicht auf, bitte melden, ob die App
      über „App installieren“ (nicht „Zum Startbildschirm“) installiert ist.

## 11. Monatskalender

- [ ] „Monat ansehen“ unter „Diese Woche“ öffnet den Monat über den
      **ganzen Bildschirm**, oben ist nichts mehr frei.
- [ ] Die Pfeile oben blättern die Monate. Wischen nach links und rechts
      auch, ohne dass dabei ein Tag mit angetippt wird. Senkrecht scrollen
      geht trotzdem, und die Zeile mit Pfeilen und Kreuz bleibt oben.
- [ ] Nach unten wischen schließt die Seite **nicht**. Das Kreuz oben
      rechts schließt sie, die Zurück-Geste auch.
- [ ] Die Farben passen zu dem, was du erwartest (grün, gelb, rot, grau).
      Wenn nicht: Tag antippen, Werte abschreiben und melden.
- [ ] Unter „Ziele“ Cut wählen: Tage vor heute behalten ihre Farbe.

## Wenn etwas nicht geht

| Beobachtung | wahrscheinliche Ursache |
| --- | --- |
| Kamera startet nicht | Seite läuft über `http://` statt `https://` |
| Kamera startet nicht, trotz HTTPS | Berechtigung früher abgelehnt → in den Website-Einstellungen zurücksetzen |
| „Barcode-Leser konnte nicht geladen werden“ | kein Internet beim allerersten Scan |
| Texterkennung bricht ab | kein Internet beim allerersten Lesen einer Nährwerttabelle |
| Zahlen aus dem Foto sind falsch | Foto gerade und scharf; sonst `__app.parseLabel()` in der Konsole prüfen |
| Preisvergleich wirkt daneben | die Preise sind Richtwerte; eigene Preise beim Kauf eintragen |
