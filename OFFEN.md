# Offene Punkte

Stand: 18.12.2026, 05:40 — App-Version **v9**

Diese Datei ist der Zettel für den nächsten Arbeitsgang. Sie wird gelöscht,
sobald alles abgehakt ist.

---

## Erledigt und geprüft

- **Startanimation, Technik.** 3D-Aufstieg am Berg (Spalten-Raymarching in
  ein kleines Bild, dann hochskaliert), mit im Code erzeugter Fanfare. Drei
  Einstellungen unter dem Zahnrad: `Aufstieg` (3,5 s), `Kurz` (1,5 s, ab dem
  letzten Drittel), `Aus`, dazu `Mit Musik` und `Jetzt ansehen`. Läuft einmal
  je App-Start. Zwei Notbremsen. Schaltet bei schwacher Leistung von 210 auf
  150 oder 108 Spalten zurück.
- **Startanimation, Aussehen** (die Nachforderung vom 18.12.):
  - Höhenzonen: Matten, Gras, Geröll, kalter Fels, Firn, Gletschereis,
    Gipfelschnee. Die Grenzen sind verrauscht und werden von der Hangneigung
    verschoben, nach unten begrenzt, damit neben dem Kreuz keine grüne
    Flanke steht.
  - Rinne zum Gipfel mit Wänden links und rechts; die Kamera bindet sich im
    letzten Drittel daran und zickzackt enger und schneller darin.
  - Textur: schräg liegende Gesteinsschichten (nicht höhenlinienparallel),
    Windrippen im Schnee, zwei zusätzliche feine Wellen im Höhenfeld, dafür
    die Flächennormale über gut zwei statt sechs Einheiten.
  - Licht: schwaches Licht von oben für beschattete Wände, Dämmerschein am
    Horizont in Sonnenrichtung, sparsamer Warmton auf besonnten Flächen.
  - Keine Treppenstufen: der Streifen zwischen zwei Proben des Strahls wird
    von der vorigen Farbe zur neuen überblendet, statt feiner zu tasten
    (das kostete das Vierfache).
  - Gletscherspalten sind Linien (Nulllinie eines Wellenprodukts), keine
    Flecken mehr.
  - Gemessen: 38 ms je Bild bei sechsfach gebremster CPU, vorher 37.
- **Mehrere Wägungen pro Tag** mit Zahnrad-Auswahl Durchschnitt / erste /
  niedrigste, rückwirkend auf Kurve, Kalenderwochen und Körpergewicht.
- **263 Tests, 0 Fehler.** `README.md`, `ANLEITUNG.txt`, `TESTEN.md` und das
  ZIP sind auf dem Stand.

## Noch zu tun

Nichts. Die Live-Seite ist geprüft: sie liefert v9, ist Byte für Byte
dieselbe Datei wie hier, die Animation läuft dort in 3,4 Sekunden durch,
das Zahnrad beim Gewicht hat seine drei Regeln, die Einstellung für die
Startanimation ihre drei Knöpfe, und es kommt kein einziger Skriptfehler.

Diese Datei kann weg, sobald die Punkte unter „Was noch schöner werden
könnte" entschieden sind.

## Was noch schöner werden könnte (keine Fehler)

- Im Abschnitt um p = 0,60 ist der Felskessel noch etwas eintönig. Mehr
  Streuung in den Felsfarben oder ein paar Schneeflecken in den Mulden
  würden helfen.
- Die Umrisslinie ferner Grate ist bei 210 Spalten leicht gezackt. Ein
  waagrechtes Glätten nur entlang des Umrisses (`umriss[]`) wäre billig.
- Die Kamera könnte im Schritttakt leicht mitatmen. Vorsicht: zu viel davon
  wirkt sofort wie Wackeln.

## Nur am echten Handy prüfbar

- **Ton beim Start.** Browser dürfen ohne Berührung meist nicht tönen. Als
  installierte App klappt es in der Regel, im Browser-Tab oft nicht.
- **Flüssigkeit der Animation** auf dem Pixel 9a.
- **Datumsformat** von `<input type="date">` — dieser Rechner kennt nur
  `en-US`.
- **Nährwert-Foto** mit zweispaltiger Tabelle („pro 100 g / pro Portion")
  über die echte Kamera. Die 100-g-Spalte muss gewinnen.

## Wartet noch auf eine Antwort

- **Pinch-to-Zoom in der Gewichtskurve.** Bisher zoomen die fünf Knöpfe
  (Woche, Monat, 3 Monate, Jahr, Gesamt). Ob zusätzlich zwei Finger ziehen
  sollen, ist nicht entschieden.
