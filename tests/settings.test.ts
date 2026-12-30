// Einstellungsmenü: Schwierigkeit, Schonmodus, Statistik, Spielleiter-Zahl,
// neues Spiel und Spielstände.

import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as joinPath } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { Config, NpcDef } from '../server/src/config.ts';
import { Game, type GameEvent, type Player } from '../server/src/game.ts';
import type { Npc } from '../server/src/npc.ts';
import { startServer, type RunningServer } from '../server/src/server.ts';
import { Slots } from '../server/src/slots.ts';
import {
  DIFFICULTIES,
  EXAM_TASKS,
  MAX_SLOTS,
  PROTOCOL_VERSION,
  SETTING_KEYS,
  isSettingValue,
  parseClientMsg,
  type PortInfo,
  type PortPrice,
  type ServerMsg,
  type WelcomeMsg,
} from '../shared/protocol.ts';
import { dateText, durationText, milesText, settingValueText, shotsText } from '../client/src/menuText.ts';
import { EXAM_TEXT, agoText, bestPrices, priceTip } from '../client/src/helpText.ts';
import { projectRoot, realConfig, seededRandom, testConfig } from './helpers.ts';

// Freies Wasser südlich der Testinsel und das Hafenbecken.
const OPEN = { x: 300, y: 1050 };
const PORT = { x: 224, y: 672 };

