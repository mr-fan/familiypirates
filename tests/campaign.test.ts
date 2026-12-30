import { describe, expect, it } from 'vitest';
import type { Config } from '../server/src/config.ts';
import { Game, type GameEvent, type Player } from '../server/src/game.ts';
import type { Npc } from '../server/src/npc.ts';
import { realConfig, seededRandom, testConfig } from './helpers.ts';

// Auf der Testkarte liegt die Insel bei 512 bis 768, das Hafenbecken um (224, 672),
// das Becken der Nordbucht um (640, 416).
const OPEN = { x: 300, y: 1050 };
const PORT = { x: 224, y: 672 };
const NORTH_BAY = { x: 640, y: 416 };

function join(game: Game, name: string, x = OPEN.x, y = OPEN.y): Player {
  const result = game.join(name);
  if (!result.ok) throw new Error(`Anmeldung abgelehnt: ${result.code}`);
  Object.assign(result.player, { x, y, heading: 0 });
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

/** Läuft, bis die Bedingung stimmt, höchstens so viele Sekunden. Gibt alle Ereignisse zurück. */
function runUntil(game: Game, done: () => boolean, maxSeconds: number): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < maxSeconds * game.tickRate && !done(); i++) {
    game.step();
    events.push(...game.drainEvents());
  }
  return events;
}

/** Legt ein Computerschiff quer vor die Kanonen des Kapitäns und lässt ihn es versenken. */
function sink(game: Game, player: Player, npc: Npc): GameEvent[] {
  Object.assign(player, { x: OPEN.x, y: OPEN.y, heading: 0, reloadLeft: 0, reloadRight: 0 });
  Object.assign(npc, { x: OPEN.x, y: OPEN.y - 150, hp: 5, sails: 0, speed: 0 });
  game.firePlayer(player.id, 'left');
  const events = run(game, 1);
  expect(npc.alive).toBe(false);
  return events;
}

function withNpcs(change: (config: Config) => void = () => {}): Config {
  const config = testConfig();
  config.npcs.haendler = { name: 'Handelsschiff', behavior: 'merchant', ship: 'test', count: 1, sightRange: 0, respawnSeconds: 600, lootGold: [10, 10], lootCargo: [0, 0] };
  config.npcs.pirat = { name: 'Pirat', behavior: 'pirate', ship: 'test', count: 1, sightRange: 0, respawnSeconds: 600, lootGold: [10, 10], lootCargo: [0, 0] };
  change(config);
  return config;
}

