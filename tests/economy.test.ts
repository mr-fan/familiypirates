import { describe, expect, it } from 'vitest';
import { Game, type GameEvent, type Player } from '../server/src/game.ts';
import type { Config } from '../server/src/config.ts';
import { parseClientMsg } from '../shared/protocol.ts';
import { realConfig, seededRandom, testConfig } from './helpers.ts';

// Auf der Testkarte: Hafenbecken um (224, 672), Nordbucht um (640, 416),
// Ostbucht um (819, 608). Neue Kapitäne starten im Hafenbecken.
const NORTH_BAY = { x: 640, y: 416 };
const EAST_BAY = { x: 819, y: 608 };
const OPEN_SEA = { x: 300, y: 1100 };

function join(game: Game, name: string): Player {
  const result = game.join(name);
  if (!result.ok) throw new Error(`Anmeldung abgelehnt: ${result.code}`);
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

function setup(change: (config: Config) => void = () => {}): { game: Game; anna: Player; ben: Player } {
  const config = testConfig();
  change(config);
  const game = new Game(config, seededRandom(3));
  const anna = join(game, 'Anna');
  const ben = join(game, 'Ben');
  game.drainEvents();
  return { game, anna, ben };
}

describe('Werft im Hafen', () => {
  it('verstärkt den Rumpf gegen Gold und Holz', () => {
    const { game, anna } = setup();
    anna.cargo = { holz: 5 };
    anna.hp = 60;
    expect(game.economy.upgradeShip(anna, 'rumpf')).toEqual({ ok: true, amount: 1 });
    expect(anna.gold).toBe(70);
    expect(anna.cargo).toEqual({ holz: 3 });
    expect(anna.stats.hull).toBe(120);
    expect(anna.hp).toBe(80);
    const events = game.drainEvents();
    expect(events).toContainEqual({ type: 'you', playerId: anna.id });
    expect(events).toContainEqual({ type: 'roster' });
    expect(game.shipInfos().find((s) => s.id === anna.id)?.maxHp).toBe(120);
  });

  it('wirkt auf Kanonen, Fahrt und Laderaum', () => {
    const { game, anna } = setup();
    anna.gold = 500;
    expect(game.economy.upgradeShip(anna, 'kanonen').ok).toBe(true);
    expect(game.economy.upgradeShip(anna, 'segel').ok).toBe(true);
    expect(game.economy.upgradeShip(anna, 'laderaum').ok).toBe(true);
    expect(anna.stats.cannons).toBe(4);
    expect(anna.stats.maxSpeed).toBeCloseTo(220);
    expect(game.youState(anna).capacity).toBe(15);

    Object.assign(anna, OPEN_SEA);
    game.firePlayer(anna.id, 'left');
    expect(game.ballStates()).toHaveLength(4);
  });

  it('baut die zweite Stufe erst, wenn die eigene Werft steht', () => {
    const { game, anna } = setup();
    anna.gold = 500;
    anna.cargo = { holz: 9 };
    expect(game.economy.upgradeShip(anna, 'rumpf').ok).toBe(true);
    expect(game.youState(anna).maxUpgradeLevel).toBe(1);
    expect(game.economy.upgradeShip(anna, 'rumpf')).toEqual({ ok: false, problem: 'werft' });

    anna.buildings = { haupthaus: 1, werft: 1 };
    expect(game.youState(anna).maxUpgradeLevel).toBe(2);
    expect(game.economy.upgradeShip(anna, 'rumpf')).toEqual({ ok: true, amount: 2 });
    expect(anna.stats.hull).toBe(140);
    expect(game.economy.upgradeShip(anna, 'rumpf')).toEqual({ ok: false, problem: 'max' });
  });

  it('lehnt ab, was nicht geht, und nimmt dann auch nichts weg', () => {
    const { game, anna } = setup();
    expect(game.economy.upgradeShip(anna, 'rumpf')).toEqual({ ok: false, problem: 'goods' });
    anna.cargo = { holz: 5 };
    anna.gold = 10;
    expect(game.economy.upgradeShip(anna, 'rumpf')).toEqual({ ok: false, problem: 'gold' });
    expect(game.economy.upgradeShip(anna, 'fluegel')).toEqual({ ok: false, problem: 'unknown' });
    expect(game.economy.upgradeShip(anna, 'constructor')).toEqual({ ok: false, problem: 'unknown' });
    anna.gold = 100;
    Object.assign(anna, OPEN_SEA);
    expect(game.economy.upgradeShip(anna, 'rumpf')).toEqual({ ok: false, problem: 'port' });
    game.leave(anna.id);
    expect(game.economy.upgradeShip(anna, 'rumpf')).toEqual({ ok: false, problem: 'offline' });
    expect(anna.gold).toBe(100);
    expect(anna.cargo).toEqual({ holz: 5 });
    expect(anna.upgrades).toEqual({});
  });
});

describe('Schiffsklassen', () => {
  it('verkauft das große Schiff erst, wenn die eigene Werft groß genug ist', () => {
    const { game, anna } = setup();
    anna.gold = 300;
    anna.cargo = { holz: 6 };
    expect(game.economy.shipOffers.map((o) => [o.id, o.needsYard])).toEqual([
      ['test', 0],
      ['gross', 2],
    ]);
    expect(game.economy.buyShip(anna, 'gross')).toEqual({ ok: false, problem: 'werft' });
    anna.buildings = { haupthaus: 2, werft: 2 };
    game.drainEvents();
    expect(game.economy.buyShip(anna, 'gross')).toEqual({ ok: true, amount: 1 });
    expect(anna.gold).toBe(240);
    expect(anna.cargo).toEqual({ holz: 4 });
    expect(anna.shipType).toBe('gross');
    expect(anna.stats).toMatchObject({ hull: 200, cannons: 5, cargoCapacity: 30, crew: 16, radius: 36 });
    expect(anna.hp).toBe(200);
    expect(game.youState(anna)).toMatchObject({ shipType: 'gross', capacity: 30, crew: 10, maxCrew: 16 });
    expect(game.shipInfos().find((s) => s.id === anna.id)).toMatchObject({ model: 'fregatte', maxHp: 200 });
    expect(game.drainEvents()).toContainEqual({ type: 'roster' });
    expect(game.economy.buyShip(anna, 'gross')).toEqual({ ok: false, problem: 'sameShip' });
  });

  it('nimmt den Ausbau mit aufs neue Schiff', () => {
    const { game, anna } = setup();
    anna.gold = 500;
    anna.cargo = { holz: 6 };
    anna.buildings = { haupthaus: 2, werft: 2 };
    game.economy.upgradeShip(anna, 'rumpf');
    game.economy.upgradeShip(anna, 'kanonen');
    expect(anna.stats).toMatchObject({ hull: 120, cannons: 4 });
    expect(game.economy.buyShip(anna, 'gross').ok).toBe(true);
    expect(anna.stats).toMatchObject({ hull: 220, cannons: 6 });
    expect(anna.upgrades).toEqual({ rumpf: 1, kanonen: 1 });
  });

  it('lehnt ab, was nicht geht', () => {
    const { game, anna } = setup();
    anna.gold = 300;
    anna.cargo = { holz: 6 };
    anna.buildings = { haupthaus: 2, werft: 2 };
    expect(game.economy.buyShip(anna, 'floss')).toEqual({ ok: false, problem: 'unknown' });
    expect(game.economy.buyShip(anna, 'constructor')).toEqual({ ok: false, problem: 'unknown' });
    anna.gold = 10;
    expect(game.economy.buyShip(anna, 'gross')).toEqual({ ok: false, problem: 'gold' });
    anna.gold = 300;
    Object.assign(anna, OPEN_SEA);
    expect(game.economy.buyShip(anna, 'gross')).toEqual({ ok: false, problem: 'port' });
    expect(anna.shipType).toBe('test');

    // Zurück aufs kleine Schiff geht nur, wenn die Ladung hineinpasst.
    Object.assign(anna, { x: 224, y: 672 });
    game.economy.buyShip(anna, 'gross');
    anna.cargo = { zucker: 25 };
    expect(game.economy.buyShip(anna, 'test')).toEqual({ ok: false, problem: 'space' });
    expect(anna.shipType).toBe('gross');
    anna.cargo = { zucker: 8 };
    expect(game.economy.buyShip(anna, 'test')).toEqual({ ok: true, amount: 1 });
    expect(anna.hp).toBe(100);
  });

  it('erlaubt mit der Werft höhere Ausbaustufen, aber nie mehr als drei', () => {
    const { game, anna } = setup();
    for (const [werft, max] of [[0, 1], [1, 2], [2, 3], [3, 3]] as const) {
      anna.buildings = { haupthaus: 3, werft };
      expect(game.youState(anna).maxUpgradeLevel).toBe(max);
    }
  });

  it('bleibt nach dem Laden das gekaufte Schiff', () => {
    const { game, anna } = setup();
    anna.gold = 300;
    anna.cargo = { holz: 6 };
    anna.buildings = { haupthaus: 2, werft: 2 };
    game.economy.buyShip(anna, 'gross');
    anna.hp = 170;
    const loaded = new Game(testConfig(), seededRandom(1));
    loaded.importState(JSON.parse(JSON.stringify(game.exportState())));
    const back = loaded.join('Anna');
    expect(back.ok && back.player).toMatchObject({ shipType: 'gross', hp: 170 });
    expect(back.ok && back.player.stats.hull).toBe(200);
  });
});

describe('Crew', () => {
  it('heuert in der Taverne an, so viel Gold und Platz hergeben', () => {
    const { game, anna } = setup();
    expect(game.youState(anna)).toMatchObject({ crew: 10, maxCrew: 10 });
    expect(game.economy.hire(anna, 1)).toEqual({ ok: false, problem: 'crewFull' });
    anna.crew = 4;
    expect(game.economy.hire(anna, 99)).toEqual({ ok: true, amount: 6 });
    expect(anna.gold).toBe(40);
    anna.crew = 1;
    expect(game.economy.hire(anna, 99)).toEqual({ ok: true, amount: 4 });
    expect(anna.gold).toBe(0);
    expect(game.economy.hire(anna, 1)).toEqual({ ok: false, problem: 'gold' });
    Object.assign(anna, OPEN_SEA);
    anna.gold = 100;
    expect(game.economy.hire(anna, 1)).toEqual({ ok: false, problem: 'port' });
  });

  it('lädt mit halber Crew langsamer nach', () => {
    const { game, anna } = setup();
    Object.assign(anna, OPEN_SEA);
    game.firePlayer(anna.id, 'left');
    expect(game.drainEvents()).toContainEqual({ type: 'fired', playerId: anna.id, side: 'left', reloadMs: 2000 });
    anna.crew = 5;
    game.firePlayer(anna.id, 'right');
    expect(game.drainEvents()).toContainEqual({ type: 'fired', playerId: anna.id, side: 'right', reloadMs: 3000 });
  });

  it('verliert beim Versenken einen Teil der Crew, aber nie alle', () => {
    const { game, anna, ben } = setup((c) => (c.game.pvp = true));
    Object.assign(anna, OPEN_SEA);
    Object.assign(ben, { x: OPEN_SEA.x, y: OPEN_SEA.y - 150, hp: 5 });
    game.firePlayer(anna.id, 'left');
    const events = run(game, 0.5);
    expect(ben.crew).toBe(5);
    const toast = events.find((e) => e.type === 'toast' && e.playerId === ben.id);
    expect(toast?.type === 'toast' && toast.text).toContain('5 Matrosen');

    ben.crew = 1;
    ben.sunkFor = 0;
    Object.assign(ben, { x: OPEN_SEA.x, y: OPEN_SEA.y - 150, hp: 5 });
    run(game, 2.1);
    game.firePlayer(anna.id, 'left');
    run(game, 0.5);
    expect(ben.crew).toBe(1);
  });
});

describe('Eigene Bucht', () => {
  it('bekommt jeder beim ersten Anmelden, solange welche frei sind', () => {
    const { game, anna, ben } = setup();
    expect([anna.bayId, ben.bayId]).toEqual([1, 2]);
    const papa = join(game, 'Papa');
    expect(papa.bayId).toBe(0);
    expect(game.economy.bayInfos().map((b) => [b.name, b.ownerName])).toEqual([
      ['Nordbucht', 'Anna'],
      ['Ostbucht', 'Ben'],
    ]);
    // Aussteigen und Wiederkommen ändert nichts.
    game.leave(anna.id);
    expect(join(game, 'Anna').bayId).toBe(1);
  });

  it('baut zuerst das Haupthaus, dann alles andere', () => {
    const { game, anna } = setup();
    anna.cargo = { holz: 3 };
    expect(game.economy.build(anna, 'haupthaus')).toEqual({ ok: false, problem: 'bay' });
    Object.assign(anna, NORTH_BAY);
    expect(game.economy.build(anna, 'lager')).toEqual({ ok: false, problem: 'haupthaus' });
    expect(game.economy.build(anna, 'haupthaus')).toEqual({ ok: true, amount: 1 });
    expect(anna.gold).toBe(90);
    expect(anna.cargo).toEqual({ holz: 2 });
    expect(game.economy.build(anna, 'steg')).toEqual({ ok: true, amount: 1 });
    expect(game.economy.build(anna, 'lager')).toEqual({ ok: true, amount: 1 });
    expect(game.economy.build(anna, 'burg')).toEqual({ ok: false, problem: 'unknown' });
    const events = game.drainEvents();
    expect(events).toContainEqual({ type: 'bays' });
    expect(game.economy.bayInfos()[0]).toMatchObject({ haupthaus: 1, steg: 1, tuerme: 0, mauer: 0, ownerLook: anna.look });
    expect(game.youState(anna).buildings).toEqual({ haupthaus: 1, steg: 1, lager: 1 });
  });

  it('lässt kein Gebäude höher wachsen als das Haupthaus', () => {
    const { game, anna } = setup();
    anna.gold = 500;
    Object.assign(anna, NORTH_BAY);
    anna.buildings = { haupthaus: 1, lager: 1 };
    expect(game.economy.build(anna, 'lager')).toEqual({ ok: false, problem: 'haupthaus' });
    expect(game.economy.build(anna, 'haupthaus')).toEqual({ ok: true, amount: 2 });
    expect(game.economy.build(anna, 'lager')).toEqual({ ok: true, amount: 2 });
    expect(game.economy.build(anna, 'lager')).toEqual({ ok: false, problem: 'max' });
    // Das Haupthaus selbst hat drei Stufen, danach ist Schluss.
    expect(game.economy.build(anna, 'haupthaus')).toEqual({ ok: true, amount: 3 });
    expect(game.economy.build(anna, 'haupthaus')).toEqual({ ok: false, problem: 'max' });
  });

  it('lässt niemanden in fremden Buchten bauen', () => {
    const { game, ben } = setup();
    Object.assign(ben, NORTH_BAY);
    expect(game.economy.build(ben, 'steg')).toEqual({ ok: false, problem: 'bay' });
    expect(game.economy.store(ben, 'holz', 'in', 1)).toEqual({ ok: false, problem: 'bay' });
  });

  it('gibt mit der Taverne Platz für mehr Crew', () => {
    const { game, anna } = setup();
    Object.assign(anna, NORTH_BAY);
    anna.buildings = { haupthaus: 1 };
    expect(game.economy.build(anna, 'taverne').ok).toBe(true);
    expect(game.youState(anna)).toMatchObject({ crew: 10, maxCrew: 12 });
  });

  it('bewahrt Waren im Lager auf, auch wenn das Schiff sinkt', () => {
    const { game, anna, ben } = setup((c) => (c.game.pvp = true));
    Object.assign(anna, NORTH_BAY);
    anna.cargo = { holz: 8 };
    expect(game.economy.store(anna, 'holz', 'in', 3)).toEqual({ ok: false, problem: 'noStorage' });
    anna.buildings = { steg: 1, lager: 1 };
    expect(game.youState(anna).storageCapacity).toBe(5);
    expect(game.economy.store(anna, 'holz', 'in', 99)).toEqual({ ok: true, amount: 5 });
    expect(game.economy.store(anna, 'holz', 'in', 1)).toEqual({ ok: false, problem: 'storageFull' });
    expect(game.economy.store(anna, 'zucker', 'out', 1)).toEqual({ ok: false, problem: 'nothing' });
    expect(game.economy.store(anna, 'rum', 'in', 1)).toEqual({ ok: false, problem: 'unknown' });
    expect(anna.cargo).toEqual({ holz: 3 });
    expect(anna.storage).toEqual({ holz: 5 });

    // Auf See versenkt: Die halbe Ladung ist weg, das Lager bleibt.
    Object.assign(anna, { x: OPEN_SEA.x, y: OPEN_SEA.y - 150, hp: 5, protectedFor: 0 });
    Object.assign(ben, { ...OPEN_SEA, heading: 0 });
    game.firePlayer(ben.id, 'left');
    run(game, 0.5);
    expect(anna.sunkFor).toBeGreaterThan(0);
    expect(anna.storage).toEqual({ holz: 5 });

    // Herausholen geht nur, soweit der Laderaum reicht.
    anna.sunkFor = 0;
    Object.assign(anna, NORTH_BAY);
    anna.cargo = { zucker: 8 };
    expect(game.economy.store(anna, 'holz', 'out', 99)).toEqual({ ok: true, amount: 2 });
    expect(game.economy.store(anna, 'holz', 'out', 1)).toEqual({ ok: false, problem: 'space' });
    expect(anna.storage).toEqual({ holz: 3 });
  });

  it('repariert am eigenen Steg, nicht in fremden Buchten', () => {
    const { game, anna, ben } = setup();
    anna.hp = 40;
    ben.hp = 40;
    Object.assign(anna, NORTH_BAY);
    Object.assign(ben, NORTH_BAY);
    run(game, 1);
    expect(anna.hp).toBe(40); // noch kein Steg
    anna.buildings = { steg: 1 };
    run(game, 2);
    expect(anna.hp).toBeCloseTo(60);
    expect(ben.hp).toBe(40);
    // Der steinerne Kai (Stufe 2) repariert doppelt so schnell.
    anna.buildings = { steg: 2 };
    run(game, 1);
    expect(anna.hp).toBeCloseTo(80);
  });

  it('lässt die gerettete Familie in der Bucht helfen', () => {
    // Für diesen Test hat die Familie von jeder Sorte einen.
    const all: Config['events']['hunt']['relatives'] = [
      { id: 'onkel', name: 'Onkel', female: false, role: 'der Wirt', bonus: 'crew', value: 2, good: '' },
      { id: 'tante', name: 'Tante', female: true, role: 'die Bäuerin', bonus: 'produce', value: 60, good: 'holz' },
      { id: 'grossvater', name: 'Großvater', female: false, role: 'der Schiffszimmermann', bonus: 'repair', value: 2, good: '' },
      { id: 'grossmutter', name: 'Großmutter', female: true, role: 'die Händlerin', bonus: 'storage', value: 10, good: '' },
      { id: 'bruder', name: 'Bruder', female: false, role: 'der Kanonier', bonus: 'reload', value: 10, good: '' },
      { id: 'schwester', name: 'Schwester', female: true, role: 'die Segelmacherin', bonus: 'speed', value: 5, good: '' },
    ];
    let perLevel = 0;
    const { game, anna } = setup((config) => {
      config.events.hunt.relatives = all;
      perLevel = config.game.bay.storagePerLevel;
    });
    const relative = (id: string) => all.find((one) => one.id === id)!;
    expect(game.relativeInfos.map((one) => one.benefit)).toEqual([
      'Platz für 2 Matrosen mehr',
      '1 Holz alle Minute ins Lager',
      'Reparatur in der Bucht doppelt so schnell',
      '10 Lagerplätze mehr',
      'Kanonen laden 10 % schneller',
      'Schiff 5 % schneller',
    ]);
    const before = { crew: anna.stats.crew, speed: anna.stats.maxSpeed, reload: game.economy.reloadFactor(anna) };

    // Onkel, Bruder und Schwester wirken sofort.
    expect(game.addRelative(anna, relative('onkel'))).toBe(true);
    expect(game.addRelative(anna, relative('onkel'))).toBe(false);
    expect(anna.stats.crew).toBe(before.crew + 2);
    game.addRelative(anna, relative('schwester'));
    expect(anna.stats.maxSpeed).toBeCloseTo(before.speed * 1.05);
    anna.crew = anna.stats.crew;
    const full = game.economy.reloadFactor(anna);
    game.addRelative(anna, relative('bruder'));
    expect(game.economy.reloadFactor(anna)).toBeCloseTo(full * 0.9);

    // Die Großmutter bringt nur mehr Platz, wenn ein Lagerhaus steht.
    game.addRelative(anna, relative('grossmutter'));
    expect(game.economy.storageCapacity(anna)).toBe(0);
    anna.buildings = { steg: 1, lager: 1 };
    expect(game.economy.storageCapacity(anna)).toBe(perLevel + 10);

    // Der Großvater repariert am eigenen Steg doppelt so schnell.
    Object.assign(anna, NORTH_BAY);
    anna.hp = 40;
    run(game, 1);
    expect(anna.hp).toBeCloseTo(50);
    game.addRelative(anna, relative('grossvater'));
    run(game, 1);
    expect(anna.hp).toBeCloseTo(70);

    // Die Tante bringt jede Minute ein Holz ins Lager, solange Platz ist und der Kapitän spielt.
    game.addRelative(anna, relative('tante'));
    anna.storage = {};
    run(game, 59);
    expect(anna.storage).toEqual({});
    expect(run(game, 2)).toContainEqual({ type: 'you', playerId: anna.id });
    expect(anna.storage).toEqual({ holz: 1 });
    anna.storage = { holz: game.economy.storageCapacity(anna) };
    run(game, 70);
    expect(anna.storage.holz).toBe(game.economy.storageCapacity(anna));
    // Sobald wieder Platz ist, kommt die wartende Ware sofort.
    anna.storage = { holz: 3 };
    run(game, 1.2);
    expect(anna.storage.holz).toBe(4);
    game.leave(anna.id);
    run(game, 130);
    expect(anna.storage.holz).toBe(4);
  });

  it('ist eine sichere Zone', () => {
    const { game, anna, ben } = setup((c) => (c.game.pvp = true));
    Object.assign(anna, NORTH_BAY);
    Object.assign(ben, { x: NORTH_BAY.x, y: NORTH_BAY.y - 200, heading: 0, protectedFor: 0 });
    expect(game.inBasin(anna)).toBe(true);
    game.firePlayer(ben.id, 'right');
    run(game, 1);
    expect(anna.hp).toBe(100);
    expect(game.firePlayer(anna.id, 'both')).toBe(false);
  });
});

describe('Türme', () => {
  function withPirate(): { game: Game; anna: Player; pirate: Game['npcs']['list'][number]; merchant: Game['npcs']['list'][number] } {
    const config = testConfig();
    config.ships.ziel = { ...config.ships.test!, hull: 40, cannons: 0 };
    const npc = { ship: 'ziel', count: 1, sightRange: 0, respawnSeconds: 60, lootGold: [20, 20] as [number, number], lootCargo: [0, 0] as [number, number] };
    config.npcs = {
      pirat: { name: 'Pirat', behavior: 'pirate', ...npc },
      kahn: { name: 'Kahn', behavior: 'merchant', ...npc },
    };
    const game = new Game(config, seededRandom(8));
    run(game, 2);
    const anna = join(game, 'Anna');
    const pirate = game.npcs.list.find((n) => n.kind === 'pirate');
    const merchant = game.npcs.list.find((n) => n.kind === 'merchant');
    if (!pirate || !merchant) throw new Error('Computerschiffe fehlen');
    return { game, anna, pirate, merchant };
  }

  /** Beide liegen still nördlich der Nordbucht, außerhalb des Beckens, in Reichweite der Türme (300). */
  function park(pirate: { x: number; y: number }, merchant: { x: number; y: number }): void {
    Object.assign(pirate, { x: 560, y: 300, speed: 0, sails: 0, wait: 99, path: [] });
    Object.assign(merchant, { x: 720, y: 300, speed: 0, sails: 0, wait: 99, path: [] });
  }

  it('schießen auf Piraten in Reichweite, aber nicht auf Handelsschiffe', () => {
    const { game, anna, pirate, merchant } = withPirate();
    for (let i = 0; i < 6; i++) {
      park(pirate, merchant);
      run(game, 1);
    }
    expect(pirate.hp).toBe(40); // noch keine Türme
    anna.buildings = { steg: 1, tuerme: 1 };
    let events: GameEvent[] = [];
    for (let i = 0; i < 12 && pirate.alive; i++) {
      park(pirate, merchant);
      events = events.concat(run(game, 1));
    }
    expect(pirate.alive).toBe(false);
    expect(merchant.hp).toBe(40);
    expect(game.youState(anna).wanted).toBe(false);
    // Die Beute geht an den Besitzer der Bucht, auch wenn er gar nicht dort ist.
    expect(anna.gold).toBe(120);
    expect(events.some((e) => e.type === 'toast' && e.playerId === anna.id && e.text.includes('Pirat versenkt'))).toBe(true);
  });

  it('feuern mit mehr Stufen mehr Kugeln', () => {
    const { game, anna, pirate, merchant } = withPirate();
    anna.buildings = { steg: 1, tuerme: 2 };
    pirate.hp = 1000;
    let most = 0;
    for (let i = 0; i < 60; i++) {
      park(pirate, merchant);
      game.step();
      most = Math.max(most, game.ballStates().length);
    }
    expect(most).toBe(2);
  });
});

describe('Pirateninsel', () => {
  it('wächst, wenn alle zusammen genug einzahlen', () => {
    const { game, anna, ben } = setup();
    anna.cargo = { holz: 2, zucker: 3 };
    ben.cargo = { holz: 4 };
    Object.assign(ben, { x: 224, y: 672 }); // auch Ben liegt im Hafen der Insel
    const before = game.economy.islandInfo();
    expect(before).toMatchObject({ portId: 'testhafen', level: 0, levelNames: ['Palisade', 'Turm'], need: { gold: 50, goods: { holz: 3 } } });

    expect(game.economy.donate(anna, 'gold', 30)).toEqual({ ok: true, amount: 30 });
    expect(game.economy.donate(anna, 'holz', 99)).toEqual({ ok: true, amount: 2 });
    expect(game.economy.donate(anna, 'zucker', 1)).toEqual({ ok: false, problem: 'notNeeded' });
    expect(game.economy.donate(anna, 'holz', 1)).toEqual({ ok: false, problem: 'nothing' });
    // Mehr als gebraucht wird, nimmt die Insel nicht an.
    expect(game.economy.donate(ben, 'holz', 99)).toEqual({ ok: true, amount: 1 });
    expect(game.economy.islandInfo()?.level).toBe(0);
    game.drainEvents();
    expect(game.economy.donate(ben, 'gold', 99)).toEqual({ ok: true, amount: 20 });

    const info = game.economy.islandInfo();
    expect(info).toMatchObject({ level: 1, have: { gold: 0, goods: {} }, need: { gold: 80, goods: { holz: 5 } } });
    // Die Beiträge sind für alle sichtbar.
    expect(info?.contributions).toEqual([
      { name: 'Anna', gold: 30, goods: { holz: 2 } },
      { name: 'Ben', gold: 20, goods: { holz: 1 } },
    ]);
    expect(anna.gold).toBe(70);
    expect(ben.gold).toBe(80);
    expect(ben.cargo).toEqual({ holz: 3 });
    const events = game.drainEvents();
    expect(events).toContainEqual({ type: 'island' });
    expect(events.filter((e) => e.type === 'toast' && e.text.includes('Palisade'))).toHaveLength(2);
  });

  it('nimmt nur im richtigen Hafen etwas an und nichts mehr, wenn sie fertig ist', () => {
    const { game, anna } = setup();
    anna.gold = 1000;
    anna.cargo = { holz: 10 };
    Object.assign(anna, OPEN_SEA);
    expect(game.economy.donate(anna, 'gold', 10)).toEqual({ ok: false, problem: 'island' });
    Object.assign(anna, { x: 224, y: 672 });
    game.economy.donate(anna, 'gold', 50);
    game.economy.donate(anna, 'holz', 3);
    game.economy.donate(anna, 'gold', 80);
    game.economy.donate(anna, 'holz', 5);
    expect(game.economy.islandInfo()).toMatchObject({ level: 2, need: null });
    expect(game.economy.donate(anna, 'gold', 10)).toEqual({ ok: false, problem: 'done' });
    expect(game.economy.addToTreasury(5)).toBe(false);
    expect(anna.gold).toBe(870);
  });

  it('sammelt Reste aus geteilter Beute in der Beutekasse', () => {
    const { game } = setup();
    expect(game.economy.addToTreasury(3)).toBe(true);
    expect(game.economy.addToTreasury(0)).toBe(false);
    expect(game.economy.islandInfo()).toMatchObject({ have: { gold: 3 }, contributions: [{ name: 'Beutekasse', gold: 3 }] });
  });
});

describe('Spielstand', () => {
  it('merkt sich Ausbau, Crew, Bucht, Lager und die Pirateninsel', () => {
    const { game, anna, ben } = setup();
    anna.gold = 500;
    anna.cargo = { holz: 9 };
    game.economy.upgradeShip(anna, 'rumpf');
    game.economy.upgradeShip(anna, 'kanonen');
    game.economy.donate(anna, 'gold', 20);
    Object.assign(anna, NORTH_BAY);
    game.economy.build(anna, 'haupthaus');
    game.economy.build(anna, 'steg');
    game.economy.build(anna, 'lager');
    game.economy.build(anna, 'tuerme');
    game.economy.store(anna, 'holz', 'in', 4);
    anna.crew = 7;
    anna.hp = 115;
    const saved = JSON.parse(JSON.stringify(game.exportState())) as unknown;

    const loaded = new Game(testConfig(), seededRandom(1));
    expect(loaded.importState(saved)).toBe(2);
    const back = loaded.join('Anna');
    if (!back.ok) throw new Error('Anna fehlt');
    const p = back.player;
    expect(p.upgrades).toEqual({ rumpf: 1, kanonen: 1 });
    expect(p.stats).toMatchObject({ hull: 120, cannons: 4 });
    expect(p.hp).toBe(115);
    expect(p.crew).toBe(7);
    expect(p.bayId).toBe(1);
    expect(p.buildings).toEqual({ haupthaus: 1, steg: 1, lager: 1, tuerme: 1 });
    expect(p.storage).toEqual({ holz: 4 });
    expect(loaded.economy.bayInfos()[0]).toMatchObject({ ownerName: 'Anna', haupthaus: 1, steg: 1, tuerme: 1 });
    expect(loaded.economy.bayInfos()[1]).toMatchObject({ ownerName: ben.name });
    expect(loaded.economy.islandInfo()).toMatchObject({ level: 0, have: { gold: 20 }, contributions: [{ name: 'Anna', gold: 20 }] });
  });

  it('lädt Spielstände aus Etappe 3 und berichtigt Unsinn', () => {
    const token = 'cd'.repeat(16);
    const game = new Game(testConfig(), seededRandom(1));
    game.importState({
      version: 1,
      nextId: 5,
      players: [
        // So sah ein Kapitän in Etappe 3 aus: ohne Ausbau, Crew und Bucht.
        { id: 1, name: 'Alt', token, look: 0, shipType: 'test', x: 300, y: 1100, heading: 0, gold: 50, cargo: {}, hp: 80 },
        // Von Hand verdorbene Werte.
        { id: 2, name: 'Schummel', token, x: 300, y: 1000, upgrades: { rumpf: 99, raketen: 5 }, crew: 5000, bayId: 77, buildings: { tuerme: -3, lager: 50 }, storage: { holz: 2.7, gold: 100 } },
      ],
      island: { level: 99, have: { gold: -5, goods: { holz: 'viel' } }, contributions: { Anna: { gold: 12.9 } } },
    });
    const old = game.join('Alt');
    const cheat = game.join('Schummel');
    if (!old.ok || !cheat.ok) throw new Error('Kapitäne fehlen');
    expect(old.player).toMatchObject({ hp: 80, crew: 10, upgrades: {}, buildings: {}, storage: {} });
    expect(old.player.bayId).toBeGreaterThan(0);
    expect(cheat.player.upgrades).toEqual({ rumpf: 2 });
    expect(cheat.player.crew).toBe(10);
    // Das Haupthaus gab es in Etappe 4 noch nicht: Es ist so hoch wie das höchste Gebäude.
    expect(cheat.player.buildings).toEqual({ lager: 2, haupthaus: 2 });
    expect(cheat.player.storage).toEqual({ holz: 2 });
    expect(cheat.player.bayId).toBeGreaterThan(0);
    expect(cheat.player.bayId).not.toBe(old.player.bayId);
    expect(game.economy.islandInfo()).toMatchObject({ level: 2, need: null, contributions: [{ name: 'Anna', gold: 12 }] });
  });
});

describe('Echte Spieldaten', () => {
  it('haben für jeden Spieler eine Bucht mit echtem Namen und eine Pirateninsel auf Tortuga', () => {
    const config = realConfig();
    const game = new Game(config, seededRandom(1));
    expect(game.economy.bays.length).toBeGreaterThanOrEqual(config.game.maxPlayers);
    expect(game.economy.bays.map((b) => b.name)).toContain('Île-à-Vache');
    expect(game.economy.islandInfo()).toMatchObject({ portId: 'tortuga', level: 0 });
    // Buchten und Häfen überlappen sich nicht.
    const basins = [
      ...game.ports.map((p) => ({ ...p.dock, r: game.tradeRange })),
      ...game.economy.bays.map((b) => ({ ...b.dock, r: game.bayRange })),
    ];
    basins.forEach((a, i) => {
      for (const b of basins.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r);
    });
    // Schaluppe, Brigg und Fregatte gibt es zu kaufen. Die Waren für das
    // nächstgrößere Schiff passen in den Laderaum des kleineren.
    const offers = game.economy.shipOffers;
    expect(offers.map((o) => [o.id, o.model, o.needsYard])).toEqual([
      ['schaluppe', 'schaluppe', 0],
      ['brigg', 'brigg', 2],
      ['fregatte', 'fregatte', 3],
    ]);
    offers.slice(1).forEach((offer, index) => {
      const units = Object.values(offer.price.goods).reduce((sum, n) => sum + n, 0);
      expect(units, offer.name).toBeLessThanOrEqual(offers[index]?.cargo ?? 0);
      expect(offer.hull).toBeGreaterThan(offers[index]?.hull ?? 0);
    });
    // Jeder Ausbau und jedes Gebäude ist mit dem Laderaum bezahlbar (höchstens mit Ausbau).
    const biggestHold = 20 + 3 * 10;
    for (const option of [...game.economy.upgradeOptions, ...game.economy.buildingOptions]) {
      for (const level of option.levels) {
        const units = Object.values(level.goods).reduce((sum, n) => sum + n, 0);
        expect(units, option.name).toBeLessThanOrEqual(biggestHold);
      }
    }
  });

  it('lassen sich die ersten Schritte mit Startgold und etwas Handel bezahlen', () => {
    const game = new Game(realConfig(), seededRandom(1));
    const first = game.economy.buildingOptions.find((b) => b.id === 'haupthaus')?.levels[0];
    expect(first?.gold).toBeLessThanOrEqual(100);
    // Mit Startgold lässt sich das Holz dafür im Starthafen kaufen.
    const holz = game.ports.find((p) => p.id === 'port_royal')?.prices.holz?.buy ?? 999;
    expect((first?.gold ?? 0) + (first?.goods.holz ?? 0) * holz).toBeLessThanOrEqual(100);
  });

  it('hat eine Landschaft, die nur auf Land liegt, und Berge mit bekannten Bildern', () => {
    const config = realConfig();
    const world = config.world;
    expect(world.landscape).toHaveLength(world.rows.length);
    let zones = 0;
    world.landscape.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] === '.') continue;
        zones++;
        expect(world.rows[y]?.[x], `Landschaft bei ${x}, ${y}`).toBe('#');
      }
    });
    expect(zones).toBeGreaterThan(50);
    const game = new Game(config, seededRandom(1));
    for (const feature of world.features) {
      expect(['berg_gruen', 'berg_grau', 'vulkan']).toContain(feature.sprite);
      expect(game.world.isLand(Math.floor(feature.x), Math.floor(feature.y))).toBe(true);
    }
    expect(game.world.info.landscape).toEqual(world.landscape);
  });
});

