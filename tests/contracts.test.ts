// Aufträge, große Lieferung, Wettfahrt und die friedlichen Begegnungen auf See.

import { describe, expect, it } from 'vitest';
import type { Config } from '../server/src/config.ts';
import { Game, type GameEvent, type Player } from '../server/src/game.ts';
import { CONTRACT_KINDS, parseClientMsg, type ContractKind } from '../shared/protocol.ts';
import { realConfig, seededRandom, testConfig } from './helpers.ts';

const OPEN = { x: 900, y: 1000 };

function join(game: Game, name: string, at: { x: number; y: number }): Player {
  const result = game.join(name);
  if (!result.ok) throw new Error('Anmeldung abgelehnt');
  Object.assign(result.player, { x: at.x, y: at.y, heading: 0, speed: 0, protectedFor: 0 });
  game.drainEvents();
  return result.player;
}

function run(game: Game, seconds: number, each: () => void = () => {}): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds * game.tickRate); i++) {
    each();
    game.step();
    events.push(...game.drainEvents());
  }
  return events;
}

const toasts = (events: GameEvent[], id: number): string => events.flatMap((e) => (e.type === 'toastAll' || (e.type === 'toast' && e.playerId === id) ? [e.text] : [])).join('\n');
const scenes = (events: GameEvent[], id: number): string[] => events.flatMap((e) => (e.type === 'scene' && e.playerId === id ? [e.picture] : []));

/** Das echte Spiel mit ruhiger See: keine Computerschiffe, keine Ereignisse. */
function calm(change: (config: Config) => void = () => {}): Config {
  const config = realConfig();
  config.npcs = Object.fromEntries(Object.entries(config.npcs).map(([id, def]) => [id, { ...def, count: 0 }]));
  config.events.sea.flotsam.perCaptain = 0;
  config.events.sea.whirlpool.everySeconds = 0;
  config.events.sea.kraken.everySeconds = 0;
  config.events.encounters.everySeconds = 0;
  config.events.weather.everySeconds = 0;
  config.events.hunt.pauseSeconds = 1e6;
  config.events.fleet.firstAfterSeconds = 1e6;
  config.contracts.relief.everySeconds = 0;
  config.contracts.race.pauseSeconds = 0;
  change(config);
  return config;
}

/** Nur eine Art von Auftrag im Angebot. */
function only(kind: ContractKind, change: (config: Config) => void = () => {}): { game: Game; anna: Player } {
  const config = calm((c) => {
    for (const one of CONTRACT_KINDS) c.contracts.kinds[one].weight = one === kind ? 1 : 0;
    change(c);
  });
  const game = new Game(config, seededRandom(6));
  const anna = join(game, 'Anna', game.ports[0]!.dock);
  run(game, 1.1);
  return { game, anna };
}

const dockOf = (game: Game, id: string): { x: number; y: number } => game.ports.find((port) => port.id === id)!.dock;

describe('Nachrichten für Aufträge', () => {
  it('nimmt nur sinnvolle Angaben an', () => {
    const parse = (msg: unknown): unknown => parseClientMsg(JSON.stringify(msg));
    expect(parse({ type: 'contract', action: 'take', index: 2 })).toEqual({ type: 'contract', action: 'take', index: 2 });
    expect(parse({ type: 'contract', action: 'cancel' })).toEqual({ type: 'contract', action: 'cancel', index: 0 });
    for (const bad of [{ action: 'take' }, { action: 'take', index: -1 }, { action: 'take', index: 1.5 }, { action: 'klauen', index: 0 }]) expect(parse({ type: 'contract', ...bad })).toBeNull();
    expect(parse({ type: 'race' })).toEqual({ type: 'race' });
    for (const type of ['relief', 'market']) {
      expect(parse({ type, amount: 5 })).toEqual({ type, amount: 5 });
      for (const amount of [0, -3, 1.5, '5', 1e9]) expect(parse({ type, amount })).toBeNull();
    }
  });
});

