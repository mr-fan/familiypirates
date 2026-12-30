# Projektregeln

Piratenbande der Karibik: ein Piratenspiel fürs Heim-LAN. Die Idee, die Etappen und offene Fragen stehen in `KONZEPT.md`. Diese Datei hält fest, was beim Weiterbauen immer gilt.

## Arbeitsweise

- Es wird Etappe für Etappe gebaut. Die nächste Etappe beginnt erst, wenn der Nutzer die vorige selbst getestet hat. Nichts aus späteren Etappen vorziehen.
- Punkte mit **[Vorschlag]** in `KONZEPT.md` sind nicht entschieden. Vor dem Umsetzen nachfragen oder die Annahme klar benennen.
- Stand: Etappe 1 (segeln, sich sehen, Wiedereinstieg), Etappe 2 (Häfen, Handel, Gold, Speicherstand), Etappe 3 (Breitseiten, Schaden, Computerschiffe, Beute, Wind) und Etappe 4 (Schiffsausbau, Crew, eigene Bucht, Pirateninsel) sind umgesetzt. Dazu Startbild und Hafenansicht mit Hafen, Taverne und Gouverneur. Ein Zwischenschritt vor Etappe 5 hat die Grafiken aus dem Paket Piratenspiel-Assets eingebaut: Schiffsklassen, Gebäudebilder, Landschaft, Städte und Effekte. Etappe 5 (Schatzkarte in drei Teilen, Schatzflotte, Gerüchte und gesuchte Waren, Szenenbilder) und Etappe 6 (Ansehen und Kaperbriefe, der böse Pirat mit Überfällen und Endkampf, Rangliste) sind umgesetzt, dazu Ton und das Einstellungsmenü. Was als Nächstes kommt und was dazu entschieden ist, steht in `NAECHSTE_SCHRITTE.md`.
- Welcher Bereich der Hafenansicht in welcher Etappe Inhalt bekommt, steht in `KONZEPT.md` unter „Hafenansicht“.

## Befehle

```bash
npm start          # baut die Webseite und startet den Server (Port 3000)
npm run dev        # Server mit Neustart bei Änderungen plus Vite auf Port 5173
npm test           # Vitest
npm run typecheck  # tsc --noEmit
```

Vor jedem Abschluss müssen `npm run typecheck` und `npm test` fehlerfrei durchlaufen.

`npm run test:browser` spielt das Spiel zusätzlich im Browser durch (`tests/browser/`, etwa eine Viertelstunde, braucht Playwright mit Chromium). Vor dem Abschluss einer Etappe laufen lassen. Neue Abläufe bekommen dort einen eigenen Durchlauf und einen Eintrag in `alle.mjs`. Es laufen zwei gleichzeitig: Jeder Durchlauf nimmt seinen Port aus `TEST_PORT` und hat einen eigenen Spielstand. Außer in `see`, `begegnungen` und `wal_und_geist` ist die See ruhig (eigene Kopie von `data/`), damit Ereignisse nicht dazwischenkommen.

## Netzwerkregeln (nicht verhandelbar)

1. Der Server entscheidet alles: Positionen, Treffer, Gold, Beute.
2. Clients schicken nur Eingaben (Ruder, Segel, später Feuern), nie Positionen oder Ergebnisse.
3. Clients zeigen Schiffe geglättet an (`client/src/interpolation.ts`). Auch das eigene Schiff kommt vom Server.
4. Bei einem Verbindungsabbruch bleibt der Spielstand erhalten, Wiedereinstieg über Name und Kennzeichen.
5. Der Server prüft jede Nachricht in `parseClientMsg` (`shared/protocol.ts`) und verwirft ungültige. Neue Nachrichten bekommen dort ihre Prüfung und einen Test in `tests/protocol.test.ts`.
6. Spielwerte (Preise, Schiffe, Gebäude, Karte) liegen in `data/*.json`, nicht im Code. `server/src/config.ts` prüft sie beim Start mit verständlichen Fehlermeldungen.

Ändert sich das Nachrichtenformat, wird `PROTOCOL_VERSION` in `shared/protocol.ts` erhöht.

## Technik

- TypeScript überall, Node.js ab 22.12, Phaser 4 (nicht 3: bei Unsicherheit in `node_modules/phaser/skills/` nachlesen), Vite, `ws`.
- Phaser läuft nur im Client. `server/` und `shared/` importieren weder Phaser noch Browserfunktionen. `shared/` importiert auch nichts aus Node.
- Die Simulation (`server/src/game.ts`, `world.ts`) kennt kein Netzwerk und läuft im festen Takt aus `data/game.json`. So bleibt sie direkt testbar.
- Importe mit Dateiendung `.ts`. Nur löschbare TypeScript-Syntax (keine `enum`, keine Parameter-Eigenschaften im Konstruktor).
- Nichts wird zur Laufzeit aus dem Internet geladen: keine CDN-Links, keine Webfonts. Alle Dateien liefert der eigene Server aus.
- Keine Browserfunktionen, die HTTPS voraussetzen (z. B. `crypto.randomUUID`, Service Worker, Zwischenablage). Das Spiel läuft über einfaches HTTP im LAN.
- Der Server ist nur fürs Heimnetz. Trotzdem: Eingaben prüfen, keine Dateien außerhalb von `client/dist` ausliefern.

## Karte und Grafik

