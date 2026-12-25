// Patrouillen, Verbündete und Ansehen: wen eine Patrouille schützt, wann sie
// wegsieht, und womit sich ein Piratenjäger beliebt macht.

import { describe, expect, it } from 'vitest';
import type { Config, NpcDef } from '../server/src/config.ts';
import { Game, type GameEvent, type Player } from '../server/src/game.ts';
import type { Npc } from '../server/src/npc.ts';
import type { Nation } from '../shared/protocol.ts';
import { realConfig, seededRandom, testConfig } from './helpers.ts';

const OPEN = { x: 300, y: 1050 };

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

const def = (behavior: NpcDef['behavior'], name: string): NpcDef => ({ name, behavior, ship: 'test', count: 1, sightRange: 600, respawnSeconds: 999, lootGold: [10, 10], lootCargo: [0, 0] });

function setup(change: (config: Config) => void = () => {}): { game: Game; anna: Player; patrol: Npc; merchant: Npc; pirate: Npc } {
  const config = testConfig();
  config.npcs = { handel: def('merchant', 'Handelsschiff'), wache: def('patrol', 'Patrouille'), pirat: def('pirate', 'Pirat') };
  change(config);
  const game = new Game(config, seededRandom(12));
  const anna = join(game, 'Anna');
  const npc = (kind: string): Npc => game.npcs.list.find((one) => one.kind === kind) as Npc;
  // Die Patrouille des Testhafens fährt unter englischer Flagge. Sie liegt in Sichtweite.
  const patrol = npc('patrol');
  Object.assign(patrol, { alive: true, hp: 100, x: OPEN.x + 300, y: OPEN.y, nation: 'england' });
  const merchant = npc('merchant');
  Object.assign(merchant, { alive: true, hp: 100, x: OPEN.x, y: OPEN.y - 150 });
  const pirate = npc('pirate');
  pirate.alive = false;
  return { game, anna, patrol, merchant, pirate };
}

/** Anna greift ein Handelsschiff dieser Nation an. Setzt ihr die englische Patrouille nach? */
function hunted(victim: Nation, prepare: (anna: Player) => void = () => {}): boolean {
  const { game, anna, patrol, merchant } = setup();
  prepare(anna);
  merchant.nation = victim;
  game.npcs.reportAttack(merchant, anna.id);
  // Das angegriffene Schiff selbst wehrt sich immer.
  expect(merchant.grudges.has(anna.id)).toBe(true);
  return patrol.grudges.has(anna.id);
}

