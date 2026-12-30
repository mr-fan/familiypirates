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
      hideouts: { minMainHouse: 2, perLevel: 1, gold: 40, goods: { holz: 2 } },
      // Die Kapitänsprüfung zahlt in den Tests nichts, damit Gold in anderen Tests nicht unerwartet wächst.
      exam: null,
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
        { id: 'suedfels', name: 'Südfels', sprite: 'schaedelfels', x: 10, y: 11.5, island: 'auf der Testinsel', coast: 'an der Südküste', hint: 'Im Süden.', puzzle: 'dig', look: 'strand' },
        { id: 'westfels', name: 'Westfels', sprite: 'steinkopf', x: 8.5, y: 10, island: 'auf der Testinsel', coast: 'an der Westküste', hint: 'Im Westen.', puzzle: 'dig', look: 'strand' },
      ],
      // Zwei Buchten: eine an der Nordküste der Insel (Becken um 640, 416),
      // eine an der Ostküste (Becken um 819, 608).
      bays: [
        { name: 'Nordbucht', plot: [9, 8], dock: [10, 6.5] },
        { name: 'Ostbucht', plot: [10, 9], dock: [12.8, 9.5] },
      ],
      // Ein Versteck an der Südküste (Becken um 640, 819). Die Testkarte hat keinen Bezug zur Erde.
      hideouts: [{ name: 'Südversteck', plot: [9, 11], dock: [10, 12.8] }],
      region: null,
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
        letters: true,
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
      demand: { seconds: 60, pauseSeconds: 86400, sellFactor: 2, most: 1 },
      bargain: { seconds: 60, pauseSeconds: 86400, buyFactor: 0.5, most: 1 },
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
        familyChances: [0],
        relatives: [
          { id: 'tante', name: 'Tante', female: true, role: 'die Bäuerin', bonus: 'produce', value: 60, good: 'holz' },
          { id: 'onkel', name: 'Onkel', female: false, role: 'der Wirt', bonus: 'crew', value: 2, good: '' },
        ],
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
      // Auf See ist nichts los, wenn ein Test es nicht einschaltet.
      sea: {
        flotsam: { perCaptain: 0, everySeconds: 10, staySeconds: 60, range: 60, gold: [20, 20], goods: [2, 2], richChance: 0 },
        whirlpool: { everySeconds: 0, staySeconds: 60, range: 200, core: 40, pull: 60, swirl: 100, damage: 10 },
        kraken: { everySeconds: 0, staySeconds: 25, speed: 80, radius: 55, gripRange: 110, heldSpeed: 10, holdSeconds: 10, damagePerSecond: 4, hits: 4, gold: [100, 100] },
      },
      // Auch Begegnungen und Wetter schlafen, bis ein Test sie weckt.
      encounters: {
        everySeconds: 0,
        weights: { castaway: 1, dolphins: 1, whale: 1, market: 1, ghost: 1 },
        staySeconds: { castaway: 60, dolphins: 30, whale: 30, market: 60, ghost: 10 },
        reach: 80,
        rescueGold: [50, 50],
        dolphinRange: 150,
        dolphinSeconds: 5,
        dolphinSpeed: 1.25,
        marketPrice: 0.5,
        marketStock: [6, 6],
        ghostLoot: 3,
      },
      weather: { everySeconds: 0, calmSeconds: 10, calmSpeed: 0.5, stormSeconds: 10, stormWith: 1.3, stormAgainst: 0.6 },
    },
    contracts: {
      offers: 0,
      refreshSeconds: 600,
      reputation: 5,
      pirateBonus: 0.5,
      deliveryAmount: [2, 2],
      deliveryBudget: 1000,
      deliveryFactor: 1.5,
      kinds: {
        delivery: { weight: 1, need: 1, gold: 20, goldPerDistance: 0, distance: [0, 99999] },
        letter: { weight: 1, need: 1, gold: 30, goldPerDistance: 0, distance: [0, 99999] },
        explorer: { weight: 1, need: 1, gold: 50, goldPerDistance: 0, distance: [0, 0] },
        flotsam: { weight: 1, need: 2, gold: 40, goldPerDistance: 0, distance: [0, 0] },
        pirates: { weight: 1, need: 1, gold: 60, goldPerDistance: 0, distance: [0, 0] },
        escort: { weight: 1, need: 1, gold: 80, goldPerDistance: 0, distance: [0, 99999] },
        kraken: { weight: 1, need: 1, gold: 90, goldPerDistance: 0, distance: [0, 0] },
      },
      escort: { ship: 'test', hullFactor: 3, raiderShip: 'test', raiderHullFactor: 1, raiders: 1, raiderGold: [10, 10] },
      relief: { everySeconds: 0, seconds: 60, goods: ['holz'], perCaptain: 4, factor: 2, reputation: 10 },
      race: { pauseSeconds: 0, gatherSeconds: 5, aloneSeconds: 5, distance: [0, 99999], parSpeed: 0.5, gold: 100, consolation: 30 },
    },
    fencing: {
      hullShare: 0.5,
      range: 150,
      goldFactor: 2,
      cargoFactor: 2,
      reputationFactor: 0.5,
      back: 2,
      idleSeconds: 30,
      restSeconds: 10,
      ownShare: 0.5,
      foes: {
        merchant: { name: 'Kaufmann', figure: 'kaufmann', voice: 'kaufmann', levels: [1], steps: 2 },
        pirate: { name: 'Pirat', figure: 'pirat', voice: 'rotbart', levels: [1], steps: 2 },
        patrol: { name: 'Offizier', figure: 'offizier', voice: 'offizier', levels: [1], steps: 2 },
        galleon: { name: 'Admiral', figure: 'offizier', voice: 'admiral', levels: [1, 2], steps: 3 },
        boss: { name: 'Blackbeard', figure: 'blackbeard', voice: 'blackbeard', levels: [2], steps: 3 },
      },
      sayings: [
        { id: 'fisch', level: 1, topic: 'hut', rhyme: 'isch', taunt: 'Fisch!', answer: 'Tisch!' },
        { id: 'topf', level: 1, topic: 'hut', rhyme: 'opf', taunt: 'Topf!', answer: 'Kopf!' },
        { id: 'maus', level: 1, topic: 'mut', rhyme: 'aus', taunt: 'Maus!', answer: 'Raus!' },
        { id: 'haus', level: 1, topic: 'mut', rhyme: 'aus', taunt: 'Haus!', answer: 'Aus!' },
        { id: 'bart', level: 2, topic: 'mut', rhyme: 'art', taunt: 'Bart!', answer: 'Hart!' },
      ],
    },
    puzzles: realConfig().puzzles,
    cards: realConfig().cards,
    // Sonderaufträge kommen in den Tests nur, wenn einer sie haben will.
    rescues: { ...realConfig().rescues, ship: 'test', firstSeconds: 1e6 },
    diplomacy: {
      nations: {
        england: { name: 'England', enemies: ['spanien', 'frankreich'] },
        spanien: { name: 'Spanien', enemies: ['england', 'holland'] },
        frankreich: { name: 'Frankreich', enemies: ['england', 'holland'] },
        holland: { name: 'Holland', enemies: ['spanien', 'frankreich'] },
      },
      letterPrice: 50,
      pardonGoldPerPoint: 2,
      bounty: 15,
      allyAt: 80,
      respect: { at: 30, pricePercent: 10, pieceFactor: 0.5, newsSeconds: 60, pieceChance: 0, helpRange: 500 },
      sinkMerchant: -10,
      sinkPatrol: -20,
      sinkGalleon: -30,
      privateer: 5,
      sinkPirate: 3,
      sinkBoss: 15,
      defendPort: 20,
      unitsPerPoint: 2,
    },
    // Der böse Pirat ruht, damit er andere Tests nicht stört.
    boss: {
      name: 'Blackbeard',
      intro: 'Ein Satz zu ihm.',
      scene: false,
      ship: 'gross',
      escortName: 'Scherge',
      escortShip: 'test',
      firstAfterSeconds: 864000,
      restSeconds: 864000,
      hullPerExtraPlayer: 0.5,
      sightRange: 500,
      levels: [
        { hullFactor: 0.5, escorts: 0, lootGold: [40, 40] },
        { hullFactor: 1, escorts: 1, lootGold: [60, 60] },
      ],
      final: { hullFactor: 1.5, escorts: 1, lootGold: [100, 100] },
      // In den Tests genügt ein Haupthaus als Burg. Die Regel mit Mauer und Turm hat eigene Tests.
      raid: { minWall: 0, minTowers: 0, bombardSeconds: 10, secondsPerWallLevel: 5, storageLoss: 0.5, lossPerWallLevel: 0.5, portClosedSeconds: 20, ruinsSeconds: 15 },
      fortress: { minLevel: 0, baseSeconds: 10, secondsPerLevel: 10, reloadSeconds: 2, haveLoss: 0.5 },
    },
    settings: {
      levels: {
        leicht: { name: 'Leicht', text: 'Leichter.', values: { pirates: 0.5, patrols: 0.5, enemyDamage: 0.5, sinkLoss: 0.5, bossHull: 0.75, bossPace: 0.75, hazards: 0.5, puzzles: 0.5 } },
        mittel: { name: 'Mittel', text: 'Wie in den Dateien.', values: { pirates: 1, patrols: 1, enemyDamage: 1, sinkLoss: 1, bossHull: 1, bossPace: 1, hazards: 1, puzzles: 1 } },
        schwer: { name: 'Schwer', text: 'Schwerer.', values: { pirates: 1.5, patrols: 1.5, enemyDamage: 1.5, sinkLoss: 1.5, bossHull: 1.5, bossPace: 1.25, hazards: 1.5, puzzles: 1.5 } },
      },
      gentle: { damage: 0.5, sinkLoss: 0, leftAlone: false },
      startGold: [100, 300, 1000],
      startShips: ['test', 'gross'],
      campaigns: {
        kurz: { name: 'Kurz', text: 'Kurz.', extraRaids: -1, pause: 0.5, first: 0.5 },
        mittel: { name: 'Mittel', text: 'Mittel.', extraRaids: 0, pause: 1, first: 1 },
        lang: { name: 'Lang', text: 'Lang.', extraRaids: 2, pause: 2, first: 1 },
      },
      roundHull: 0.25,
    },
    music: { sea: ['meer.mp3', 'fehlt.mp3'], port: [], tavern: [], bay: [], battle: ['kampf.ogg'], boss: [], raid: [] },
    fame: { lootPerGold: 0.1, pirate: 5, treasure: 30, relative: 40, galleon: 50, boss: 60, buildingLevel: 10, islandGold: 0.1, islandGood: 2, victory: 100 },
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
