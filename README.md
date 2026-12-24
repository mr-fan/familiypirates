# Piratenbande der Karibik

Ein Multiplayer-Piratenspiel für die Familie im Heimnetz. Jeder steuert im Browser sein eigenes Schiff, der Server läuft auf einem Rechner im Haus. Die ganze Idee steht in [KONZEPT.md](KONZEPT.md).

**Stand: Etappe 4.** Segeln mit Wind, in drei Häfen handeln, mit Breitseiten kämpfen, das Schiff ausbauen, Crew anheuern, die eigene Bucht ausbauen und gemeinsam die Pirateninsel verstärken. Auf dem Meer fahren Handelsschiffe, Piraten und Patrouillen. Der Server speichert den Spielstand. Gemeinsame Aufgaben, der böse Pirat und Ton kommen in späteren Etappen.

Die Karte zeigt einen echten Ausschnitt der Karibik um das Jahr 1700: Jamaika, den Osten Kubas und Hispaniola.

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
| `H` | Im Hafenbecken an Land gehen und wieder ablegen |
| `Esc` | In der Hafenansicht einen Schritt zurück |

Ein Schiff dreht sich auch im Stand ein wenig. So kommt man von einer Küste wieder weg.

## Wind

Der Pfeil unter der Seekarte zeigt, wohin der Wind weht. Mit dem Wind im Rücken ist ein Schiff am schnellsten, genau gegen den Wind schafft es nur gut die halbe Fahrt. In der Karibik weht meist der Passat aus Nordost. Im Spiel pendelt der Wind deshalb um diese Richtung.

## Kampf

- Kanonen schießen nur zur Seite. Man muss sich also quer zum Gegner stellen. Jede Seite lädt für sich nach, die Balken unten in der Mitte zeigen es.
- Jedes Schiff hat einen Rumpf (Balken über dem Schiff). Ist er aufgebraucht, sinkt es.
- **Handelsschiffe** (weiße Segel) pendeln zwischen den Häfen und haben Gold und Waren an Bord. Sie greifen nie an. Wer sie beschießt, bekommt eine halbe Minute lang Gegenwehr.
- **Piraten** (schwarze Segel) greifen Spieler auf offener See an. Sie zu versenken bringt Gold.
- **Patrouillen** (grüne Segel) kreuzen vor ihrem Hafen und schießen auf Piraten. Einen Spieler jagen sie nur, wenn sie gesehen haben, wie er ein Handelsschiff oder eine Patrouille beschießt. Dann ist er anderthalb Minuten „gesucht“. Ohne Zeugen passiert nichts.
- **Becken sind sicher:** Im hellen Kreis vor einem Hafen oder einer Bucht wird weder gefeuert noch getroffen. Im Hafen wird das eigene Schiff von selbst repariert.
- **Beute** wird gleichmäßig unter allen Spielern geteilt, die getroffen haben. Ein Rest, der nicht aufgeht, wandert in die Kasse der Pirateninsel.
- **Wer versenkt wird,** verliert die halbe Ladung und ein paar Matrosen, behält sein Gold und taucht nach ein paar Sekunden repariert im nächsten Hafen auf. Danach ist das Schiff kurz geschützt (es erscheint durchscheinend), bis es selbst schießt.
- Spieler können sich gegenseitig nicht treffen. Das lässt sich mit `"pvp": true` in `data/game.json` ändern.

## Handeln

Vor jedem Hafen liegt ein heller Kreis im Wasser, das Hafenbecken. Wer hineinfährt, kann mit `H` oder einem Klick auf den Hinweis an Land gehen. Die Segel werden dabei eingeholt. Man sieht zuerst die Stadt und wählt dann:

- **Hafen:** rechts der Handelsposten zum Kaufen und Verkaufen, links die Werft zum Ausbauen des Schiffs.
- **Taverne:** Matrosen anheuern. Später gibt es hier auch Gerüchte und Aufträge.
- **Gouverneur:** vorerst nur zum Anschauen. Später gibt es hier Aufträge. Tortuga ist ein Piratennest und hat keinen Gouverneur.
- **Festung** (nur auf Tortuga): die gemeinsame Pirateninsel, siehe unten.

