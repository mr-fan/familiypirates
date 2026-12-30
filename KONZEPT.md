# Piratenbande der Karibik

Piratenspiel fürs Heim-LAN. Der Titel stammt vom Startbild.

Grundlage für die Entwicklung mit Claude Code. Punkte mit **[Vorschlag]** sind noch nicht entschieden und dürfen sich beim Ausprobieren ändern.

## 1. Idee

Ein Multiplayer-Piratenspiel für die Familie im Heimnetz, im Geist von Sid Meier's Pirates!, aber keine Kopie. Jeder spielt an seinem eigenen PC einen eigenen Kapitän in derselben Karibik. Mal arbeitet man zusammen, mal gegeneinander.

**Leitplanken**

- Eigener Name, eigene Figuren, eigene Texte. Keine Grafiken, Namen oder Daten aus dem Original.
- 2D, Blick von oben.
- Zielgröße: bis zu 4 Spieler an 4 PCs (zuerst 3, auf 4 erhöht). Die Spielerzahl ist ein Einstellwert, nicht fest im Code. Die Farben der Kapitäne sind Rot, Blau, Gelb und Grün.
- Nur LAN: keine Konten, kein Internetzwang.
- Kindgerecht: Wer versenkt wird, verliert etwas Ladung, aber nie den ganzen Fortschritt.
- Zielgruppe: 8 bis 99 Jahre. Kinder und Erwachsene spielen im selben Meer.

## 2. Spielelemente

### Karte
- Die Karte zeigt die echte Karibik am Anfang des 18. Jahrhunderts: echte Inseln, echte Hafenstädte, echte Namen. Keine Fantasienamen. So lernt man beim Spielen etwas.
- Jeder Hafen nennt die Nation, zu der er in dieser Zeit gehört, und einen kurzen Satz Geschichte. Die Zeit heißt im Spiel „Anfang des 18. Jahrhunderts“ (Entscheidung des Projektinhabers): Dazu passen der Krieg ab 1701 und Blackbeard, der 1716 bis 1718 aktiv war.
- Begonnen wurde mit einem kleinen Ausschnitt: Jamaika, Ostkuba und Hispaniola mit Port Royal (England), Santiago de Cuba (Spanien) und Tortuga (Frankreich).
- Nach Etappe 6 ist die Karte auf die ganze Karibik gewachsen, von Yucatán bis Barbados: fünfzehn Häfen aller vier Nationen, darunter Willemstad auf Curaçao und Oranjestad auf Sint Eustatius für Holland. Trujillo, Oranjestad und Cumaná kamen nach dem Test dazu, weil dort wenig los war. Die Schatzflotte fährt wie die echte von Cartagena über Portobelo nach Havanna und dann durch die Floridastraße hinaus.
- Die Heimatbuchten bleiben beieinander. Für weite Reisen gibt es 18 Verstecke, die man ab Haupthaus Stufe 2 beanspruchen kann. Ein beanspruchtes Versteck ist für alle sicher, repariert das Schiff des Besitzers und nimmt es nach dem Versenken auf.
- Blackbeard überfällt nur Häfen in der Nähe der Kapitäne (die drei nächsten), und eine Flaschenpost treibt nie weiter als etwa 40 Kacheln vom nächsten Hafen. Sonst wäre auf der großen Karte niemand rechtzeitig da.
- Der Knopf unten rechts heißt „Fracht“ und zeigt Laderaum, Lager und Schatzkarte in einem Fenster.
- Die Küsten stammen aus den gemeinfreien Daten von Natural Earth und werden mit `tools/karte_erzeugen.py` ins Raster des Spiels übertragen.

### Segeln und Handeln
- Jeder hat ein eigenes Schiff. Der Wind beeinflusst die Geschwindigkeit.
- Häfen kaufen und verkaufen Waren zu unterschiedlichen Preisen.
- Rohstoffe: Gold, Holz, Kanonen. **[Vorschlag]**
- Handelswaren in Etappe 2: Zucker, Tabak, Tuch, Holz, Kanonen. Gold ist das Zahlungsmittel. **[Vorschlag]**

### Hafenansicht
Wer in einem Hafen anlegt, sieht zuerst ein Bild der Stadt, passend zur Nation (englisch, spanisch, französisch, holländisch) oder ein Piratennest wie Tortuga. Von dort geht es in drei Bereiche. Was wann Inhalt bekommt:

| Bereich | Inhalt | Etappe |
|---|---|---|
| Startbild | Titelbild bei der Namenseingabe | 3 (gebaut) |
| Stadtbild je Nation | Überblick beim Anlegen, mit Nation und einem Satz Geschichte | 3 (gebaut) |
| Hafen | Handelsposten: Waren kaufen und verkaufen | 2 und 3 (gebaut) |
| Hafen | Werft: Schiff ausbauen | 4 (gebaut) |
| Taverne | Crew anheuern | 4 (gebaut) |
| Piratennest | Festung der Piratenbande: gemeinsam einzahlen | 4 (gebaut) |
| Taverne | Gerüchte, Kartenteile kaufen und verkaufen | 5 (gebaut) |
| Empfang beim Gouverneur | Der Gouverneur lässt ausrichten, welche Ware seine Stadt gerade sucht | 5 (gebaut) |
| Piratenkönig und Piratenkönigin | Im Piratennest statt des Gouverneurs: die Aufgaben der Bande (Schatzkarte, Schatzflotte, Festung) | 5 (gebaut) |
| Empfang beim Gouverneur | Ansehen bei den Nationen, Kaperbrief, Begnadigung | 6 (gebaut) |
| Piratenkönig und Piratenkönigin | Im Piratennest stellt ein Gesandter Kaperbriefe von Frankreich aus | 6 (gebaut) |
| Empfang beim Gouverneur | Eigene Aufträge über den Kaperbrief hinaus | gebaut |

In jedem Bild sitzen Schilder auf den passenden Stellen (z. B. Werft am großen Schiff, Handel am Handelsposten). Die Tafeln mit den Formularen klappen erst nach einem Klick auf das Schild auf, damit die Bilder nicht verdeckt sind und man nur öffnet, was man braucht. Das gilt auch für die eigene Bucht (Gebäude bauen, Lager).

Ein Piratennest hat keinen Gouverneur. Dort empfangen Piratenkönig und Piratenkönigin.

**Bilder für Ereignisse**, seit Etappe 5 eingebaut:

| Bild | Ereignis |
|---|---|
| `schatzsuche.jpg` | Schatz gefunden |
| `verwandte_frau.jpg`, `verwandter_mann.jpg` | Verschollene Verwandte gefunden (zwei Fassungen: Frau und Mann) |

