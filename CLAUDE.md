# Base Camp

Web-App für Vorrat, Nährwerte und Wochen-Protein. Eine einzige `index.html`,
kein Build, kein Backend. Alle Daten bleiben im Browser (`localStorage`).
Zielgerät: Pixel 9a (Android/Chrome). Texte in der App und in den Commits sind deutsch.

- **Tests:** `npm test` (Node, dazu Chromium über Playwright; ohne Playwright werden
  die Browser-Tests übersprungen). Vor jedem Commit laufen lassen.
- **Rechenlogik:** steht in `index.html` zwischen `@core-start` und `@core-end`.
  `test/core.mjs` schneidet genau diesen Teil aus. Die Markierungen nicht entfernen.
- **Service Worker:** ändert sich `index.html` oder eine Datei aus `SHELL_FILES`,
  `VERSION` in `sw.js` erhöhen. `LIBS` nur ändern, wenn sich die Bibliotheks-Adressen ändern.
- **Keine Abhängigkeiten und kein Server:** nichts installieren, keinen Schlüssel einbauen.
- **Nur am echten Gerät prüfbar** (Kamera, Mikrofon, Internet): siehe `TESTEN.md`.
  Das nie als „getestet“ melden, wenn nur `npm test` gelaufen ist.
- **Veröffentlichung:** GitHub Pages über `.github/workflows/pages.yml`, nur vom Standard-Branch.