- Die Karte zeigt die echte Karibik am Anfang des 18. Jahrhunderts mit echten Insel- und Hafennamen, keine Fantasienamen. Der Ausschnitt reicht von Yucatán bis Barbados (124 × 72 Blöcke, `region` in `data/world.json`) und hat fünfzehn Häfen. Neue Häfen ans Ende von `data/ports.json` hängen.
- Geschichtliche Angaben (Nation, Gründungsjahr, Ereignisse) in `data/ports.json` müssen stimmen. Nur schreiben, was sicher belegt ist, lieber einen Satz weniger.
- Grafiken: Kenney Pirate Pack (CC0) in `client/public/assets/kenney_pirate_pack/`. Keine Grafiken, Figuren oder Texte aus Sid Meier's Pirates! oder anderen Spielen.
- Die Karte ist ein Raster aus 64-Pixel-Kacheln. In `data/world.json` steht ein Zeichen in `rows` für einen Block aus `blockTiles` × `blockTiles` Kacheln (mindestens 2), weil die Küstenkacheln nur für mindestens zwei Kacheln breites Land passen.
- `rows` wird mit `tools/karte_erzeugen.py` aus Natural-Earth-Daten erzeugt. Nachbesserungen gehören in `tools/karte_korrekturen.json` (mit Längen- und Breitengrad), nicht von Hand in `rows`, sonst gehen sie beim nächsten Erzeugen verloren.
- Ändert sich der Ausschnitt, verschieben sich alle Kacheln: Startplätze, Beschriftungen, Buchten, Verstecke, Schatzorte, Häfen und der Weg der Schatzflotte müssen mitwandern. Spielstände tragen ihren Ausschnitt (`region`) und werden beim Laden verschoben (`savedShift` in `game.ts`). Ein Spielstand ohne Angabe stammt von der ersten Karte (`FIRST_REGION`). Die Reihenfolge der Buchten und Verstecke nie ändern: Spielstände merken sich ihre Nummern.
- Häfen, die auf kleinen Inseln liegen, brauchen drei mal drei Blöcke, sonst hat die Stadt keinen Platz (`tests/scenery.test.ts` prüft das). Zu kleine Inseln werden in `tools/karte_korrekturen.json` vergrößert, mit Begründung.
- Die Karte ist groß: Was über alle Häfen, Buchten oder Dinge auf der Karte läuft, darf nicht in jedem Schritt oder Bild alles durchsuchen. Der Server findet Becken über Felder (`basinAt` in `economy.ts`), der Client zeigt feste Dinge nur in den Feldern rund um den Bildausschnitt (`fixedThing` und `showNearbyThings` in `SeaScene.ts`). Flächen, die sich nicht ändern (die Seekarte), werden einmal gemalt und als Bild gezeigt.
- Verstecke (`hideouts` in `data/world.json`, Regeln in `data/game.json`) stehen in `economy.ts`. Sicher ist ein Versteck erst, wenn es jemandem gehört: `game.inBasin` fragt `economy.safeAt`.
- Land am Kartenrand geht gedanklich außerhalb weiter (Kuba endet nicht am Rand). Server und Client rechnen das gleich.
- Welche Kachel wohin gehört, steht in `client/src/tiles.ts` (Nummern wie in `tile_01.png` bis `tile_96.png`). Gezeichnet wird mit Phasers normaler Kachellage, nicht mit `TilemapGPULayer`: Die war ohne Grafikkarte fünfmal langsamer.
- Äußere Ecken des Landes sind in der Grafik rund. `server/src/world.ts` rechnet sie deshalb als Viertelkreis.
- Die Schiffsbilder zeigen mit dem Bug nach unten. Kurs 0 heißt nach Osten, Winkel im Uhrzeigersinn, y wächst nach unten.

## Handel und Spielstand

- Häfen stehen in `data/ports.json`, Waren in `data/goods.json`. Im selben Hafen darf der Verkaufspreis nie über dem Kaufpreis liegen (wird beim Start geprüft).
- Gehandelt wird nur im Hafenbecken (`tradeRange` um `dock`). Der Server prüft Abstand, Gold, Laderaum und Ladung selbst. Gold und Ladung erfährt nur der Spieler selbst (Nachricht `you`).
- Der Spielstand liegt in `save/spielstand.json` (nicht in Git). Gespeichert wird alle `saveIntervalSeconds` und beim Beenden. Neue Werte am Spieler gehören in `exportState` und `importState` (`server/src/game.ts`) und bekommen einen Test in `tests/save.test.ts`.
- `importState` muss alte und beschädigte Spielstände verkraften: fehlende Felder bekommen Vorgabewerte, Unbrauchbares wird übersprungen.

## Kampf, Wind und Computerschiffe

- Alle Schiffe (Spieler und Computer) sind ein `Vessel` und fahren mit denselben Regeln (`server/src/game.ts`). Die Steuerung der Computerschiffe (`server/src/npc.ts`) setzt nur Ruder, Segel und Feuer, wie ein Spieler auch.
- Kugeln fliegen und treffen nur auf dem Server. Clients bekommen sie in der Zustandsmeldung und glätten sie wie Schiffe.
- Hafenbecken sind sichere Zonen (`inBasin`): kein Feuern, kein Schaden, Reparatur nur für Spieler.
- Wer wen treffen darf, steht an einer Stelle: `canDamage`. Spieler gegen Spieler nur mit `pvp: true`.
- Was im Spiel passiert (Treffer, Beute, Meldungen), sammelt `Game` als Ereignisse. `server/src/net.ts` verteilt sie nach jedem Schritt.
- Zufall kommt immer aus `game.random`, nie direkt aus `Math.random`. So bleiben Tests mit `seededRandom` wiederholbar.
- Wegsuche auf dem groben Kartenraster in `server/src/nav.ts`. Neue Karten oder Häfen mit `tests/npc.test.ts` prüfen: Die Computerschiffe müssen zehn Minuten fahren, ohne festzustecken. Enge Durchfahrten (schmaler als zwei Blöcke) vermeiden.
- Kindgerecht: Versenkt werden kostet nur einen Teil der Ladung, nie Gold. (Gold verlieren kann man nur freiwillig, am Kartentisch.) Neue Kapitäne starten im sicheren Hafenbecken.

## Entern und Fechten

