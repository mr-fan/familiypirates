import { describe, expect, it } from 'vitest';
import type { DuelInfo } from '../shared/protocol.ts';
import type { Config } from '../server/src/config.ts';
import { Game, type GameEvent, type Player } from '../server/src/game.ts';
import type { Npc } from '../server/src/npc.ts';
import { realConfig, seededRandom, testConfig } from './helpers.ts';

// Freies Wasser südlich der Testinsel, weit weg vom Hafenbecken.
const OPEN = { x: 400, y: 1050 };

function setup(change: (config: Config) => void = () => {}, seed = 1): { game: Game; anna: Player } {
  const config = testConfig();
  config.npcs = {
    haendler: { name: 'Handelsschiff', behavior: 'merchant', ship: 'test', count: 1, sightRange: 0, respawnSeconds: 5, lootGold: [100, 100], lootCargo: [2, 2] },
    pirat: { name: 'Pirat', behavior: 'pirate', ship: 'test', count: 1, sightRange: 500, respawnSeconds: 5, lootGold: [50, 50], lootCargo: [0, 0] },
  };
  change(config);
  const game = new Game(config, seededRandom(seed));
  return { game, anna: captain(game, 'Anna', OPEN) };
}

function captain(game: Game, name: string, place: { x: number; y: number }): Player {
  const result = game.join(name);
  if (!result.ok) throw new Error(result.code);
  Object.assign(result.player, place);
  return result.player;
}

/** Setzt ein beschädigtes Schiff neben den Kapitän. */
function beside(game: Game, player: Player, kind: Npc['kind'], hpShare = 0.4): Npc {
  const npc = game.npcs.list.find((one) => one.kind === kind);
  if (!npc) throw new Error('Kein Schiff dieser Art');
  for (const other of game.npcs.list) if (other !== npc) Object.assign(other, { alive: false, respawnIn: 9999 });
  Object.assign(npc, { alive: true, x: player.x + 90, y: player.y, speed: 80, sails: 2, hp: npc.maxHp * hpShare, nation: kind === 'merchant' ? 'spanien' : '' });
  return npc;
}

function run(game: Game, seconds: number): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds * game.tickRate); i++) {
    game.step();
    events.push(...game.drainEvents());
  }
  return events;
}

const lastDuel = (events: GameEvent[]): DuelInfo | undefined => events.filter((event) => event.type === 'duel').at(-1)?.duel;

/** Antwortet einmal, richtig oder falsch. Gibt zurück, was danach gemeldet wird. */
function reply(game: Game, player: Player, right: boolean): DuelInfo {
  const duel = game.boarding.current(player);
  if (!duel) throw new Error('Es wird nicht gefochten');
  const answer = game.boarding.info.sayings.find((one) => one.taunt === duel.taunt)?.answer;
  const choice = duel.answers.findIndex((one) => (one === answer) === right);
  game.drainEvents();
  expect(game.boarding.answer(player, duel.round, choice)).toBe(true);
  const next = game.drainEvents().filter((event) => event.type === 'duel').at(-1)?.duel;
  if (!next) throw new Error('Keine Meldung zum Fechtkampf');
  return next;
}

describe('Entern', () => {
  it('geht nur bei einem schwer beschädigten Schiff in der Nähe', () => {
    const { game, anna } = setup();
    const npc = beside(game, anna, 'merchant', 0.8);
    expect(game.boarding.start(anna)).toEqual({ ok: false, problem: 'healthy' });
    npc.hp = npc.maxHp * 0.5;
    npc.x = anna.x + 220;
    expect(game.boarding.start(anna)).toEqual({ ok: false, problem: 'far' });
    npc.x = anna.x + 900;
    expect(game.boarding.start(anna)).toEqual({ ok: false, problem: 'none' });
    npc.x = anna.x + 100;
    expect(game.boarding.start(anna)).toEqual({ ok: true });
    expect(game.boarding.start(anna)).toEqual({ ok: false, problem: 'busy' });
  });

  it('geht nicht im Hafenbecken und nicht bei einem geschützten Schiff', () => {
    const { game, anna } = setup();
    const npc = beside(game, anna, 'merchant');
    npc.protectedFor = 5;
    expect(game.boarding.start(anna)).toEqual({ ok: false, problem: 'none' });
    npc.protectedFor = 0;
    Object.assign(anna, { x: 224, y: 672 });
    Object.assign(npc, { x: 330, y: 672 });
    expect(game.boarding.start(anna)).toEqual({ ok: false, problem: 'none' });
  });

  it('hält beide Schiffe an und schützt sie, solange gefochten wird', () => {
    const { game, anna } = setup();
    const npc = beside(game, anna, 'pirate');
    anna.speed = 100;
    game.boarding.start(anna);
    game.setInput(anna.id, 1, 2);
    const before = { ax: anna.x, ay: anna.y, nx: npc.x, ny: npc.y, hp: anna.hp };
    expect(game.firePlayer(anna.id, 'both')).toBe(false);
    run(game, 10);
    expect({ ax: anna.x, ay: anna.y, nx: npc.x, ny: npc.y, hp: anna.hp }).toEqual(before);
    expect(game.canDamage(0, 'pirate', anna)).toBe(false);
    expect(game.canDamage(999, 'player', npc)).toBe(false);
  });

  it('erinnert beim Beschießen daran, bis der erste Kampf gewonnen ist', () => {
    const { game, anna } = setup();
    const npc = beside(game, anna, 'merchant', 0.55);
    npc.hp -= 10;
    game.boarding.onHit(anna, npc, npc.maxHp * 0.55);
    expect(game.drainEvents().some((event) => event.type === 'toast' && event.text.includes('entere es'))).toBe(true);
    anna.tally.duels = 1;
    game.boarding.onHit(anna, npc, npc.maxHp * 0.55);
    expect(game.drainEvents()).toEqual([]);
  });
});

