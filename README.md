# Piratenbande der Karibik

Ein Multiplayer-Piratenspiel für die Familie im Heimnetz. Jeder steuert im Browser sein eigenes Schiff, der Server läuft auf einem Rechner im Haus. Die ganze Idee steht in [KONZEPT.md](KONZEPT.md).

**Stand: Etappe 6.** Segeln mit Wind, in fünfzehn Häfen der ganzen Karibik handeln, mit Breitseiten kämpfen, das Schiff ausbauen, Crew anheuern, die eigene Bucht ausbauen und gemeinsam die Pirateninsel verstärken. Dazu die gemeinsamen Aufgaben: eine Schatzkarte in drei Teilen, die Schatzflotte und Gerüchte in den Tavernen. Dazu Ansehen und Kaperbriefe bei den Nationen und der böse Pirat Blackbeard, den man am Ende nur gemeinsam besiegt. Auf dem Meer fahren Handelsschiffe, Piraten und Patrouillen. Der Server speichert den Spielstand. Es gibt Geräusche und Musik (die Musik muss man selbst in den Ordner `musik/` legen, siehe unten). Im Einstellungsmenü lassen sich Schwierigkeit, Schonmodus, neues Spiel und Spielstände wählen, dazu gibt es eine Statistik.

Die Karte zeigt die echte Karibik am Anfang des 18. Jahrhunderts, von Yucatán bis Barbados und von den Bahamas bis zur Küste Südamerikas.

![Die Karte: Häfen rot, Heimatbuchten gelb, Verstecke orange, der Weg der Schatzflotte als Linie](docs/karte.png)

| Nation | Häfen |
|---|---|
| Spanien | Havanna, Santiago de Cuba, Santo Domingo, San Juan, Cartagena, Portobelo |
| England | Port Royal, Bridgetown, Nassau (um 1715 ein Piratennest) |
| Frankreich | Tortuga (die Pirateninsel der Bande), Fort-Royal |
| Holland | Willemstad |

Einmal quer über die Karte segelt die Schaluppe in etwa anderthalb Minuten.

## Starten

Voraussetzung auf dem Server: Node.js ab Version 22.12 (LTS).

Einmalig nach dem Herunterladen:

```bash
npm install
```

Spiel starten:

```bash
npm start
```

Der Befehl baut zuerst die Webseite und startet dann den Server. Im Terminal steht danach die Adresse für die Mitspieler, zum Beispiel:

```
  Piratenspiel läuft.

  Auf diesem Rechner:   http://localhost:3000
  Für die Mitspieler:   http://192.168.178.20:3000
```

Die Mitspieler öffnen die Adresse aus der Zeile „Für die Mitspieler“ in Firefox. Auf den Spieler-PCs muss nichts installiert werden. Beenden mit `Strg+C`.

Anderer Port, falls 3000 belegt ist:

```bash
PORT=8080 npm start
```

### Wenn ein anderer PC die Seite nicht erreicht

- Server und Spieler-PC müssen im selben Netz sein (kein Gäste-WLAN).
- Die Firewall auf dem Server muss den Port durchlassen, unter Ubuntu zum Beispiel:

  ```bash
  sudo ufw allow 3000/tcp
  ```

- Der Server ist nur fürs Heimnetz gedacht. Den Port nicht im Router ins Internet freigeben.

## Steuerung

| Taste | Wirkung |
|---|---|
| `←` `→` oder `A` `D` | Ruder nach links oder rechts |
| `↑` oder `W` | Segel setzen (eingeholt, halb, voll) |
| `↓` oder `S` | Segel einholen |
| `Q` | Breitseite nach links (Backbord) feuern |
| `E` | Breitseite nach rechts (Steuerbord) feuern |
| Leertaste | Beide Breitseiten feuern |
| `H` | Im Hafenbecken oder in der eigenen Bucht an Land gehen und wieder ablegen. Neben einem beschädigten Schiff: entern. Vor einem Schatzort: das Rätsel beginnen |
| `F` | Fracht und Schatzkarte öffnen und schließen (`K` geht auch) |
| `M` | Große Seekarte mit Preisbuch öffnen und schließen |
| `L` | Logbuch öffnen und schließen |
| `R` | Rangliste öffnen und schließen |
| `1` bis `4` | Signal an die anderen: „Ahoi!“, „Hilfe!“, „Komm her!“, „Danke!“ |
| `Esc` | Auf See: das Menü öffnen und schließen. An Land einen Schritt zurück: Tafel zuklappen, zurück zur Stadt, aufs Schiff. Schließt auch Schatzkarte und Szenenbild |
| `Enter` | Szenenbild schließen, beim Fechten weiter |
| `1` bis `3` | Beim Fechten: eine Antwort wählen |

Ein Schiff dreht sich auch im Stand ein wenig. So kommt man von einer Küste wieder weg.

## Wind

Der Pfeil unter der Seekarte zeigt, wohin der Wind weht. Mit dem Wind im Rücken ist ein Schiff am schnellsten, genau gegen den Wind schafft es nur gut die halbe Fahrt. In der Karibik weht meist der Passat aus Nordost. Im Spiel pendelt der Wind deshalb um diese Richtung.

## Kampf

- Kanonen schießen nur zur Seite. Man muss sich also quer zum Gegner stellen. Jede Seite lädt für sich nach, die Balken unten in der Mitte zeigen es.
- Jedes Schiff hat einen Rumpf (Balken über dem Schiff). Ist er aufgebraucht, sinkt es.
- **Handelsschiffe** (weiße Segel) pendeln zwischen den Häfen und haben Gold und Waren an Bord. Sie greifen nie an. Wer sie beschießt, bekommt eine halbe Minute lang Gegenwehr.
- **Piraten** (schwarze Segel) greifen Spieler auf offener See an. Sie zu versenken bringt Gold.
- **Patrouillen** (Segel in den Farben ihrer Nation: England rot-weiß, Spanien gelb-rot, Frankreich blau) kreuzen vor ihrem Hafen und schießen auf Piraten. Einen Spieler jagen sie nur, wenn sie gesehen haben, wie er ein Handelsschiff oder eine Patrouille beschießt. Dann ist er anderthalb Minuten „gesucht“. Ohne Zeugen passiert nichts.
- **Becken sind sicher:** Im hellen Kreis vor einem Hafen oder einer Bucht wird weder gefeuert noch getroffen. Im Hafen wird das eigene Schiff von selbst repariert.
- **Beute** wird gleichmäßig unter allen Spielern geteilt, die getroffen haben. Ein Rest, der nicht aufgeht, wandert in die Kasse der Pirateninsel.
- **Wer versenkt wird,** verliert die halbe Ladung und ein paar Matrosen, behält sein Gold und taucht nach ein paar Sekunden repariert im nächsten Hafen auf. Danach ist das Schiff kurz geschützt (es erscheint durchscheinend), bis es selbst schießt.
- Spieler können sich gegenseitig nicht treffen. Das lässt sich mit `"pvp": true` in `data/game.json` ändern.

### Schwarzer Pirat

In jeder Taverne steht ein Kartentisch (Schild „Kartentisch“). Gespielt wird wie Schwarzer Peter:

1. Zieh reihum eine Karte aus der Hand deines Nachbarn.
2. Hast du zwei gleiche, legst du sie ab.
3. Wer zuerst keine Karten mehr hat, gewinnt.
4. Wer am Ende auf dem Schwarzen Piraten sitzt, verliert und bekommt einen Bart aus Ruß.

- **Zusammen spielen:** Wer im selben Hafen liegt, setzt sich dazu. Setzt sich jemand hin, erfahren es alle. Auf freien Stühlen sitzen Gäste: Krabben-Karl, Rote Rieke, Smutje Sven und Käpt'n Viola.
- **Einsatz:** nur zum Spaß, 5, 10 oder 20 Gold. Der Verlierer zahlt ihn dem Gewinner, alle anderen behalten ihren. Den Einsatz bestimmt, wer zuerst am Tisch saß.
- **Flunkern:** Ein Klick auf eine eigene Karte schiebt sie heraus, das lockt. „Karten mischen“ mischt die eigene Hand. Schwebt deine Hand über den Karten eines Gastes, schau ihm ins Gesicht: Grinst er, hat er dort vielleicht den Piraten. Auf den höheren Stufen lügt er öfter (Regler „Rätsel und Kartenspiel“).
- Wer mitten in der Runde aufsteht, für den spielt ein Freund zu Ende. Man kann sich auch wieder hinsetzen.

### Entern und Fechten

Ein Computerschiff, das höchstens noch den halben Rumpf hat, lässt sich entern statt versenken: nah heranfahren und `H` drücken. Dann wird an Deck gefochten, mit frechen Sprüchen statt mit schnellen Fingern.