describe('Aufträge', () => {
  it('hängen in jedem Hafen aus: drei verschiedene, im Schonmodus nur friedliche', () => {
    const game = new Game(calm(), seededRandom(2));
    const anna = join(game, 'Anna', game.ports[0]!.dock);
    const ben = join(game, 'Ben', game.ports[0]!.dock);
    game.setGentle(ben.id, true);
    const seen = new Set<string>();
    for (const port of game.ports) {
      Object.assign(anna, port.dock);
      Object.assign(ben, port.dock);
      run(game, 1.1);
      const kinds = game.youState(anna).offers.map((offer) => offer.kind);
      expect(kinds, port.name).toHaveLength(3);
      expect(new Set(kinds).size).toBe(3);
      for (const kind of kinds) seen.add(kind);
      for (const offer of game.youState(ben).offers) expect(['delivery', 'letter', 'explorer', 'flotsam']).toContain(offer.kind);
      for (const offer of game.youState(anna).offers) {
        expect(offer.gold).toBeGreaterThan(20);
        expect(offer.gold).toBeLessThan(500);
        expect(offer.text).not.toMatch(/undefined|NaN/);
      }
    }
    expect(seen.size).toBe(7);
    // Auf See gibt es nichts anzunehmen.
    Object.assign(anna, { x: 100 * 64, y: 105 * 64 });
    expect(game.contracts.take(anna, 0)).toEqual({ ok: false, problem: 'noOffer' });
  });

  it('gibt es nur einen auf einmal, und Zurückgeben kostet nichts', () => {
    const game = new Game(calm(), seededRandom(2));
    const anna = join(game, 'Anna', game.ports[0]!.dock);
    run(game, 1.1);
    expect(game.contracts.take(anna, 0)).toEqual({ ok: true });
    expect(game.youState(anna).offers).toHaveLength(2);
    expect(game.contracts.take(anna, 0)).toEqual({ ok: false, problem: 'busy' });
    const { gold } = anna;
    expect(game.contracts.cancel(anna)).toEqual({ ok: true });
    expect(anna).toMatchObject({ contract: null, gold });
    expect(game.contracts.cancel(anna)).toEqual({ ok: false, problem: 'noOffer' });
  });

  it('Eilige Lieferung: erst mit der ganzen Menge im richtigen Hafen, dann von selbst, und sie lohnt sich', () => {
    const { game, anna } = only('delivery');
    expect(game.contracts.take(anna, 0)).toEqual({ ok: true });
    const contract = { ...anna.contract! };
    expect(contract.need).toBeGreaterThan(0);
    const cheapest = Math.min(...game.ports.map((port) => port.prices[contract.goodId]!.buy));
    expect(contract.gold).toBeGreaterThan(contract.need * cheapest);
    expect(contract.need * cheapest).toBeLessThanOrEqual(150);
    anna.cargo = { [contract.goodId]: contract.need - 1 };
    Object.assign(anna, dockOf(game, contract.toId));
    run(game, 1.1);
    expect(anna.contract).not.toBeNull();
    anna.cargo = { [contract.goodId]: contract.need + 2 };
    const gold = anna.gold;
    const nation = game.ports[0]!.flag;
    const events = run(game, 1.1);
    expect(anna.contract).toBeNull();
    expect(anna.cargo).toEqual({ [contract.goodId]: 2 });
    expect(anna.gold).toBe(gold + contract.gold);
    expect(anna.reputation[nation]).toBe(5);
    expect(anna.tally.contracts).toBe(1);
    expect(toasts(events, anna.id)).toContain('Auftrag erfüllt: Eilige Lieferung!');
  });

  it('Flaschenpost und Entdecker zählen Besuche', () => {
    const letter = only('letter');
    letter.game.contracts.take(letter.anna, 0);
    const to = letter.anna.contract!.toId;
    run(letter.game, 1.1);
    expect(letter.anna.contract).not.toBeNull();
    Object.assign(letter.anna, dockOf(letter.game, to));
    run(letter.game, 1.1);
    expect(letter.anna.contract).toBeNull();

    const { game, anna } = only('explorer');
    game.contracts.take(anna, 0);
    for (const [index, port] of game.ports.slice(1, 4).entries()) {
      expect(anna.contract?.have).toBe(index);
      Object.assign(anna, port.dock);
      run(game, 1.1);
      // Zurück in einen bekannten Hafen zählt nicht.
      Object.assign(anna, game.ports[0]!.dock);
      run(game, 1.1);
    }
    expect(anna.contract).toBeNull();
    expect(anna.tally.contracts).toBe(1);
  });

  it('Treibgut, Piratenjagd und Krake zählen, was der Kapitän schafft', () => {
    const { game, anna } = only('flotsam');
    game.contracts.take(anna, 0);
    for (let i = 0; i < 5; i++) {
      expect(anna.contract?.have).toBe(i);
      game.sea.place('barrel', anna.x, anna.y);
      run(game, 0.1);
    }
    expect(anna.contract).toBeNull();

    const hunt = only('pirates');
    hunt.game.contracts.take(hunt.anna, 0);
    hunt.game.contracts.onNpcSunk({ kind: 'merchant' } as never, [hunt.anna]);
    expect(hunt.anna.contract?.have).toBe(0);
    hunt.game.contracts.onNpcSunk({ kind: 'pirate' } as never, [hunt.anna]);
    expect(hunt.anna.contract?.have).toBe(1);
    hunt.game.contracts.onNpcSunk({ kind: 'pirate' } as never, [hunt.anna]);
    expect(hunt.anna.contract).toBeNull();
  });

  it('der Piratenkönig zahlt mehr, vergibt aber kein Ansehen', () => {
    const { game, anna } = only('letter');
    const nest = game.ports.find((port) => !port.governor)!;
    Object.assign(anna, nest.dock);
    run(game, 1.1);
    game.contracts.take(anna, 0);
    const contract = { ...anna.contract! };
    const gold = anna.gold;
    Object.assign(anna, dockOf(game, contract.toId));
    run(game, 1.1);
    expect(anna.gold).toBe(gold + contract.gold + Math.round(contract.gold * 0.25));
    expect(Object.values(anna.reputation).every((value) => value === 0)).toBe(true);
  });

  it('überstehen Speichern und Laden, nur Geleitschutz nicht', () => {
    const { game, anna } = only('letter');
    game.contracts.take(anna, 0);
    anna.guest = 'frau';
    const state = JSON.parse(JSON.stringify(game.exportState())) as { players: Record<string, unknown>[] };
    const again = new Game(calm(), seededRandom(1));
    again.importState(state);
    expect(again.allPlayers()[0]).toMatchObject({ contract: anna.contract, guest: 'frau' });
    for (const broken of [{ kind: 'escort', need: 1, have: 0, gold: 5 }, { kind: 'letter', need: 1, have: 0, gold: 5, toId: 'atlantis' }, { kind: 'mondflug' }, 7, 'x', { kind: 'pirates', need: -2, have: 0, gold: 1 }]) {
      state.players[0]!.contract = broken;
      state.players[0]!.guest = 'affe';
      const other = new Game(calm(), seededRandom(1));
      other.importState(state);
      expect(other.allPlayers()[0]).toMatchObject({ contract: null, guest: '' });
    }
  });
});

