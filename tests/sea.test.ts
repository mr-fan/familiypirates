// Ereignisse auf See: Treibgut, Strudel, Krake.

import { describe, expect, it } from 'vitest';
import type { Config } from '../server/src/config.ts';
import { Game, type GameEvent, type Player } from '../server/src/game.ts';
import { realConfig, seededRandom, testConfig } from './helpers.ts';

/** Mitten im offenen Wasser der Testkarte, weit weg von Hafen und Buchten. */
const OPEN = { x: 900, y: 1000 };

function setup(change: (config: Config) => void = () => {}, seed = 5): { game: Game; anna: Player } {
  const config = testConfig();
  change(config);
  const game = new Game(config, seededRandom(seed));
  return { game, anna: join(game, 'Anna', OPEN.x, OPEN.y) };
}

function join(game: Game, name: string, x: number, y: number): Player {
  const result = game.join(name);
  if (!result.ok) throw new Error('Anmeldung abgelehnt');
  Object.assign(result.player, { x, y, heading: 0, protectedFor: 0 });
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

const toasts = (events: GameEvent[], id: number): string[] => events.flatMap((e) => (e.type === 'toast' && e.playerId === id ? [e.text] : []));

describe('Treibgut', () => {
  it('wird eingesammelt, wer darüberfährt bekommt Gold oder Waren', () => {
    const { game, anna } = setup();
    game.sea.place('barrel', anna.x + 30, anna.y);
    const gold = anna.gold;
    const events = run(game, 0.1);
    expect(anna.gold).toBe(gold + 20);
    expect(anna.deeds.loot).toBe(20);
    expect(game.sea.info()).toEqual([]);
    expect(toasts(events, anna.id)).toEqual(['Fass aus dem Meer gefischt: 20 Gold!']);
    expect(events).toContainEqual({ type: 'sea' });
    game.sea.place('crate', anna.x, anna.y);
    run(game, 0.1);
    expect(Object.values(anna.cargo)).toEqual([2]);
    expect(anna.gold).toBe(gold + 20);
  });

  it('bringt doppelt so viel, wenn Haie darum kreisen', () => {
    const { game, anna } = setup();
    expect(game.sea.place('barrel', anna.x, anna.y, { rich: true })).toMatchObject({ rich: true });
    const gold = anna.gold;
    run(game, 0.1);
    expect(anna.gold).toBe(gold + 40);
    expect(anna.hp).toBe(anna.stats.hull);
  });

  it('macht aus einer Kiste Gold, wenn an Bord kein Platz mehr ist, und lädt nie zu viel', () => {
    const { game, anna } = setup();
    const capacity = game.cargoCapacity(anna);
    anna.cargo = { holz: capacity - 1 };
    game.sea.place('crate', anna.x, anna.y);
    run(game, 0.1);
    expect(game.cargoUsed(anna)).toBe(capacity);
    const gold = anna.gold;
    game.sea.place('crate', anna.x, anna.y);
    run(game, 0.1);
    expect(game.cargoUsed(anna)).toBe(capacity);
    expect(anna.gold).toBe(gold + 20);
  });

  it('taucht rund um fahrende Kapitäne auf, nicht im Hafen, und nie mehr als eingestellt', () => {
    const config = realConfig();
    Object.assign(config.events.sea.flotsam, { perCaptain: 3, everySeconds: 2 });
    config.events.sea.whirlpool.everySeconds = 0;
    config.events.sea.kraken.everySeconds = 0;
    const game = new Game(config, seededRandom(4));
    const start = game.ports[0]!.dock;
    const anna = join(game, 'Anna', start.x, start.y);
    run(game, 15);
    expect(game.sea.info()).toEqual([]);
    // Ein Platz weit draußen, das Schiff bleibt dort in Fahrt.
    const far = { x: 100 * 64, y: 105 * 64 };
    run(game, 30, () => Object.assign(anna, { ...far, speed: 100, sails: 2 }));
    const things = game.sea.info();
    expect(things).toHaveLength(3);
    for (const thing of things) {
      expect(['crate', 'barrel']).toContain(thing.kind);
      expect(game.world.isLandAt(thing.x, thing.y)).toBe(false);
      expect(Math.hypot(thing.x - far.x, thing.y - far.y)).toBeGreaterThan(700);
    }
    // Ohne einen Kapitän in der Nähe räumt das Meer auf.
    Object.assign(anna, game.ports.find((port) => port.id === 'bridgetown')!.dock);
    run(game, 0.2);
    expect(game.sea.info()).toEqual([]);
  });
});

describe('Strudel', () => {
  it('zieht ein Schiff an, schleudert es hinaus und lässt es dann in Ruhe', () => {
    const { game, anna } = setup();
    const pool = game.sea.place('whirlpool', anna.x + 150, anna.y);
    const from = (): number => Math.hypot(anna.x - pool.x, anna.y - pool.y);
    run(game, 0.5);
    expect(from()).toBeLessThan(150);
    let nearest = Infinity;
    const events = run(game, 12, () => (nearest = Math.min(nearest, from())));
    expect(nearest).toBeLessThan(60);
    expect(from()).toBeGreaterThan(200);
    expect(anna.hp).toBe(anna.stats.hull - 10);
    expect(toasts(events, anna.id).filter((t) => t.includes('ausgespuckt'))).toHaveLength(1);
  });

  it('lässt ein Schiff mit vollen Segeln entkommen', () => {
    const { game, anna } = setup();
    // Die Probe mit den echten Werten und dem langsamsten Spielerschiff.
    const real = realConfig();
    const { pull, swirl } = real.events.sea.whirlpool;
    const slowest = Math.min(...Object.values(real.ships).filter((ship) => ship.price !== null).map((ship) => ship.maxSpeed));
    expect(Math.max(pull, swirl)).toBeLessThan(slowest * 0.75);
    const pool = game.sea.place('whirlpool', anna.x - 60, anna.y);
    game.setInput(anna.id, 0, 2);
    anna.speed = anna.stats.maxSpeed;
    run(game, 4);
    expect(Math.hypot(anna.x - pool.x, anna.y - pool.y)).toBeGreaterThan(200);
    expect(anna.hp).toBe(anna.stats.hull);
  });

  it('versenkt nie ein Schiff und schadet im Schonmodus weniger', () => {
    const { game, anna } = setup();
    anna.hp = anna.stats.hull * 0.32;
    game.sea.place('whirlpool', anna.x, anna.y);
    run(game, 0.1);
    expect(anna.hp).toBeCloseTo(anna.stats.hull * 0.3);
    const other = setup();
    other.game.setGentle(other.anna.id, true);
    other.game.sea.place('whirlpool', other.anna.x, other.anna.y);
    run(other.game, 0.1);
    expect(other.anna.hp).toBe(other.anna.stats.hull - 5);
  });
});

describe('Krake', () => {
  it('hält ein Schiff fest, bis sie genug Treffer hat, und alle Helfer bekommen gleich viel', () => {
    const { game, anna } = setup();
    const ben = join(game, 'Ben', anna.x + 88, anna.y + 230);
    game.sea.place('kraken', anna.x, anna.y + 90, { targetId: anna.id });
    run(game, 1.5);
    expect(game.sea.info()[0]).toMatchObject({ kind: 'kraken', holds: 0 }); // sie taucht erst auf
    game.setInput(anna.id, 0, 2);
    const events = run(game, 1.5);
    expect(game.sea.info()[0]).toMatchObject({ holds: anna.id });
    expect(anna.speed).toBeLessThanOrEqual(10);
    expect(toasts(events, anna.id).join()).toContain('Eine Krake hält dein Schiff fest!');
    expect(toasts(events, ben.id).join()).toContain('Eine Krake hält das Schiff von Anna fest');
    // Beide feuern: Anna auf der Seite der Krake, Ben von unten her.
    const kraken = game.sea.info()[0]!;
    Object.assign(ben, { x: kraken.x, y: kraken.y + 150, heading: 0 });
    const gold = [anna.gold, ben.gold];
    const fight = run(game, 8, () => {
      if (game.sea.info().length === 0) return;
      game.firePlayer(ben.id, 'left');
      game.firePlayer(anna.id, 'both');
    });
    expect(game.sea.info()).toEqual([]);
    expect([anna.gold, ben.gold]).toEqual([gold[0]! + 100, gold[1]! + 100]);
    expect(toasts(fight, ben.id).join()).toContain('Gemeinsam habt ihr die Krake vertrieben');
    expect(ben.hp).toBe(ben.stats.hull);
    // Anna kommt wieder voran (weg vom Rand der kleinen Testkarte).
    Object.assign(anna, { x: 400, y: OPEN.y });
    run(game, 1);
    expect(anna.speed).toBeGreaterThan(20);
  });

  it('lässt von selbst los und versenkt nie ein Schiff', () => {
    const { game, anna } = setup();
    anna.hp = anna.stats.hull * 0.4;
    game.sea.place('kraken', anna.x + 80, anna.y, { targetId: anna.id });
    const events = run(game, 14);
    expect(game.sea.info()).toEqual([]);
    expect(anna.sunkFor).toBe(0);
    expect(anna.hp).toBeCloseTo(anna.stats.hull * 0.3);
    expect(toasts(events, anna.id).at(-1)).toContain('Dein Schiff ist wieder frei');
  });

  it('kommt nicht zu Kapitänen im Schonmodus und nicht bei abgeschalteten Gefahren', () => {
    const krakens = (prepare: (game: Game, anna: Player) => void): number => {
      const config = realConfig();
      Object.assign(config.events.sea.kraken, { everySeconds: 2 });
      config.events.sea.flotsam.perCaptain = 0;
      config.events.sea.whirlpool.everySeconds = 0;
      const game = new Game(config, seededRandom(8));
      const anna = join(game, 'Anna', 0, 0);
      prepare(game, anna);
      let seen = 0;
      run(game, 20, () => {
        Object.assign(anna, { x: 100 * 64, y: 105 * 64, speed: 100, sails: 2 });
        if (game.sea.info().length > 0) seen++;
      });
      return seen;
    };
    expect(krakens(() => {})).toBeGreaterThan(0);
    expect(krakens((game, anna) => game.setGentle(anna.id, true))).toBe(0);
    expect(krakens((game) => game.setSetting('hazards', 0))).toBe(0);
  });

  it('verschwindet, wenn ihr Opfer das Spiel verlässt oder der Spielleiter die Gefahren abschaltet', () => {
    const { game, anna } = setup();
    game.sea.place('kraken', anna.x + 80, anna.y, { targetId: anna.id });
    run(game, 3);
    expect(game.sea.info()[0]).toMatchObject({ holds: anna.id });
    game.leave(anna.id);
    run(game, 0.1);
    expect(game.sea.info()).toEqual([]);
    const other = setup();
    other.game.sea.place('kraken', other.anna.x + 80, other.anna.y, { targetId: other.anna.id });
    other.game.sea.place('whirlpool', other.anna.x + 190, other.anna.y + 190);
    other.game.setSetting('hazards', 0);
    run(other.game, 0.1);
    expect(other.game.sea.info()).toEqual([]);
  });
});

describe('Regler für die Gefahren auf See', () => {
  it('bekommt bei einem älteren Spielstand den Wert der Stufe, die dort gewählt war', () => {
    const { game } = setup();
    game.setSetting('level', 'leicht');
    const state = JSON.parse(JSON.stringify(game.exportState())) as { settings: Record<string, unknown> };
    delete state.settings.hazards;
    const again = new Game(testConfig(), seededRandom(1));
    again.importState(state);
    expect(again.settingsInfo()).toMatchObject({ level: 'leicht', hazards: 0.5 });
  });
});
