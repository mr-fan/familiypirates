import { describe, expect, it } from 'vitest';
import type { Config } from '../server/src/config.ts';
import { Game, type GameEvent, type Player } from '../server/src/game.ts';
import { loadSave, writeSave } from '../server/src/save.ts';
import { realConfig, seededRandom, testConfig } from './helpers.ts';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as joinPath } from 'node:path';

// Auf der Testkarte liegt die Insel bei 512 bis 768, das Hafenbecken um (224, 672).
const OPEN = { x: 300, y: 1050 };
const PORT = { x: 224, y: 672 };
/** Plätze im Wasser, von denen aus man an den beiden Schatzorten graben kann. */
const DIG_SPOT: Record<string, { x: number; y: number }> = {
  Südfels: { x: 640, y: 860 },
  Westfels: { x: 420, y: 640 },
};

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

function huntConfig(change: (config: Config) => void = () => {}): Config {
  const config = testConfig();
  config.events.hunt.pauseSeconds = 1;
  change(config);
  return config;
}

/** Startet ein Spiel, in dem gleich eine Suche läuft. */
function startHunt(change: (config: Config) => void = () => {}, seed = 7): { game: Game; anna: Player } {
  const game = new Game(huntConfig(change), seededRandom(seed));
  const anna = join(game, 'Anna');
  run(game, 1.5);
  return { game, anna };
}

/** Lässt den Kapitän alle Teile einsammeln, die im Meer treiben oder in der Taverne liegen. */
function collectAll(game: Game, player: Player): void {
  for (let round = 0; round < 6; round++) {
    const hunt = game.quests.info().hunt;
    if (!hunt) return;
    const piece = hunt.pieces.find((p) => p.where === 'bottle' || p.where === 'tavern');
    if (!piece) return;
    if (piece.where === 'bottle') {
      Object.assign(player, { x: piece.x, y: piece.y });
      run(game, 0.1);
    } else {
      Object.assign(player, PORT);
      player.gold += 100;
      expect(game.quests.buyPiece(player)).toEqual({ ok: true });
    }
  }
}