describe('Geleitschutz', () => {
  it('bringt das Handelsschiff mit Begleitung ans Ziel, wartet auf den Kapitän, und Räuber kommen', () => {
    const { game, anna } = only('escort');
    game.contracts.take(anna, 0);
    const contract = anna.contract!;
    const shipId = game.youState(anna).contract!.shipId!;
    const ship = (): (typeof game.npcs.list)[number] | undefined => game.npcs.list.find((npc) => npc.id === shipId);
    expect(ship()).toBeDefined();
    // Der Kapitän bleibt zurück: Das Schiff fährt ein Stück und wartet dann.
    // Räuber dürfen es dabei nicht versenken, hier geht es um den Weg.
    run(game, 40, () => {
      const one = ship();
      if (one) one.hp = one.maxHp;
    });
    const waited = { x: ship()!.x, y: ship()!.y };
    run(game, 5);
    expect(Math.hypot(ship()!.x - waited.x, ship()!.y - waited.y)).toBeLessThan(60);
    // Ein Kapitän trifft seinen Schützling nicht aus Versehen.
    expect(game.canDamage(anna.id, 'player', ship()!)).toBe(false);
    // Bleibt er dabei, kommt es an. Der Rumpf hält hier alles aus, es geht um den Weg.
    const gold = anna.gold;
    let raiders = 0;
    const events = run(game, 150, () => {
      const one = ship();
      if (!one) return;
      one.hp = one.maxHp;
      Object.assign(anna, { x: one.x, y: one.y, hp: anna.stats.hull });
      raiders = Math.max(raiders, game.npcs.list.filter((npc) => npc.fleet?.role === 'raider').length);
    });
    expect(raiders).toBeGreaterThan(0);
    expect(toasts(events, anna.id)).toContain('Räuber voraus!');
    expect(anna.contract).toBeNull();
    expect(anna.gold).toBeGreaterThanOrEqual(gold + contract.gold);
    expect(game.npcs.list.filter((npc) => npc.fleet?.group === 'convoy')).toEqual([]);
  });

  it('erreicht von jedem Hafen aus jedes mögliche Ziel', () => {
    const config = calm((c) => {
      for (const one of CONTRACT_KINDS) c.contracts.kinds[one].weight = one === 'escort' ? 1 : 0;
      c.contracts.escort.raiders = 0;
    });
    for (const [index, from] of new Game(config, seededRandom(1)).ports.entries()) {
      const game = new Game(config, seededRandom(index + 20));
      const anna = join(game, 'Anna', from.dock);
      run(game, 1.1);
      expect(game.contracts.take(anna, 0), from.name).toEqual({ ok: true });
      const shipId = game.youState(anna).contract!.shipId!;
      const to = anna.contract!.toId;
      for (let i = 0; i < 200 * game.tickRate && anna.contract; i++) {
        const one = game.npcs.list.find((npc) => npc.id === shipId);
        if (one) Object.assign(anna, { x: one.x, y: one.y });
        game.step();
        game.drainEvents();
      }
      expect(anna.tally.contracts, `${from.name} nach ${to}`).toBe(1);
    }
  });

  it('endet ohne Strafe, wenn das Schiff sinkt', () => {
    const { game, anna } = only('escort');
    game.contracts.take(anna, 0);
    const gold = anna.gold;
    const ship = game.npcs.list.find((npc) => npc.fleet?.group === 'convoy')!;
    game.npcs.kill(ship);
    const events = run(game, 0.1);
    expect(anna).toMatchObject({ contract: null, gold });
    expect(toasts(events, anna.id)).toContain('Die Mannschaft ist gerettet');
  });
});