- Regeln in `server/src/boarding.ts`, Werte, Gegner und Sprüche in `data/fencing.json`, Fenster in `client/src/fencePanel.ts`, Spruchbuch in `client/src/sayingsBook.ts` (Reiter „Sprüche“).
- Kennungen der Sprüche (`id`) nie umbenennen: Sie stehen als `player.sayings` in Spielständen. Neue Sprüche anhängen. `rhyme` muss bei allen Sprüchen gleich sein, deren Antworten sich aufeinander reimen, sonst gäbe es zwei richtige Antworten.
- Sprüche sind eigene, nie aus anderen Spielen. Frech ja, verletzend nein, keine Witze über Mütter, passend für Kapitän und Kapitänin (`tests/boarding.test.ts`).
- Der Server schickt nie mit, welche Antwort richtig ist. Das steht erst in `last` nach der Wahl. (Die Sprüche mit Antworten kennt der Client fürs Spruchbuch. Das ist für die Familie in Ordnung.)
- Wer ficht, hat ein stehendes, geschütztes Schiff: `boarding.holds` (für Kapitäne `game.isBusy`) fragen alle, die Schiffe bewegen oder treffen. Kein Zeitdruck, nur `idleSeconds` gegen vergessene Kämpfe.
- Ein geentertes Schiff bleibt nicht auf See (Wunsch nach dem Spieltest): Es liegt noch acht Sekunden still und sinkt dann (`npcs.scuttle`). Nach einem verlorenen Kampf fährt es ganz normal weiter und lässt sich nur eine Weile nicht entern (`noBoarding`).
- Versenken und Entern laufen beide über `defeatNpc` in `game.ts`. Neue Folgen eines Siegs gehören dorthin.
- Figuren: `client/public/assets/fechten/<Figur>.webp`, sechs Posen von 560 × 480 nebeneinander, Blick nach rechts, Füße bei 210 / 470. Neue Figuren macht `tools/figuren_freistellen.py` aus einem Bogen auf Magenta. Der Gegner wird gespiegelt, deshalb keine Schrift auf der Kleidung.
- Eigene Sprüche der Kinder: `server/src/ownSayings.ts`, gespeichert in `save/sprueche.json`, nicht im Spielstand. Sie überleben ein neues Spiel: Jedes neue `Game` in `server.ts` bekommt dasselbe `OwnSayings`. Kennungen `eigen_<Nummer>` werden nie zweimal vergeben.
- Das ist der einzige freie Text, den andere Kinder lesen (Entscheidung des Projektinhabers: sofort dabei, mit Namen, löschen dürfen Dichter und Spielleiter). Daraus keinen Chat machen.
- Ob sich etwas reimt, schätzt `shared/rhyme.ts` nach dem Klang. Es warnt nur und verbietet nie. Falsche Antworten zu eigenen Sprüchen prüft `soundsAlike`.
- Solange jemand dichtet, bekommt das Schiff keine Tasten (`logbook.isWriting` in `SeaScene.syncKeyboard`). Neue Eingabefelder brauchen dasselbe.
- Stimmen: Texte und Dateinamen in `client/src/voiceLines.ts`, Aufnahmen in `client/public/assets/stimmen/`, abgespielt mit `sound.speak` (es redet immer nur eine). Wer Sprüche, Ausrufe oder Floskeln ändert, erzeugt die Aufnahmen neu (`tools/stimmen_erzeugen.mts`, kostet etwas Geld: vorher fragen). `tests/voices.test.ts` vergleicht jeden Text mit `stimmen/texte.json`.
- Stimmen an Land: `LAND_LINES` und `taskTexts` in `voiceLines.ts`, ausgelöst in `portPanel.ts` (`greet` beim Betreten, `announce` beim Aufklappen einer Tafel, je Landgang einmal). Begrüßungen sind nur Stimmung. Was man wissen muss, steht immer auch auf einer Tafel. Die Tafel „Aufgaben der Bande“ und ihre Aufnahmen kommen aus denselben Texten. Namen aus `data/` (Blackbeard, Festungsstufen) stecken in den Aufnahmen.
- Signale sprechen mit der Stimme dessen, der ruft (`SignalledMsg.female`), unterbrechen aber niemanden an Land oder beim Fechten (`sound.isSpeaking`). Nur ein älteres Signal lösen sie ab.
- Blackbeard und die Verwandten: `STORY_LINES` in `voiceLines.ts`. Ihre Stimme hängt immer an einer Meldung oder einem Szenenbild (`say` an `toast`, `toastAll`, `scene`), nie allein, damit alles auch zu lesen ist. Der Server schickt nur wer, welcher Anlass und die wievielte Runde (`Say`): So hören alle PCs im Raum denselben Satz. Zu einem Ereignis mit Bild und Meldung gehört `say` nur ans Bild. Abgespielt wird in `main.ts` (`tell`): beim Fechten nie, bei einer Meldung nur, wenn sonst niemand redet. Eine neue Art Verwandter ohne Aufnahme bleibt still, `tests/voices.test.ts` meldet es.
- Selbst gedichtete Sprüche werden nicht vertont. Dafür ruft die Stimme eine Floskel (`OWN_INTRO`, Idee des Projektinhabers).
- Nichts darf von den Stimmen abhängen: `speak` gibt 0 zurück, wenn es still bleibt, und jeder Text steht auch im Bild. Der Säbelhieb wartet, bis der Kapitän ausgeredet hat, abkürzen geht immer.
- Szenenbilder warten, solange gefochten wird (`scenePanel.hold`).

## Ausbau, Buchten und Pirateninsel

- Alles dazu steht in `server/src/economy.ts`: Schiff ausbauen, Crew anheuern, Gebäude bauen, Lager, Einzahlen auf der Pirateninsel, Türme.
- Schiffe zum Kaufen sind die Einträge in `data/ships.json` mit `price`. `needsYard` ist die nötige Stufe der Werft in der eigenen Bucht. Welches Bild ein Schiff hat, sagt `model` (erlaubte Werte: `SHIP_MODELS` in `shared/protocol.ts`).
- Kein Gebäude kann höher ausgebaut sein als das Haupthaus.
- Die Werte eines Spielerschiffs stehen in `player.stats`. Sie werden aus Schiffstyp, Ausbau und Bucht berechnet (`economy.refresh`). Nie `ships[player.shipType]` direkt benutzen, sondern `game.shipTypeOf(vessel)`.
- Kosten sind immer ein `Cost` (Gold plus Waren aus dem Laderaum). Welche Gebäude es gibt, steht fest im Code (`BUILDING_IDS`), was sie kosten in `data/buildings.json`, wie stark sie wirken in `data/game.json` unter `bay`.
- Jede Aktion prüft zuerst den Ort: Werft und Taverne nur im Hafenbecken, Bauen und Lager nur im Becken der eigenen Bucht, Einzahlen nur im Hafen der Pirateninsel.
- Bei Erfolg meldet das Spiel die Änderung als Ereignis (`you`, `bays`, `island`, `roster`). Bei Misserfolg schickt `net.ts` einen kurzen Satz (`failed`).
- Die Becken vor Buchten sind sichere Zonen wie Hafenbecken (`inBasin`).
- Ein Schiff, das in einem Schritt schon gesunken ist, darf nicht noch einmal getroffen werden (`canDamage`). Sonst gibt es Beute und Verluste mehrfach.
- Neue Werte am Spieler gehören in `exportState`, `importState` und `youState`. Ältere Spielstände ohne das Feld müssen weiter laden.

## Gemeinsame Aufgaben (Etappe 5)