describe('Nachrichten', () => {
  it('nimmt die neuen Wünsche an und verwirft Unsinn', () => {
    expect(parseClientMsg('{"type":"upgrade","id":"rumpf","level":9}')).toEqual({ type: 'upgrade', id: 'rumpf' });
    expect(parseClientMsg('{"type":"build","id":"steg"}')).toEqual({ type: 'build', id: 'steg' });
    expect(parseClientMsg('{"type":"buyShip","id":"brigg","gold":0}')).toEqual({ type: 'buyShip', id: 'brigg' });
    expect(parseClientMsg('{"type":"hire","amount":3}')).toEqual({ type: 'hire', amount: 3 });
    expect(parseClientMsg('{"type":"store","good":"holz","action":"in","amount":5}')).toEqual({ type: 'store', good: 'holz', action: 'in', amount: 5 });
    expect(parseClientMsg('{"type":"donate","what":"gold","amount":500}')).toEqual({ type: 'donate', what: 'gold', amount: 500 });
    for (const raw of [
      '{"type":"upgrade"}',
      '{"type":"upgrade","id":"../x"}',
      '{"type":"buyShip"}',
      '{"type":"buyShip","id":"BRIGG"}',
      '{"type":"build","id":5}',
      '{"type":"hire","amount":0}',
      '{"type":"hire","amount":2.5}',
      '{"type":"hire","amount":1000}',
      '{"type":"store","good":"holz","action":"weg","amount":1}',
      '{"type":"store","good":"holz","action":"in","amount":-1}',
      '{"type":"donate","what":"gold","amount":-5}',
      '{"type":"donate","what":"gold","amount":999999999}',
      '{"type":"donate","what":"__proto__","amount":1}',
    ]) {
      expect(parseClientMsg(raw), raw).toBeNull();
    }
  });
});
