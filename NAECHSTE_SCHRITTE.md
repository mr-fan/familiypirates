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
| 3 | Was bringt gutes Ansehen? | Drei Dinge: 10 Prozent bessere Preise in den Häfen der Nation, Hilfe ihrer Patrouillen, und der Gouverneur gibt öfter Hinweise oder Kartenteile. | getestet, in `main` |
| 4 | Welche Zeit? | „Anfang des 18. Jahrhunderts" statt „um 1700". | umgesetzt |
| 5 | Holländischer Hafen, größere Karte? | Die Karte bald erweitern. | umgesetzt auf dem Zweig `claude/karte`: die ganze Karibik mit zwölf Häfen, Willemstad ist holländisch |
| 6 | Was bringt die gerettete Familie? | Gerettete helfen in der Bucht, dazu eine Übersicht als Stammbaum (Großeltern, Tante, Onkel, Schwester, Bruder). Bilder dafür kommen vom Projektinhaber. | getestet, in `main`, mit den Bildern des Projektinhabers |
| 7 | Soll ein Überfall mehr kosten? | Nein. Nur Waren aus dem Lager, nie Gold, nie Gebäude. | bleibt so |
| 8 | Sollen Preise schwanken? | Nein. Feste Preise, dafür mehr Gerüchte: öfter, mehrere zugleich, auch „billig zu haben". | getestet, in `main` |
| 9 | 3D-Sequenzen? | Gestrichen. Die Szenenbilder bewegen sich leicht. | langsames Heranfahren umgesetzt, Funkeln und Wolken offen |
| 10 | Wie stark ist Blackbeard am Anfang? | Erst einmal leichter. | umgesetzt (weniger Rumpf, weniger Begleiter, 60 statt 45 Sekunden zum Abwehren, längere Pause) |
| 11 | Ton? | Der Projektinhaber lädt Musik und Geräusche hoch. | umgesetzt auf dem Zweig `claude/ton`. Die Musik liegt wegen ihrer Lizenz nicht im Repository, sondern im Ordner `musik/`. Lautstärke-Regler kommen mit dem Menü. |
| 12 | Wer darf einstellen? | Eine vierstellige Spielleiter-Zahl. Ansehen darf jeder. | kommt mit dem Menü |
| 13 | Stand nach `main`? | Ja, nach dem Test von Etappe 6. | läuft so: Nach jedem Test des Projektinhabers kommt der Stand nach `main` |
| 14 | Wie viele Kapitäne? | Bis zu vier. Die vierte Farbe ist Grün. | umgesetzt |
| 15 | Browsertests ins Projekt? | Ja. | umgesetzt: `npm run test:browser` |

Zu Nummer 3 ist gebaut: Wer bei einer Nation geachtet ist (ab +30), kann den Gouverneur nach Neuigkeiten fragen: welche Ware bald gesucht oder billig wird, wann die Schatzflotte kommt, manchmal ein geschenktes Kartenteil. Liegt in einer Taverne der Nation ein Kartenteil, gibt es das zum halben Preis.

## 3. Ideen für Verbesserungen

### Viel Wirkung, wenig Aufwand

| Idee | Warum |
|---|---|
| **Logbuch** (Taste `L`) | Alle Meldungen zum Nachlesen. Für langsame Leser das Wichtigste auf der Liste. |
| **Kapitänsprüfung** | Fünf kleine Aufgaben zum Einstieg: in See stechen, handeln, einen Piraten versenken, die Bucht ausbauen, die Schatzkarte öffnen. Jede gibt etwas Gold. |
| **Große Seekarte** (Taste `M`) | Die kleine Karte zeigt keine Namen. Eine große mit Häfen, Buchten, Schatzorten und einer Legende hilft beim Planen und beim Erdkunde-Lernen. |
| **Preisbuch** | Merkt sich die Preise aller besuchten Häfen. Macht Handel zum Rechnen und Planen statt zum Raten. |
| **Signale an die anderen** | Ohne Tippen: „Hilfe!", „Komm her!", „Danke!" als Knöpfe, dazu ein Ausrufezeichen auf der Seekarte der anderen. Ersetzt das Rufen durchs Haus. **Gebaut auf dem Zweig `claude/signale`**, dazu „Ahoi!". |
| **Schriftgröße und längere Meldungen** | Gehört ins Einstellungsmenü, Abschnitt 4. |
| **Namensschilder langer Schiffe** | Bei Galeone und Blackbeard sitzen Name und Balken ungünstig, wenn das Schiff quer fährt. Kleine Korrektur. |

