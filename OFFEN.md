# Offene Punkte

Stand: 18.12.2026 — App-Version **v12**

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

### Der Berg: neu gebaut (v11)

Nach dem ersten Umbau lief die Bewegung rund, **das Bild aber sah noch
nicht gut aus**: die Hänge wirkten wie zerknittertes Tuch, der Himmel war
ein grauer Schleier, und zweimal füllte eine schwarze Wand das halbe
Bild. Das war in Standbildern deutlich zu sehen. Was daran lag und was
jetzt dort steht:

| war | warum es schlecht aussah | jetzt |
| --- | --- | --- |
| Korn aus Sinusprodukten | `1−\|sin·sin\|` legt lange, geschwungene Grate nebeneinander – das sieht aus wie Stoff | echtes Wertrauschen, sieben Lagen, jede verzieht die nächste (`korn`) |
| glatte Umrisslinien | ein Kegel mit sechs Graten hat keine Zacken | `zacken()` im Marsch, nahe der Kamera ausgeblendet, damit der Weg frei bleibt |
| Himmel flach und milchig | Federwolken deckten von unten gesehen den halben Himmel zu | Verlauf bis ins tiefe Blau, Sonnenscheibe, dünne helle Bänder statt Hochnebel |
| alles in Dunst | ein fester Milchwert über alles | Luftperspektive in der Farbe des Himmels, mit warmem Schein zur Sonne hin |
| Wolkenmeer über dem Start | es lag auf 58–77, die Kamera startet auf 28 – man sah **von unten** dagegen | liegt auf 3–21 und erst ab 165 Einheiten Abstand: ein Meer in den fernen Tälern |
| feste Sonne | der halbe Aufstieg lag im Gegenlicht, zwei Stellen waren fast schwarz | `sonne(p)` wandert mit, immer gut dreißig Grad seitlich hinter der Kamera |
| Zacken liefen nahe der Kamera aus | der Boden sackte im Näherkommen ab | sie stehen überall gleich; die Bodenfreiheit bleibt bei mindestens 3,6 Einheiten |
| Verdeckungslicht falsch gerechnet | es maß Steilheit statt Enge – jede Wand wurde dunkel | misst jetzt, ob mehr davorsteht, als der Hang selbst hergibt |
| Treppen an den Kanten | der Marsch sprang über die Umrisslinie | nach dem Treffer fünfmal halbieren |
| Belichtung | eine einfache Kurve, Schnee riss bei Weiß ab | filmische Kurve, dazu etwas mehr Farbe und dunklere Ränder |

Gemessen, beide Fassungen mit demselben Werkzeug, über die ganzen 3,5 s:

| | v10 | v11 |
| --- | --- | --- |
| dunkelstes Bild (Mittelwert 0–255) | 50 | **60** |
| hellstes Bild | 106 | 126 |
| Verhältnis hell/dunkel | 2,12 | 2,09 |
| größter Helligkeitssprung von Bild zu Bild | 13,5 % | 12,8 % |
| Pixeländerung je Bild: größte durch mittlere | 2,23 | 2,39 |
| größte Nachbarabweichung dieser Änderung | 57 % | 76 % |

**Ehrlich gesagt:** an den Zahlen hat sich wenig geändert. Das Bild ist
nicht gleichmäßiger geworden, es sieht anders aus. Die Helligkeit
schwankt weiter um das Doppelte, aber jetzt als Bogen (hell – dunkel in
der Rinne – hell am Gipfel) statt als Wechsel bei jeder Kehre. Die
größere Pixeländerung kommt von der feineren Oberfläche: wo vorher eine
glatte Fläche vorbeizog, zieht jetzt Struktur vorbei. Die Spitze bei
Bild 44 ist keine Stocke, sondern die Kehre, bei der ein Grat quer durchs
Bild wischt – die Bilder davor und danach gehen stetig ineinander über.

(Die früher genannten 1,65 und 17 % waren mit halber Auflösung gemessen
und mit diesen Zahlen nicht vergleichbar.)

