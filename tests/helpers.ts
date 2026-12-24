import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, type Config } from '../server/src/config.ts';

export const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Die echten Spieldaten aus data/. So prüfen die Tests auch gleich die Dateien. */
export function realConfig(): Config {
  return loadConfig(join(projectRoot, 'data'));
}

/** Kleine Testkarte: 20 x 20 Kacheln, eine Insel aus 2 x 2 Blöcken in der Mitte. */
export function testConfig(overrides: Partial<Config['game']> = {}): Config {
  return {
    game: { port: 0, maxPlayers: 3, tickRate: 20, startShip: 'test', ...overrides },
    ships: {
      test: {
        name: 'Testschiff',
        radius: 30,
        maxSpeed: 200,
        acceleration: 100,
        deceleration: 100,
        turnRate: 1.5,
        minTurnFactor: 0.35,
        sailSpeedFactors: [0, 0.5, 1],
        groundingDrag: 300,
      },
    },
    world: {
      tileSize: 64,
      width: 20,
      height: 20,
      blockTiles: 2,
      spawns: [
        [3, 10],
        [3, 3],
        [16, 16],
      ],
      islands: [{ name: 'Testinsel', x: 8, y: 8, rows: ['##', '##'] }],
    },
  };
}
