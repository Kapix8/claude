# Offene Punkte

Stand: 18.12.2026, 00:20 — App-Version **v9**

Diese Datei ist der Zettel für den nächsten Arbeitsgang. Sie wird gelöscht,
sobald alles abgehakt ist.

---

## Erledigt und geprüft

- **Startanimation.** 3D-Aufstieg am Berg (Spalten-Raymarching in ein kleines
  Bild, dann hochskaliert), Zickzack durch Gletscher und Eisspalten bis zum
  Gipfelkreuz, mit im Code erzeugter Fanfare. Drei Einstellungen unter dem
  Zahnrad: `Aufstieg` (3,5 s), `Kurz` (1,5 s), `Aus`, dazu `Mit Musik` und
  `Jetzt ansehen`. Läuft einmal je App-Start (Merker `basecamp.introGesehen`
  in `sessionStorage`). Zwei Notbremsen: scheitert `getContext`, ist die
  Decke sofort weg; bleibt das Zeichnen stehen, blendet eine CSS-Animation
  sie nach 7 s aus. Misst sich selbst und schaltet bei schwacher Leistung
  mitten im Lauf von 210 auf 150 oder 108 Spalten zurück.
  Gemessen: 6,9 ms je Bild hier, 36,6 ms bei 6-fach gedrosselter CPU.
- **Mehrere Wägungen pro Tag.** Jede Wägung bekommt eine eigene Nummer und
  bleibt stehen. Zahnrad über der Kurve: `Durchschnitt des Tages` (Standard),
  `Nur die erste am Tag`, `Die niedrigste am Tag`. Wirkt rückwirkend auf
  Kurve, Kalenderwochen und das Feld Körpergewicht. Tage mit mehreren
  Wägungen bekommen einen Ring statt eines Punktes; darunter steht jede
  einzeln mit Uhrzeit und einer Plakette „zählt“. Wochenschnitt mittelt über
  Tage, nicht über Messungen. Alte Einträge ohne Nummer bekommen beim ersten
  Laden eine.
- **Version v9** in `index.html` (`APP_VERSION`) und `sw.js` (`VERSION`).
  `LIBS = 'basislager-libs-v3'` bleibt unverändert, sonst wären die rund
  10 MB Tesseract weg.
- **Tests.** `test/intro.test.mjs` neu, 15 Prüfungen, alle grün — darunter
  beide Notbremsen. `test/weight.test.mjs` auf 35 Prüfungen erweitert.
  `test/browser.test.mjs` auf 57. In allen anderen Browser-Tests setzt ein
  `addInitScript` den Merker vorab, damit sie sofort die Oberfläche sehen.
- **Anleitung** um „Der Aufstieg beim Start“ und „Mehrmals am Tag gewogen —
  was zählt dann?“ ergänzt. `TESTEN.md` Punkt 7 umgeschrieben.

## Noch zu tun — WICHTIGSTER PUNKT: das Aussehen der Animation

Der Nutzer hat nachgereicht, wie der Aufstieg aussehen soll. Das ist die
Hauptarbeit, die noch offen ist. Wörtlich:

> Du stehst am Hange eines eisigen Berges, du siehst von unten nach oben,
> du rennst wie im Zickzack, schlängelst dich von der Geschwindigkeit her
> verschieden hoch. Die Berge sind detailliert, es soll schön sein, es soll
> zwar animiert sein, aber es soll sehr gut animiert sein. Du schlängelst
> dich zwischen zuerst etwas hügelig, also halt zuerst etwas grün und
> bergigem Gestein hoch und dann wird es eisig und gletscherhaft. Bist du
> beim Kreuz, bist du im Zickzack, links und rechts von dir sind Wände und
> du schlängelst dich da schnell hoch und dann bist du oben am Gipfelkreuz
> und dann spawnst du wie in die App. Nutze Lichteffekte, nichts
> Übertriebenes, nutze Movement und schau, dass vor allem die Texturen
> passen und dass es schön animiert ist und detailreich. Es muss nicht zu
> viel sein, aber es soll nicht billig aussehen.

