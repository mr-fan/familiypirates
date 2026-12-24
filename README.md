# Piratenspiel fürs Heim-LAN (Arbeitstitel)

Ein Multiplayer-Piratenspiel für die Familie im Heimnetz. Jeder steuert im Browser sein eigenes Schiff, der Server läuft auf einem Rechner im Haus. Die ganze Idee steht in [KONZEPT.md](KONZEPT.md).

**Stand: Etappe 2.** Segeln, sich gegenseitig sehen, in drei Häfen handeln, Gold verdienen. Der Server speichert den Spielstand. Kampf, Basen, Wind und Ton kommen in späteren Etappen.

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
| `E` | Im Hafen das Handelsfenster öffnen und schließen |
| `Esc` | Handelsfenster schließen |

Ein Schiff dreht sich auch im Stand ein wenig. So kommt man von einer Küste wieder weg.

## Handeln

Vor jedem Hafen liegt ein heller Kreis im Wasser, das Hafenbecken. Wer hineinfährt, kann mit `E` oder einem Klick auf den Hinweis handeln. Die Segel werden dabei eingeholt.

| Hafen | Gehört um 1700 zu | Lage |
|---|---|---|
| Port Royal | England | Südküste von Jamaika |
| Santiago de Cuba | Spanien | Südküste von Kuba |
| Tortuga | Frankreich | Insel vor der Nordküste von Hispaniola |

Jeder Hafen hat eigene Preise. Billig einkaufen, woanders teurer verkaufen: Welche Fahrt sich lohnt, findet man selbst heraus. Jeder Kapitän beginnt mit 100 Gold, der Laderaum fasst 20 Einheiten. Gold und Ladung sieht nur man selbst.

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
| `data/game.json` | Port, Höchstzahl der Spieler (`maxPlayers`, zurzeit 3), Startgold, Reichweite zum Handeln, Abstand der Speicherungen |
| `data/ships.json` | Geschwindigkeit, Wendigkeit, Größe und Laderaum der Schiffe |
| `data/goods.json` | Die Waren |
| `data/ports.json` | Häfen: Name, Nation, ein Satz Geschichte, Lage und Preise je Ware (`buy` zahlt der Spieler, `sell` bekommt er) |
| `data/world.json` | Die Karte, Startplätze und Beschriftungen |

Bei einem Fehler in den Dateien sagt der Server beim Start, was nicht stimmt.

### Die Karte

In `world.json` steht unter `rows` die Karte von Nord nach Süd: `#` ist Land, `.` ist Wasser. Ein Zeichen ist ein Block aus 2 × 2 Kacheln (eine Kachel hat 64 Pixel) und entspricht einem Viertelgrad, also rund 28 Kilometern. Alle anderen Angaben (Startplätze, Beschriftungen, Häfen) zählen in Kacheln.

Die Küsten stammen aus den gemeinfreien Daten von [Natural Earth](https://www.naturalearthdata.com). Das Skript `tools/karte_erzeugen.py` überträgt sie ins Raster. Für einen anderen oder größeren Ausschnitt braucht man Python 3 und die beiden Dateien `ne_10m_land.geojson` und `ne_10m_minor_islands.geojson` aus dem [Natural-Earth-Archiv](https://github.com/nvkelso/natural-earth-vector/tree/master/geojson):

```bash
python3 tools/karte_erzeugen.py --west -80 --nord 22 --spalten 48 --zeilen 22 --grad 0.25 ne_10m_land.geojson ne_10m_minor_islands.geojson
```

Mit `--nur-zeigen` wird die Karte nur im Terminal ausgegeben. Nach einem neuen Ausschnitt müssen Startplätze, Beschriftungen und Häfen neu gesetzt werden, und ein alter Spielstand passt nicht mehr zur Karte.

Eine Abweichung von der echten Karte: Tortuga liegt etwas weiter nördlich als in Wirklichkeit, damit zwischen der Insel und Hispaniola eine Durchfahrt bleibt. Solche Nachbesserungen stehen in `tools/karte_korrekturen.json`.

## Entwickeln

```bash
npm run dev        # Server und Webseite mit automatischem Neuladen, Seite unter http://localhost:5173
npm test           # Tests für Spielregeln, Nachrichtenprüfung und Server
npm run typecheck  # TypeScript prüfen
```

Aufbau:

```
client/src/    Phaser-Szene, Eingabe, Anzeige, Verbindung zum Server
client/public/ Grafiken (Kenney Pirate Pack)
server/src/    Spielregeln, Simulation, Webserver, WebSocket
shared/        Nachrichten zwischen Client und Server
data/          Spielwerte: Schiffe, Karte, Häfen, Waren, Einstellungen
tools/         Skript, das die Karte aus echten Küstenlinien erzeugt
save/          Spielstand (entsteht beim ersten Start, nicht in Git)
tests/         Automatische Tests
```

Der Server entscheidet alles (Positionen, Kollisionen, Handel). Die Browser schicken nur Ruder und Segel und zeigen an, was der Server meldet. Die Regeln dazu stehen in [CLAUDE.md](CLAUDE.md).

## Grafik und Lizenzen

- Schiffe, Inseln und Festungen: [Kenney Pirate Pack](https://kenney.nl/assets/pirate-pack) von Kenney Vleugels, Lizenz CC0. Danke, Kenney!
- Küstenlinien: Made with Natural Earth, gemeinfrei.
- Engine: [Phaser](https://phaser.io) 4, MIT-Lizenz.
- Der eigene Code steht unter der Lizenz in [LICENSE](LICENSE).