describe('Schatzkarte', () => {
  it('beginnt nach der Pause mit drei verteilten Teilen und einer Meldung an alle', () => {
    const game = new Game(huntConfig(), seededRandom(7));
    join(game, 'Anna');
    expect(game.quests.info().hunt).toBeNull();
    const events = run(game, 1.5);
    const hunt = game.quests.info().hunt;
    expect(hunt?.pieces).toHaveLength(3);
    // Ohne Piraten auf der Karte: zwei Flaschen im Meer, ein Teil in der Taverne.
    expect(hunt?.pieces.map((p) => p.where).sort()).toEqual(['bottle', 'bottle', 'tavern']);
    for (const piece of hunt?.pieces ?? []) {
      if (piece.where === 'bottle') expect(game.world.isLandAt(piece.x ?? 0, piece.y ?? 0)).toBe(false);
    }
    expect(events.some((e) => e.type === 'toastAll')).toBe(true);
    expect(events.some((e) => e.type === 'quests')).toBe(true);
  });

  it('verrät den Schatzort weder in der Liste für alle noch ohne die ganze Karte', () => {
    const { game, anna } = startHunt();
    const everything = JSON.stringify([game.quests.info(), game.youState(anna)]);
    for (const landmark of game.world.landmarks) {
      expect(everything).not.toContain(landmark.name);
      expect(everything).not.toContain(landmark.hint);
    }
    expect(game.youState(anna).map).toEqual({ hints: ['', '', ''], target: null });
  });

  it('gibt für jedes Teil einen Hinweis und erst mit allen dreien das Ziel', () => {
    const { game, anna } = startHunt();
    const hunt = game.quests.info().hunt;
    const index = hunt?.pieces.findIndex((p) => p.where === 'bottle') ?? -1;
    const bottle = hunt?.pieces[index];
    Object.assign(anna, { x: (bottle?.x ?? 0) + 30, y: bottle?.y ?? 0 });
    const events = run(game, 0.1);
    expect(events.some((e) => e.type === 'toastAll' && e.text.includes('Flaschenpost'))).toBe(true);
    expect(events.some((e) => e.type === 'you' && e.playerId === anna.id)).toBe(true);

    let map = game.youState(anna).map;
    expect(map.hints.filter((h) => h !== '')).toHaveLength(1);
    expect(map.hints[index]).not.toBe('');
    expect(map.target).toBeNull();
    expect(game.quests.info().hunt?.pieces[index]).toEqual({ where: 'player', holderId: anna.id, holderName: 'Anna' });

    collectAll(game, anna);
    map = game.youState(anna).map;
    expect(map.hints.every((h) => h !== '')).toBe(true);
    expect(map.hints[0]).toContain('auf der Testinsel');
    expect(Object.keys(DIG_SPOT)).toContain(map.target?.name);
  });

  it('verkauft ein Teil in der Taverne nur im Hafen und nur gegen genug Gold', () => {
    const { game, anna } = startHunt();
    expect(game.quests.buyPiece(anna)).toEqual({ ok: false, problem: 'port' });
    Object.assign(anna, PORT);
    anna.gold = 10;
    expect(game.quests.buyPiece(anna)).toEqual({ ok: false, problem: 'gold' });
    anna.gold = 100;
    expect(game.quests.buyPiece(anna)).toEqual({ ok: true });
    expect(anna.gold).toBe(60);
    expect(game.quests.buyPiece(anna)).toEqual({ ok: false, problem: 'notForSale' });
  });

  it('lässt nur mit der ganzen Karte und nur am richtigen Ort graben', () => {
    const { game, anna } = startHunt();
    Object.assign(anna, DIG_SPOT['Südfels']);
    expect(game.quests.dig(anna)).toEqual({ ok: false, problem: 'incomplete' });
    collectAll(game, anna);
    const target = game.youState(anna).map.target;
    if (!target) throw new Error('Ziel fehlt');
    const wrong = Object.keys(DIG_SPOT).find((name) => name !== target.name) ?? '';
    Object.assign(anna, DIG_SPOT[wrong]);
    expect(game.quests.dig(anna)).toEqual({ ok: false, problem: 'wrongPlace' });

    Object.assign(anna, DIG_SPOT[target.name]);
    const gold = anna.gold;
    game.drainEvents();
    expect(game.quests.dig(anna)).toEqual({ ok: true });
    const events = game.drainEvents();
    expect(anna.gold).toBe(gold + 100);
    expect(events.find((e) => e.type === 'scene')).toMatchObject({ playerId: anna.id, picture: 'schatzsuche', title: 'Schatz gefunden!' });
    expect(events.some((e) => e.type === 'fx' && e.kind === 'dig')).toBe(true);
    // Die Karte ist verbraucht, nach der Pause beginnt eine neue Suche.
    expect(game.quests.info().hunt).toBeNull();
    expect(game.youState(anna).map).toEqual({ hints: ['', '', ''], target: null });
    run(game, 1.5);
    expect(game.quests.info().hunt?.id).toBe(2);
  });

  it('teilt den Schatz gleichmäßig unter allen, die ein Teil beigesteuert haben', () => {
    const { game, anna } = startHunt();
    const ben = join(game, 'Ben', OPEN.x + 100, OPEN.y);
    const carla = join(game, 'Carla', 1100, 200);
    // Ben fischt eine Flasche und gibt sie Anna. Anna holt den Rest.
    const bottle = game.quests.info().hunt?.pieces.find((p) => p.where === 'bottle');
    Object.assign(ben, { x: bottle?.x, y: bottle?.y });
    run(game, 0.1);
    const index = game.quests.info().hunt?.pieces.findIndex((p) => p.holderId === ben.id) ?? -1;
    expect(index).toBeGreaterThanOrEqual(0);

    Object.assign(anna, { x: ben.x + 1000, y: ben.y });
    expect(game.quests.givePiece(ben, index, anna.id)).toEqual({ ok: false, problem: 'far' });
    expect(game.quests.givePiece(ben, index, ben.id)).toEqual({ ok: false, problem: 'unknown' });
    expect(game.quests.givePiece(anna, index, ben.id)).toEqual({ ok: false, problem: 'notYours' });
    Object.assign(anna, { x: ben.x + 200, y: ben.y });
    expect(game.quests.givePiece(ben, index, anna.id)).toEqual({ ok: true });
    expect(game.youState(ben).map.hints.every((h) => h === '')).toBe(true);

    collectAll(game, anna);
    const target = game.youState(anna).map.target;
    if (!target) throw new Error('Ziel fehlt');
    Object.assign(anna, DIG_SPOT[target.name]);
    const before = [anna.gold, ben.gold, carla.gold];
    game.drainEvents();
    expect(game.quests.dig(anna)).toEqual({ ok: true });
    const events = game.drainEvents();
    expect([anna.gold, ben.gold, carla.gold]).toEqual([(before[0] ?? 0) + 100, (before[1] ?? 0) + 100, before[2]]);
    // Beide Helfer sehen das Szenenbild, Carla bekommt nur eine kurze Meldung.
    expect(events.filter((e) => e.type === 'scene').map((e) => e.playerId).sort()).toEqual([anna.id, ben.id].sort());
    expect(events.some((e) => e.type === 'toast' && e.playerId === carla.id && e.text.includes('Schatz'))).toBe(true);
  });

  it('nimmt ein Teil in Zahlung: Wer verkauft, teilt später nicht mit', () => {
    const { game, anna } = startHunt();
    const ben = join(game, 'Ben', OPEN.x + 100, OPEN.y);
    const bottle = game.quests.info().hunt?.pieces.find((p) => p.where === 'bottle');
    Object.assign(ben, { x: bottle?.x, y: bottle?.y });
    run(game, 0.1);
    const index = game.quests.info().hunt?.pieces.findIndex((p) => p.holderId === ben.id) ?? -1;
    expect(game.quests.sellPiece(ben, index)).toEqual({ ok: false, problem: 'port' });
    Object.assign(ben, PORT);
    const gold = ben.gold;
    expect(game.quests.sellPiece(ben, index)).toEqual({ ok: true });
    expect(ben.gold).toBe(gold + 20);
    expect(game.quests.info().hunt?.pieces[index]).toEqual({ where: 'tavern', portId: 'testhafen' });
    expect(game.quests.sellPiece(ben, index)).toEqual({ ok: false, problem: 'notYours' });

    Object.assign(ben, OPEN);
    collectAll(game, anna);
    const target = game.youState(anna).map.target;
    if (!target) throw new Error('Ziel fehlt');
    Object.assign(anna, DIG_SPOT[target.name]);
    const benGold = ben.gold;
    expect(game.quests.dig(anna)).toEqual({ ok: true });
    expect(ben.gold).toBe(benGold);
  });

  it('gibt dem, der einen Piraten versenkt, das Teil von Bord', () => {
    const { game, anna } = startHunt((config) => {
      config.npcs.pirat = { name: 'Pirat', behavior: 'pirate', ship: 'test', count: 1, sightRange: 0, respawnSeconds: 5, lootGold: [10, 10], lootCargo: [0, 0] };
    });
    expect(game.quests.info().hunt?.pieces.map((p) => p.where).sort()).toEqual(['bottle', 'pirate', 'tavern']);
    const pirate = game.npcs.list.find((npc) => npc.kind === 'pirate');
    if (!pirate) throw new Error('Pirat fehlt');
    // Der Pirat liegt quer vor Annas Kanonen und hat kaum noch Rumpf.
    Object.assign(pirate, { x: anna.x, y: anna.y - 150, hp: 5, sails: 0, speed: 0 });
    game.firePlayer(anna.id, 'left');
    const events = run(game, 1);
    expect(pirate.alive).toBe(false);
    expect(game.quests.info().hunt?.pieces.some((p) => p.where === 'player' && p.holderId === anna.id)).toBe(true);
    expect(events.some((e) => e.type === 'toastAll' && e.text.includes('Piraten'))).toBe(true);
  });

  it('lässt ein Teil wieder im Meer treiben, wenn sein Besitzer lange fort ist', () => {
    const { game, anna } = startHunt();
    const ben = join(game, 'Ben', OPEN.x + 100, OPEN.y);
    const bottle = game.quests.info().hunt?.pieces.find((p) => p.where === 'bottle');
    Object.assign(ben, { x: bottle?.x, y: bottle?.y });
    run(game, 0.1);
    Object.assign(anna, PORT);
    game.leave(ben.id);
    run(game, 20);
    expect(game.quests.info().hunt?.pieces.some((p) => p.holderId === ben.id)).toBe(true);
    run(game, 11);
    expect(game.quests.info().hunt?.pieces.some((p) => p.holderId === ben.id)).toBe(false);
    expect(game.quests.info().hunt?.pieces.filter((p) => p.where === 'bottle')).toHaveLength(2);
  });

  it('führt manchmal zu einem verschollenen Verwandten, der in die Bucht des Kapitäns zieht', () => {
    const { game, anna } = startHunt((config) => {
      config.events.hunt.familyChances = [1];
    });
    expect(game.quests.info().hunt?.kind).toBe('family');
    collectAll(game, anna);
    const map = game.youState(anna).map;
    expect(map.hints[0]).toContain('Rettung');
    Object.assign(anna, DIG_SPOT[map.target?.name ?? '']);
    const gold = anna.gold;
    game.drainEvents();
    expect(game.quests.dig(anna)).toEqual({ ok: true });
    expect(anna.gold).toBe(gold + 50);
    // Einer der beiden Verwandten aus der Testkarte ist gefunden und steht im Stammbaum.
    expect(anna.family).toHaveLength(1);
    const relative = game.relativeInfos.find((one) => one.id === anna.family[0]);
    const scene = game.drainEvents().find((e) => e.type === 'scene');
    // Jeder Verwandte hat sein eigenes Bild am Strand.
    expect(scene).toMatchObject({ picture: `gefunden_${relative?.id}`, title: `${relative?.name} gefunden!`, say: { who: relative?.id, kind: 'gefunden', turn: 0 } });
    // Im Text steht, was er oder sie in der Bucht bewirkt.
    expect(scene && 'text' in scene ? scene.text : '').toContain(relative?.benefit);
    expect(game.youState(anna).family).toEqual(anna.family);
    expect(game.ranking()[0]?.family).toEqual(anna.family);
  });

  it('findet für einen Kapitän mit vollständiger Familie die Verwandten der anderen', () => {
    const { game, anna } = startHunt((config) => {
      config.events.hunt.familyChances = [1];
    });
    const ben = join(game, 'Ben');
    anna.family = ['tante', 'onkel'];
    collectAll(game, anna);
    Object.assign(anna, DIG_SPOT[game.youState(anna).map.target?.name ?? '']);
    game.drainEvents();
    expect(game.quests.dig(anna)).toEqual({ ok: true });
    // Anna hatte schon alle: Der Gefundene gehört zu Ben, obwohl der nicht geholfen hat.
    expect(anna.family).toHaveLength(2);
    expect(ben.family).toHaveLength(1);
    const events = game.drainEvents();
    expect(events.filter((e) => e.type === 'scene').map((e) => e.playerId)).toEqual([anna.id]);
    const told = events.find((e) => e.type === 'toast' && e.playerId === ben.id);
    expect(told && 'text' in told ? told.text : '').toMatch(/Anna hat deine[n]? (Tante|Onkel) gefunden! (Sie|Er) wohnt jetzt in deiner Bucht/);
    // Gold bekommt, wer geholfen hat. Ruhm für die Rettung auch.
    expect(anna.deeds.relatives).toBe(1);
    expect(ben.deeds.relatives).toBe(0);
  });

  it('schickt keinen Hilferuf mehr, wenn niemandem jemand fehlt', () => {
    const config = huntConfig((c) => {
      c.events.hunt.familyChances = [1];
    });
    const game = new Game(config, seededRandom(7));
    const anna = join(game, 'Anna');
    anna.family = ['tante', 'onkel'];
    run(game, 1.5);
    expect(game.quests.info().hunt?.kind).toBe('treasure');
  });

  it('schickt umso öfter einen Hilferuf, je mehr Verwandte noch fehlen', () => {
    // Wie oft in 400 Suchen ein Hilferuf kommt, wenn dem Kapitän so viele fehlen.
    const share = (family: string[], online = true): number => {
      const config = huntConfig((c) => {
        // Zwei Verwandte in der Testkarte: Fehlt einer, 25 %, fehlen beide, 75 %.
        c.events.hunt.familyChances = [0.25, 0.75];
      });
      let calls = 0;
      for (let seed = 1; seed <= 400; seed++) {
        const game = new Game(config, seededRandom(seed));
        const anna = join(game, 'Anna');
        anna.family = [...family];
        if (!online) game.leave(anna.id);
        run(game, 1.5);
        if (game.quests.info().hunt?.kind === 'family') calls++;
      }
      return calls / 400;
    };
    const both = share([]);
    const one = share(['tante']);
    expect(both).toBeGreaterThan(0.68);
    expect(both).toBeLessThan(0.82);
    expect(one).toBeGreaterThan(0.18);
    expect(one).toBeLessThan(0.32);
    expect(share(['tante', 'onkel'])).toBe(0);
    // Spielt gerade niemand, dem jemand fehlt, zählen die Kapitäne, die nicht da sind.
    expect(share([], false)).toBeGreaterThan(0.68);
  });

  it('richtet sich nach dem Kapitän, dem unter den Spielenden am meisten fehlt', () => {
    const config = huntConfig((c) => {
      c.events.hunt.familyChances = [0, 1];
    });
    // Anna fehlt einer (Chance 0), Ben fehlen beide (Chance 1): Solange Ben spielt, kommt der Hilferuf.
    const withBen = new Game(config, seededRandom(5));
    join(withBen, 'Anna').family = ['tante'];
    join(withBen, 'Ben');
    run(withBen, 1.5);
    expect(withBen.quests.info().hunt?.kind).toBe('family');
    // Ist Ben nicht da, zählt Anna allein.
    const alone = new Game(config, seededRandom(5));
    join(alone, 'Anna').family = ['tante'];
    alone.leave(join(alone, 'Ben').id);
    run(alone, 1.5);
    expect(alone.quests.info().hunt?.kind).toBe('treasure');
  });

  it('nimmt für mehr fehlende Verwandte, als die Liste lang ist, den letzten Wert', () => {
    const { game } = startHunt((config) => {
      config.events.hunt.familyChances = [1];
    });
    // Zwei fehlen, die Liste hat nur einen Eintrag.
    expect(game.quests.info().hunt?.kind).toBe('family');
  });

  it('macht aus einem Hilferuf einen Schatz, wenn inzwischen alle gefunden sind', () => {
    const { game, anna } = startHunt((config) => {
      config.events.hunt.familyChances = [1];
    });
    expect(game.quests.info().hunt?.kind).toBe('family');
    collectAll(game, anna);
    Object.assign(anna, DIG_SPOT[game.youState(anna).map.target?.name ?? '']);
    anna.family = ['tante', 'onkel'];
    anna.feasted = true;
    const gold = anna.gold;
    game.drainEvents();
    expect(game.quests.dig(anna)).toEqual({ ok: true });
    expect(anna.gold).toBe(gold + 100);
    expect(game.drainEvents().find((e) => e.type === 'scene')).toMatchObject({ picture: 'schatzsuche' });
    expect(anna.deeds).toMatchObject({ treasures: 1, relatives: 0 });
  });

  it('feiert ein Fest, sobald die Familie eines Kapitäns vollständig ist: einmal und nur für ihn', () => {
    const { game, anna } = startHunt();
    const ben = join(game, 'Ben');
    game.drainEvents();
    anna.family = ['tante'];
    expect(run(game, 1.2).filter((e) => e.type === 'scene')).toEqual([]);
    anna.family = ['tante', 'onkel'];
    const events = run(game, 1.2);
    expect(events.filter((e) => e.type === 'scene')).toEqual([expect.objectContaining({ playerId: anna.id, picture: 'piratenfest_mann', title: 'Die Familie ist wieder vereint!' })]);
    expect(events).toContainEqual({ type: 'toast', playerId: ben.id, text: 'Die Familie von Anna ist wieder vereint. In der Bucht wird gefeiert!' });
    expect(anna.feasted).toBe(true);
    expect(ben.feasted).toBe(false);
    // Kein zweites Fest, auch nicht nach dem Laden.
    expect(run(game, 2).filter((e) => e.type === 'scene')).toEqual([]);
    const again = new Game(huntConfig(), seededRandom(3));
    again.importState(game.exportState());
    const back = again.join('Anna', anna.token);
    expect(back.ok && back.player.family).toEqual(['tante', 'onkel']);
    expect(run(again, 2).filter((e) => e.type === 'scene')).toEqual([]);
  });

  it('zeigt beim Fest die Kapitänin, wenn der Spieler das so eingestellt hat', () => {
    const { game, anna } = startHunt();
    const ben = join(game, 'Ben');
    game.drainEvents();
    game.setCaptain(anna.id, true);
    // Sie selbst und die Rangliste erfahren es, damit der Stammbaum bei allen stimmt.
    expect(game.drainEvents()).toEqual([{ type: 'you', playerId: anna.id }, { type: 'ranking' }]);
    expect(game.youState(anna).female).toBe(true);
    expect(game.ranking().map((entry) => [entry.name, entry.female])).toEqual(expect.arrayContaining([['Anna', true], ['Ben', false]]));
    // Dieselbe Wahl noch einmal ändert nichts.
    game.setCaptain(anna.id, true);
    game.setCaptain(999, true);
    expect(game.drainEvents()).toEqual([]);
    anna.family = ['tante', 'onkel'];
    ben.family = ['tante', 'onkel'];
    const scenes = run(game, 1.2).filter((e) => e.type === 'scene');
    expect(scenes.map((e) => [e.playerId, e.picture])).toEqual(expect.arrayContaining([[anna.id, 'piratenfest_frau'], [ben.id, 'piratenfest_mann']]));
    // Die Wahl steht im Spielstand.
    const again = new Game(huntConfig(), seededRandom(3));
    again.importState(game.exportState());
    expect(again.allPlayers().map((one) => one.female)).toEqual([true, false]);
  });

  it('nimmt für einen Verwandten ohne eigenes Bild das allgemeine', () => {
    const { game, anna } = startHunt((config) => {
      config.events.hunt.familyChances = [1];
      config.events.hunt.relatives = [{ id: 'vetter', name: 'Vetter', female: false, role: 'der Fischer', bonus: 'crew', value: 1, good: '' }];
    });
    collectAll(game, anna);
    Object.assign(anna, DIG_SPOT[game.youState(anna).map.target?.name ?? '']);
    game.drainEvents();
    expect(game.quests.dig(anna)).toEqual({ ok: true });
    expect(game.drainEvents().find((e) => e.type === 'scene')).toMatchObject({ picture: 'verwandter_mann', title: 'Vetter gefunden!' });
  });

  it('lässt unbekannte Verwandte aus einem Spielstand weg', () => {
    const { game, anna } = startHunt();
    anna.family = ['onkel'];
    const state = JSON.parse(JSON.stringify(game.exportState())) as { players: { family?: unknown; feasted?: unknown }[] };
    state.players[0]!.family = ['onkel', 'onkel', 'vetter', 7];
    state.players[0]!.feasted = 'ja';
    const again = new Game(huntConfig(), seededRandom(3));
    again.importState(state);
    expect(again.allPlayers()[0]).toMatchObject({ family: ['onkel'], feasted: false });
    // Ein Spielstand von früher, der noch keine Familie kennt, lädt auch.
    delete state.players[0]!.family;
    delete state.players[0]!.feasted;
    const older = new Game(huntConfig(), seededRandom(3));
    older.importState(state);
    expect(older.allPlayers()[0]).toMatchObject({ family: [], feasted: false });
  });

  it('übersteht Speichern und Laden und verkraftet kaputte Angaben', () => {
    const { game, anna } = startHunt();
    const bottle = game.quests.info().hunt?.pieces.find((p) => p.where === 'bottle');
    Object.assign(anna, { x: bottle?.x, y: bottle?.y });
    run(game, 0.1);
    const file = joinPath(mkdtempSync(joinPath(tmpdir(), 'piraten-')), 'stand.json');
    writeSave(file, game.exportState());

    const again = new Game(huntConfig(), seededRandom(99));
    const loaded = loadSave(file);
    if (loaded.status !== 'ok') throw new Error('Spielstand nicht geladen');
    again.importState(loaded.data);
    const back = join(again, 'Anna');
    expect(again.quests.info().hunt?.id).toBe(1);
    expect(again.quests.info().hunt?.pieces).toEqual(game.quests.info().hunt?.pieces);
    expect(again.youState(back).map).toEqual(game.youState(anna).map);

    for (const broken of [null, 5, { hunt: 'x' }, { hunt: { landmarkId: 'gibt_es_nicht', pieces: [] } }, { hunt: { landmarkId: 'suedfels', pieces: [1, 2, 3] } }]) {
      const fresh = new Game(huntConfig(), seededRandom(3));
      const state = game.exportState() as unknown as Record<string, unknown>;
      state.quests = broken;
      expect(() => fresh.importState(state)).not.toThrow();
      expect(fresh.quests.info().hunt).toBeNull();
      join(fresh, 'Dora');
      run(fresh, 1.5);
      expect(fresh.quests.info().hunt).not.toBeNull();
    }
    // Ein Teil bei einem Kapitän, den es nicht mehr gibt, treibt wieder im Meer.
    const state = game.exportState();
    const piece = state.quests.hunt?.pieces.find((p) => p.where === 'player');
    if (piece) piece.holderId = 4711;
    const fresh = new Game(huntConfig(), seededRandom(3));
    fresh.importState(state);
    expect(fresh.quests.info().hunt?.pieces.every((p) => p.where !== 'player')).toBe(true);
  });

  it('führt nie zweimal hintereinander an denselben Ort', () => {
    const { game, anna } = startHunt();
    let last = '';
    for (let round = 0; round < 6; round++) {
      collectAll(game, anna);
      const name = game.youState(anna).map.target?.name ?? '';
      expect(name).not.toBe('');
      expect(name).not.toBe(last);
      last = name;
      Object.assign(anna, DIG_SPOT[name]);
      expect(game.quests.dig(anna)).toEqual({ ok: true });
      run(game, 1.5);
    }
  });

  it('liegt auf der echten Karte an Orten, an denen man graben kann', () => {
    const config = realConfig();
    const game = new Game(config, seededRandom(1));
    expect(game.world.landmarks.length).toBe(24);
    // Jeder Name kommt nur einmal vor: Beim Hilferuf ist er der entscheidende Hinweis.
    expect(new Set(game.world.landmarks.map((one) => one.name)).size).toBe(24);
    // Die ganze Karte ist dabei: Jeder Hafen hat einen Schatzort in erreichbarer Nähe.
    for (const port of game.ports) {
      const nearest = Math.min(...game.world.landmarks.map((one) => Math.hypot(one.px - port.dock.x, one.py - port.dock.y)));
      expect(nearest / 64, port.name).toBeLessThan(36);
    }
    const reach = config.events.hunt.digRange * 0.75;
    for (const landmark of game.world.landmarks) {
      // Irgendwo im Umkreis muss freies Wasser für ein großes Schiff sein.
      let found = false;
      for (let angle = 0; angle < 2 * Math.PI && !found; angle += Math.PI / 16) {
        const x = landmark.px + Math.cos(angle) * reach;
        const y = landmark.py + Math.sin(angle) * reach;
        const resolved = game.world.resolveCircle(x, y, 40);
        found = !resolved.hit && Math.hypot(resolved.x - landmark.px, resolved.y - landmark.py) <= config.events.hunt.digRange;
      }
      expect(found, landmark.name).toBe(true);
      // Nicht im sicheren Becken eines Hafens oder einer Bucht: Dort stünde schon etwas.
      for (const port of game.ports) {
        expect(Math.hypot(landmark.px - (port.fort.x + 1) * 64, landmark.py - (port.fort.y + 1) * 64), landmark.name).toBeGreaterThan(200);
      }
    }
  });
});