### Gerüchte und wechselnde Preise **[Vorschlag]**
- Preise bleiben nicht fest, sondern wechseln mit der Zeit.
- Ab und zu wird in einem Hafen eine bestimmte Ware gerade gesucht. Wer sie hinbringt, verdient gut. So entstehen kleine Handelsaufträge mit Gewinn, ganz ohne Entern.
- Davon erfährt man passend zur Zeit: als Gerücht in der Taverne. Jeder Hafen bekommt dafür ein Tavernenbild.
- Ein Zufallsgenerator bestimmt ganz simpel, ob es gerade ein Gerücht gibt, um welche Ware es geht und in welchem Hafen. Jedes Mal ein wenig anders.

So ist es in Etappe 5 gebaut (alles **[Vorschlag]**, die Werte stehen in `data/events.json`):

- Immer wieder sucht ein zufälliger Hafen eine zufällige Ware. Solange das anhält, zahlt er dafür deutlich mehr (Vorgabe: das 1,8-Fache, fünf Minuten lang). Es wird nur ausgewählt, was sich lohnt: Irgendwo anders gibt es die Ware billiger.
- Davon erfährt man in jeder Taverne unter „Gerüchte“ und beim Gouverneur der Stadt, die sucht. Im Handelsposten steht dann „gesucht!“ an der Ware.
- Die übrigen Preise bleiben fest (Entscheidung des Projektinhabers: Preise schwanken nicht, dafür gibt es mehr Gerüchte).

Danach erweitert, die Werte sind **[Vorschlag]**:

- Je zwei gesuchte und zwei besonders billige Waren zugleich (das 0,6-Fache des Kaufpreises), höchstens ein Angebot je Hafen. Ausgewählt wird weiter nur, was sich lohnt.
- Eine gesuchte Ware ist in der Stadt, die sie sucht, ausverkauft. Vorher konnte man sie dort kaufen, zum selben Preis zurückgeben und so beliebig viel Ansehen sammeln.

### Kampf
- Breitseiten nach links und rechts, mit Nachladezeit.
- Gegner: Handelsschiffe, Patrouillen, Piraten.
- Kampf zwischen Spielern ist zu Beginn einer Partie ein- oder ausschaltbar. **[Vorschlag]** Umgesetzt als Schalter `pvp` in `data/game.json`, Vorgabe: aus.
- Hafenbecken sind sichere Zonen: Dort wird weder gefeuert noch getroffen, und das eigene Schiff wird repariert. **[Vorschlag]**
- Handelsschiffe greifen nie an. Sie wehren sich nur eine Weile gegen den, der sie beschossen hat. (Erkenntnis aus dem Test von Etappe 3.)
- Patrouillen jagen einen Spieler nur, wenn sie seinen Angriff auf ein Handelsschiff oder eine Patrouille in ihrer Sichtweite gesehen haben. Ohne Zeugen bleibt ein Angriff ohne Folgen. (Erkenntnis aus dem Test von Etappe 3.)
- Schwierigkeit: Die Zahl der Patrouillen je Hafen steht in `data/npcs.json` (`count`). Mehr Patrouillen machen das Kapern schwerer.
- **Kaperbriefe und Ansehen:** Jeder Spieler hat bei jeder Nation ein Ansehen. Ist es im Minus, greifen deren Patrouillen sofort an. Ist es im Plus, lassen sie ihn in Ruhe. Kaperbriefe der Nationen bestimmen, wen man angreifen darf, ohne Ansehen zu verlieren.

So ist es in Etappe 6 gebaut (alles **[Vorschlag]**, die Werte stehen in `data/nations.json`):

- Ansehen von -100 bis 100 bei England, Spanien, Frankreich und Holland, zu Beginn 0. Handelsschiffe fahren jetzt unter der Flagge des Hafens, aus dem sie auslaufen.
- Wer ein Schiff einer Nation versenkt, verliert dort Ansehen (Handelsschiff 12, Patrouille 20, Schatzgaleone 30). Im Minus greifen die Patrouillen dieser Nation sofort an. Die Regel aus Etappe 3 gilt weiter: Wer bei einem Angriff gesehen wird, ist für eine Weile gesucht.
- Ansehen gewinnt, wer Piraten versenkt (bei allen Nationen) und wer einer Stadt bringt, was sie dringend sucht. Beim Gouverneur kann man sich gegen Gold begnadigen lassen, dann steht das Ansehen wieder auf 0.
- Kaperbrief: beim Gouverneur für 150 Gold, wenn das Ansehen dort nicht im Minus ist. Die Nation zahlt dann 25 Gold Prisengeld für jedes versenkte Schiff ihrer Feinde, und das Ansehen bei ihr steigt. Bei der Nation des versenkten Schiffs sinkt es trotzdem. Fällt das Ansehen beim Aussteller ins Minus, ist der Brief weg. Wer für eine Nation fährt, bekommt keinen Brief ihrer Feinde.
- Verbündete (nach dem Test der großen Karte ergänzt): Wer den Kaperbrief einer Nation hat oder bei ihr mindestens 80 Punkte Ansehen, ist ihr Verbündeter. Greift er ein Schiff ihrer Feinde an, sehen ihre Patrouillen weg. Vorher jagte jede Patrouille jeden Angreifer, auch den eigenen Kaperfahrer. Eigene Schiffe und die der Verbündeten schützt eine Patrouille weiter gegen jeden.
- Piratenjäger: Jeder versenkte Pirat bringt bei allen Nationen 3 Punkte Ansehen, mit einer Meldung. Wer einen Hafen vor Blackbeard rettet, bekommt bei der Nation des Hafens 20 Punkte dazu. So kommt man auch ohne Begnadigung aus dem Minus.
- Wer mit wem im Krieg liegt, folgt dem Spanischen Erbfolgekrieg (1701 bis 1714): England und Holland gegen Frankreich und Spanien.
- Briefe gibt es in Port Royal (England), Santiago de Cuba (Spanien) und auf Tortuga (Frankreich, dort durch einen Gesandten: Die französischen Gouverneure von Tortuga stellten den Bukanieren im 17. Jahrhundert Kaperbriefe aus). Der holländische Kaperbrief liegt als Bild bereit, bis die Karte einen holländischen Hafen hat.
- Geachtet (nach „Aufträge und Begegnungen“ ergänzt): Ab +30 gibt es in den Häfen der Nation bis zu 10 Prozent bessere Preise, ihre Patrouillen helfen gegen Piraten, die einem zu nahe kommen, ein Kartenteil kostet in ihren Tavernen die Hälfte, und ihre Gouverneure haben alle acht Minuten eine Neuigkeit: ein Angebot, das bald kommt, die Abfahrt der Schatzflotte oder manchmal ein geschenktes Kartenteil. Der Kaperbrief allein zählt dafür nicht.
- Beute von einem versenkten Computerschiff wird gleichmäßig unter allen Spielern geteilt, die getroffen haben. Ein Rest kommt in die Kasse der Pirateninsel („Beutekasse“).
- Wer versenkt wird, verliert die halbe Ladung, behält sein Gold und startet repariert im nächsten Hafen. **[Vorschlag]**

### Entern und Fechten