Neue Kapitäne starten im Hafenbecken von Port Royal.

| Hafen | Gehört um 1700 zu | Lage |
|---|---|---|
| Port Royal | England | Südküste von Jamaika |
| Santiago de Cuba | Spanien | Südküste von Kuba |
| Tortuga | Frankreich | Insel vor der Nordküste von Hispaniola |

Jeder Hafen hat eigene Preise. Billig einkaufen, woanders teurer verkaufen: Welche Fahrt sich lohnt, findet man selbst heraus. Jeder Kapitän beginnt mit 100 Gold, der Laderaum fasst 20 Einheiten. Gold und Ladung sieht nur man selbst.

## Schiff, Crew und eigene Bucht

**Schiff ausbauen** geht in der Werft jedes Hafens: stärkerer Rumpf, mehr Kanonen, bessere Segel, größerer Laderaum. Bezahlt wird mit Gold und Waren aus dem Laderaum (Holz, Tuch, Kanonen). Die erste Stufe baut jede Werft. Für höhere Stufen braucht man eine eigene Werft in seiner Bucht.

**Crew** heuert man in der Taverne jedes Hafens an. Mit voller Crew laden die Kanonen am schnellsten nach, mit halber Crew dauert es anderthalbmal so lange.

**Die eigene Bucht:** Jeder Kapitän bekommt beim ersten Anmelden eine Bucht. Auf der Seekarte ist sie ein gelbes Viereck, im Meer ein gelber Kreis. Dort geht man mit `H` an Land und baut:

| Gebäude | Wirkung |
|---|---|
| Steg | Repariert das Schiff in der Bucht. Muss als Erstes stehen. |
| Lager | Bewahrt Waren sicher auf. Was im Lager liegt, geht beim Versenken nicht verloren. |
| Werft | Erlaubt in den Häfen höhere Ausbaustufen fürs Schiff. |
| Taverne | Platz für mehr Crew. |
| Türme | Schießen auf Piraten in der Nähe. Die Beute bekommt der Besitzer der Bucht. |
| Mauer | Schützt die Bucht beim großen Angriff. Der kommt erst später im Spiel. |

Die Buchten liegen an echten Orten: Bluefields Bay (Jamaika), Bucht von Guantánamo (Kuba), Île de la Gonâve, Île-à-Vache und Bucht von Samaná (Hispaniola) und Great Inagua (Bahamas).

**Die Pirateninsel** ist Tortuga. In der Festung zahlen alle gemeinsam Gold, Holz und Kanonen ein. Ist genug beisammen, wächst die Festung um eine Stufe: Palisade, Wachtürme, Steinmauer, Große Festung. Jeder sieht, wer wie viel beigetragen hat. Ihre Schutzwirkung kommt später mit dem bösen Piraten.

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

## Einstellen

Spielwerte stehen in `data/` und nicht im Code. Nach einer Änderung den Server neu starten.

| Datei | Inhalt |
|---|---|
| `data/game.json` | Port, Höchstzahl der Spieler (`maxPlayers`, zurzeit 3), Startgold, Reichweite zum Handeln, Abstand der Speicherungen, Kampf unter Spielern (`pvp`), Kampfwerte (`combat`), Wind (`wind`), Crew (`crew`), Wirkung der Gebäude (`bay`) |
| `data/ships.json` | Geschwindigkeit, Wendigkeit, Größe, Laderaum, Rumpf, Kanonen, Nachladezeit und Crew der Schiffe |
| `data/npcs.json` | Computerschiffe: Art, Schiffstyp, Anzahl, Sichtweite, Beute. Mehr Patrouillen (`count`, je Hafen) machen das Kapern schwerer. |
| `data/upgrades.json` | Ausbau fürs Schiff: Wirkung und Kosten je Stufe |
| `data/buildings.json` | Gebäude der Bucht: Kosten je Stufe |
| `data/island.json` | Die Pirateninsel: Hafen, Stufen und was sie kosten |
| `data/goods.json` | Die Waren |
| `data/ports.json` | Häfen: Name, Nation, ein Satz Geschichte, Stadtbild (`view`), Gouverneur ja oder nein, Lage und Preise je Ware (`buy` zahlt der Spieler, `sell` bekommt er) |
| `data/world.json` | Die Karte, Startplätze, Buchten und Beschriftungen |