Der Shader rechnet rund **20 % länger** als der von v10 (in Software
gemessen, 19,6 ms gegen 16,4 ms je Bild). Darum stehen die
Auflösungsstufen jetzt auf 0,86 / 0,66 / 0,50 statt 0,95 / 0,72 / 0,54 –
unter dem Strich dieselbe Rechenzeit wie v10. Gespart wurde außerdem am
Marsch: 160 Schritte statt 200, dafür das Nachfassen an der Kante.

Die mitwandernde Sonne dreht sich über den ganzen Aufstieg um **26
Grad**, höchstens 0,66 Grad je Bild – ein Drittel dessen, was die Kamera
selbst dreht. Sie kehrt dreimal die Richtung um, jedes Mal an einer
Stelle, an der sie ohnehin fast stillsteht.

### Der Berg: auf der Grafikeinheit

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
  (0,86 → 0,66 → 0,50 der Bildbreite).
- **Der Shader wird vor der Uhr übersetzt.** Ein Bild wird gezeichnet,
  bevor `t0` gesetzt wird – sonst fiele das Übersetzen (auf manchen
  Geräten hunderte Millisekunden) in die laufende Zeit.
- **Der Spaltenweg bleibt unverändert** als Rückfall.
- **Jede feine Welle wird einzeln ausgeblendet,** sobald ein Bildpunkt
  breiter wird als ihre halbe Wellenlänge. Ohne das entsteht ein
  Gittermuster (Moiré) in der Mitteldistanz.
- **Das Licht wandert mit.** Eine feste Sonne hieß: entweder frontal
  (nichts wird modelliert) oder Gegenlicht (halber Weg schwarz).
  `sonne(p)` folgt nur der großen Schleife, nicht dem Zickzack – sonst
  flackerte es im Takt der Kehren.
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

- **Große Schneeflächen sind noch glatt.** In der Nähe greift das Korn,
  auf einer ganzen Flanke fehlt die mittlere Größenordnung. Sastrugi
  (windgefräste Rippen quer zum Hang) in der Normalen statt nur in der
  Farbe wären der nächste Schritt.
- **Die Helligkeit schwankt** noch um das Doppelte (60 bis 126). Das ist
  jetzt ein Bogen: heller Anfang, dunkler in der Rinne, hell am Gipfel –
  also eher erwünscht. Ein Belichtungsausgleich über eine kleine Tabelle
  wäre möglich (`uBel` ist dafür schon da und steht auf 1), ist aber
  bewusst nicht eingebaut: die Tabelle würde bei jeder Änderung am Weg
  oder am Shader falsch.
- **Schneefahnen am Grat** (Spindrift) wären ein billiger, starker
  Effekt – noch nicht gebaut.
- **Die Federwolken** sind an der Projektion zu erkennen: sie laufen
  strahlenförmig vom Zenit weg. Fällt bei der kurzen Dauer kaum auf.

## Was nur am Gerät zu prüfen ist

- **Flüssigkeit auf dem Pixel 9a.** Hier gibt es nur Software-Grafik; wie
  schnell eine Mali-G715 den Shader rechnet, lässt sich von hier nicht
  messen. Darum die Reißleine oben. Falls es stockt: bitte sagen, an
  welcher Stelle (Anfang, Mitte, kurz vor dem Gipfel) und ob die Schärfe
  dabei sichtbar umspringt – daran lässt sich erkennen, ob die Reißleine
  gegriffen hat.
- **Der Ton** (ob die Fanfare beim Öffnen überhaupt erklingt – Android
  erlaubt einer installierten App meist Ton ohne Fingertipp, einer Seite
  im Browser nicht).
- **Datumsformat** von `<input type="date">` (hier nur `en-US`).
- **Foto lesen** mit zweispaltiger Nährwerttabelle über die echte Kamera.
- **Pinch-to-Zoom in der Gewichtskurve** – die Frage danach ist noch
  unbeantwortet.

---

## Nächste Runde (v12): Plan, entschieden am 18.12.2026

Wunsch des Nutzers: Monatskalender mit Zielerreichung, Kosten-Durchschnitte,
Teilen/Galerie für Barcode und Nährwerttabelle, Farben nur nach Bestätigung,
Ring mit Kalorien (nicht wischbar), dezente Designverbesserungen.

### Entschieden (wörtlich vom Nutzer, nicht mehr fragen)