function join(game: Game, name: string, x = OPEN.x, y = OPEN.y, heading = 0): Player {
  const result = game.join(name);
  if (!result.ok) throw new Error(`Anmeldung abgelehnt: ${result.code}`);
  Object.assign(result.player, { x, y, heading });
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

const pirate: NpcDef = { name: 'Pirat', behavior: 'pirate', ship: 'test', count: 2, sightRange: 0, respawnSeconds: 1, lootGold: [10, 10], lootCargo: [0, 0] };
const patrol: NpcDef = { name: 'Patrouille', behavior: 'patrol', ship: 'test', count: 1, sightRange: 0, respawnSeconds: 1, lootGold: [10, 10], lootCargo: [0, 0] };

function withNpcs(change: (config: Config) => void = () => {}): Config {
  const config = testConfig();
  config.npcs = { pirat: { ...pirate }, patrouille: { ...patrol } };
  change(config);
  return config;
}

/** Ein Pirat liegt südlich des Ziels und feuert eine Breitseite (drei Kugeln) darauf. */
function broadsideAt(game: Game, target: Player): void {
  const npc = game.npcs.list.find((one) => one.kind === 'pirate') as Npc;
  Object.assign(npc, { alive: true, hp: 100, x: target.x, y: target.y + 150, heading: 0, speed: 0, reloadLeft: 0 });
  expect(game.fire(npc, 'left')).toBe(true);
  // Kurz genug, dass der Pirat nicht von selbst nachlädt und noch einmal feuert.
  run(game, 0.5);
}

describe('Nachrichten fürs Einstellungsmenü', () => {
  const parse = (data: unknown): unknown => parseClientMsg(JSON.stringify(data));

  it('nimmt nur Werte an, die es als Stufe eines Reglers gibt', () => {
    expect(parse({ type: 'setting', key: 'pirates', value: 0.5 })).toEqual({ type: 'setting', key: 'pirates', value: 0.5 });
    expect(parse({ type: 'setting', key: 'enemyDamage', value: 1.75 })).toEqual({ type: 'setting', key: 'enemyDamage', value: 1.75 });
    for (const bad of [0.3, 3, -1, '1', null, Number.NaN]) expect(parse({ type: 'setting', key: 'pirates', value: bad })).toBeNull();
    expect(parse({ type: 'setting', key: 'gold', value: 1 })).toBeNull();
    expect(parse({ type: 'setting', key: 'level', value: 'leicht' })).toEqual({ type: 'setting', key: 'level', value: 'leicht' });
    expect(parse({ type: 'setting', key: 'level', value: 'eigen' })).toBeNull();
    expect(parse({ type: 'setting', key: 'pvp', value: true })).toEqual({ type: 'setting', key: 'pvp', value: true });
    expect(parse({ type: 'setting', key: 'boss', value: 'ja' })).toBeNull();
    expect(isSettingValue('bossHull', 0.25)).toBe(false);
    expect(isSettingValue('bossHull', 0.5)).toBe(true);
  });

  it('prüft Spielleiter-Zahl, Schonmodus, neues Spiel und Spielstände', () => {
    expect(parse({ type: 'gm', pin: '0042' })).toEqual({ type: 'gm', pin: '0042' });
    for (const bad of ['42', '12345', '12a4', 1234, '']) expect(parse({ type: 'gm', pin: bad })).toBeNull();
    expect(parse({ type: 'gentle', id: 2, on: true })).toEqual({ type: 'gentle', id: 2, on: true });
    expect(parse({ type: 'gentle', id: 0, on: true })).toBeNull();
    expect(parse({ type: 'gentle', id: 2, on: 1 })).toBeNull();
    const fresh = { type: 'newGame', mode: 'fresh', startGold: 300, startShip: 'brigg', campaign: 'kurz' };
    expect(parse(fresh)).toEqual(fresh);
    expect(parse({ ...fresh, mode: 'alles' })).toBeNull();
    expect(parse({ ...fresh, startGold: 2.5 })).toBeNull();
    expect(parse({ ...fresh, startShip: '../x' })).toBeNull();
    expect(parse({ ...fresh, campaign: 'ewig' })).toBeNull();
    expect(parse({ type: 'saveSlot', name: '  Abend\u0000 1  ' })).toEqual({ type: 'saveSlot', name: 'Abend 1' });
    expect((parse({ type: 'saveSlot', name: 'x'.repeat(60) }) as { name: string }).name).toHaveLength(24);
    expect(parse({ type: 'saveSlot', name: '   ' })).toBeNull();
    expect(parse({ type: 'loadSlot', id: 'stand-abc123' })).toEqual({ type: 'loadSlot', id: 'stand-abc123' });
    for (const bad of ['../spielstand', 'Stand', '', 'a/b', 7]) expect(parse({ type: 'deleteSlot', id: bad })).toBeNull();
    expect(parse({ type: 'stats' })).toEqual({ type: 'stats' });
    expect(parse({ type: 'slots' })).toEqual({ type: 'slots' });
  });
});

describe('Texte im Menü', () => {
  it('schreibt Zeiten, Strecken und Trefferquoten so, dass Kinder sie lesen können', () => {
    expect([0, 59, 60, 125, 3599, 3600, 7500].map(durationText)).toEqual(['unter 1 Minute', 'unter 1 Minute', '1 Minute', '2 Minuten', '59 Minuten', '1 Std. 0 Min.', '2 Std. 5 Min.']);
    expect([0, 10, 4123].map(milesText)).toEqual(['0 Seemeilen', '1 Seemeile', '412 Seemeilen']);
    expect(shotsText(0, 0)).toBe('noch keine');
    expect(shotsText(120, 45)).toBe('120, davon 45 Treffer (38 %)');
    // Türme und Zufälle dürfen die Quote nicht über 100 treiben.
    expect(shotsText(3, 5)).toBe('3, davon 5 Treffer (100 %)');
    expect(dateText(0)).toBe('unbekannt');
    expect(dateText(new Date(2026, 11, 25, 9, 5).getTime())).toBe('25.12.2026, 09:05');
  });

  it('nennt jede Stufe jedes Reglers beim Namen', () => {
    expect([0, 0.5, 1, 1.5, 2].map((v) => settingValueText('pirates', v))).toEqual(['keine', 'wenige', 'normal', 'viele', 'sehr viele']);
    expect(settingValueText('sinkLoss', 0)).toBe('nichts');
    expect(settingValueText('enemyDamage', 0.5)).toBe('weniger (50 %)');
    expect(settingValueText('bossHull', 1.5)).toBe('stärker (150 %)');
    expect(settingValueText('bossPace', 0.75)).toBe('seltener (75 %)');
    expect([0.5, 1, 1.5].map((v) => settingValueText('puzzles', v))).toEqual(['leicht', 'mittel', 'knifflig']);
    for (const key of SETTING_KEYS) if (key !== 'puzzles') expect(settingValueText(key, 1)).toBe('normal');
  });
});

describe('Schwierigkeit', () => {
  it('beginnt mit der Stufe "mittel", und die echten Stufen liegen auf den Reglern', () => {
    const game = new Game(testConfig());
    expect(game.settingsInfo()).toMatchObject({ level: 'mittel', pirates: 1, enemyDamage: 1, pvp: false, boss: true, gentle: [], startGold: 100, startShip: 'test', campaign: 'mittel', round: 1 });
    const real = realConfig().settings;
    for (const id of DIFFICULTIES) {
      for (const key of SETTING_KEYS) expect(isSettingValue(key, real.levels[id].values[key]), `${id}.${key}`).toBe(true);
    }
    // Leichter heißt wirklich leichter, schwerer wirklich schwerer.
    for (const key of ['pirates', 'patrols', 'enemyDamage', 'sinkLoss', 'bossHull', 'bossPace'] as const) {
      expect(real.levels.leicht.values[key], key).toBeLessThan(1);
      expect(real.levels.schwer.values[key], key).toBeGreaterThan(1);
    }
    expect(real.startShips).toContain(realConfig().game.startShip);
    expect(real.startGold).toContain(realConfig().game.startGold);
  });

  it('stellt mit einer Stufe alle Regler und erkennt eigene Werte', () => {
    const game = new Game(testConfig());
    expect(game.setSetting('level', 'leicht')).toBe(true);
    const events = game.drainEvents();
    expect(events).toContainEqual({ type: 'settings' });
    expect(events.some((e) => e.type === 'toastAll' && e.text.includes('Leicht'))).toBe(true);
    expect(game.settingsInfo()).toMatchObject({ level: 'leicht', pirates: 0.5, patrols: 0.5, enemyDamage: 0.5, sinkLoss: 0.5, bossHull: 0.75, bossPace: 0.75 });
    game.setSetting('enemyDamage', 1);
    expect(game.settingsInfo().level).toBe('eigen');
    game.setSetting('enemyDamage', 0.5);
    expect(game.settingsInfo().level).toBe('leicht');
    expect(game.setSetting('level', 'unsinn' as never)).toBe(false);
    expect(game.dirty).toBe(true);
  });

  it('macht Kugeln der Gegner schwächer oder stärker, die der Kapitäne nicht', () => {
    for (const [factor, hp] of [[1, 70], [0.5, 85], [1.5, 55]] as const) {
      const game = new Game(withNpcs(), seededRandom(3));
      game.setSetting('enemyDamage', factor);
      const anna = join(game, 'Anna');
      broadsideAt(game, anna);
      expect(anna.hp, `Faktor ${factor}`).toBe(hp);
    }
    // Kämpfe unter Kapitänen bleiben, wie sie sind.
    const game = new Game(testConfig({ pvp: true }), seededRandom(3));
    game.setSetting('enemyDamage', 0.5);
    const anna = join(game, 'Anna');
    const ben = join(game, 'Ben', OPEN.x, OPEN.y + 150);
    game.firePlayer(ben.id, 'left');
    run(game, 0.5);
    expect(anna.hp).toBe(70);
  });

  it('ändert, wie viel beim Versenken verloren geht', () => {
    const lostWith = (factor: number): { holz: number; crew: number } => {
      const game = new Game(withNpcs(), seededRandom(3));
      game.setSetting('sinkLoss', factor);
      const anna = join(game, 'Anna');
      Object.assign(anna, { hp: 5, cargo: { holz: 8 }, crew: 10 });
      broadsideAt(game, anna);
      expect(anna.tally.sunk).toBe(1);
      return { holz: anna.cargo.holz ?? 0, crew: anna.crew };
    };
    // In den Tests: die halbe Ladung und die halbe Crew.
    expect(lostWith(1)).toEqual({ holz: 4, crew: 5 });
    expect(lostWith(0.5)).toEqual({ holz: 6, crew: 7 });
    expect(lostWith(2)).toEqual({ holz: 0, crew: 1 });
    expect(lostWith(0)).toEqual({ holz: 8, crew: 10 });
  });

  it('schickt mehr oder weniger Piraten und Patrouillen aufs Meer', () => {
    const game = new Game(withNpcs(), seededRandom(5));
    const alive = (kind: string): number => game.npcs.list.filter((npc) => npc.kind === kind && npc.alive).length;
    run(game, 5);
    expect([alive('pirate'), alive('patrol')]).toEqual([2, 1]);

    game.setSetting('pirates', 0);
    game.setSetting('patrols', 2);
    run(game, 12);
    expect([alive('pirate'), alive('patrol')]).toEqual([0, 2]);

    game.setSetting('pirates', 1.5);
    game.setSetting('patrols', 0);
    run(game, 20);
    expect([alive('pirate'), alive('patrol')]).toEqual([3, 0]);
    // Jedes Schiff hat seine eigene Nummer.
    expect(new Set(game.npcs.list.map((npc) => npc.id)).size).toBe(game.npcs.list.length);
  });

  it('lässt abgewählte Schiffe erst verschwinden, wenn sie niemand sieht', () => {
    const game = new Game(withNpcs(), seededRandom(5));
    const anna = join(game, 'Anna');
    run(game, 5);
    const one = game.npcs.list.find((npc) => npc.kind === 'pirate' && npc.alive) as Npc;
    Object.assign(one, { x: anna.x + 400, y: anna.y });
    game.setSetting('pirates', 0);
    run(game, 0.2);
    expect(one.alive).toBe(true);
    Object.assign(anna, { x: 1200, y: 200 });
    Object.assign(one, { x: 200, y: 1200 });
    run(game, 0.2);
    expect(one.alive).toBe(false);
    // Ist niemand mehr an Bord, verschwinden auch die übrigen, und es kommen keine neuen.
    game.leave(anna.id);
    run(game, 5);
    expect(game.npcs.list.filter((npc) => npc.kind === 'pirate' && npc.alive)).toHaveLength(0);
  });

  it('erlaubt Kämpfe unter Kapitänen erst nach dem Schalter', () => {
    const game = new Game(testConfig(), seededRandom(3));
    const anna = join(game, 'Anna');
    const ben = join(game, 'Ben', OPEN.x, OPEN.y + 150);
    game.firePlayer(ben.id, 'left');
    run(game, 0.5);
    expect(anna.hp).toBe(100);
    expect(game.setSetting('pvp', true)).toBe(true);
    expect(game.drainEvents().some((e) => e.type === 'toastAll' && e.text.includes('gegenseitig'))).toBe(true);
    run(game, 2);
    game.firePlayer(ben.id, 'left');
    run(game, 0.5);
    expect(anna.hp).toBe(70);
    expect(ben.tally).toMatchObject({ shots: 6, hits: 3 });
  });
});

describe('Schonmodus', () => {
  it('halbiert den Schaden und nimmt beim Versenken nichts weg', () => {
    const game = new Game(withNpcs(), seededRandom(3));
    const anna = join(game, 'Anna');
    expect(game.setGentle(anna.id, true)).toBe(true);
    const events = game.drainEvents();
    expect(events.some((e) => e.type === 'toast' && e.playerId === anna.id && e.text.includes('Schonmodus'))).toBe(true);
    expect(game.settingsInfo().gentle).toEqual([anna.id]);
    broadsideAt(game, anna);
    expect(anna.hp).toBe(85);

    Object.assign(anna, { hp: 4, cargo: { holz: 8 }, crew: 10, gold: 77 });
    const sunk: GameEvent[] = [];
    const npc = game.npcs.list.find((one) => one.kind === 'pirate') as Npc;
    Object.assign(npc, { alive: true, hp: 100, x: anna.x, y: anna.y + 150, heading: 0, speed: 0, reloadLeft: 0 });
    game.fire(npc, 'left');
    sunk.push(...run(game, 0.5));
    expect(anna.tally.sunk).toBe(1);
    expect([anna.cargo.holz, anna.crew, anna.gold]).toEqual([8, 10, 77]);
    const toast = sunk.find((e) => e.type === 'toast' && e.playerId === anna.id && e.text.includes('versenkt'));
    expect(toast && 'text' in toast ? toast.text : '').not.toContain('Verloren');

    expect(game.setGentle(anna.id, false)).toBe(true);
    expect(game.settingsInfo().gentle).toEqual([]);
    expect(game.setGentle(999, true)).toBe(false);
  });

  it('gilt auch zusammen mit der Schwierigkeit', () => {
    const game = new Game(withNpcs(), seededRandom(3));
    game.setSetting('enemyDamage', 0.5);
    const anna = join(game, 'Anna');
    game.setGentle(anna.id, true);
    broadsideAt(game, anna);
    expect(anna.hp).toBe(92.5);
  });
});

describe('Blackbeard und die Einstellungen', () => {
  function bossConfig(change: (config: Config) => void = () => {}): Config {
    const config = testConfig();
    config.boss.firstAfterSeconds = 1;
    config.boss.restSeconds = 2;
    change(config);
    return config;
  }

  function withBay(game: Game): Player {
    const anna = join(game, 'Anna', PORT.x, PORT.y);
    anna.buildings = { haupthaus: 1, lager: 1 };
    return anna;
  }

  const bossShip = (game: Game): Npc | undefined => game.npcs.list.find((npc) => npc.fleet?.group === 'boss' && npc.fleet.role === 'leader');

  it('bleibt fern, solange er abgeschaltet ist', () => {
    const game = new Game(bossConfig(), seededRandom(8));
    game.setSetting('boss', false);
    withBay(game);
    run(game, 6);
    expect(game.boss.info()).toMatchObject({ state: 'quiet', waitsFor: 'off', shipId: 0 });
    game.setSetting('boss', true);
    run(game, 2);
    expect(game.boss.info()).toMatchObject({ state: 'sailing', waitsFor: null });
  });

  it('richtet Zahl und Abstand der Überfälle nach der Länge der Kampagne', () => {
    const config = bossConfig((c) => {
      c.boss.firstAfterSeconds = 100;
      c.boss.restSeconds = 60;
    });
    // In den Tests hat die mittlere Kampagne zwei Überfälle.
    expect(new Game(config).boss.info().maxLevel).toBe(2);
    const short = new Game(config, seededRandom(1), { campaign: 'kurz' });
    expect(short.boss.info().maxLevel).toBe(1);
    expect(short.exportState().boss.nextIn).toBe(50);
    const long = new Game(config, seededRandom(1), { campaign: 'lang', bossPace: 2 });
    expect(long.boss.info().maxLevel).toBe(4);
    expect(long.exportState().boss.nextIn).toBe(50);
    // Die echten Dateien: zwei, drei und fünf Überfälle.
    const real = realConfig();
    expect((['kurz', 'mittel', 'lang'] as const).map((campaign) => new Game(real, seededRandom(1), { campaign }).boss.info().maxLevel)).toEqual([2, 3, 5]);
  });

  it('kommt öfter oder seltener, je nach Regler', () => {
    const paceOf = (pace: number): number => {
      const game = new Game(bossConfig((c) => (c.boss.restSeconds = 60)), seededRandom(8));
      game.setSetting('bossPace', pace);
      withBay(game);
      run(game, 3);
      expect(game.boss.info().state).toBe('sailing');
      // Mitten im Überfall gespeichert: Danach beginnt er mit einer Pause.
      return game.exportState().boss.nextIn;
    };
    expect([paceOf(1), paceOf(2), paceOf(0.5)]).toEqual([60, 30, 120]);
  });

  it('hält mit dem Regler und mit jeder neuen Kampagne mehr aus', () => {
    const hull = (change: (game: Game) => void): number => {
      const game = new Game(bossConfig(), seededRandom(8));
      change(game);
      game.drainEvents();
      withBay(game);
      run(game, 3);
      return bossShip(game)?.maxHp ?? 0;
    };
    const normal = hull(() => {});
    expect(normal).toBeGreaterThan(0);
    expect(hull((game) => game.setSetting('bossHull', 1.5))).toBe(Math.round(normal * 1.5));
    expect(hull((game) => game.newCampaign('mittel'))).toBe(Math.round(normal * 1.25));
  });

  it('beginnt mit einer neuen Kampagne von vorn, und die Kapitäne behalten alles', () => {
    const game = new Game(bossConfig(), seededRandom(8));
    const anna = withBay(game);
    anna.gold = 432;
    anna.deeds.boss = 2;
    run(game, 3);
    expect(game.boss.info().state).toBe('sailing');
    // Ein Spielstand mit besiegtem Piraten.
    const saved = game.exportState();
    saved.boss = { level: 2, defeated: true, nextIn: 5 };
    const won = new Game(bossConfig(), seededRandom(9));
    won.importState(saved);
    expect(won.boss.defeated).toBe(true);
    expect(won.chronicle.victories).toBe(1);
    const fameBefore = won.ranking()[0]?.fame ?? 0;

    won.newCampaign('kurz');
    const events = won.drainEvents();
    expect(events.some((e) => e.type === 'toastAll' && e.text.includes('neue Kampagne'))).toBe(true);
    expect(events).toContainEqual({ type: 'settings' });
    expect(won.boss.info()).toMatchObject({ state: 'quiet', level: 0, maxLevel: 1, shipId: 0 });
    expect(won.settingsInfo()).toMatchObject({ campaign: 'kurz', round: 2 });
    const again = join(won, 'Anna', PORT.x, PORT.y);
    expect([again.gold, again.buildings.haupthaus, again.deeds.boss]).toEqual([432, 1, 2]);
    // Der Ruhm für den Sieg bleibt.
    expect(won.ranking()[0]?.fame).toBe(fameBefore);
    // Und er kommt wirklich wieder.
    run(won, 3);
    expect(won.boss.info().state).toBe('sailing');
  });
});

describe('Statistik', () => {
  it('zählt Spielzeit, Strecke und Auflaufen', () => {
    const game = new Game(testConfig(), seededRandom(2));
    const anna = join(game, 'Anna', 380, 640, 0);
    game.setInput(anna.id, 0, 2);
    run(game, 4);
    expect(anna.aground).toBe(true);
    expect(anna.tally.grounded).toBe(1);
    expect(anna.tally.seconds).toBeCloseTo(4, 1);
    expect(anna.tally.distance).toBeGreaterThan(80);
    expect(anna.tally.distance).toBeLessThan(400);
    // Wer weiter am Land schrammt, läuft nicht immer wieder neu auf.
    run(game, 2);
    expect(anna.tally.grounded).toBe(1);
    expect(game.chronicle.seconds).toBeCloseTo(6, 1);
    // Ohne Kapitän an Bord läuft die Uhr der Bande nicht.
    game.leave(anna.id);
    run(game, 3);
    expect(game.chronicle.seconds).toBeCloseTo(6, 1);
    expect(anna.tally.seconds).toBeCloseTo(6, 1);
  });

  it('rechnet den Gewinn aus dem Handel und merkt sich das beste Geschäft', () => {
    const game = new Game(testConfig(), seededRandom(2));
    const anna = join(game, 'Anna', PORT.x, PORT.y);
    // Holz für 10 gekauft und für 8 verkauft: ein Verlust.
    expect(game.trade(anna.id, 'testhafen', 'holz', 'buy', 5)).toMatchObject({ ok: true, amount: 5 });
    expect(game.trade(anna.id, 'testhafen', 'holz', 'sell', 5)).toMatchObject({ ok: true, amount: 5 });
    expect(anna.tally).toMatchObject({ tradeProfit: -10, bestDeal: 0, bestDealText: '' });
    expect(anna.paid).toEqual({});
    // Beute hat nichts gekostet: Der ganze Erlös ist Gewinn.
    anna.cargo.zucker = 2;
    game.trade(anna.id, 'testhafen', 'zucker', 'sell', 2);
    expect(anna.tally).toMatchObject({ tradeProfit: 40, bestDeal: 50, bestDealText: '2 Zucker in Testhafen' });
    // Gemischte Ladung: der Durchschnitt aus Beute und Kauf.
    anna.cargo.zucker = 1;
    anna.gold = 100;
    game.trade(anna.id, 'testhafen', 'zucker', 'buy', 1);
    expect(anna.paid.zucker).toBe(15);
    game.trade(anna.id, 'testhafen', 'zucker', 'sell', 1);
    expect(anna.tally.tradeProfit).toBe(50);
  });

  it('zählt Kugeln, Treffer und versenkte Schiffe nach Art', () => {
    const game = new Game(withNpcs((c) => (c.npcs.handel = { ...pirate, name: 'Händler', behavior: 'merchant', count: 1 })), seededRandom(4));
    const anna = join(game, 'Anna');
    for (const kind of ['pirate', 'merchant', 'patrol'] as const) {
      const npc = game.npcs.list.find((one) => one.kind === kind) as Npc;
      Object.assign(npc, { alive: true, hp: 10, x: anna.x, y: anna.y - 150, heading: 0, speed: 0, reloadLeft: 9, reloadRight: 9, protectedFor: 0 });
      anna.reloadLeft = 0;
      expect(game.firePlayer(anna.id, 'left')).toBe(true);
      run(game, 0.4);
      expect(npc.alive, kind).toBe(false);
      // Die anderen sollen nicht stören.
      for (const other of game.npcs.list) other.alive = false;
    }
    expect(anna.tally).toMatchObject({ shots: 9, merchants: 1, patrols: 1 });
    expect(anna.tally.hits).toBeGreaterThanOrEqual(3);
    expect(anna.deeds.pirates).toBe(1);

    const stats = game.stats();
    expect(stats.captains).toHaveLength(1);
    expect(stats.captains[0]).toMatchObject({ name: 'Anna', online: true, shots: 9, pirates: 1, merchants: 1, patrols: 1, sunk: 0, loot: 30 });
    expect(stats.crew).toMatchObject({ fortress: 0, fortressName: '', treasures: 0, raidsRepelled: 0, raidsSuffered: 0, victories: 0 });
  });

  it('steht im Spielstand, und ältere Spielstände laden weiter', () => {
    const game = new Game(testConfig(), seededRandom(2));
    const anna = join(game, 'Anna', PORT.x, PORT.y);
    const ben = join(game, 'Ben');
    game.trade(anna.id, 'testhafen', 'holz', 'buy', 3);
    Object.assign(anna.tally, { shots: 12, hits: 5, sunk: 2, grounded: 1, tradeProfit: -7, bestDeal: 30, bestDealText: '3 Zucker in Testhafen', seconds: 100.4, distance: 5000.7 });
    Object.assign(game.chronicle, { seconds: 321.2, treasures: 2, raidsRepelled: 1 });
    game.setSetting('level', 'schwer');
    game.setSetting('pvp', true);
    game.setGentle(ben.id, true);

    const saved = JSON.parse(JSON.stringify(game.exportState())) as Record<string, unknown>;
    const second = new Game(testConfig(), seededRandom(3));
    expect(second.importState(saved)).toBe(2);
    const again = join(second, 'Anna');
    expect(again.tally).toEqual({ ...anna.tally, seconds: 100, distance: 5001 });
    expect(again.paid).toEqual({ holz: 10 });
    expect(second.chronicle).toMatchObject({ seconds: 321, treasures: 2, raidsRepelled: 1 });
    expect(second.settingsInfo()).toMatchObject({ level: 'schwer', pirates: 1.5, pvp: true, gentle: [ben.id] });

    // Ein Spielstand von vor dem Menü, dazu Unsinn in den neuen Feldern.
    const old = JSON.parse(JSON.stringify(saved)) as { players: Record<string, unknown>[]; settings?: unknown; chronicle?: unknown };
    delete old.settings;
    delete old.chronicle;
    for (const p of old.players) {
      delete p.tally;
      delete p.paid;
    }
    const third = new Game(testConfig(), seededRandom(3));
    expect(third.importState(old)).toBe(2);
    expect(join(third, 'Anna').tally).toMatchObject({ shots: 0, seconds: 0, bestDealText: '' });
    expect(third.settingsInfo()).toMatchObject({ level: 'mittel', pvp: false, gentle: [] });

    const broken = JSON.parse(JSON.stringify(saved)) as { players: Record<string, unknown>[]; settings: unknown; chronicle: unknown };
    broken.settings = { pirates: 0.3, patrols: 'viele', pvp: 'ja', gentle: [999, -1, 'x', ben.id], startGold: 5, startShip: 'floss', campaign: 'ewig', round: -3 };
    broken.chronicle = { seconds: -5, treasures: 'viele' };
    (broken.players[0] as { tally: unknown }).tally = { shots: -4, hits: 'x', tradeProfit: Number.NaN, bestDealText: 7 };
    const fourth = new Game(testConfig(), seededRandom(3));
    expect(fourth.importState(broken)).toBe(2);
    expect(fourth.settingsInfo()).toMatchObject({ level: 'mittel', pirates: 1, patrols: 1, pvp: false, gentle: [ben.id], startGold: 100, startShip: 'test', campaign: 'mittel', round: 1 });
    expect(fourth.chronicle).toMatchObject({ seconds: 0, treasures: 0 });
    expect(join(fourth, 'Anna').tally).toMatchObject({ shots: 0, hits: 0, tradeProfit: 0, bestDealText: '' });
  });

  it('lässt neue Kapitäne mit den gewählten Startbedingungen beginnen', () => {
    const game = new Game(testConfig(), seededRandom(2), { startGold: 1000, startShip: 'gross' });
    const anna = join(game, 'Anna');
    expect([anna.gold, anna.shipType, anna.hp]).toEqual([1000, 'gross', anna.stats.hull]);
    // Was nicht zur Auswahl steht, wird nicht übernommen.
    const other = new Game(testConfig(), seededRandom(2), { startGold: 999_999, startShip: 'floss' });
    expect([join(other, 'Ben').gold, other.settingsInfo().startShip]).toEqual([100, 'test']);
  });
});

// ---------------------------------------------------------------------------
// Über das Netz: Spielleiter-Zahl, Einstellungen, Spielstände, neues Spiel
// ---------------------------------------------------------------------------

interface Client {
  ws: WebSocket;
  messages: ServerMsg[];
  send(data: unknown): void;
  next<T extends ServerMsg['type']>(type: T, after?: number): Promise<Extract<ServerMsg, { type: T }>>;
  join(name: string): Promise<WelcomeMsg>;
}

describe('Spielleiter, Spielstände und neues Spiel', () => {
  let server: RunningServer;
  const sockets: WebSocket[] = [];
  let saveDir = '';

  async function start(options: { save?: boolean } = {}): Promise<void> {
    saveDir = saveDir || mkdtempSync(joinPath(tmpdir(), 'piraten-menue-'));
    server = await startServer({
      config: testConfig(),
      clientDir: joinPath(projectRoot, 'client', 'dist'),
      host: '127.0.0.1',
      port: 0,
      gmPin: '4711',
      ...(options.save === false ? {} : { saveFile: joinPath(saveDir, 'spielstand.json') }),
    });
  }

  afterEach(async () => {
    for (const ws of sockets.splice(0)) ws.terminate();
    await server.stop();
    saveDir = '';
  });

  async function connect(): Promise<Client> {
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
    sockets.push(ws);
    const messages: ServerMsg[] = [];
    const waiting: (() => void)[] = [];
    ws.on('message', (data) => {
      messages.push(JSON.parse(data.toString()) as ServerMsg);
      for (const wake of waiting.splice(0)) wake();
    });
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve());
      ws.once('error', reject);
    });
    const client: Client = {
      ws,
      messages,
      send: (data) => ws.send(JSON.stringify(data)),
      async next(type, after = 0) {
        const deadline = Date.now() + 2000;
        for (;;) {
          const found = messages.slice(after).find((m) => m.type === type);
          if (found) return found as never;
          if (Date.now() > deadline) throw new Error(`Keine Nachricht "${type}" bekommen.`);
          await new Promise<void>((resolve) => {
            waiting.push(resolve);
            setTimeout(resolve, 100);
          });
        }
      },
      async join(name) {
        const after = messages.length;
        client.send({ type: 'join', protocol: PROTOCOL_VERSION, name });
        return client.next('welcome', after);
      },
    };
    return client;
  }

  async function captain(name: string): Promise<{ client: Client; welcome: WelcomeMsg }> {
    const client = await connect();
    return { client, welcome: await client.join(name) };
  }

  /** Meldet die Verbindung als Spielleiter an. */
  async function unlock(client: Client): Promise<void> {
    const after = client.messages.length;
    client.send({ type: 'gm', pin: '4711' });
    expect((await client.next('gm', after)).ok).toBe(true);
  }

  it('zeigt allen die Einstellungen, ändern darf nur der Spielleiter', async () => {
    await start();
    const anna = await captain('Anna');
    const ben = await captain('Ben');
    expect(anna.welcome.settings).toMatchObject({ level: 'mittel', gentle: [] });
    expect(anna.welcome.options.levels.map((level) => level.id)).toEqual(['leicht', 'mittel', 'schwer']);
    expect(anna.welcome.options.startShips).toEqual([{ id: 'test', name: 'Testschiff' }, { id: 'gross', name: 'Großes Testschiff' }]);
    expect(anna.welcome.options.startGold).toEqual([100, 300, 1000]);

    // Ohne die Zahl geht nichts.
    for (const msg of [
      { type: 'setting', key: 'level', value: 'leicht' },
      { type: 'gentle', id: ben.welcome.id, on: true },
      { type: 'saveSlot', name: 'Heimlich' },
      { type: 'newGame', mode: 'fresh', startGold: 1000, startShip: 'gross', campaign: 'kurz' },
    ]) {
      const after = anna.client.messages.length;
      anna.client.send(msg);
      expect((await anna.client.next('failed', after)).text).toContain('Spielleiter');
    }
    expect(server.game.settingsInfo().level).toBe('mittel');
    expect(server.game.allPlayers()).toHaveLength(2);

    anna.client.send({ type: 'gm', pin: '0000' });
    expect(await anna.client.next('gm')).toMatchObject({ ok: false });
    await unlock(anna.client);

    anna.client.send({ type: 'setting', key: 'level', value: 'leicht' });
    for (const { client } of [anna, ben]) {
      expect((await client.next('settings')).settings).toMatchObject({ level: 'leicht', enemyDamage: 0.5 });
    }
    // Ben ist kein Spielleiter, auch wenn Anna es ist.
    const afterBen = ben.client.messages.length;
    ben.client.send({ type: 'setting', key: 'pvp', value: true });
    await ben.client.next('failed', afterBen);
    expect(server.game.pvp).toBe(false);

    const afterGentle = ben.client.messages.length;
    anna.client.send({ type: 'gentle', id: ben.welcome.id, on: true });
    expect((await ben.client.next('toast', afterGentle)).text).toContain('Schonmodus');
    expect(server.game.isGentle(ben.welcome.id)).toBe(true);

    ben.client.send({ type: 'stats' });
    const stats = await ben.client.next('stats');
    expect(stats.captains.map((c) => c.name)).toEqual(['Anna', 'Ben']);
    expect(stats.crew.fortress).toBe(0);
  });

  it('sperrt nach vielen falschen Zahlen für eine Weile', async () => {
    await start({ save: false });
    const { client } = await captain('Anna');
    for (let i = 0; i < 8; i++) {
      const after = client.messages.length;
      client.send({ type: 'gm', pin: `10${String(i).padStart(2, '0')}` });
      expect((await client.next('gm', after)).ok).toBe(false);
    }
    const after = client.messages.length;
    client.send({ type: 'gm', pin: '4711' });
    expect(await client.next('gm', after)).toMatchObject({ ok: false, text: expect.stringContaining('warte') });
    // Ohne Speicherdatei gibt es auch keine Spielstände.
    client.send({ type: 'slots' });
    expect(await client.next('slots')).toEqual({ type: 'slots', available: false, slots: [] });
  });

  it('sichert, lädt und löscht Spielstände', async () => {
    await start();
    const anna = await captain('Anna');
    const ben = await captain('Ben');
    await unlock(anna.client);
    (server.game.getPlayer(anna.welcome.id) as Player).gold = 250;

    anna.client.send({ type: 'saveSlot', name: 'Abend 1' });
    expect((await anna.client.next('toast')).text).toContain('Abend 1');
    const list = await anna.client.next('slots');
    expect(list.available).toBe(true);
    expect(list.slots).toHaveLength(1);
    expect(list.slots[0]).toMatchObject({ name: 'Abend 1', auto: false, captains: ['Anna', 'Ben'], bossLevel: 0, bossMax: 2, bossDefeated: false, fortress: 0 });
    expect(Math.abs((list.slots[0]?.savedAt ?? 0) - Date.now())).toBeLessThan(5000);
    const id = list.slots[0]?.id ?? '';

    // Danach geht das Spiel weiter, und ein dritter Kapitän kommt dazu.
    (server.game.getPlayer(anna.welcome.id) as Player).gold = 9;
    const cleo = await captain('Cleo');
    const before = server.game;

    anna.client.send({ type: 'loadSlot', id });
    for (const { client } of [anna, ben, cleo]) expect((await client.next('restart')).text).toContain('Abend 1');
    expect(server.game).not.toBe(before);
    expect(server.game.onlinePlayers()).toHaveLength(0);

    // Alle melden sich auf derselben Verbindung wieder an. Anna hat ihr Gold von damals.
    const again = await anna.client.join('Anna');
    expect(again.you.gold).toBe(250);
    expect(again.id).toBe(anna.welcome.id);
    await ben.client.join('Ben');
    // Cleo gab es damals noch nicht: Sie beginnt neu.
    expect((await cleo.client.join('Cleo')).you.gold).toBe(100);
    expect(server.game.onlinePlayers().map((p) => p.name).sort()).toEqual(['Anna', 'Ben', 'Cleo']);

    // Vor dem Laden hat der Server den laufenden Stand von selbst gesichert.
    const after = anna.client.messages.length;
    anna.client.send({ type: 'slots' });
    const both = (await anna.client.next('slots', after)).slots;
    expect(both.map((slot) => [slot.name, slot.auto])).toEqual([
      ['Vor dem Laden', true],
      ['Abend 1', false],
    ]);
    expect(both[0]?.captains).toEqual(['Anna', 'Ben', 'Cleo']);

    // Anna ist weiter Spielleiterin und löscht den Stand.
    const afterDelete = anna.client.messages.length;
    anna.client.send({ type: 'deleteSlot', id });
    expect((await anna.client.next('slots', afterDelete)).slots.map((slot) => slot.name)).toEqual(['Vor dem Laden']);
    anna.client.send({ type: 'deleteSlot', id });
    expect((await anna.client.next('failed', afterDelete)).text).toContain('nicht mehr');
    anna.client.send({ type: 'loadSlot', id: 'stand-gibtsnicht' });
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(anna.client.messages.slice(afterDelete).filter((m) => m.type === 'failed')).toHaveLength(2);
    // Der laufende Spielstand ist der geladene.
    server.save();
    const file = JSON.parse(readFileSync(joinPath(saveDir, 'spielstand.json'), 'utf8')) as { players: { name: string; gold: number }[] };
    expect(file.players.find((p) => p.name === 'Anna')?.gold).toBe(250);
  });

  it('beginnt ein neues Spiel mit den gewählten Startbedingungen', async () => {
    await start();
    const anna = await captain('Anna');
    const ben = await captain('Ben');
    await unlock(anna.client);
    anna.client.send({ type: 'setting', key: 'level', value: 'schwer' });
    await anna.client.next('settings');
    anna.client.send({ type: 'gentle', id: ben.welcome.id, on: true });
    (server.game.getPlayer(ben.welcome.id) as Player).gold = 5000;
    // Selbst gedichtete Sprüche gehören den Kindern: Sie bleiben auch im neuen Spiel.
    ben.client.send({ type: 'addSaying', taunt: 'Du stinkst wie ein Käse', answer: 'Dann halt dir zu die Näse' });
    const own = [{ id: 'eigen_1', by: 'Ben', taunt: 'Du stinkst wie ein Käse!', answer: 'Dann halt dir zu die Näse!' }];
    for (const { client } of [anna, ben]) expect((await client.next('sayings')).own).toEqual(own);

    // Was nicht zur Auswahl steht, wird abgelehnt.
    anna.client.send({ type: 'newGame', mode: 'fresh', startGold: 555, startShip: 'gross', campaign: 'kurz' });
    expect((await anna.client.next('failed')).text).toContain('Startbedingungen');

    anna.client.send({ type: 'newGame', mode: 'fresh', startGold: 300, startShip: 'gross', campaign: 'kurz' });
    for (const { client } of [anna, ben]) expect((await client.next('restart')).text).toContain('neues Spiel');
    expect(server.game.allPlayers()).toHaveLength(0);

    const fresh = await ben.client.join('Ben');
    expect([fresh.id, fresh.you.gold, fresh.you.shipType]).toEqual([1, 300, 'gross']);
    expect(fresh.fencing.own).toEqual(own);
    // Die Schwierigkeit bleibt, der Schonmodus nicht, und die Kampagne ist die gewählte.
    expect(fresh.settings).toMatchObject({ level: 'schwer', gentle: [], campaign: 'kurz', round: 1, startGold: 300, startShip: 'gross' });
    expect(fresh.boss.maxLevel).toBe(1);
    // Das alte Spiel liegt als Sicherung bereit.
    const slots = new Slots(joinPath(saveDir, 'staende')).list();
    expect(slots.map((slot) => [slot.name, slot.auto, slot.captains])).toEqual([['Vor dem neuen Spiel', true, ['Anna', 'Ben']]]);
    // Das neue Spiel läuft: Ben bekommt wieder Zustandsmeldungen mit seinem Schiff.
    const state = await ben.client.next('state', ben.client.messages.findIndex((m) => m === fresh));
    expect(state.ships.map((s) => s.id)).toEqual([1]);
  });

  it('lässt fremde Sprüche nur den Spielleiter löschen', async () => {
    await start();
    const [anna, ben] = [await captain('Anna'), await captain('Ben')];
    ben.client.send({ type: 'addSaying', taunt: 'Du stinkst wie ein Käse', answer: 'Dann halt dir zu die Näse' });
    await anna.client.next('sayings');
    anna.client.send({ type: 'removeSaying', id: 'eigen_1' });
    expect((await anna.client.next('failed')).text).toContain('Spielleiter');
    await unlock(anna.client);
    const before = ben.client.messages.length;
    anna.client.send({ type: 'removeSaying', id: 'eigen_1' });
    expect((await ben.client.next('sayings', before)).own).toEqual([]);
  });

  it('startet eine neue Kampagne, ohne dass jemand von Bord muss', async () => {
    await start();
    const anna = await captain('Anna');
    const ben = await captain('Ben');
    await unlock(anna.client);
    (server.game.getPlayer(ben.welcome.id) as Player).gold = 777;
    const before = server.game;
    anna.client.send({ type: 'newGame', mode: 'campaign', startGold: 100, startShip: 'test', campaign: 'lang' });
    expect((await ben.client.next('settings')).settings).toMatchObject({ campaign: 'lang', round: 2 });
    expect((await ben.client.next('boss')).boss).toMatchObject({ level: 0, maxLevel: 4 });
    expect(server.game).toBe(before);
    expect(server.game.getPlayer(ben.welcome.id)?.gold).toBe(777);
    expect(ben.client.messages.some((m) => m.type === 'restart')).toBe(false);
  });

  it('merkt sich die Einstellungen über einen Neustart des Servers', async () => {
    await start();
    const { client } = await captain('Anna');
    await unlock(client);
    client.send({ type: 'setting', key: 'level', value: 'leicht' });
    await client.next('settings');
    client.send({ type: 'setting', key: 'pvp', value: true });
    await new Promise((resolve) => setTimeout(resolve, 150));
    const dir = saveDir;
    for (const ws of sockets.splice(0)) ws.terminate();
    await server.stop();
    saveDir = dir;
    await start();
    const again = await captain('Anna');
    expect(again.welcome.settings).toMatchObject({ level: 'leicht', pirates: 0.5, pvp: true });
  });
});

