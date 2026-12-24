// Malt jede Insel einmal aus den Kenney-Kacheln in ein eigenes Bild.
// Das spart beim Spielen Rechenzeit und es entstehen keine Fugen zwischen Kacheln.

import * as Phaser from 'phaser';
import type { WorldInfo } from '../../shared/protocol.ts';
import {
  LAND_TILES,
  PLANT_TILES,
  SHALLOW_TILES,
  WATER_TILE,
  dilate,
  landGrid,
  pickTile,
  sheetPosition,
  tileHash,
  type Grid,
} from './tiles.ts';

export interface IslandImage {
  key: string;
  /** Linke obere Ecke in Pixeln. */
  x: number;
  y: number;
}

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

export function createIslandTextures(
  scene: Phaser.Scene,
  sheetKey: string,
  world: WorldInfo,
  land: Grid = landGrid(world),
): IslandImage[] {
  const ts = world.tileSize;
  const sheet = scene.textures.get(sheetKey).getSourceImage() as CanvasImageSource;
  const shallow = dilate(land);
  // Liegen zwei Inseln dicht beieinander, wird jede Kachel trotzdem nur einmal gemalt.
  const done = new Set<number>();
  const images: IslandImage[] = [];

  world.islands.forEach((island, index) => {
    const widest = Math.max(...island.rows.map((r) => r.length));
    // Eine Kachel Rand für das Flachwasser.
    const x0 = Math.max(0, island.x - 1);
    const y0 = Math.max(0, island.y - 1);
    const x1 = Math.min(world.width, island.x + widest + 1);
    const y1 = Math.min(world.height, island.y + island.rows.length + 1);
    const { canvas, ctx } = newCanvas((x1 - x0) * ts, (y1 - y0) * ts);

    const draw = (tile: number, tx: number, ty: number): void => {
      if (tile === 0) return;
      const { sx, sy } = sheetPosition(tile, ts);
      ctx.drawImage(sheet, sx, sy, ts, ts, (tx - x0) * ts, (ty - y0) * ts, ts, ts);
    };

    for (let ty = y0; ty < y1; ty++) {
      for (let tx = x0; tx < x1; tx++) {
        const id = ty * world.width + tx;
        if (done.has(id)) continue;
        done.add(id);
        draw(pickTile(shallow, tx, ty, SHALLOW_TILES), tx, ty);
        const landTile = pickTile(land, tx, ty, LAND_TILES);
        draw(landTile, tx, ty);
        // Auf manchen Graskacheln wächst etwas.
        if (LAND_TILES.center.includes(landTile)) {
          const roll = tileHash(tx + 101, ty + 57);
          if (roll % 100 < 22) draw(PLANT_TILES[(roll >>> 8) % PLANT_TILES.length] ?? 0, tx, ty);
        }
      }
    }

    const key = `island-${index}`;
    replaceTexture(scene, key, canvas);
    images.push({ key, x: x0 * ts, y: y0 * ts });
  });

  return images;
}