Entscheidung des Projektinhabers: Fechtkampf an Deck mit lustigen Beleidigungen. Alle Sprüche sind eigene, keine aus anderen Spielen, und es gibt keine Witze über Mütter. Die Zahlen sind **[Vorschlag]** und stehen in `data/fencing.json`:

- Entern lässt sich jedes Computerschiff ab halbem Rumpf, auch die Schatzgaleone und Blackbeard.
- Gewonnen wird mit dem passenden Reim, nicht mit Tempo. Bekannte Sprüche aus dem Spruchbuch zählen doppelt: Wer oft ficht, wird besser.
- Der Sieg bringt 1,6-mal so viel Gold und doppelt so viele Waren wie das Versenken und kostet halb so viel Ansehen. Verlieren kostet nur die Beute.
- Ein geentertes Schiff geht danach unter (Entscheidung des Projektinhabers nach dem ersten Test). Der Lohn fürs Entern sind der Fechtkampf und die größere Beute.
- Eigene Sprüche (Idee und Entscheidung des Projektinhabers): Die Kinder dichten im Spruchbuch, der Spruch gilt sofort für alle, mit dem Namen des Dichters. Der Spielleiter kann jeden löschen.
- Stimmen (Wunsch des Projektinhabers): Gegner und Kapitän rufen ihre Sprüche laut, das hilft Kindern, die noch langsam lesen. Zu selbst gedichteten Sprüchen gibt es eine Floskel.
- Stimmen an Land und bei Signalen (Wunsch des Projektinhabers): Wirt, Gouverneur, Händlerin, Schiffsbauer, Piratenkönig und Piratenkönigin.
- Stimmen für Blackbeard und die Verwandten (Wunsch des Projektinhabers): Er droht und jammert, sie bedanken sich und reden im Stammbaum.
- Noch nicht gebaut: Übungsduell zwischen zwei Kapitänen in der Taverne (zurückgestellt).
- Sonderaufträge (Idee und Entscheidung des Projektinhabers): Piraten haben jemanden entführt. Der Auftrag kommt nicht über Schatzkarten, sondern an Land: beim Piratenkönig (fehlende Verwandte), bei einem Gouverneur (Nichte oder Neffe) und am Handelsposten (der Händler). So lohnt sich der Besuch, und auf See gibt es Verfolgungsjagden. Selten, damit es etwas Besonderes bleibt. Im Schonmodus ist das Schiff schon lahm und schießt nicht. Wie oft, wie schnell und wie viel Lohn, ist **[Vorschlag]** (`data/rescues.json`).

### Schwarzer Pirat (Kartenspiel in den Tavernen)
Wunsch des Projektinhabers: ein einfaches Kartenspiel nach Art von Schwarzer Peter, mit kleinem Einsatz (5, 10 oder 20 Gold, oder nur zum Spaß). Mehrere Kapitäne im selben Hafen spielen zusammen, freie Stühle besetzen Gäste. Das ist die einzige Stelle im Spiel, an der man Gold verlieren kann, und nur freiwillig. Wie gut die Gäste flunkern, ist **[Vorschlag]** (`data/cards.json`).

### Schatzflotte (gemeinsame Aktion)
- Taucht gelegentlich auf und ist für einen allein zu stark. Stärke abhängig davon, wie viele gerade mitspielen. **[Vorschlag]**

So ist es in Etappe 5 gebaut (alles **[Vorschlag]**, die Werte stehen in `data/events.json`):

- Eine Schatzgaleone mit Geleitschiffen unter spanischer Flagge zieht über die Karte: von Osten durchs Karibische Meer, vor Santiago de Cuba liegt sie eine Weile vor Anker, dann durch die Windward-Passage nach Norden. Alle bekommen eine Meldung, in den Tavernen hört man, wo sie zuletzt gesehen wurde, auf der Seekarte ist sie ein goldener Punkt.
- Je Kapitän, der gerade mitspielt, fährt ein Geleitschiff mit (höchstens drei), und der Rumpf der Galeone wird stärker. Die Beute wächst mit, damit für jeden gleich viel bleibt.
- Die Galeone wehrt sich, das Geleit jagt jeden, der sie beschießt. Vor Santiago liegt sie im sicheren Hafenbecken: Dort kann man sich sammeln und ihr danach auflauern.
- Erreicht sie das Ende ihres Wegs, ist sie entkommen. Nach einer Pause kommt die nächste.
- **Piratenehre:** Beute aus gemeinsamen Aktionen wird immer gleichmäßig unter allen Beteiligten geteilt. Das macht der Server automatisch. Ein Rest, der nicht aufgeht, kommt in die Kasse der gemeinsamen Pirateninsel. **[Vorschlag nur für den Rest]**

### Kartenteile und verschollene Familie
- Hinweise sind auf die Spieler verteilt. Erst alle Teile zusammen zeigen das Ziel.
- Teile kann man tauschen, verkaufen oder zurückhalten.

So ist es in Etappe 5 gebaut (alles **[Vorschlag]**, die Werte stehen in `data/events.json`):