describe('Spielstände auf der Platte', () => {
  it('hebt höchstens zehn mit Namen und drei eigene Sicherungen auf', () => {
    const dir = mkdtempSync(joinPath(tmpdir(), 'piraten-staende-'));
    const slots = new Slots(joinPath(dir, 'staende'));
    const game = new Game(testConfig(), seededRandom(1));
    join(game, 'Anna');
    expect(slots.list()).toEqual([]);
    for (let i = 0; i < MAX_SLOTS; i++) expect(slots.save(`Stand ${i}`, false, game, 1000 + i)).not.toBeNull();
    expect(slots.save('Einer zu viel', false, game, 5000)).toBeNull();
    for (let i = 0; i < 5; i++) expect(slots.save('Sicherung', true, game, 2000 + i)).not.toBeNull();
    const list = slots.list();
    expect(list.filter((slot) => !slot.auto)).toHaveLength(MAX_SLOTS);
    // Von den eigenen Sicherungen bleiben die drei neuesten.
    expect(list.filter((slot) => slot.auto).map((slot) => slot.savedAt)).toEqual([2004, 2003, 2002]);
    // Zwei Stände im selben Augenblick überschreiben sich nicht.
    expect(slots.delete(list.find((slot) => !slot.auto)?.id ?? '')).toBe(true);
    const twin = slots.save('Zwilling', false, game, 1001);
    expect(twin?.id).not.toBe(list.find((slot) => slot.savedAt === 1001)?.id);
    expect(slots.list().filter((slot) => slot.savedAt === 1001)).toHaveLength(2);
  });

  it('übergeht kaputte Dateien und liest nichts außerhalb seines Ordners', () => {
    const dir = mkdtempSync(joinPath(tmpdir(), 'piraten-staende-'));
    const slots = new Slots(joinPath(dir, 'staende'));
    const game = new Game(testConfig(), seededRandom(1));
    join(game, 'Anna');
    const good = slots.save('Gut', false, game, 1000);
    writeFileSync(joinPath(dir, 'staende', 'stand-kaputt.json'), '{ das ist kein JSON');
    writeFileSync(joinPath(dir, 'staende', 'stand-leer.json'), '{"info":{"name":"Leer"}}');
    writeFileSync(joinPath(dir, 'staende', 'notiz.txt'), 'kein Spielstand');
    writeFileSync(joinPath(dir, 'geheim.json'), JSON.stringify({ info: { name: 'Geheim' }, data: { players: [] } }));
    expect(slots.list().map((slot) => slot.name)).toEqual(['Gut']);
    expect(slots.read('../geheim')).toBeNull();
    expect(slots.delete('../geheim')).toBe(false);
    expect(readdirSync(dir)).toContain('geheim.json');
    expect((slots.read(good?.id ?? '') as { players: unknown[] }).players).toHaveLength(1);
    // Ein von Hand geänderter Name wird bereinigt.
    writeFileSync(joinPath(dir, 'staende', 'stand-hand.json'), JSON.stringify({ info: { name: `  ${'x'.repeat(80)}`, savedAt: 'gestern', captains: ['Anna', 7, ''] }, data: { players: [] } }));
    const hand = slots.list().find((slot) => slot.id === 'stand-hand');
    expect(hand).toMatchObject({ savedAt: 0, auto: false, captains: ['Anna'], fortress: 0 });
    expect(hand?.name).toHaveLength(24);
  });
});

