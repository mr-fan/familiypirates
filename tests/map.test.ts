// Die große Karte: Häfen, Verstecke, alte Spielstände und Blackbeards Reichweite.

import { describe, expect, it } from 'vitest';
import type { Config } from '../server/src/config.ts';
import { Game, type GameEvent, type Player } from '../server/src/game.ts';
import { parseClientMsg } from '../shared/protocol.ts';
import { realConfig, seededRandom, testConfig } from './helpers.ts';

function join(game: Game, name: string, x?: number, y?: number): Player {
  const result = game.join(name);
  if (!result.ok) throw new Error(`Anmeldung abgelehnt: ${result.code}`);
  if (x !== undefined && y !== undefined) Object.assign(result.player, { x, y });
  return result.player;
}

function run(game: Game, seconds: number): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds * game.tickRate); i++) {
    game.step();
    events.push(...game.drainEvents());
  }
  return events;
}

describe('Die ganze Karibik', () => {
  const config = realConfig();
  const game = new Game(config, seededRandom(1));
  const home = game.ports.find((port) => port.id === 'port_royal');
  if (!home) throw new Error('Port Royal fehlt');

  it('reicht von Yucatán bis Barbados und hat fünfzehn Häfen aller vier Nationen', () => {
    expect([game.world.width, game.world.height]).toEqual([248, 144]);
    expect(game.world.region).toEqual({ west: -89, north: 27, degreesPerBlock: 0.25 });
    expect(game.ports.map((port) => port.id)).toEqual([
      'port_royal',
      'santiago_de_cuba',
      'tortuga',
      'havanna',
      'nassau',
      'santo_domingo',
      'san_juan',
      'cartagena',
      'portobelo',
      'willemstad',
      'fort_royal',
      'bridgetown',
      'trujillo',
      'oranjestad',
      'cumana',
    ]);
    expect(game.ports.find((port) => port.id === 'willemstad')).toMatchObject({ nation: 'Holland', flag: 'holland', view: 'holland', governor: true, letters: true });
    // Jeder Hafen liegt dort, wo er auf der Erde liegt: höchstens anderthalb Grad daneben.
    const real: Record<string, [number, number]> = {
      port_royal: [-76.84, 17.94],
      santiago_de_cuba: [-75.82, 20.02],
      tortuga: [-72.8, 20.05],
      havanna: [-82.35, 23.13],
      nassau: [-77.35, 25.06],
      santo_domingo: [-69.9, 18.47],
      san_juan: [-66.1, 18.47],
      cartagena: [-75.5, 10.4],
      portobelo: [-79.65, 9.55],
      willemstad: [-68.93, 12.11],
      fort_royal: [-61.07, 14.6],
      bridgetown: [-59.62, 13.1],
      trujillo: [-86.0, 15.9],
      oranjestad: [-62.98, 17.48],
      cumana: [-64.2, 10.45],
    };
    for (const port of game.ports) {
      const lon = -89 + port.dock.x / 64 / 8;
      const lat = 27 - port.dock.y / 64 / 8;
      const [wantLon, wantLat] = real[port.id] ?? [0, 0];
      expect(Math.hypot(lon - wantLon, lat - wantLat), port.name).toBeLessThan(1.5);
    }
  });

  it('lässt sich von Port Royal aus zu jedem Hafen, jeder Bucht und jedem Versteck segeln', () => {
    const places = [
      ...game.ports.map((port) => ({ name: port.name, dock: port.dock })),
      ...game.economy.bays.map((bay) => ({ name: bay.name, dock: bay.dock })),
      ...game.economy.hideouts.map((hideout) => ({ name: hideout.name, dock: hideout.dock })),
    ];
    expect(game.economy.bays).toHaveLength(6);
    expect(game.economy.hideouts.length).toBeGreaterThanOrEqual(15);
    for (const place of places) {
      expect(game.world.isLandAt(place.dock.x, place.dock.y), place.name).toBe(false);
      expect(game.nav.findPath(home.dock, place.dock), place.name).not.toBeNull();
    }
    // Die Heimatbuchten liegen beieinander: alle im Umkreis von Jamaika und Hispaniola.
    for (const bay of game.economy.bays) expect(Math.hypot(bay.dock.x - home.dock.x, bay.dock.y - home.dock.y), bay.name).toBeLessThan(4500);
  });

  it('hält die Becken auseinander, und Namen kommen nicht doppelt vor', () => {
    const basins = [
      ...game.ports.map((port) => ({ name: port.name, dock: port.dock, range: game.tradeRange })),
      ...game.economy.bays.map((bay) => ({ name: bay.name, dock: bay.dock, range: game.bayRange })),
      ...game.economy.hideouts.map((hideout) => ({ name: hideout.name, dock: hideout.dock, range: game.bayRange })),
    ];
    for (const a of basins) {
      for (const b of basins) {
        if (a === b) continue;
        expect(Math.hypot(a.dock.x - b.dock.x, a.dock.y - b.dock.y), `${a.name} und ${b.name}`).toBeGreaterThan(a.range + b.range);
      }
    }
    expect(new Set(basins.map((basin) => basin.name)).size).toBe(basins.length);
    // Kein Schatzort liegt so dicht an einem Becken, dass man dort nicht graben könnte.
    for (const landmark of game.world.landmarks) {
      expect(game.world.isLandAt(landmark.px, landmark.py), landmark.name).toBe(true);
    }
  });

  it('findet Becken über die Felder der Karte genauso wie beim Durchsuchen aller', () => {
    const random = seededRandom(77);
    const spots = [...game.ports.map((p) => p.dock), ...game.economy.bays.map((b) => b.dock), ...game.economy.hideouts.map((h) => h.dock)];
    let inside = 0;
    for (let i = 0; i < 4000; i++) {
      // Die Hälfte der Punkte liegt dicht an einem Becken, damit die Ränder geprüft werden.
      const near = spots[Math.floor(random() * spots.length)] ?? { x: 0, y: 0 };
      const p = i % 2 === 0 ? { x: random() * game.world.pixelWidth, y: random() * game.world.pixelHeight } : { x: near.x + (random() - 0.5) * 500, y: near.y + (random() - 0.5) * 500 };
      const port = game.ports.find((one) => Math.hypot(p.x - one.dock.x, p.y - one.dock.y) <= game.tradeRange);
      const bay = game.economy.bays.find((one) => Math.hypot(p.x - one.dock.x, p.y - one.dock.y) <= game.bayRange);
      const hideout = game.economy.hideouts.find((one) => Math.hypot(p.x - one.dock.x, p.y - one.dock.y) <= game.bayRange);
      expect(game.economy.portAt(p)).toBe(port);
      expect(game.economy.bayAt(p)).toBe(bay);
      expect(game.economy.hideoutAt(p)).toBe(hideout);
      // Ein Versteck, das noch niemandem gehört, ist kein sicherer Ort.
      expect(game.inBasin(p)).toBe(port !== undefined || bay !== undefined);
      if (port || bay || hideout) inside++;
    }
    expect(inside).toBeGreaterThan(500);
  });

  it('führt die Schatzflotte von Cartagena über Portobelo nach Havanna', () => {
    const route = config.events.fleet.route;
    const near = (portId: string): boolean => {
      const port = game.ports.find((one) => one.id === portId);
      // Wegpunkte stehen in Kacheln, die dritte Zahl ist die Zeit vor Anker in Sekunden.
      return route.some(([x, y, rest]) => port !== undefined && Math.hypot(x * 64 - port.dock.x, y * 64 - port.dock.y) < game.tradeRange && rest > 0);
    };
    expect(['cartagena', 'portobelo', 'havanna'].map(near)).toEqual([true, true, true]);
  });
});