- Der Gegner ruft einen Spott, und drei Antworten stehen zur Wahl. Richtig ist die, die sich reimt. Dann muss er einen Schritt zurück. Reimt es sich nicht, musst du selbst zurück, und der richtige Reim steht zum Nachlesen da. Wer am Ende der Planke steht, fällt ins Wasser.
- Zeitdruck gibt es keinen. Beide Schiffe sind so lange geschützt, die anderen spielen weiter. Erst nach vier Minuten ohne Antwort ist der Kampf vorbei.
- Jeder Spruch mit richtiger Antwort kommt ins **Spruchbuch** (Logbuch, Reiter „Sprüche“). Kommt er noch einmal dran, zählt er doppelt. Es gibt 53 Sprüche. Kaufleute kennen leichte, Offiziere und Admirale schwere, Blackbeard die frechsten.
- Ein Sieg bringt mehr als das Versenken: gut anderthalbmal so viel Gold und doppelt so viele Waren. Das leere Schiff geht ein paar Sekunden danach unter, und die Nation nimmt es nur halb so übel. Für Aufträge, Kapitänsprüfung und Rangliste zählt es wie versenkt.
- Wer verliert, wird nass und bekommt keine Beute. Sonst kostet es nichts. Das andere Schiff fährt weiter, und nach einer Dreiviertelminute darf man es noch einmal entern. Im Schonmodus muss man bei einem falschen Reim nicht einmal zurück.
- Ob ein Kapitän oder eine Kapitänin ficht, steht im Menü unter „Dein Kapitän“.

Die Sprüche und alle Werte stehen in `data/fencing.json`.

### Stimmen

Alle rufen ihre Sprüche laut: Kaufmann, Rotbart, Offizier, Admiral und Blackbeard haben je eine eigene Stimme, dazu der Kapitän und die Kapitänin. Wer die Antwort nicht zu Ende hören will, klickt ins Bild oder drückt die Eingabetaste. Im Menü unter „Ton“ gibt es den Regler „Stimmen“, ganz links bleiben alle still.

Selbst gedichtete Sprüche haben keine Aufnahme. Dann ruft die Stimme etwas wie „Jetzt pass mal auf!“, und der Spruch steht zum Lesen in der Sprechblase.

Auch an Land wird geredet: Der Wirt begrüßt dich in der Taverne, der Gouverneur je nach deinem Ansehen herzlich oder brummig, und Händlerin, Schiffsbauer und Piratenkönig haben ihren Spruch. Im Piratennest liest die Piratenkönigin die „Aufgaben der Bande“ vor, bis die Tafel zugeht. Jede Tafel wird je Landgang nur einmal angesagt.

Signale hören alle mit der Stimme des Kapitäns oder der Kapitänin, die gerade rufen. Wer ficht oder jemandem zuhört, wird nicht unterbrochen.

Auf See meldet sich Blackbeard: wenn er auftaucht, wenn er das Feuer eröffnet, wenn er plündert und wenn sein Schiff untergeht. Gerettete Verwandte begrüßen ihre Retter, und beim großen Fest redet die ganze Familie. Im Stammbaum sagt jeder etwas, der gefunden ist: einfach anklicken.

Bei Sonderaufträgen rufen der fliehende Pirat und der Gefangene herüber. Am Kartentisch reden der Wirt und die Gäste. Bei den Rätseln am Schatzort redet der Papagei, und wer gerettet werden will, ruft nach Hilfe.

Die 510 Aufnahmen liegen in `client/public/assets/stimmen/`. Wer in `data/fencing.json` einen Spruch ändert oder anhängt, erzeugt die fehlenden mit `npx tsx tools/stimmen_erzeugen.mts` (braucht ffmpeg und einen Schlüssel von openrouter.ai, Kosten etwa ein Zehntel Cent je Aufnahme). Ohne Aufnahme bleibt es an der Stelle einfach still.

### Eigene Sprüche dichten

Im Spruchbuch (Logbuch, Reiter „Sprüche“) gibt es den Knopf „Eigenen Spruch dichten“. Ein frecher Spruch und eine Antwort, die sich reimt, mehr braucht es nicht.

- Das Spiel hört zu, ob es sich reimt, und zeigt, wie der Spruch beim Fechten aussieht. Klingt es nicht nach einem Reim, fragt es nach, verbietet aber nichts.
- Der Spruch gilt sofort für die ganze Bande. Alle Gegner benutzen ihn, vom Kaufmann bis Blackbeard: In etwa jeder dritten Runde kommt ein eigener Spruch, und es steht dabei, wer ihn gedichtet hat. In einem Kampf kommt jeder höchstens einmal.
- Die falschen Antworten sucht das Spiel selbst aus.
- Die anderen lesen im Spruchbuch nur den Spott. Die Antwort müssen sie beim Fechten herausfinden.
- Löschen kann einen Spruch, wer ihn gedichtet hat, und der Spielleiter jeden. Der Spielleiter sieht auch alle Antworten.
- Bis zu 200 Sprüche passen hinein. Sie liegen in `save/sprueche.json` und bleiben bei einem neuen Spiel und beim Laden eines alten Stands erhalten.

## Handeln

Vor jedem Hafen liegt ein heller Kreis im Wasser, das Hafenbecken. Wer hineinfährt, kann mit `H` oder einem Klick auf den Hinweis an Land gehen. Die Segel werden dabei eingeholt. Man sieht zuerst das Bild der Stadt. Darin sitzen runde Schilder auf den passenden Stellen. Ein Klick führt weiter:

- **Hafen:** Ein Klick auf das Schild am großen Schiff klappt die Werft auf (Schiffe kaufen und ausbauen), ein Klick auf das Schild am Handelsposten das Kaufen und Verkaufen.
- **Taverne:** Schild „Crew anheuern“ und Schild „Gerüchte“: was man sich erzählt, dazu Kartenteile kaufen und verkaufen.
- **Gouverneur:** Er lässt ausrichten, wenn seine Stadt eine Ware dringend sucht. Geachteten Kapitänen erzählt er Neuigkeiten. Hier sieht man sein Ansehen bei den Nationen, kauft einen Kaperbrief und lässt sich begnadigen.
- **Piratenkönig** (nur auf Tortuga, dort gibt es keinen Gouverneur): die Aufgaben der Bande auf einen Blick. Ein Gesandter stellt dort Kaperbriefe von Frankreich aus.
- **Festung der Piratenbande** (nur auf Tortuga): die gemeinsame Pirateninsel, siehe unten.

Die Tafeln klappen erst nach dem Klick auf. So bleibt das Bild frei, und man öffnet nur, was man gerade braucht. Das Kreuz oben rechts an einer Tafel oder `Esc` klappt sie wieder zu. In der eigenen Bucht geht es genauso: Schild „Gebäude bauen“ bei den Hütten, Schild „Lager“ am Steg.

Neue Kapitäne starten im Hafenbecken von Port Royal.

| Hafen | Gehört in dieser Zeit zu | Lage |
|---|---|---|
| Port Royal | England | Südküste von Jamaika |
| Santiago de Cuba | Spanien | Südküste von Kuba |
| Tortuga | Frankreich | Insel vor der Nordküste von Hispaniola |

Jeder Hafen hat eigene Preise. Billig einkaufen, woanders teurer verkaufen: Welche Fahrt sich lohnt, findet man selbst heraus. Jeder Kapitän beginnt mit 100 Gold, der Laderaum fasst 20 Einheiten. Gold und Ladung sieht nur man selbst.

## Gemeinsame Aufgaben

**Gerüchte: gesuchte und billige Waren.** Mal sucht ein Hafen dringend eine Ware und zahlt dafür fast das Doppelte, mal verkauft einer etwas besonders billig, gut ein Drittel unter dem üblichen Preis. Bis zu vier solche Angebote gibt es zugleich, jedes gilt fünf Minuten. Wo und was, erfährt man in jeder Taverne unter „Gerüchte“. Im Handelsposten steht dann „gesucht!“ oder „billig!“ an der Ware, im Preisbuch der Preis, der gerade gilt. Wer schnell ist, macht ein gutes Geschäft, ganz ohne Kampf. Was eine Stadt dringend sucht, hat sie selbst nicht zu verkaufen: Dort steht „Ausverkauft“.

**Die Schatzkarte.** Eine Karte ist in drei Teile zerrissen:

| Teil | Wie man es bekommt |
|---|---|
| Flaschenpost | Treibt glitzernd im Meer. Einfach hinfahren. In der Taverne hört man, in welcher Richtung von welchem Hafen. Auf der Seekarte erscheint sie als grüner Punkt, sobald man nah genug ist. |
| Taverne | Ein Wirt bietet es an (Schild „Gerüchte“), für 60 Gold. Geachtete Kapitäne zahlen nur 30 (siehe „Ansehen und Kaperbriefe“). |
| Pirat | Hat einer der Piraten an Bord. Wer ihn versenkt, bekommt es. |

- Mit `K` oder dem Knopf unten rechts öffnet man die Schatzkarte. Dort steht, wo jedes Teil gerade ist und wer es hat. Auf den eigenen Teilen steht je ein Hinweis: die Insel, die Küste, ein Rätselspruch zum Ort.
- **Weitergeben:** Liegen zwei Schiffe nah beieinander, kann man dem anderen Kapitän ein Teil geben. **Verkaufen:** in jeder Taverne für 30 Gold, der Wirt bietet es dann anderen an.
- Wer alle drei Teile hat, sieht ein rotes Kreuz auf der Seekarte. Dort liegt einer von 24 Schatzorten an den Küsten der ganzen Karibik (Schädelfels auf Kuba, Maya-Tempel in Yucatán, Feuerberg auf Guadeloupe ...). Nie kommt zweimal hintereinander derselbe dran. Mit dem Schiff davor anhalten und `H` drücken: Dort wartet ein Rätsel (siehe unten).
- **Piratenehre:** Jeder, der ein Teil gefunden, gekauft oder weitergegeben hat, bekommt gleich viel Gold. Wer teilt, verliert also nichts. Nur wer sein Teil verkauft hat, geht leer aus.
- Viele Karten sind ein Hilferuf: Dann wartet am Ort jemand aus der Familie, und zum Dank gibt es Gold für alle Helfer. Je mehr Verwandte noch fehlen, desto öfter. Mehr dazu unter „Die Familie“.
- Nach einer Pause kommt die nächste Karte, mit einem neuen Ort.

**Die Rätsel am Schatzort.** Der Ort bestimmt, was zu tun ist. Der Papagei ist immer dabei.

| Rätsel | Wo | So geht es |
| --- | --- | --- |
| Heiß oder kalt | an Stränden, Steinen, Ankern, Palmen (14 Orte) | Ein Feld anklicken und graben. Der Papagei ruft „Eiskalt!“ bis „Heiß, heiß, heiß!“. Daneben findet man auch mal einen Stiefel oder eine Krabbe. Wer wenige Löcher braucht, bekommt etwas extra |
| Labyrinth | in Höhlen, Tempeln und am Feuerberg (6 Orte) | Mit den Pfeiltasten zur Truhe laufen, oder die Maus dorthin drücken, wo es hingehen soll. In den Sackgassen liegen Münzen |
| Schloss knacken | in Wracks und Hütten (4 Orte) | Den Dietrich mit der Maus drehen, bis es wackelt. Dann die Leertaste oder ein Klick, wenn der Stift im Grünen ist. Nach drei Stiften springt das Schloss auf |

- Bei einem Hilferuf ist niemand vergraben: In Höhlen und Tempeln hat sich der Verwandte verlaufen, überall sonst klemmt das Schloss seiner Hütte.
- Es gibt keinen Zeitdruck und kein Verlieren. Das Schiff ist so lange geschützt. Mit `Esc` oder „Später weiter“ macht man Pause, das Rätsel wartet am Ort. (Startet der Server neu, gibt es dort ein neues.)
- Hängt jemand fest, bietet der Papagei Hilfe an: Er zeigt, wo zu graben ist, legt eine goldene Spur oder hält das Schloss fest.
- Wie knifflig es ist, bestimmt die Stufe des Spielleiters (einzeln: Regler „Rätsel und Kartenspiel“). Im Schonmodus sind Rätsel immer leicht. Auf der höchsten Stufe sagt der Papagei nur noch „wärmer“ und „kälter“, und im Labyrinth leuchtet nur die Fackel.
- Extra-Münzen teilen sich alle Helfer wie den Schatz: Jeder bekommt gleich viel.
- **Zum Ausprobieren** ohne Kartensuche: `npm run probe -- maya_tempel leicht` startet einen zweiten Server auf Port 3001 mit eigenem Spielstand. Dort als „Probe“ anmelden und `H` drücken. `npm run probe` allein zeigt alle Orte.

**Sonderaufträge.** Ab und zu entführen Piraten jemanden, und du kannst helfen:

| Wer bittet dich | Wen du befreist | Lohn |
| --- | --- | --- |
| der Piratenkönig auf Tortuga | jemanden aus deiner Familie, der dir noch fehlt | der Verwandte zieht in deine Bucht, dazu Gold |
| ein Gouverneur | seine Nichte oder seinen Neffen | Gold und 15 Punkte Ansehen |
| eine Händlerin am Handelsposten | ihren Händler | Gold und 6 Stück Ware |

- Auf den Schildern der Stadt steht dann „Sonderauftrag!“. Eine Meldung und die Gerüchte in den Tavernen verraten, in welchem Hafen.
- Das Piratenschiff ist auf den Seekarten ein rotes Kreuz, der goldene Pfeil zeigt hin. Kommst du ihm nahe, flieht es. Es ist immer etwas langsamer als du.
- Schieß es lahm, entere es und gewinne den Fechtkampf. Versenken geht nicht, solange jemand an Bord ist. Verlierst du, versuchst du es einfach noch einmal.
- Wer mitschießt, bekommt gleich viel Gold. Entern darf auch ein anderer Kapitän.
- Im Schonmodus ist das Schiff schon lahm und schießt nicht.
- Ein Sonderauftrag geht zusätzlich zum normalen Auftrag. Zurückgeben kostet nichts (Tafel „Aufträge“).

**Die Schatzflotte.** Ab und zu zieht eine spanische Schatzgaleone mit Geleit über die Karte. Alle bekommen eine Meldung, auf der Seekarte ist die Galeone ein goldener Punkt. Sie kommt von Osten, liegt vor Santiago de Cuba eine Weile vor Anker und segelt dann durch die Windward-Passage nach Norden davon. Je mehr Kapitäne mitspielen, desto stärker ist sie: ein Geleitschiff je Kapitän und ein dickerer Rumpf. Allein ist sie ein harter Brocken. Die Beute teilen sich alle, die getroffen haben, und sie wächst mit der Zahl der Kapitäne.

## Ansehen und Kaperbriefe

Bei jeder Nation hat man ein Ansehen von -100 bis 100. Man sieht es beim Gouverneur.

- **Im Minus** greifen die Patrouillen dieser Nation sofort an. Ins Minus kommt, wer ihre Schiffe versenkt: Handelsschiffe fahren unter der Flagge des Hafens, aus dem sie auslaufen.
- **Ansehen gewinnt,** wer Piraten versenkt (bei allen Nationen, je Pirat 3 Punkte), wer einer Stadt die Ware bringt, die sie dringend sucht, und wer einen Hafen vor Blackbeard rettet (20 Punkte bei der Nation des Hafens). So kommt auch ein Pirat wieder ins Reine, und wer mag, macht Karriere als Piratenjäger.
- **Geachtet** ist man bei einer Nation ab +30. Dann hat man es dort besser:
  - Bessere Preise in allen Häfen der Nation: Kaufen ist bis zu 10 Prozent billiger, Verkaufen bringt bis zu 10 Prozent mehr. Liegen Kauf und Verkauf eng beieinander, treffen sie sich in der Mitte. Sonst könnte man in einem Hafen kaufen und gleich teurer verkaufen.
  - Kommt einem ein Pirat zu nahe, eilt eine Patrouille der Nation zu Hilfe, wenn eine in der Nähe ist.
  - Der Gouverneur (auf Tortuga der Gesandte) hat Neuigkeiten. Dann steht es auf seinem Schild. Er verrät, was bald gesucht oder billig wird und wann die Schatzflotte in See sticht, oder er verschenkt ein Kartenteil. Danach weiß die Nation acht Minuten lang nichts Neues.
  - Ein Kartenteil kostet in ihren Tavernen nur die Hälfte.