Daraus die konkrete Liste:

1. **Höhenzonen mit Farbe.** Unten grüne, hügelige Matten; darüber Fels und
   Geröll; dann Firn mit Schneeflecken; oben Gletschereis und Schnee. Die
   Grenzen müssen ausgefranst sein, keine sichtbaren Streifen — Rauschen auf
   die Zonengrenze legen und über die Höhe UND die Hangneigung entscheiden
   (steile Wände bleiben auch oben Fels, flache Mulden füllen sich mit
   Schnee).
2. **Eine Rinne zum Gipfel.** Im letzten Drittel soll die Kamera zwischen
   zwei Wänden stecken und sich dort im Zickzack hochschlängeln. Im Höhenfeld
   eine schmale Schlucht einarbeiten, die dem Kameraweg folgt, mit steilen
   Flanken links und rechts.
3. **Texturen.** Fels mit waagrechter Schichtung an steilen Flächen, Firn
   körnig, Eis bläulich und glatter, in den Spalten tiefes Blau.
4. **Licht.** Sonne steht schon; dazu weiche Streuung mit der Entfernung
   (Dunst), ein Hauch Gegenlicht am Grat, kein greller Effekt.
5. **Bewegung.** Das Tempo wechselt bereits; den Zickzack deutlicher machen
   und die Kamera leicht mitatmen lassen (Schrittrhythmus), ohne zu wackeln.

Dabei die Grenze im Auge behalten: auf dem Pixel 9a dürfen es nicht mehr als
rund 16 ms je Bild werden. Messen mit
`/tmp/claude-0/s/461169825733/scratchpad/intro/inapp.mjs` (drosselt die CPU
per CDP) und Standbilder mit `shot.mjs` / Kontaktbogen mit `blatt.mjs` im
selben Ordner. Liegt der Ordner nicht mehr vor, neu schreiben — es sind nur
ein paar Zeilen Playwright.

## Danach

6. Nach dem Deploy https://kapix8.github.io/claude/ prüfen: lädt v9, die
   Animation läuft, mehrere Wägungen gehen.
7. `OFFEN.md` löschen, wenn alles abgehakt ist.

## Schon erledigt (nicht noch einmal machen)

- `npm test` läuft komplett durch: 263 Tests, 0 Fehler.
- `README.md`, `ANLEITUNG.txt`, `TESTEN.md` sind auf dem neuen Stand.
- `base-camp-zum-hochladen.zip` enthält v9.
- Alles ist nach `claude/beautiful-sagan-u1c5nr` gepusht (Stand 36341af).

## Nur am echten Handy prüfbar

- **Ton beim Start.** Browser dürfen ohne Berührung meist nicht tönen. Als
  installierte App klappt es in der Regel, im Browser-Tab oft nicht. Von
  hier aus nicht feststellbar.
- **Flüssigkeit der Animation** auf dem Pixel 9a.
- **Datumsformat** von `<input type="date">` — dieser Rechner kennt nur
  `en-US`.
- **Nährwert-Foto** mit zweispaltiger Tabelle („pro 100 g / pro Portion“)
  über die echte Kamera. Die 100-g-Spalte muss gewinnen.

## Wartet noch auf eine Antwort

- **Pinch-to-Zoom in der Gewichtskurve.** Bisher zoomen die fünf Knöpfe
  (Woche, Monat, 3 Monate, Jahr, Gesamt). Ob zusätzlich zwei Finger ziehen
  sollen, ist nicht entschieden.

---

## Bauplan für den Umbau (ab hier um 3 Uhr weiter)

Der Stand im Repo ist geprüft und läuft. Der Umbau unten war begonnen und
wurde bewusst wieder zurückgenommen, damit nichts Ungetestetes live geht.
So war er gedacht:

### a) Die Rinne zum Gipfel — in `höhe()`, im Block `if (k > 0)`, ganz unten

