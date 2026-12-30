import { describe, expect, it } from 'vitest';
import type { Config } from '../server/src/config.ts';
import { Game, type GameEvent, type Player } from '../server/src/game.ts';
import type { Npc } from '../server/src/npc.ts';
import { parseClientMsg, type RescueSource } from '../shared/protocol.ts';
import { realConfig, seededRandom } from './helpers.ts';

/** Die echte Karte mit ruhiger See: ohne andere Schiffe, Ereignisse und Aufgaben. */
function setup(names: string[], change: (config: Config) => void = () => {}, seed = 4): { game: Game; players: Player[] } {
  const config = realConfig();
  for (const def of Object.values(config.npcs)) def.count = 0;
  const { sea, encounters, weather, hunt, fleet } = config.events;
  sea.flotsam.perCaptain = 0;
  for (const one of [sea.whirlpool, sea.kraken, encounters, weather]) one.everySeconds = 0;
  hunt.pauseSeconds = 1e6;
  fleet.firstAfterSeconds = 1e6;
  config.contracts.relief.everySeconds = 0;
  config.rescues.firstSeconds = 0.1;
  change(config);
  const game = new Game(config, seededRandom(seed));
  const players = names.map((name) => {
    const result = game.join(name);
    if (!result.ok) throw new Error(result.code);
    return result.player;
  });
  return { game, players };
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

/** Fährt den Kapitän in den Hafen, der diesen Sonderauftrag vergibt, und nimmt ihn an. */
function accept(game: Game, player: Player, source: RescueSource): GameEvent[] {
  run(game, 1);
  const offer = game.rescues.offersFor(player).find((one) => one.source === source);
  if (!offer) throw new Error(`Kein Angebot: ${source}`);
  Object.assign(player, game.ports.find((port) => port.id === offer.portId)?.dock, { speed: 0 });
  game.drainEvents();
  expect(game.rescues.take(player, source)).toEqual({ ok: true });
  return game.drainEvents();
}

const shipOf = (game: Game, player: Player): Npc => {
  const id = game.youState(player).rescue?.shipId;
  const ship = game.npcs.list.find((npc) => npc.id === id);
  if (!ship) throw new Error('Das Piratenschiff ist nicht auf See');
  return ship;
};

/** Entert das Schiff und gewinnt den Fechtkampf mit den richtigen Reimen. */
function board(game: Game, player: Player, ship: Npc): GameEvent[] {
  Object.assign(player, { x: ship.x + 60, y: ship.y, speed: 0 });
  expect(game.boarding.start(player)).toEqual({ ok: true });
  for (let i = 0; i < 30; i++) {
    const duel = game.boarding.current(player);
    if (!duel) break;
    const saying = game.boarding.info.sayings.find((one) => one.taunt === duel.taunt);
    game.boarding.answer(player, duel.round, duel.answers.indexOf(saying?.answer ?? ''));
  }
  return game.drainEvents();
}

describe('Sonderaufträge', () => {
  it('nehmen nur sinnvolle Nachrichten an', () => {
    expect(parseClientMsg('{"type":"rescue","action":"take","source":"haendler","gold":5}')).toEqual({ type: 'rescue', action: 'take', source: 'haendler' });
    expect(parseClientMsg('{"type":"rescue","action":"cancel"}')).toEqual({ type: 'rescue', action: 'cancel' });
    for (const bad of ['"action":"take"', '"action":"take","source":"koenig"', '"action":"win"']) expect(parseClientMsg(`{"type":"rescue",${bad}}`)).toBeNull();
  });

  it('gibt es beim Piratenkönig, bei einem Gouverneur und an einem Handelsposten, und die Tavernen erzählen davon', () => {
    const { game, players } = setup(['Anna']);
    const [anna] = players as [Player];
    const events = run(game, 1);
    const offers = game.rescues.offersFor(anna);
    expect(offers.map((one) => one.source).sort()).toEqual(['familie', 'gouverneur', 'haendler']);
    expect(new Set(offers.map((one) => one.portId)).size).toBeGreaterThanOrEqual(2);
    const portOf = (source: RescueSource) => game.ports.find((port) => port.id === offers.find((one) => one.source === source)?.portId);
    expect(portOf('familie')?.view).toBe('piratennest');
    expect(portOf('gouverneur')?.governor).toBeTruthy();
    for (const offer of offers) expect(`${offer.title} ${offer.text} ${offer.reward}`).not.toMatch(/undefined|NaN/);
    expect(events.filter((e) => e.type === 'toastAll' && e.text.startsWith('Alarm!'))).toHaveLength(2);
    expect(game.quests.info().rumours.filter((one) => /entführt|verschwundenes/.test(one))).toHaveLength(3);
    // Nur dort, wo er aushängt.
    Object.assign(anna, { x: 0, y: 0 });
    expect(game.rescues.take(anna, 'haendler')).toEqual({ ok: false, problem: 'noOffer' });
  });

  it('führen beim Piratenkönig nur zu Verwandten, die noch fehlen', () => {
    const { game, players } = setup(['Anna', 'Ben']);
    const [anna, ben] = players as [Player, Player];
    anna.family = ['grossvater', 'grossmutter', 'onkel', 'schwester', 'bruder'];
    ben.family = [...anna.family, 'tante'];
    run(game, 1);
    expect(game.rescues.offersFor(anna).find((one) => one.source === 'familie')).toMatchObject({ victim: 'tante', title: 'Deine Tante ist entführt!' });
    expect(game.rescues.offersFor(ben).some((one) => one.source === 'familie')).toBe(false);
    expect(game.rescues.offersFor(ben)).toHaveLength(2);
  });

  it('zeigen beim Annehmen das passende Bild und schicken ein Piratenschiff los', () => {
    for (const source of ['familie', 'gouverneur', 'haendler'] as const) {
      const { game, players } = setup(['Anna', 'Ben']);
      const [anna, ben] = players as [Player, Player];
      const events = accept(game, anna, source);
      const scene = events.find((e) => e.type === 'scene');
      expect(scene).toMatchObject({ playerId: anna.id, picture: `entfuehrt_${source === 'gouverneur' ? anna.rescue?.victim : source}` });
      const ship = shipOf(game, anna);
      expect(ship.name).toBe(anna.rescue?.pirate);
      const away = Math.hypot(ship.x - anna.x, ship.y - anna.y);
      expect(away).toBeGreaterThan(1500);
      expect(away).toBeLessThan(3700);
      expect(game.rescues.take(anna, source)).toEqual({ ok: false, problem: 'busy' });
      // Einen zweiten gibt es davon nicht: Ben geht leer aus.
      Object.assign(ben, { x: anna.x, y: anna.y });
      expect(game.rescues.take(ben, source)).toEqual({ ok: false, problem: 'noOffer' });
      expect(events.some((e) => e.type === 'toast' && e.playerId === ben.id && e.text.includes('Wer mitschießt'))).toBe(true);
    }
  });

  it('lassen den Piraten fliehen, aber immer langsamer als seinen Verfolger', () => {
    for (const shipType of ['schaluppe', 'fregatte']) {
      const { game, players } = setup(['Anna'], () => {}, 9);
      const [anna] = players as [Player];
      anna.shipType = shipType;
      game.economy.refresh(anna);
      accept(game, anna, 'haendler');
      const ship = shipOf(game, anna);
      // Anna hängt sich 500 Pixel dahinter: Der Pirat fährt von ihr weg.
      let away = 0;
      let fastest = 0;
      const start = { x: ship.x, y: ship.y };
      const events = run(game, 25, () => {
        const back = Math.atan2(start.y - ship.y, start.x - ship.x);
        if (Math.hypot(start.x - ship.x, start.y - ship.y) > 500) Object.assign(anna, { x: ship.x + Math.cos(back) * 500, y: ship.y + Math.sin(back) * 500 });
        else Object.assign(anna, { x: start.x, y: start.y });
        anna.protectedFor = 5;
        away = Math.hypot(start.x - ship.x, start.y - ship.y);
        fastest = Math.max(fastest, ship.speed);
      });
      expect(away, shipType).toBeGreaterThan(500);
      expect(fastest).toBeGreaterThan(40);
      expect(fastest).toBeLessThan(anna.stats.maxSpeed * 0.85 * 1.3);
      expect(events.some((e) => e.type === 'toast' && e.say?.who === 'rotbart' && e.say.kind === 'flucht')).toBe(true);
    }
  });

  it('enden nie mit dem Untergang: Das Schiff wird nur lahm', () => {
    const { game, players } = setup(['Anna']);
    const [anna] = players as [Player];
    accept(game, anna, 'haendler');
    const ship = shipOf(game, anna);
    const events: GameEvent[] = [];
    // Eine Kugel nach der anderen aus nächster Nähe.
    for (let i = 0; i < 80; i++) {
      Object.assign(anna, { x: ship.x + 150, y: ship.y, heading: Math.PI / 2, speed: 0, reloadLeft: 0, reloadRight: 0, protectedFor: 0, hp: 100 });
      game.firePlayer(anna.id, 'both');
      events.push(...run(game, 0.5));
    }
    expect(ship.alive).toBe(true);
    expect(ship.hp).toBe(game.rescues.leastHp(ship));
    expect(anna.rescue).not.toBeNull();
    expect(events.filter((e) => e.type === 'toast' && e.text.includes('zerfetzt'))).toHaveLength(1);
    expect(events.some((e) => e.type === 'toast' && e.say?.who === 'haendler' && e.say.kind === 'schiff')).toBe(true);
    expect(ship.pace).toBeLessThan(0.6);
  });

  it('bringen den Gefangenen heim, und wer mitgeschossen hat, bekommt gleich viel Gold', () => {
    for (const source of ['familie', 'gouverneur', 'haendler'] as const) {
      const { game, players } = setup(['Anna', 'Ben', 'Cleo']);
      const [anna, ben, cleo] = players as [Player, Player, Player];
      accept(game, anna, source);
      const rescue = { ...anna.rescue };
      const ship = shipOf(game, anna);
      ship.hp = 10;
      ship.lootShares.add(ben.id);
      const nation = game.ports.find((port) => port.id === rescue.portId)?.flag ?? 'england';
      const before = anna.reputation[nation];
      const events = board(game, anna, ship);
      expect(anna.rescue).toBeNull();
      const scenes = events.filter((e) => e.type === 'scene');
      expect(scenes.map((e) => ('playerId' in e ? e.playerId : 0)).sort()).toEqual([anna.id, ben.id]);
      expect(scenes[0]).toMatchObject({ picture: `befreit_${rescue.victim}`, say: { who: rescue.victim } });
      const text = 'text' in scenes[0]! ? scenes[0].text : '';
      expect(text).not.toMatch(/undefined|NaN/);
      const gold = Number(/je (\d+) Gold/.exec(text)?.[1]);
      expect(gold).toBeGreaterThanOrEqual(150);
      if (source === 'familie') expect(anna.family).toEqual([rescue.victim]);
      if (source === 'gouverneur') expect(anna.reputation[nation]).toBeGreaterThanOrEqual(before + 15);
      if (source === 'haendler') expect(Object.values(anna.cargo).reduce((sum, n) => sum + n, 0)).toBeGreaterThanOrEqual(6);
      expect(events.some((e) => e.type === 'toast' && e.playerId === cleo.id && e.text.includes('befreit'))).toBe(true);
      // Das Schiff liegt noch kurz da und verschwindet dann ganz.
      run(game, 10);
      expect(game.npcs.list.filter((npc) => npc.fleet?.group === 'rescue')).toHaveLength(0);
      expect(anna.tally.contracts).toBe(1);
    }
  });

  it('gelingen auch, wenn ein anderer Kapitän das Schiff entert', () => {
    const { game, players } = setup(['Anna', 'Ben']);
    const [anna, ben] = players as [Player, Player];
    accept(game, anna, 'familie');
    const ship = shipOf(game, anna);
    ship.hp = 10;
    board(game, ben, ship);
    expect(anna.rescue).toBeNull();
    expect(anna.family).toHaveLength(1);
    expect(ben.family).toHaveLength(0);
  });

  it('gehen nach einem verlorenen Fechtkampf weiter', () => {
    const { game, players } = setup(['Anna']);
    const [anna] = players as [Player];
    accept(game, anna, 'haendler');
    const ship = shipOf(game, anna);
    ship.hp = 10;
    Object.assign(anna, { x: ship.x + 60, y: ship.y });
    game.boarding.start(anna);
    // Gefochten wird gegen den Entführer, mit den Sprüchen der Piraten.
    expect(game.boarding.current(anna)).toMatchObject({ foe: anna.rescue?.pirate, figure: 'pirat', voice: 'rotbart' });
    game.boarding.giveUp(anna);
    run(game, 3);
    expect(anna.rescue).not.toBeNull();
    expect(shipOf(game, anna)).toBe(ship);
    expect(ship.speed).toBeGreaterThan(0);
  });

  it('sind im Schonmodus leicht: Das Schiff ist schon lahm und schießt nicht', () => {
    const { game, players } = setup(['Anna']);
    const [anna] = players as [Player];
    game.setGentle(anna.id, true);
    accept(game, anna, 'haendler');
    const ship = shipOf(game, anna);
    expect(ship.hp).toBeLessThanOrEqual(ship.maxHp * 0.5);
    let shots = 0;
    run(game, 20, () => {
      Object.assign(anna, { x: ship.x + Math.cos(ship.heading + Math.PI / 2) * 150, y: ship.y + Math.sin(ship.heading + Math.PI / 2) * 150, protectedFor: 0 });
      if (ship.reloadLeft > 0 || ship.reloadRight > 0) shots++;
    });
    expect(shots).toBe(0);
  });

  it('überstehen Abmelden und Speichern: Das Schiff taucht wieder auf', () => {
    const { game, players } = setup(['Anna']);
    const [anna] = players as [Player];
    accept(game, anna, 'gouverneur');
    const rescue = { ...anna.rescue };
    game.leave(anna.id);
    run(game, 0.2);
    expect(game.npcs.list.some((npc) => npc.fleet?.group === 'rescue')).toBe(false);
    game.join('Anna', anna.token);
    run(game, 0.2);
    expect(shipOf(game, anna).alive).toBe(true);

    const state = JSON.parse(JSON.stringify(game.exportState()));
    const { game: again } = setup([]);
    again.importState(state);
    expect(again.allPlayers()[0]?.rescue).toEqual(rescue);
    for (const broken of [{ ...rescue, victim: 'oma' }, { ...rescue, portId: 'atlantis' }, { ...rescue, pirate: 7 }, { ...rescue, source: 'x' }, 'kaputt', null]) {
      state.players[0].rescue = broken;
      const { game: other } = setup([]);
      other.importState(state);
      expect(other.allPlayers()[0]?.rescue).toBeNull();
    }
  });

  it('kosten beim Zurückgeben nichts und kommen erst nach einer Pause wieder', () => {
    const { game, players } = setup(['Anna'], (config) => { config.rescues.pauseSeconds = 5; });
    const [anna] = players as [Player];
    accept(game, anna, 'familie');
    const gold = anna.gold;
    expect(game.rescues.cancel(anna)).toEqual({ ok: true });
    expect(anna).toMatchObject({ rescue: null, gold });
    run(game, 1);
    expect(game.npcs.list.some((npc) => npc.fleet?.group === 'rescue')).toBe(false);
    expect(game.rescues.offersFor(anna).some((one) => one.source === 'familie')).toBe(false);
    run(game, 6);
    expect(game.rescues.offersFor(anna).some((one) => one.source === 'familie')).toBe(true);
  });

  it('enden, wenn der Verwandte inzwischen über eine Schatzkarte gefunden wurde', () => {
    const { game, players } = setup(['Anna']);
    const [anna] = players as [Player];
    accept(game, anna, 'familie');
    anna.family.push(anna.rescue?.victim ?? '');
    const events = run(game, 0.2);
    expect(anna.rescue).toBeNull();
    expect(events.some((e) => e.type === 'toast' && e.text.startsWith('Gute Nachricht'))).toBe(true);
  });

  it('erreichen von jedem Hafen aus ein Schiff, und keins fährt sich fest', () => {
    const { game, players } = setup(['Anna'], () => {}, 12);
    const [anna] = players as [Player];
    run(game, 1);
    for (const port of game.ports) {
      Object.assign(anna, port.dock, { speed: 0, rescue: { source: 'haendler', portId: port.id, victim: 'haendler', pirate: 'Säbel-Sigi' } });
      run(game, 0.2);
      const ship = shipOf(game, anna);
      const start = { x: ship.x, y: ship.y };
      let far = 0;
      run(game, 40, () => (far = Math.max(far, Math.hypot(ship.x - start.x, ship.y - start.y))));
      expect(far, port.name).toBeGreaterThan(300);
      expect(game.world.isLandAt(ship.x, ship.y)).toBe(false);
      game.rescues.cancel(anna);
      run(game, 0.2);
    }
  });
});
