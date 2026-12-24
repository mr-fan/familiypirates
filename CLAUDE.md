# Projektregeln

Piratenspiel fürs Heim-LAN. Die Idee, die Etappen und offene Fragen stehen in `KONZEPT.md`. Diese Datei hält fest, was beim Weiterbauen immer gilt.

## Arbeitsweise

- Es wird Etappe für Etappe gebaut. Die nächste Etappe beginnt erst, wenn der Nutzer die vorige selbst getestet hat. Nichts aus späteren Etappen vorziehen.
- Punkte mit **[Vorschlag]** in `KONZEPT.md` sind nicht entschieden. Vor dem Umsetzen nachfragen oder die Annahme klar benennen.
- Stand: Etappe 1 (segeln, sich sehen, Inseln als Hindernisse, Wiedereinstieg) und Etappe 2 (Häfen, Handel, Gold, Speicherstand) sind umgesetzt.

## Befehle

```bash
npm start          # baut die Webseite und startet den Server (Port 3000)
npm run dev        # Server mit Neustart bei Änderungen plus Vite auf Port 5173
npm test           # Vitest
npm run typecheck  # tsc --noEmit
```

Vor jedem Abschluss müssen `npm run typecheck` und `npm test` fehlerfrei durchlaufen.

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

- Die Karte zeigt die echte Karibik um 1700 mit echten Insel- und Hafennamen, keine Fantasienamen. Zurzeit der Ausschnitt Jamaika, Ostkuba, Hispaniola.
- Geschichtliche Angaben (Nation, Gründungsjahr, Ereignisse) in `data/ports.json` müssen stimmen. Nur schreiben, was sicher belegt ist, lieber einen Satz weniger.
- Grafiken: Kenney Pirate Pack (CC0) in `client/public/assets/kenney_pirate_pack/`. Keine Grafiken, Figuren oder Texte aus Sid Meier's Pirates! oder anderen Spielen.
- Die Karte ist ein Raster aus 64-Pixel-Kacheln. In `data/world.json` steht ein Zeichen in `rows` für einen Block aus `blockTiles` × `blockTiles` Kacheln (mindestens 2), weil die Küstenkacheln nur für mindestens zwei Kacheln breites Land passen.
- `rows` wird mit `tools/karte_erzeugen.py` aus Natural-Earth-Daten erzeugt. Nachbesserungen gehören in `tools/karte_korrekturen.json` (mit Längen- und Breitengrad), nicht von Hand in `rows`, sonst gehen sie beim nächsten Erzeugen verloren.
- Ändert sich der Ausschnitt, verschieben sich alle Kacheln: Startplätze, Beschriftungen und Häfen neu setzen, und alte Spielstände passen nicht mehr zur Karte.
- Land am Kartenrand geht gedanklich außerhalb weiter (Kuba endet nicht am Rand). Server und Client rechnen das gleich.
- Welche Kachel wohin gehört, steht in `client/src/tiles.ts` (Nummern wie in `tile_01.png` bis `tile_96.png`). Gezeichnet wird mit Phasers normaler Kachellage, nicht mit `TilemapGPULayer`: Die war ohne Grafikkarte fünfmal langsamer.
- Äußere Ecken des Landes sind in der Grafik rund. `server/src/world.ts` rechnet sie deshalb als Viertelkreis.
- Die Schiffsbilder zeigen mit dem Bug nach unten. Kurs 0 heißt nach Osten, Winkel im Uhrzeigersinn, y wächst nach unten.

## Handel und Spielstand

- Häfen stehen in `data/ports.json`, Waren in `data/goods.json`. Im selben Hafen darf der Verkaufspreis nie über dem Kaufpreis liegen (wird beim Start geprüft).
- Gehandelt wird nur im Hafenbecken (`tradeRange` um `dock`). Der Server prüft Abstand, Gold, Laderaum und Ladung selbst. Gold und Ladung erfährt nur der Spieler selbst (Nachricht `you`).
- Der Spielstand liegt in `save/spielstand.json` (nicht in Git). Gespeichert wird alle `saveIntervalSeconds` und beim Beenden. Neue Werte am Spieler gehören in `exportState` und `importState` (`server/src/game.ts`) und bekommen einen Test in `tests/save.test.ts`.
- `importState` muss alte und beschädigte Spielstände verkraften: fehlende Felder bekommen Vorgabewerte, Unbrauchbares wird übersprungen.

## Sprache

- Texte im Spiel, Kommentare, Dokumentation und Testnamen auf Deutsch. Bezeichner im Code auf Englisch.
- Das Spiel ist für Kinder: kurze, freundliche Texte, keine Fachbegriffe in Meldungen an die Spieler.
- Kindgerecht bleibt auch die Spielregel: Wer verliert, verliert etwas, aber nie den ganzen Fortschritt.