describe('Gesuchte und billige Waren', () => {
  /** Nur die Sorte, um die es geht, und davon most zugleich. */
  function marketGame(kind: 'wanted' | 'cheap', most = 1, seed = 11): Game {
    const config = realConfig();
    Object.assign(config.events.demand, { pauseSeconds: 1, seconds: 20, most: kind === 'wanted' ? most : 0 });
    Object.assign(config.events.bargain, { pauseSeconds: 1, seconds: 20, most: kind === 'cheap' ? most : 0 });
    config.npcs = {};
    return new Game(config, seededRandom(seed));
  }

  function firstOffer(game: Game) {
    const offer = game.quests.info().market[0];
    const port = game.ports.find((p) => p.id === offer?.portId);
    const base = offer && port?.prices[offer.goodId];
    if (!offer || !port || !base) throw new Error('kein Angebot');
    return { offer, port, base };
  }

  it('hebt den Verkaufspreis in einem Hafen und erzählt davon in der Taverne', () => {
    const game = marketGame('wanted');
    expect(game.quests.info().market).toEqual([]);
    run(game, 1.5);
    const { offer, port, base } = firstOffer(game);
    expect(offer.kind).toBe('wanted');
    expect(offer.sell).toBe(Math.round(base.sell * 1.8));
    expect(offer.sell).toBeLessThanOrEqual(offer.buy);
    expect(game.quests.priceAt(port, offer.goodId)).toEqual({ buy: offer.buy, sell: offer.sell });
    expect(game.quests.info().rumours.join(' ')).toContain(`${port.name} sucht dringend`);
    // Die festen Preise des Hafens bleiben unverändert, auch für andere Waren.
    expect(port.prices[offer.goodId]).toEqual(base);

    const anna = join(game, 'Anna', port.dock.x, port.dock.y);
    anna.cargo[offer.goodId] = 3;
    anna.gold = 1000;
    // Was die Stadt sucht, verkauft sie nicht. Sonst gäbe es Ansehen fürs Hin- und Herhandeln.
    expect(game.trade(anna.id, port.id, offer.goodId, 'buy', 1)).toEqual({ ok: false, problem: 'soldOut' });
    expect(game.trade(anna.id, port.id, offer.goodId, 'sell', 3)).toMatchObject({ ok: true, gold: 3 * offer.sell });
    expect(anna.gold).toBe(1000 + 3 * offer.sell);

    run(game, 19.8);
    expect(game.quests.info().market).toEqual([]);
    expect(game.quests.priceAt(port, offer.goodId)).toEqual(base);
  });

  it('senkt den Kaufpreis, wenn es etwas billig gibt, aber nie unter den Verkaufspreis', () => {
    const game = marketGame('cheap');
    run(game, 1.5);
    const { offer, port, base } = firstOffer(game);
    expect(offer.kind).toBe('cheap');
    expect(offer.buy).toBe(Math.round(base.buy * 0.6));
    expect(offer.sell).toBeLessThanOrEqual(offer.buy);
    expect(game.quests.info().rumours.join(' ')).toContain('besonders billig');
    const anna = join(game, 'Anna', port.dock.x, port.dock.y);
    anna.gold = 1000;
    expect(game.trade(anna.id, port.id, offer.goodId, 'buy', 2)).toMatchObject({ ok: true, gold: -2 * offer.buy });
  });

  it('kennt mehrere zugleich, aber höchstens eins je Hafen', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const config = realConfig();
      Object.assign(config.events.demand, { pauseSeconds: 2 });
      Object.assign(config.events.bargain, { pauseSeconds: 2 });
      config.npcs = {};
      const game = new Game(config, seededRandom(seed));
      run(game, 12);
      const market = game.quests.info().market;
      expect(market.filter((one) => one.kind === 'wanted')).toHaveLength(2);
      expect(market.filter((one) => one.kind === 'cheap')).toHaveLength(2);
      expect(new Set(market.map((one) => one.portId)).size).toBe(4);
    }
  });

  it('lohnt sich immer: Gesuchtes gibt es woanders billiger, Billiges bringt woanders mehr', () => {
    for (let seed = 1; seed <= 12; seed++) {
      for (const kind of ['wanted', 'cheap'] as const) {
        const game = marketGame(kind, 1, seed);
        run(game, 1.5);
        const { offer } = firstOffer(game);
        const others = game.ports.filter((p) => p.id !== offer.portId).map((p) => p.prices[offer.goodId]);
        if (kind === 'wanted') expect(Math.min(...others.map((price) => price?.buy ?? Infinity))).toBeLessThan(offer.sell);
        else expect(Math.max(...others.map((price) => price?.sell ?? 0))).toBeGreaterThan(offer.buy);
      }
    }
  });
});

