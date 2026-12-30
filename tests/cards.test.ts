import { describe, expect, it } from 'vitest';
import type { Config } from '../server/src/config.ts';
import { Game, type GameEvent, type Player } from '../server/src/game.ts';
import { CARD_MOTIFS, type CardTable } from '../shared/protocol.ts';
import { seededRandom, testConfig } from './helpers.ts';

/** Das Hafenbecken der Testkarte. */
const PORT = { x: 224, y: 672 };

function setup(names: string[], seed = 3, change: (config: Config) => void = () => {}): { game: Game; players: Player[] } {
  const config = testConfig();
  change(config);
  const game = new Game(config, seededRandom(seed));
  const players = names.map((name) => {
    const result = game.join(name);
    if (!result.ok) throw new Error(result.code);
    return Object.assign(result.player, PORT);
  });
  game.drainEvents();
  return { game, players };
}

function table(game: Game, player: Player): CardTable {
  const found = game.cards.current(player);
  if (!found) throw new Error(`${player.name} sitzt an keinem Tisch`);
  return found;
}

function step(game: Game, seconds: number): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds * game.tickRate); i++) {
    game.step();
    events.push(...game.drainEvents());
  }
  return events;
}

/** Spielt die Runde zu Ende. Kapitäne ziehen sofort die erste Karte. Ruft nach jedem Schritt look auf. */
function playOut(game: Game, players: Player[], look: (tables: CardTable[]) => void = () => {}): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < 20_000; i++) {
    const seen = players.map((player) => table(game, player));
    look(seen);
    if (seen.every((one) => one.phase === 'over')) return events;
    for (const [index, one] of seen.entries()) if (one.choosing && one.drawer === one.me) game.cards.act(players[index] as Player, { action: 'draw', index: 0 });
    game.step();
    events.push(...game.drainEvents());
  }
  throw new Error('Die Runde endet nicht');
}

