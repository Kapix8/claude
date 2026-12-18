# Offene Punkte

Stand: 18.12.2026 — App-Version **v10**

Diese Datei ist der Zettel für den nächsten Arbeitsgang. Sie wird gelöscht,
sobald alles abgehakt ist.

---

## Der Aufstieg: was der Nutzer wollte

Wörtlich, damit es nicht verwässert:

> „Du stehst am Hange eines eisigen Berges, du siehst von unten nach oben,
> du rennst wie im Zickzack, schlängelst dich von der Geschwindigkeit her
> verschieden hoch. Die Berge sind detailliert, es soll schön sein … Du
> schlängelst dich zwischen zuerst etwas hügelig, also halt zuerst etwas
> grün und bergigem Gestein hoch und dann wird es eisig und gletscherhaft.
> Bist du beim Kreuz, bist du im Zickzack, links und rechts von dir sind
> Wände und du schlängelst dich da schnell hoch und dann bist du oben am
> Gipfelkreuz und dann spawnst du wie in die App. Nutze Lichteffekte,
> nichts Übertriebenes, nutze Movement und schau, dass vor allem die
> Texturen passen … Es muss nicht zu viel sein, aber es soll nicht billig
> aussehen."

Und nach dem ersten Versuch, zum Bildschirmvideo vom Pixel 9a:

> „Analysiere bitte das Video und du siehst, wie sehr es ruckelt. Der Ton
> passt nicht dazu. … Der Ablauf soll flüssig sein, und es soll episch
> ausschauen."

---

## Erledigt und gemessen

### Das Ruckeln: zwei Ursachen, beide behoben

Das Video wurde Bild für Bild ausgewertet: 238 Bilder, 104 verschiedene,
also meist 60 Bilder je Sekunde. **Die Bildrate war gar nicht das
Problem** – die Bewegung je Bild schwankte zwischen 1,4 und 29,7, also um
den Faktor 21. Die Kamera sprang in Sätzen.

1. **`Math.round` beim Suchen der Rinne.** Bei jedem Wechsel sprang die
   Kamera 60 Grad weit – bis zu 105 Einheiten in einem einzigen Bild.
   Jetzt folgt sie einer einzigen glatten Kurve (`rinne(r)`), die sich von
   selbst um den Berg schraubt. Die Kehren stecken im Berg (`knick(r)`
   biegt die Grate seitlich aus), nicht in der Kamera.
2. **Vier Stillstände im Tempo.** Die alte `tempo()`-Funktion war eine
   Summe von vier Stufen mit Lücken dazwischen; dort stand der Lauf je
   rund 0,2 Sekunden völlig still. Jetzt ist der Fortschritt das Integral
   einer Eile, die schwankt, aber nie null wird.

Gemessen über 3,5 s bei 60 Bildern je Sekunde:

| | vorher | jetzt |
| --- | --- | --- |
| größter Weg je Bild / mittlerer | 41,7 | 1,65 |
| Abweichung vom Nachbarbild | bis 7,0 % | 2,2 % |
| größte Drehung je Bild | 59° | 1,5° |
| Sprünge im Winkel | 4 | 0 |

Am gerenderten Film nachgeprüft (mittlere Pixeländerung je Bild):
größter Wert durch Median **1,65**, größte Nachbarabweichung **17 %**.

Zusätzlich starteten früher zwei Dinge mitten im Aufstieg: die App wurde
erst während der Animation aufgebaut, und der Service Worker speicherte
dabei die ganze App. Beides ist jetzt davor bzw. danach.

### Der Berg: jetzt auf der Grafikeinheit

`GLBerg()` ist ein zweiter Renderer: ein Strahl je **Bildpunkt** statt je
Spalte. Damit gibt es echte Flächennormalen, geworfene Schatten, Felskorn
mit Höhlenschatten, ein Wolkenmeer in den äußeren Tälern und ein
Gipfelkreuz aus zwei Körpern statt zwei gemalten Strichen.

Wichtige Entscheidungen und warum:

- **Software-WebGL wird abgelehnt.** Ohne Grafikeinheit rechnet der
  Hauptprozessor den Shader nach – langsamer als der Spaltenweg. Erkannt
  über `WEBGL_debug_renderer_info`.