describe('Schatzflotte', () => {
  function fleetConfig(change: (config: Config) => void = () => {}): Config {
    const config = testConfig();
    config.events.fleet.firstAfterSeconds = 1;
    change(config);
    return config;
  }

  it('wartet, bis jemand mitspielt, und meldet sich dann bei allen', () => {
    const game = new Game(fleetConfig(), seededRandom(5));
    run(game, 3);
    expect(game.quests.info().fleet).toBeNull();
    expect(game.npcs.list).toHaveLength(0);
    join(game, 'Anna', PORT.x, PORT.y);
    const events = run(game, 31);
    expect(game.quests.info().fleet).not.toBeNull();
    expect(events.some((e) => e.type === 'toastAll' && e.text.includes('Schatzflotte gesichtet'))).toBe(true);
    expect(game.quests.info().rumours.join(' ')).toContain('Schatzflotte');
  });

  it('ist umso stärker, je mehr Kapitäne mitspielen', () => {
    for (const [players, escorts, hull] of [
      [1, 1, 200],
      [3, 3, 400],
    ] as const) {
      const game = new Game(fleetConfig(), seededRandom(5));
      for (let i = 0; i < players; i++) join(game, `Kapitän ${i + 1}`, PORT.x, PORT.y);
      run(game, 1.5);
      const ships = game.npcs.list.filter((npc) => npc.fleet);
      const galleon = ships.find((npc) => npc.fleet?.role === 'leader');
      expect(ships.filter((npc) => npc.fleet?.role === 'escort')).toHaveLength(escorts);
      expect(galleon?.maxHp).toBe(hull);
      expect(galleon?.def.lootGold).toEqual([90 * players, 90 * players]);
      const info = game.shipInfos().find((ship) => ship.id === galleon?.id);
      expect(info).toMatchObject({ kind: 'merchant', nation: 'spanien', maxHp: hull, name: 'Schatzgaleone' });
      expect(game.shipInfos().filter((ship) => ship.kind === 'patrol' && ship.nation === 'spanien')).toHaveLength(escorts);
    }
  });

  it('fährt ihren Weg zu Ende und verschwindet, wenn niemand sie aufhält', () => {
    const game = new Game(fleetConfig(), seededRandom(5));
    join(game, 'Anna', PORT.x, PORT.y);
    const events = run(game, 40);
    expect(events.some((e) => e.type === 'toastAll' && e.text.includes('entkommen'))).toBe(true);
    expect(game.quests.info().fleet).toBeNull();
    expect(game.npcs.list).toHaveLength(0);
    expect(game.shipInfos().filter((ship) => ship.kind !== 'player')).toHaveLength(0);
  });

  it('teilt die Beute der Galeone unter allen, die getroffen haben', () => {
    const game = new Game(fleetConfig((config) => {
      config.events.fleet.maxEscorts = 0;
      config.events.fleet.everySeconds = 5;
      // Die Galeone kriecht nur, damit sie vor den Kanonen bleibt.
      if (config.ships.gross) config.ships.gross.maxSpeed = 4;
    }), seededRandom(5));
    const anna = join(game, 'Anna', PORT.x, PORT.y);
    const ben = join(game, 'Ben', PORT.x + 40, PORT.y);
    run(game, 1.5);
    const galleon = game.npcs.list.find((npc) => npc.fleet?.role === 'leader');
    if (!galleon) throw new Error('Galeone fehlt');
    // Beide liegen südlich der Galeone, Kurs Osten, und feuern nach links (Norden).
    Object.assign(galleon, { x: 640, y: 1000, hp: 15, sails: 0, speed: 0 });
    Object.assign(anna, { x: 600, y: 1150, heading: 0 });
    Object.assign(ben, { x: 680, y: 1150, heading: 0 });
    const gold = [anna.gold, ben.gold];
    game.drainEvents();
    game.firePlayer(anna.id, 'left');
    game.firePlayer(ben.id, 'left');
    const events = run(game, 1);
    expect(galleon.alive).toBe(false);
    // 90 Gold je Spieler, zwei Spieler: 180 Gold, also 90 für jeden.
    expect([anna.gold - (gold[0] ?? 0), ben.gold - (gold[1] ?? 0)]).toEqual([90, 90]);
    expect(events.some((e) => e.type === 'toastAll' && e.text.includes('Anna') && e.text.includes('Ben') && e.text.includes('teilen'))).toBe(true);
    // Ohne Geleit ist die Flotte damit vorbei, und nach der Pause kommt die nächste.
    run(game, 1);
    expect(game.npcs.list).toHaveLength(0);
    run(game, 6);
    expect(game.npcs.list.some((npc) => npc.fleet?.role === 'leader' && npc.alive)).toBe(true);
  });

  it('wehrt sich: Das Geleit jagt den, der die Galeone beschießt', () => {
    const game = new Game(fleetConfig(), seededRandom(5));
    const anna = join(game, 'Anna', PORT.x, PORT.y);
    run(game, 1.5);
    const galleon = game.npcs.list.find((npc) => npc.fleet?.role === 'leader');
    const escort = game.npcs.list.find((npc) => npc.fleet?.role === 'escort');
    if (!galleon || !escort) throw new Error('Flotte fehlt');
    Object.assign(anna, { x: galleon.x, y: galleon.y - 200, heading: 0 });
    game.firePlayer(anna.id, 'right');
    run(game, 0.6);
    expect(galleon.hp).toBeLessThan(galleon.maxHp);
    expect(escort.grudges.has(anna.id)).toBe(true);
    expect(galleon.grudges.has(anna.id)).toBe(true);
  });

  it('kommt auf der echten Karte bis ans Ziel, das Geleit bleibt dabei', () => {
    const config = realConfig();
    config.events.fleet.firstAfterSeconds = 1;
    config.npcs = {};
    const game = new Game(config, seededRandom(21));
    const port = game.ports[0];
    for (const name of ['Anna', 'Ben', 'Papa']) join(game, name, port?.dock.x, port?.dock.y);
    run(game, 1.5);
    const galleon = game.npcs.list.find((npc) => npc.fleet?.role === 'leader');
    const escorts = game.npcs.list.filter((npc) => npc.fleet?.role === 'escort');
    if (!galleon) throw new Error('Galeone fehlt');
    expect(escorts).toHaveLength(3);
    let seconds = 0;
    let far = 0;
    let samples = 0;
    while (game.quests.info().fleet && seconds < 900) {
      run(game, 1);
      seconds++;
      for (const escort of escorts) {
        samples++;
        if (Math.hypot(escort.x - galleon.x, escort.y - galleon.y) > 500) far++;
      }
    }
    // Lang genug, um sie abzufangen, aber keine Ewigkeit.
    expect(seconds).toBeGreaterThan(120);
    expect(seconds).toBeLessThan(600);
    expect(far / samples).toBeLessThan(0.1);
    expect(game.npcs.list).toHaveLength(0);
  }, 60_000);
});