- Eine Schatzkarte hat drei Teile. Eins treibt als Flaschenpost im Meer, eins bietet der Wirt einer Taverne an, eins hat ein Pirat an Bord und bekommt, wer ihn versenkt. Wo die Teile sind, hört man in den Tavernen.
- Jedes Teil trägt einen Hinweis, den nur sein Besitzer liest: auf welcher Insel, an welcher Küste, und einen Rätselspruch zum Ort. Wer alle drei hat, sieht den Ort als rotes Kreuz auf der Seekarte.
- Tauschen: Ein Teil kann man einem Kapitän geben, dessen Schiff in der Nähe liegt. Verkaufen: in jeder Taverne, der Wirt bietet es dann anderen an. Zurückhalten: geht, bringt aber nichts ein.
- Piratenehre: Jeder, der ein Teil gefunden, gekauft oder weitergegeben hat, bekommt gleich viel vom Schatz. Mehr Helfer heißt nicht weniger für jeden. Wer sein Teil verkauft hat, hat seinen Lohn schon.
- Am Schatzort wartet ein Rätsel (Idee und Entscheidung des Projektinhabers), und der Ort bestimmt, welches: Labyrinth in Höhlen und Tempeln, heiß oder kalt am Strand, Schloss knacken in Wracks und Hütten. Verwandte sind nie vergraben: Sie haben sich verlaufen, oder das Schloss ihrer Hütte klemmt. Kein Zeitdruck, kein Verlieren, Aufhören geht immer. Es gelten die drei Stufen des Spielleiters, im Schonmodus immer die leichte. Die Werte in `data/puzzles.json` sind **[Vorschlag]**. Danach sehen alle Helfer das Szenenbild, und nach einer Pause kommt eine neue Karte mit einem neuen Ort.
- Ein Teil der Karten ist ein Hilferuf: Am Ort wartet ein verschollener Verwandter. Zum Dank gibt es Gold für alle Helfer. Wie oft, hängt davon ab, wie viele Verwandte noch fehlen (Entscheidung des Projektinhabers): bei sechs 80 %, bei fünf 70 %, bei vier 60 %, bei drei 50 %, bei zwei oder einem 35 %. Es zählt der Kapitän, dem unter den gerade Spielenden am meisten fehlt.
- Ist der Besitzer eines Teils lange nicht im Spiel, treibt es wieder als Flaschenpost im Meer. So bleibt keine Suche stecken. Die laufende Suche steht im Spielstand.
- **Die Familie** (Entscheidung des Projektinhabers): Jeder Kapitän hat sechs Verwandte zu finden: Großvater (Schiffszimmermann), Großmutter (Händlerin), Onkel (Wirt), Tante (Bäuerin), Schwester (Segelmacherin), Bruder (Kanonier). Wer gefunden ist, wohnt in der Bucht und bringt einen kleinen dauerhaften Vorteil. Gefunden wird immer jemand, der dem ankommenden Kapitän fehlt. Wer schon alle hat, findet die Verwandten der anderen.
- Ist eine Familie vollständig, gibt es für diesen Kapitän ein Fest in der Bucht (Szenenbild). Jeder Kapitän hat sein eigenes Fest, niemand muss auf die anderen warten.
- Kapitän oder Kapitänin: Jeder Spieler wählt das im Menü für seinen Kapitän. Davon hängt ab, wer auf dem Bild vom Fest in der Mitte steht. Vorgabe ist „Kapitän“.
- Jeder Verwandte hat ein eigenes Szenenbild am Strand. Die Verbindungen im Stammbaum sind aus Seil.
- Der Stammbaum steht als Reiter „Familie“ im Buch, dazu führt ein Schild in der eigenen Bucht dorthin. Alle Familien haben dieselben sechs Porträts, der Rahmen trägt die Farbe des Kapitäns.
- Die Tante ist bewusst Bäuerin und keine Plantagenbesitzerin: Zuckerplantagen um 1700 hießen Sklavenarbeit, das gehört nicht in ein Kinderspiel.

### Ereignisse auf See

So ist es gebaut (Entscheidung des Projektinhabers: Abwechslung beim Fahren). Die Zahlen sind **[Vorschlag]** und stehen in `data/events.json` unter `sea`:

- Alles entsteht in der Nähe der Kapitäne, die gerade auf offener See fahren. Auf der großen Karte würde es sonst kaum jemand sehen.
- Treibgut: höchstens drei Stück je Kapitän in der Umgebung, alle 25 Sekunden kommt eines dazu. Bei jedem fünften kreisen Haie, dann ist doppelt so viel darin.
- Strudel: etwa alle vier Minuten Fahrt. Er zieht an, wirbelt herum und schleudert hinaus.
- Krake: etwa alle zwölf Minuten Fahrt, immer nur eine. Sie hält ein Schiff höchstens 20 Sekunden fest. Sechs Treffer vertreiben sie, die Belohnung teilt sich nach Piratenehre.
- Kindgerecht: Beide versenken nie ein Schiff. Kapitäne im Schonmodus lässt die Krake in Ruhe. Der Spielleiter kann Strudel und Krake abschalten.
- Computerschiffe spüren beides nicht: Sie kennen ihre Gewässer.
- Gemessen mit diesen Werten, auf Fahrt von Hafen zu Hafen: etwa jede Minute Treibgut im Bild, je rund viermal in der Stunde ein Strudel und eine Krake. Zugepackt hat sie etwa einmal in der Stunde.

### Begegnungen und Aufträge

Entscheidung des Projektinhabers: alle fünfzehn Ideen bauen, vor dem großen Spieltest. Die Zahlen sind **[Vorschlag]** und stehen in `data/events.json` (`encounters`, `weather`) und `data/contracts.json`:

- Begegnungen ohne Gefahr: Schiffbrüchige, Delfine, Wal, Marktschiff, Geisterschiff, etwa alle 110 Sekunden Fahrt eine, nie zweimal hintereinander dieselbe. Dazu Flaute und Sturm etwa alle neun Minuten, für alle gleichzeitig und ohne Schaden.
- Sieben Aufträge für einen Kapitän: Lieferung, Flaschenpost, Entdecker, Treibgut, Piratenjagd, Geleitschutz, Krake. Drei Angebote je Hafen, einer auf einmal, ohne Zeitdruck und ohne Strafe beim Zurückgeben. Lohn: Gold, beim Gouverneur dazu 5 Punkte Ansehen.
- Zwei Vorhaben für alle: die große Lieferung nach einem Sturm (je Kapitän 12 Stück, gleicher Lohn für jeden Helfer) und die Wettfahrt. Ein Sieg bringt 150 Gold, Ankommen 40.
- Geleitschutz mit den echten Werten durchgespielt: Das Handelsschiff kommt in etwa fünf von sechs Fahrten an, eine Fahrt dauert gut eine Minute.

### Landschaften und Schatzorte
- Landschaften: Grasland, Dschungel, Savanne, Sumpf und Vulkaninsel, dazu Teiche, Berge und Wege.
- Schätze liegen bei markanten Punkten, z. B. Totempfahl, Schädelfels, Höhle, Runenstein, Strandhütte, Schiffswrack.
- Jeder Punkt hat einen Hinweistext (`schatzorte.json`). Der Server wählt den Ort zufällig und verrät ihn den Clients nicht vorab. **[Vorschlag]**
- Ablauf: Hinweis finden, Landmarke suchen, graben, Szenenbild "Schatzsuche". **[Vorschlag]**

Stand nach dem Zwischenschritt vor Etappe 5:

- Gebaut: Dschungel, Savanne, Sumpf und ein See als Flächen auf den Inseln, dazu Bäume, Büsche und Felsen. Passend zur echten Karte: die Sierra Maestra auf Kuba, die Blue Mountains auf Jamaika, die Cordillera Central und der Enriquillo-See auf Hispaniola. Die Landschaft steht in `data/world.json` (`landscape`, `features`) und ist nur zum Ansehen da.
- Gebaut in Etappe 5: elf Schatzorte an den Küsten (Schädelfels, Tempelruine, Alter Anker, Gekreuzte Palmen, Totempfahl, Schiffswrack, Steinkopf, Höhle, Walskelett, Strandhütte, Steinkreis) und das Graben. Die Orte mit ihren Hinweisen stehen in `data/world.json` unter `landmarks`. Der Server wählt den Ort und verrät ihn erst mit der ganzen Karte.
- Dazugekommen, damit die Schatzsuche über die ganze Karte führt: 13 weitere Orte. Zwei Gräber (Florida), Pfeilstein (Andros), Maya-Tempel (Yucatán), Verlassene Fischerhütte (Honduras), Altes Signalfeuer (Moskitoküste), Verrosteter Anker (Panama), Walknochen (Guajira), Windschiefe Palmen (Curaçao), Tropfhöhle (Venezuela), Pechschwarzes Wrack (Trinidad), Feuerberg (Guadeloupe, die Vulkaninsel aus der ersten Liste), Steinerne Wächter (Barbados), Stein der Taíno (Puerto Rico).
- Einige Hinweise tragen etwas Echtes: Die Maya beobachteten die Sterne, die Taíno ritzten Gesichter in Steine, mit dem Pech von Trinidad dichteten Seeleute ihre Schiffe ab, und auf Curaçao biegt der Wind die Bäume.
- Noch nicht gebaut: Wege.

