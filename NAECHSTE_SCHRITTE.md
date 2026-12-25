# Nächste Schritte

Stand nach Etappe 6. Diese Datei hält fest, was entschieden ist, was noch offen ist, welche Ideen es gibt und wie das Einstellungsmenü aussehen könnte. Zu jedem offenen Punkt steht, was ich empfehle.

## 1. Zielgruppe: 8 bis 99 Jahre

Das ist jetzt im Konzept und in den Projektregeln vermerkt. Daraus folgt für mich:

- **Lesen.** Achtjährige lesen langsam. Meldungen verschwinden zurzeit nach 7 Sekunden, und manche Szenentexte sind lang. Das Spiel braucht ein Logbuch zum Nachlesen und kürzere Sätze mit dem Wichtigsten zuerst.
- **Unterschiedliches Können.** Ein Kind und ein Erwachsener im selben Meer brauchen unterschiedliche Härte. Ein Schwierigkeitsgrad für alle reicht nicht. Ich schlage zusätzlich einen Schonmodus je Kapitän vor (Abschnitt 4).
- **Frust.** Die Regel „nie den ganzen Fortschritt verlieren" bleibt. Neu dazu: Das Spiel sollte nach einem Verlust immer sagen, was man als Nächstes tun kann.
- **Einstieg.** Es gibt keine Einführung. Wer neu ist, weiß nicht, wozu Bucht, Kaperbrief oder Schatzkarte gut sind. Eine kurze Kapitänsprüfung mit fünf Aufgaben würde das lösen.
- **Lernen.** Die echte Karte, die Sätze zur Geschichte und die Himmelsrichtungen in den Gerüchten passen gut zu diesem Alter. Davon darf es mehr geben.

## 2. Entscheidungen

Der Projektinhaber hat alle offenen Fragen einzeln beantwortet. Was hier steht, gilt.

### Aus dem Konzept

| Frage | Entscheidung | Stand |
|---|---|---|
| Wie lang soll eine Partie sein? | Vorgabe „mittel": zwei bis drei Abende. Drei Überfälle, etwa alle zehn bis fünfzehn Minuten Spielzeit einer, der große Angriff nach gut einer Stunde. Beim neuen Spiel wählbar: kurz, mittel, lang. | Pause zwischen den Überfällen auf zwölf Minuten gestellt. Die Auswahl kommt mit dem Menü. |
| Dürfen Kapitäne sich gegenseitig beschießen? | Vorgabe aus. Der Spielleiter kann es im Menü einschalten. In Häfen und Buchten ist man immer sicher. | kommt mit dem Menü |
| Was passiert nach dem Sieg über Blackbeard? | Freies Spiel. Im Menü lässt sich eine neue Kampagne starten: Die Kapitäne behalten alles, Blackbeard kommt stärker zurück. | kommt mit dem Menü |

### Zu Etappe 5 und 6 und zum Ablauf

| Nr. | Frage | Entscheidung | Stand |
|---|---|---|---|
| 1 | Was gilt als „Burg", bevor Blackbeard kommt? | Nur die Festung der Piratenbande auf Tortuga (Stufe 1). Die Buchten spielen dafür keine Rolle. | umgesetzt |
| 2 | Wie oft kommen Szenenbilder? | Einstellbar im Menü: immer, nur beim ersten Mal, aus. Bis dahin immer. | kommt mit dem Menü |
| 3 | Was bringt gutes Ansehen? | Drei Dinge: 10 Prozent bessere Preise in den Häfen der Nation, Hilfe ihrer Patrouillen, und der Gouverneur gibt öfter Hinweise oder Kartenteile. | geplant |
| 4 | Welche Zeit? | „Anfang des 18. Jahrhunderts" statt „um 1700". | umgesetzt |
| 5 | Holländischer Hafen, größere Karte? | Die Karte bald erweitern. | geplant, eigener großer Schritt |
| 6 | Was bringt die gerettete Familie? | Gerettete helfen in der Bucht, dazu eine Übersicht als Stammbaum (Großeltern, Tante, Onkel, Schwester, Bruder). Bilder dafür kommen vom Projektinhaber. | geplant |
| 7 | Soll ein Überfall mehr kosten? | Nein. Nur Waren aus dem Lager, nie Gold, nie Gebäude. | bleibt so |
| 8 | Sollen Preise schwanken? | Nein. Feste Preise, dafür mehr Gerüchte: öfter, mehrere zugleich, auch „billig zu haben". | geplant |
| 9 | 3D-Sequenzen? | Gestrichen. Die Szenenbilder bewegen sich leicht. | langsames Heranfahren umgesetzt, Funkeln und Wolken offen |
| 10 | Wie stark ist Blackbeard am Anfang? | Erst einmal leichter. | umgesetzt (weniger Rumpf, weniger Begleiter, 60 statt 45 Sekunden zum Abwehren, längere Pause) |
| 11 | Ton? | Der Projektinhaber lädt Musik und Geräusche hoch. | umgesetzt auf dem Zweig `claude/ton`. Die Musik liegt wegen ihrer Lizenz nicht im Repository, sondern im Ordner `musik/`. Lautstärke-Regler kommen mit dem Menü. |
| 12 | Wer darf einstellen? | Eine vierstellige Spielleiter-Zahl. Ansehen darf jeder. | kommt mit dem Menü |
| 13 | Stand nach `main`? | Ja, nach dem Test von Etappe 6. | wartet auf den Test |
| 14 | Wie viele Kapitäne? | Bis zu vier. Die vierte Farbe ist Grün. | umgesetzt |
| 15 | Browsertests ins Projekt? | Ja. | umgesetzt: `npm run test:browser` |

