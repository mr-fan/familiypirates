# Ergänzung: Schiffe der vier Nationen

Eigenständig, ändert keine vorhandenen Dateien. Ablage: `client/public/assets/piratenspiel/nationen/`

Für den Einbau reichen diese Datei und `nationen.json`. Die Atlas-Dateien in `1x/` und `2x/` nicht einlesen, nur laden.

## Laden (Phaser)
```js
this.load.atlas('nationen', '<pfad>/1x/nationen.png', '<pfad>/1x/nationen.json');
this.load.animation('nationen_anim', '<pfad>/animationen.json');
```

## Bildnamen
- Schiffe: `{klasse}_{nation}{zustand}`, z. B. `fregatte_england_beschaedigt`
  - klasse: schaluppe, brigg, fregatte, handelsschiff, linienschiff
  - nation: england, spanien, frankreich, holland
  - zustand: leer, `_beschaedigt`, `_stark_beschaedigt`, `_wrack`
- `wappen_{nation}` (48x48), `kartenpunkt_{nation}` (24x24)
- Flagge: Bilder `flagge_{nation}_1` bis `_4`, Animation `flagge_{nation}`

Größen in Pixel (1x): schaluppe 60x95, brigg 76x113, fregatte 92x173, handelsschiff 84x135, linienschiff 104x211.
Der Bug zeigt nach unten, wie bei allen anderen Schiffen. Das Linienschiff ist das größte Schiff und braucht eine eigene Kollisionsform.