- **Toleranz:** ±5 % sehr genau, ±10 % ungefähr, sonst nicht erreicht.
- **Cut/Bulk:** Standard für die ganze Zeit, dazu Zeiträume mit Start- und
  Enddatum (Monate oder Wochen), die den Standard überschreiben.
- **Cut zählt:** Kalorien als Band ±5/±10 um das Ziel (zu wenig ist auch
  nicht erreicht), Kohlenhydrate höchstens Ziel, Eiweiß mindestens Ziel,
  Zucker höchstens Ziel. Fett zählt nicht. Alle gleich gewichtet.
- **Bulk zählt:** Kalorien, Eiweiß, Kohlenhydrate, Fett mindestens Ziel,
  Zucker höchstens Ziel.
- „Mindestens“: ≥95 % sehr genau, ≥90 % ungefähr. „Höchstens“: ≤105 % sehr
  genau, ≤110 % ungefähr. Drüber bzw. drunter ist kein Fehler im Sinne der
  Richtung.
- **Anzeige:** Gesamtfarbe = schlechtester Wert, dazu je Wert ein Punkt.
  Vier Zustände: sehr genau, ungefähr, nicht erreicht, nichts eingetragen
  (grau, neutral).
- **Jeder Tag merkt sich sein Ziel und seinen Modus** (Ziele ändern alte
  Farben nicht).
- **Teilen:** Share Target, automatisch erkennen (Barcode, sonst Tabelle).
  App einmal neu installieren.
- **Ring:** nicht wischbar; Kreis = Kalorien, kleiner Balken = Eiweiß.
- **Design:** Tagesabschluss-Satz, Serien, Jahresüberblick, dazu *sehr*
  dezent mehr Charakter bei Schrift und leeren Seiten. Nicht übertreiben.

### Umgesetzt in v12 (alle sieben Schritte)

Erledigt, mit Tests (Rechenteil in `test/wertung.test.mjs`, Oberfläche in
`test/browser.test.mjs`, Lesbarkeit des Blatts in
`test/rendered-contrast.test.mjs`).

**Von mir entschieden, bitte bestätigen oder ändern:**

- **Standard-Modus ist Bulk**, weil die voreingestellten Ziele (2600 kcal,
  160 g Eiweiß) eher nach Aufbau aussehen. Umstellen unter „Ziele → Cut
  oder Bulk“; das gilt dann ab heute, frühere Tage bleiben Bulk.
- **Zeiträume übereinander:** der kürzere gewinnt; gleich lang: der später
  beginnende, dann der später angelegte. Zeiträume wirken auch
  rückwirkend (das ist ja ihr Sinn), der Standard nicht.
- **Vergangene Tage frieren ein**, sobald der Tag vorbei ist und etwas
  eingetragen war. Löscht man danach eine aufgegessene Packung, bleibt der
  Tag. Ein leerer vergangener Tag bleibt offen, damit man ihn nachtragen
  kann. Heute und die Zukunft rechnen immer live.
  Wer eine Packung neu anlegt oder ändert, deren Tage in der Vergangenheit
  liegen, korrigiert diese Tage bewusst: sie werden neu gerechnet. Rest-
  Kante: wurde von genau so einem Tag vorher eine andere Packung gelöscht,
  fehlt sie nach der Korrektur in diesem Tag.
- **Der Satz unter dem Ring steht nur für heute.** Für vergangene Tage
  rechnen Ring und Balken mit den jetzigen Zielen, der Kalender mit denen
  von damals; beides nebeneinander würde sich widersprechen.
- **Heute wird schon bewertet**, obwohl er noch läuft: die App plant ja den
  ganzen Tag, sie zählt nicht mit, was schon gegessen ist.
- **Tage nach heute** sind nur „geplant“: keine Farbe, nur ein
  gestrichelter Rand, wenn etwas geplant ist.
- **Serie:** Tage am Stück mit mindestens „ungefähr“, rückwärts ab heute;
  ist heute nicht geschafft, zählt sie ab gestern. Sichtbar ab 2 Tagen.
- **Kosten im Schnitt:** aus allen Tagen der letzten 12 Monate mit Preis,
  pro Tag; Woche ×7, Monat ×365/12, Jahr ×365. Dazu, was der gezeigte
  Monat bisher gekostet hat.