describe('Spielstände von der kleinen Karte', () => {
  // So stand es in einem Spielstand aus Etappe 6: Anna im Becken von Port Royal, Ben vor Tortuga.
  const old = {
    version: 1,
    nextId: 3,
    players: [
      { id: 1, name: 'Anna', token: 'a'.repeat(32), look: 0, shipType: 'schaluppe', x: 1600, y: 2253, heading: 0, gold: 432, cargo: { zucker: 3 }, hp: 100, bayId: 1, buildings: { haupthaus: 2 } },
      { id: 2, name: 'Ben', token: 'b'.repeat(32), look: 1, shipType: 'schaluppe', x: 3904, y: 864, heading: 0, gold: 55, cargo: {}, hp: 100, bayId: 2 },
    ],
    island: { level: 1, have: { gold: 0, goods: {} }, contributions: {} },
    quests: {
      nextHuntId: 2,
      hunt: {
        id: 1,
        kind: 'treasure',
        landmarkId: 'schaedelfels',
        relative: { name: 'Tante', female: true },
        pieces: [
          { where: 'bottle', x: 3000, y: 2500, portId: '', holderId: 0, contributors: [] },
          { where: 'tavern', x: 0, y: 0, portId: 'tortuga', holderId: 0, contributors: [] },
          { where: 'player', x: 0, y: 0, portId: '', holderId: 1, contributors: [1] },
        ],
      },
    },
  };

  it('rücken an ihren Platz auf der großen Karte', () => {
    const game = new Game(realConfig(), seededRandom(4));
    expect(game.importState(JSON.parse(JSON.stringify(old)))).toBe(2);
    const anna = join(game, 'Anna');
    const ben = join(game, 'Ben');
    expect(game.economy.portAt(anna)?.id).toBe('port_royal');
    expect(game.economy.portAt(ben)?.id).toBe('tortuga');
    expect([anna.x, anna.y]).toEqual([1600 + 72 * 64, 2253 + 40 * 64]);
    // Bucht, Gold und Ladung sind geblieben.
    expect([anna.gold, anna.cargo.zucker, anna.bayId, anna.buildings.haupthaus]).toEqual([432, 3, 1, 2]);
    expect(game.economy.bays.find((bay) => bay.id === 1)?.name).toBe('Bluefields Bay');
    // Die Schatzsuche läuft weiter: Die Flaschenpost treibt an derselben Stelle der Erde.
    const hunt = game.quests.info().hunt;
    expect(hunt?.pieces[0]).toMatchObject({ where: 'bottle', x: 3000 + 72 * 64, y: 2500 + 40 * 64 });
    expect(hunt?.pieces[1]).toMatchObject({ where: 'tavern', portId: 'tortuga' });
    expect(game.youState(anna).map.hints[2]).not.toBe('');
  });

  it('bleiben, wo sie sind, wenn sie schon von der großen Karte stammen', () => {
    const game = new Game(realConfig(), seededRandom(4));
    game.importState(JSON.parse(JSON.stringify(old)));
    const anna = join(game, 'Anna');
    const saved = JSON.parse(JSON.stringify(game.exportState())) as { region: unknown };
    expect(saved.region).toEqual({ west: -89, north: 27 });
    const second = new Game(realConfig(), seededRandom(5));
    second.importState(saved);
    const again = join(second, 'Anna');
    expect([again.x, again.y]).toEqual([anna.x, anna.y]);
    // Eine Karte ohne Bezug zur Erde (Tests) verschiebt nie etwas.
    const plain = new Game(testConfig(), seededRandom(5));
    expect(plain.exportState().region).toBeNull();
    plain.importState({ players: [{ id: 1, name: 'Cleo', token: 'c'.repeat(32), x: 300, y: 1050 }] });
    expect(join(plain, 'Cleo')).toMatchObject({ x: 300, y: 1050 });
  });
});