### Größer, aber lohnend

| Idee | Warum |
|---|---|
| **Ton** | Kanonen, Wellen, Münzen, Musik. Macht mehr aus als jede andere einzelne Änderung. Hängt an den Dateien (Frage 11). |
| **Ereignisse auf See** | Strudel, Krake, Treibgut und Haiflosse liegen im Grafikpaket bereit. Treibgut zum Einsammeln, ein Strudel, der Schiffe dreht, eine Krake als seltener Schreck. **Getestet, in `main`.** |
| **Aufträge** | Beim Gouverneur und beim Piratenkönig: „Bring 10 Holz nach Santiago", „Versenke zwei Piraten", „Begleite ein Handelsschiff". Kurze Ziele für zwischendurch, mit Ansehen als Lohn. **Getestet, in `main`.** |
| **Mehr Karte** (entschieden: bald) | Havanna und Santo Domingo (Spanien), ein französischer und ein holländischer Hafen. Dann sind alle vier Kaperbriefe zu haben. Aufwand: neue Karte, alte Spielstände passen danach nicht mehr. |
| **Wetter** | Flaute und Sturm. Flaute macht langsam, Sturm schiebt Schiffe und versteckt sie. Baut auf dem Wind auf, den es schon gibt. |
| **Linienschiff und Handelsschiffe der Nationen** | Liegen im Grafikpaket bereit. Das Linienschiff als Geleit der Schatzflotte auf hoher Schwierigkeit. |

### Später oder nur bei Bedarf

- Eigener Schiffsname und eigene Flagge. **Getestet, in `main`.** (Menü, Reiter „Mein Schiff“)
- Karte zum Ausdrucken als Plakat in DIN A3 (Wunsch der Kinder). **Getestet, in `main`.**
- Bedienung mit Maus oder Finger für Tablets.
- Zuschauer-Ansicht für den Fernseher im Wohnzimmer, die allen folgt.
- Enterkampf als kleines Spiel im Spiel. **Getestet, in `main`** (Fechten mit Reimen).
- Weitere kleine Spiele im Spiel (Ideen): Angeln, Übungsduell in der Taverne.

## 4. Einstellungsmenü

Das Menü ist gebaut, auf dem Zweig `claude/einstellungen`. So sieht es aus:

![Schwierigkeit und Schonmodus](docs/menue-schwierigkeit.png)

![Statistik](docs/menue-statistik.png)

Was es kann, steht in `README.md` unter „Das Menü“. Wie es gebaut ist, steht in `KONZEPT.md` unter „Einstellungsmenü“.

Gegenüber dem Entwurf anders gelöst:

- Die Szenenbilder stellt jeder Kapitän für seinen eigenen Rechner ein, nicht der Spielleiter für alle. So kann ein Kind sie behalten, während ein Erwachsener sie abschaltet.
- „Große Schrift“ wirkt auf Meldungen, Hinweise, Szenentexte, Rangliste, Schatzkarte und das Menü. Die Tafeln im Hafen und in der Bucht und die Anzeige auf See (Gold, Laderaum, Namen über den Schiffen) wachsen noch nicht mit.
- Ein Logbuch ist nicht dabei. Es gehört zu den Hilfen für Kinder (Schritt 3 der Reihenfolge).

Noch nicht von einem Menschen gespielt: Die Werte der Stufen „Leichtmatrose“ und „Piratenschreck“ sind geschätzt. Sie stehen in `data/settings.json` und lassen sich dort ändern.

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

1. **Einstellungsmenü** (getestet, in `main`). Geplant waren drei Schritte:
   1. Fenster, Anzeige, Lautstärke und Statistik. Ändert nichts am Spiel selbst.
   2. Spielleiter-Zahl, Schwierigkeit mit Stufen und einzelnen Reglern, Schonmodus, Schalter für Szenenbilder und Kämpfe unter Spielern. Die gewählten Werte stehen im Spielstand, die Dateien in `data/` bleiben die Vorgabe.
   3. Neues Spiel mit Startbedingungen, neue Kampagne, Spielstände. Der Server muss dafür ein laufendes Spiel austauschen können. Das ist der aufwendigste Teil.
