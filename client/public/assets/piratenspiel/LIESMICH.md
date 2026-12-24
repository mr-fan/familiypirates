# Assets für das Piratenspiel

Ergänzung zum Kenney Pirate Pack im gleichen Stil. Bilder: CC0, frei nutzbar. Phaser (nur in `demo/`): MIT-Lizenz.

## Inhalt
- `atlas/1x`, `atlas/2x`: Phaser-Atlanten (je PNG + JSON). Im Spiel diese verwenden.
  - `objekte`: 72 Bilder für Landschaft, Landmarken, Schatz, See, Hafen, Wege (unverändert seit Version 1)
  - `schiffe`: 60 Bilder. Schaluppe und Fregatte in 6 Farben, dazu Handelsschiff, Schatzgaleone, Piratenkönig; alle mit 4 Zuständen (ohne Zusatz, `_beschaedigt`, `_stark_beschaedigt`, `_wrack`)
  - `gebaeude`: 45 Bilder. Ausbaustufen, Mauern, Kai, Inselfestung, Baustellen, Trümmer
  - `symbole`: 57 Bilder. Symbole 48x48, Tafeln, Knöpfe, Balken, Flaggen, Kartenpunkte
  - `effekte`: 77 Einzelbilder für 15 Animationen
- `animationen.json`: fertige Animationen, laden mit `this.load.animation('animationen', '.../animationen.json')`. Der Atlas muss den Schlüssel `effekte` haben.
- `ausbau.json`: welches Bild zu welcher Ausbaustufe, Baustelle und Zerstörung gehört.
- `uebersichten/`: Bilder aller Teile mit Namen.
- `einzeln/`: dieselben Objekte als SVG, PNG und PNG in doppelter Größe.
- `landschaft/`: neue Böden, Kachelgröße 64 (1x) bzw. 128 (2x).
  - `tiles_*.png`: komplette Kachelbögen mit derselben Anordnung wie Kenneys `tiles_sheet.png`, also direkt austauschbar. Die Kacheln 81 bis 86 (fertige Strandszenen) sind dort leer.
  - `auflage_*.png`: transparente Flächen für Dschungel, Savanne, Sumpf, Vulkan und Teich, die auf vorhandenes Land gelegt werden.
- `original/`: benötigte Bögen aus dem Kenney-Paket.
- `schatzorte.json`: 14 Landmarken mit je einem Hinweistext.
- `demo/`: Beispielkarte (`index.html`) und animierte Seeschlacht mit Basis (`seeschlacht.html`), Phaser 4.3.0. `autotile.js` wählt zu einer Landform automatisch die Randkacheln.

## Demo starten
Im Ordner dieser Datei: `python3 -m http.server 8000`, dann im Browser `http://localhost:8000/demo/` öffnen.

## Hinweise
- Kachelnummern beginnen bei 1 (`tile_01`), Phaser-Frames bei 0. Also Frame = Nummer - 1.
- Landflächen müssen überall mindestens 2 Felder breit sein.
- Wege gibt es als Gerade, Kurve, Abzweig, Kreuzung und Ende. Andere Richtungen durch Drehen in 90-Grad-Schritten.
- Alle Schiffe zeigen mit dem Bug nach unten, wie bei Kenney. Das Kenney-Schiff ist die mittlere Größe (Brigg) zwischen Schaluppe und Fregatte.
- Mündungsfeuer zeigt nach rechts, Kielwasser gehört hinter das Heck (Beispiel in `seeschlacht.js`).
- Bilder mit `_9teilig` sind für `this.add.nineslice` gedacht: Rand 16 bei Tafeln, 14 bei Knöpfen (bei 2x doppelt).
- Mauerteile und Kai in 90-Grad-Schritten drehen. Mauerstufe 2 sind Kenneys Steinmauern.