```js
    // Die Rinne zum Gipfel. Der Term oben verschwindet zur Spitze hin – aus
    // dem oberen Drittel würde sonst eine glatte Haube. Hier treten die
    // Grate noch einmal hervor, am stärksten auf halbem Weg zwischen
    // Gipfel und Bergmitte. Dadurch läuft der Weg nach oben durch eine
    // Schlucht: links und rechts steht eine Wand.
    const g = 1 - (r > 70 ? r - 70 : 70 - r) / 70;
    if (g > 0) h += Math.sin(a * 6 + r * 0.012) * GIPFEL * 0.185 * g * achse;
```

Wichtig: bei `r = 0` ist `achse = 0`, also bleibt `GIPFEL_Y` unverändert.
Danach prüfen, ob die Kamera über die neuen Wände gehoben wird, statt
hindurchzufahren — notfalls die Vorausschau in `kamera()` von `[10, 20, 34]`
weiter spannen oder die Amplitude auf 0,14 senken.

### b) Höhenzonen mit Farbe — im heißen Block, statt der zwei Stufen `hf < 0.40`

Reihenfolge im Block umdrehen: erst Neigung und Licht rechnen, dann die
Farbe, weil die Farbe die Neigung braucht. In der Nahzone fällt die
Neigung ohnehin ab:

```js
    neig = Math.sqrt(hx * hx + hz2 * hz2) / d;   // 0 flach, >1 steil
```

in der Ferne ersatzweise `neig = steil < 0 ? -steil : steil`.

Dann die Zonen, von unten nach oben:

```js
const ZONEN = [
  [0.00, [34,  60,  40]],   // feuchte Matten
  [0.13, [46,  78,  48]],   // Gras, höher und heller
  [0.22, [52,  58,  66]],   // Geröll
  [0.33, [38,  48,  66]],   // Fels, kalt
  [0.46, [150, 186, 216]],  // Firn
  [0.60, [110, 178, 230]],  // Gletschereis
  [0.76, [234, 245, 253]],  // Schnee
];
```

Die Grenze darf nicht waagrecht durch den Berg laufen, sonst sieht man
Streifen. Darum auf die Höhe Rauschen legen und steile Flächen nach unten
ziehen — eine senkrechte Wand bleibt auch weit oben Fels:

```js
const wirr = Math.sin(wx * 0.055 + Math.cos(wz * 0.041) * 2.4) * 0.045
           + Math.sin(wz * 0.148 - wx * 0.093) * 0.022;
const zo = hf + wirr - (neig > 0.55 ? (neig - 0.55) * 0.30 : 0);
```

### c) Schichtung im Fels

```js
if (zo < 0.40 && neig > 0.45) {
  const band = Math.sin(h * 1.15 + Math.cos(wx * 0.02) * 1.6);
  const m = 1 + band * (neig > 1 ? 1 : neig) * 0.16;
  cr *= m; cg *= m; cb *= m;
}
```

### d) Morgenlicht auf den besonnten Flächen

`dot` aus der Nahzone aufheben (in der Ferne 0) und nach dem Licht sanft
ins Warme ziehen, Faktoren klein halten, sonst brennt der Schnee aus:

```js
if (dot > 0.55) {
  const w = (dot - 0.55) * 0.40;
  cr += (255 - cr) * w * 0.18;
  cg += (236 - cg) * w * 0.14;
  cb += (196 - cb) * w * 0.05;
}
```

### Reihenfolge der Arbeit

1. a) einbauen, Standbilder mit `shot.mjs` ansehen: steht die Rinne?
2. b) und c), wieder Standbilder, Kontaktbogen mit `blatt.mjs`.
3. d) zuletzt, sie ist nur die Glasur.
4. Mit `inapp.mjs` bei 6-fach gedrosselter CPU messen. Bleibt es über
   16 ms je Bild, die Spaltenzahl in `STUFEN` senken oder die Nahzone für
   die Normale von `t < 95` auf `t < 80` kürzen.
5. `npm test` (263 Tests), committen, pushen, Live-Seite prüfen.