describe('Verstecke', () => {
  // Das Versteck der Testkarte liegt an der Südküste, sein Becken um (640, 819).
  const SPOT = { x: 640, y: 819 };

  function setup(change: (config: Config) => void = () => {}): { game: Game; anna: Player } {
    const config = testConfig();
    change(config);
    const game = new Game(config, seededRandom(6));
    const anna = join(game, 'Anna', SPOT.x, SPOT.y);
    Object.assign(anna, { gold: 100, cargo: { holz: 5 }, buildings: { haupthaus: 2 } });
    return { game, anna };
  }

  it('nimmt die Nachricht an', () => {
    expect(parseClientMsg(JSON.stringify({ type: 'claim' }))).toEqual({ type: 'claim' });
  });

  it('lassen sich erst mit einem ausgebauten Haupthaus beanspruchen und kosten etwas', () => {
    const { game, anna } = setup();
    expect(game.youState(anna)).toMatchObject({ hideouts: [], maxHideouts: 1 });
    // Mit einem kleinen Haupthaus geht es noch nicht.
    anna.buildings = { haupthaus: 1 };
    expect(game.youState(anna).maxHideouts).toBe(0);
    expect(game.economy.claimHideout(anna)).toEqual({ ok: false, problem: 'haupthaus' });
    anna.buildings = { haupthaus: 2 };
    anna.gold = 10;
    expect(game.economy.claimHideout(anna)).toEqual({ ok: false, problem: 'gold' });
    anna.gold = 100;
    anna.cargo = { holz: 1 };
    expect(game.economy.claimHideout(anna)).toEqual({ ok: false, problem: 'goods' });
    anna.cargo = { holz: 5 };
    // Weit weg vom Versteck geht es auch nicht.
    Object.assign(anna, { x: 300, y: 1050 });
    expect(game.economy.claimHideout(anna)).toEqual({ ok: false, problem: 'noHideout' });
    Object.assign(anna, SPOT);
    game.drainEvents();

    expect(game.economy.claimHideout(anna)).toEqual({ ok: true, amount: 1 });
    expect([anna.gold, anna.cargo.holz]).toEqual([60, 3]);
    const events = game.drainEvents();
    expect(events).toContainEqual({ type: 'bays' });
    expect(events).toContainEqual({ type: 'you', playerId: anna.id });
    expect(events.some((e) => e.type === 'toastAll' && e.text.includes('Südversteck') && e.text.includes('Anna'))).toBe(true);
    expect(game.youState(anna)).toMatchObject({ hideouts: [1], maxHideouts: 1 });
    expect(game.economy.hideoutInfos()).toEqual([{ id: 1, name: 'Südversteck', plot: { x: 9, y: 11 }, dock: { x: 640, y: 819.2 }, ownerId: anna.id, ownerName: 'Anna', ownerLook: anna.look, ownerFlag: anna.flag }]);
    expect(game.economy.hideoutRules).toEqual({ minMainHouse: 2, perLevel: 1, cost: { gold: 40, goods: { holz: 2 } } });
    // Ein zweites Mal geht es nicht, und ein anderer bekommt es auch nicht.
    expect(game.economy.claimHideout(anna)).toEqual({ ok: false, problem: 'hideoutTaken' });
    const ben = join(game, 'Ben', SPOT.x, SPOT.y);
    Object.assign(ben, { gold: 500, cargo: { holz: 9 }, buildings: { haupthaus: 3 } });
    expect(game.economy.claimHideout(ben)).toEqual({ ok: false, problem: 'hideoutTaken' });
  });

  it('erlauben je Stufe des Haupthauses eines mehr', () => {
    const { game, anna } = setup((config) => config.world.hideouts.push({ name: 'Westversteck', plot: [8, 10], dock: [6.6, 13.6] }));
    anna.gold = 500;
    anna.cargo = { holz: 9 };
    expect(game.economy.claimHideout(anna)).toMatchObject({ ok: true });
    Object.assign(anna, { x: 6.6 * 64, y: 13.6 * 64 });
    expect(game.economy.claimHideout(anna)).toEqual({ ok: false, problem: 'hideoutLimit' });
    anna.buildings = { haupthaus: 3 };
    expect(game.youState(anna).maxHideouts).toBe(2);
    expect(game.economy.claimHideout(anna)).toEqual({ ok: true, amount: 2 });
    // Ohne eigene Bucht gibt es kein Versteck.
    const cleo = join(game, 'Cleo');
    const dora = join(game, 'Dora');
    expect([cleo.bayId, dora.bayId]).toEqual([2, 0]);
    expect(game.youState(dora).maxHideouts).toBe(0);
  });

  it('sind erst sicher, wenn sie jemandem gehören, und reparieren das Schiff des Besitzers', () => {
    const { game, anna } = setup((config) => (config.game.pvp = true));
    const ben = join(game, 'Ben', SPOT.x, SPOT.y + 300);
    const shoot = (): number => {
      Object.assign(ben, { heading: 0, reloadLeft: 0, protectedFor: 0 });
      Object.assign(anna, { hp: 100, protectedFor: 0, x: SPOT.x, y: SPOT.y + 60 });
      Object.assign(ben, { x: SPOT.x, y: SPOT.y + 240 });
      game.firePlayer(ben.id, 'left');
      run(game, 0.6);
      return anna.hp;
    };
    expect(game.inBasin(anna)).toBe(false);
    expect(shoot()).toBeLessThan(100);
    expect(game.economy.repairRate(anna)).toBe(0);

    Object.assign(anna, SPOT);
    expect(game.economy.claimHideout(anna)).toMatchObject({ ok: true });
    expect(game.inBasin(anna)).toBe(true);
    expect(shoot()).toBe(100);
    // Der Besitzer wird hier repariert, ein Gast liegt nur sicher.
    expect(game.economy.repairRate(anna)).toBe(10);
    Object.assign(ben, SPOT);
    expect(game.inBasin(ben)).toBe(true);
    expect(game.economy.repairRate(ben)).toBe(0);
    anna.hp = 40;
    run(game, 2);
    expect(anna.hp).toBeGreaterThan(55);
  });

  it('nehmen versenkte Schiffe auf, wenn sie näher liegen als der nächste Hafen', () => {
    const { game, anna } = setup((config) => {
      config.game.pvp = true;
      config.game.combat.respawnSeconds = 1;
    });
    expect(game.economy.claimHideout(anna)).toMatchObject({ ok: true });
    const ben = join(game, 'Ben');
    // Annas Schiff sinkt östlich der Insel: Das Versteck im Süden ist näher als der Hafen im Westen.
    Object.assign(anna, { x: 1000, y: 1000, hp: 5, protectedFor: 0 });
    Object.assign(ben, { x: 1000, y: 1150, heading: 0, reloadLeft: 0, protectedFor: 0 });
    game.firePlayer(ben.id, 'left');
    const events = run(game, 3);
    expect(anna.tally.sunk).toBe(1);
    expect(Math.hypot(anna.x - SPOT.x, anna.y - SPOT.y)).toBeLessThan(80);
    expect(events.some((e) => e.type === 'toast' && e.playerId === anna.id && e.text.includes('Versteck Südversteck'))).toBe(true);
  });

  it('stehen im Spielstand', () => {
    const { game, anna } = setup();
    expect(game.economy.claimHideout(anna)).toMatchObject({ ok: true });
    const saved = JSON.parse(JSON.stringify(game.exportState())) as { players: { hideouts: unknown }[] };
    expect(saved.players[0]?.hideouts).toEqual([1]);
    const second = new Game(testConfig(), seededRandom(7));
    second.importState(saved);
    const again = join(second, 'Anna');
    expect(second.youState(again).hideouts).toEqual([1]);
    expect(second.economy.hideoutInfos()[0]).toMatchObject({ ownerId: again.id, ownerName: 'Anna' });
    // Unsinn im Spielstand schadet nicht.
    saved.players[0] = { ...(saved.players[0] as object), hideouts: [99, 'x', -1, 1, 1] };
    const third = new Game(testConfig(), seededRandom(7));
    third.importState(saved);
    expect(third.youState(join(third, 'Anna')).hideouts).toEqual([1]);
  });
});