### Der böse Pirat (gemeinsamer Gegner)
- Zieht über die Karte, wird mit der Zeit stärker und greift Häfen und Basen an.
- Der Endkampf ist nur gemeinsam zu schaffen.

So ist es in Etappe 6 gebaut (alles **[Vorschlag]**, die Werte stehen in `data/campaign.json`):

- Der böse Pirat ist Blackbeard (Entscheidung des Projektinhabers, der Name steht in der Datei). Geschichtlich: Edward Teach, genannt Blackbeard, machte von 1716 bis 1718 die Karibik und die Küste Nordamerikas unsicher. Er fährt das Schiff mit den schwarzen Segeln aus dem Grafikpaket.
- Er kommt erst, wenn die Festung der Piratenbande auf Tortuga mindestens Stufe 1 hat (Entscheidung des Projektinhabers). Bis dahin läuft seine Zeit nicht. Wie die Buchten ausgebaut sind, spielt dafür keine Rolle.
- Ziele sind Buchten mit Haupthaus, deren Kapitän gerade spielt, und Häfen. Ob eine Bucht dafür auch Mauer und Turm braucht, lässt sich einstellen (`minWall`, `minTowers`, Vorgabe: nein).
- Er taucht immer wieder auf, zum ersten Mal zehn Minuten, nachdem die Festung steht, und nimmt Kurs auf sein Ziel. Alle bekommen eine Meldung, oben steht ein roter Streifen, auf der Seekarte blinkt das Ziel.
- Vor dem Ziel beschießt er es eine Weile (60 Sekunden). Wer ihn in dieser Zeit versenkt, hat den Überfall abgewehrt und bekommt Beute und Ruhm. Die Türme der Bucht und die Patrouille des Hafens helfen mit.
- Schafft es niemand, plündert er: In einer Bucht nimmt er die Hälfte der Waren aus dem Lager, in einem Hafen bleibt der Handelsposten vier Minuten geschlossen. Gold und Gebäude sind nie in Gefahr. An der Bucht liegen danach eine Weile Trümmer.
- Die Mauer bekommt damit ihre Wirkung: Jede Stufe gibt 15 Sekunden mehr Zeit zum Verteidigen und senkt den Verlust (mit Stufe 3 bleibt fast alles im Lager).
- Mit jedem Auftritt wird er stärker (mehr Rumpf, Begleiter), und mit jedem weiteren Kapitän im Spiel ebenfalls. Nach drei Überfällen kommt der große Angriff auf die Pirateninsel.
- Endkampf vor Tortuga: Die Festung der Piratenbande hält je Ausbaustufe eine Minute länger stand und schießt mit einer Kanone je Stufe zurück. Sinkt er dort, haben alle gewonnen: Siegerbild für alle, und er kommt nicht wieder. Fällt die Festung, geht die Hälfte dessen verloren, was für die nächste Stufe schon eingezahlt war. Fertige Stufen bleiben. Er versucht es dann nach einer Pause erneut.
- Wer nicht im Spiel ist, verliert nichts: Seine Bucht ist kein Ziel, und seine Zeit läuft nicht weiter, solange niemand spielt.
- Szenenbilder: Bei seinem ersten Auftritt sehen alle seinen Steckbrief (`blackbeard.jpg`, hochkant), bei jedem weiteren das Bild „Piratenangriff“ (`piratenangriff.jpg`). Wird er versenkt, sehen alle das Siegerbild (`sieg.jpg`): nach einem abgewehrten Überfall und beim endgültigen Sieg. Der Steckbrief hängt auch über der Rangliste.
- Fürs Erste ist er bewusst etwas schwächer eingestellt (Entscheidung des Projektinhabers), bis der Schwierigkeitsgrad im Einstellungsmenü wählbar ist.

### Basen
- **Eigene Bucht:** Jeder baut seine eigene aus, etwa Steg, Mauer, Türme mit Kanonen, Werft (bessere Schiffe) und Taverne (mehr Crew).
- **Gemeinsame Pirateninsel:** Alle zahlen Gold, Holz und Kanonen ein. Nur sie schützt gegen den großen Angriff des bösen Piraten. Die Beiträge sind für alle sichtbar. **[Vorschlag]**

So ist es in Etappe 4 gebaut (alles **[Vorschlag]**, die Werte stehen in `data/`):

- **Buchten:** Jeder Kapitän bekommt beim ersten Anmelden eine freie Bucht an einem echten Ort: Bluefields Bay, Bucht von Guantánamo, Île de la Gonâve, Île-à-Vache, Great Inagua, Bucht von Samaná. Das Becken vor einer Bucht ist eine sichere Zone wie ein Hafenbecken.
- **Gebäude der Bucht:** Haupthaus (muss zuerst stehen und begrenzt die Stufe aller anderen), Steg (Reparatur), Lager (Waren sicher aufbewahren, auch wenn das Schiff sinkt), Werft (erlaubt höhere Ausbaustufen fürs Schiff), Taverne (Platz für mehr Crew), Türme (schießen auf Piraten in der Nähe, die Beute geht an den Besitzer), Mauer (wirkt erst beim großen Angriff in Etappe 6). Bezahlt wird mit Gold, Holz und Kanonen.
- **Schiff ausbauen:** in der Werft jedes Hafens: Rumpf, Kanonen, Segel, Laderaum. Die erste Stufe geht immer, höhere Stufen brauchen die Werft in der eigenen Bucht. Dort gibt es auch die größeren Schiffe zu kaufen (siehe „Ausbaustufen und Schiffsklassen“).
- **Crew:** wird in der Taverne jedes Hafens angeheuert. Mit voller Crew laden die Kanonen am schnellsten nach. Wer versenkt wird, verliert einen Teil der Crew.
- **Pirateninsel:** Die gemeinsame Insel ist Tortuga. Im Piratennest gibt es die „Festung der Piratenbande“ mit drei Ausbaustufen (Palisade, Steinfestung, Große Festung). Alle zahlen dort Gold, Holz und Kanonen ein, die Beiträge sieht jeder. Ihre Schutzwirkung kommt mit dem bösen Piraten in Etappe 6.

