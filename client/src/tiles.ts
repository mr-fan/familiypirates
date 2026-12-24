// Sucht für jede Kachel das passende Bild aus dem Kenney Pirate Pack
// (Tilesheet/tiles_sheet.png, 16 Kacheln pro Reihe, Nummern ab 1 wie in den
// Dateinamen tile_01.png bis tile_96.png).

import type { PortInfo, WorldInfo } from '../../shared/protocol.ts';

export const SHEET_COLUMNS = 16;
export const WATER_TILE = 73;
/** Palmen und Büsche, werden über Graskacheln gelegt. */
export const PLANT_TILES = [71, 70, 72, 71, 88];

/** Festung eines Hafens: vier Türme mit Mauern, 2 x 2 Kacheln. */
export const FORT_TILES = [
  [77, 78],
  [93, 94],
];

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

  /**
   * Außerhalb der Karte geht es so weiter wie am Rand. Land, das am
   * Kartenrand endet (z. B. Kuba), bekommt so dort keine Küste gemalt.
   */
  has(x: number, y: number): boolean {
    const cx = Math.min(Math.max(x, 0), this.width - 1);
    const cy = Math.min(Math.max(y, 0), this.height - 1);
    return this.cells[cy * this.width + cx] === 1;
  }

  set(x: number, y: number): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    this.cells[y * this.width + x] = 1;
  }
}

/** Das Land in Kachelauflösung, wie es auch der Server berechnet. */
export function landGrid(world: WorldInfo): Grid {
  const grid = new Grid(world.width, world.height);
  const block = world.blockTiles;
  world.rows.forEach((row, by) => {
    for (let bx = 0; bx < row.length; bx++) {
      if (row[bx] !== '#') continue;
      for (let dy = 0; dy < block; dy++) {
        for (let dx = 0; dx < block; dx++) grid.set(bx * block + dx, by * block + dy);
      }
    }
  });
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

/** Drei Lagen der Karte als Kachelnummern, 0 = leer. Zeilen von Nord nach Süd. */
export interface MapTiles {
  /** Helles Flachwasser rund um das Land. */
  shallow: number[][];
  /** Strand und Gras. */
  land: number[][];
  /** Was auf dem Land steht: Palmen, Büsche und die Festungen der Häfen. */
  top: number[][];
}

/** Auf so vielen von 100 Graskacheln wächst etwas. */
const PLANT_PERCENT = 22;

export function buildMapTiles(world: WorldInfo, ports: PortInfo[], land: Grid = landGrid(world)): MapTiles {
  const shallowGrid = dilate(land);
  const fortAt = new Map<number, number>();
  for (const port of ports) {
    FORT_TILES.forEach((row, dy) => {
      row.forEach((tile, dx) => fortAt.set((port.fort.y + dy) * world.width + port.fort.x + dx, tile));
    });
  }

  const shallow: number[][] = [];
  const landRows: number[][] = [];
  const top: number[][] = [];
  for (let y = 0; y < world.height; y++) {
    const shallowRow: number[] = [];
    const landRow: number[] = [];
    const topRow: number[] = [];
    for (let x = 0; x < world.width; x++) {
      shallowRow.push(pickTile(shallowGrid, x, y, SHALLOW_TILES));
      const tile = pickTile(land, x, y, LAND_TILES);
      landRow.push(tile);
      const fort = fortAt.get(y * world.width + x);
      let above = 0;
      if (fort !== undefined) {
        above = fort;
      } else if (LAND_TILES.center.includes(tile)) {
        const roll = tileHash(x + 101, y + 57);
        if (roll % 100 < PLANT_PERCENT) above = PLANT_TILES[(roll >>> 8) % PLANT_TILES.length] ?? 0;
      }
      topRow.push(above);
    }
    shallow.push(shallowRow);
    landRows.push(landRow);
    top.push(topRow);
  }
  return { shallow, land: landRows, top };
}
