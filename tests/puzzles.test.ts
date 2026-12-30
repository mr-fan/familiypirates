import { describe, expect, it } from 'vitest';
import type { Config } from '../server/src/config.ts';
import { Game, type GameEvent, type Player } from '../server/src/game.ts';
import type { DigInfo, LockInfo, MazeInfo, PuzzleInfo, PuzzleKind, PuzzleLook } from '../shared/protocol.ts';
import { DIRECTIONS, PICK_RANGE, pinHeight } from '../shared/puzzle.ts';
import { realConfig, seededRandom, testConfig } from './helpers.ts';

/** Im Wasser vor dem Südfels der Testkarte. */
const SPOT = { x: 640, y: 860 };

/** Ein Spiel, in dem Anna mit der ganzen Karte am Schatzort liegt. Ben hat ein Teil beigesteuert. */
function setup(puzzle: PuzzleKind, look: PuzzleLook, options: { kind?: 'treasure' | 'family'; level?: number; seed?: number; change?: (config: Config) => void } = {}): { game: Game; anna: Player; ben: Player } {
  const config = testConfig();
  for (const landmark of config.world.landmarks) Object.assign(landmark, { puzzle, look });
  options.change?.(config);
  const game = new Game(config, seededRandom(options.seed ?? 5));
  const [anna, ben] = ['Anna', 'Ben'].map((name) => {
    const result = game.join(name);
    if (!result.ok) throw new Error(result.code);
    return result.player;
  }) as [Player, Player];
  Object.assign(anna, SPOT, { heading: 0 });
  if (options.level !== undefined) game.setSetting('puzzles', options.level);
  const piece = { where: 'player', x: 0, y: 0, portId: '', holderId: anna.id, contributors: [anna.id] };
  game.quests.importState({ nextHuntId: 9, hunt: { id: 8, kind: options.kind ?? 'treasure', landmarkId: 'suedfels', roll: 0, pieces: [piece, piece, { ...piece, contributors: [ben.id] }] } });
  game.drainEvents();
  return { game, anna, ben };
}

function step(game: Game, seconds: number): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds * game.tickRate); i++) {
    game.step();
    events.push(...game.drainEvents());
  }
  return events;
}

const last = (events: GameEvent[]): PuzzleInfo | undefined => events.flatMap((e) => (e.type === 'puzzle' ? [e.puzzle] : [])).at(-1);
function state<T extends PuzzleInfo>(game: Game, player: Player): T {
  const info = game.puzzles.current(player);
  if (!info) throw new Error('Es läuft kein Rätsel');
  return info as T;
}

/** Der kürzeste Weg durchs Labyrinth, als Richtungen. */
function route(info: MazeInfo, goal = info.goal): number[] {
  const from = new Map<number, { cell: number; dir: number }>();
  const queue = [info.at];
  for (let here = queue.shift(); here !== undefined && here !== goal; here = queue.shift()) {
    for (const [dir, { dx, dy, bit }] of DIRECTIONS.entries()) {
      const next = here + dx + dy * info.cols;
      if (!(Number.parseInt(info.cells[here] ?? '0', 16) & bit) || from.has(next) || next === info.at) continue;
      from.set(next, { cell: here, dir });
      queue.push(next);
    }
  }
  const way: number[] = [];
  for (let cell = goal; cell !== info.at; ) {
    const before = from.get(cell);
    if (!before) throw new Error('Kein Weg');
    way.unshift(before.dir);
    cell = before.cell;
  }
  return way;
}

/** Der erste Zeitpunkt, zu dem der Stift im grünen Bereich steht. */
function goodMoment(info: LockInfo): number {
  for (let ms = 0; ms < info.seconds * 1000; ms += 10) {
    const height = pinHeight(ms, info.seconds);
    if (height > info.low + 0.02 && height < info.high - 0.02) return ms;
  }
  throw new Error('Der Stift kommt nie ins Grüne');
}

