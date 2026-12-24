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
      pvp: false,
      bayRange: 120,
      crew: { hirePrice: 10, sinkLoss: 0.5, slowestReloadFactor: 2 },
      bay: { repairPerSecond: 10, storagePerLevel: 5, crewPerLevel: 2, towerRange: 300, towerReloadSeconds: 2 },
      combat: {
        ballSpeed: 500,
        ballRange: 400,
        ballDamage: 10,
        spreadDegrees: 0,
        respawnSeconds: 2,
        protectSeconds: 0,
        sinkCargoLoss: 0.5,
        repairPerSecond: 20,
        wantedSeconds: 30,
        defendSeconds: 20,
      },
      // headwindFactor 1 = der Wind bremst nicht. Tests zum Wind stellen ihn selbst ein.
      wind: { blowsTowardDegrees: 0, swingDegrees: 0, changeSeconds: 60, headwindFactor: 1 },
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
        hull: 100,
        cannons: 3,
        reloadSeconds: 2,
        crew: 10,
        model: 'schaluppe',
        text: 'Testschiff',
        price: { gold: 0, goods: {} },
        needsYard: 0,
      },
      // Ein größeres Schiff zum Kaufen: braucht die Werft der Bucht auf Stufe 2.
      gross: {
        name: 'Großes Testschiff',
        radius: 36,
        maxSpeed: 160,
        acceleration: 100,
        deceleration: 100,
        turnRate: 1.2,
        minTurnFactor: 0.35,
        sailSpeedFactors: [0, 0.5, 1],
        groundingDrag: 300,
        cargoCapacity: 30,
        hull: 200,
        cannons: 5,
        reloadSeconds: 2,
        crew: 16,
        model: 'fregatte',
        text: 'Groß',
        price: { gold: 60, goods: { holz: 2 } },
        needsYard: 2,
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
      landscape: Array.from({ length: 10 }, () => '..........'),
      features: [],
      // Zwei Schatzorte: an der Südküste und an der Westküste der Insel.
      landmarks: [
        { id: 'suedfels', name: 'Südfels', x: 10, y: 11.5, island: 'auf der Testinsel', coast: 'an der Südküste', hint: 'Im Süden.' },
        { id: 'westfels', name: 'Westfels', x: 8.5, y: 10, island: 'auf der Testinsel', coast: 'an der Westküste', hint: 'Im Westen.' },
      ],
      // Zwei Buchten: eine an der Nordküste der Insel (Becken um 640, 416),
      // eine an der Ostküste (Becken um 819, 608).
      bays: [
        { name: 'Nordbucht', plot: [9, 8], dock: [10, 6.5] },
        { name: 'Ostbucht', plot: [10, 9], dock: [12.8, 9.5] },
      ],
    },
    goods: { holz: { name: 'Holz', symbol: 'holz' }, zucker: { name: 'Zucker', symbol: '' } },
    ports: {
      // Das Hafenbecken liegt genau auf Startplatz 1 (Kachel 3, 10).
      testhafen: {
        name: 'Testhafen',
        nation: 'Testland',
        flag: 'england',
        info: 'Ein Hafen nur für die Tests.',
        view: 'england',
        governor: true,
        fort: [9, 9],
        dock: [3.5, 10.5],
        prices: { holz: { buy: 10, sell: 8 }, zucker: { buy: 30, sell: 25 } },
      },
    },
    // Ohne Computerschiffe. Tests dazu tragen ihre eigenen ein.
    npcs: {},
    upgrades: {
      rumpf: { name: 'Rumpf', text: '+20 Rumpf', hull: 20, cannons: 0, speedPercent: 0, cargo: 0, levels: [{ gold: 30, goods: { holz: 2 } }, { gold: 50, goods: { holz: 3 } }] },
      kanonen: { name: 'Kanonen', text: '+1 Kanone', hull: 0, cannons: 1, speedPercent: 0, cargo: 0, levels: [{ gold: 40, goods: {} }] },
      segel: { name: 'Segel', text: '+10 % Fahrt', hull: 0, cannons: 0, speedPercent: 10, cargo: 0, levels: [{ gold: 20, goods: {} }] },
      laderaum: { name: 'Laderaum', text: '+5 Plätze', hull: 0, cannons: 0, speedPercent: 0, cargo: 5, levels: [{ gold: 20, goods: {} }] },
    },
    buildings: {
      haupthaus: { name: 'Haupthaus', text: 'Haupthaus', levels: [{ gold: 10, goods: { holz: 1 } }, { gold: 10, goods: {} }, { gold: 10, goods: {} }] },
      steg: { name: 'Steg', text: 'Steg', levels: [{ gold: 10, goods: {} }, { gold: 10, goods: {} }] },
      lager: { name: 'Lager', text: 'Lager', levels: [{ gold: 10, goods: {} }, { gold: 20, goods: {} }] },
      werft: { name: 'Werft', text: 'Werft', levels: [{ gold: 10, goods: {} }, { gold: 10, goods: {} }, { gold: 10, goods: {} }] },
      taverne: { name: 'Taverne', text: 'Taverne', levels: [{ gold: 10, goods: {} }] },
      tuerme: { name: 'Türme', text: 'Türme', levels: [{ gold: 10, goods: {} }, { gold: 10, goods: {} }] },
      mauer: { name: 'Mauer', text: 'Mauer', levels: [{ gold: 10, goods: {} }] },
    },
    // Die gemeinsamen Aufgaben ruhen, damit sie andere Tests nicht stören.
    // Tests dazu stellen sich ihre Zeiten selbst ein.
    events: {
      demand: { seconds: 60, pauseSeconds: 86400, sellFactor: 2 },
      hunt: {
        pauseSeconds: 86400,
        bottleRange: 60,
        digRange: 200,
        giveRange: 300,
        piecePrice: 40,
        pieceSellPrice: 20,
        holderAwaySeconds: 30,
        treasureGold: [100, 100],
        familyGold: [50, 50],
        familyChance: 0,
        relatives: [{ name: 'Tante', female: true }],
      },
      fleet: {
        firstAfterSeconds: 86400,
        everySeconds: 86400,
        galleonName: 'Schatzgaleone',
        galleonShip: 'gross',
        escortName: 'Geleitschiff',
        escortShip: 'test',
        nation: 'spanien',
        route: [
          [3, 17, 0],
          [17, 17, 0],
        ],
        maxEscorts: 3,
        hullPerExtraPlayer: 0.5,
        sightRange: 600,
        lootGoldPerPlayer: [90, 90],
        lootCargo: [0, 0],
        escortLootGold: [10, 10],
      },
    },
    island: {
      port: 'testhafen',
      name: 'Testfestung',
      levels: [
        { name: 'Palisade', gold: 50, goods: { holz: 3 } },
        { name: 'Turm', gold: 80, goods: { holz: 5 } },
      ],
    },
  };
}

/** Zufallszahlen, die bei gleichem Startwert immer gleich ausfallen (für wiederholbare Tests). */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
