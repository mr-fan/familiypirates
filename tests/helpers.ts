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
    game: {
      port: 0,
      maxPlayers: 3,
      tickRate: 20,
      startShip: 'test',
      startGold: 100,
      tradeRange: 150,
      saveIntervalSeconds: 3600,
      ...overrides,
    },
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
        cargoCapacity: 10,
      },
    },
    world: {
      tileSize: 64,
      blockTiles: 2,
      // 10 x 10 Blöcke = 20 x 20 Kacheln, Insel auf den Kacheln 8 bis 11.
      rows: [
        '..........',
        '..........',
        '..........',
        '..........',
        '....##....',
        '....##....',
        '..........',
        '..........',
        '..........',
        '..........',
      ],
      spawns: [
        [3, 10],
        [3, 3],
        [16, 16],
      ],
      labels: [{ name: 'Testinsel', x: 10, y: 10, kind: 'land' }],
    },
    goods: { holz: { name: 'Holz' }, zucker: { name: 'Zucker' } },
    ports: {
      // Das Hafenbecken liegt genau auf Startplatz 1 (Kachel 3, 10).
      testhafen: {
        name: 'Testhafen',
        nation: 'Testland',
        info: 'Ein Hafen nur für die Tests.',
        fort: [9, 9],
        dock: [3.5, 10.5],
        prices: { holz: { buy: 10, sell: 8 }, zucker: { buy: 30, sell: 25 } },
      },
    },
  };
}