describe('Schonmodus, wie er im Spiel eingestellt ist', () => {
  // Entscheidung des Projektinhabers nach dem ersten Spielen: gar kein Schaden,
  // und Patrouillen und Handelsschiffe lassen den Kapitän in Ruhe.
  function setup(): { game: Game; anna: Player } {
    const config = withNpcs((c) => {
      c.settings.gentle = { ...realConfig().settings.gentle };
      c.npcs.handel = { ...pirate, name: 'Händler', behavior: 'merchant', count: 1 };
      for (const def of Object.values(c.npcs)) def.sightRange = 600;
    });
    const game = new Game(config, seededRandom(3));
    const anna = join(game, 'Anna');
    game.setGentle(anna.id, true);
    return { game, anna };
  }

  it('lässt das Schiff unversehrt, egal wer schießt', () => {
    expect(realConfig().settings.gentle).toEqual({ damage: 0, sinkLoss: 0, leftAlone: true });
    const { game, anna } = setup();
    expect(game.drainEvents().some((e) => e.type === 'toast' && e.text.includes('keinen Schaden'))).toBe(true);
    anna.hp = 3;
    for (let i = 0; i < 4; i++) broadsideAt(game, anna);
    expect(anna.hp).toBe(3);
    expect(anna.tally.sunk).toBe(0);
    expect(anna.sunkFor).toBe(0);
  });

  it('wird von Patrouillen und Handelsschiffen in Ruhe gelassen, von Piraten nicht', () => {
    const { game, anna } = setup();
    const ben = join(game, 'Ben', 900, 1100);
    run(game, 3);
    const npc = (kind: string): Npc => game.npcs.list.find((one) => one.kind === kind) as Npc;
    const place = (kind: string): Npc => {
      // Alle anderen bleiben vom Meer, damit nur dieses eine Schiff zählt.
      for (const other of game.npcs.list) Object.assign(other, { alive: false, respawnIn: 9999 });
      const one = npc(kind);
      Object.assign(one, { alive: true, hp: 100, maxHp: 100, x: anna.x, y: anna.y - 150, heading: 0, speed: 0, reloadLeft: 0, reloadRight: 0, protectedFor: 0, path: [] });
      one.grudges.clear();
      return one;
    };
    const attack = (target: Npc, by: Player): void => {
      Object.assign(by, { reloadLeft: 0, heading: 0, protectedFor: 0 });
      game.firePlayer(by.id, 'left');
      run(game, 0.5);
      expect(target.hp).toBeLessThan(100);
    };

    // Anna beschießt ein Handelsschiff und eine Patrouille: Niemand trägt es ihr nach.
    for (const kind of ['merchant', 'patrol']) {
      const target = place(kind);
      attack(target, anna);
      expect(target.grudges.has(anna.id), kind).toBe(false);
      expect(game.npcs.isHunted(anna.id), kind).toBe(false);
      run(game, 6);
      expect(anna.hp).toBe(100);
      expect(anna.wanted).toBe(false);
      // Das Schiff hat nicht einmal gefeuert: Beide Breitseiten sind geladen geblieben.
      expect([target.reloadLeft, target.reloadRight], kind).toEqual([0, 0]);
    }

    // Für Ben ohne Schonmodus gilt die alte Regel: Die Patrouille setzt ihm nach.
    const patrol = place('patrol');
    Object.assign(ben, { x: anna.x + 40, y: anna.y });
    attack(patrol, ben);
    expect(patrol.grudges.has(ben.id)).toBe(true);
    expect(game.npcs.isHunted(ben.id)).toBe(true);

    // Ein Pirat greift auch Anna an, richtet aber nichts aus.
    Object.assign(ben, { x: 1200, y: 200 });
    const robber = place('pirate');
    Object.assign(robber, { y: anna.y + 150 });
    let shotAt = false;
    for (let i = 0; i < 200 && !shotAt; i++) {
      game.step();
      shotAt = game.ballStates().length > 0;
    }
    expect(shotAt).toBe(true);
    run(game, 3);
    expect(anna.hp).toBe(100);
  });
});