describe('Wen eine Patrouille schützt', () => {
  it('folgt den echten Bündnissen: England und Holland gegen Spanien und Frankreich', () => {
    const game = new Game(realConfig(), seededRandom(1));
    const anna = join(game, 'Anna');
    const d = game.diplomacy;
    expect(d.info.allyAt).toBe(80);
    // Ein Fremder: Jede Patrouille hält Ordnung, auch wenn es ein Schiff ihrer Feinde trifft.
    for (const patrol of ['england', 'spanien', 'frankreich', 'holland'] as const) {
      for (const victim of ['england', 'spanien', 'frankreich', 'holland'] as const) expect(d.defends(patrol, victim, anna.id)).toBe(true);
    }
    // Mit englischem Kaperbrief: Engländer sehen weg, wenn es Spanier oder Franzosen trifft.
    anna.letters = ['england'];
    expect((['england', 'holland', 'spanien', 'frankreich'] as const).map((victim) => d.defends('england', victim, anna.id))).toEqual([true, true, false, false]);
    // Holland ist Englands Verbündeter, aber ohne holländischen Brief hilft das bei den Holländern nicht.
    expect(d.defends('holland', 'spanien', anna.id)).toBe(true);
    // Spanier schützen spanische und französische Schiffe weiter.
    expect(d.defends('spanien', 'frankreich', anna.id)).toBe(true);
    // Schiffe ohne Flagge (Schatzflotte hat eine, Tests manchmal keine): wie bisher.
    expect(d.defends('', 'spanien', anna.id)).toBe(true);
    expect(d.defends('england', '', anna.id)).toBe(true);
  });

  it('lässt Kaperfahrer und Verbündete in Ruhe, wenn sie Schiffe der Feinde angreifen', () => {
    // Ein Fremder wird gejagt, egal wen er angreift.
    expect(hunted('spanien')).toBe(true);
    expect(hunted('england')).toBe(true);
    // Mit englischem Kaperbrief sieht die englische Patrouille bei Spaniern und Franzosen weg.
    const letter = (anna: Player): void => void (anna.letters = ['england']);
    expect(hunted('spanien', letter)).toBe(false);
    expect(hunted('frankreich', letter)).toBe(false);
    // Eigene Schiffe und die der Verbündeten schützt sie trotzdem.
    expect(hunted('england', letter)).toBe(true);
    expect(hunted('holland', letter)).toBe(true);
    // Hohes Ansehen wirkt wie ein Brief, etwas weniger nicht.
    expect(hunted('spanien', (anna) => void (anna.reputation.england = 80))).toBe(false);
    expect(hunted('spanien', (anna) => void (anna.reputation.england = 79))).toBe(true);
    // Ansehen bei einer anderen Nation hilft nicht.
    expect(hunted('spanien', (anna) => void (anna.reputation.holland = 100))).toBe(true);
  });

  it('gilt auch im Gefecht: Die Patrouille schießt nicht auf ihren Kaperfahrer', () => {
    const { game, anna, patrol, merchant } = setup();
    anna.letters = ['england'];
    merchant.nation = 'spanien';
    Object.assign(patrol, { x: OPEN.x, y: OPEN.y + 150, heading: 0, reloadLeft: 0, reloadRight: 0 });
    game.firePlayer(anna.id, 'left');
    const events = run(game, 8);
    expect(merchant.hp).toBeLessThan(100);
    expect(anna.wanted).toBe(false);
    expect(events.some((e) => e.type === 'toast' && e.text.includes('gesucht'))).toBe(false);
    expect([patrol.reloadLeft, patrol.reloadRight]).toEqual([0, 0]);

    // Greift sie danach ein englisches Schiff an, ist es mit der Nachsicht vorbei.
    merchant.nation = 'england';
    Object.assign(merchant, { alive: true, hp: 100, x: anna.x, y: anna.y - 150 });
    // Die Patrouille ist inzwischen weitergefahren: Sie muss den Angriff sehen können.
    Object.assign(patrol, { x: anna.x + 250, y: anna.y });
    anna.reloadLeft = 0;
    Object.assign(anna, { heading: 0, protectedFor: 0 });
    game.firePlayer(anna.id, 'left');
    const later = run(game, 1);
    expect(patrol.grudges.has(anna.id)).toBe(true);
    expect(later.some((e) => e.type === 'toast' && e.text.includes('gesucht'))).toBe(true);
  });
});