describe('Blackbeard auf der großen Karte', () => {
  it('überfällt nur Häfen in der Nähe der Kapitäne', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const config = realConfig();
      config.boss.firstAfterSeconds = 1;
      config.boss.fortress.minLevel = 0;
      config.npcs = {};
      const game = new Game(config, seededRandom(seed));
      const port = game.ports.find((one) => one.id === 'port_royal');
      // Ohne Haupthaus gibt es keine Bucht zum Überfallen: Er muss einen Hafen nehmen.
      join(game, 'Anna', port?.dock.x, port?.dock.y);
      run(game, 2);
      const target = game.boss.info().target;
      expect(target?.kind).toBe('port');
      seen.add(target?.name ?? '');
    }
    // Von Port Royal aus sind das Port Royal selbst, Santiago de Cuba und ein dritter Hafen in der Nähe. Tortuga ist die Pirateninsel.
    expect(seen.size).toBeGreaterThan(1);
    for (const name of seen) expect(['Port Royal', 'Santiago de Cuba', 'Santo Domingo', 'Havanna', 'Nassau', 'Cartagena']).toContain(name);
    expect(seen.has('Bridgetown') || seen.has('Fort-Royal') || seen.has('Willemstad') || seen.has('San Juan') || seen.has('Portobelo')).toBe(false);
  });
});