- Alles dazu steht in `server/src/quests.ts`, die Werte in `data/events.json`, die Schatzorte mit ihren Hinweisen in `data/world.json` unter `landmarks`.
- Ein Schatzort hat eine Kennung (`id`, steht in Spielständen, nie umbenennen) und ein Bild (`sprite`, darf sich wiederholen). Namen müssen eindeutig sein: Beim Hilferuf ist der Name der letzte Hinweis. Texte passen in „Der Schatz liegt {island}.“ und „Sucht {coast}.“. Neue Orte mindestens drei Kacheln weg von Festungen, Buchten und Verstecken.
- Geheim bleibt, wo der Schatz liegt. `quests.info()` ist für alle (wo die Teile sind, Gerüchte, Angebote, Schatzflotte). Hinweise und Ziel stehen nur in `youState().map` des Besitzers, das Ziel erst mit allen drei Teilen. Die Hinweistexte der Schatzorte gehen nie an Clients (`World.info` lässt sie weg). `tests/quests.test.ts` prüft das.
- Wer ein Kartenteil gefunden, gekauft oder weitergegeben hat, steht in dessen `contributors` und bekommt beim Graben denselben Anteil wie alle anderen. Verkaufen streicht ihn dort.
- Was eine Ware einen Kapitän gerade kostet oder bringt, kommt immer aus `diplomacy.priceFor` (Server) und `session.priceAt` (Client), nie direkt aus `port.prices`. `quests.priceAt` ist der Preis für alle, also mit Angebot, aber ohne Ansehen. Den Nachlass rechnet auf beiden Seiten `friendPrice` (`shared/prices.ts`). Die festen Preise in `PortInfo` ändern sich nicht.
- Angebote (`quests.info().market`): `wanted` (gesucht) und `cheap` (billig), je Hafen höchstens eins. Das nächste steht schon einige Minuten vorher fest (`plans`), damit ein Gouverneur es verraten kann. In den Gerüchten und in `info()` darf es vorher nicht stehen.
- Im selben Hafen darf Kaufen und Verkaufen nie Gewinn bringen, auch nicht mit Angebot und Ansehen. Eine gesuchte Ware ist dort ausverkauft, sonst gäbe es endlos Ansehen.
- Schiffe der Schatzflotte sind `Npc` mit `fleet`. Sie werden mit `npcs.addFleetShip` eingesetzt, kommen nach dem Versenken nicht wieder und werden mit `npcs.removeFleetShips` vom Meer genommen. Die Galeone zählt als Handelsschiff (wehrt sich nur), das Geleit als Patrouille.
- Meldungen an alle: Ereignis `toastAll`. Szenenbilder: Ereignis `scene` an jeden Beteiligten. Neue Bilder in `SCENE_PICTURES` (`shared/protocol.ts`) eintragen und nach `client/public/assets/szenen/` legen.
- Texte baut der Server zusammen (Gerüchte, Szenen). Auf Mehrzahl achten: „Tortuga sucht dringend Kanonen“ statt „wird gesucht“.
- Die laufende Suche steht im Spielstand (`quests.exportState`). Angebote und Schatzflotte nicht.
- Zum Ausprobieren mit kurzen Wartezeiten: `data/` kopieren, in der Kopie `events.json` ändern und mit `DATA_DIR=/pfad npm start` starten.

## Rätsel am Schatzort

- Regeln in `server/src/puzzles.ts`, Werte in `data/puzzles.json`, Art und Aussehen je Ort in `data/world.json` (`puzzle`, `look`, ohne Angabe Strand). Taste H ruft `puzzles.start`. Den Schatz verteilt `quests.dig` erst, wenn das Rätsel gelöst ist.
- Kein Zeitdruck, kein Verlieren, nichts kostet etwas. Aufhören (`leave`) hebt das Rätsel auf. Es steht nicht im Spielstand: Nach einem Neustart gibt es ein neues.
- Verwandte sind nie vergraben (Wunsch des Projektinhabers): `puzzleAt` in `quests.ts` macht beim Hilferuf aus jedem Ort ohne Labyrinth eine verschlossene Hütte.
- Schwierigkeit: `puzzles.levelFor`. Es gilt der Regler `puzzles` des Spielleiters, im Schonmodus immer „leicht“ (Entscheidung des Projektinhabers). Keine eigene Einstellung je Spieler.
- Wer rätselt oder ficht, steht nicht am Steuer: `game.isBusy` fragen alle, die das Schiff eines Kapitäns bewegen oder feuern lassen.
- Der Client schickt nur Eingaben: Feld, Richtung, Winkel. Beim Schloss schickt er die Zeit seines Stifts mit, sonst käme jeder Druck um die Laufzeit im Netz zu spät. Der Server rechnet damit nach (`pinHeight` in `shared/puzzle.ts`) und prüft, ob sie zu seiner Uhr passt. Wo die Truhe liegt, steht nie in `DigInfo`.
- Einzelne Rätsel ansehen: `npm run probe -- <Ort> [Stufe] [hilferuf]` (`tools/raetsel_probe.mts`).
- Client: `puzzlePanel.ts` ist der Rahmen mit Papagei, Ton und Tasten, je Spiel eine Datei (`puzzleDig.ts`, `puzzleMaze.ts`, `puzzleLock.ts`). Neue Rätsel: `PUZZLE_KINDS`, `PUZZLE_LOOKS`, eine Klasse `PuzzleView`, Sätze unter `papagei` in `STORY_LINES`.
- Maße stehen in Hundertsteln der Bildbreite (`cqw`). Links unten braucht der Papagei mit seiner Sprechblase Platz bis 17,5.
- Bilder: `client/public/assets/raetsel/`, Bildstreifen schneidet `tools/raetselbilder.py`, die Reihenfolge der Felder steht in `puzzleArt.ts`. Die Schlüssellöcher im Bild stehen als `KEYHOLES` in `puzzleLock.ts`.

## Schwarzer Pirat (Kartentisch in der Taverne)

- Regeln in `server/src/cards.ts`, Werte in `data/cards.json`, Fenster `client/src/cardPanel.ts`, Bilder und Texte `cardArt.ts`, die Tafel davor in `portPanel.ts` (`renderCards`). Je Hafen ein Tisch, nichts davon steht im Spielstand.
- Entscheidung des Projektinhabers: Kapitäne spielen zusammen, Einsatz 0, 5, 10 oder 20 Gold. „Nur zum Spaß“ kann jeder wählen, der Schonmodus ändert hier nichts.
- Der Einsatz wandert nur vom Verlierer zum Gewinner, abgerechnet wird erst am Ende (`finish`). Es darf keine Goldquelle werden. Aufstehen schützt nicht vor dem Einsatz: Ein Freund spielt zu Ende (`present: false`), und sind alle Kapitäne weg, läuft der Rest sofort ab (`rush`).
- Fremde Karten gehen nie an einen Client. `describe` baut für jeden seine eigene Sicht, `drawn.card` ist für Unbeteiligte `null`. `tests/cards.test.ts` prüft das.
- Das Gesicht eines Gastes zu einer Karte wird je Zug einmal ausgelost (`faces`), sonst verriete mehrmaliges Hinsehen alles. Wie ehrlich sie schauen, hängt am Regler `puzzles`.
- Der Schwarze Pirat ist Blackbeard mit schwarzem Bart, der Verlierer bekommt einen Bart aus Ruß. Bei keinem anderen Motiv etwas schwarz anmalen.
- Bildstreifen: `gaeste.webp` (je Gast ruhig, grinst, bangt), `kapitaene.webp` (mit und ohne Ruß), `motive.webp` (Reihenfolge `CARD_MOTIFS`, Pirat, Rückseite).

## Ereignisse auf See

- Regeln in `server/src/seaEvents.ts`, Werte in `data/events.json` unter `sea`, Zeichnung in `client/src/seaThings.ts`. Nichts davon steht im Spielstand.
- Alles entsteht rund um fahrende Kapitäne (`spotNear`), die Uhr läuft je Kapitän nur auf offener See in Fahrt. `perCaptain: 0` oder `everySeconds: 0` schaltet eine Sorte ab.
- `sea.push` bewegt das Schiff eines Kapitäns nach seiner eigenen Fahrt, `sea.hitBy` fängt Kugeln ab, die die Krake treffen. Computerschiffe betrifft beides nicht.
- Nie versenken: Schaden läuft immer über `hurt`, das ein Drittel Rumpf übrig lässt und Schwierigkeit und Schonmodus beachtet. Die Krake sucht sich nie einen Kapitän im Schonmodus.
- Zug und Drehung des Strudels müssen unter der Fahrt des langsamsten Spielerschiffs bleiben (`tests/sea.test.ts`), sonst kommt niemand heraus.
- Der Regler `hazards` gilt für Strudel und Krake, nicht für Treibgut. Kommt ein neuer Regler dazu, bekommt ein älterer Spielstand den Wert seiner Stufe (`cleanSettings`).