- **Patrouillen** jagen jeden, den sie bei einem Angriff auf ein Handelsschiff oder eine Patrouille sehen. Sie schützen ihre eigenen Schiffe und die ihrer Verbündeten immer.
- **Verbündeter** einer Nation ist, wer ihren Kaperbrief hat oder bei ihr mindestens 80 Punkte Ansehen. Bei Verbündeten sehen ihre Patrouillen weg, wenn es ein Schiff ihrer Feinde trifft: Ein englischer Kaperfahrer darf vor den Augen der Engländer spanische und französische Schiffe angreifen, aber keine englischen und keine holländischen.
- **Begnadigung:** Beim Gouverneur der Nation, gegen Gold. Danach steht das Ansehen wieder auf 0. Im Hafenbecken ist man auch mit schlechtem Ansehen sicher.
- **Kaperbrief:** Für 150 Gold beim Gouverneur. Dann zahlt die Nation 25 Gold Prisengeld für jedes versenkte Schiff ihrer Feinde, und das Ansehen bei ihr steigt. Wer Schiffe des Ausstellers angreift, wird von seinen Patrouillen gejagt und verliert den Brief, sobald das Ansehen dort ins Minus fällt.
- **Wer mit wem:** England und Holland stehen gegen Spanien und Frankreich, wie im Spanischen Erbfolgekrieg (1701 bis 1714).

| Kaperbrief von | Gibt es in | Feinde |
|---|---|---|
| England | Port Royal | Spanien und Frankreich |
| Spanien | Santiago de Cuba | England und Holland |
| Frankreich | Tortuga (beim Piratenkönig) | England und Holland |

Die Bündnisse folgen dem Spanischen Erbfolgekrieg (1701 bis 1714). Wer für eine Seite fährt, bekommt keinen Brief der anderen.

## Der böse Pirat

Blackbeard macht die See unsicher. (Den gab es wirklich: Edward Teach, genannt Blackbeard, war von 1716 bis 1718 der gefürchtetste Pirat der Karibik.)

- **Er kommt erst, wenn eure Festung steht:** Solange die Festung der Piratenbande auf Tortuga noch nicht Stufe 1 hat, lässt er sich nicht blicken. Zehn Minuten danach taucht er zum ersten Mal auf.

- **Überfall:** Er nimmt Kurs auf die Bucht eines Kapitäns, der gerade spielt, oder auf einen Hafen. Alle sehen sein Bild und danach oben einen roten Streifen, auf der Seekarte blinkt das Ziel rot, er selbst ist der schwarze Punkt.
- **Abwehren:** Vor dem Ziel schießt er 60 Sekunden lang. Wer ihn in dieser Zeit versenkt, bekommt Beute und Ruhm, und alle sehen das Siegerbild. Die Türme der Bucht schießen mit, die Patrouille eines Hafens auch.
- **Wenn es nicht klappt:** In einer Bucht nimmt er die Hälfte der Waren aus dem Lager, in einem Hafen bleibt der Handelsposten vier Minuten zu. Gold und Gebäude verliert man nie.
- **Die Mauer hilft:** Jede Stufe gibt 15 Sekunden mehr Zeit und senkt den Verlust deutlich.
- **Er wird stärker:** mit jedem Auftritt und mit jedem weiteren Kapitän im Spiel.
- **Der große Angriff:** Nach drei Überfällen greift er die Pirateninsel an. Die Festung auf Tortuga hält je Ausbaustufe eine Minute länger und schießt zurück. Versenkt ihr ihn dort, habt ihr gewonnen. Fällt die Festung, geht ein Teil des Eingezahlten verloren, und er kommt wieder.

Die **Rangliste** (Taste `R`) zeigt, wer wie viel Ruhm gesammelt hat: Beute, versenkte Piraten, Schätze, gerettete Verwandte, die Schatzgaleone, Siege über Blackbeard, der Ausbau der Bucht und Beiträge zur Pirateninsel.

Nach dem Sieg läuft das Spiel als freies Spiel weiter. Für ein neues Spiel den Spielstand löschen (siehe unten).

## Schiff, Crew und eigene Bucht

**Schiff ausbauen** geht in der Werft jedes Hafens: stärkerer Rumpf, mehr Kanonen, bessere Segel, größerer Laderaum. Bezahlt wird mit Gold und Waren aus dem Laderaum (Holz, Tuch, Kanonen). Die erste Stufe baut jede Werft. Für höhere Stufen braucht man eine eigene Werft in seiner Bucht.

**Größere Schiffe** gibt es ebenfalls in der Werft. Ausbau, Crew und Ladung ziehen aufs neue Schiff um.

| Schiff | Rumpf | Kanonen je Seite | Laderaum | Crew | Braucht |
|---|---|---|---|---|---|
| Schaluppe | 100 | 3 | 20 | 10 | nichts, damit fängt jeder an |
| Brigg | 150 | 4 | 30 | 14 | Werft Stufe 2 in der eigenen Bucht |
| Fregatte | 220 | 5 | 40 | 20 | Werft Stufe 3 in der eigenen Bucht |

Größere Schiffe sind etwas langsamer und wenden träger.

**Crew** heuert man in der Taverne jedes Hafens an. Mit voller Crew laden die Kanonen am schnellsten nach, mit halber Crew dauert es anderthalbmal so lange.

**Die eigene Bucht:** Jeder Kapitän bekommt beim ersten Anmelden eine Bucht. Auf der Seekarte ist sie ein gelbes Viereck, im Meer ein gelber Kreis. Dort geht man mit `H` an Land und baut:

| Gebäude | Stufen | Wirkung |
|---|---|---|
| Haupthaus | 3 | Muss als Erstes stehen. Kein anderes Gebäude kann höher ausgebaut sein als das Haupthaus. |
| Steg | 2 | Repariert das Schiff in der Bucht. Der steinerne Kai der zweiten Stufe repariert doppelt so schnell. |
| Lagerhaus | 3 | Bewahrt Waren sicher auf. Was im Lager liegt, geht beim Versenken nicht verloren. |
| Werft | 3 | Stufe 1: Schiffsausbau bis Stufe 2. Stufe 2: Brigg und Ausbau bis Stufe 3. Stufe 3: Fregatte. |
| Taverne | 3 | Platz für mehr Crew. |
| Turm | 3 | Schießt auf Piraten in der Nähe. Die Beute bekommt der Besitzer der Bucht. |
| Mauer | 3 | Holz, Stein, Eisen. Schützt die Bucht beim großen Angriff. Der kommt erst später im Spiel. |

Was gebaut ist, sieht man auch auf der Seekarte: Haupthaus, Turm, Mauer, Steg und die Flagge des Besitzers.

Die Buchten liegen an echten Orten: Bluefields Bay (Jamaika), Bucht von Guantánamo (Kuba), Île de la Gonâve, Île-à-Vache und Bucht von Samaná (Hispaniola) und Great Inagua (Bahamas).

**Die Pirateninsel** ist Tortuga. In der Festung zahlen alle gemeinsam Gold, Holz und Kanonen ein. Ist genug beisammen, wächst die Festung um eine Stufe: Palisade, Steinfestung, Große Festung. Auf der Karte wächst sie mit. Jeder sieht, wer wie viel beigetragen hat. Ihre Schutzwirkung kommt später mit dem bösen Piraten.

## Ton und Musik

Geräusche sind immer dabei: Kanonen, Treffer, die Schiffsglocke bei Gefahr, Münzen und Klicks. Was weiter weg passiert, klingt leiser. Musik, Geräusche, Meer und Stimmen haben je einen eigenen Regler, jeder Kapitän stellt sie an seinem Rechner ein. Im Menü (Steuerrad unten rechts, Bereich „Ton“) schaltet jeder an seinem Rechner den Ton aus und wieder an. Dort lässt sich auch der Ton beim Zuklappen eines Fensters aussuchen: fünf zur Wahl oder gar keiner.

Welches Geräusch wann erklingt (Dateien in `client/public/assets/sounds/`):