### Ausbaustufen und Schiffsklassen **[Vorschlag]**
- Haupthaus, Taverne, Werft, Lagerhaus, Turm und Mauer haben je 3 Stufen, die gemeinsame Inselfestung ebenfalls. Der Steg hat 2 Stufen (Holz, Stein).
- Während des Ausbaus steht dort eine Baustelle, nach einem Angriff Trümmer.
- Die Werftstufe bestimmt die Schiffsklasse: Stufe 1 Schaluppe, Stufe 2 Brigg (Kenney-Schiff), Stufe 3 Fregatte.
- Besondere Schiffe: Handelsschiff, Schatzgaleone, Schiff des Piratenkönigs. Alle Schiffe haben 4 Schadenszustände.

Stand nach dem Zwischenschritt vor Etappe 5:

- Gebaut: alle Gebäude mit ihren Stufen und Bildern, im Fenster der Bucht und auf der Seekarte. Kein Gebäude kann höher ausgebaut sein als das Haupthaus. Der steinerne Kai repariert doppelt so schnell wie der Holzsteg.
- Gebaut: Schaluppe, Brigg und Fregatte zum Kaufen in der Werft jedes Hafens. Jeder beginnt mit der Schaluppe. Die Brigg braucht die eigene Werft auf Stufe 2, die Fregatte auf Stufe 3. Werft Stufe 1 erlaubt den Schiffsausbau bis Stufe 2. Ausbau, Crew und Ladung ziehen aufs neue Schiff um.
- Gebaut: Handelsschiffe fahren mit dem Bild des Handelsschiffs, Patrouillen als Fregatte, Piraten als Brigg. Alle Schiffe zeigen ihre Schadenszustände und gehen als Wrack unter.
- Gebaut: Die Festung auf Tortuga hat 3 Stufen und wächst auf der Karte mit. Davor steht dort eine Baustelle.
- Gebaut: Patrouillen fahren unter der Flagge ihres Hafens mit den Segeln ihrer Nation (England, Spanien, Frankreich, Holland; Ergänzungspaket „Schiffe der vier Nationen“). Über den Häfen weht die Flagge.
- Für später aus dem Ergänzungspaket: Handelsschiffe je Nation (sinnvoll mit den Kaperbriefen, Etappe 5 oder 6), das Linienschiff als größtes Schiff (braucht eine eigene Kollisionsform, z. B. als Geleit der Schatzflotte), Wappen und Kartenpunkte der Nationen.
- Gebaut in Etappe 5: die Schatzgaleone als Herz der Schatzflotte.
- Noch nicht gebaut: Bauzeit mit Baustelle für Gebäude der Bucht (gebaut wird sofort), Trümmer nach Angriffen (Etappe 6), Schiff des Piratenkönigs (Etappe 6).

### Szenenbilder und Zwischensequenzen **[Vorschlag]**
- **Szenenbilder:** Bei Ereignissen erscheint ein großes Bild mit kurzem Text, z. B. Schatz gefunden, Schatzflotte gesichtet, Verwandter gerettet, Basis angegriffen. Leichte Bewegung durch verschobene Bildebenen, Zoom und Partikel.
- ~~3D-Sequenzen~~ Gestrichen (Entscheidung des Projektinhabers). Stattdessen bewegen sich die Szenenbilder leicht. Gebaut ist ein langsames Heranfahren, Funkeln und treibende Wolken können noch dazukommen.
- Alles ist überspringbar. Das Spiel läuft auf dem Server weiter, deshalb ist ein Schiff geschützt, solange sein Spieler eine Szene sieht.
- Bei gemeinsamen Ereignissen sehen alle Beteiligten die Szene gleichzeitig.

### Spielende **[Vorschlag]**
- Wird der böse Pirat besiegt, gewinnen alle.
- Zusätzlich gibt es eine Rangliste nach Ruhm: Beute, Basis, Beiträge zur Insel, gefundene Verwandte.

So ist es in Etappe 6 gebaut: Die Rangliste (Taste `R`) zählt Ruhm aus Beute, Taten (versenkte Piraten, Schätze, gerettete Verwandte, Schatzgaleonen, Siege über den bösen Piraten), dem Ausbau der Bucht und den Beiträgen zur Pirateninsel. Die Gewichte stehen in `data/campaign.json` unter `fame`. Nach dem Sieg läuft das Spiel als freies Spiel weiter. Ein neues Spiel beginnt, wenn man den Spielstand löscht.

### Hilfen für junge Kapitäne

So ist es gebaut (nach der großen Karte, Wunsch aus der Zielgruppe 8 bis 99):

- **Kapitänsprüfung:** fünf Aufgaben für den Einstieg, als Tafel am linken Rand. Der Server entscheidet, was geschafft ist, und zahlt je Aufgabe etwas Gold. Auch Kapitäne aus älteren Spielständen bekommen sie: Was sie schon können, wird sofort abgehakt.
- **Große Seekarte** (Taste `M`) mit allen Namen. Sie zeigt nichts, was die kleine Karte nicht auch zeigt, nur lesbar.
- **Karte zum Ausdrucken** (Wunsch der Kinder): ein Plakat in DIN A3 mit Verzierungen, Kapitänsprüfung, Tasten und Platz für die eigene Bande. Die Namen der Schatzorte fehlen darauf mit Absicht, sie sind der letzte Hinweis bei einem Hilferuf.
- **Mein Schiff** (Reiter im Menü): eigener Schiffsname, Segelfarbe und eine Flagge aus Tuch, Muster und Zeichen. Gleiche Segelfarben sind erlaubt (Entscheidung des Projektinhabers).
- **Preisbuch:** Der Server merkt sich je Kapitän die besuchten Häfen. Die Preise selbst kennt jeder Client ohnehin. Das Preisbuch zeigt sie nur für besuchte Häfen, damit Entdecken einen Sinn hat.
- **Logbuch** (Taste `L`): die Meldungen zum Nachlesen, nur im Browser gemerkt.
- **Lade-Anzeige** am eigenen Schiff: ein Punkt je Breitseite, grün für geladen.
- **Signale an die anderen:** „Ahoi!“, „Hilfe!“, „Komm her!“ und „Danke!“ als Spalte in der linken unteren Ecke und auf den Tasten `1` bis `4`. Die Rufe stehen fest, freien Text gibt es nicht. Alle sehen Meldung, Sprechblase und einen blinkenden Ring auf den Seekarten.
- **Aufteilung des Bildes** (Wunsch des Projektinhabers): links unten Kommunikation (Signale), rechts unten die Menüs (Symbolleiste), oben die Kapitäne und die Seekarte. Gold, Laderaum, Crew, Rumpf, Segel und Fahrt stehen nicht mehr im Bild, sondern im Buch unter dem Reiter „Status“.
- **Rahmen:** Seil mit Ankern um die kleine Seekarte, Pergament um Fenster mit Text, Holz um die Bilder von Hafen, Bucht und Ereignissen, ein Banner für die Hinweise unten in der Mitte. Alle vier Bilder stammen vom Projektinhaber.
- **Symbolleiste:** unten rechts vier Bilder ohne Text und Rand: Seekarte, Buch (Rangliste, Logbuch und Status), Schatztruhe (Fracht und Schatzkarte), Steuerrad (Einstellungen). Den Knopf für den Ton gibt es nicht mehr, er steht im Menü.