describe('Ansehen und Kaperbriefe', () => {
  it('sinkt bei der Nation, deren Schiff man versenkt, und macht ihre Patrouillen feindlich', () => {
    const game = new Game(withNpcs(), seededRandom(3));
    const anna = join(game, 'Anna');
    run(game, 2);
    const merchant = game.npcs.list.find((npc) => npc.kind === 'merchant');
    if (!merchant) throw new Error('Handelsschiff fehlt');
    // Das Handelsschiff lief im englischen Testhafen aus.
    expect(merchant.nation).toBe('england');
    expect(merchant.name).toBe('Handelsschiff Testland');
    expect(game.diplomacy.hostile('england', anna.id)).toBe(false);

    const events = sink(game, anna, merchant);
    expect(anna.reputation).toEqual({ england: -10, spanien: 0, frankreich: 0, holland: 0 });
    expect(game.youState(anna).reputation.england).toBe(-10);
    expect(game.diplomacy.hostile('england', anna.id)).toBe(true);
    expect(game.diplomacy.hostile('spanien', anna.id)).toBe(false);
    expect(events.some((e) => e.type === 'toast' && e.text.includes('im Minus'))).toBe(true);
  });

  it('lässt Patrouillen sofort angreifen, sobald das Ansehen im Minus ist', () => {
    const config = testConfig();
    config.npcs.wache = { name: 'Patrouille', behavior: 'patrol', ship: 'test', count: 1, sightRange: 600, respawnSeconds: 600, lootGold: [0, 0], lootCargo: [0, 0] };
    const game = new Game(config, seededRandom(4));
    const anna = join(game, 'Anna');
    run(game, 1);
    const patrol = game.npcs.list.find((npc) => npc.kind === 'patrol');
    if (!patrol) throw new Error('Patrouille fehlt');
    // Annas Schiff liegt quer vor den Kanonen der Patrouille.
    const place = (): void => {
      Object.assign(patrol, { x: OPEN.x + 300, y: OPEN.y, heading: -Math.PI / 2, speed: 0, reloadLeft: 0, reloadRight: 0 });
      Object.assign(anna, { x: OPEN.x, y: OPEN.y, hp: 100 });
    };
    place();
    run(game, 1.5);
    expect(anna.hp).toBe(100);

    anna.reputation.england = -1;
    place();
    run(game, 1.5);
    expect(anna.hp).toBeLessThan(100);

    // Begnadigt: Die Patrouille lässt sie wieder in Ruhe.
    anna.reputation.england = 0;
    run(game, 3);
    place();
    run(game, 1.5);
    expect(anna.hp).toBe(100);
  });

  it('stellt einen Kaperbrief nur im Hafen, bei gutem Ansehen und gegen Gold aus', () => {
    const game = new Game(testConfig(), seededRandom(3));
    const anna = join(game, 'Anna');
    expect(game.diplomacy.buyLetter(anna)).toEqual({ ok: false, problem: 'noGovernor' });
    Object.assign(anna, PORT);
    anna.gold = 20;
    expect(game.diplomacy.buyLetter(anna)).toEqual({ ok: false, problem: 'gold' });
    anna.gold = 100;
    anna.reputation.england = -5;
    expect(game.diplomacy.buyLetter(anna)).toEqual({ ok: false, problem: 'reputation' });
    anna.reputation.england = 0;
    anna.letters = ['spanien'];
    expect(game.diplomacy.buyLetter(anna)).toEqual({ ok: false, problem: 'enemyLetter' });
    anna.letters = ['holland'];
    game.drainEvents();
    expect(game.diplomacy.buyLetter(anna)).toEqual({ ok: true });
    expect(anna.gold).toBe(50);
    expect(anna.letters).toEqual(['holland', 'england']);
    expect(game.youState(anna).letters).toEqual(['holland', 'england']);
    expect(game.drainEvents().find((e) => e.type === 'scene')).toMatchObject({ playerId: anna.id, picture: 'kaperbrief_england' });
    expect(game.diplomacy.buyLetter(anna)).toEqual({ ok: false, problem: 'hasLetter' });
  });

  it('zahlt mit Kaperbrief Prisengeld für Feinde und zieht ihn bei Verrat ein', () => {
    const game = new Game(withNpcs(), seededRandom(3));
    const anna = join(game, 'Anna');
    run(game, 2);
    const merchant = game.npcs.list.find((npc) => npc.kind === 'merchant');
    if (!merchant) throw new Error('Handelsschiff fehlt');
    anna.letters = ['england'];

    // Ein spanisches Handelsschiff: England zahlt, Spanien grollt.
    merchant.nation = 'spanien';
    const gold = anna.gold;
    let events = sink(game, anna, merchant);
    expect(anna.gold).toBe(gold + 10 + 15);
    expect(anna.reputation).toMatchObject({ england: 5, spanien: -10 });
    expect(events.some((e) => e.type === 'toast' && e.text.includes('Prisengeld von England'))).toBe(true);
    expect(anna.letters).toEqual(['england']);

    // Ein englisches Schiff: Der Brief ist weg, sobald das Ansehen in England ins Minus fällt.
    Object.assign(merchant, { alive: true, nation: 'england' });
    merchant.lootShares.clear();
    events = sink(game, anna, merchant);
    expect(anna.reputation.england).toBe(-5);
    expect(anna.letters).toEqual([]);
    expect(events.some((e) => e.type === 'toast' && e.text.includes('ungültig'))).toBe(true);
  });

  it('macht Piratenjäger bei allen Nationen beliebt', () => {
    const game = new Game(withNpcs(), seededRandom(3));
    const anna = join(game, 'Anna');
    run(game, 2);
    const pirate = game.npcs.list.find((npc) => npc.kind === 'pirate');
    if (!pirate) throw new Error('Pirat fehlt');
    sink(game, anna, pirate);
    expect(anna.reputation).toEqual({ england: 3, spanien: 3, frankreich: 3, holland: 3 });
    expect(anna.deeds).toMatchObject({ pirates: 1, loot: 10 });
  });

  it('begnadigt gegen Gold', () => {
    const game = new Game(testConfig(), seededRandom(3));
    const anna = join(game, 'Anna', PORT.x, PORT.y);
    expect(game.diplomacy.pardon(anna)).toEqual({ ok: false, problem: 'notNeeded' });
    anna.reputation.england = -30;
    expect(game.diplomacy.pardonPrice(anna, 'england')).toBe(60);
    anna.gold = 50;
    expect(game.diplomacy.pardon(anna)).toEqual({ ok: false, problem: 'gold' });
    anna.gold = 100;
    game.drainEvents();
    expect(game.diplomacy.pardon(anna)).toEqual({ ok: true });
    expect([anna.gold, anna.reputation.england]).toEqual([40, 0]);
    expect(game.drainEvents().some((e) => e.type === 'toast' && e.text.includes('vergeben'))).toBe(true);
    Object.assign(anna, OPEN);
    anna.reputation.england = -10;
    expect(game.diplomacy.pardon(anna)).toEqual({ ok: false, problem: 'noGovernor' });
  });

  it('belohnt, wer einer Stadt bringt, was sie dringend sucht', () => {
    const config = realConfig();
    config.events.demand.pauseSeconds = 1;
    config.npcs = {};
    const game = new Game(config, seededRandom(11));
    run(game, 1.5);
    const demand = game.quests.info().market.find((offer) => offer.kind === 'wanted');
    const port = game.ports.find((p) => p.id === demand?.portId);
    if (!demand || !port) throw new Error('keine Nachfrage');
    const anna = join(game, 'Anna', port.dock.x, port.dock.y);
    anna.cargo[demand.goodId] = 6;
    game.trade(anna.id, port.id, demand.goodId, 'sell', 6);
    expect(anna.reputation[port.flag]).toBe(3);
    // Andere Waren bringen kein Ansehen.
    const other = Object.keys(port.prices).find((id) => id !== demand.goodId) ?? '';
    anna.cargo[other] = 4;
    game.trade(anna.id, port.id, other, 'sell', 4);
    expect(anna.reputation[port.flag]).toBe(3);
  });

  it('steht im Spielstand, und alte Spielstände laden ohne', () => {
    const game = new Game(testConfig(), seededRandom(3));
    const anna = join(game, 'Anna');
    anna.reputation = { england: 12, spanien: -40, frankreich: 0, holland: 3 };
    anna.letters = ['england', 'spanien'];
    anna.deeds = { loot: 120, pirates: 2, treasures: 1, relatives: 0, galleons: 0, boss: 1 };
    const state = game.exportState();

    const again = new Game(testConfig(), seededRandom(3));
    again.importState(JSON.parse(JSON.stringify(state)));
    const back = join(again, 'Anna');
    expect(back.reputation).toEqual(anna.reputation);
    // Ein Brief einer Nation, bei der das Ansehen im Minus ist, gilt nicht mehr.
    expect(back.letters).toEqual(['england']);
    expect(back.deeds).toEqual(anna.deeds);

    const old = JSON.parse(JSON.stringify(state)) as { players: Record<string, unknown>[]; boss?: unknown };
    for (const p of old.players) {
      delete p.reputation;
      delete p.letters;
      p.deeds = { loot: 'viel', pirates: -3 };
    }
    delete old.boss;
    const third = new Game(testConfig(), seededRandom(3));
    expect(third.importState(old)).toBe(1);
    const fresh = join(third, 'Anna');
    expect(fresh.reputation).toEqual({ england: 0, spanien: 0, frankreich: 0, holland: 0 });
    expect(fresh.letters).toEqual([]);
    expect(fresh.deeds).toEqual({ loot: 0, pirates: 0, treasures: 0, relatives: 0, galleons: 0, boss: 0 });
  });
});