Zu Nummer 3 schlage ich vor: Wer bei einer Nation geachtet ist (ab +30), bekommt beim Gouverneur ab und zu einen Hinweis geschenkt, zum Beispiel wo genau die Flaschenpost treibt oder welche Ware als Nächstes gesucht wird. Liegt in seiner Stadt ein Kartenteil in der Taverne, gibt es das zum halben Preis.

## 3. Ideen für Verbesserungen

### Viel Wirkung, wenig Aufwand

| Idee | Warum |
|---|---|
| **Logbuch** (Taste `L`) | Alle Meldungen zum Nachlesen. Für langsame Leser das Wichtigste auf der Liste. |
| **Kapitänsprüfung** | Fünf kleine Aufgaben zum Einstieg: in See stechen, handeln, einen Piraten versenken, die Bucht ausbauen, die Schatzkarte öffnen. Jede gibt etwas Gold. |
| **Große Seekarte** (Taste `M`) | Die kleine Karte zeigt keine Namen. Eine große mit Häfen, Buchten, Schatzorten und einer Legende hilft beim Planen und beim Erdkunde-Lernen. |
| **Preisbuch** | Merkt sich die Preise aller besuchten Häfen. Macht Handel zum Rechnen und Planen statt zum Raten. |
| **Signale an die anderen** | Ohne Tippen: „Hilfe!", „Komm her!", „Danke!" als Knöpfe, dazu ein Ausrufezeichen auf der Seekarte der anderen. Ersetzt das Rufen durchs Haus. |
| **Schriftgröße und längere Meldungen** | Gehört ins Einstellungsmenü, Abschnitt 4. |
| **Namensschilder langer Schiffe** | Bei Galeone und Blackbeard sitzen Name und Balken ungünstig, wenn das Schiff quer fährt. Kleine Korrektur. |

### Größer, aber lohnend

| Idee | Warum |
|---|---|
| **Ton** | Kanonen, Wellen, Münzen, Musik. Macht mehr aus als jede andere einzelne Änderung. Hängt an den Dateien (Frage 11). |
| **Ereignisse auf See** | Strudel, Krake, Treibgut und Haiflosse liegen im Grafikpaket bereit. Treibgut zum Einsammeln, ein Strudel, der Schiffe dreht, eine Krake als seltener Schreck. |
| **Aufträge** | Beim Gouverneur und beim Piratenkönig: „Bring 10 Holz nach Santiago", „Versenke zwei Piraten", „Begleite ein Handelsschiff". Kurze Ziele für zwischendurch, mit Ansehen als Lohn. |
| **Mehr Karte** (entschieden: bald) | Havanna und Santo Domingo (Spanien), ein französischer und ein holländischer Hafen. Dann sind alle vier Kaperbriefe zu haben. Aufwand: neue Karte, alte Spielstände passen danach nicht mehr. |
| **Wetter** | Flaute und Sturm. Flaute macht langsam, Sturm schiebt Schiffe und versteckt sie. Baut auf dem Wind auf, den es schon gibt. |
| **Linienschiff und Handelsschiffe der Nationen** | Liegen im Grafikpaket bereit. Das Linienschiff als Geleit der Schatzflotte auf hoher Schwierigkeit. |

### Später oder nur bei Bedarf

- Eigener Schiffsname und eigene Flagge.
- Bedienung mit Maus oder Finger für Tablets.
- Zuschauer-Ansicht für den Fernseher im Wohnzimmer, die allen folgt.
- Enterkampf als kleines Spiel im Spiel. Das wäre ein großer Brocken, und der Kampf mit Breitseiten trägt bisher gut.

## 4. Einstellungsmenü: Entwurf

So könnte es aussehen. Die Bilder sind gezeichnet, nicht gebaut. Die Werte für „Seebär" im ersten Bild stammen von vor der Entscheidung, Blackbeard erst einmal leichter zu machen.

![Entwurf: Schwierigkeit](docs/entwurf-einstellungen-1.png)

![Entwurf: Spielstände und Statistik](docs/entwurf-einstellungen-2.png)

Geöffnet wird es mit dem Steuerrad-Symbol unten rechts neben Rangliste und Schatzkarte.

### Wer darf was?

Entschieden: eine vierstellige Spielleiter-Zahl, die beim Start des Servers festgelegt wird. Ansehen darf jeder, ändern nur, wer die Zahl kennt. Man tippt sie einmal je Rechner ein.

### Die fünf Bereiche

**Schwierigkeit** (gilt für alle, jederzeit änderbar)