describe('Preisbuch und Kapitänsprüfung', () => {
  const PORT = { x: 224, y: 672 };
  const exam = { rewards: { sea: 10, buy: 10, sell: 20, build: 20, pirate: 30 }, bonus: 50 };

  it('merkt sich die Häfen, in denen der Kapitän war', () => {
    const config = testConfig();
    config.ports.zweithafen = { ...(config.ports.testhafen as NonNullable<typeof config.ports.testhafen>), name: 'Zweithafen', fort: [8, 8], dock: [5.5, 5.5] };
    const game = new Game(config, seededRandom(3));
    // Wer im Hafen einsteigt, hat ihn ohne Meldung im Buch.
    const anna = join(game, 'Anna');
    expect(game.youState(anna).visited).toEqual(['testhafen']);
    expect(run(game, 1.5).filter((e) => e.type === 'toast')).toEqual([]);
    // Auf See kommt nichts dazu, im zweiten Hafen schon, mit einer Meldung.
    Object.assign(anna, { x: 300, y: 1050 });
    run(game, 1.5);
    expect(anna.visited).toEqual(['testhafen']);
    Object.assign(anna, { x: 5.5 * 64, y: 5.5 * 64 });
    const events = run(game, 1.5);
    expect(anna.visited).toEqual(['testhafen', 'zweithafen']);
    expect(events).toContainEqual({ type: 'you', playerId: anna.id });
    expect(events.filter((e) => e.type === 'toast' && e.text.includes('Zweithafen') && e.text.includes('Preisbuch'))).toHaveLength(1);
    // Es steht im Spielstand. Häfen, die es nicht mehr gibt, fallen heraus.
    const saved = JSON.parse(JSON.stringify(game.exportState())) as { players: { visited: unknown }[] };
    saved.players[0] = { ...(saved.players[0] as object), visited: ['zweithafen', 'atlantis', 7, 'testhafen'] };
    const second = new Game(config, seededRandom(4));
    second.importState(saved);
    expect(join(second, 'Anna').visited).toEqual(['testhafen', 'zweithafen']);
  });

  it('führt mit fünf Aufgaben durch die ersten Schritte und zahlt jede einmal', () => {
    const config = testConfig();
    config.game.exam = exam;
    config.ports.zweithafen = { ...(config.ports.testhafen as NonNullable<typeof config.ports.testhafen>), name: 'Zweithafen', fort: [8, 8], dock: [5.5, 5.5] };
    const game = new Game(config, seededRandom(3));
    expect(game.examInfo).toEqual(exam);
    const anna = join(game, 'Anna', PORT.x, PORT.y);
    const toasts = (events: GameEvent[]): string[] => events.flatMap((e) => (e.type === 'toast' && e.playerId === anna.id ? [e.text] : []));

    // Im Hafen liegen bringt noch nichts.
    expect(toasts(run(game, 2))).toEqual([]);
    expect(game.youState(anna).exam).toEqual([]);

    // Kaufen im ersten Hafen.
    game.trade(anna.id, 'testhafen', 'holz', 'buy', 2);
    expect([anna.exam, anna.gold]).toEqual([['buy'], 100 - 20 + 10]);
    // Im selben Hafen wieder verkaufen zählt nicht.
    game.trade(anna.id, 'testhafen', 'holz', 'sell', 1);
    expect(anna.exam).toEqual(['buy']);

    // In See stechen.
    game.drainEvents();
    Object.assign(anna, { x: 300, y: 1050, heading: 0 });
    game.setInput(anna.id, 0, 2);
    const atSea = toasts(run(game, 2));
    expect(anna.exam).toEqual(['buy', 'sea']);
    expect(atSea.filter((text) => text.includes('Stich in See') && text.includes('10 Gold') && text.includes('Noch 3 Aufgaben'))).toHaveLength(1);
    game.setInput(anna.id, 0, 0);

    // Im zweiten Hafen verkaufen.
    Object.assign(anna, { x: 5.5 * 64, y: 5.5 * 64, speed: 0 });
    const before = anna.gold;
    game.trade(anna.id, 'zweithafen', 'holz', 'sell', 1);
    expect(anna.exam).toEqual(['buy', 'sea', 'sell']);
    expect(anna.gold).toBe(before + 8 + 20);

    // Haupthaus und Pirat: Der Server merkt es beim nächsten Blick.
    anna.buildings = { haupthaus: 1 };
    run(game, 1.1);
    expect(anna.exam).toEqual(['buy', 'sea', 'sell', 'build']);
    game.drainEvents();
    const gold = anna.gold;
    anna.deeds.pirates = 1;
    const last = run(game, 1.1);
    expect([...anna.exam].sort()).toEqual(['build', 'buy', 'pirate', 'sea', 'sell']);
    // Lohn für die letzte Aufgabe und für die bestandene Prüfung.
    expect(anna.gold).toBe(gold + 30 + 50);
    expect(last.some((e) => e.type === 'toastAll' && e.text.includes('Anna hat die Kapitänsprüfung bestanden'))).toBe(true);

    // Danach gibt es nichts mehr, auch nicht nach dem Laden.
    game.trade(anna.id, 'zweithafen', 'holz', 'buy', 1);
    run(game, 3);
    expect(anna.gold).toBe(gold + 30 + 50 - 10);
    const second = new Game(config, seededRandom(4));
    second.importState(JSON.parse(JSON.stringify(game.exportState())));
    const again = join(second, 'Anna');
    run(second, 3);
    expect([again.exam.length, again.gold]).toEqual([5, anna.gold]);
  });

  it('gibt es nicht, wenn sie in den Spielwerten fehlt, und in den echten Werten gibt es sie', () => {
    const game = new Game(testConfig(), seededRandom(3));
    const anna = join(game, 'Anna', 300, 1050);
    game.setInput(anna.id, 0, 2);
    run(game, 3);
    expect([game.examInfo, anna.exam, anna.gold]).toEqual([null, [], 100]);
    const real = new Game(realConfig(), seededRandom(3)).examInfo;
    expect(real?.bonus).toBeGreaterThan(0);
    for (const reward of Object.values(real?.rewards ?? {})) expect(reward).toBeGreaterThan(0);
  });
});

