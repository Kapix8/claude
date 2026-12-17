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

## Noch zu tun

1. `npm test` komplett durchlaufen lassen und jeden Fehlschlag beheben.
   (Der Kontrasttest allein braucht rund 6 Minuten.)
2. `README.md` auf den neuen Stand bringen.
3. `base-camp-zum-hochladen.zip` neu bauen und mitcommitten.
4. Committen und nach `claude/beautiful-sagan-u1c5nr` pushen.
5. Nach dem Deploy https://kapix8.github.io/claude/ prüfen: lädt v9, die
   Animation läuft, mehrere Wägungen gehen.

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
