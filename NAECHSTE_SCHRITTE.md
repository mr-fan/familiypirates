# Nächste Schritte

Stand nach Etappe 6. Diese Datei ist eine Vorlage zum Entscheiden: offene Fragen, Ideen für Verbesserungen und ein Entwurf für das Einstellungsmenü. Nichts davon ist gebaut. Zu jedem Punkt steht, was ich empfehle.

## 1. Zielgruppe: 8 bis 99 Jahre

Das ist jetzt im Konzept und in den Projektregeln vermerkt. Daraus folgt für mich:

- **Lesen.** Achtjährige lesen langsam. Meldungen verschwinden zurzeit nach 7 Sekunden, und manche Szenentexte sind lang. Das Spiel braucht ein Logbuch zum Nachlesen und kürzere Sätze mit dem Wichtigsten zuerst.
- **Unterschiedliches Können.** Ein Kind und ein Erwachsener im selben Meer brauchen unterschiedliche Härte. Ein Schwierigkeitsgrad für alle reicht nicht. Ich schlage zusätzlich einen Schonmodus je Kapitän vor (Abschnitt 4).
- **Frust.** Die Regel „nie den ganzen Fortschritt verlieren" bleibt. Neu dazu: Das Spiel sollte nach einem Verlust immer sagen, was man als Nächstes tun kann.
- **Einstieg.** Es gibt keine Einführung. Wer neu ist, weiß nicht, wozu Bucht, Kaperbrief oder Schatzkarte gut sind. Eine kurze Kapitänsprüfung mit fünf Aufgaben würde das lösen.
- **Lernen.** Die echte Karte, die Sätze zur Geschichte und die Himmelsrichtungen in den Gerüchten passen gut zu diesem Alter. Davon darf es mehr geben.

## 2. Offene Fragen

### Aus dem Konzept

| Frage | Meine Empfehlung |
|---|---|
| Wie lang soll eine Partie sein? | Kampagne über mehrere Abende. Mit den jetzigen Werten dauert es etwa 35 Minuten reine Spielzeit von der ersten Burg bis zum großen Angriff, wenn die Festung dann schon steht. Die Länge sollte man im Menü wählen können (kurz, mittel, lang). |
| Dürfen Spieler sich gegenseitig angreifen, auch in der Bucht? | Bleibt aus. Wenn es jemand einschaltet, dann nie in Buchten und Häfen. Das ist schon so gebaut. |
| Was passiert nach dem Sieg über Blackbeard? | Zurzeit freies Spiel. Besser: Im Menü „Neue Kampagne" anbieten, bei der die Kapitäne Schiff und Bucht behalten und Blackbeard stärker zurückkommt. |

### Annahmen aus Etappe 5 und 6, die du bestätigen oder ändern solltest

1. **„Burg ausgebaut".** Ich habe es doppelt umgesetzt: Blackbeard kommt erst, wenn ein Kapitän Mauer und Turm hat, und der große Angriff wartet auf Stufe 1 der Festung auf Tortuga. Stimmt das so, oder meintest du nur eines von beiden?
2. **Szenenbilder bei jedem Angriff.** Im zweistündigen Probelauf gab es etwa alle fünf Minuten ein Vollbild (Blackbeard und Schatzflotte). Beim ersten Mal ist das spannend, später stört es vielleicht. Empfehlung: einstellbar machen (immer, nur beim ersten Mal, aus).
3. **Ansehen.** Wer ein Schiff versenkt, verliert nur bei dessen Nation Ansehen. Gutes Ansehen bringt bisher nichts außer Ruhe vor den Patrouillen. Soll gutes Ansehen etwas bringen, zum Beispiel bessere Preise?
4. **Blackbeard und die Zeit.** Er lebte 1716 bis 1718, das Spiel spielt „um 1700". Die Bündnisse folgen dem Krieg ab 1701. Mir scheint das stimmig genug. Wenn du es genau willst, nennen wir die Zeit „Anfang des 18. Jahrhunderts".
5. **Holländischer Kaperbrief.** Das Bild liegt bereit, aber es gibt keinen holländischen Hafen. Dafür müsste die Karte wachsen (siehe Abschnitt 3).
6. **Verschollene Familie.** Jede Rettung ist ein einzelnes Ereignis mit Gold. Soll die Familie nach und nach zusammenkommen und etwas Bleibendes bringen, zum Beispiel einen Verwandten, der in der Bucht hilft?
7. **Überfall auf eine Bucht.** Er kostet nur Waren aus dem Lager, die Trümmer sind nur Schmuck. Reicht das, oder soll ein Gebäude danach repariert werden müssen?
8. **Preise.** Nur die gesuchte Ware ändert ihren Preis. Sollen alle Preise mit der Zeit schwanken?
9. **3D-Sequenzen.** Deine Szenenbilder erfüllen diesen Zweck. Empfehlung: aus dem Konzept streichen.

### Technik und Ablauf