describe('Schwarzer Pirat', () => {
  it('wird nur im Hafen gespielt, und nur um Einsätze, die man bezahlen kann', () => {
    const { game, players } = setup(['Anna']);
    const [anna] = players as [Player];
    Object.assign(anna, { x: 300, y: 1050 });
    expect(game.cards.act(anna, { action: 'sit', stake: 0 })).toEqual({ ok: false, problem: 'port' });
    Object.assign(anna, PORT, { gold: 7 });
    expect(game.cards.act(anna, { action: 'sit', stake: 10 })).toEqual({ ok: false, problem: 'gold' });
    expect(game.cards.act(anna, { action: 'sit', stake: 7 })).toEqual({ ok: false, problem: 'stake' });
    expect(game.cards.act(anna, { action: 'start' })).toEqual({ ok: false, problem: 'none' });
    expect(game.cards.act(anna, { action: 'sit', stake: 5 })).toEqual({ ok: true });
    expect(table(game, anna)).toMatchObject({ phase: 'waiting', stake: 5, host: true, me: 0 });
  });

  it('gibt 21 Karten ohne Paare auf der Hand und besetzt freie Stühle mit Gästen', () => {
    for (let seed = 1; seed < 40; seed++) {
      const { game, players } = setup(['Anna', 'Ben'], seed);
      for (const player of players) game.cards.act(player, { action: 'sit', stake: 0 });
      game.cards.act(players[0] as Player, { action: 'start' });
      const seen = players.map((player) => table(game, player));
      expect(seen[0]?.seats.filter((seat) => seat.guest)).toHaveLength(2);
      expect(new Set(seen[0]?.seats.map((seat) => seat.name)).size).toBe(4);
      for (const one of seen) {
        expect(new Set(one.hand).size).toBe(one.hand.length);
        expect(one.hand.length).toBeGreaterThanOrEqual(2);
      }
      // Alles, was noch auf den Händen ist, geht paarweise auf, bis auf den Piraten.
      expect((seen[0]?.seats.reduce((sum, seat) => sum + seat.cards, 0) ?? 0) % 2).toBe(1);
    }
  });

  it('endet immer mit dem Piraten beim Verlierer, und der Einsatz wechselt nur zwischen zweien', () => {
    const results = { won: 0, lost: 0, even: 0 };
    for (let seed = 1; seed < 60; seed++) {
      const { game, players } = setup(['Anna', 'Ben'], seed);
      const [anna, ben] = players as [Player, Player];
      const gold = [anna.gold, ben.gold];
      for (const player of players) game.cards.act(player, { action: 'sit', stake: 10 });
      game.cards.act(anna, { action: 'start' });
      playOut(game, players);
      const end = table(game, anna);
      const loser = end.seats[end.loser];
      expect(loser).toMatchObject({ cards: 1, place: 0, soot: true });
      if (end.loser === end.me) expect(end.hand).toEqual(['pirat']);
      expect(end.seats[end.winner]?.place).toBe(1);
      expect(end.seats.map((seat) => seat.place).sort()).toEqual([0, 1, 2, 3]);
      players.forEach((player, index) => {
        const change = player.gold - (gold[index] ?? 0);
        const seat = table(game, player).me;
        expect(change).toBe(seat === end.winner ? 10 : seat === end.loser ? -10 : 0);
        results[change > 0 ? 'won' : change < 0 ? 'lost' : 'even']++;
      });
    }
    // Weder Goldquelle noch Goldgrab.
    expect(results.won).toBeGreaterThan(12);
    expect(results.lost).toBeGreaterThan(12);
    expect(results.even).toBeGreaterThan(40);
  });

  it('verrät niemandem fremde Karten', () => {
    const { game, players } = setup(['Anna', 'Ben'], 8);
    for (const player of players) game.cards.act(player, { action: 'sit', stake: 0 });
    game.cards.act(players[0] as Player, { action: 'start' });
    let secrets = 0;
    playOut(game, players, (tables) => {
      for (const one of tables) {
        const { drawn } = one;
        for (const seat of one.seats) expect(Object.keys(seat)).not.toContain('hand');
        if (!drawn || drawn.pair || drawn.to === one.me || drawn.from === one.me) continue;
        expect(drawn.card).toBeNull();
        secrets++;
      }
    });
    expect(secrets).toBeGreaterThan(0);
  });

  it('lässt nur ziehen, wer dran ist, und legt ein Paar gleich ab', () => {
    const { game, players } = setup(['Anna', 'Ben'], 4);
    const [anna, ben] = players as [Player, Player];
    for (const player of players) game.cards.act(player, { action: 'sit', stake: 0 });
    game.cards.act(anna, { action: 'start' });
    let pairs = 0;
    for (let i = 0; i < 3000 && table(game, anna).phase === 'playing'; i++) {
      const before = [table(game, anna), table(game, ben)] as const;
      for (const [index, player] of [anna, ben].entries()) {
        const one = before[index] as CardTable;
        game.cards.act(player, { action: 'draw', index: 0 });
        const after = table(game, player);
        if (one.choosing && one.drawer === one.me) {
          expect(after.choosing).toBe(false);
          expect(after.drawn?.to).toBe(one.me);
          if (after.drawn?.pair) {
            pairs++;
            expect(after.hand).toHaveLength(one.hand.length - 1);
            expect(CARD_MOTIFS).toContain(after.drawn.pair);
          } else expect(after.hand).toHaveLength(one.hand.length + 1);
        } else expect(after.hand).toEqual(one.hand);
      }
      step(game, 0.5);
    }
    expect(pairs).toBeGreaterThan(0);
  });

  it('spielt für einen Kapitän weiter, der aufsteht, und rechnet trotzdem ab', () => {
    let paid = 0;
    for (let seed = 1; seed < 40; seed++) {
      const { game, players } = setup(['Anna'], seed);
      const [anna] = players as [Player];
      const gold = anna.gold;
      game.cards.act(anna, { action: 'sit', stake: 20 });
      game.cards.act(anna, { action: 'start' });
      game.drainEvents();
      game.cards.act(anna, { action: 'leave' });
      const events = game.drainEvents();
      expect(game.cards.current(anna)).toBeNull();
      expect(game.cards.info()).toEqual([]);
      expect(events.some((e) => e.type === 'cardTable' && e.table === null)).toBe(true);
      expect(events.some((e) => e.type === 'toast' && e.text.startsWith('Schwarzer Pirat'))).toBe(true);
      expect([-20, 0, 20]).toContain(anna.gold - gold);
      if (anna.gold !== gold) paid++;
    }
    expect(paid).toBeGreaterThan(5);
  });

  it('lässt die anderen weiterspielen, und wer zurückkommt, bekommt seinen Platz wieder', () => {
    const { game, players } = setup(['Anna', 'Ben'], 6);
    const [anna, ben] = players as [Player, Player];
    for (const player of players) game.cards.act(player, { action: 'sit', stake: 5 });
    game.cards.act(anna, { action: 'start' });
    game.leave(ben.id);
    expect(table(game, anna).seats.some((seat) => seat.name === 'Ben' && seat.away)).toBe(true);
    step(game, 1);
    game.join('Ben', ben.token);
    Object.assign(ben, PORT);
    expect(game.cards.act(ben, { action: 'sit', stake: 0 })).toEqual({ ok: true });
    expect(table(game, ben)).toMatchObject({ phase: 'playing', stake: 5 });
  });

  it('räumt den Tisch, wenn alle ablegen oder lange nichts passiert', () => {
    const { game, players } = setup(['Anna', 'Ben'], 6, (config) => { config.cards.closeSeconds = 20; });
    const [anna, ben] = players as [Player, Player];
    for (const player of players) game.cards.act(player, { action: 'sit', stake: 0 });
    // Beide im selben Augenblick.
    Object.assign(anna, { x: 300, y: 1050 });
    Object.assign(ben, { x: 300, y: 1050 });
    step(game, 0.1);
    expect(game.cards.info()).toEqual([]);
    Object.assign(anna, PORT);
    game.cards.act(anna, { action: 'sit', stake: 0 });
    step(game, 21);
    expect(game.cards.current(anna)).toBeNull();
    // Derselbe Tisch noch einmal: Die Liste für alle muss ihn wieder melden.
    game.cards.act(anna, { action: 'sit', stake: 0 });
    expect(game.drainEvents().some((e) => e.type === 'cardTables')).toBe(true);
  });

  it('ruft die anderen an den Tisch, aber nicht ständig, und ein Neuer nimmt nach der Runde einem Gast den Stuhl weg', () => {
    const { game, players } = setup(['Anna', 'Ben'], 2);
    const [anna, ben] = players as [Player, Player];
    const calls = (): number => game.drainEvents().filter((e) => e.type === 'toast' && e.playerId === ben.id && e.text.includes('sucht Mitspieler')).length;
    game.cards.act(anna, { action: 'sit', stake: 0 });
    expect(calls()).toBe(1);
    game.cards.act(anna, { action: 'leave' });
    game.cards.act(anna, { action: 'sit', stake: 0 });
    expect(calls()).toBe(0);
    game.cards.act(anna, { action: 'start' });
    expect(game.cards.act(ben, { action: 'sit', stake: 0 })).toEqual({ ok: false, problem: 'running' });
    playOut(game, [anna]);
    expect(game.cards.act(ben, { action: 'sit', stake: 0 })).toEqual({ ok: true });
    expect(table(game, ben).seats).toHaveLength(4);
    expect(table(game, ben).seats.filter((seat) => seat.guest)).toHaveLength(2);
    expect(game.cards.act(ben, { action: 'stake', stake: 5 })).toEqual({ ok: false, problem: 'host' });
    game.cards.act(ben, { action: 'start' });
    expect(table(game, anna).phase).toBe('playing');
  });

  it('lässt Gäste auf den leichten Stufen ehrlich schauen und auf der schweren flunkern', () => {
    /** Wie oft das Gesicht beim Piraten stimmt, wenn Anna der Reihe nach über alle Karten fährt. */
    const honest = (level: number): number => {
      let right = 0;
      let all = 0;
      for (let seed = 1; seed < 150; seed++) {
        const { game, players } = setup(['Anna'], seed);
        const [anna] = players as [Player];
        game.setSetting('puzzles', level);
        game.cards.act(anna, { action: 'sit', stake: 0 });
        game.cards.act(anna, { action: 'start' });
        for (let i = 0; i < 400; i++) {
          const now = table(game, anna);
          if (now.choosing && now.drawer === now.me) break;
          step(game, 0.25);
        }
        const now = table(game, anna);
        if (now.phase !== 'playing' || now.drawer !== now.me) continue;
        const faces = Array.from({ length: now.seats[now.from]?.cards ?? 0 }, (_, index) => {
          game.cards.act(anna, { action: 'hover', index });
          const face = table(game, anna).seats[now.from]?.face;
          // Zweimal hinsehen verrät nicht mehr.
          game.cards.act(anna, { action: 'hover', index: -1 });
          game.cards.act(anna, { action: 'hover', index });
          expect(table(game, anna).seats[now.from]?.face).toBe(face);
          return face;
        });
        const grin = faces.indexOf('grinst');
        if (grin < 0) continue;
        game.cards.act(anna, { action: 'draw', index: grin });
        all++;
        if (table(game, anna).drawn?.card === 'pirat') right++;
      }
      expect(all).toBeGreaterThan(10);
      return right / all;
    };
    expect(honest(0.5)).toBeGreaterThan(0.95);
    expect(honest(1.5)).toBeLessThan(0.6);
  });

  it('zieht für einen Kapitän, der einschläft', () => {
    const { game, players } = setup(['Anna', 'Ben'], 9, (config) => { config.cards.idleSeconds = 6; });
    for (const player of players) game.cards.act(player, { action: 'sit', stake: 0 });
    game.cards.act(players[0] as Player, { action: 'start' });
    step(game, 400);
    expect(table(game, players[0] as Player).phase).toBe('over');
  });
});