describe('Der böse Pirat', () => {
  function bossConfig(change: (config: Config) => void = () => {}): Config {
    const config = testConfig();
    config.boss.firstAfterSeconds = 1;
    config.boss.restSeconds = 2;
    change(config);
    return config;
  }

  /** Anna hat eine ausgebaute Bucht mit Waren im Lager. */
  function withBay(game: Game, wall = 0): Player {
    const anna = join(game, 'Anna', PORT.x, PORT.y);
    anna.buildings = wall > 0 ? { haupthaus: 1, lager: 1, mauer: wall } : { haupthaus: 1, lager: 1 };
    anna.storage = { holz: 10, zucker: 4 };
    return anna;
  }

  const bossShip = (game: Game): Npc | undefined => game.npcs.list.find((npc) => npc.fleet?.group === 'boss' && npc.fleet.role === 'leader');

  it('wartet, bis jemand spielt, und kündigt sich dann bei allen an', () => {
    const game = new Game(bossConfig(), seededRandom(8));
    run(game, 5);
    expect(game.boss.info()).toMatchObject({ state: 'quiet', level: 0, maxLevel: 2, shipId: 0, target: null });
    withBay(game);
    const events = run(game, 1.5);
    const info = game.boss.info();
    expect(info).toMatchObject({ state: 'sailing', final: false, target: { kind: 'bay', name: 'die Bucht von Anna', ...NORTH_BAY } });
    expect(info.shipId).toBe(bossShip(game)?.id);
    expect(events.some((e) => e.type === 'toastAll' && e.text.includes('Blackbeard') && e.text.includes('Bucht von Anna'))).toBe(true);
    expect(events.some((e) => e.type === 'boss')).toBe(true);
    // Stufe 1: halber Rumpf des großen Testschiffs, keine Begleiter.
    expect(bossShip(game)).toMatchObject({ kind: 'pirate', maxHp: 100, name: 'Blackbeard' });
    expect(game.npcs.list.filter((npc) => npc.fleet?.role === 'escort')).toHaveLength(0);
  });

  it('plündert das Lager einer Bucht, wenn ihn niemand aufhält, und kommt stärker wieder', () => {
    const game = new Game(bossConfig((config) => {
      config.boss.restSeconds = 30;
    }), seededRandom(8));
    const anna = withBay(game);
    runUntil(game, () => game.boss.info().state === 'raiding', 120);
    const ship = bossShip(game);
    if (!ship) throw new Error('Schiff fehlt');
    expect(game.boss.info()).toMatchObject({ state: 'raiding', secondsLeft: 10 });
    // Er liegt vor der Bucht, aber nicht im sicheren Becken.
    const distance = Math.hypot(ship.x - NORTH_BAY.x, ship.y - NORTH_BAY.y);
    expect(distance).toBeGreaterThan(120);
    expect(distance).toBeLessThan(500);
    expect(game.inBasin(ship)).toBe(false);

    const events = runUntil(game, () => game.boss.info().state !== 'raiding', 20);
    expect(anna.storage).toEqual({ holz: 5, zucker: 2 });
    expect(anna.gold).toBe(100);
    expect(anna.buildings).toEqual({ haupthaus: 1, lager: 1 });
    expect(events.some((e) => e.type === 'toast' && e.playerId === anna.id && e.text.includes('5 Holz'))).toBe(true);
    expect(game.economy.bayInfos().find((bay) => bay.ownerId === anna.id)?.ruins).toBe(true);
    expect(game.boss.info().ruinedBays).toHaveLength(1);

    // Er zieht ab, die Trümmer verschwinden nach einer Weile.
    runUntil(game, () => game.boss.info().state === 'quiet', 100);
    expect(game.boss.info()).toMatchObject({ state: 'quiet', level: 1, shipId: 0 });
    expect(game.npcs.list).toHaveLength(0);
    run(game, 16);
    expect(game.economy.bayInfos().every((bay) => !bay.ruins)).toBe(true);

    // Zweiter Auftritt: voller Rumpf und ein Begleiter.
    runUntil(game, () => game.boss.info().state === 'sailing', 20);
    expect(bossShip(game)?.maxHp).toBe(200);
    expect(game.npcs.list.filter((npc) => npc.fleet?.role === 'escort')).toHaveLength(1);
  });

  it('lässt die Mauer wirken: mehr Zeit und weniger Verlust', () => {
    const game = new Game(bossConfig(), seededRandom(8));
    const anna = withBay(game, 1);
    runUntil(game, () => game.boss.info().state === 'raiding', 120);
    expect(game.boss.info().secondsLeft).toBe(15);
    const events = runUntil(game, () => game.boss.info().state !== 'raiding', 20);
    // Halber Verlust mal halbe Wirkung: ein Viertel, gerundet.
    expect(anna.storage).toEqual({ holz: 7, zucker: 3 });
    expect(events.some((e) => e.type === 'toast' && e.playerId === anna.id && e.text.includes('Mauer'))).toBe(true);
  });

  it('verschont, wer gerade nicht spielt', () => {
    const game = new Game(bossConfig(), seededRandom(8));
    const anna = withBay(game);
    join(game, 'Ben', PORT.x + 40, PORT.y);
    runUntil(game, () => game.boss.info().state === 'raiding', 120);
    game.leave(anna.id);
    runUntil(game, () => game.boss.info().state !== 'raiding', 20);
    expect(anna.storage).toEqual({ holz: 10, zucker: 4 });
  });

  it('ist abgewehrt, wenn man ihn versenkt: Beute, Ruhm und kein Verlust', () => {
    const game = new Game(bossConfig(), seededRandom(8));
    const anna = withBay(game);
    runUntil(game, () => game.boss.info().state === 'raiding', 120);
    const ship = bossShip(game);
    if (!ship) throw new Error('Schiff fehlt');
    const gold = anna.gold;
    const events = sink(game, anna, ship);
    expect(anna.gold).toBe(gold + 40);
    expect(anna.deeds.boss).toBe(1);
    expect(anna.reputation.england).toBe(15);
    expect(anna.storage).toEqual({ holz: 10, zucker: 4 });
    expect(events.some((e) => e.type === 'toastAll' && e.text.includes('abgewehrt') && e.text.includes('Anna'))).toBe(true);
    expect(events.some((e) => e.type === 'ranking')).toBe(true);
    runUntil(game, () => game.boss.info().state === 'quiet', 40);
    expect(game.boss.info()).toMatchObject({ state: 'quiet', level: 1 });
    expect(game.economy.bayInfos().every((bay) => !bay.ruins)).toBe(true);
  });

  it('greift am Ende die Pirateninsel an: Die Festung hält je Stufe länger und schießt zurück', () => {
    for (const [fortress, seconds] of [
      [0, 10],
      [2, 30],
    ] as const) {
      const game = new Game(bossConfig(), seededRandom(8));
      const state = game.exportState();
      state.boss.level = 2;
      state.boss.nextIn = 1;
      state.island = { level: fortress, have: { gold: 40, goods: { holz: 2 } }, contributions: {} };
      const again = new Game(bossConfig(), seededRandom(8));
      again.importState(state);
      join(again, 'Anna', 1100, 1100).buildings = { haupthaus: 1 };
      let events = runUntil(again, () => again.boss.info().state === 'raiding', 120);
      expect(again.boss.info()).toMatchObject({ state: 'raiding', final: true, secondsLeft: seconds, target: { kind: 'island', name: 'die Testfestung' } });
      expect(events.some((e) => e.type === 'toastAll' && e.text.includes('greift mit allem an'))).toBe(true);
      // Großer Angriff: anderthalbfacher Rumpf und ein Begleiter.
      expect(bossShip(again)?.maxHp).toBe(300);

      const hp = bossShip(again)?.hp ?? 0;
      run(again, 6);
      // Die Festung schießt nur, wenn sie ausgebaut ist.
      if (fortress === 0) expect(bossShip(again)?.hp).toBe(hp);
      else expect(bossShip(again)?.hp ?? hp).toBeLessThan(hp);

      events = runUntil(again, () => again.boss.info().state !== 'raiding', seconds + 5);
      expect(events.some((e) => e.type === 'toastAll' && e.text.includes('Festung ist gefallen'))).toBe(true);
      // Die Hälfte des Gesammelten ist weg, die fertigen Stufen bleiben.
      expect(again.economy.islandInfo()).toMatchObject({ level: fortress, have: { gold: 20, goods: { holz: 1 } } });
      // Er kommt wieder, und es bleibt beim großen Angriff.
      runUntil(again, () => again.boss.info().state === 'quiet', 100);
      expect(again.boss.info()).toMatchObject({ state: 'quiet', level: 2 });
      runUntil(again, () => again.boss.info().state === 'sailing', 10);
      expect(again.boss.info().final).toBe(true);
    }
  });

  it('kommt erst, wenn die Festung der Pirateninsel steht', () => {
    const game = new Game(bossConfig((config) => {
      config.boss.fortress.minLevel = 1;
    }), seededRandom(8));
    const anna = withBay(game, 2);
    // Ohne Festung wartet er, so lange es auch dauert, egal wie die Buchten ausgebaut sind.
    const events = run(game, 60);
    expect(game.boss.info()).toMatchObject({ state: 'quiet', level: 0, waitsFor: 'fortress' });
    expect(events.some((e) => e.type === 'boss')).toBe(true);

    // Die Bande baut die erste Stufe: Jetzt läuft seine Zeit.
    anna.gold = 100;
    anna.cargo = { holz: 3 };
    game.economy.donate(anna, 'gold', 50);
    game.economy.donate(anna, 'holz', 3);
    expect(game.economy.islandInfo()?.level).toBe(1);
    runUntil(game, () => game.boss.info().state === 'sailing', 5);
    expect(game.boss.info()).toMatchObject({ state: 'sailing', final: false, waitsFor: null, target: { kind: 'bay' } });
  });

  it('überfällt nur Buchten, die so weit ausgebaut sind, wie die Einstellung verlangt', () => {
    const game = new Game(bossConfig((config) => {
      config.boss.raid.minWall = 1;
      config.boss.raid.minTowers = 1;
    }), seededRandom(8));
    // Auf der Testkarte ist der einzige Hafen der der Pirateninsel. Ziele sind also nur Buchten.
    const anna = withBay(game);
    const ben = join(game, 'Ben', PORT.x + 40, PORT.y);
    ben.buildings = { haupthaus: 3, lager: 2 };
    run(game, 70);
    expect(game.boss.info()).toMatchObject({ state: 'quiet', level: 0 });
    anna.buildings = { haupthaus: 1, lager: 1, mauer: 1, tuerme: 1 };
    runUntil(game, () => game.boss.info().state === 'sailing', 70);
    expect(game.boss.info()).toMatchObject({ state: 'sailing', target: { kind: 'bay', name: 'die Bucht von Anna' } });
  });

  it('stellt sich beim ersten Auftritt mit seinem Steckbrief vor, danach mit dem Bild vom Angriff', () => {
    const game = new Game(bossConfig((config) => {
      config.boss.scene = true;
    }), seededRandom(8));
    const anna = withBay(game);
    let events = runUntil(game, () => game.boss.info().state === 'sailing', 5);
    expect(events.find((e) => e.type === 'scene')).toMatchObject({ playerId: anna.id, picture: 'blackbeard', title: 'Steckbrief: Blackbeard', say: { who: 'blackbeard', kind: 'sichtung', turn: 0 } });
    // Er ruft nur einmal: zum Bild, nicht noch einmal zur Meldung.
    expect(events.filter((e) => 'say' in e && e.say).length).toBe(1);
    expect(events.find((e) => e.type === 'scene')).toMatchObject({ text: expect.stringContaining('Ein Satz zu ihm.') });
    events = runUntil(game, () => game.boss.info().state === 'quiet', 200);
    expect(events.flatMap((e) => ('say' in e && e.say ? [e.say.kind] : []))).toEqual(['beschuss', 'pluendert']);
    events = runUntil(game, () => game.boss.info().state === 'sailing', 10);
    // Beim nächsten Überfall ist der nächste Satz dran.
    expect(events.find((e) => e.type === 'scene')).toMatchObject({ picture: 'piratenangriff', title: 'Blackbeard greift an!', say: { kind: 'angriff', turn: 1 } });

    // Wird er versenkt, sehen alle das Siegerbild.
    const ben = join(game, 'Ben', 1100, 1100);
    runUntil(game, () => game.boss.info().state === 'raiding', 120);
    const ship = bossShip(game);
    if (!ship) throw new Error('Schiff fehlt');
    events = sink(game, anna, ship);
    const scenes = events.filter((e) => e.type === 'scene');
    expect(scenes.map((e) => e.playerId).sort()).toEqual([anna.id, ben.id].sort());
    expect(scenes[0]).toMatchObject({ picture: 'sieg', title: 'Überfall abgewehrt!', say: { who: 'blackbeard', kind: 'versenkt' } });
  });

  it('feiert keine Abwehr, wenn er erst nach dem Plündern oder ohne Zutun der Kapitäne sinkt', () => {
    // Auf der echten Karte, weil er nur dort nach dem Plündern einen Fluchtweg findet.
    const config = realConfig();
    config.npcs = {};
    config.boss.firstAfterSeconds = 1;
    config.boss.restSeconds = 20;
    config.boss.raid.bombardSeconds = 5;
    config.events.hunt.pauseSeconds = 86400;
    config.events.fleet.firstAfterSeconds = 86400;
    const game = new Game(config, seededRandom(8));
    game.importState({ version: 1, nextId: 9, players: [], island: { level: 1, have: { gold: 0, goods: {} }, contributions: {} } });
    const anna = join(game, 'Anna', game.ports[0]?.dock.x, game.ports[0]?.dock.y);
    anna.buildings = { haupthaus: 1, lager: 1 };
    anna.storage = { holz: 10 };
    runUntil(game, () => game.boss.info().state === 'leaving', 400);
    const ship = bossShip(game);
    if (!ship) throw new Error('Schiff fehlt');
    expect(game.boss.info()).toMatchObject({ state: 'leaving', final: false });

    // Auf der Flucht erwischt: ein Sieg, aber geplündert ist schon.
    const stored = { ...anna.storage };
    let events = sink(game, anna, ship);
    expect(anna.storage).toEqual(stored);
    expect(events.some((e) => e.type === 'toastAll' && e.text.includes('abgewehrt'))).toBe(false);
    expect(events.some((e) => e.type === 'toastAll' && e.text.includes('Anna hat Blackbeard auf der Flucht versenkt'))).toBe(true);
    expect(events.find((e) => e.type === 'scene' && e.picture === 'sieg')).toMatchObject({ title: 'Blackbeard versenkt!' });

    // Zweiter Auftritt: Er sinkt ohne Zutun eines Kapitäns. Meldung ja, Siegerbild nein.
    runUntil(game, () => game.boss.info().state === 'sailing', 80);
    const second = bossShip(game);
    if (!second) throw new Error('Schiff fehlt');
    expect(game.inBasin(second)).toBe(false);
    game.drainEvents();
    second.hp = 1;
    game.shootFrom(second.x - 60, second.y, 0, 200, 0);
    events = run(game, 1);
    expect(second.alive).toBe(false);
    expect(events.some((e) => e.type === 'toastAll' && e.text.includes('Blackbeard ist versenkt worden! Der Überfall ist abgewehrt.'))).toBe(true);
    expect(events.some((e) => e.type === 'scene' && e.picture === 'sieg')).toBe(false);
    expect(anna.deeds.boss).toBe(1);
  });

  it('ist besiegt, wenn er vor der Pirateninsel sinkt: Alle sehen das Siegerbild, und er kommt nicht wieder', () => {
    const game = new Game(bossConfig(), seededRandom(8));
    game.importState({ version: 1, nextId: 1, players: [], boss: { level: 2, defeated: false, nextIn: 1 } });
    const anna = join(game, 'Anna', 1100, 1100);
    const ben = join(game, 'Ben', 1000, 1100);
    anna.buildings = { haupthaus: 1 };
    runUntil(game, () => game.boss.info().state === 'raiding', 120);
    const ship = bossShip(game);
    if (!ship) throw new Error('Schiff fehlt');
    const events = sink(game, anna, ship);
    expect(game.boss.info()).toMatchObject({ state: 'defeated', shipId: 0, target: null });
    expect(game.boss.defeated).toBe(true);
    expect(events.filter((e) => e.type === 'scene').map((e) => e.playerId).sort()).toEqual([anna.id, ben.id].sort());
    expect(events.find((e) => e.type === 'scene')).toMatchObject({ picture: 'sieg', title: 'Die Piratenbande hat gesiegt!', say: { who: 'blackbeard', kind: 'besiegt' } });
    expect(game.npcs.list).toHaveLength(0);
    run(game, 30);
    expect(game.boss.info().state).toBe('defeated');

    // Sieg und Ruhm stehen im Spielstand.
    const ranking = game.ranking();
    expect(ranking[0]).toMatchObject({ name: 'Anna', boss: 1 });
    // 100 Gold Beute (10 Ruhm), ein Pirat (5), einmal dabei (60), der Sieg (100) und das Haupthaus (10).
    expect(ranking[0]?.fame).toBe(185);
    expect(ranking.find((entry) => entry.name === 'Ben')?.fame).toBe(0);
    const again = new Game(bossConfig(), seededRandom(1));
    again.importState(game.exportState());
    join(again, 'Anna');
    run(again, 10);
    expect(again.boss.info().state).toBe('defeated');
  });

  it('plündert Häfen: Der Handelsposten bleibt eine Weile geschlossen', () => {
    // Es gibt eine ausgebaute Bucht, aber manchmal trifft es stattdessen einen Hafen. Nie den der Pirateninsel.
    let game: Game | undefined;
    let anna: Player | undefined;
    for (let seed = 1; seed <= 30 && !game; seed++) {
      const config = realConfig();
      config.npcs = {};
      config.boss.firstAfterSeconds = 1;
      config.boss.raid.bombardSeconds = 5;
      config.boss.raid.portClosedSeconds = 20;
      const candidate = new Game(config, seededRandom(seed));
      candidate.importState({ version: 1, nextId: 9, players: [], island: { level: 1, have: { gold: 0, goods: {} }, contributions: {} } });
      const player = join(candidate, 'Anna', candidate.ports[0]?.dock.x, candidate.ports[0]?.dock.y);
      player.buildings = { haupthaus: 1 };
      runUntil(candidate, () => candidate.boss.info().state === 'sailing', 5);
      if (candidate.boss.info().target?.kind === 'port') {
        game = candidate;
        anna = player;
      }
    }
    if (!game || !anna) throw new Error('In 30 Versuchen war kein Hafen das Ziel');
    const sea = game;
    const target = sea.boss.info().target;
    const port = sea.ports.find((p) => p.name === target?.name);
    if (!port) throw new Error('Hafen fehlt');
    expect(port.id).not.toBe('tortuga');
    runUntil(sea, () => sea.boss.info().closedPorts.length > 0, 400);
    expect(sea.boss.info().closedPorts).toEqual([port.id]);
    Object.assign(anna, { x: port.dock.x, y: port.dock.y });
    const good = Object.keys(port.prices)[0] ?? '';
    expect(sea.trade(anna.id, port.id, good, 'buy', 1)).toEqual({ ok: false, problem: 'closed' });
    run(sea, 21);
    expect(sea.boss.info().closedPorts).toEqual([]);
    expect(sea.trade(anna.id, port.id, good, 'buy', 1)).toMatchObject({ ok: true });
  }, 30_000);

  it('erreicht auf der echten Karte jedes Ziel, ohne stecken zu bleiben', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 10; seed++) {
      const config = realConfig();
      config.npcs = {};
      config.boss.firstAfterSeconds = 1;
      const game = new Game(config, seededRandom(seed));
      // Drei Kapitäne mit ausgebauten Buchten: Ziele sind ihre Buchten oder ein Hafen.
      for (const name of ['Anna', 'Ben', 'Papa']) {
        const player = join(game, name, game.ports[0]?.dock.x, game.ports[0]?.dock.y);
        player.buildings = { haupthaus: 1 };
      }
      // Die Festung steht, sonst käme er nicht. Ab dem siebten Durchlauf der große Angriff auf Tortuga.
      game.importState({
        version: 1,
        nextId: 9,
        players: [],
        island: { level: 1, have: { gold: 0, goods: {} }, contributions: {} },
        boss: { level: seed > 6 ? 3 : 0, defeated: false, nextIn: 1 },
      });
      runUntil(game, () => game.boss.info().state === 'sailing', 5);
      const target = game.boss.info().target;
      if (!target) throw new Error('kein Ziel');
      seen.add(target.kind);
      let seconds = 0;
      while (game.boss.info().state === 'sailing' && seconds < 240) {
        run(game, 1);
        seconds++;
      }
      const ship = game.npcs.list.find((npc) => npc.fleet?.group === 'boss' && npc.fleet.role === 'leader');
      expect(game.boss.info().state, `Ziel ${target.name}, Startwert ${seed}`).toBe('raiding');
      // Genug Zeit, um zu Hilfe zu kommen, und er liegt nah genug am Ziel für Türme und Verteidiger.
      expect(seconds, target.name).toBeGreaterThan(12);
      expect(Math.hypot((ship?.x ?? 0) - target.x, (ship?.y ?? 0) - target.y), target.name).toBeLessThan(480);
      expect(ship && game.inBasin(ship), target.name).toBe(false);
    }
    expect([...seen].sort()).toEqual(['bay', 'island', 'port']);
  }, 60_000);
});