- Drei Stufen: Leichtmatrose, Seebär (so wie jetzt), Piratenschreck. Was sie ändern, steht im ersten Bild.
- **Schonmodus je Kapitän.** Wer ihn hat, nimmt weniger Schaden und verliert beim Versenken keine Ladung. So können ein Achtjähriger und ein Erwachsener zusammen spielen, ohne dass einer sich langweilt oder der andere untergeht. Das halte ich für die wichtigste einzelne Einstellung.
- Schalter: Kämpfe unter Spielern, Szenenbilder (immer, nur beim ersten Mal, aus: so entschieden), Blackbeard an oder aus.

**Neues Spiel** (Startbedingungen)

- Startgold: 100, 300 oder 1000.
- Startschiff: Schaluppe oder Brigg.
- Länge der Kampagne: kurz (zwei Überfälle, erster nach fünf Minuten), mittel (so wie jetzt), lang (fünf Überfälle).
- „Alles neu" oder „Neue Kampagne, Kapitäne behalten Schiff und Bucht".
- Vor dem Neustart wird der laufende Stand von selbst gesichert.

**Spielstände**

- Der Server sichert weiter von selbst. Dazu kommen feste Stände mit Namen, höchstens zehn.
- Jede Zeile zeigt: Datum, Kapitäne, Blackbeards Stand, Festung.
- Laden ersetzt das Spiel für alle. Deshalb nur mit Spielleiter-Zahl und Rückfrage, und der laufende Stand wird vorher gesichert.

**Statistik**

- Je Kapitän: Spielzeit, gesegelte Strecke, abgefeuerte Kugeln und Trefferquote, versenkte Schiffe nach Art, wie oft selbst versenkt, Gewinn aus Handel, Schätze, Verwandte, Beiträge zur Insel.
- Für die Bande zusammen: Spielzeit, Festung, Schätze, abgewehrte Überfälle.
- Einiges davon wird schon gezählt (für die Rangliste). Strecke, Kugeln, Treffer und Handelsgewinn kämen neu dazu und zählen erst ab dem Einbau.

**Anzeige** (nur für den eigenen Rechner, ohne Spielleiter-Zahl)

- Schriftgröße: normal oder groß.
- Meldungen bleiben länger stehen.
- Weniger Effekte für schwache Rechner.
- Tastenhilfe ein oder aus.
- Später: Lautstärke für Musik und Geräusche.

### Entschieden zum Menü

| Frage | Entscheidung |
|---|---|
| Wer darf einstellen? | Eine vierstellige Spielleiter-Zahl. Ansehen darf jeder. |
| Wie wird die Schwierigkeit eingestellt? | Drei Stufen als Vorgabe (Leichtmatrose, Seebär, Piratenschreck), dazu darf der Spielleiter einzelne Werte selbst verstellen. |
| Schonmodus je Kapitän? | Ja, deutlich: halber Schaden, beim Versenken gehen weder Ladung noch Matrosen verloren. Der Spielleiter schaltet ihn je Kapitän an. |
| Was ist beim neuen Spiel wählbar? | Startgold (100, 300, 1000), Startschiff (Schaluppe oder Brigg), Länge der Kampagne (kurz, mittel, lang) und „Kapitäne behalten" als neue Kampagne. |
| Spielstände? | Im Spiel, bis zu zehn mit Namen: anlegen, laden, löschen. Laden nur mit Spielleiter-Zahl und Rückfrage, der laufende Stand wird vorher gesichert. |
| Was kommt in die Statistik? | Alles, was die Rangliste schon zählt, dazu Spielzeit und Strecke, Kugeln und Treffer mit Trefferquote, Handel (Gewinn und bestes Geschäft) und Pech und Pannen (selbst versenkt, auf Grund gelaufen). |
| Szenenbilder? | Einstellbar: immer, nur beim ersten Mal, aus. |
| Kämpfe unter Spielern? | Schalter im Menü, Vorgabe aus. |

### Reihenfolge

So hat es der Projektinhaber festgelegt:

1. **Einstellungsmenü,** in drei Schritten, jeder für sich testbar:
   1. Fenster, Anzeige, Lautstärke und Statistik. Ändert nichts am Spiel selbst.
   2. Spielleiter-Zahl, Schwierigkeit mit Stufen und einzelnen Reglern, Schonmodus, Schalter für Szenenbilder und Kämpfe unter Spielern. Die gewählten Werte stehen im Spielstand, die Dateien in `data/` bleiben die Vorgabe.
   3. Neues Spiel mit Startbedingungen, neue Kampagne, Spielstände. Der Server muss dafür ein laufendes Spiel austauschen können. Das ist der aufwendigste Teil.
2. **Größere Karte** mit mehr Häfen, auch einem holländischen. Alte Spielstände passen danach nicht mehr.
3. **Hilfen für Kinder:** Logbuch, Kapitänsprüfung, große Seekarte mit Namen, Preisbuch.
4. **Spieltest mit den Kindern.** Dabei sammeln, welche Aufgaben und Ereignisse ihnen fehlen.
5. **Mehr Inhalt:** Vorteile durch gutes Ansehen, Stammbaum der Familie, mehr Gerüchte, und was der Spieltest ergibt.