## Begegnungen, Wetter und Aufträge

- Begegnungen ohne Gefahr und das Wetter: Regeln in `server/src/encounters.ts`, Werte in `data/events.json` (`encounters`, `weather`), Zeichnung in `client/src/encounterArt.ts`. Sie kommen beim Client zusammen mit den Ereignissen aus `seaEvents.ts` als eine Liste an (`sea`), die Nummern überschneiden sich nicht.
- Delfine und Wetter wirken nur über `encounters.speedFactor`, das jedes Schiff in seiner Fahrt berücksichtigt. Schaden macht hier nichts. Flaute und Sturm hängen am Regler `hazards`, die Begegnungen nicht. Während einer Wettfahrt wechselt das Wetter nicht.
- Der gerettete Schiffbrüchige ist `player.guest` (`frau` oder `mann`, im Spielstand). Auf dem Floß wechseln sich Frauen und Männer ab (Wunsch der Kinder, `womanNext`). Ruf, Bild (`rettung_frau`, `rettung_mann`) und Text passen dazu.
- Aufträge, große Lieferung und Wettfahrt: `server/src/contracts.ts`, Werte in `data/contracts.json`, Tafel und Banner in `client/src/contractBoard.ts`. Die Texte baut der Server (`describe`).
- Der laufende Auftrag ist `player.contract` (im Spielstand). Geleitschutz lässt sich nicht fortsetzen und fällt beim Laden weg, weil das Schiff nicht mehr da ist. Erfüllt wird immer über `complete`, gezählt über `progress`.
- Kapitäne im Schonmodus bekommen nur Aufträge aus `PEACEFUL`. Neue Arten kommen in `CONTRACT_KINDS`, nach `contracts.json`, in `describe` und in `PICTURES`.
- Handelsschiff und Räuber beim Geleitschutz sind `Npc` mit `fleet.group === 'convoy'`. `canDamage` schützt das Handelsschiff vor Kugeln der Kapitäne.
- Aufgeben oder Scheitern kostet nie etwas. Die Wettfahrt hat eine Pause (`pauseSeconds`), sonst wäre sie eine Goldquelle und würde die anderen ständig stören.
- Das Ziel (`destination` in `contractBoard.ts`) zeigen der goldene Pfeil am Schiff und der Ring auf beiden Seekarten.
- Der Text auf dem Geleitbrief ist erfunden und geschichtlich falsch (Hamburg 1748). Das Bild nur klein zeigen, so dass man ihn nicht lesen kann.

## Sonderaufträge (jemanden von einem Piratenschiff befreien)

- Regeln in `server/src/rescues.ts`, Werte in `data/rescues.json`, Tafel `renderRescue` in `contractBoard.ts`, Schilder `RESCUE_SPOTS` in `portPanel.ts`. Entscheidung des Projektinhabers: vergeben an Land vom Piratenkönig, von Gouverneuren und am Handelsposten, nicht über Schatzkarten.
- Eigener Platz neben dem normalen Auftrag: `player.rescue` (im Spielstand, ohne das Schiff). Ist der Kapitän weg, verschwindet das Schiff und taucht beim Wiederkommen neu auf.
- Beim Piratenkönig hat jeder Kapitän sein eigenes Angebot (nur Verwandte, die ihm fehlen). Die beiden anderen gibt es je einmal für alle.
- Das Schiff ist ein `Npc` mit `fleet.group === 'rescue'`. Es sinkt nie durch Treffer (`leastHp`, geprüft in `game.damage`), fährt immer langsamer als sein Verfolger (`npc.pace`) und schießt nicht auf Kapitäne im Schonmodus.
- Befreit wird in `onNpcSunk`, auch wenn ein anderer Kapitän entert. Alle, die getroffen haben, bekommen gleich viel Gold.
- Gefochten wird mit den Sprüchen der Piraten, aber unter dem Namen des Entführers. Alle Namen in `rescues.json` sind Männer, weil ihre Stimme (`rotbart`) eine Männerstimme ist.
- Bilder: `entfuehrt_familie`, `_nichte`, `_neffe`, `_haendler` (`rescuePicture`) und `befreit_<Kennung>`. Ein neuer Verwandter braucht auch ein `befreit_`-Bild, sonst zeigt der Server das des Händlers.

## Die Familie

- Welche Verwandten es gibt und was sie bewirken, steht in `data/events.json` unter `hunt.relatives` (Arten: `RELATIVE_BONUSES` in `shared/protocol.ts`). Jeder Kapitän hat dieselben zu finden, `player.family` sind die Kennungen der gefundenen.
- Wer am Ort eines Hilferufs wartet, entscheidet sich erst beim Graben (`chooseRelative` in `quests.ts`): zuerst jemand, der dem ankommenden Kapitän fehlt, dann einem Helfer, dann irgendeinem Kapitän. Das Los dafür (`hunt.roll`) fällt schon beim Start der Suche, damit beim Graben kein Zufall gezogen wird.
- Wie oft eine Karte ein Hilferuf ist, steht in `hunt.familyChances`: der erste Wert bei einem fehlenden Verwandten, der zweite bei zweien und so weiter. Die Karte ist für alle gemeinsam, deshalb zählt der Kapitän, dem unter den Spielenden am meisten fehlt (`familyChance` in `quests.ts`).
- Die Vorteile rechnet `economy.familyBonus`. Neue Arten brauchen dort ihre Stelle, einen Satz in `game.benefitText` und einen Test in `tests/economy.test.ts`.
- Das Fest (`celebrate` in `game.ts`) gibt es je Kapitän einmal (`player.feasted`). Geprüft wird einmal in der Sekunde in `lookAround`, deshalb bekommt es auch, wer erst später wieder einsteigt.
- Der Stammbaum: `client/src/familyTree.ts`, gezeigt von `logPanel.ts` als Reiter „Familie“. Die Familien der anderen kommen mit der Rangliste (`RankEntry.family`). Bilder in `client/public/assets/familie/<Kennung>.webp`, `leer.webp` für Fehlende.
- Kennungen von Verwandten nie umbenennen: Sie stehen in den Spielständen und sind die Namen der Bilder.
- Jeder Verwandte hat ein Fundbild `szenen/gefunden_<Kennung>.jpg`, das in `SCENE_PICTURES` stehen muss. Fehlt es dort, nimmt der Server `verwandte_frau` oder `verwandter_mann`.
- Kapitän oder Kapitänin: `player.female`, gesetzt über die Nachricht `captain` (Menü, Abschnitt „Dein Kapitän“). Das gehört zum Kapitän und steht im Spielstand, anders als die übrigen Einstellungen des ersten Reiters. Davon hängt das Festbild ab (`piratenfest_frau` oder `piratenfest_mann`).
- Die Verbindungen im Stammbaum sind `oberflaeche/seil.webp` und `seil_hoch.webp` (dasselbe Seil, gedreht).