describe('Große Lieferung', () => {
  it('sammelt von allen und belohnt jeden Helfer gleich', () => {
    const game = new Game(calm(), seededRandom(4));
    const anna = join(game, 'Anna', game.ports[0]!.dock);
    const ben = join(game, 'Ben', game.ports[0]!.dock);
    const papa = join(game, 'Papa', OPEN);
    expect(game.contracts.help(anna, 5)).toEqual({ ok: false, problem: 'noRelief' });
    game.contracts.startRelief();
    const relief = game.contracts.reliefInfo()!;
    expect(relief.need).toBe(36);
    expect(game.ports.find((port) => port.id === relief.portId)?.governor).toBe(true);
    for (const player of [anna, ben]) Object.assign(player, dockOf(game, relief.portId), { cargo: { [relief.goodId]: 30 } });
    expect(game.contracts.help(papa, 5)).toEqual({ ok: false, problem: 'port' });
    expect(game.contracts.help(anna, 10)).toEqual({ ok: true });
    // Übersteht das Speichern.
    const again = new Game(calm(), seededRandom(1));
    again.importState(JSON.parse(JSON.stringify(game.exportState())));
    expect(again.contracts.reliefInfo()).toEqual({ ...relief, have: 10 });
    const gold = [anna.gold, ben.gold, papa.gold];
    game.drainEvents();
    expect(game.contracts.help(ben, 100)).toEqual({ ok: true });
    expect(ben.cargo[relief.goodId]).toBe(4);
    const won = anna.gold - gold[0]!;
    expect(won).toBeGreaterThan(0);
    expect(ben.gold - gold[1]!).toBe(won);
    expect(papa.gold).toBe(gold[2]);
    // Auch der fleißigste Helfer macht keinen Verlust.
    expect(won).toBeGreaterThan(26 * Math.min(...game.ports.map((port) => port.prices[relief.goodId]!.buy)));
    expect(game.contracts.reliefInfo()).toBeNull();
  });

  it('bezahlt die Waren, auch wenn die Zeit nicht reicht', () => {
    const game = new Game(calm((c) => (c.contracts.relief.seconds = 10)), seededRandom(4));
    const anna = join(game, 'Anna', OPEN);
    game.contracts.startRelief();
    const relief = game.contracts.reliefInfo()!;
    Object.assign(anna, dockOf(game, relief.portId), { cargo: { [relief.goodId]: 3 } });
    game.contracts.help(anna, 3);
    const gold = anna.gold;
    run(game, 10.2);
    expect(anna.gold).toBeGreaterThan(gold);
    expect(game.contracts.reliefInfo()).toBeNull();
  });
});

