// Sucht für jede Kachel das passende Bild aus dem Kenney Pirate Pack
// (Tilesheet/tiles_sheet.png, 16 Kacheln pro Reihe, Nummern ab 1 wie in den
// Dateinamen tile_01.png bis tile_96.png).

import type { WorldInfo } from '../../shared/protocol.ts';

export const SHEET_COLUMNS = 16;
export const WATER_TILE = 73;
/** Palmen und Büsche, werden über Graskacheln gelegt. */
export const PLANT_TILES = [71, 70, 72, 71, 88];

export interface TileSet {
  // Äußere Ecken: Wasser liegt in der genannten Richtung.
  nw: number;
  ne: number;
  sw: number;
  se: number;
  // Gerade Küsten, mehrere Bilder wechseln sich ab.
  n: number[];
  s: number[];
  w: number[];
  e: number[];
  // Innere Ecken: Nur schräg in der genannten Richtung liegt Wasser.
  notchNW: number;
  notchNE: number;
  notchSW: number;
  notchSE: number;
  center: number[];
}

/** Insel: Sandstrand außen, Gras innen. */
export const LAND_TILES: TileSet = {
  nw: 6,
  ne: 9,
  sw: 54,
  se: 57,
  n: [7, 8],
  s: [55, 56],
  w: [22, 38],
  e: [25, 41],
  notchNW: 53,
  notchNE: 52,
  notchSW: 37,
  notchSE: 36,
  center: [23, 23, 39, 23, 40, 23, 24],
};

/** Helles, flaches Wasser rund um die Inseln. */
export const SHALLOW_TILES: TileSet = {
  nw: 10,
  ne: 12,
  sw: 42,
  se: 44,
  n: [11],
  s: [43],
  w: [26],
  e: [28],
  notchNW: 75,
  notchNE: 74,
  notchSW: 59,
  notchSE: 58,
  center: [27],
};

export class Grid {
  readonly width: number;
  readonly height: number;
  private readonly cells: Uint8Array;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.cells = new Uint8Array(width * height);
  }

  has(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return false;
    return this.cells[y * this.width + x] === 1;
  }

  set(x: number, y: number): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    this.cells[y * this.width + x] = 1;
  }
}

export function landGrid(world: WorldInfo): Grid {
  const grid = new Grid(world.width, world.height);
  for (const island of world.islands) {
    island.rows.forEach((row, dy) => {
      for (let dx = 0; dx < row.length; dx++) {
        if (row[dx] === '#') grid.set(island.x + dx, island.y + dy);
      }
    });
  }
  return grid;
}

/** Jede Kachel plus ihre acht Nachbarn: das Flachwasser um das Land. */
export function dilate(source: Grid): Grid {
  const grid = new Grid(source.width, source.height);
  for (let y = 0; y < source.height; y++) {
    for (let x = 0; x < source.width; x++) {
      if (!source.has(x, y)) continue;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) grid.set(x + dx, y + dy);
      }
    }
  }
  return grid;
}

/** Fester "Zufall" je Kachel, damit die Karte bei allen gleich aussieht. */
export function tileHash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

function pick(list: number[], index: number): number {
  return list[index % list.length] ?? 0;
}

/** Kachelnummer für die Stelle (x, y) oder 0, wenn dort nichts liegt. */
export function pickTile(grid: Grid, x: number, y: number, set: TileSet): number {
  if (!grid.has(x, y)) return 0;
  const n = grid.has(x, y - 1);
  const s = grid.has(x, y + 1);
  const w = grid.has(x - 1, y);
  const e = grid.has(x + 1, y);
  if (!n && !w) return set.nw;
  if (!n && !e) return set.ne;
  if (!s && !w) return set.sw;
  if (!s && !e) return set.se;
  if (!n) return pick(set.n, x);
  if (!s) return pick(set.s, x);
  if (!w) return pick(set.w, y);
  if (!e) return pick(set.e, y);
  if (!grid.has(x - 1, y - 1)) return set.notchNW;
  if (!grid.has(x + 1, y - 1)) return set.notchNE;
  if (!grid.has(x - 1, y + 1)) return set.notchSW;
  if (!grid.has(x + 1, y + 1)) return set.notchSE;
  return pick(set.center, tileHash(x, y));
}

/** Position einer Kachel im Kachelbild in Pixeln. */
export function sheetPosition(tile: number, tileSize: number): { sx: number; sy: number } {
  const index = tile - 1;
  return { sx: (index % SHEET_COLUMNS) * tileSize, sy: Math.floor(index / SHEET_COLUMNS) * tileSize };
}
