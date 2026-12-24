// Bringt die Karte auf den Bildschirm: Wasser, Flachwasser, Land und was
// darauf steht. Alle Bilder kommen aus dem Kachelbild des Kenney Pirate Pack.

import * as Phaser from 'phaser';
import type { MapTiles } from './tiles.ts';
import { SHEET_COLUMNS, WATER_TILE, sheetPosition } from './tiles.ts';

/** Rand um jede Kachel im aufbereiteten Kachelbild (siehe createTileset). */
const EXTRUDE = 1;

function newCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Der Browser kann keine Zeichenfläche anlegen.');
  return { canvas, ctx };
}

function replaceTexture(scene: Phaser.Scene, key: string, canvas: HTMLCanvasElement): void {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  scene.textures.addCanvas(key, canvas);
}

/** Wasser als kleines Bild, das sich über das ganze Meer wiederholt. */
export function createWaterTexture(scene: Phaser.Scene, sheetKey: string, key: string, tileSize: number): void {
  const sheet = scene.textures.get(sheetKey).getSourceImage() as CanvasImageSource;
  const { canvas, ctx } = newCanvas(tileSize, tileSize);
  const { sx, sy } = sheetPosition(WATER_TILE, tileSize);
  ctx.drawImage(sheet, sx, sy, tileSize, tileSize, 0, 0, tileSize, tileSize);
  replaceTexture(scene, key, canvas);
}

/**
 * Baut aus dem Kachelbild eine Fassung, in der jede Kachel einen Rand aus
 * ihren eigenen Randpixeln hat. Ohne diesen Rand zieht die Grafikkarte beim
 * Verschieben der Karte Farbe aus der Nachbarkachel herein und es entstehen
 * dünne Linien zwischen den Kacheln.
 */
function createTileset(scene: Phaser.Scene, sheetKey: string, key: string, ts: number): void {
  const source = scene.textures.get(sheetKey).getSourceImage() as HTMLImageElement;
  const columns = SHEET_COLUMNS;
  const rows = Math.floor(source.height / ts);
  const cell = ts + 2 * EXTRUDE;
  const { canvas, ctx } = newCanvas(columns * cell, rows * cell);
  ctx.imageSmoothingEnabled = false;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const sx = col * ts;
      const sy = row * ts;
      const dx = col * cell + EXTRUDE;
      const dy = row * cell + EXTRUDE;
      // Erst die Kachel um den Rand gestreckt, dann die Kachel selbst darüber:
      // Übrig bleibt außen ein Streifen in den Farben ihres Randes.
      ctx.drawImage(source, sx, sy, ts, ts, dx - EXTRUDE, dy - EXTRUDE, cell, cell);
      ctx.clearRect(dx, dy, ts, ts);
      ctx.drawImage(source, sx, sy, ts, ts, dx, dy, ts, ts);
    }
  }
  replaceTexture(scene, key, canvas);
}

/**
 * Legt die drei Kartenlagen als Kachelkarten an. Phaser zeichnet davon nur
 * die Kacheln, die gerade im Bild sind. Das bleibt auch bei großen Karten und
 * auf schwachen Rechnern schnell. (Phasers TilemapGPULayer war im Test ohne
 * Grafikkarte fünfmal langsamer und wird deshalb nicht benutzt.)
 */
export function createMapLayers(
  scene: Phaser.Scene,
  sheetKey: string,
  tiles: MapTiles,
  tileSize: number,
  depths: { shallow: number; land: number; top: number },
): void {
  const tilesetKey = `${sheetKey}-mit-rand`;
  createTileset(scene, sheetKey, tilesetKey, tileSize);

  const lagen: [number[][], number][] = [
    [tiles.shallow, depths.shallow],
    [tiles.land, depths.land],
    [tiles.top, depths.top],
  ];
  for (const [rows, depth] of lagen) {
    // Phaser zählt die Kacheln im Bild ab 0 und nimmt -1 für "leer".
    const data = rows.map((row) => row.map((tile) => tile - 1));
    const map = scene.make.tilemap({ data, tileWidth: tileSize, tileHeight: tileSize });
    const tileset = map.addTilesetImage(tilesetKey, tilesetKey, tileSize, tileSize, EXTRUDE, 2 * EXTRUDE);
    if (!tileset) throw new Error('Das Kachelbild konnte nicht geladen werden.');
    const layer = map.createLayer(0, tileset, 0, 0);
    if (!layer) throw new Error('Die Karte konnte nicht angelegt werden.');
    layer.setDepth(depth);
  }
}