### Einstellungsmenü

So ist es gebaut:

- Geöffnet wird es mit dem Steuerrad unten rechts oder mit `Esc`. Solange es offen ist, gehören die Tasten dem Menü: Das Schiff steuert nicht mit.
- **Anzeige und Ton** gelten nur für den eigenen Rechner: Lautstärke für Musik und Geräusche, große Schrift, längere Meldungen, Tastenhilfe, weniger Effekte, Szenenbilder (immer, nur beim ersten Mal, nie).
- **Statistik:** Zahlen zur Bande und zu jedem Kapitän. Strecke, Kugeln, Handel und Pannen zählt das Spiel erst seit dem Einbau des Menüs.
- **Spielleiter-Zahl:** vier Ziffern, die der Server beim ersten Start würfelt und bei jedem Start anzeigt. Ansehen darf jeder alles. Ändern kann nur, wer die Zahl auf seinem Rechner eingegeben hat. Der Server prüft das bei jeder Änderung.
- **Schwierigkeit:** drei Stufen als Vorgabe (Leichtmatrose, Seebär, Piratenschreck) und sieben einzelne Regler. „Seebär“ heißt immer: so wie in den Dateien in `data/`. Die Regler vervielfachen diese Werte nur. Dazu Schalter für Blackbeard und für Kämpfe unter Kapitänen (Vorgabe aus).
- **Schonmodus** je Kapitän, für die Jüngsten: gar kein Schaden, das Schiff kann nicht sinken. Patrouillen und Handelsschiffe schießen nicht auf sie und suchen sie nicht. Piraten greifen weiter an, zum Üben. Zuerst war es halber Schaden, nach dem ersten Spielen hat der Projektinhaber es so entschieden. Die Werte stehen in `data/settings.json` unter `gentle`.
- **Neues Spiel:** alles neu mit Startgold, Startschiff und Länge der Kampagne (kurz zwei Überfälle, mittel drei, lang fünf). Die Schwierigkeit bleibt dabei erhalten. Oder eine neue Kampagne: Die Kapitäne behalten alles, Blackbeard beginnt von vorn und hält mit jeder Kampagne ein Viertel mehr aus.
- **Spielstände:** bis zu zehn mit Namen. Vor dem Laden und vor einem neuen Spiel sichert der Server den laufenden Stand von selbst, die letzten drei solcher Sicherungen bleiben liegen.
- Nach einem neuen Spiel oder dem Laden melden sich alle Kapitäne von selbst wieder an, niemand muss die Seite neu laden.
- Die Einstellungen stehen im Spielstand. Was es zur Auswahl gibt, steht in `data/settings.json`.

## 3. Technik

| Thema | Festlegung |
|---|---|
| Engine | Phaser (Open Source, MIT-Lizenz), aktuelle stabile Version |
| Sprache | TypeScript für Client und Server |
| Build | Vite für den Client |
| ~~3D-Sequenzen~~ | Gestrichen, siehe „Szenenbilder und Zwischensequenzen“ |
| Netzwerk | WebSocket mit dem Paket `ws`, Nachrichten als JSON |
| Server | Node.js (LTS) unter Linux im Homelab, liefert auch die Webseite aus |
| Clients | Browser, vor allem Firefox, unter Windows und Linux |
| Aufruf | `http://<server-adresse>:<port>`, keine Installation auf den Spieler-PCs |
| Speicherstand | Nur auf dem Server, JSON-Datei |

**Warum Phaser statt Godot:** Godot-Webspiele verlangen im LAN eine HTTPS-Verbindung mit Zertifikaten. Phaser läuft über normales HTTP. Außerdem besteht das ganze Projekt aus Textdateien, die Claude Code direkt bearbeiten kann.

**Folgen daraus**

- Phaser hat keinen eingebauten Multiplayer. Den Netzwerkteil bauen wir selbst.
- Phaser läuft nur im Client und kümmert sich um Anzeige, Eingabe und Ton. Bewegung, Kollision und Treffer berechnet der Server ohne Phaser in einem festen Takt, z. B. 20-mal pro Sekunde. **[Vorschlag]**
- Alle Bibliotheken und Grafiken liefert der eigene Server aus, nichts wird zur Laufzeit aus dem Internet geladen.
- Keine Browserfunktionen verwenden, die HTTPS voraussetzen.
- Der Server ist nur für das Heimnetz gedacht und wird nicht ins Internet freigegeben.

**Regeln für den Netzwerkcode**

1. Der Server entscheidet alles: Positionen, Treffer, Gold, Beute.
2. Clients schicken nur Eingaben, z. B. Ruder, Segel, Feuern.
3. Clients zeigen andere Schiffe geglättet an (Interpolation).
4. Bei einem Verbindungsabbruch bleibt der Spielstand erhalten, ein Wiedereinstieg ist möglich.
5. Der Server prüft jede Nachricht und verwirft ungültige.
6. Spielwerte wie Preise, Schiffe und Gebäude liegen in Datendateien, nicht im Code.

**Ordnerstruktur**

```
package.json
client/
  public/assets/kenney_pirate_pack/
  public/assets/piratenspiel/
  public/assets/szenen/
  src/       Phaser-Szenen, Eingabe, Anzeige, Kamera
server/
  src/       Spielregeln, Simulation, Speichern
shared/      Nachrichten, gemeinsame Datentypen
data/        Schiffe, Waren, Gebäude, Häfen
tests/
```

## 4. Grafik

- Kenney Pirate Pack: https://kenney.nl/assets/pirate-pack
- Über 190 Sprites von oben: Schiffe, Landkacheln, Objekte und Teile für Forts.
- Lizenz CC0. Namensnennung ist nicht nötig, wir nennen Kenney trotzdem im Abspann.
- Das Paket selbst herunterladen und nach `client/public/assets/kenney_pirate_pack/` entpacken.
- Eigene Ergänzung `Piratenspiel-Assets` im gleichen Stil: Landschaften, Schatzorte, Schiffe, Gebäude mit Ausbaustufen, Symbole, Oberfläche und animierte Effekte. Liegt entpackt in `client/public/assets/piratenspiel/`, die `LIESMICH.md` darin beachten. Zuordnung der Ausbaustufen in `ausbau.json`, Animationen in `animationen.json`. Getestet mit Phaser 4.3.0.
- Aus dem Paket werden bisher benutzt: Schiffe, Gebäude, Landschaftsflächen, Bäume und Berge, Stege und Kais, Flaggen, Windrose, Warensymbole und die Animationen für Kielwasser, Mündungsfeuer, Treffer, Einschlag, Explosion, Untergang und Feuer. Seit Etappe 5 auch Landmarken, Flaschenpost, Kartenteile, Schatzkreuz und Truhe. Dazu die Ereignisse auf See (Strudel, Krake, Treibgut, Haie). Noch nicht benutzt: Wege, Tafeln und Knöpfe.
- Szenenbilder: eigene Grafiken im Format 16:9 in `client/public/assets/szenen/`, vom Projektinhaber bereitgestellt. Vorhanden: Startbild, Stadtbilder der Nationen, Piratennest, Hafen, Taverne, Empfang beim Gouverneur, Piratenbucht, Piratenkönig, Schatzsuche, Verwandte gefunden (weiblich und männlich), Schatzgaleone, Piratenangriff, dazu hochkant der Steckbrief von Blackbeard und je ein Kaperbrief für England, Spanien, Frankreich und Holland. Eigene Symbole (Schatzkarte, Einstellungen) liegen in `client/public/assets/symbole/`. Schaltflächen und Aktionen legt das Spiel als eigene Ebene über das Bild.