describe('Wettfahrt', () => {
  it('sammelt alle am Start, und wer zuerst ankommt, gewinnt', () => {
    const game = new Game(calm((c) => (c.contracts.race.gatherSeconds = 6)), seededRandom(4));
    const start = game.ports[0]!;
    const [anna, ben, papa] = [join(game, 'Anna', start.dock), join(game, 'Ben', { x: 6400, y: 6400 }), join(game, 'Papa', { x: 6400, y: 6400 })];
    expect(game.contracts.callRace(ben)).toEqual({ ok: false, problem: 'port' });
    expect(game.contracts.callRace(anna)).toEqual({ ok: true });
    expect(game.contracts.callRace(anna)).toEqual({ ok: false, problem: 'raceRunning' });
    expect(game.drainEvents().filter((e) => e.type === 'scene' && e.picture === 'wettrennen')).toHaveLength(3);
    Object.assign(ben, start.dock);
    const events = run(game, 6.2);
    expect(toasts(events, anna.id)).toContain('Los! Wer zuerst');
    const race = game.contracts.raceInfo()!;
    expect(race).toMatchObject({ phase: 'run', racers: [anna.id, ben.id] });
    const gold = [anna.gold, ben.gold, papa.gold];
    for (const player of [papa, ben]) Object.assign(player, dockOf(game, race.toId));
    const end = run(game, 0.2);
    expect(toasts(end, anna.id)).toContain('Ben gewinnt die Wettfahrt');
    Object.assign(anna, dockOf(game, race.toId));
    run(game, 0.2);
    expect([anna.gold - gold[0]!, ben.gold - gold[1]!, papa.gold - gold[2]!]).toEqual([40, 150, 0]);
    expect([anna.tally.races, ben.tally.races]).toEqual([0, 1]);
    expect(game.contracts.raceInfo()).toBeNull();
  });

  it('macht nach jeder Wettfahrt eine Pause, damit niemand die anderen ständig ruft', () => {
    const game = new Game(calm((c) => Object.assign(c.contracts.race, { aloneSeconds: 3, pauseSeconds: 20 })), seededRandom(4));
    const anna = join(game, 'Anna', game.ports[0]!.dock);
    game.contracts.callRace(anna);
    Object.assign(anna, { x: 6400, y: 6400 });
    run(game, 3.2);
    Object.assign(anna, game.ports[0]!.dock);
    expect(game.contracts.callRace(anna)).toEqual({ ok: false, problem: 'racePause' });
    run(game, 20.2);
    expect(game.contracts.callRace(anna)).toEqual({ ok: true });
  });

  it('geht allein gegen die Zeit und fällt aus, wenn am Start niemand ist', () => {
    const game = new Game(calm(), seededRandom(4));
    const anna = join(game, 'Anna', game.ports[0]!.dock);
    game.contracts.callRace(anna);
    run(game, 15.2);
    const race = game.contracts.raceInfo()!;
    expect(race.phase).toBe('run');
    expect(race.seconds).toBeGreaterThan(15);
    expect(race.seconds).toBeLessThan(120);
    const gold = anna.gold;
    run(game, race.seconds + 2);
    Object.assign(anna, dockOf(game, race.toId));
    const events = run(game, 0.2);
    expect(anna.gold).toBe(gold + 40);
    expect(toasts(events, anna.id)).toContain('Trostpreis');
    Object.assign(anna, game.ports[0]!.dock);
    game.contracts.callRace(anna);
    Object.assign(anna, { x: 6400, y: 6400 });
    expect(toasts(run(game, 15.2), anna.id)).toContain('fällt aus');
  });
});