describe('Ansehen gewinnen', () => {
  it('meldet, wenn jemand Verbündeter wird oder es nicht mehr ist', () => {
    const { game, anna } = setup();
    game.drainEvents();
    anna.reputation.england = 78;
    game.diplomacy.change(anna, 'england', 5);
    let events = game.drainEvents();
    expect(events.some((e) => e.type === 'toast' && e.text.includes('Verbündeter von England') && e.text.includes('Spanien und Frankreich'))).toBe(true);
    expect(game.diplomacy.allied('england', anna.id)).toBe(true);
    game.diplomacy.change(anna, 'england', -10);
    events = game.drainEvents();
    expect(events.some((e) => e.type === 'toast' && e.text.includes('kein Verbündeter'))).toBe(true);
    expect(game.diplomacy.allied('england', anna.id)).toBe(false);
    // Mit Kaperbrief ist man ohnehin Verbündeter: Dann gibt es keine eigene Meldung.
    anna.letters = ['england'];
    game.diplomacy.change(anna, 'england', 10);
    expect(game.drainEvents().some((e) => e.type === 'toast' && e.text.includes('Verbündeter'))).toBe(false);
    expect(game.diplomacy.allied('england', anna.id)).toBe(true);
  });

  it('belohnt Piratenjäger bei allen Nationen und sagt es ihnen', () => {
    const { game, anna, pirate, patrol, merchant } = setup();
    // Nur Anna und der Pirat: Sonst versenkt ihn die Patrouille, und der Ruhm gehört niemandem.
    patrol.alive = false;
    merchant.alive = false;
    anna.reputation = { england: -20, spanien: 0, frankreich: 99, holland: 100 };
    Object.assign(pirate, { alive: true, hp: 5, x: anna.x, y: anna.y - 150, heading: 0, reloadLeft: 9, reloadRight: 9 });
    game.firePlayer(anna.id, 'left');
    const events = run(game, 0.5);
    expect(pirate.alive).toBe(false);
    expect(anna.reputation).toEqual({ england: -17, spanien: 3, frankreich: 100, holland: 100 });
    expect(events.filter((e) => e.type === 'toast' && e.text.includes('bei allen Nationen um 3'))).toHaveLength(1);
    // So kommt ein Pirat wieder ins Reine: Nach genug Piraten ist das Minus weg.
    for (let i = 0; i < 6; i++) game.diplomacy.onNpcSunk(pirate, [anna]);
    expect(anna.reputation.england).toBe(1);
    expect(game.diplomacy.hostile('england', anna.id)).toBe(false);
  });

  it('dankt allen, die einen Hafen vor dem bösen Piraten bewahren', () => {
    const config = testConfig();
    config.boss.firstAfterSeconds = 1;
    config.boss.restSeconds = 60;
    // Ein zweiter Hafen: Der Testhafen ist die Pirateninsel, die er erst am Ende angreift.
    config.ports.zweithafen = { ...(config.ports.testhafen as NonNullable<typeof config.ports.testhafen>), name: 'Zweithafen', nation: 'Spanien', flag: 'spanien', fort: [8, 8], dock: [5.5, 5.5] };
    const game = new Game(config, seededRandom(8));
    const anna = join(game, 'Anna');
    const ben = join(game, 'Ben', 900, 300);
    run(game, 2);
    expect(game.boss.info()).toMatchObject({ state: 'sailing', target: { kind: 'port', name: 'Zweithafen' } });
    const boss = game.npcs.list.find((npc) => npc.fleet?.group === 'boss' && npc.fleet.role === 'leader') as Npc;
    Object.assign(boss, { hp: 5, x: OPEN.x, y: OPEN.y - 150 });
    Object.assign(anna, { x: OPEN.x, y: OPEN.y, heading: 0, reloadLeft: 0, protectedFor: 0 });
    game.firePlayer(anna.id, 'left');
    const events = run(game, 0.5);
    expect(boss.alive).toBe(false);
    // Für den Piraten selbst gibt es überall Ansehen, für den geretteten Hafen bei Spanien noch mehr.
    expect(anna.reputation).toEqual({ england: 15, spanien: 35, frankreich: 15, holland: 15 });
    expect(events.some((e) => e.type === 'toast' && e.playerId === anna.id && e.text.includes('Zweithafen ist gerettet') && e.text.includes('Spanien'))).toBe(true);
    // Wer nicht geholfen hat, bekommt nichts.
    expect(ben.reputation).toEqual({ england: 0, spanien: 0, frankreich: 0, holland: 0 });
    expect(game.chronicle.raidsRepelled).toBe(1);
  });

  it('gibt nichts, wenn niemand den Hafen verteidigt und er geplündert wird', () => {
    const config = testConfig();
    config.boss.firstAfterSeconds = 1;
    config.boss.raid.bombardSeconds = 1;
    config.ports.zweithafen = { ...(config.ports.testhafen as NonNullable<typeof config.ports.testhafen>), name: 'Zweithafen', nation: 'Spanien', flag: 'spanien', fort: [8, 8], dock: [5.5, 5.5] };
    const game = new Game(config, seededRandom(8));
    const anna = join(game, 'Anna');
    run(game, 2);
    const boss = game.npcs.list.find((npc) => npc.fleet?.group === 'boss' && npc.fleet.role === 'leader') as Npc;
    // Er ist am Ziel, beschießt den Hafen und plündert.
    for (let i = 0; i < 600 && game.boss.info().closedPorts.length === 0; i++) {
      if (boss.fleet) boss.fleet.arrived = true;
      game.step();
    }
    expect(game.boss.info().closedPorts).toEqual(['zweithafen']);
    expect(anna.reputation).toEqual({ england: 0, spanien: 0, frankreich: 0, holland: 0 });
    expect(game.chronicle).toMatchObject({ raidsRepelled: 0, raidsSuffered: 1 });
  });
});