## Ansehen, Kaperbriefe und der böse Pirat (Etappe 6)

- Ansehen und Kaperbriefe stehen in `server/src/diplomacy.ts`, die Werte in `data/nations.json`. Jedes Ansehen ändert sich nur über `diplomacy.change`: Dort werden Meldungen verschickt und Kaperbriefe eingezogen.
- Ob eine Patrouille sofort angreift, entscheidet `diplomacy.hostile` (Ansehen im Minus). Die Zeugenregel aus Etappe 3 (`grudges`) gilt daneben weiter, mit einer Ausnahme (`diplomacy.defends`): Greift ein Verbündeter der Nation (Kaperbrief oder Ansehen ab `allyAt`) ein Schiff ihrer Feinde an, sieht ihre Patrouille weg. Eigene Schiffe und die der Verbündeten schützt sie immer.
- Ansehen gewinnt man durch versenkte Piraten (alle Nationen), gelieferte gesuchte Waren und einen vor dem bösen Piraten geretteten Hafen (`diplomacy.onPortDefended`). Jede Änderung, die ein Spieler nicht von selbst bemerkt, bekommt eine Meldung.
- Geachtet (`diplomacy.respected`, Werte in `nations.json` unter `respect`) ist man allein durch Ansehen, ein Kaperbrief zählt nicht. Daran hängen Preise, halber Preis für Kartenteile, Neuigkeiten (`askNews`, Wartezeit `player.newsIn` je Nation im Spielstand) und die Hilfe der Patrouillen (`friendInNeed`, der Pirat wehrt sich dann gegen sie: `isDuel` in `npc.ts`, sonst bringt die Hilfe messbar nichts). Neue Vorteile dort anschließen und im Text beim Gouverneur nennen.
- Handelsschiffe und Patrouillen haben eine `nation` (Flagge des Hafens). Piraten haben keine.
- Geschichtliches muss stimmen: Die Bündnisse in `nations.json` folgen dem Spanischen Erbfolgekrieg (1701 bis 1714).
- Der böse Pirat steht in `server/src/boss.ts`, die Werte in `data/campaign.json`. Er und seine Begleiter sind `Npc` mit `fleet.group === 'boss'` und nutzen dieselbe Steuerung wie die Schatzflotte (`group === 'fleet'`).
- Kindgerecht bleibt es auch hier: Ein Überfall kostet Waren aus dem Lager, nie Gold und nie Gebäude. Wer nicht im Spiel ist, verliert nichts. Fällt die Festung, bleiben fertige Stufen stehen.
- Er muss vor dem sicheren Becken liegen bleiben, sonst kann ihn niemand treffen (`raidPoint` in `boss.ts`). `tests/campaign.test.ts` prüft auf der echten Karte, dass er jedes Ziel erreicht.
- Ruhm für die Rangliste rechnet `game.ranking()` aus den Taten (`player.deeds`), der Bucht und den Beiträgen zur Insel. Neue Taten dort und in `emptyDeeds` eintragen.
- Der böse Pirat ist Blackbeard (Entscheidung des Projektinhabers). Er ist eine geschichtliche Figur, keine aus einem anderen Spiel: Edward Teach, aktiv 1716 bis 1718. Angaben zu ihm müssen stimmen.
- Entscheidung des Projektinhabers: Er kommt erst, wenn die Festung der Pirateninsel steht (`fortress.minLevel` in `data/campaign.json`). Bis dahin läuft seine Zeit nicht, und `BossInfo.waitsFor` ist `fortress`. Welche Buchten er überfällt, regeln `raid.minWall` und `raid.minTowers` (Vorgabe 0: jede Bucht mit Haupthaus, deren Kapitän spielt).
- Szenenbilder: beim ersten Auftritt der Steckbrief (`blackbeard.jpg`, hochkant), danach `piratenangriff.jpg`, und `sieg.jpg`, wenn er versenkt ist. Abschalten mit `"scene": false` in `data/campaign.json`.

## Grafiken aus dem Paket Piratenspiel-Assets

- Das Paket liegt entpackt in `client/public/assets/piratenspiel/`. Seine `LIESMICH.md` erklärt die Atlanten, `ausbau.json` ordnet Bilder den Ausbaustufen zu, `uebersichten/` zeigt alle Teile mit Namen.
- Im Spiel (Phaser) die Atlanten aus `atlas/1x` benutzen: `schiffe`, `gebaeude`, `objekte`, `symbole`, `effekte`. In den Fenstern (HTML) die Einzelbilder aus `einzeln/PNG`.
- Welches Schiffsbild wohin gehört, steht in `client/src/shipArt.ts`. Die Brigg ist das Schiff aus dem Kenney-Paket.
- Schiffe der Nationen liegen in `client/public/assets/piratenspiel/nationen/` (Atlas `nationen`, siehe dessen `LIESMICH.md`). Jeder Hafen hat in `data/ports.json` ein Feld `flag` (erlaubte Werte: `NATIONS` in `shared/protocol.ts`). Patrouillen bekommen die Flagge ihres Heimathafens als `ShipInfo.nation`. Bei Spielern, Händlern und Piraten ist `nation` leer.
- Landschaft: `landscape` in `data/world.json` hat dieselbe Größe wie `rows` (D Dschungel, S Savanne, U Sumpf, T Teich). `client/src/tiles.ts` macht daraus Flächen, die nur im Inselinneren liegen und mindestens zwei Kacheln breit sind. Berge stehen unter `features`.
- Bäume, Häuser und Kais berechnet `client/src/scenery.ts` aus der Karte, ohne Zufall zur Laufzeit. So sieht die Welt bei allen gleich aus. Landschaft und Städte sind nur zum Ansehen: Der Server kennt sie nicht, Kollision gibt es nur mit der Küste.
- Animationen kommen aus `animationen.json` und heißen dort z. B. `kielwasser`, `holzsplitter`, `wassertreffer`, `explosion`, `untergang`. Der Atlas muss in Phaser den Schlüssel `effekte` haben.
- Der Client wird nicht verkleinert gebaut (`minify: false` in `vite.config.ts`): Der Verkleinerer von Vite 8.4 hat beim Zusammenziehen von Funktionen fehlerhaften Code erzeugt.

## Einstellungsmenü

