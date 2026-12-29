// Was gutes Ansehen bringt: bessere Preise, Hilfe der Patrouillen und Neuigkeiten vom Gouverneur.

import { describe, expect, it } from 'vitest';
import type { Config, NpcDef } from '../server/src/config.ts';
import { Game, type GameEvent, type Player } from '../server/src/game.ts';
import type { Npc } from '../server/src/npc.ts';
import { friendPrice } from '../shared/prices.ts';
import type { PortInfo } from '../shared/protocol.ts';
import { realConfig, seededRandom, testConfig } from './helpers.ts';

function join(game: Game, name: string, x: number, y: number): Player {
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

const texts = (events: GameEvent[]): string[] => events.flatMap((event) => (event.type === 'toast' || event.type === 'toastAll' ? [event.text] : []));

/** Die echte Karte ohne Computerschiffe, ohne Schatzsuche und ohne Angebote. */
function calm(change: (config: Config) => void = () => {}): Game {
  const config = realConfig();
  config.npcs = {};
  config.events.demand.most = 0;
  config.events.bargain.most = 0;
  config.events.hunt.pauseSeconds = 86400;
  config.events.fleet.firstAfterSeconds = 86400;
  change(config);
  return new Game(config, seededRandom(5));
}

const portOf = (game: Game, id: string): PortInfo => game.ports.find((port) => port.id === id) as PortInfo;

describe('Bessere Preise für geachtete Kapitäne', () => {
  it('sind nie schlechter als für Fremde, und im selben Hafen macht man daraus kein Gold', () => {
    for (const port of calm().ports) {
      for (const [good, price] of Object.entries(port.prices)) {
        const mine = friendPrice(price, 10, null);
        const where = `${port.name}, ${good}`;
        expect(mine.buy, where).toBeLessThanOrEqual(price.buy);
        expect(mine.sell, where).toBeGreaterThanOrEqual(price.sell);
        expect(mine.sell, where).toBeLessThanOrEqual(mine.buy);
        expect(mine.buy < price.buy || mine.sell > price.sell, `${where}: kein Vorteil`).toBe(true);
      }
    }
    // Gesuchtes bringt noch mehr, Billiges wird noch billiger.
    expect(friendPrice({ buy: 40, sell: 40 }, 10, 'wanted')).toEqual({ buy: 44, sell: 44 });
    expect(friendPrice({ buy: 20, sell: 20 }, 10, 'cheap')).toEqual({ buy: 18, sell: 18 });
  });

  it('gelten ab +30, nur bei dieser Nation und nur für diesen Kapitän', () => {
    const game = calm();
    const port = portOf(game, 'port_royal');
    const anna = join(game, 'Anna', port.dock.x, port.dock.y);
    const ben = join(game, 'Ben', port.dock.x, port.dock.y);
    anna.gold = ben.gold = 1000;
    anna.reputation.england = 29;
    expect(game.trade(anna.id, port.id, 'kanonen', 'buy', 1)).toMatchObject({ gold: -60 });
    anna.reputation.england = 30;
    expect(game.trade(anna.id, port.id, 'kanonen', 'buy', 1)).toMatchObject({ gold: -55 });
    expect(game.trade(ben.id, port.id, 'kanonen', 'buy', 1)).toMatchObject({ gold: -60 });
    anna.reputation = { england: 0, spanien: 100, frankreich: 0, holland: 0 };
    expect(game.trade(anna.id, port.id, 'kanonen', 'buy', 1)).toMatchObject({ gold: -60 });
  });

  it('meldet einmal für alle Nationen zusammen, wenn man geachtet ist, und auch das Ende', () => {
    const game = calm();
    const anna = join(game, 'Anna', portOf(game, 'nassau').dock.x, portOf(game, 'nassau').dock.y);
    game.drainEvents();
    anna.reputation = { england: 28, spanien: 28, frankreich: 0, holland: 29 };
    for (const nation of ['england', 'spanien', 'frankreich', 'holland'] as const) game.diplomacy.change(anna, nation, 3);
    const told = texts(run(game, 0.2)).filter((text) => text.includes('geachtet'));
    expect(told).toHaveLength(1);
    expect(told[0]).toContain('England, Spanien und Holland');
    expect(texts(run(game, 1)).some((text) => text.includes('geachtet'))).toBe(false);
    game.diplomacy.change(anna, 'england', -12);
    expect(texts(run(game, 0.2)).join()).toContain('In England bist du nicht mehr geachtet');
  });
});

describe('Neuigkeiten beim Gouverneur', () => {
  function atPort(change: (config: Config) => void = () => {}): { game: Game; anna: Player } {
    const game = calm(change);
    const port = portOf(game, 'havanna');
    const anna = join(game, 'Anna', port.dock.x, port.dock.y);
    anna.reputation.spanien = 30;
    return { game, anna };
  }
  const soon = (config: Config): void => void Object.assign(config.events.demand, { most: 1, pauseSeconds: 120, seconds: 300 });

  it('verraten, was bald gesucht wird, und es kommt dann auch so', () => {
    const { game, anna } = atPort(soon);
    run(game, 1);
    expect(game.youState(anna).news.ready).toEqual(['spanien']);
    expect(game.quests.info().rumours).toEqual([]);
    expect(game.diplomacy.askNews(anna)).toEqual({ ok: true });
    const { text, ready } = game.youState(anna).news;
    expect(text).toContain('Der Gouverneur in Havanna verrät dir');
    expect(text).toContain('In etwa 2 Minuten sucht');
    expect(ready).toEqual([]);
    // Steht auch im Logbuch.
    expect(texts(game.drainEvents())).toContain(text);
    // Zweimal hintereinander gibt es nichts.
    expect(game.diplomacy.askNews(anna)).toEqual({ ok: false, problem: 'noNews' });

    // Nach einer Minute stimmt "in 2 Minuten" nicht mehr: Dann steht es nur noch im Logbuch.
    run(game, 55);
    expect(game.youState(anna).news.text).toBe(text);
    run(game, 6);
    expect(game.youState(anna).news.text).toBe('');

    run(game, 60);
    const offer = game.quests.info().market[0];
    if (!offer) throw new Error('kein Angebot');
    expect(text).toContain(portOf(game, offer.portId).name);
    expect(text).toContain(String(offer.sell));
  });

  it('gibt es nach einer Weile wieder, und der Kapitän erfährt es', () => {
    const { game, anna } = atPort((config) => {
      soon(config);
      config.diplomacy.respect.newsSeconds = 5;
    });
    run(game, 1);
    game.diplomacy.askNews(anna);
    run(game, 4);
    expect(game.youState(anna).news.ready).toEqual([]);
    const events = run(game, 1.5);
    expect(game.youState(anna).news.ready).toEqual(['spanien']);
    expect(events.some((event) => event.type === 'you' && event.playerId === anna.id)).toBe(true);
  });

  it('sind nur für geachtete Kapitäne, die beim Gouverneur sind', () => {
    const { game, anna } = atPort(soon);
    run(game, 1);
    anna.reputation.spanien = 29;
    expect(game.diplomacy.askNews(anna)).toEqual({ ok: false, problem: 'respect' });
    anna.reputation.spanien = 30;
    const nassau = portOf(game, 'nassau');
    Object.assign(anna, { x: nassau.dock.x, y: nassau.dock.y });
    expect(game.diplomacy.askNews(anna)).toEqual({ ok: false, problem: 'noGovernor' });
  });

  it('kosten nichts, wenn der Gouverneur nichts weiß', () => {
    const { game, anna } = atPort();
    run(game, 1);
    expect(game.diplomacy.askNews(anna)).toEqual({ ok: false, problem: 'noNews' });
    expect(game.youState(anna).news.ready).toEqual(['spanien']);
  });

  it('kündigen die Schatzflotte an', () => {
    const { game, anna } = atPort((config) => void (config.events.fleet.firstAfterSeconds = 240));
    run(game, 1);
    expect(game.diplomacy.askNews(anna)).toEqual({ ok: true });
    expect(anna.newsText).toMatch(/In etwa 4 Minuten sticht die Schatzflotte in See, .*Cartagena/);
  });

  it('sind manchmal ein Kartenteil, und in der Taverne kostet es die Hälfte', () => {
    const { game, anna } = atPort((config) => {
      config.events.hunt.pauseSeconds = 1;
      config.diplomacy.respect.pieceChance = 1;
    });
    run(game, 1.5);
    expect(game.diplomacy.askNews(anna)).toEqual({ ok: true });
    expect(game.quests.mapState(anna).hints.filter((hint) => hint !== '')).toHaveLength(1);

    const second = calm((config) => void (config.events.hunt.pauseSeconds = 1));
    run(second, 1.5);
    const place = second.quests.info().hunt?.pieces.find((piece) => piece.where === 'tavern')?.portId ?? '';
    const port = portOf(second, place);
    const ben = join(second, 'Ben', port.dock.x, port.dock.y);
    ben.reputation[port.flag] = 30;
    ben.gold = 30;
    expect(second.quests.info()).toMatchObject({ piecePrice: 60, friendPiecePrice: 30 });
    expect(second.quests.buyPiece(ben)).toEqual({ ok: true });
    expect(ben.gold).toBe(0);
  });

  it('merken sich die Wartezeit im Spielstand, und alte Spielstände laden ohne', () => {
    const { game, anna } = atPort(soon);
    run(game, 1);
    game.diplomacy.askNews(anna);
    const state = JSON.parse(JSON.stringify(game.exportState())) as { players: Record<string, unknown>[] };
    const load = (raw: unknown): Player => {
      const next = calm(soon);
      next.importState(raw);
      return next.allPlayers()[0] as Player;
    };
    expect(load(state).newsIn.spanien).toBeCloseTo(480, 0);
    for (const player of state.players) delete player.newsIn;
    expect(load(state).newsIn).toEqual({ england: 0, spanien: 0, frankreich: 0, holland: 0 });
    for (const player of state.players) player.newsIn = { spanien: 'viel', england: -5, holland: 1e9 };
    expect(load(state).newsIn).toEqual({ england: 0, spanien: 0, frankreich: 0, holland: 480 });
  });
});

describe('Hilfe der Patrouillen', () => {
  const OPEN = { x: 300, y: 1050 };
  const def = (behavior: NpcDef['behavior'], name: string): NpcDef => ({ name, behavior, ship: 'test', count: 1, sightRange: 600, respawnSeconds: 999, lootGold: [10, 10], lootCargo: [0, 0] });

  function setup(reputation: number): { game: Game; anna: Player; patrol: Npc; pirate: Npc } {
    const config = testConfig();
    config.npcs = { wache: def('patrol', 'Patrouille'), pirat: def('pirate', 'Pirat') };
    const game = new Game(config, seededRandom(12));
    const anna = join(game, 'Anna', OPEN.x, OPEN.y);
    anna.reputation.england = reputation;
    const npc = (kind: string): Npc => game.npcs.list.find((one) => one.kind === kind) as Npc;
    const patrol = npc('patrol');
    const pirate = npc('pirate');
    Object.assign(patrol, { alive: true, hp: 100, x: OPEN.x + 550, y: OPEN.y, heading: 0, nation: 'england' });
    Object.assign(pirate, { alive: true, hp: 100, x: OPEN.x + 200, y: OPEN.y });
    game.drainEvents();
    return { game, anna, patrol, pirate };
  }

  it('kommt, wenn ein Pirat einem geachteten Kapitän zu nahe kommt', () => {
    const { game, anna, patrol, pirate } = setup(30);
    expect(game.diplomacy.friendInNeed('england', pirate)).toBe(anna);
    // Anna fährt ein Stück weiter weg, bleibt aber in Reichweite: Der Pirat nimmt sich die Patrouille vor.
    Object.assign(anna, { x: OPEN.x - 250 });
    const events: GameEvent[] = [];
    let helped = false;
    for (let second = 0; second < 12; second++) {
      events.push(...run(game, 1));
      helped ||= patrol.helps === pirate.id;
    }
    expect(helped).toBe(true);
    expect(pirate.hp).toBeLessThan(100);
    expect(patrol.hp).toBeLessThan(100);
    expect(patrol.grudges.has(anna.id)).toBe(false);
    // Eine Meldung, nicht bei jedem Schritt eine.
    expect(texts(events).filter((text) => text.includes('eilt dir gegen den Piraten zu Hilfe'))).toEqual(['Eine Patrouille aus England eilt dir gegen den Piraten zu Hilfe!']);
  });

  it('bleibt aus, wenn der Kapitän dort nicht geachtet ist oder der Pirat weit weg ist', () => {
    const { game, pirate, anna } = setup(29);
    expect(game.diplomacy.friendInNeed('england', pirate)).toBeUndefined();
    expect(texts(run(game, 3)).some((text) => text.includes('zu Hilfe'))).toBe(false);
    anna.reputation.england = 30;
    anna.reputation.spanien = 0;
    expect(game.diplomacy.friendInNeed('spanien', pirate)).toBeUndefined();
    Object.assign(pirate, { x: anna.x + 501, y: anna.y });
    expect(game.diplomacy.friendInNeed('england', pirate)).toBeUndefined();
  });
});