describe('Rätsel am Schatzort', () => {
  it('beginnt nur mit der ganzen Karte und am richtigen Ort', () => {
    const { game, anna, ben } = setup('dig', 'strand');
    Object.assign(ben, SPOT);
    expect(game.puzzles.start(ben)).toEqual({ ok: false, problem: 'incomplete' });
    Object.assign(anna, { x: 300, y: 1050 });
    expect(game.puzzles.start(anna)).toEqual({ ok: false, problem: 'wrongPlace' });
    expect(game.puzzles.act(anna, { action: 'dig', cell: 3 })).toBe(false);
    Object.assign(anna, SPOT);
    expect(game.puzzles.start(anna)).toEqual({ ok: true });
    expect(last(game.drainEvents())).toMatchObject({ kind: 'dig', state: 'running', place: 'Südfels', relative: '', level: 'mittel' });
  });

  it('hält das Schiff fest und schützt es, bis der Kapitän aufhört', () => {
    const { game, anna } = setup('dig', 'strand');
    anna.sails = 2;
    anna.speed = 90;
    game.puzzles.start(anna);
    game.setInput(anna.id, 1, 2);
    step(game, 1);
    expect(anna).toMatchObject({ speed: 0, sails: 0, x: SPOT.x, y: SPOT.y });
    expect(anna.protectedFor).toBeGreaterThan(0.5);
    expect(game.firePlayer(anna.id, 'both')).toBe(false);
    game.puzzles.act(anna, { action: 'leave' });
    expect(last(game.drainEvents())?.state).toBe('left');
    game.setInput(anna.id, 0, 2);
    expect(anna.sails).toBe(2);
  });

  it('wartet auf den Kapitän: Nach einer Pause geht es genau dort weiter', () => {
    const { game, anna } = setup('dig', 'strand');
    game.puzzles.start(anna);
    game.puzzles.act(anna, { action: 'dig', cell: 0 });
    const before = state<DigInfo>(game, anna).holes;
    game.puzzles.act(anna, { action: 'leave' });
    expect(game.puzzles.current(anna)).toBeNull();
    game.puzzles.start(anna);
    expect(state<DigInfo>(game, anna).holes).toEqual(before);
    // Auch wenn die Verbindung abreißt.
    game.leave(anna.id);
    step(game, 0.2);
    game.join('Anna', anna.token);
    Object.assign(anna, SPOT);
    game.puzzles.start(anna);
    expect(state<DigInfo>(game, anna).holes).toEqual(before);
  });

  it('macht von selbst Pause, wenn lange nichts passiert', () => {
    const { game, anna } = setup('dig', 'strand', { change: (config) => { config.puzzles.idleSeconds = 10; } });
    game.puzzles.start(anna);
    const events = step(game, 11);
    expect(last(events)?.state).toBe('left');
    expect(events.some((e) => e.type === 'toast' && e.text.includes('wartet hier auf dich'))).toBe(true);
  });

  it('richtet sich nach der Stufe des Spielleiters, im Schonmodus ist es immer leicht', () => {
    const { game, anna, ben } = setup('dig', 'strand');
    expect(game.puzzles.levelFor(anna.id)).toBe('mittel');
    game.setSetting('level', 'schwer');
    expect(game.puzzles.levelFor(anna.id)).toBe('schwer');
    game.setGentle(ben.id, true);
    expect([game.puzzles.levelFor(anna.id), game.puzzles.levelFor(ben.id)]).toEqual(['schwer', 'leicht']);
    game.setSetting('level', 'leicht');
    expect(game.puzzles.levelFor(anna.id)).toBe('leicht');
  });

  it('vergräbt niemanden: Beim Hilferuf wartet ein Labyrinth oder eine verschlossene Hütte', () => {
    for (const [puzzle, look, expected] of [
      ['dig', 'strand', { kind: 'lock', look: 'huette' }],
      ['lock', 'truhe', { kind: 'lock', look: 'huette' }],
      ['maze', 'hoehle', { kind: 'maze', look: 'hoehle' }],
    ] as const) {
      const { game, anna } = setup(puzzle, look, { kind: 'family' });
      expect(game.youState(anna).map.target?.puzzle).toBe(expected.kind);
      game.puzzles.start(anna);
      expect(state(game, anna)).toMatchObject({ ...expected, relative: 'tante' });
    }
  });

  it('hat auf der echten Karte Labyrinthe, Strände und Schlösser', () => {
    const { landmarks } = realConfig().world;
    const count = (kind: PuzzleKind): number => landmarks.filter((one) => one.puzzle === kind).length;
    expect([count('maze'), count('dig'), count('lock')]).toEqual([6, 14, 4]);
  });
});