describe('Begegnungen auf See', () => {
  function open(change: (config: Config) => void = () => {}): { game: Game; anna: Player } {
    const config = testConfig();
    change(config);
    const game = new Game(config, seededRandom(5));
    return { game, anna: join(game, 'Anna', OPEN) };
  }

  it('Schiffbrüchige: einer kommt an Bord und geht im nächsten Hafen an Land', () => {
    const { game, anna } = open();
    game.encounters.place('castaway', anna.x + 40, anna.y);
    game.encounters.place('castaway', anna.x - 40, anna.y);
    run(game, 0.1);
    expect(anna.guest).not.toBe('');
    // Nur einer hat Platz, das andere Floß treibt weiter.
    expect(game.encounters.info().filter((one) => one.done)).toHaveLength(1);
    const gold = anna.gold;
    Object.assign(anna, game.ports[0]!.dock);
    const events = run(game, 1.1);
    expect(scenes(events, anna.id)).toEqual(['rettung_frau']);
    expect(anna).toMatchObject({ guest: '', gold: gold + 50 });
    expect(anna.tally.castaways).toBe(1);
  });

  it('Auf dem Floß wechseln sich Frauen und Männer ab, mit passendem Bild im Hafen', () => {
    const { game, anna } = open();
    const pictures: string[] = [];
    for (let i = 0; i < 4; i++) {
      Object.assign(anna, OPEN);
      game.encounters.place('castaway', anna.x + 40, anna.y);
      run(game, 0.1);
      const guest = anna.guest;
      Object.assign(anna, game.ports[0]!.dock);
      const events = run(game, 1.1);
      const [picture] = scenes(events, anna.id);
      expect(picture).toBe(`rettung_${guest}`);
      const text = events.flatMap((e) => (e.type === 'scene' ? [e.text] : [])).join('');
      expect(text).toContain(guest === 'frau' ? 'Die Schiffbrüchige' : 'Der Schiffbrüchige');
      pictures.push(picture!);
    }
    expect(pictures).toEqual(['rettung_frau', 'rettung_mann', 'rettung_frau', 'rettung_mann']);
  });

  it('Delfine begleiten ein Schiff und machen es eine Weile schneller', () => {
    const { game, anna } = open();
    game.encounters.place('dolphins', anna.x + 100, anna.y);
    expect(game.encounters.speedFactor(anna)).toBe(1);
    run(game, 0.1);
    expect(game.encounters.info()[0]).toMatchObject({ kind: 'dolphins', follows: anna.id });
    expect(game.encounters.speedFactor(anna)).toBe(1.25);
    run(game, 5.2);
    expect(game.encounters.info()).toEqual([]);
    expect(game.encounters.speedFactor(anna)).toBe(1);
  });

  it('Der Wal zählt, wenn man ihm mit Abstand zusieht, und taucht ab, wenn man zu nah kommt', () => {
    const { game, anna } = open();
    game.encounters.place('whale', anna.x - 300, anna.y);
    expect(toasts(run(game, 7), anna.id)).toContain('Es ist dein erster Wal.');
    expect(anna.tally.whales).toBe(1);
    const other = open();
    other.game.encounters.place('whale', other.anna.x - 60, other.anna.y);
    expect(toasts(run(other.game, 0.1), other.anna.id)).toContain('Zu nah!');
    run(other.game, 3);
    expect(other.game.encounters.info()).toEqual([]);
    expect(other.anna.tally.whales).toBe(0);
  });

  it('Das Marktschiff verkauft billiger als jeder Hafen, aber nur aus der Nähe und nur seinen Vorrat', () => {
    const { game, anna } = open();
    game.encounters.place('market', anna.x + 100, anna.y);
    const deal = game.encounters.info()[0]!.deal!;
    expect(deal.price).toBeLessThan(Math.min(...game.ports.map((port) => port.prices[deal.goodId]?.buy ?? Infinity)));
    anna.gold = deal.price * 2;
    expect(game.encounters.buy(anna, 5)).toEqual({ ok: true });
    expect(anna.gold).toBe(0);
    expect(anna.cargo).toEqual({ [deal.goodId]: 2 });
    expect(game.encounters.buy(anna, 1)).toEqual({ ok: false, problem: 'gold' });
    anna.gold = 10_000;
    Object.assign(anna, { x: anna.x - 200 });
    expect(game.encounters.buy(anna, 1)).toEqual({ ok: false, problem: 'marketGone' });
    Object.assign(anna, OPEN);
    expect(game.encounters.buy(anna, 99)).toEqual({ ok: true });
    expect(anna.cargo).toEqual({ [deal.goodId]: 6 });
    // Ausverkauft: Es segelt weiter.
    run(game, 0.1);
    expect(game.encounters.info()).toEqual([]);
  });

  it('Das Geisterschiff lässt nur dem etwas zurück, der ihm folgt', () => {
    const config = calm();
    const loot = (follow: boolean): number => {
      const game = new Game(config, seededRandom(9));
      const at = { x: 100 * 64, y: 105 * 64 };
      const anna = join(game, 'Anna', at);
      game.encounters.place('ghost', at.x + 300, at.y);
      const first = { ...game.encounters.info()[0]! };
      run(game, 20, () => {
        const ghost = game.encounters.info()[0];
        if (follow && ghost) Object.assign(anna, { x: ghost.x - 200, y: ghost.y });
      });
      const ghost = game.encounters.info()[0]!;
      expect(Math.hypot(ghost.x - first.x, ghost.y - first.y)).toBeGreaterThan(600);
      expect(game.canDamage(anna.id, 'player', anna)).toBe(false);
      let left = 0;
      run(game, 30, () => {
        const now = game.encounters.info()[0];
        if (follow && now) Object.assign(anna, { x: now.x - 200, y: now.y });
        left = Math.max(left, game.sea.info().length);
      });
      return left;
    };
    expect(loot(true)).toBe(4);
    expect(loot(false)).toBe(0);
  });

  it('kommen von selbst zu fahrenden Kapitänen, nie zweimal hintereinander dasselbe', () => {
    const config = calm((c) => (c.events.encounters.everySeconds = 5));
    for (const kind of ['castaway', 'dolphins', 'whale', 'market', 'ghost'] as const) config.events.encounters.staySeconds[kind] = 1;
    const game = new Game(config, seededRandom(3));
    const anna = join(game, 'Anna', game.ports[0]!.dock);
    run(game, 12);
    expect(game.encounters.info()).toEqual([]);
    const order: string[] = [];
    let last = 0;
    run(game, 120, () => {
      Object.assign(anna, { x: 100 * 64, y: 105 * 64, speed: 100, sails: 2, guest: '' });
      const one = game.encounters.info()[0];
      if (one && one.id !== last) {
        last = one.id;
        order.push(one.kind);
      }
    });
    expect(new Set(order).size).toBe(5);
    order.forEach((kind, i) => expect(kind).not.toBe(order[i - 1]));
  });
});

