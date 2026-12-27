# See-Ereignisse: Delfine, Wal, Schiffbrüchige, Geisterschiff, Marktschiff

Ablage: `client/public/assets/piratenspiel/`. Eigenständig, ändert keine vorhandenen Dateien.
Diese Datei reicht zum Einbau. Die Dateien in `1x/` und `2x/` nicht einlesen, nur im Spiel laden.

## Laden
```js
for (const a of ['delfine', 'wal', 'schiffbruechige', 'geisterschiff', 'marktschiff']) {
  this.load.atlas(a, `${pfad}/${a}/1x/${a}.png`, `${pfad}/${a}/1x/${a}.json`);
  this.load.animation(`${a}_anim`, `${pfad}/${a}/animationen.json`);
}
```

## Animationen
Größen in Pixel bei 1x. Kopf und Bug zeigen immer nach unten, wie bei allen Schiffen.

| Atlas | Animation | Wiederholung | Bildgröße | Körper/Rumpf |
|---|---|---|---|---|
| delfine | `delfin_schwimmen` | endlos | 76x108 | 27x90 |
| delfine | `delfin_jung_schwimmen` | endlos | 50x72 | 17x58 |
| delfine | `delfin_sprung` | einmal | 152x172 | |
| wal | `wal_taucht_auf`, `wal_blaest`, `wal_taucht_ab` | einmal | 160x248 | 64x165 |
| wal | `wal_schwimmt` | endlos | 160x248 | 64x165 |
| schiffbruechige | `schiffbruechiger_winkt` (Mann), `schiffbruechige_winkt` (Frau) | endlos | 112x120 | 67x80 |
| schiffbruechige | `floss_leer` | endlos | 112x120 | 67x80 |
| geisterschiff | `geisterschiff_faehrt` | endlos | 124x204 | 50x158 |
| geisterschiff | `geisterschiff_verschwindet` | einmal | 124x204 | |
| marktschiff | `marktschiff_faehrt`, `marktschiff_handelt` | endlos | 128x226 | 68x186 |

Einzelbilder im Atlas marktschiff: `marktschiff_sprechblase` (52x52), `marktschiff_kartenpunkt` (24x24).

## Hinweise
- **Delfine:** In Gruppen jede Animation mit anderem `startFrame` beginnen. Nach `delfin_sprung` zurück zu `delfin_schwimmen`.
- **Wal:** Reihenfolge mit `chain`, nach `wal_taucht_ab` das Sprite entfernen. `setScale(0.5)` ergibt ein Walkalb.
  ```js
  wal.play('wal_taucht_auf');
  wal.chain(['wal_blaest', { key: 'wal_schwimmt', repeat: 4 }, 'wal_blaest', 'wal_taucht_ab']);
  ```
- **Schiffbrüchige:** Floß höchstens etwa 15 Grad drehen, sonst steht die Figur auf dem Kopf. Nach der Rettung auf `floss_leer` wechseln und ausblenden.
- **Geisterschiff:** Auftauchen mit `playReverse('geisterschiff_verschwindet')`, danach `geisterschiff_faehrt`. Das letzte Bild beim Verschwinden ist leer, dann das Sprite entfernen.
- **Marktschiff:** Nicht verwechseln mit `handelsschiff` aus dem Atlas `schiffe` (das zum Kapern). Beide Zustände liegen deckungsgleich, beim Wechsel etwa 300 ms überblenden. Sprechblase nicht mitdrehen. Kielwasser aus dem Atlas `effekte` nur in Fahrt.