describe('Signale an die anderen', () => {
  it('nimmt nur die vier festen Rufe an', () => {
    for (const kind of ['ahoy', 'help', 'come', 'thanks']) expect(parseClientMsg(JSON.stringify({ type: 'signal', kind }))).toEqual({ type: 'signal', kind });
    for (const bad of ['', 'Hilfe!', 'fluch', 7, null]) expect(parseClientMsg(JSON.stringify({ type: 'signal', kind: bad }))).toBeNull();
    // Freier Text hat in der Nachricht keinen Platz.
    expect(parseClientMsg(JSON.stringify({ type: 'signal', kind: 'help', text: 'irgendwas' }))).toEqual({ type: 'signal', kind: 'help' });
  });

  it('meldet allen, wer ruft und wo, und lässt niemanden die anderen zuschütten', () => {
    const game = new Game(testConfig(), seededRandom(3));
    const anna = join(game, 'Anna', 300, 1050);
    game.drainEvents();
    expect(game.signal(anna.id, 'help')).toBe(true);
    expect(game.drainEvents()).toEqual([{ type: 'signal', from: anna.id, name: 'Anna', look: anna.look, female: false, kind: 'help', x: 300, y: 1050 }]);
    // Gleich noch einmal: wird überhört.
    expect(game.signal(anna.id, 'come')).toBe(false);
    run(game, 1);
    expect(game.signal(anna.id, 'come')).toBe(false);
    run(game, 1.1);
    expect(game.signal(anna.id, 'thanks')).toBe(true);
    // Wer nicht an Bord ist, ruft nicht.
    game.leave(anna.id);
    run(game, 3);
    expect(game.signal(anna.id, 'ahoy')).toBe(false);
    expect(game.signal(999, 'ahoy')).toBe(false);
  });
});