- Für das ganze Spiel: `GameSettings` in `shared/protocol.ts`, verwaltet in `server/src/settings.ts` und `game.settings`. Ändern nur über `game.setSetting`, `game.setGentle` und `game.newCampaign`: Dort gehen die Meldungen raus, und die Zahl der Computerschiffe wird angepasst (`npcs.applyCounts`).
- Ein Regler steht bei 1 für „so wie in den Dateien in `data/`“. Die Stufe „mittel“ muss deshalb überall 1 haben (wird beim Start geprüft). Neue Regler kommen in `SETTING_RANGES`, in `data/settings.json` und in `SETTING_LABELS` (`client/src/menuText.ts`).
- Ansehen darf jeder, ändern nur der Spielleiter. Ob eine Verbindung Spielleiter ist, weiß allein der Server (`conn.gm` in `net.ts`). Der Client schaltet Knöpfe nur passend ein und aus. Neue Aktionen des Spielleiters gehören in den Block in `net.ts`, der `conn.gm` prüft.
- Neues Spiel und Laden tauschen das `Game` aus (`replaceGame` in `server.ts`). Vorher wird der laufende Stand gesichert. Die Clients bekommen `restart` und melden sich auf derselben Verbindung neu an. Deshalb nie ein `Game` in einer Variablen festhalten, die den Tausch überlebt: `server.game` ist ein Getter.
- Feste Spielstände: `server/src/slots.ts`, Dateien in `save/staende/`. Die Spielleiter-Zahl steht in `save/spielleiter.txt` (`main.ts`).
- Statistik: `player.tally` (je Kapitän) und `game.chronicle` (die Bande). Beides ist nur zum Ansehen und bringt keinen Ruhm. `player.stats` ist etwas anderes: die Werte des Schiffs.
- Für den eigenen Rechner: `client/src/prefs.ts` (Anzeige, Szenenbilder) und `sound.prefs` (Ton). Beides liegt im Speicher des Browsers, der Server weiß nichts davon.
- Solange das Menü offen ist, schaltet `SeaScene.syncKeyboard` die Tasten des Spiels ab. Sonst steuert das Schiff beim Tippen mit, und Buchstaben wie A und D kommen im Eingabefeld nicht an.

## Mein Schiff und Flaggen

- Schiffsname, Segelfarbe (`look`) und Flagge wählt der Spieler im Menü (`client/src/shipTab.ts`), Nachricht `style`. Der Server prüft sie in `parseClientMsg` und setzt sie mit `game.setStyle`. Gleiche Segelfarben sind erlaubt.
- Eine Flagge ist ein kurzer Text wie `rosa-halb-lila-herz-hell` (`shared/flag.ts`). Kennungen von Farben, Mustern und Zeichen nie umbenennen: Sie stehen in Spielständen. Gezeichnet wird nur in `client/src/flagArt.ts`, für Fenster (`flagImage`) und für die See (`placeFlag`).
- Aussehen und Name überleben ein neues Spiel: `game.styles` steht im Spielstand, `newGame` übernimmt es mit `keepStyles`.

## Karte zum Ausdrucken

- `client/public/druck/piratenkarte_a3.pdf` zeichnet `node tools/druckkarte.mjs` aus `data/` (braucht Playwright). Ändern sich Karte, Häfen, Verstecke, Schatzorte, Tasten oder Kapitänsprüfung, neu erzeugen und ansehen: Die Plätze der Namen stehen als `LABELS` und `PORT_SIDE` im Werkzeug.
- Namen und Hinweise der Schatzorte gehören nicht auf das Plakat, nur Kreuze.

## Hilfen für junge Kapitäne

- Kapitänsprüfung: Aufgaben fest im Code (`EXAM_TASKS` in `shared/protocol.ts`), Belohnungen in `data/game.json` unter `exam`. Der Server hakt ab (`passExam` in `game.ts`), entweder direkt beim Handeln oder einmal in der Sekunde in `lookAround`. Die Erklärungen stehen in `client/src/helpText.ts`.
- Preisbuch: `player.visited` sind die besuchten Häfen. Wer in einem Hafen einsteigt, hat ihn ohne Meldung im Buch (`notePort`), sonst gäbe es beim Anmelden eine überflüssige Nachricht.
- Seekarte und Preisbuch: `client/src/chartPanel.ts` (ein HTML-Canvas, das Land wird einmal gemalt). Logbuch: `client/src/logPanel.ts`, Tafel der Prüfung: `client/src/examCard.ts`.
- Jede Meldung an den Spieler (`toast`) und jedes Szenenbild landet im Logbuch. Neue Wege, dem Spieler etwas mitzuteilen, müssen dort auch ankommen.

## Oberfläche und Signale

- Bilder für die Oberfläche (vom Projektinhaber) liegen in `client/public/assets/oberflaeche/`: vier Symbole, `rahmen_anker.webp` (kleine Seekarte), `rahmen_pergament.webp` (Fenster mit Text, innen mit Pergamentfarbe gefüllt), `rahmen_holz.webp` (Bilder von Hafen, Bucht und Ereignissen) und `banner.webp` (Hinweise unten in der Mitte).
- Neue Rahmen kommen meist auf Magenta oder als JPG. Freistellen, zuschneiden und Dicke messen macht `tools/rahmen_freistellen.py`. Ein Rahmen taugt nur, wenn er diese Regeln einhält: Schmuck nur in den Ecken, Seiten gerade und gleich dick, sonst lassen sie sich nicht dehnen.
- Aufteilung des Bildes auf See: links unten die Signale, rechts unten die Symbolleiste, oben links die Kapitäne, oben rechts die Seekarte. Kein weiterer fester Text am Rand. Der Status steht im Buch (`statusRows` in `helpText.ts`, gezeigt von `logPanel.ts`).
- Rahmen und Banner sind in `style.css` mit `border-image` eingebaut: Ecken und Enden behalten ihre Form, nur die Mitte dehnt sich. Neue Verzierungen genauso einbauen, nicht als festes Bild über den Inhalt legen. Bilder mit einem Schmuckstück in der Mitte einer Kante (Medaillon) taugen nur für feste Seitenverhältnisse.
- Die Symbolleiste (`#toolbar` in `index.html`) hat vier Knöpfe ohne Text. Sichtbar schaltet sie `main.ts`, nicht mehr jedes Fenster seinen eigenen Knopf. Rangliste (`rankPanel.ts`) und Logbuch mit Status (`logPanel.ts`) bleiben zwei Fenster mit denselben fünf Reitern (`.journal-tabs`), `showJournal` in `main.ts` wechselt.
- Fenster liegen über der Symbolleiste. Zu gehen sie mit dem Kreuz oder mit Esc.
- Signale: `SIGNALS` und `SIGNAL_TEXT` in `shared/protocol.ts`. Die Rufe stehen fest, freier Text kommt nie dazu (Kinder, kein Chat). `game.signal` bremst auf einen Ruf alle zwei Sekunden, `net.ts` schickt ihn an alle. Der Client merkt sich die letzten in `session.signals` für Sprechblase und Seekarten.

## Ton