- **Reißleine:** Sind die ersten zwölf Bildabstände im Median über 38 ms,
  geht es zurück auf den Spaltenweg; über 21 ms wird nur gröber gerechnet
  (0,95 → 0,72 → 0,54 der Bildbreite).
- **Der Shader wird vor der Uhr übersetzt.** Ein Bild wird gezeichnet,
  bevor `t0` gesetzt wird – sonst fiele das Übersetzen (auf manchen
  Geräten hunderte Millisekunden) in die laufende Zeit.
- **Der Spaltenweg bleibt unverändert** als Rückfall.
- **Jede feine Welle wird einzeln ausgeblendet,** sobald ein Bildpunkt
  breiter wird als ihre halbe Wellenlänge. Ohne das entsteht ein
  Gittermuster (Moiré) in der Mitteldistanz.
- **Das Licht steht seitlich,** rund 57 Grad zur Blickachse. Frontales
  Licht modelliert nichts – die Hänge sahen aus wie Stoff.
- **Der Blick folgt dem Weg,** nicht stur dem Gipfel: in einer gewundenen
  Rinne schaut man sonst in die Wand. Weich begrenzt (`tanh`), damit das
  Kreuz im Bild bleibt – gemessen in den letzten 40 % der Zeit: 85 von 85
  Bildern.

### Die Musik

Folgt jetzt der Bewegung: ruhiger Anlauf mit Wind, Paukenschläge, die
zusammenrücken, eine Linie in immer kürzeren Schritten, Höhepunkt bei
3,02 s – genau dort, wo das Bild aufhellt. Statt einer Sägezahnwelle
jeweils Grundton, Oktave und ein Hauch Sägezahn mit weichem Einsatz.
Beim Beenden wird über gut eine Sekunde ausgeblendet, damit der Akkord in
die App hinein trägt.

### Tests

**263 Tests, 0 Fehler**, dazu zwei neue in `test/intro.test.mjs`: der
Shader muss sich übersetzen lassen und ein Bild zeichnen, und ohne echte
Grafikeinheit muss der Spaltenweg genommen werden. `README.md`,
`ANLEITUNG.txt` und `TESTEN.md` sind auf dem Stand v10; `TESTEN.md` hat
einen neuen Abschnitt 9 für den Aufstieg.

---

## Was noch schöner werden könnte

- **Das Felskorn wirkt gebürstet.** Es sind ineinander verschachtelte
  Wellen; in eine Richtung gekämmt sieht man das. Zwei Lagen sind schon
  gedreht, es bräuchte noch eine dritte Richtung oder echtes Rauschen.
- **Die Helligkeit schwankt** zwischen 50 und 105 (Mittelwert des Bildes,
  0–255). Das ist der Wechsel zwischen Sonnen- und Schattenseite bei
  jeder Kehre – fließend, aber kräftig. Ob es am Gerät als Blinken
  auffällt, muss der Nutzer sagen.
- **Das Wolkenmeer** ist bisher kaum zu sehen: es liegt zwischen 58 und
  77 Höheneinheiten und nur weiter als 135 von der Achse. Beim Blick nach
  unten vom Gipfel müsste es wirken, der Blick geht aber nach oben.
- **Schneefahnen am Grat** (Spindrift) wären ein billiger, starker
  Effekt – noch nicht gebaut.

## Was nur am Gerät zu prüfen ist

- **Flüssigkeit auf dem Pixel 9a.** Hier gibt es nur Software-Grafik; wie
  schnell eine Mali-G715 den Shader rechnet, lässt sich von hier nicht
  messen. Darum die Reißleine oben.
- **Der Ton** (ob die Fanfare beim Öffnen überhaupt erklingt – Android
  erlaubt einer installierten App meist Ton ohne Fingertipp, einer Seite
  im Browser nicht).
- **Datumsformat** von `<input type="date">` (hier nur `en-US`).
- **Nährwert-Foto** mit zweispaltiger Tabelle über die echte Kamera.
- **Pinch-to-Zoom in der Gewichtskurve** – die Frage danach ist noch
  unbeantwortet.