Bei einem Fehler in den Dateien sagt der Server beim Start, was nicht stimmt.

### Die Karte

In `world.json` steht unter `rows` die Karte von Nord nach Süd: `#` ist Land, `.` ist Wasser. Ein Zeichen ist ein Block aus 2 × 2 Kacheln (eine Kachel hat 64 Pixel) und entspricht einem Viertelgrad, also rund 28 Kilometern. Alle anderen Angaben (Startplätze, Beschriftungen, Häfen) zählen in Kacheln.

Die Küsten stammen aus den gemeinfreien Daten von [Natural Earth](https://www.naturalearthdata.com). Das Skript `tools/karte_erzeugen.py` überträgt sie ins Raster. Für einen anderen oder größeren Ausschnitt braucht man Python 3 und die beiden Dateien `ne_10m_land.geojson` und `ne_10m_minor_islands.geojson` aus dem [Natural-Earth-Archiv](https://github.com/nvkelso/natural-earth-vector/tree/master/geojson):

```bash
python3 tools/karte_erzeugen.py --west -80 --nord 22 --spalten 48 --zeilen 22 --grad 0.25 ne_10m_land.geojson ne_10m_minor_islands.geojson
```

Mit `--nur-zeigen` wird die Karte nur im Terminal ausgegeben. Nach einem neuen Ausschnitt müssen Startplätze, Beschriftungen und Häfen neu gesetzt werden, und ein alter Spielstand passt nicht mehr zur Karte.

Eine Abweichung von der echten Karte: Tortuga liegt weiter nördlich als in Wirklichkeit (gut einen halben Grad), damit zwischen der Insel und Hispaniola eine breite Durchfahrt bleibt. Solche Nachbesserungen stehen in `tools/karte_korrekturen.json`.

## Entwickeln

```bash
npm run dev        # Server und Webseite mit automatischem Neuladen, Seite unter http://localhost:5173
npm test           # Tests für Spielregeln, Nachrichtenprüfung und Server
npm run typecheck  # TypeScript prüfen
```

Aufbau:

```
client/src/    Phaser-Szene, Eingabe, Anzeige, Verbindung zum Server
client/public/ Grafiken (Kenney Pirate Pack, Szenenbilder)
server/src/    Spielregeln, Simulation, Webserver, WebSocket
shared/        Nachrichten zwischen Client und Server
data/          Spielwerte: Schiffe, Karte, Häfen, Waren, Einstellungen
tools/         Skript, das die Karte aus echten Küstenlinien erzeugt
save/          Spielstand (entsteht beim ersten Start, nicht in Git)
tests/         Automatische Tests
```

Der Server entscheidet alles (Positionen, Kollisionen, Handel, Treffer, Beute). Die Browser schicken nur Ruder und Segel und zeigen an, was der Server meldet. Die Regeln dazu stehen in [CLAUDE.md](CLAUDE.md).

## Grafik und Lizenzen

- Schiffe, Inseln und Festungen: [Kenney Pirate Pack](https://kenney.nl/assets/pirate-pack) von Kenney Vleugels, Lizenz CC0. Danke, Kenney!
- Küstenlinien: Made with Natural Earth, gemeinfrei.
- Startbild und Szenenbilder (Städte, Piratennest, Hafen, Taverne, Gouverneur): vom Projektinhaber bereitgestellt, in `client/public/assets/szenen/`.
- Engine: [Phaser](https://phaser.io) 4, MIT-Lizenz.
- Der eigene Code steht unter der Lizenz in [LICENSE](LICENSE).