2. **Größere Karte** (getestet, in `main`): die ganze Karibik mit zwölf Häfen. Alte Spielstände laden weiter, die Schiffe rücken an ihren neuen Platz. Dazu zwei Wünsche des Projektinhabers aus dem Test des Menüs: Der Knopf unten rechts heißt „Fracht“ und zeigt Laderaum und Schatzkarte zusammen, und in der ganzen Karibik gibt es Verstecke zum Beanspruchen. Die Heimatbuchten bleiben beieinander.
   - Annahmen, die noch niemand gespielt hat: Ein Versteck kostet 150 Gold und 10 Holz, verlangt Haupthaus Stufe 2 und ist für alle Kapitäne sicher, nicht nur für den Besitzer. Es gibt 12 Handelsschiffe, 8 Piraten und je Hafen eine Patrouille. Die Preise der neuen Häfen sind geschätzt: Die weiten Wege (Tuch und Kanonen aus Willemstad nach Portobelo) lohnen sich mehr als die kurzen.
3. **Hilfen für Kinder** (getestet, in `main`): Logbuch, Kapitänsprüfung, große Seekarte mit Namen, Preisbuch. Dazu auf Wunsch eine einfache Anzeige am eigenen Schiff, ob die Kanonen geladen sind. Vorher, nach dem Test der großen Karte: Patrouillen sehen bei Verbündeten und Kaperfahrern weg, und es gibt mehr Wege zu Ansehen.
   - Nach dem Test der Hilfen (getestet, in `main`): Signale an die anderen, neue Symbolleiste mit den Bildern des Projektinhabers (Seekarte, Logbuch mit Rangliste, Fracht mit Schatzkarte, Einstellungen, kein Knopf mehr für den Ton), Seilrahmen um die kleine Seekarte, Hinweise unten auf einem Banner, breiterer Handelsposten, drei Häfen mehr (Trujillo, Oranjestad, Cumaná). Die Preise der neuen Häfen sind geschätzt.
   - Danach, noch vor dem Test: vier neue Rahmen des Projektinhabers eingebaut (Seil mit Ankern, Pergament, Holz, gerades Banner), die älteren Rahmen sind entfernt. Die Signale stehen jetzt in der linken unteren Ecke, der Status (Gold, Laderaum, Crew, Rumpf, Segel, Fahrt) ist ins Buch gewandert. Der Ton beim Zuklappen lässt sich im Menü aussuchen.
   - Dazu 22 Geräusche des Projektinhabers (Kanonen, Untergänge, Ereignisse, Fenster, Endlosschleifen an Land), eingebaut ohne Änderung an Regeln oder Netzwerk. Die Lautstärken sind geschätzt und noch nicht abgehört.
   - Offen: Ob Segel und Fahrt auf See fehlen, zeigt der Spieltest. Falls ja, wäre eine kleine Anzeige am Schiff die Lösung, kein Text am Rand.
4. **Spieltest mit den Kindern** (läuft jetzt, mit dem Stand aus `main`). Dabei sammeln, welche Aufgaben und Ereignisse ihnen fehlen. Offene Punkte aus dem Bau, auf die es sich zu achten lohnt: Lautstärke der neuen Geräusche, ob Segel und Fahrt auf See fehlen, die geschätzten Preise der drei neuen Häfen.
   - Während des Spieltests gebaut (getestet, in `main`): Stammbaum mit sechs Verwandten je Kapitän, Vorteile in der Bucht, ein Fest je Kapitän. Hilferufe kommen umso öfter, je mehr Verwandte fehlen (80 % bei sechs bis 35 % bei zwei oder einem). Die Vorteile sind Startwerte.
   - Die Bilder des Projektinhabers sind eingebaut: sechs Porträts und ein leeres, je Verwandtem ein Fundbild am Strand, zwei Festbilder (Kapitänin und Kapitän) und ein Seil für die Verbindungen im Stammbaum. Dazu die Wahl „Kapitän oder Kapitänin“ im Menü.