| Geräusch | Wann |
| --- | --- |
| `kanone_1` bis `_3` | bei jedem Schuss, zufällig eine, mit leicht wechselnder Tonhöhe |
| `schiff_versenkt_1` bis `_3` | wenn ein Schiff sinkt, zufällig eine |
| `piratenkoenig_besiegt_1`, `_2` | wenn Blackbeards Schiff sinkt, bei allen gleich laut |
| `schatzgaleone_besiegt` | wenn die Schatzgaleone sinkt, bei allen gleich laut |
| `schatz_gefunden` | mit dem Bild zum gehobenen Schatz, bei allen Beteiligten |
| `verwandter_gefunden` | mit dem Bild zum geretteten Verwandten, bei allen Beteiligten |
| `krake_1`, `_2` | wenn die Krake auftaucht, je näher, desto lauter |
| `strudel_loop_1`, `_2` | Endlosschleife am Strudel, im Wechsel. Je näher das Schiff, desto lauter |
| `meer_loop`, `fahrt_loop` | Endlosschleifen auf See: ruhiges Wasser, solange das Schiff steht, Rauschen am Rumpf in voller Fahrt, dazwischen weich gemischt. Still an Land und im Sturm, leise beim Fechten |
| `holz_1` bis `_3` | wenn das eigene Schiff wendet, sonst alle halbe bis ganze Minute |
| `segel_1` bis `_3` | beim Segelsetzen und Segeleinholen und bei einer weiten Wende |
| `treibgut_1` bis `_3` | wenn jemand in der Nähe Treibgut auffischt, zufällig eine |
| `delfine_1` | wenn Delfine das Schiff begleiten, alle zehn Sekunden wieder |
| `wal_1`, `_2` | wenn in der Nähe ein Wal auftaucht |
| `geisterschiff_1`, `_2` | wenn in der Nähe das Geisterschiff auftaucht |
| `marktschiff` | wenn man dem Marktschiff näher kommt |
| `schiffbruechige_1`, `_2` und `schiffbruechiger_1`, `_2` | Rufe vom Floß, von einer Frau oder einem Mann, alle neun Sekunden, bis jemand hilft |
| `schaufel_1`, `_2`, `schritt_1`, `_2`, `papagei_1`, `_2` | bei den Rätseln am Schatzort: Graben, Schritte im Labyrinth, der Papagei |
| `schloss_ruettelt`, `stift_klick_1`, `_2`, `stift_faellt`, `schloss_auf`, `tuer_auf` | beim Schlossknacken |
| `hoehle_loop` | Endlosschleife im Labyrinth |
| `karten_mischen`, `karte_ziehen_1`, `_2`, `karte_ablegen`, `taverne_lacht_1`, `taverne_jubelt_1` | am Kartentisch |
| `sturm_loop_1`, `_2` | Endlosschleife, solange auf See ein Sturm tobt |
| `wettrennen_start` | beim Start der Wettfahrt, bei allen, die mitfahren |
| `auftrag_erfuellt_1` bis `_3` | wenn ein Auftrag oder die große Lieferung geschafft ist |
| `hafen_einfahrt` | wenn das eigene Schiff in ein Hafenbecken einläuft, höchstens alle 20 Sekunden |
| `menue_seekarte`, `menue_logbuch`, `menue_fracht`, `menue_einstellungen` | beim Öffnen des Fensters, per Symbol oder Taste |
| `stadt_loop_1`, `_2` | Endlosschleife in der Ansicht der Stadt |
| `hafen_loop_1`, `_2` | Endlosschleife im Hafen und in der Werft |
| `taverne_loop` | Endlosschleife in der Taverne und beim Empfang im Piratennest |
| `gouverneur_loop` | Endlosschleife beim Gouverneur |

Die Schleifen laufen leise unter der Musik und blenden beim Wechsel des Ortes weich über, es läuft immer nur eine. Bei den vier gemeinsamen Ereignissen (Blackbeard, Schatzgaleone, Schatz, Verwandter) und bei Krake, Wal, Geisterschiff und Startschuss tritt die Musik kurz zurück. Lautstärken und Zuordnung stehen in `client/src/sound.ts`.

Die Musik wechselt mit dem Anlass: offene See, Hafen, Taverne, eigene Bucht, Kampf, Blackbeard unterwegs, Überfall. Sie stammt von AlkaKrab und liegt nicht im Repository, weil ihre Lizenz die Weitergabe der Dateien nicht erlaubt. So kommt sie ins Spiel:

1. Das [Free Pirate Game Music Pack](https://alkakrab.itch.io/free-pirate-game-music-pack) herunterladen.
2. Die Dateien `Pirate_1.mp3` bis `Pirate_8.mp3` auf dem Server in den Ordner `musik/` legen.
3. Den Server neu starten. In der Ausgabe steht dann „Musik: 8 Stücke gefunden."

Ohne die Dateien läuft das Spiel genauso, nur ohne Musik. Welches Stück zu welchem Anlass spielt, steht in `data/music.json`. Anderer Ordner: `MUSIK_DIR=/pfad npm start`.

## Das Menü

Das Steuerrad unten rechts oder die Taste `Esc` öffnet das Menü. Es hat sechs Bereiche.

**Anzeige und Ton** gilt nur für den eigenen Rechner, jeder stellt es für sich ein:

- Lautstärke für Musik und Geräusche
- große Schrift, Meldungen bleiben länger stehen, Tastenhilfe, weniger Effekte für ältere Rechner
- Szenenbilder: immer, nur beim ersten Mal oder nie. Wer sie abwählt, bekommt den Text als kurze Meldung.

**Mein Schiff** gehört zum eigenen Kapitän und gilt auf jedem Rechner, auch nach „Neues Spiel":

- Schiffsname, höchstens 18 Zeichen. Der Würfel schlägt einen vor.
- Segelfarbe: vier zur Wahl. Zwei Kapitäne dürfen dieselbe Farbe haben, es steht dabei, wer sie schon fährt.
- Flagge zum Selberbauen: Tuchfarbe, Muster mit zweiter Farbe und ein Zeichen, hell oder dunkel. „Überrasch mich!" würfelt eine aus. Sie weht am Schiff, an der eigenen Bucht und an den eigenen Verstecken und steht in der Rangliste.

**Statistik** zeigt Zahlen zur ganzen Bande und zu jedem Kapitän: Spielzeit, gesegelte Strecke, Kugeln und Treffer, versenkte Schiffe, Schätze, Gewinn aus dem Handel, und auch, wie oft jemand versenkt wurde oder auf Grund lief.

Die anderen drei Bereiche darf jeder ansehen. Ändern kann nur der **Spielleiter**, also wer die vierstellige Spielleiter-Zahl kennt:

- **Schwierigkeit:** drei Stufen (Leichtmatrose, Seebär, Piratenschreck) und dazu einzelne Regler: wie viele Piraten und Patrouillen unterwegs sind, wie hart Gegner treffen, wie viel beim Versenken verloren geht, wie viel Blackbeard aushält und wie oft er kommt. Dazu zwei Schalter: Blackbeard an oder aus, Kämpfe unter Kapitänen an oder aus.
- **Schonmodus** für die jüngsten Kapitäne: Ihr Schiff nimmt gar keinen Schaden und kann nicht sinken. Patrouillen und Handelsschiffe lassen sie in Ruhe, was sie auch anstellen. Piraten greifen weiter an, zum Üben, richten aber nichts aus. So können Kinder und Erwachsene im selben Meer spielen.
- **Neues Spiel:** entweder alles neu, mit wählbarem Startgold, Startschiff und Länge der Kampagne. Oder eine neue Kampagne, bei der die Kapitäne alles behalten und Blackbeard stärker zurückkommt.
- **Spielstände:** bis zu zehn feste Stände mit Namen sichern, laden und löschen. Laden ersetzt das Spiel für alle.

Bevor ein neues Spiel beginnt oder ein Stand geladen wird, sichert der Server den laufenden Stand von selbst. Die letzten drei dieser Sicherungen stehen mit in der Liste.

### Die Spielleiter-Zahl

Der Server würfelt sie beim ersten Start und zeigt sie bei jedem Start an:

```
  Spielleiter-Zahl: 4821  (für das Einstellungsmenü im Spiel, steht in …/save/spielleiter.txt)
```

- Eine andere Zahl: in die Datei `save/spielleiter.txt` schreiben (genau vier Ziffern) und den Server neu starten. Oder für einen Start: `SPIELLEITER=4711 npm start`.
- Im Spiel gibt man sie einmal je Rechner ein. Der Browser merkt sie sich, bis man im Menü auf „Abmelden“ klickt.
- Nach acht falschen Versuchen nimmt der Server fünf Minuten lang keine Zahl an.

## Ereignisse auf See

Rund um die Kapitäne, die gerade fahren, ist auf dem offenen Meer etwas los:

- **Treibgut:** Kisten und Fässer. Wer darüberfährt, fischt sie auf. In Fässern ist Gold, in Kisten sind Waren. Ist der Laderaum voll, gibt es auch für die Kiste Gold.
- **Haie:** Wo sie kreisen, schwimmt doppelt so viel Beute. Dem Schiff tun sie nichts.
- **Strudel:** Er zieht Schiffe an und wirbelt sie herum. Mit vollen Segeln kommt man heraus. Wer in die Mitte gerät, wird mit einem kleinen Schaden hinausgeschleudert.
- **Krake:** Sie kommt selten, folgt einem Schiff langsam und hält es fest. Sechs Treffer vertreiben sie, dann gibt es Gold. Die anderen sehen auf den Seekarten, wer Hilfe braucht. Wer mitschießt, bekommt gleich viel.

Weder Strudel noch Krake versenken ein Schiff: Ab einem Drittel Rumpf ist Schluss. Zu Kapitänen im Schonmodus kommt die Krake gar nicht, und der Strudel schadet ihnen nicht. In Häfen und Buchten passiert nichts. Im Menü stellt der Spielleiter unter „Gefahren auf See“ ein, wie oft Strudel und Krake kommen, oder schaltet sie ab.

![Eine Krake hält ein Schiff fest](docs/krake.png)

Die Werte stehen in `data/events.json` unter `sea`.

### Begegnungen ohne Gefahr

Etwa alle zwei Minuten auf Fahrt begegnet einem Kapitän etwas Schönes oder Seltsames:

- **Schiffbrüchige:** Jemand winkt von einem Floß, mal eine Frau, mal ein Mann. Fahr hin, nimm ihn an Bord und bring ihn in einen Hafen, egal welchen. Zum Dank gibt es Gold, und mancher bleibt als Matrose. Es passt immer nur ein Gast an Bord.
- **Delfine:** Wer in ihre Nähe fährt, den begleiten sie eine halbe Minute. So lange fährt das Schiff ein Viertel schneller.
- **Wal:** Er taucht auf und bläst. Wer ihm mit etwas Abstand zusieht, bekommt einen Eintrag ins Logbuch, und das Menü zählt die Wale mit. Wer zu nah heranfährt, verscheucht ihn.
- **Marktschiff:** Ein Händler verkauft mitten auf See eine Ware, billiger als in jedem Hafen. Kaufen mit der Taste H oder mit den Knöpfen unten.
- **Geisterschiff:** Es tut niemandem etwas. Wer ihm folgt, bis es im Nebel verschwindet, findet Treibgut.

Dazu kommt das **Wetter**: Bei Flaute werden alle Schiffe langsamer. Bei Sturm geht es mit dem Wind im Rücken sehr schnell und gegen ihn kaum voran. Schaden macht beides nicht. Der Regler „Gefahren auf See“ gilt auch hier: Auf 0 gibt es weder Flaute noch Sturm.

Die Werte stehen in `data/events.json` unter `encounters` und `weather`.

## Aufträge

Beim Gouverneur und beim Piratenkönig hängt ein Schild „Aufträge“. In jedem Hafen gibt es drei zur Auswahl, einen davon kann man annehmen. Zeitdruck gibt es keinen, und Zurückgeben kostet nichts.

| Auftrag | Was zu tun ist |
| --- | --- |
| Eilige Lieferung | Eine Ware kaufen und in einen bestimmten Hafen bringen |
| Flaschenpost | Einen Brief in einen anderen Hafen bringen, ganz ohne Gold und Ladung |
| Entdecker | Drei Häfen besuchen, in denen man noch nie war |
| Treibgut sammeln | Fünf Kisten oder Fässer auffischen |
| Piratenjagd | Zwei Piratenschiffe versenken |
| Geleitschutz | Ein Handelsschiff sicher in einen anderen Hafen bringen. Es wartet, wenn man zu weit weg ist, und unterwegs kommen Räuber |
| Krakenjäger | Eine Krake vertreiben, gern zusammen |

Abgeben muss man nichts von Hand: Wer mit der Ware oder dem Brief im richtigen Hafen liegt, hat geliefert. Gouverneure zahlen Gold und geben Ansehen bei ihrer Nation. Der Piratenkönig gibt kein Ansehen, zahlt dafür ein Viertel mehr. Kapitäne im Schonmodus bekommen nur die vier friedlichen Aufträge.

Wohin es geht, zeigen ein goldener Pfeil am eigenen Schiff und ein goldener Ring auf den Seekarten. Der laufende Auftrag steht im Buch unter „Status“.

Zwei Dinge gibt es für alle zusammen:

- **Große Lieferung:** Alle zwanzig Minuten trifft ein Sturm eine Stadt, zum ersten Mal nach zehn. Dann sammeln alle gemeinsam und geben die Ware dort beim Gouverneur ab. Jeder, der etwas gebracht hat, bekommt gleich viel. Reicht die Zeit nicht, bezahlt die Stadt trotzdem jedem seine Waren.
- **Wettfahrt:** Jeder kann im Hafen dazu rufen. Alle haben eine Minute, um in diesen Hafen zu kommen. Wer beim Start im Hafenbecken liegt, fährt mit, und wer zuerst im Ziel ist, gewinnt. Wer allein spielt, fährt gegen die Zeit. Danach ist vier Minuten Pause.

Die Werte stehen in `data/contracts.json`.

## Die Familie

Jeder Kapitän hat sechs verschollene Verwandte. Wer gefunden ist, zieht in die Bucht des Kapitäns und hilft dort dauerhaft:

| Verwandter | Vorteil |
| --- | --- |
| Großvater, der Schiffszimmermann | Reparatur in der Bucht doppelt so schnell |
| Großmutter, die Händlerin | 10 Lagerplätze mehr (braucht ein Lagerhaus) |
| Onkel, der Wirt | Platz für 2 Matrosen mehr |
| Tante, die Bäuerin | 1 Zucker alle 5 Minuten ins Lager, solange der Kapitän spielt und Platz ist |
| Schwester, die Segelmacherin | Schiff 5 % schneller |
| Bruder, der Kanonier | Kanonen laden 10 % schneller |

- Gefunden wird über die Schatzkarte: Am Ort eines Hilferufs wartet immer jemand, der dem ankommenden Kapitän noch fehlt.
- Wer schon alle hat, findet einen Verwandten eines anderen Kapitäns, zuerst von einem Helfer an dieser Karte. Der andere bekommt ihn gutgeschrieben, auch wenn er gerade nicht spielt.
- Wie oft eine Karte ein Hilferuf ist, hängt davon ab, wie viele Verwandte noch fehlen: bei sechs 80 %, bei fünf 70 %, bei vier 60 %, bei drei 50 %, bei zwei oder einem 35 %. Am Anfang füllt sich der Stammbaum schnell, für die letzten braucht es Ausdauer.
- Die Karte ist für alle gemeinsam. Es zählt der Kapitän, dem unter den gerade Spielenden am meisten fehlt.
- Fehlt niemandem mehr jemand, führen alle Karten zu Schätzen.
- Jeder Verwandte hat sein eigenes Bild, wie er am Strand auf Rettung wartet.
- Ist die Familie eines Kapitäns vollständig, gibt es für ihn ein Fest in der Bucht: ein Szenenbild, einmal je Kapitän. In der Mitte steht eine Kapitänin oder ein Kapitän, je nachdem, was der Spieler im Menü unter „Dein Kapitän“ gewählt hat. Die Wahl gehört zum Kapitän und steht im Spielstand.

Der **Stammbaum** ist der Reiter „Familie“ im Buch. Leere Porträts zeigen, wer noch fehlt und was er bringen würde. Über die Knöpfe oben sieht man auch die Familien der anderen. In der eigenen Bucht führt das Schild „Familie“ zum selben Fenster.

![Der Stammbaum einer Familie, in der noch vier fehlen](docs/stammbaum.png)

![Das Fest der wieder vereinten Familie](docs/familienfest.png)

Die Werte stehen in `data/events.json` unter `hunt.relatives` und `hunt.familyChances`.

## Symbole am Bildrand und Signale

Unten rechts stehen vier Bilder, von oben nach unten:

| Bild | Öffnet | Taste |
| --- | --- | --- |
| Kompass | Seekarte und Preisbuch | `M` |
| Buch | Rangliste, Logbuch, Status und Familie, vier Reiter in einem Fenster | `R` und `L` |
| Schatztruhe | Fracht und Schatzkarte | `F` |
| Steuerrad | Einstellungen | `Esc` |

In der linken unteren Ecke stehen vier **Signale** an die anderen Kapitäne: „Ahoi!“, „Hilfe!“, „Komm her!“ und „Danke!“. Ein Klick oder die Tasten `1` bis `4` genügen, tippen muss niemand. Alle bekommen eine Meldung, über dem Schiff steht eine Sprechblase, und auf beiden Seekarten blinkt ein Ring an der Stelle, auf der großen mit Ausrufezeichen. Bei „Hilfe!“ läutet die Glocke. Zwischen zwei Signalen liegen zwei Sekunden Pause.

Der Reiter **Status** im Buch zeigt Gold, Laderaum, Crew, Rumpf, Segel und Fahrt. Auf See steht davon nichts mehr im Bild: links ist Platz für die Signale, rechts für die Symbole, oben für die Kapitäne und die Seekarte. Wie es dem Schiff geht, zeigt weiter der Balken über ihm.

![Signale links unten, Symbole rechts unten, die kleine Seekarte im Seilrahmen, ein Hinweis auf dem Banner](docs/signale.png)

Fenster mit Text haben einen Rahmen aus Pergament, Bilder von Hafen, Bucht und Ereignissen hängen in einem Holzrahmen:

![Der Status im Buch](docs/status.png)

![Die Hafenansicht im Holzrahmen](docs/hafen-rahmen.png)

## Fracht

Die Schatztruhe unten rechts (Taste `F`) zeigt auf einen Blick, was an Bord ist: Gold, Crew, jede Ware mit ihrer Menge und das Lager der eigenen Bucht. So sieht man vor dem Bauen, ob Holz und Kanonen reichen. Darunter steht die Schatzkarte.

![Das Fracht-Fenster](docs/fracht.png)

## Hilfen für junge Kapitäne

- **Kapitänsprüfung:** Wer neu ist, sieht links eine kleine Tafel mit fünf Aufgaben: in See stechen, eine Ware kaufen, sie in einem anderen Hafen verkaufen, das Haupthaus bauen, einen Piraten versenken. Die nächste Aufgabe ist erklärt, für jede gibt es etwas Gold, für alle zusammen noch einmal 50. Ein Klick auf die Überschrift klappt die Tafel zu. Die Reihenfolge ist frei.
- **Große Seekarte** (Taste `M`): die ganze Karibik mit den Namen der Inseln, Meere und Häfen, der eigenen Bucht, den Verstecken, den Schatzorten und allen Kapitänen. Blackbeard und sein Ziel sind zu sehen, solange er auf See ist.
- **Karte zum Ausdrucken:** Unter der großen Seekarte öffnet ein Link das Plakat [`piratenkarte_a3.pdf`](client/public/druck/piratenkarte_a3.pdf), DIN A3 quer. Darauf sind alle Häfen, Inseln, Verstecke und Schatzorte, die Kapitänsprüfung zum Abhaken, die Tasten und Platz für Namen, Schiffe und selbst gemalte Flaggen. Die Schatzorte sind nur Kreuze: Ihre Namen tragen die Kapitäne selbst ein. Beim Drucken „An Seite anpassen" wählen, auf A4 geht es damit auch.
- **Preisbuch:** Es steht unter der Seekarte und merkt sich die Preise aller Häfen, in denen man schon war. Der billigste Einkauf ist grün, der beste Verkauf gelb. Am Handelsposten steht bei jeder Ware, wo sie billiger ist oder mehr bringt. Häfen, die man noch nicht kennt, kommen im Preisbuch nicht vor: Entdecken lohnt sich.
- **Logbuch** (Taste `L` oder das Buch unten rechts, das auch die Rangliste zeigt): alle Meldungen zum Nachlesen, die neueste oben. Auch was auf einem Szenenbild stand, findet sich dort. Nach dem Neuladen der Seite beginnt es von vorn.
- **Kanonen:** Neben dem eigenen Schiff sitzt an jeder Seite ein Punkt. Grün heißt: Diese Breitseite ist geladen. Nach dem Schuss füllt er sich rot wie eine Uhr. Die Balken am unteren Rand zeigen dasselbe.

Die Belohnungen der Prüfung stehen in `data/game.json` unter `exam`. Fehlt der Abschnitt, gibt es keine Prüfung.

## Verstecke

Die Heimatbuchten der Kapitäne liegen beieinander, rund um Jamaika, Kuba und Hispaniola. Damit man auch weit weg von zu Hause einen sicheren Ort hat, gibt es in der ganzen Karibik 18 Verstecke, zwei bis drei in jeder Gegend.

- Ein freies Versteck erkennt man am Signalfeuer und am orangen Kreis im Wasser.
- Beanspruchen kann es, wer in seiner Bucht ein Haupthaus der Stufe 2 hat: ins Becken fahren und `H` drücken. Es kostet 150 Gold und 10 Holz.
- Mit Haupthaus Stufe 2 darf man ein Versteck haben, mit Stufe 3 zwei.
- Ein beanspruchtes Versteck ist für alle Kapitäne ein sicherer Ort, wie ein Hafenbecken. Das Schiff des Besitzers wird dort repariert.
- Wird das eigene Schiff versenkt, taucht es im nächsten Hafen oder im nächsten eigenen Versteck wieder auf.

Die Werte stehen in `data/game.json` unter `hideouts`, die Orte in `data/world.json`.

## Aussteigen und wieder einsteigen

- Wer das Fenster schließt oder die Verbindung verliert, verschwindet vom Meer. Schiff und Position merkt sich der Server.
- Mit demselben Namen bekommt man sein Schiff an derselben Stelle zurück, auch von einem anderen PC aus.
- Reißt nur kurz die Verbindung ab, verbindet sich die Seite von selbst wieder.
- Auch nach einem Neustart des Servers sind Schiff, Position, Gold und Ladung noch da.
- Öffnet man denselben Namen im selben Browser ein zweites Mal, übernimmt das neue Fenster das Schiff.

## Spielstand

- Der Server speichert alle 30 Sekunden und beim Beenden mit `Strg+C` in die Datei `save/spielstand.json`.
- Sichern: die Datei kopieren, während der Server aus ist.
- Neues Spiel beginnen: Server beenden, die Datei löschen, Server starten.
- Ist die Datei beschädigt, legt der Server sie unter einem Namen mit `kaputt` zur Seite und beginnt ein neues Spiel.
- Anderer Speicherort: `SAVE_FILE=/pfad/spielstand.json npm start`
- Die festen Spielstände aus dem Menü liegen daneben im Ordner `save/staende/`, die Spielleiter-Zahl in `save/spielleiter.txt`. Wer den Ordner `save/` sichert, hat alles.
- Im Spielstand stehen die Kapitäne mit Schiff, Gold, Ladung, Bucht, Ansehen, Kaperbriefen und Taten, die Pirateninsel, die laufende Schatzkarte und wie weit der böse Pirat ist. Gesuchte Waren und die Schatzflotte beginnen nach einem Neustart von vorn.

## Einstellen

Spielwerte stehen in `data/` und nicht im Code. Nach einer Änderung den Server neu starten.

| Datei | Inhalt |
|---|---|
| `data/game.json` | Port, Höchstzahl der Spieler (`maxPlayers`, zurzeit 4), Startgold, Reichweite zum Handeln, Abstand der Speicherungen, Kampf unter Spielern (`pvp`), Kampfwerte (`combat`), Wind (`wind`), Crew (`crew`), Wirkung der Gebäude (`bay`) |
| `data/ships.json` | Geschwindigkeit, Wendigkeit, Größe, Laderaum, Rumpf, Kanonen, Nachladezeit und Crew der Schiffe. Schiffe mit `price` gibt es in der Werft zu kaufen. |
| `data/npcs.json` | Computerschiffe: Art, Schiffstyp, Anzahl, Sichtweite, Beute. Mehr Patrouillen (`count`, je Hafen) machen das Kapern schwerer. |
| `data/nations.json` | Wer mit wem im Krieg liegt, Preis für Kaperbrief und Begnadigung, Prisengeld, wie stark sich das Ansehen ändert, und was geachtete Kapitäne davon haben (`respect`) |
| `data/campaign.json` | Der böse Pirat: Name, ab welcher Stufe der Festung er kommt (`fortress.minLevel`), welche Buchten er überfällt (`minWall`, `minTowers`), wann er kommt, wie stark er je Stufe ist, wie lange er schießt, was er plündert, wie lange die Festung hält. Dazu die Gewichte für den Ruhm in der Rangliste |
| `data/settings.json` | Was das Menü zur Auswahl hat: die drei Stufen der Schwierigkeit mit ihren Reglern, der Schonmodus, Startgold und Startschiffe, die Längen der Kampagne |
| `data/music.json` | Welche Musikdatei zu welchem Anlass spielt. Mehrere Dateien wechseln sich ab. |
| `data/puzzles.json` | Rätsel am Schatzort: Größe, Schwierigkeit und Extra-Münzen je Stufe. Welches Rätsel zu welchem Ort gehört, steht in `data/world.json` (`puzzle`, `look`) |
| `data/rescues.json` | Sonderaufträge: wie oft, wie schnell der Pirat flieht, Lohn und Namen der Piraten |
| `data/cards.json` | Schwarzer Pirat: Einsätze, wie schnell die Gäste spielen und wie gut sie je Stufe flunkern |
| `data/fencing.json` | Entern und Fechten: ab wann, wie nah, wie viel Beute, die Gegner und alle Sprüche |
| `data/contracts.json` | Aufträge: wie oft welcher kommt, Mengen und Lohn, Schiffe beim Geleitschutz, große Lieferung und Wettfahrt |
| `data/events.json` | Gemeinsame Aufgaben: wie oft, wie viele zugleich und wie stark eine Ware gesucht (`demand`) oder billig (`bargain`) ist, Preise und Reichweiten rund um die Schatzkarte, Gold im Schatz, Weg, Stärke und Beute der Schatzflotte |
| `data/upgrades.json` | Ausbau fürs Schiff: Wirkung und Kosten je Stufe |
| `data/buildings.json` | Gebäude der Bucht: Kosten je Stufe |
| `data/island.json` | Die Pirateninsel: Hafen, Stufen und was sie kosten |
| `data/goods.json` | Die Waren |
| `data/ports.json` | Häfen: Name, Nation, Flagge der Patrouillen (`flag`), ein Satz Geschichte, Stadtbild (`view`), Gouverneur ja oder nein, Lage und Preise je Ware (`buy` zahlt der Spieler, `sell` bekommt er) |
| `data/world.json` | Die Karte, Startplätze, Buchten, Beschriftungen, die Schatzorte mit ihren Hinweisen (`landmarks`) und die Landschaft (`landscape`: D Dschungel, S Savanne, U Sumpf, T Teich; `features`: Berge) |

Bei einem Fehler in den Dateien sagt der Server beim Start, was nicht stimmt.

### Die Karte

In `world.json` steht unter `rows` die Karte von Nord nach Süd: `#` ist Land, `.` ist Wasser. Ein Zeichen ist ein Block aus 2 × 2 Kacheln (eine Kachel hat 64 Pixel) und entspricht einem Viertelgrad, also rund 28 Kilometern. Alle anderen Angaben (Startplätze, Beschriftungen, Häfen) zählen in Kacheln.

Die Küsten stammen aus den gemeinfreien Daten von [Natural Earth](https://www.naturalearthdata.com). Das Skript `tools/karte_erzeugen.py` überträgt sie ins Raster. Für einen anderen oder größeren Ausschnitt braucht man Python 3 und die beiden Dateien `ne_10m_land.geojson` und `ne_10m_minor_islands.geojson` aus dem [Natural-Earth-Archiv](https://github.com/nvkelso/natural-earth-vector/tree/master/geojson):

```bash
python3 tools/karte_erzeugen.py --west -89 --nord 27 --spalten 124 --zeilen 72 --grad 0.25 ne_10m_land.geojson ne_10m_minor_islands.geojson
```

Mit `--nur-zeigen` wird die Karte nur im Terminal ausgegeben. Nach einem neuen Ausschnitt müssen Startplätze, Beschriftungen und Häfen neu gesetzt werden. Spielstände merken sich, zu welchem Ausschnitt sie gehören: Wächst die Karte, rücken Schiffe und Flaschenposten beim Laden an ihren neuen Platz. Auch Spielstände von der ersten, kleinen Karte (Jamaika, Ostkuba, Hispaniola) laden so weiter.

Gewässer ohne Verbindung zum großen Meer macht das Skript von selbst zu Land: den Pazifik hinter Mittelamerika und den Maracaibo-See. Dort käme kein Schiff wieder heraus.

Abweichungen von der echten Karte: Tortuga liegt weiter nördlich als in Wirklichkeit und ist deutlich größer, damit zwischen der Insel und Hispaniola eine breite Durchfahrt bleibt und die Festung der Piratenbande Platz hat. New Providence (Nassau), Curaçao, Martinique und Barbados sind vergrößert, weil sie sonst durchs Raster fielen oder für Festung und Stadt zu klein wären. Puerto Rico hat im Süden einen Streifen dazubekommen, St. Lucia ist einen Block nach Süden gerückt. Viele kleine Inseln fehlen ganz.

Die Landschaft ist an die echte angelehnt: die Sierra Maestra bei Santiago de Cuba, die Blue Mountains auf Jamaika, die Cordillera Central und der Enriquillo-See auf Hispaniola. Sie ist nur zum Ansehen da und hat keinen Einfluss auf das Spiel. Solche Nachbesserungen stehen in `tools/karte_korrekturen.json`.

## Entwickeln

```bash
npm run dev        # Server und Webseite mit automatischem Neuladen, Seite unter http://localhost:5173
npm test           # Tests für Spielregeln, Nachrichtenprüfung und Server
npm run typecheck  # TypeScript prüfen
npm run test:browser  # spielt das Spiel im Browser durch (siehe unten)
```

`npm run test:browser` startet nacheinander eigene Server auf Port 3100 und spielt Handel, Hafen, Kampf, Bucht, Schatzsuche und Blackbeard im Browser durch. Das dauert etwa eine Viertelstunde. Ein einzelner Durchlauf: `npm run test:browser -- handel`. Dafür muss Playwright mit Chromium installiert sein. Zum Spielen braucht man es nicht.

Aufbau:

```
client/src/    Phaser-Szene, Eingabe, Anzeige, Verbindung zum Server
client/public/ Grafiken (Kenney Pirate Pack, Piratenspiel-Assets, Szenenbilder)
server/src/    Spielregeln, Simulation, Webserver, WebSocket
shared/        Nachrichten zwischen Client und Server
data/          Spielwerte: Schiffe, Karte, Häfen, Waren, Einstellungen
tools/         Skript, das die Karte aus echten Küstenlinien erzeugt
save/          Spielstand (entsteht beim ersten Start, nicht in Git)
tests/         Automatische Tests
```

Der Server entscheidet alles (Positionen, Kollisionen, Handel, Treffer, Beute). Die Browser schicken nur Ruder und Segel und zeigen an, was der Server meldet. Die Regeln dazu stehen in [CLAUDE.md](CLAUDE.md).

## Grafik, Ton und Lizenzen

- Soundeffekte: [elevenlabs.io](https://elevenlabs.io). Die 75 Geräusche des Spiels (Kanonen, Karten, Rätsel, Säbel, Meer, Untergänge, Ereignisse, Fenster, Hintergrund an Land) hat der Projektinhaber dort erzeugt, sie liegen in `client/public/assets/sounds/`.
- Klicks, Treffer, Glocke und Münzen: [Interface Sounds](https://kenney.nl/assets/interface-sounds) und [Impact Sounds](https://kenney.nl/assets/impact-sounds) von Kenney, Lizenz CC0, in `client/public/assets/ton/kenney/`.
- Stimmen: künstlich erzeugt mit Gemini 3.8 Flash TTS über openrouter.ai, in `client/public/assets/stimmen/`. Es sind keine Aufnahmen echter Menschen.
- Musik: [AlkaKrab](https://alkakrab.itch.io/free-pirate-game-music-pack). Nicht im Repository, siehe „Ton und Musik".

- Schiffe, Inseln und Festungen: [Kenney Pirate Pack](https://kenney.nl/assets/pirate-pack) von Kenney Vleugels, Lizenz CC0. Danke, Kenney!
- Küstenlinien: Made with Natural Earth, gemeinfrei.
- Schriften auf der Karte zum Ausdrucken: IM Fell English von Igino Marini und Pirata One von Rodrigo Fuenzalida und Nicolas Massi, beide SIL Open Font License, in `tools/schriften/`.
- Schaluppe, Fregatte, Handelsschiff, Gebäude, Landschaft, Symbole und Effekte: Paket Piratenspiel-Assets vom Projektinhaber, Lizenz CC0, in `client/public/assets/piratenspiel/`.
- Schiffe und Flaggen der vier Nationen: Ergänzungspaket vom Projektinhaber, in `client/public/assets/piratenspiel/nationen/`.
- Startbild und Szenenbilder (Städte, Piratennest, Hafen, Taverne, Gouverneur, Piratenbucht, Piratenkönig, Schatzsuche, Verwandte, Schatzgaleone, Piratenangriff, Steckbrief, Kaperbriefe, Familienfest, die Verwandten am Strand), die Porträts der Familie in `client/public/assets/familie/` und die Symbole in `client/public/assets/symbole/`: vom Projektinhaber bereitgestellt, in `client/public/assets/szenen/`.
- Schiffsdeck, Figuren und Platscher beim Fechten in `client/public/assets/fechten/`: im Auftrag des Projektinhabers mit dem Bildmodell Nano Banana 3 erzeugt, freigestellt mit `tools/figuren_freistellen.py`.
- Bilder der Sonderaufträge (`entfuehrt_…` und `befreit_…` in `client/public/assets/szenen/`): ebenso erzeugt.
- Bilder der Rätsel am Schatzort in `client/public/assets/raetsel/` und des Kartenspiels in `client/public/assets/karten/`: ebenso erzeugt, geschnitten mit `tools/raetselbilder.py`.
- Engine: [Phaser](https://phaser.io) 4, MIT-Lizenz.
- Der eigene Code steht unter der Lizenz in [LICENSE](LICENSE).