- Alles dazu steht in `client/src/sound.ts`. Welches Geräusch aus welchen Dateien besteht, steht dort in der Tabelle `EFFECTS`. Die Endlosschleifen für die Orte an Land stehen in `AMBIENCES`: `setAmbience` blendet weich über, es läuft immer nur ein Ort, und sie werden erst beim ersten Betreten geladen. Welche Musik zu welchem Anlass passt, rechnet `client/src/musicChoice.ts`.
- Die Musik darf nicht ins Repository: Die Lizenz von AlkaKrab verbietet die Weitergabe der Dateien und verlangt für quelloffene Spiele seine Erlaubnis. Sie liegt im Ordner `musik/` (von Git ausgelassen), der Server liefert sie unter `/musik/` aus und meldet den Clients nur Stücke, die wirklich da sind. Nie Musikdateien einchecken, auch nicht in Tests.
- Die Geräusche des Spiels (vom Projektinhaber, erzeugt mit elevenlabs.io) liegen in `client/public/assets/sounds/`, Klicks und Treffer von Kenney (CC0) in `client/public/assets/ton/kenney/`. Nur Dateien ablegen, die benutzt werden. Bei mehreren Varianten wird jedes Mal ausgelost.
- Der Strudel rauscht als eigene Schleife (`setWhirlpool`, einmal je Bild aus `SeaScene`): Es zählt der nächste, die Lautstärke folgt dem Abstand, die beiden Dateien wechseln sich ab. Neue Schleifen vor dem Einbau am Übergang prüfen und die Enden überblenden, sonst knackt es. Dateien als OGG ablegen, Stille am Anfang wegschneiden.
- Das Meer: `setSea` in `sound.ts` mischt einmal je Bild `meer_loop` und `fahrt_loop` nach der Fahrt (`rushOf`), beide laufen immer zusammen. Wann Holz knarrt und Segel flattern, entscheidet `ShipNoises` in `client/src/seaSound.ts` (nur Rechnen, getestet in `tests/seaSound.test.ts`), mit Pausen, damit es nicht nervt. Alles davon hat `sea: true` und hängt am eigenen Regler `prefs.sea`. An Land und im Sturm ist das Meer still, beim Fechten leise.
- Begegnungen auf See melden ihre Geräusche über `encounters.onNoise` (`hear` in `encounterArt.ts`). Der Sturm läuft als Schleife über `setAmbience`, an Land geht der Ort vor. Lohn für Aufträge und Startschuss erkennt `main.ts` am Anfang der Meldung: Wer diese Texte im Server ändert, muss dort nachziehen.
- Ein Geräusch mit `duck: true` ist ein gemeinsames Ereignis: Solange es klingt, tritt die Musik zurück. Wer es hört, entscheidet der Aufrufer: `play` für alle gleich laut, `playAt` je nach Entfernung.
- Welches Schiff sinkt, erkennt der Client am Schiffsbild (`ShipInfo.model`): Der Server schickt den Untergang (`fx`) vor der neuen Schiffsliste. Diese Reihenfolge in `net.ts` nicht umdrehen.
- Der Abspann steht im Menü (`CREDITS` in `menuPanel.ts`) und in der README unter „Grafik, Ton und Lizenzen“. Neue Quellen an beiden Stellen nennen. Der Ton beim Zuklappen steht zur Wahl (`CLOSE_SOUNDS` in `sound.ts`, Auswahl im Menü unter Ton).
- Ton ist immer freiwillig: Fehlt die Musik oder kann der Browser keinen Ton, läuft das Spiel ohne. Ton beginnt erst nach einem Klick des Spielers (Anmeldung), sonst sperren ihn die Browser.
- Nie zwei Musikstücke zugleich (Wunsch des Projektinhabers): Beim Wechsel wird das alte ganz ausgeblendet, dann beginnt das neue (`playNext` und `startTrack`). Der Durchlauf `ton` zählt mit.
- Phasers eigener Ton bleibt abgeschaltet (`noAudio`). In einer Phaser-Szene heißt das Feld deshalb `sounds`, weil `sound` schon vergeben ist.

## Hafenansicht und Szenenbilder

- Die Bilder liegen in `client/public/assets/szenen/`: `titel.jpg`, `stadt_<view>.jpg` je Stadtbild, dazu `hafen.jpg`, `taverne.jpg`, `gouverneur.jpg`, `piratenkoenig.jpg` (Empfang im Piratennest) und `bucht.jpg` (Fenster der eigenen Bucht). Für Ereignisse: `schatzsuche.jpg`, `gefunden_<Verwandter>.jpg`, `piratenfest_frau.jpg`, `piratenfest_mann.jpg`, `verwandte_frau.jpg`, `verwandter_mann.jpg`, `schatzflotte.jpg`, `piratenangriff.jpg` und hochkant `blackbeard.jpg` und `kaperbrief_<nation>.jpg` (`client/src/scenePanel.ts`). Ältere Symbole des Projektinhabers liegen in `client/public/assets/symbole/`, die der Symbolleiste in `client/public/assets/oberflaeche/`. Die erlaubten Werte für `view` stehen als `PORT_VIEWS` in `shared/protocol.ts`.
- `client/src/portPanel.ts` zeigt die Hafenansicht, `client/src/bayPanel.ts` die eigene Bucht, `client/src/mapPanel.ts` die Schatzkarte, `client/src/rankPanel.ts` die Rangliste und den Warnstreifen zum bösen Piraten, alle als HTML über dem Spiel. Gemeinsame Helfer stehen in `client/src/ui.ts`. Neue Bereiche bekommen dort einen Raum und in `index.html` eine Tafel. Bestehende Formulare (z. B. der Handelsposten) werden weiterverwendet.
- Wunsch des Projektinhabers: Die Szenenbilder bleiben frei. Keine Tafel ist von allein offen. Jede klappt erst nach einem Klick auf ihr Schild im Bild auf (`spotButton` in `ui.ts`) und hat ein Kreuz zum Zuklappen. Die Schilder sitzen in Prozent der Bildgröße auf der passenden Stelle: `TOWN_SPOTS` und `ROOM_SPOTS` in `portPanel.ts`, `SPOTS` in `bayPanel.ts`. Kommt ein neues Bild, die Stellen neu setzen.

## Sprache

- Texte im Spiel, Kommentare, Dokumentation und Testnamen auf Deutsch. Bezeichner im Code auf Englisch.
- Zielgruppe: 8 bis 99 Jahre. Texte müssen für Achtjährige lesbar sein: kurze, freundliche Sätze, das Wichtigste zuerst, keine Fachbegriffe in Meldungen an die Spieler. Erwachsene sollen sich trotzdem nicht langweilen.
- In `NAECHSTE_SCHRITTE.md` stehen die Entscheidungen des Projektinhabers zu den offenen Fragen, die Ideen für Verbesserungen und der Entwurf fürs Einstellungsmenü. Was dort als entschieden steht, gilt. Der Rest ist Vorschlag.
- Kindgerecht bleibt auch die Spielregel: Wer verliert, verliert etwas, aber nie den ganzen Fortschritt.