describe('Fechtkampf', () => {
  it('stellt drei verschiedene Antworten zur Wahl, und nur eine reimt sich', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { game, anna } = setup((config) => {
        config.fencing = realConfig().fencing;
      }, seed);
      const { sayings } = realConfig().fencing;
      beside(game, anna, seed % 2 ? 'pirate' : 'merchant');
      game.boarding.start(anna);
      for (let i = 0; i < 4 && game.boarding.current(anna); i++) {
        const duel = game.boarding.current(anna) as DuelInfo;
        const rhyme = sayings.find((one) => one.taunt === duel.taunt)?.rhyme;
        expect(new Set(duel.answers).size).toBe(3);
        expect(duel.answers.filter((answer) => sayings.some((one) => one.answer === answer && one.rhyme === rhyme))).toHaveLength(1);
        reply(game, anna, true);
      }
    }
  });

  it('verrät die richtige Antwort erst nach der Wahl', () => {
    const { game, anna } = setup();
    beside(game, anna, 'merchant');
    game.boarding.start(anna);
    const first = lastDuel(game.drainEvents());
    expect(first?.last).toBeNull();
    expect(JSON.stringify(first)).not.toContain('answer"');
    const next = reply(game, anna, false);
    expect(next.last?.right).toBe(false);
    expect(next.lead).toBe(-1);
    expect(next.last?.answer).toBeTruthy();
    expect(anna.sayings).toEqual([]);
  });

  it('schreibt richtige Antworten ins Spruchbuch, und bekannte Sprüche zählen doppelt', () => {
    const { game, anna } = setup((config) => {
      config.fencing.foes.pirate.steps = 6;
    });
    beside(game, anna, 'pirate');
    game.boarding.start(anna);
    const first = reply(game, anna, true);
    expect(first.lead).toBe(1);
    expect(first.last?.learned).toBe(true);
    expect(anna.sayings).toHaveLength(1);
    anna.sayings = game.boarding.info.sayings.map((one) => one.id);
    const second = reply(game, anna, true);
    expect(second.lead).toBe(3);
    expect(second.last).toMatchObject({ known: true, learned: false });
  });

  it('nimmt eine Antwort auf eine alte Runde nicht an', () => {
    const { game, anna } = setup();
    beside(game, anna, 'pirate');
    game.boarding.start(anna);
    const { round } = game.boarding.current(anna) as DuelInfo;
    reply(game, anna, true);
    expect(game.boarding.answer(anna, round, 0)).toBe(false);
    expect(game.boarding.answer(anna, round + 1, 7)).toBe(false);
  });

  it('bringt beim Sieg mehr Beute als das Versenken, und das Schiff geht danach unter', () => {
    const { game, anna } = setup();
    const npc = beside(game, anna, 'merchant');
    const gold = anna.gold;
    game.boarding.start(anna);
    reply(game, anna, true);
    const end = reply(game, anna, true);
    expect(end.state).toBe('won');
    expect(end.text).toContain('200 Gold');
    expect(anna.gold).toBe(gold + 200);
    expect(game.cargoUsed(anna)).toBe(4);
    expect(anna.tally).toMatchObject({ duels: 1, merchants: 1 });
    // Es liegt noch kurz still da, lässt sich aber weder treffen noch noch einmal entern.
    const place = { x: npc.x, y: npc.y };
    const before = run(game, 7);
    expect(npc.alive).toBe(true);
    expect({ x: npc.x, y: npc.y }).toEqual(place);
    expect(game.canDamage(anna.id, 'player', npc)).toBe(false);
    expect(game.boarding.start(anna).ok).toBe(false);
    // Dann geht es unter, und zwar genau einmal. Beute gibt es dafür nicht noch einmal.
    const sunk = (events: GameEvent[]) => events.filter((event) => event.type === 'fx' && event.kind === 'sunk' && event.id === npc.id).length;
    const after = run(game, 2);
    expect([sunk(before), sunk(after)]).toEqual([0, 1]);
    expect(npc.alive).toBe(false);
    expect(anna.gold).toBe(gold + 200);
    // Später läuft ein neues aus, ganz ohne Schutz.
    run(game, 10);
    expect(npc).toMatchObject({ alive: true, sinkingIn: 0 });
    expect(npc.protectedFor).toBeLessThanOrEqual(0);
  });

  it('lässt auch ein geentertes Patrouillenschiff untergehen', () => {
    const { game, anna } = setup((config) => {
      config.npcs = { patrouille: { name: 'Patrouille', behavior: 'patrol', ship: 'test', count: 1, sightRange: 500, respawnSeconds: 60, lootGold: [50, 50], lootCargo: [0, 0] } };
    });
    const npc = beside(game, anna, 'patrol');
    expect(game.boarding.start(anna)).toEqual({ ok: true });
    while (game.boarding.current(anna)) reply(game, anna, true);
    expect(anna.tally.patrols).toBe(1);
    run(game, 9);
    expect(npc.alive).toBe(false);
  });

  it('kostet beim Entern weniger Ansehen als beim Versenken', () => {
    const { game, anna } = setup();
    beside(game, anna, 'merchant');
    const { sinkMerchant } = testConfig().diplomacy;
    game.boarding.start(anna);
    reply(game, anna, true);
    reply(game, anna, true);
    expect(anna.reputation.spanien).toBe(Math.round(sinkMerchant * 0.5));
  });

  it('zählt einen geenterten Piraten wie einen versenkten und teilt mit allen, die getroffen haben', () => {
    const { game, anna } = setup();
    const ben = captain(game, 'Ben', { x: OPEN.x, y: OPEN.y + 80 });
    const npc = beside(game, anna, 'pirate');
    npc.lootShares.add(ben.id);
    const gold = [anna.gold, ben.gold];
    game.boarding.start(anna);
    reply(game, anna, true);
    expect(reply(game, anna, true).text).toContain('geteilt');
    expect([anna.gold, ben.gold]).toEqual(gold.map((one) => one + 50));
    expect([anna.deeds.pirates, ben.deeds.pirates]).toEqual([1, 1]);
    expect([anna.tally.duels, ben.tally.duels]).toEqual([1, 0]);
  });

  it('kostet beim Verlieren nur die Beute', () => {
    const { game, anna } = setup();
    const npc = beside(game, anna, 'merchant');
    anna.cargo = { holz: 3 };
    const before = { gold: anna.gold, hp: anna.hp, crew: anna.crew };
    game.boarding.start(anna);
    reply(game, anna, false);
    const end = reply(game, anna, false);
    expect(end.state).toBe('lost');
    expect(end.text).toContain('ins Wasser gefallen');
    expect({ gold: anna.gold, hp: anna.hp, crew: anna.crew }).toEqual(before);
    expect(anna.cargo).toEqual({ holz: 3 });
    expect(anna.reputation.spanien).toBe(0);
    expect(anna.protectedFor).toBeGreaterThanOrEqual(0);
    // Das andere Schiff fährt ganz normal weiter. Entern geht erst nach einer Pause wieder.
    run(game, 3);
    expect(npc.speed).toBeGreaterThan(0);
    expect(npc.protectedFor).toBeLessThanOrEqual(0);
    Object.assign(npc, { x: anna.x + 90, y: anna.y });
    expect(game.boarding.start(anna)).toEqual({ ok: false, problem: 'rest' });
  });

  it('kostet im Schonmodus bei einem falschen Reim keinen Schritt', () => {
    const { game, anna } = setup();
    beside(game, anna, 'pirate');
    game.setGentle(anna.id, true);
    game.boarding.start(anna);
    for (let i = 0; i < 6; i++) expect(reply(game, anna, false).lead).toBe(0);
  });

  it('endet beim Aufgeben und nach langer Pause, ohne dass etwas verloren geht', () => {
    const { game, anna } = setup();
    beside(game, anna, 'pirate');
    game.boarding.start(anna);
    game.drainEvents();
    expect(game.boarding.giveUp(anna)).toBe(true);
    expect(lastDuel(game.drainEvents())?.state).toBe('lost');
    expect(game.boarding.giveUp(anna)).toBe(false);

    const npc = beside(game, anna, 'pirate');
    Object.assign(npc, { noBoarding: 0, protectedFor: 0 });
    expect(game.boarding.start(anna).ok).toBe(true);
    expect(lastDuel(run(game, 29))?.state).toBe('running');
    expect(lastDuel(run(game, 2))?.state).toBe('lost');
  });

  it('gibt das andere Schiff frei, wenn die Verbindung abbricht', () => {
    const { game, anna } = setup();
    const npc = beside(game, anna, 'merchant');
    game.boarding.start(anna);
    game.leave(anna.id);
    expect(game.boarding.holds(npc.id)).toBe(false);
    run(game, 3);
    expect(npc.speed).toBeGreaterThan(0);
  });

  it('lässt die Schatzgaleone nach dem Sieg sinken und nach einer Niederlage weiterfahren', () => {
    for (const right of [true, false]) {
      const { game, anna } = setup();
      for (const other of game.npcs.list) Object.assign(other, { alive: false, respawnIn: 9999 });
      const galleon = game.npcs.addFleetShip({
        def: { name: 'Schatzgaleone', behavior: 'merchant', ship: 'gross', count: 0, sightRange: 0, respawnSeconds: 1, lootGold: [300, 300], lootCargo: [0, 0] },
        name: 'Schatzgaleone',
        nation: 'spanien',
        hullFactor: 1,
        place: { x: anna.x + 100, y: anna.y },
        heading: 0,
        fleet: { group: 'fleet', role: 'leader', leader: null, route: [], arrived: false, slot: 0 },
      });
      galleon.hp = 1;
      expect(game.boarding.start(anna).ok).toBe(true);
      expect(game.boarding.current(anna)?.foe).toBe('Admiral');
      while (game.boarding.current(anna)) reply(game, anna, right);
      expect(galleon.alive).toBe(!right);
      expect(anna.deeds.galleons).toBe(right ? 1 : 0);
      if (!right) {
        galleon.protectedFor = 0;
        expect(game.boarding.start(anna)).toEqual({ ok: false, problem: 'rest' });
      }
    }
  });

  it('merkt sich das Spruchbuch im Spielstand und verkraftet alte Stände', () => {
    const { game, anna } = setup();
    anna.sayings = ['fisch', 'bart'];
    anna.tally.duels = 3;
    const saved = JSON.parse(JSON.stringify(game.exportState()));
    const next = new Game(testConfig());
    saved.players[0].sayings.push('gibt es nicht', 7, 'fisch');
    next.importState(saved);
    const again = next.join('Anna');
    expect(again.ok && [again.player.sayings, again.player.tally.duels]).toEqual([['fisch', 'bart'], 3]);

    delete saved.players[0].sayings;
    delete saved.players[0].tally.duels;
    const old = new Game(testConfig());
    old.importState(saved);
    const back = old.join('Anna');
    expect(back.ok && [back.player.sayings, back.player.tally.duels]).toEqual([[], 0]);
  });
});

describe('Sprüche', () => {
  const { sayings, foes } = realConfig().fencing;

  it('gibt es für jeden Gegner genug, damit sich im Kampf keiner wiederholt', () => {
    for (const foe of Object.values(foes)) expect(sayings.filter((one) => foe.levels.includes(one.level)).length).toBeGreaterThanOrEqual(10);
  });

  it('sind kurz, eindeutig und ohne Mutter-Witze', () => {
    expect(new Set(sayings.map((one) => one.taunt)).size).toBe(sayings.length);
    expect(new Set(sayings.map((one) => one.answer)).size).toBe(sayings.length);
    for (const one of sayings) {
      for (const text of [one.taunt, one.answer]) {
        expect(text.length).toBeLessThanOrEqual(62);
        expect(text).toMatch(/[!?]$/);
        expect(text).not.toMatch(/mutter/i);
      }
    }
  });

  it('sprechen Kapitän und Kapitänin gleichermaßen an: kein Spott über den eigenen Bart', () => {
    for (const one of sayings) expect(one.taunt).not.toMatch(/dein\w* Bart/i);
  });
});