describe('Wetter', () => {
  it('Flaute bremst alle, Sturm hilft mit dem Wind und bremst dagegen, dann ist es vorbei', () => {
    const game = new Game(testConfig(), seededRandom(5));
    const anna = join(game, 'Anna', OPEN);
    game.encounters.setWeather('calm');
    expect(game.encounters.speedFactor(anna)).toBe(0.5);
    game.drainEvents();
    game.encounters.setWeather('storm');
    anna.heading = game.wind.toward;
    expect(game.encounters.speedFactor(anna)).toBeCloseTo(1.3);
    anna.heading = game.wind.toward + Math.PI;
    expect(game.encounters.speedFactor(anna)).toBeCloseTo(0.6);
    game.encounters.setWeather('');
    expect(game.encounters.speedFactor(anna)).toBe(1);
  });

  it('kommt nicht bei abgeschalteten Gefahren und nicht während einer Wettfahrt', () => {
    const count = (prepare: (game: Game, anna: Player) => void): number => {
      const game = new Game(calm((c) => (c.events.weather.everySeconds = 3)), seededRandom(5));
      const anna = join(game, 'Anna', game.ports[0]!.dock);
      prepare(game, anna);
      let seen = 0;
      run(game, 12, () => {
        Object.assign(anna, { x: 100 * 64, y: 105 * 64 });
        if (game.encounters.weather !== '') seen++;
      });
      return seen;
    };
    expect(count(() => {})).toBeGreaterThan(0);
    expect(count((game) => game.setSetting('hazards', 0))).toBe(0);
    expect(count((game, anna) => game.contracts.callRace(anna))).toBe(0);
  });
});