describe('Heiß oder kalt', () => {
  /** Gräbt der Reihe nach, bis die Truhe da ist. Gibt alle Meldungen des letzten Lochs zurück. */
  function digAll(game: Game, anna: Player): GameEvent[] {
    const { cols, rows } = state<DigInfo>(game, anna);
    for (let cell = 0; cell < cols * rows; cell++) {
      game.drainEvents();
      game.puzzles.act(anna, { action: 'dig', cell });
      const events = game.drainEvents();
      if (last(events)?.state === 'solved') return events;
    }
    throw new Error('Keine Truhe gefunden');
  }

  it('findet die Truhe nie auf Anhieb, verrät ihren Platz nicht und teilt am Ende den Schatz', () => {
    for (let seed = 1; seed < 30; seed++) {
      const { game, anna, ben } = setup('dig', 'strand', { seed });
      const gold = [anna.gold, ben.gold];
      game.puzzles.start(anna);
      game.puzzles.act(anna, { action: 'dig', cell: 0 });
      const info = state<DigInfo>(game, anna);
      expect(info.holes).toHaveLength(1);
      expect(info.holes[0]?.heat).not.toBe('schatz');
      expect(JSON.stringify(info)).not.toContain('chest');
      const events = digAll(game, anna);
      expect(events.some((e) => e.type === 'scene' && e.playerId === anna.id && e.text.includes('hat gegraben'))).toBe(true);
      expect(events.some((e) => e.type === 'scene' && e.playerId === ben.id)).toBe(true);
      expect(anna.gold - (gold[0] ?? 0)).toBe(ben.gold - (gold[1] ?? 0));
      expect(game.quests.info().hunt).toBeNull();
      expect(game.puzzles.holds(anna.id)).toBe(false);
    }
  });

  it('nennt es heißer, je näher das Loch liegt', () => {
    const { game, anna } = setup('dig', 'strand', { level: 1 });
    game.puzzles.start(anna);
    const { cols } = state<DigInfo>(game, anna);
    const holes = digAll(game, anna).flatMap((e) => (e.type === 'puzzle' && e.puzzle.kind === 'dig' ? [e.puzzle.holes] : [])).at(-1) ?? [];
    const chest = holes.at(-1)?.cell ?? 0;
    const order = ['schatz', 'heiss', 'warm', 'lau', 'kalt'];
    const apart = (cell: number): number => Math.hypot((cell % cols) - (chest % cols), Math.floor(cell / cols) - Math.floor(chest / cols));
    const sorted = [...holes].sort((a, b) => apart(a.cell) - apart(b.cell)).map((hole) => order.indexOf(hole.heat));
    expect(sorted).toEqual([...sorted].sort((a, b) => a - b));
    // Fundstücke kommen vor, aber jedes nur einmal.
    const junk = holes.flatMap((hole) => (hole.junk ? [hole.junk] : []));
    expect(junk.length).toBeGreaterThan(0);
    expect(new Set(junk).size).toBe(junk.length);
  });

  it('sagt auf der schweren Stufe nur wärmer oder kälter', () => {
    const { game, anna } = setup('dig', 'strand', { level: 1.5 });
    game.puzzles.start(anna);
    const holes = digAll(game, anna).flatMap((e) => (e.type === 'puzzle' && e.puzzle.kind === 'dig' ? [e.puzzle.holes] : [])).at(-1) ?? [];
    for (const hole of holes.slice(1)) expect(['waermer', 'kaelter', 'gleich', 'heiss', 'schatz']).toContain(hole.heat);
  });

  it('gräbt kein Feld zweimal und keins außerhalb', () => {
    const { game, anna } = setup('dig', 'strand');
    game.puzzles.start(anna);
    expect(game.puzzles.act(anna, { action: 'dig', cell: 4 })).toBe(true);
    expect(game.puzzles.act(anna, { action: 'dig', cell: 4 })).toBe(false);
    expect(game.puzzles.act(anna, { action: 'dig', cell: 999 })).toBe(false);
    // Eingaben zu einem anderen Rätsel zählen nicht.
    expect(game.puzzles.act(anna, { action: 'step', dir: 1 })).toBe(false);
  });

  it('zahlt für wenige Löcher etwas extra, und der Papagei zeigt nach vielen, wo es liegt', () => {
    let extra = 0;
    let helped = 0;
    for (let seed = 1; seed < 40; seed++) {
      const { game, anna } = setup('dig', 'strand', { seed, level: 0.5 });
      game.puzzles.start(anna);
      const { cols, rows } = state<DigInfo>(game, anna);
      expect(game.puzzles.act(anna, { action: 'hint' })).toBe(false);
      // Von hinten nach vorn graben, bis Hilfe kommt oder die Truhe da ist.
      let solved: PuzzleInfo | undefined;
      for (let cell = cols * rows - 1; cell >= 0 && !solved; cell--) {
        game.puzzles.act(anna, { action: 'dig', cell });
        const info = last(game.drainEvents());
        if (info?.state === 'solved') solved = info;
        else if (info?.hint) {
          expect(game.puzzles.act(anna, { action: 'hint' })).toBe(true);
          const zone = state<DigInfo>(game, anna).zone;
          expect(zone).toHaveLength(9);
          game.drainEvents();
          for (const one of zone) if (!solved && game.puzzles.act(anna, { action: 'dig', cell: one })) solved = [last(game.drainEvents())].find((i) => i?.state === 'solved');
          expect(solved).toBeDefined();
          helped++;
        }
      }
      if (solved?.kind !== 'dig') throw new Error('nicht gelöst');
      expect(solved.coins).toBe(Math.max(0, Math.min(5, 7 - solved.holes.length)));
      if (solved.coins > 0) extra++;
    }
    expect(helped).toBeGreaterThan(5);
    expect(extra).toBeGreaterThan(0);
  });
});