### Ton

- Musik: Free Pirate Game Music Pack von AlkaKrab, https://alkakrab.itch.io/free-pirate-game-music-pack. Acht Stücke, je eines oder zwei für jeden Anlass: offene See, Hafen, Taverne, eigene Bucht, Kampf, Blackbeard unterwegs, Überfall.
- Die Lizenz erlaubt die Nutzung in Spielen, aber nicht die Weitergabe der Dateien, und verlangt für quelloffene Spiele eine Erlaubnis des Urhebers. Deshalb liegt die Musik nicht im Repository, sondern im Ordner `musik/`, den Git auslässt. Wer das Spiel aufsetzt, legt die Dateien selbst dort hinein (`musik/LIESMICH.md`). Ohne Dateien läuft das Spiel ohne Musik.
- Geräusche: Kenney Interface Sounds und Kenney Impact Sounds (beide CC0), im Repository unter `client/public/assets/ton/kenney/`. Kanonen, Treffer, Einschläge, sinkende Schiffe, Graben, Schiffsglocke bei Gefahr, Münzen, Klicks.
- Geräusche auf See sind umso leiser, je weiter sie vom eigenen Schiff entfernt sind.
- Ton an oder aus und getrennte Lautstärke für Musik und Geräusche: im Menü unter „Ton“. Die Wahl merkt sich der Browser, also jeder Kapitän für sich.
- Geräusche des Projektinhabers (erzeugt mit elevenlabs.io): Kanonen, Untergänge, eigene Klänge für Blackbeard, Schatzgaleone, Schatz und Verwandte, Hafeneinfahrt, je ein Klang für die vier Fenster der Symbolleiste. An Land laufen Endlosschleifen leise unter der Musik: Stadt, Hafen mit Werft, Taverne, Gouverneur. Bei gemeinsamen Ereignissen tritt die Musik kurz zurück.
- Nichts wird aus dem Internet nachgeladen.
- Noch nicht gebaut: Wellen und Wind als Dauergeräusch, eigene Geräusche für Wasser (das Paket hat keine).

## 5. Etappen

Jede Etappe muss spielbar sein, bevor die nächste beginnt.

### Etappe 1: Drei Schiffe im selben Meer
Umfang: Server starten, Adresse im Browser öffnen, Namen eingeben, segeln, sich gegenseitig sehen. Dazu ein paar Inseln als Hindernisse.

Fertig, wenn:
- [ ] drei PCs im LAN (Windows und Linux gemischt) in Firefox verbunden sind und alle drei Schiffe flüssig fahren
- [ ] Schiffe nicht durch Inseln fahren
- [ ] ein Spieler aussteigen und wieder einsteigen kann, ohne dass das Spiel abstürzt

**Nicht enthalten:** Handel, Kampf, Basis, Wind, Speichern.

### Etappe 2: Häfen und Handel
Drei Häfen, Waren, Gold, Speicherstand auf dem Server.

### Etappe 3: Kampf
Breitseiten, Schaden, computergesteuerte Schiffe, Beute, Wind.

### Etappe 4: Basen
Eigene Bucht und gemeinsame Pirateninsel mit Ausbaustufen.

### Etappe 5: Gemeinsame Aufgaben
Schatzflotte, Kartenteile, gleichmäßige Beuteteilung, erste Szenenbilder.

Gebaut: Schatzkarte in drei Teilen mit Schatzorten und Graben, Hilferuf verschollener Verwandter, Schatzflotte, Gerüchte und gesuchte Waren, Szenenbilder „Schatz gefunden“ und „Verwandte gefunden“, Piratenkönig im Piratennest. Auf Etappe 6 verschoben: Kaperbriefe und Ansehen bei den Nationen, Aufträge vom Gouverneur.

### Etappe 6: Der böse Pirat
Wachsende Bedrohung, Angriffe auf Basen, Endkampf, Rangliste.

Gebaut: Blackbeard mit Überfällen auf Buchten und Häfen, Endkampf vor der Pirateninsel, Rangliste, Ansehen und Kaperbriefe, Szenenbild für die Schatzflotte. Die 3D-Sequenzen sind gestrichen. Offen für danach: Einstellungsmenü, Ton, eigene Aufträge vom Gouverneur, mehr Häfen (auch ein holländischer).

## 6. Offene Fragen

- ~~Wie alt sind die Spieler?~~ Beantwortet: von 8 bis 99 Jahren. Das Spiel muss für Achtjährige lesbar und schaffbar sein und Erwachsenen trotzdem Spaß machen.
- ~~Woher kommen die Szenenbilder?~~ Beantwortet: Der Projektinhaber stellt sie bereit.
- ~~Wie lang soll eine Partie sein?~~ Beantwortet: in der Vorgabe zwei bis drei Abende, beim neuen Spiel wählbar (kurz, mittel, lang).
- ~~Dürfen Spieler sich gegenseitig angreifen, auch in ihrer Bucht?~~ Beantwortet: in der Vorgabe nicht. Der Spielleiter kann es im Menü einschalten, aber nie in Häfen und Buchten.

Keine dieser Fragen blockiert Etappe 1.

Alle Entscheidungen nach Etappe 6, die Reihenfolge der nächsten Schritte, Ideen für Verbesserungen und der Entwurf für das Einstellungsmenü stehen in `NAECHSTE_SCHRITTE.md`.

## 7. Startauftrag für Claude Code

> Lies KONZEPT.md vollständig. Setze nur Etappe 1 um. Prüfe zuerst, welche Node.js-Version installiert ist und welche Phaser-Version aktuell stabil ist, und zeige mir kurz deinen Plan. Halte dich an die Netzwerkregeln in Abschnitt 3. Teste mit dem Server und drei Browserfenstern auf diesem Rechner. Der Server muss auch von anderen PCs im LAN erreichbar sein. Schreibe danach eine README mit dem Startbefehl und der Adresse für die Mitspieler und lege eine CLAUDE.md mit den wichtigsten Projektregeln an. Beginne Etappe 2 erst, wenn ich Etappe 1 getestet habe.