describe('Rangliste', () => {
  it('zählt Beute, Taten, Bucht und Beiträge zur Pirateninsel zusammen', () => {
    const game = new Game(testConfig(), seededRandom(3));
    const anna = join(game, 'Anna', PORT.x, PORT.y);
    const ben = join(game, 'Ben', PORT.x + 30, PORT.y);
    anna.deeds = { loot: 200, pirates: 2, treasures: 1, relatives: 1, galleons: 1, boss: 0 };
    anna.buildings = { haupthaus: 2, steg: 1 };
    anna.gold = 100;
    anna.cargo = { holz: 3 };
    expect(game.economy.donate(anna, 'gold', 40)).toMatchObject({ ok: true });
    expect(game.economy.donate(anna, 'holz', 3)).toMatchObject({ ok: true });
    const ranking = game.ranking();
    expect(ranking.map((entry) => entry.name)).toEqual(['Anna', 'Ben']);
    // Beute 200 x 0,1 = 20. Taten 2 x 5 + 30 + 40 + 50 = 130. Bucht 3 Stufen x 10 = 30. Insel 40 x 0,1 + 3 x 2 = 10.
    expect(ranking[0]).toMatchObject({ fame: 190, loot: 20, deeds: 130, base: 30, island: 10, pirates: 2, treasures: 1, relatives: 1, galleons: 1, online: true });
    expect(ranking[1]).toMatchObject({ id: ben.id, fame: 0 });
    game.leave(ben.id);
    expect(game.ranking()[1]).toMatchObject({ name: 'Ben', online: false });
  });
});
