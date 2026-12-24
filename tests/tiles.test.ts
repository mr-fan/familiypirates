import { describe, expect, it } from 'vitest';
import { Grid, LAND_TILES, dilate, landGrid, pickTile, sheetPosition } from '../client/src/tiles.ts';
import { World } from '../server/src/world.ts';
import { realConfig } from './helpers.ts';

describe('Kachelauswahl', () => {
  // Ein Rechteck aus 4 x 4 Landkacheln ab (2, 2).
  const grid = new Grid(10, 10);
  for (let y = 2; y < 6; y++) for (let x = 2; x < 6; x++) grid.set(x, y);

  it('wählt Ecken, Kanten und Mitte', () => {
    expect(pickTile(grid, 2, 2, LAND_TILES)).toBe(LAND_TILES.nw);
    expect(pickTile(grid, 5, 2, LAND_TILES)).toBe(LAND_TILES.ne);
    expect(pickTile(grid, 2, 5, LAND_TILES)).toBe(LAND_TILES.sw);
    expect(pickTile(grid, 5, 5, LAND_TILES)).toBe(LAND_TILES.se);
    expect(LAND_TILES.n).toContain(pickTile(grid, 3, 2, LAND_TILES));
    expect(LAND_TILES.w).toContain(pickTile(grid, 2, 3, LAND_TILES));
    expect(LAND_TILES.center).toContain(pickTile(grid, 3, 3, LAND_TILES));
    expect(pickTile(grid, 0, 0, LAND_TILES)).toBe(0);
  });

  it('wählt die innere Ecke, wenn nur schräg Wasser liegt', () => {
    const bay = new Grid(10, 10);
    for (let y = 2; y < 8; y++) for (let x = 2; x < 8; x++) if (x < 6 || y < 6) bay.set(x, y);
    expect(pickTile(bay, 5, 5, LAND_TILES)).toBe(LAND_TILES.notchSE);
  });

  it('legt Flachwasser eine Kachel breit um das Land', () => {
    const shallow = dilate(grid);
    expect(shallow.has(1, 1)).toBe(true);
    expect(shallow.has(6, 6)).toBe(true);
    expect(shallow.has(0, 0)).toBe(false);
  });

  it('findet die Kachel im Kachelbild', () => {
    expect(sheetPosition(1, 64)).toEqual({ sx: 0, sy: 0 });
    expect(sheetPosition(17, 64)).toEqual({ sx: 0, sy: 64 });
    expect(sheetPosition(73, 64)).toEqual({ sx: 8 * 64, sy: 4 * 64 });
  });

  it('sieht dasselbe Land wie der Server', () => {
    const world = new World(realConfig().world);
    const grid2 = landGrid(world.info);
    for (let y = 0; y < world.height; y++) {
      for (let x = 0; x < world.width; x++) {
        expect(grid2.has(x, y)).toBe(world.isLand(x, y));
      }
    }
  });
});