describe('Hilfen: Preisbuch und Logbuch', () => {
  const port = (id: string, name: string, prices: Record<string, [number, number]>): PortInfo => ({
    id,
    name,
    nation: 'Testland',
    flag: 'england',
    info: '',
    view: 'england',
    governor: true,
    letters: true,
    fort: { x: 0, y: 0 },
    dock: { x: 0, y: 0 },
    prices: Object.fromEntries(Object.entries(prices).map(([good, [buy, sell]]) => [good, { buy, sell }])),
  });
  const ports = [
    port('a', 'Port Royal', { zucker: [10, 8], tuch: [22, 18] }),
    port('b', 'Tortuga', { zucker: [24, 20], tuch: [30, 25] }),
    port('c', 'Willemstad', { zucker: [22, 18], tuch: [18, 15] }),
    port('d', 'Portobelo', { zucker: [26, 22], tuch: [44, 38] }),
  ];
  const here = ports[0] as PortInfo;

  it('rät nur zu Häfen, in denen der Kapitän schon war', () => {
    // Nur der eigene Hafen ist bekannt: kein Vergleich.
    expect(priceTip(ports, ['a'], here, 'zucker')).toEqual({ buy: null, sell: null });
    // Zucker ist hier am billigsten, in Tortuga bringt er mehr.
    expect(priceTip(ports, ['a', 'b'], here, 'zucker')).toEqual({ buy: null, sell: { port: 'Tortuga', price: 20 } });
    // Portobelo zahlt am meisten, aber dort war der Kapitän noch nicht.
    expect(priceTip(ports, ['a', 'b', 'c'], here, 'zucker').sell).toEqual({ port: 'Tortuga', price: 20 });
    expect(priceTip(ports, ['a', 'b', 'c', 'd'], here, 'zucker').sell).toEqual({ port: 'Portobelo', price: 22 });
    // Tuch gibt es in Willemstad billiger, in Portobelo bringt es am meisten.
    expect(priceTip(ports, ['a', 'b', 'c', 'd'], here, 'tuch')).toEqual({ buy: { port: 'Willemstad', price: 18 }, sell: { port: 'Portobelo', price: 38 } });
    // Eine Ware, die es hier nicht gibt.
    expect(priceTip(ports, ['a', 'b'], here, 'holz')).toEqual({ buy: null, sell: null });
    expect(bestPrices(ports, ['a', 'c'], 'tuch')).toEqual({ buy: 18, sell: 18 });
    expect(bestPrices(ports, ['a', 'b', 'c', 'd'], 'tuch')).toEqual({ buy: 18, sell: 38 });
    // Mit eigenen Preisen, z. B. weil der Kapitän in Portobelo geachtet ist.
    const own = (one: PortInfo, good: string): PortPrice | undefined => (one.id === 'd' && good === 'tuch' ? { buy: 40, sell: 40 } : one.prices[good]);
    expect(priceTip(ports, ['a', 'b', 'c', 'd'], here, 'tuch', own).sell).toEqual({ port: 'Portobelo', price: 40 });
    expect(bestPrices(ports, ['a', 'd'], 'tuch', own)).toEqual({ buy: 22, sell: 40 });
  });

  it('schreibt im Logbuch, wie lange etwas her ist', () => {
    expect([0, 59_000, 60_000, 12 * 60_000, 60 * 60_000, 3 * 3600_000].map(agoText)).toEqual(['gerade eben', 'gerade eben', 'vor 1 Minute', 'vor 12 Minuten', 'vor 1 Stunde', 'vor 3 Stunden']);
  });

  it('erklärt jede Aufgabe der Kapitänsprüfung', () => {
    for (const task of EXAM_TASKS) {
      expect(EXAM_TEXT[task].name.length, task).toBeGreaterThan(5);
      expect(EXAM_TEXT[task].how.length, task).toBeGreaterThan(30);
    }
  });
});