describe('Labyrinth', () => {
  it('hat immer einen Weg zum Ziel, und alle Münzen sind erreichbar', () => {
    for (const level of [0.5, 1, 1.5]) {
      for (let seed = 1; seed < 40; seed++) {
        const { game, anna } = setup('maze', 'tempel', { seed, level });
        game.puzzles.start(anna);
        const info = state<MazeInfo>(game, anna);
        expect(info.cells).toHaveLength(info.cols * info.rows);
        expect(info.dark).toBe(level === 1.5);
        const way = route(info);
        // Der Weg soll sich lohnen.
        expect(way.length).toBeGreaterThanOrEqual(info.cols * 1.6);
        expect(new Set(info.money).size).toBe(info.money.length);
        for (const coin of info.money) expect(route(info, coin).length).toBeGreaterThan(0);
        // Offene Seiten passen zusammen und führen nie aus dem Labyrinth hinaus.
        for (let cell = 0; cell < info.cells.length; cell++) {
          for (const [dir, { dx, dy, bit }] of DIRECTIONS.entries()) {
            if (!(Number.parseInt(info.cells[cell] ?? '0', 16) & bit)) continue;
            const x = (cell % info.cols) + dx;
            const y = Math.floor(cell / info.cols) + dy;
            expect(x >= 0 && y >= 0 && x < info.cols && y < info.rows).toBe(true);
            expect(Number.parseInt(info.cells[y * info.cols + x] ?? '0', 16) & (DIRECTIONS[(dir + 2) % 4]?.bit ?? 0)).not.toBe(0);
          }
        }
      }
    }
  });

  it('geht nicht durch Wände, sammelt Münzen ein und endet am Ziel', () => {
    const { game, anna, ben } = setup('maze', 'hoehle');
    const gold = anna.gold;
    game.puzzles.start(anna);
    let info = state<MazeInfo>(game, anna);
    const wall = DIRECTIONS.findIndex(({ bit }) => !(Number.parseInt(info.cells[info.at] ?? '0', 16) & bit));
    expect(game.puzzles.act(anna, { action: 'step', dir: wall })).toBe(false);
    for (const dir of route(info, info.money[0])) expect(game.puzzles.act(anna, { action: 'step', dir })).toBe(true);
    info = state<MazeInfo>(game, anna);
    expect(info.coins).toBeGreaterThanOrEqual(1);
    expect(info.money.length + info.coins).toBe(4);
    game.drainEvents();
    for (const dir of route(info)) game.puzzles.act(anna, { action: 'step', dir });
    const events = game.drainEvents();
    const end = last(events);
    expect(end?.state).toBe('solved');
    const scene = events.find((e) => e.type === 'scene' && e.playerId === ben.id);
    expect(scene && 'text' in scene ? scene.text : '').toContain(`davon ${(end?.coins ?? 0) * 10} extra fürs Rätsel`);
    expect(anna.gold - gold).toBeGreaterThanOrEqual(100 + (end?.coins ?? 0) * 10);
  });

  it('zeigt auf Wunsch ein Stück des richtigen Wegs', () => {
    const { game, anna } = setup('maze', 'lava', { change: (config) => { config.puzzles.levels.mittel.maze.hintAfter = 2; } });
    game.puzzles.start(anna);
    const [first = 0] = route(state<MazeInfo>(game, anna));
    expect(state(game, anna).hint).toBe(false);
    for (const dir of [first, (first + 2) % 4]) game.puzzles.act(anna, { action: 'step', dir });
    expect(state(game, anna).hint).toBe(true);
    game.puzzles.act(anna, { action: 'hint' });
    const { trail } = state<MazeInfo>(game, anna);
    expect(trail.length).toBeGreaterThan(5);
    game.puzzles.act(anna, { action: 'step', dir: first });
    expect(state<MazeInfo>(game, anna).trail).toEqual(trail.slice(1));
  });
});