- **Die drei Farben sind fest** (Grün, Gelb, Rot) und folgen nicht dem
  eigenen Thema: Rot als Hauptfarbe soll nicht „sehr genau“ heißen.
- ~~**Die zwei Foto-Knöpfe bleiben**~~ – in v13 auf Wunsch des Nutzers
  durch einen Knopf „Foto lesen“ ersetzt (siehe unten).
- **Dezent:** ein kleiner Linien-Berg über leeren Seiten, gleich breite
  Ziffern in Balken und Kennzahlen, Überschriften eine Spur enger.

**Nur am Gerät zu prüfen:** ob „Base Camp“ nach dem Neu-Installieren im
Teilen-Menü steht; ob das Wischen im Monatsblatt sauber vom Scrollen
getrennt ist; ob die Zurück-Geste das Blatt schließt.

### Schritte (je ein Commit, Tests grün, `KEY` bleibt unverändert)

1. Ring tauschen. 2. Farben-Popup. 3. Foto-Knöpfe ohne `capture`, dann
Share Target. 4. Modus, Zeiträume, Auswertung als reine Funktion im
`@core`-Block mit Tests. 5. Monatsblatt. 6. Kosten-Durchschnitte.
7. Tagesabschluss, Serien, Jahresüberblick, Feinschliff, Doku, v12, ZIP.

---

## v13 (19.12.2026)

Wunsch des Nutzers: das Monatsblatt ganz öffnen, ohne Griff und ohne
Schließen durch Wischen nach unten; Barcode und Nährwerttabelle aus der
Galerie in einem einzigen Knopf; ein Logo-Intro im eigenen Design, in den
Einstellungen wählbar.

- **Monatsblatt im Vollbild.** Kein freier Streifen oben, kein Griff. Die
  Zeile mit Monat, Pfeilen und Kreuz bleibt beim Scrollen oben stehen. Zu
  geht es nur mit dem Kreuz oder der Zurück-Geste; ein Tipp neben das
  Blatt gibt es nicht mehr, weil es keinen Rand mehr hat.
- **Ein Knopf „Foto lesen“** statt zwei. Er sucht zuerst einen Barcode.
  Findet er keinen, liest er die Tabelle. Findet er einen, aber die
  Datenbank kennt das Produkt nicht, hat es dort keine Nährwerte oder ist
  das Netz weg, liest er die Tabelle auf **demselben** Foto; Name und
  Packungsgröße aus der Datenbank bleiben dabei erhalten. Geteilte Bilder
  laufen denselben Weg.
- **Startanimation „Logo“, 3,1 s.** Gezeichnet nach den Maßen des
  App-Symbols (Ring mit 256°-Bogen und seinem Farbverlauf, beide Berge
  samt Schneekappen, Zelt mit Tür, drei Sterne). Ablauf: Gipfel ganz nah,
  Aufziehen mit echter Bewegungsunschärfe (mehrere Teilbilder gemittelt),
  Ring mit leuchtendem Kopf, Zelt springt auf, Sterne, Name mit
  Unschärfe und sich schließender Sperrung, Zeile darunter, Glanz, dann
  die Luke: die Mitte wird durchsichtig, der Ring zieht auf, bis die App
  frei liegt. Eigener Klang, so laut wie die Musik des Aufstiegs.
  `logoBild` ist rein und wird Bild für Bild getestet.

**Von mir entschieden, bitte bestätigen oder ändern:**

- **Wischen zur Seite blättert weiter die Monate.** Gewünscht war, das
  Wischen nach unten zu entfernen; das seitliche stört nicht und ist
  schnell.
- **Ab Werk bleibt der Aufstieg.** Das Logo ist eine zusätzliche Wahl, wer
  schon etwas eingestellt hat, behält es.
- **„Werte aus Foto lesen“ im Produktformular bleibt** – dort ist das
  Produkt schon da, es geht nur noch um die Tabelle.

**Nur am Gerät zu prüfen:** ob die Unschärfe am Anfang auf dem Pixel 9a
flüssig läuft (die App misst die ersten Bilder und nimmt weniger
Teilbilder, wenn es eng wird) und ob der Klang zum Bild passt.