10. **Balance.** Alle Stärken und Zeiten sind geschätzt und nur mit Computer-Kapitänen erprobt, die planlos fahren. Ob Blackbeard für echte Spieler zu leicht oder zu schwer ist, zeigt erst euer Test. Bitte notieren, wo es hakt.
11. **Ton.** Die Lizenz des Musikpakets konnte ich nicht prüfen, weil die Seite von hier aus nicht erreichbar ist. Wenn du die Dateien herunterlädst und die Lizenz passt, baue ich Musik und Geräusche ein.
12. **Wer darf einstellen?** Siehe Abschnitt 4. Das ist die wichtigste Frage fürs Menü.
13. **Zweige in Git.** Jede Etappe liegt auf einem eigenen Zweig, `main` enthält nur den Anfang. Soll ich den Stand nach deinem Test nach `main` übernehmen?
14. **Mehr als drei Spieler.** Die Zahl ist einstellbar, aber es gibt nur drei Schiffsfarben und sechs Buchten. Wie viele sollen es höchstens werden?
15. **Browsertests.** Meine Durchläufe im Browser liegen nur bei mir und nicht im Projekt. Soll ich sie ins Projekt übernehmen, damit sie bei jeder Änderung mitlaufen?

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
| **Mehr Karte** | Havanna und Santo Domingo (Spanien), ein französischer und ein holländischer Hafen. Dann sind alle vier Kaperbriefe zu haben. Aufwand: neue Karte, alte Spielstände passen danach nicht mehr. |
| **Wetter** | Flaute und Sturm. Flaute macht langsam, Sturm schiebt Schiffe und versteckt sie. Baut auf dem Wind auf, den es schon gibt. |
| **Linienschiff und Handelsschiffe der Nationen** | Liegen im Grafikpaket bereit. Das Linienschiff als Geleit der Schatzflotte auf hoher Schwierigkeit. |

### Später oder nur bei Bedarf

- Eigener Schiffsname und eigene Flagge.
- Bedienung mit Maus oder Finger für Tablets.
- Zuschauer-Ansicht für den Fernseher im Wohnzimmer, die allen folgt.
- Enterkampf als kleines Spiel im Spiel. Das wäre ein großer Brocken, und der Kampf mit Breitseiten trägt bisher gut.

## 4. Einstellungsmenü: Entwurf

So könnte es aussehen. Die Bilder sind gezeichnet, nicht gebaut.

![Entwurf: Schwierigkeit](docs/entwurf-einstellungen-1.png)

![Entwurf: Spielstände und Statistik](docs/entwurf-einstellungen-2.png)

Geöffnet wird es mit dem Steuerrad-Symbol unten rechts neben Rangliste und Schatzkarte.

### Wer darf was?

Das Spiel läuft auf einem Server ohne Bildschirm, also kann „wer am Server sitzt" nicht die Regel sein. Drei Möglichkeiten:

| Möglichkeit | Vorteil | Nachteil |
|---|---|---|
| **A. Spielleiter-Zahl** (empfohlen) | Eine vierstellige Zahl, die du beim Start des Servers festlegst. Ansehen darf jeder, ändern nur, wer die Zahl kennt. | Man muss sie einmal je Rechner eintippen. |
| B. Jeder darf alles | Am einfachsten. | Ein Klick auf „Neues Spiel" löscht den Abend. |
| C. Abstimmung | Lehrreich und fair. | Umständlich, wenn nur zwei spielen. |

### Die fünf Bereiche

**Schwierigkeit** (gilt für alle, jederzeit änderbar)

- Drei Stufen: Leichtmatrose, Seebär (so wie jetzt), Piratenschreck. Was sie ändern, steht im ersten Bild.
- **Schonmodus je Kapitän.** Wer ihn hat, nimmt weniger Schaden und verliert beim Versenken keine Ladung. So können ein Achtjähriger und ein Erwachsener zusammen spielen, ohne dass einer sich langweilt oder der andere untergeht. Das halte ich für die wichtigste einzelne Einstellung.
- Schalter: Kämpfe unter Spielern, Szenenbilder (immer, nur beim ersten Mal, aus), Blackbeard an oder aus.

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

### Wie ich es bauen würde

In drei Schritten, jeder für sich testbar:

1. **Fenster, Anzeige und Statistik.** Das Steuerrad, das Fenster mit den fünf Bereichen, die Einstellungen für den eigenen Rechner und die Statistik. Ändert nichts am Spiel selbst und ist ohne Risiko.
2. **Spielleiter-Zahl und Schwierigkeit.** Die Stufen und der Schonmodus. Die gewählten Werte stehen im Spielstand, die Dateien in `data/` bleiben die Vorgabe.
3. **Neues Spiel und Spielstände.** Der Server muss dafür ein laufendes Spiel austauschen können. Das ist der aufwendigste Teil.

Das Logbuch aus Abschnitt 3 würde ich in Schritt 1 gleich mitbauen, weil es dieselbe Art Fenster ist.

### Was du dafür entscheiden müsstest

1. Wer darf einstellen: A, B oder C?
2. Passen die drei Stufen und ihre Werte, oder willst du andere Regler?
3. Schonmodus je Kapitän: ja oder nein? Wenn ja, wie stark?
4. Welche Startbedingungen sollen wählbar sein?
5. Wie viele Spielstände, und soll Laden wirklich im Spiel gehen oder nur am Server?
6. Welche Zahlen gehören in die Statistik?
7. Reihenfolge: erst das Menü, erst Ton oder erst eine der Ideen aus Abschnitt 3?