5. **Mehr Inhalt**, in dieser Reihenfolge vom Projektinhaber festgelegt:
   - Ereignisse auf See (getestet, in `main`): Treibgut, Haie, Strudel, Krake. Häufigkeit, Belohnung und Schaden sind Startwerte. Die eigenen Geräusche dafür (Krake, Strudel, Treibgut) sind eingebaut (getestet, in `main`).
   - Aufträge und Begegnungen auf See (getestet, in `main`): neun Arten von Aufträgen, Schiffbrüchige, Delfine, Wal, Marktschiff, Geisterschiff, Flaute und Sturm. Häufigkeit und Lohn sind Startwerte. Der Spieltest läuft gut: Erfolge machen Spaß, die Ereignisse kommen nicht zu oft, und auf See wird es nicht mehr langweilig. Die eigenen Geräusche dafür sind eingebaut (getestet, in `main`), und auf dem Floß wechseln sich Frauen und Männer ab. Weitere Ideen sammelt der Projektinhaber mit den Kindern.
   - 13 neue Schatzorte in der ganzen Karibik (getestet, in `main`). Dazu passt die große Seekarte jetzt ganz auf den Bildschirm.
   - Gutes Ansehen und mehr Gerüchte (getestet, in `main`): Vorteile ab +30, bis zu vier Angebote zugleich. Startwerte, auf die es sich zu achten lohnt: Wie schnell sind die Kinder geachtet (ein Pirat bringt 3, ein Auftrag 5 Punkte)? Sind vier Angebote zu viel? Reichen acht Minuten zwischen zwei Neuigkeiten?
   - Entern und Fechten mit Reimen (getestet, in `main`). Startwerte, auf die es sich zu achten lohnt: Ist die Beute zu groß? Sind die Sprüche für Achtjährige zu schwer oder für Erwachsene zu leicht? Dauert ein Kampf zu lang? Für das Klirren der Säbel dient ein Geräusch von Kenney als Ersatz.
   - Eigene Sprüche dichten (getestet, in `main`). Zu beobachten: Kommen eigene Sprüche zu oft oder zu selten (`ownShare` in `data/fencing.json`, jetzt 35 %)?
   - Stimmen beim Fechten (getestet, in `main`). Zu beobachten: Versteht man das Reimwort? Ist Blackbeard zu langsam oder zu gruselig? Einzelne Stimmen lassen sich mit `tools/stimmen_erzeugen.mts` neu sprechen.
   - Stimmen an Land und bei Signalen (getestet, in `main`). Wer ins Wasser fällt, platscht jetzt wie ein untergehendes Schiff. Zu beobachten: Redet jemand zu oft?
   - Stimmen für Blackbeard und die Verwandten (getestet, in `main`).
   - Übungsduell in der Taverne: zurückgestellt (Entscheidung des Projektinhabers: nicht spannend genug).
   - Säbelklirren beim Fechten: drei eigene Geräusche, ausgesucht vom Projektinhaber (getestet, in `main`).
   - Das Meer ist zu hören: Wellen, Fahrt, Holz und Segel mit eigenem Regler (getestet, in `main`). Zu beobachten: Ist es neben der Musik zu laut oder zu leise? Knarrt es zu oft?
   - Rätsel am Schatzort (getestet, in `main`): Labyrinth, heiß oder kalt, Schloss knacken. Zu beobachten: Ist „leicht“ für Achtjährige leicht genug, und macht „schwer“ den Erwachsenen Spaß? Hilft der Papagei zu früh oder zu spät (`hintAfter`)?
   - Schwarzer Pirat, das Kartenspiel in den Tavernen (getestet, in `main`). Zu beobachten: Dauert eine Runde zu lang (`drawSeconds`, `showSeconds`)? Reden die Gäste zu viel?
   - Sonderaufträge, die Rettungsmissionen (gebaut auf dem Zweig `claude/rettungsmission`, noch nicht getestet). Zu beobachten: Kommen sie oft genug (`pauseSeconds`, `offerSeconds`)? Ist die Jagd spannend oder zu lang (`pace`, `lamePace`)?
   - Danach offen: was der Spieltest ergibt.