describe('Schloss knacken', () => {
  it('lässt sich mit dem richtigen Winkel im richtigen Moment öffnen', () => {
    for (const level of [0.5, 1, 1.5]) {
      for (let seed = 1; seed < 25; seed++) {
        const { game, anna } = setup('lock', 'truhe', { seed, level });
        game.puzzles.start(anna);
        const angles: number[] = [0];
        for (let pin = 0; pin < 3; pin++) {
          const info = state<LockInfo>(game, anna);
          expect(Math.abs(info.angle)).toBeLessThanOrEqual(PICK_RANGE);
          // Man muss jedes Mal wirklich drehen.
          expect(Math.abs(info.angle - (angles.at(-1) ?? 0))).toBeGreaterThan(info.tolerance);
          angles.push(info.angle);
          expect(info.set).toBe(pin);
          expect(game.puzzles.act(anna, { action: 'pick', angle: info.angle, ms: goodMoment(info) })).toBe(true);
        }
        const end = last(game.drainEvents());
        expect(end).toMatchObject({ state: 'solved', coins: 3 });
      }
    }
  });

  it('lässt bei einem Fehler nur diesen Stift fallen, und ein falscher Winkel zählt nicht', () => {
    const { game, anna } = setup('lock', 'truhe');
    game.puzzles.start(anna);
    let info = state<LockInfo>(game, anna);
    game.puzzles.act(anna, { action: 'pick', angle: info.angle, ms: goodMoment(info) });
    info = state<LockInfo>(game, anna);
    expect(game.puzzles.act(anna, { action: 'pick', angle: info.angle > 0 ? -79 : 79, ms: goodMoment(info) })).toBe(false);
    expect(game.puzzles.act(anna, { action: 'pick', angle: info.angle, ms: 0 })).toBe(true);
    expect(state(game, anna)).toMatchObject({ set: 1, last: 'miss' });
  });

  it('glaubt keine Zeit, die nicht zur Uhr des Servers passt', () => {
    const { game, anna } = setup('lock', 'truhe');
    game.puzzles.start(anna);
    const info = state<LockInfo>(game, anna);
    const late = goodMoment(info) + Math.ceil(info.seconds * 1000) * 3;
    expect(game.puzzles.act(anna, { action: 'pick', angle: info.angle, ms: late })).toBe(false);
    step(game, late / 1000);
    expect(game.puzzles.act(anna, { action: 'pick', angle: info.angle, ms: late })).toBe(true);
    expect(state(game, anna)).toMatchObject({ set: 1, last: 'set' });
  });

  it('wird nach ein paar Fehlern mit Hilfe des Papageien leichter', () => {
    const { game, anna } = setup('lock', 'huette');
    game.puzzles.start(anna);
    for (let i = 0; i < 3; i++) game.puzzles.act(anna, { action: 'pick', angle: state<LockInfo>(game, anna).angle, ms: 0 });
    const before = state<LockInfo>(game, anna);
    expect(before.hint).toBe(true);
    game.puzzles.act(anna, { action: 'hint' });
    const after = state<LockInfo>(game, anna);
    expect(after.high - after.low).toBeGreaterThan(before.high - before.low);
    expect(after.tolerance).toBeGreaterThan(before.tolerance);
    expect(after.hint).toBe(false);
  });
});
