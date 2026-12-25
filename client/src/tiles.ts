// Sucht für jede Kachel das passende Bild aus dem Kenney Pirate Pack
// (Tilesheet/tiles_sheet.png, 16 Kacheln pro Reihe, Nummern ab 1 wie in den
// Dateinamen tile_01.png bis tile_96.png).

import { ZONE_KINDS, type PortInfo, type WorldInfo, type ZoneKind } from '../../shared/protocol.ts';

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

/** So viele Kacheln hat ein Kachelbild (16 x 6). Weitere Bilder hängen mit diesem Abstand an. */
export const SHEET_TILES = 96;

/** Buchstaben für die Landschaften in world.json. */
const ZONE_LETTER: Record<ZoneKind, string> = { dschungel: 'D', savanne: 'S', sumpf: 'U', teich: 'T' };

/**
 * Die Flächen für Dschungel, Savanne, Sumpf und Teich haben dieselbe
 * Anordnung wie die Graskacheln, nur ohne den Strand. Kachel 24 (Blumen) ist
 * dort leer und fehlt deshalb in der Mitte.
 */
const ZONE_TILES: TileSet = { ...LAND_TILES, center: [23, 39, 23, 40] };

/** Vier Lagen der Karte als Kachelnummern, 0 = leer. Zeilen von Nord nach Süd. */
export interface MapTiles {
  /**
   * Landschaftsflächen über dem Gras. Die Nummern zählen im zusammengesetzten
   * Kachelbild weiter: Dschungel ab 97, Savanne ab 193, Sumpf ab 289, Teich ab 385.
   */
  zones: number[][];
  /** Helles Flachwasser rund um das Land. */
  shallow: number[][];
  /** Strand und Gras. */
  land: number[][];
  /** Was auf dem Land steht: Palmen, Büsche und die Festungen der Häfen. */
  top: number[][];
}

/** Auf so vielen von 100 Graskacheln wächst etwas. */
const PLANT_PERCENT = 22;

/** Land, das rundherum (alle acht Nachbarn) von Land umgeben ist: dort liegt Gras, kein Strand. */
export function interiorGrid(land: Grid): Grid {
  const grid = new Grid(land.width, land.height);
  for (let y = 0; y < land.height; y++) {
    for (let x = 0; x < land.width; x++) {
      let inside = true;
      for (let dy = -1; dy <= 1 && inside; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!land.has(x + dx, y + dy)) {
            inside = false;
            break;
          }
        }
      }
      if (inside) grid.set(x, y);
    }
  }
  return grid;
}

/**
 * Die Fläche einer Landschaft in Kachelauflösung: nur im Inselinneren und
 * überall mindestens zwei Kacheln breit, damit die Randkacheln passen.
 */
export function zoneGrid(world: WorldInfo, kind: ZoneKind, interior: Grid): Grid {
  const letter = ZONE_LETTER[kind];
  const block = world.blockTiles;
  const raw = new Grid(world.width, world.height);
  world.landscape.forEach((row, by) => {
    for (let bx = 0; bx < row.length; bx++) {
      if (row[bx] !== letter) continue;
      for (let dy = 0; dy < block; dy++) {
        for (let dx = 0; dx < block; dx++) {
          const x = bx * block + dx;
          const y = by * block + dy;
          // Am Kartenrand gilt "außerhalb geht es weiter" nicht: Die Fläche endet dort.
          if (interior.has(x, y)) raw.set(x, y);
        }
      }
    }
  });
  // Nur Kacheln behalten, die zu einem vollen 2-x-2-Viereck gehören.
  const inMap = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < raw.width && y < raw.height && raw.has(x, y);
  const grid = new Grid(world.width, world.height);
  for (let y = 0; y < raw.height - 1; y++) {
    for (let x = 0; x < raw.width - 1; x++) {
      if (inMap(x, y) && inMap(x + 1, y) && inMap(x, y + 1) && inMap(x + 1, y + 1)) {
        grid.set(x, y);
        grid.set(x + 1, y);
        grid.set(x, y + 1);
        grid.set(x + 1, y + 1);
      }
    }
  }
  return grid;
}

/** Wie Grid.has, aber außerhalb der Karte ist nichts. */
function strictly(grid: Grid): Grid {
  const copy = new Grid(grid.width + 2, grid.height + 2);
  for (let y = 0; y < grid.height; y++) for (let x = 0; x < grid.width; x++) if (grid.has(x, y)) copy.set(x + 1, y + 1);
  return copy;
}

export function buildMapTiles(
  world: WorldInfo,
  ports: PortInfo[],
  land: Grid = landGrid(world),
  /** Häfen, deren Festung nicht aus Kacheln gemalt wird (z. B. die Pirateninsel). */
  withoutFort: Set<string> = new Set(),
): MapTiles {
  const shallowGrid = dilate(land);
  const fortAt = new Map<number, number>();
  for (const port of ports) {
    if (withoutFort.has(port.id)) continue;
    FORT_TILES.forEach((row, dy) => {
      row.forEach((tile, dx) => fortAt.set((port.fort.y + dy) * world.width + port.fort.x + dx, tile));
    });
  }

  // Landschaftsflächen: je Art eine Form, die Kachelnummern im zusammengesetzten Bild versetzt.
  const interior = interiorGrid(land);
  const zoneShapes = ZONE_KINDS.map((kind) => strictly(zoneGrid(world, kind, interior)));
  const zones: number[][] = [];
  const inZone = new Set<number>();
  for (let y = 0; y < world.height; y++) {
    const row: number[] = [];
    for (let x = 0; x < world.width; x++) {
      let tile = 0;
      zoneShapes.forEach((shape, index) => {
        const picked = pickTile(shape, x + 1, y + 1, ZONE_TILES);
        if (picked) {
          tile = picked + (index + 1) * SHEET_TILES;
          inZone.add(y * world.width + x);
        }
      });
      row.push(tile);
    }
    zones.push(row);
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
      } else if (LAND_TILES.center.includes(tile) && !inZone.has(y * world.width + x)) {
        // Die kleinen Pflanzen aus dem Kenney-Paket wachsen nur auf freiem Gras.
        const roll = tileHash(x + 101, y + 57);
        if (roll % 100 < PLANT_PERCENT) above = PLANT_TILES[(roll >>> 8) % PLANT_TILES.length] ?? 0;
      }
      topRow.push(above);
    }
    shallow.push(shallowRow);
    landRows.push(landRow);
    top.push(topRow);
  }
  return { zones, shallow, land: landRows, top };
}
