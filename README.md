# Piratenspiel fürs Heim-LAN (Arbeitstitel)

Ein Multiplayer-Piratenspiel für die Familie im Heimnetz. Jeder steuert im Browser sein eigenes Schiff, der Server läuft auf einem Rechner im Haus. Die ganze Idee steht in [KONZEPT.md](KONZEPT.md).

**Stand: Etappe 1.** Server starten, Adresse im Browser öffnen, Namen eingeben, segeln, sich gegenseitig sehen. Inseln sind Hindernisse. Handel, Kampf, Basen, Wind, Ton und Speichern kommen in späteren Etappen.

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

Ein Schiff dreht sich auch im Stand ein wenig. So kommt man von einer Küste wieder weg.

## Aussteigen und wieder einsteigen

- Wer das Fenster schließt oder die Verbindung verliert, verschwindet vom Meer. Schiff und Position merkt sich der Server.
- Mit demselben Namen bekommt man sein Schiff an derselben Stelle zurück, auch von einem anderen PC aus.
- Reißt nur kurz die Verbindung ab, verbindet sich die Seite von selbst wieder.
- Wird der Server neu gestartet, beginnen alle neu. Gespeichert wird erst ab Etappe 2.
- Öffnet man denselben Namen im selben Browser ein zweites Mal, übernimmt das neue Fenster das Schiff.

## Einstellen

Spielwerte stehen in `data/` und nicht im Code. Nach einer Änderung den Server neu starten.

| Datei | Inhalt |
|---|---|
| `data/game.json` | Port, Höchstzahl der Spieler (`maxPlayers`, zurzeit 3), Takt des Servers |
| `data/ships.json` | Geschwindigkeit, Wendigkeit und Größe der Schiffe |
| `data/world.json` | Größe der Karte, Inseln, Startplätze |

Inseln in `world.json`: `x` und `y` sind die linke obere Ecke in Kacheln (eine Kachel hat 64 Pixel). In `rows` steht `#` für Land und `.` für Wasser. Ein Zeichen ist ein Block aus 2 × 2 Kacheln, weil die Küstenbilder nur für Land passen, das mindestens zwei Kacheln breit ist. Inseln dürfen sich nicht berühren. Bei einem Fehler in den Dateien sagt der Server beim Start, was nicht stimmt.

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
data/          Spielwerte: Schiffe, Karte, Einstellungen
tests/         Automatische Tests
```

Der Server entscheidet alles (Positionen, Kollisionen). Die Browser schicken nur Ruder und Segel und zeigen an, was der Server meldet. Die Regeln dazu stehen in [CLAUDE.md](CLAUDE.md).

## Grafik und Lizenzen

- Schiffe und Inseln: [Kenney Pirate Pack](https://kenney.nl/assets/pirate-pack) von Kenney Vleugels, Lizenz CC0. Danke, Kenney!
- Engine: [Phaser](https://phaser.io) 4, MIT-Lizenz.
- Der eigene Code steht unter der Lizenz in [LICENSE](LICENSE).
