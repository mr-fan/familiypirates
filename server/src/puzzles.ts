// Die Rätsel am Schatzort. Der Ort bestimmt die Art:
//   maze  Labyrinth in Höhlen und Tempeln, mit den Pfeiltasten hindurch
//   dig   heiß oder kalt am Strand, der Papagei sagt, wie nah man ist
//   lock  Schloss knacken an Wracks und Hütten: Dietrich drehen, im richtigen Moment drücken
//
// Der Server denkt sich das Rätsel aus und entscheidet jeden Schritt. Es gibt keinen
// Zeitdruck und kein Verlieren. Solange jemand rätselt, liegt das Schiff still und ist
// geschützt. Wer aufhört, findet sein Rätsel später so wieder, wie er es verlassen hat.
// Die Werte stehen in data/puzzles.json, die Art eines Ortes in data/world.json.

import type { Difficulty, DigHeat, DigHole, DigJunk, PuzzleAction, PuzzleInfo } from '../../shared/protocol.ts';
import { DIG_JUNK } from '../../shared/protocol.ts';
import { DIRECTIONS, PICK_RANGE, pinHeight } from '../../shared/puzzle.ts';
import type { Config, PuzzleConfig } from './config.ts';
import type { Game, Player } from './game.ts';
import type { QuestResult, TreasureSpot } from './quests.ts';

/** Grenzen für heiß, warm und lau, in Feldern Abstand. */
const HOT = 1.5;
const WARM = 2.9;
const MILD = 4.3;
/** So oft kommt beim Graben etwas Lustiges zum Vorschein. */
const JUNK_CHANCE = 0.6;
/** So viele Felder weit zeigt der Papagei den Weg durchs Labyrinth. */
const TRAIL_LENGTH = 9;
/** Der Weg zum Ziel ist mindestens so oft so lang, wie das Labyrinth breit ist. */
const MAZE_WAY = 1.6;
/** So viel leichter wird ein Schloss, wenn der Papagei hilft. */
const LOCK_HELP = 1.7;
/** So weit dürfen die Uhren von Client und Server beim Schloss auseinanderliegen (Millisekunden). */
const CLOCK_SLACK = 1500;
/** So weit (Grad) liegen zwei Stifte hintereinander mindestens auseinander, damit man wirklich drehen muss. */
const PIN_APART = 25;

interface Base {
  huntId: number;
  level: Difficulty;
  spot: TreasureSpot;
  /** Zählt mit, sooft sich etwas geändert hat. */
  turn: number;
  open: boolean;
  /** Sekunden seit der letzten Eingabe. */
  idle: number;
  /** Fehlversuche oder Schritte seit der letzten Hilfe des Papageien. */
  sinceHint: number;
}

interface DigPuzzle extends Base {
  kind: 'dig';
  cols: number;
  rows: number;
  /** Wo die Truhe liegt. -1 bis zum ersten Loch: Auf Anhieb findet sie niemand, sonst wäre es kein Rätsel. */
  chest: number;
  holes: DigHole[];
  zone: number[];
}

interface MazePuzzle extends Base {
  kind: 'maze';
  cols: number;
  rows: number;
  cells: number[];
  at: number;
  goal: number;
  coins: number[];
  found: number;
  trail: number[];
}

interface LockPuzzle extends Base {
  kind: 'lock';
  pins: { angle: number; low: number; high: number }[];
  set: number;
  misses: number;
  last: 'set' | 'miss' | null;
  helped: boolean;
  /** Sekunden, seit der Stift neu zu hüpfen begonnen hat. */
  since: number;
}

type Puzzle = DigPuzzle | MazePuzzle | LockPuzzle;

export class Puzzles {
  private readonly game: Game;
  private readonly config: PuzzleConfig;
  /** Das Rätsel je Kapitän, auch wenn er gerade eine Pause macht. */
  private readonly puzzles = new Map<number, Puzzle>();

  constructor(game: Game, config: Config) {
    this.game = game;
    this.config = config.puzzles;
  }

  /** Rätselt dieser Kapitän gerade? */
  holds(playerId: number): boolean {
    return this.puzzles.get(playerId)?.open === true;
  }

  step(dt: number): void {
    for (const [id, puzzle] of this.puzzles) {
      if (!puzzle.open) continue;
      const player = this.game.getPlayer(id);
      if (!player?.online) {
        puzzle.open = false;
        continue;
      }
      this.hold(player);
      if (puzzle.kind === 'lock') puzzle.since += dt;
      puzzle.idle += dt;
      if (puzzle.idle >= this.config.idleSeconds) this.pause(player, puzzle);
    }
  }

  /** Das Schiff liegt still, und niemand kann es treffen. */
  private hold(player: Player): void {
    player.speed = 0;
    player.sails = 0;
    player.rudder = 0;
    player.protectedFor = Math.max(player.protectedFor, 1);
  }

  /** Wie knifflig es für diesen Kapitän ist. Im Schonmodus immer leicht. */
  levelFor(playerId: number): Difficulty {
    const value = this.game.settings.puzzles;
    if (this.game.isGentle(playerId) || value < 1) return 'leicht';
    return value > 1 ? 'schwer' : 'mittel';
  }

  /** Taste H am Schatzort: Das Rätsel beginnt oder geht weiter. */
  start(player: Player): QuestResult {
    const game = this.game;
    const found = game.quests.treasureFor(player);
    if (!found.ok) return found;
    // Wen die Krake festhält, der kommt nicht vom Schiff.
    if (game.sea.info().some((thing) => thing.holds === player.id)) return { ok: false, problem: 'held' };
    if (this.holds(player.id)) return { ok: true };
    const level = this.levelFor(player.id);
    let puzzle = this.puzzles.get(player.id);
    if (!puzzle || puzzle.huntId !== found.spot.huntId || puzzle.level !== level || puzzle.kind !== found.spot.puzzle) {
      puzzle = this.create(found.spot, level);
      this.puzzles.set(player.id, puzzle);
    }
    puzzle.open = true;
    puzzle.idle = 0;
    puzzle.turn++;
    if (puzzle.kind === 'lock') {
      puzzle.since = 0;
      puzzle.last = null;
    }
    this.hold(player);
    this.send(player, puzzle);
    return { ok: true };
  }

  /** Eine Eingabe zum laufenden Rätsel. Gibt false zurück, wenn sie nicht passt. */
  act(player: Player, action: PuzzleAction): boolean {
    const puzzle = this.puzzles.get(player.id);
    if (!puzzle?.open) return false;
    puzzle.idle = 0;
    if (action.action === 'leave') {
      this.pause(player, puzzle);
      return true;
    }
    if (action.action === 'hint') return this.help(player, puzzle);
    if (action.action === 'dig' && puzzle.kind === 'dig') return this.dig(player, puzzle, action.cell);
    if (action.action === 'step' && puzzle.kind === 'maze') return this.walk(player, puzzle, action.dir);
    if (action.action === 'pick' && puzzle.kind === 'lock') return this.pick(player, puzzle, action.angle, action.ms);
    return false;
  }

  /** Verbindung weg: Das Rätsel wartet. */
  leave(playerId: number): void {
    const puzzle = this.puzzles.get(playerId);
    if (puzzle) puzzle.open = false;
  }

  /** Das laufende Rätsel, wenn sich jemand auf derselben Verbindung neu anmeldet. */
  current(player: Player): PuzzleInfo | null {
    const puzzle = this.puzzles.get(player.id);
    return puzzle?.open ? this.describe(puzzle, 'running') : null;
  }

  private pause(player: Player, puzzle: Puzzle): void {
    puzzle.open = false;
    this.send(player, puzzle, 'left');
    player.protectedFor = Math.max(player.protectedFor, this.game.combat.protectSeconds);
    this.game.emit({ type: 'toast', playerId: player.id, text: `${puzzle.spot.name}: Das Rätsel wartet hier auf dich. Komm einfach wieder!` });
  }

  /** Geschafft: Erst das Ende im Fenster, dann das große Bild und das Gold für alle. */
  private solve(player: Player, puzzle: Puzzle): void {
    this.puzzles.delete(player.id);
    this.send(player, puzzle, 'solved');
    this.game.quests.dig(player, this.coinsOf(puzzle, true) * this.config.coinGold);
  }

  /** Extra-Münzen: gefundene im Labyrinth, sonst je weniger Versuche, desto mehr. */
  private coinsOf(puzzle: Puzzle, solved: boolean): number {
    if (puzzle.kind === 'maze') return puzzle.found;
    if (!solved) return 0;
    const left = puzzle.kind === 'dig' ? this.config.levels[puzzle.level].dig.par - puzzle.holes.length : puzzle.pins.length - puzzle.misses;
    return Math.max(0, Math.min(this.config.maxCoins, left));
  }

  private roll(count: number): number {
    return Math.floor(this.game.random() * count);
  }

  private take<T>(list: T[]): T {
    return list.splice(this.roll(list.length), 1)[0] as T;
  }

  private create(spot: TreasureSpot, level: Difficulty): Puzzle {
    const base: Base = { huntId: spot.huntId, level, spot, turn: 0, open: true, idle: 0, sinceHint: 0 };
    const values = this.config.levels[level];
    if (spot.puzzle === 'maze') {
      let maze = this.buildMaze(values.maze);
      // Durch die Rundwege kann der Weg sehr kurz werden. Dann lieber ein neues.
      for (let i = 0; i < 40 && maze.way < maze.cols * MAZE_WAY; i++) maze = this.buildMaze(values.maze);
      const { way: _, ...rest } = maze;
      return { ...base, kind: 'maze', ...rest };
    }
    if (spot.puzzle === 'lock') {
      const pins: LockPuzzle['pins'] = [];
      while (pins.length < values.lock.pins) {
        const angle = Math.round((this.game.random() * 2 - 1) * (PICK_RANGE - 8));
        if (Math.abs(angle - (pins.at(-1)?.angle ?? 0)) < PIN_APART) continue;
        const low = 0.25 + this.game.random() * (0.7 - values.lock.zone);
        pins.push({ angle, low, high: low + values.lock.zone });
      }
      return { ...base, kind: 'lock', pins, set: 0, misses: 0, last: null, helped: false, since: 0 };
    }
    return { ...base, kind: 'dig', cols: values.dig.cols, rows: values.dig.rows, chest: -1, holes: [], zone: [] };
  }

  // -------------------------------------------------------------------------
  // Heiß oder kalt
  // -------------------------------------------------------------------------

  private apart(puzzle: { cols: number }, a: number, b: number): number {
    return Math.hypot((a % puzzle.cols) - (b % puzzle.cols), Math.floor(a / puzzle.cols) - Math.floor(b / puzzle.cols));
  }

  private dig(player: Player, puzzle: DigPuzzle, cell: number): boolean {
    if (cell >= puzzle.cols * puzzle.rows || puzzle.holes.some((hole) => hole.cell === cell)) return false;
    if (puzzle.chest < 0) {
      const free = Array.from({ length: puzzle.cols * puzzle.rows }, (_, i) => i).filter((one) => this.apart(puzzle, one, cell) >= 2);
      puzzle.chest = this.take(free);
    }
    const before = puzzle.holes.at(-1);
    const heat = this.heat(puzzle, cell, before?.cell);
    const seen = new Set(puzzle.holes.map((hole) => hole.junk));
    const fresh = DIG_JUNK.filter((one) => !seen.has(one));
    const junk: DigJunk | null = heat !== 'schatz' && fresh.length > 0 && this.game.random() < JUNK_CHANCE ? (fresh[this.roll(fresh.length)] ?? null) : null;
    puzzle.holes.push({ cell, heat, junk });
    puzzle.sinceHint++;
    puzzle.turn++;
    if (heat === 'schatz') this.solve(player, puzzle);
    else this.send(player, puzzle);
    return true;
  }

  /** Wie heiß ein Loch ist. Auf der schweren Stufe heißt es nur noch wärmer oder kälter als beim letzten Loch. */
  private heat(puzzle: DigPuzzle, cell: number, before: number | undefined): DigHeat {
    const distance = this.apart(puzzle, cell, puzzle.chest);
    if (distance === 0) return 'schatz';
    if (distance <= HOT) return 'heiss';
    if (this.config.levels[puzzle.level].dig.relative && before !== undefined) {
      const last = this.apart(puzzle, before, puzzle.chest);
      return distance < last ? 'waermer' : distance > last ? 'kaelter' : 'gleich';
    }
    return distance <= WARM ? 'warm' : distance <= MILD ? 'lau' : 'kalt';
  }

  // -------------------------------------------------------------------------
  // Labyrinth
  // -------------------------------------------------------------------------

  private buildMaze(values: PuzzleConfig['levels'][Difficulty]['maze']): Pick<MazePuzzle, 'cols' | 'rows' | 'cells' | 'at' | 'goal' | 'coins' | 'found' | 'trail'> & { way: number } {
    const { cols, rows } = values;
    const cells = Array.from({ length: cols * rows }, () => 0);
    const start = this.roll(rows) * cols;
    // Von Feld zu Feld graben, bis alle erreicht sind. Steckt man fest, geht es ein Stück zurück.
    const seen = new Set([start]);
    const path = [start];
    while (path.length > 0) {
      const here = path[path.length - 1] as number;
      const open = DIRECTIONS.map((_, dir) => dir).filter((dir) => {
        const next = this.neighbour(cols, rows, here, dir);
        return next >= 0 && !seen.has(next);
      });
      if (open.length === 0) {
        path.pop();
        continue;
      }
      const dir = open[this.roll(open.length)] as number;
      const next = this.neighbour(cols, rows, here, dir);
      this.join(cells, here, next, dir);
      seen.add(next);
      path.push(next);
    }
    // Das Ziel ist die Sackgasse mit dem weitesten Weg.
    const distance = this.distances(cols, rows, cells, start);
    const goal = distance.indexOf(Math.max(...distance));
    // Ein paar Rundwege machen es leichter: Man läuft sich seltener fest.
    for (let made = 0, tries = 0; made < values.loops && tries < 200; tries++) {
      const here = this.roll(cells.length);
      const dir = this.roll(DIRECTIONS.length);
      const next = this.neighbour(cols, rows, here, dir);
      // Am Ziel und am Eingang bleibt alles, wie es ist.
      if (next < 0 || (cells[here] as number) & (DIRECTIONS[dir]?.bit ?? 0) || [here, next].some((one) => one === goal || one === start)) continue;
      this.join(cells, here, next, dir);
      made++;
    }
    // Münzen liegen in den anderen Sackgassen: So lohnt sich ein Umweg.
    const ends = cells.map((_, i) => i).filter((i) => i !== start && i !== goal && [1, 2, 4, 8].includes(cells[i] as number));
    const others = cells.map((_, i) => i).filter((i) => i !== start && i !== goal && !ends.includes(i));
    const coins: number[] = [];
    while (coins.length < values.coins) coins.push(this.take(ends.length > 0 ? ends : others));
    return { cols, rows, cells, at: start, goal, coins, found: 0, trail: [], way: this.distances(cols, rows, cells, start)[goal] ?? 0 };
  }

  private neighbour(cols: number, rows: number, cell: number, dir: number): number {
    const step = DIRECTIONS[dir];
    if (!step) return -1;
    const x = (cell % cols) + step.dx;
    const y = Math.floor(cell / cols) + step.dy;
    return x < 0 || y < 0 || x >= cols || y >= rows ? -1 : y * cols + x;
  }

  private join(cells: number[], from: number, to: number, dir: number): void {
    cells[from] = (cells[from] as number) | (DIRECTIONS[dir]?.bit ?? 0);
    cells[to] = (cells[to] as number) | (DIRECTIONS[(dir + 2) % 4]?.bit ?? 0);
  }

  /** Schritte von einem Feld zu allen anderen. */
  private distances(cols: number, rows: number, cells: number[], from: number): number[] {
    const result = cells.map(() => -1);
    result[from] = 0;
    const queue = [from];
    for (let here = queue.shift(); here !== undefined; here = queue.shift()) {
      for (const [dir, { bit }] of DIRECTIONS.entries()) {
        if (!((cells[here] as number) & bit)) continue;
        const next = this.neighbour(cols, rows, here, dir);
        if (next < 0 || (result[next] as number) >= 0) continue;
        result[next] = (result[here] as number) + 1;
        queue.push(next);
      }
    }
    return result;
  }

  private walk(player: Player, puzzle: MazePuzzle, dir: number): boolean {
    const step = DIRECTIONS[dir];
    if (!step || !((puzzle.cells[puzzle.at] as number) & step.bit)) return false;
    puzzle.at = this.neighbour(puzzle.cols, puzzle.rows, puzzle.at, dir);
    puzzle.turn++;
    puzzle.sinceHint++;
    const coin = puzzle.coins.indexOf(puzzle.at);
    if (coin >= 0) {
      puzzle.coins.splice(coin, 1);
      puzzle.found++;
    }
    // Was man vom gezeigten Weg schon gegangen ist, verschwindet.
    const passed = puzzle.trail.indexOf(puzzle.at);
    if (passed >= 0) puzzle.trail = puzzle.trail.slice(passed + 1);
    if (puzzle.at === puzzle.goal) this.solve(player, puzzle);
    else this.send(player, puzzle);
    return true;
  }

  // -------------------------------------------------------------------------
  // Schloss knacken
  // -------------------------------------------------------------------------

  /** Toleranz und grüner Bereich des Stifts, der gerade dran ist. */
  private pinNow(puzzle: LockPuzzle): { angle: number; tolerance: number; low: number; high: number; seconds: number } {
    const values = this.config.levels[puzzle.level].lock;
    const pin = puzzle.pins[Math.min(puzzle.set, puzzle.pins.length - 1)] as LockPuzzle['pins'][number];
    const wider = puzzle.helped ? ((pin.high - pin.low) * (LOCK_HELP - 1)) / 2 : 0;
    return {
      angle: pin.angle,
      tolerance: values.tolerance * (puzzle.helped ? LOCK_HELP : 1),
      low: Math.max(0.05, pin.low - wider),
      high: Math.min(1, pin.high + wider),
      seconds: values.seconds,
    };
  }

  /**
   * Der Kapitän drückt. ms ist, wie lange der Stift bei ihm schon hüpft: Zählte die Uhr des Servers,
   * käme jeder Druck um die Laufzeit im Netz zu spät. Grob passen müssen beide Uhren trotzdem.
   */
  private pick(player: Player, puzzle: LockPuzzle, angle: number, ms: number): boolean {
    const pin = this.pinNow(puzzle);
    if (Math.abs(ms - puzzle.since * 1000) > CLOCK_SLACK) return false;
    // An der falschen Stelle greift der Dietrich ins Leere. Das zählt nicht als Fehlversuch.
    if (Math.abs(angle - pin.angle) > pin.tolerance + 1) return false;
    const height = pinHeight(ms, pin.seconds);
    if (height >= pin.low && height <= pin.high) {
      puzzle.set++;
      puzzle.last = 'set';
      puzzle.helped = false;
      puzzle.sinceHint = 0;
    } else {
      puzzle.misses++;
      puzzle.sinceHint++;
      puzzle.last = 'miss';
    }
    puzzle.since = 0;
    puzzle.turn++;
    if (puzzle.set >= puzzle.pins.length) this.solve(player, puzzle);
    else this.send(player, puzzle);
    return true;
  }

  // -------------------------------------------------------------------------
  // Hilfe vom Papagei
  // -------------------------------------------------------------------------

  /** Hängt jemand fest, bietet der Papagei Hilfe an. Sie kostet nichts. */
  private hintReady(puzzle: Puzzle): boolean {
    if (puzzle.kind === 'dig') return puzzle.zone.length === 0 && puzzle.chest >= 0 && puzzle.sinceHint >= this.config.levels[puzzle.level].dig.hintAfter;
    if (puzzle.kind === 'maze') return puzzle.trail.length === 0 && puzzle.sinceHint >= this.config.levels[puzzle.level].maze.hintAfter;
    return !puzzle.helped && puzzle.sinceHint >= this.config.levels[puzzle.level].lock.hintAfter;
  }

  private help(player: Player, puzzle: Puzzle): boolean {
    if (!this.hintReady(puzzle)) return false;
    if (puzzle.kind === 'dig') {
      // Drei mal drei Felder, in denen die Truhe irgendwo liegt.
      const corner = (at: number, size: number): number => Math.max(0, Math.min(size - 3, at - this.roll(3)));
      const x = corner(puzzle.chest % puzzle.cols, puzzle.cols);
      const y = corner(Math.floor(puzzle.chest / puzzle.cols), puzzle.rows);
      puzzle.zone = Array.from({ length: 9 }, (_, i) => (y + Math.floor(i / 3)) * puzzle.cols + x + (i % 3));
    } else if (puzzle.kind === 'maze') {
      const distance = this.distances(puzzle.cols, puzzle.rows, puzzle.cells, puzzle.goal);
      for (let here = puzzle.at; here !== puzzle.goal && puzzle.trail.length < TRAIL_LENGTH; ) {
        here = DIRECTIONS.map(({ bit }, dir) => ((puzzle.cells[here] as number) & bit ? this.neighbour(puzzle.cols, puzzle.rows, here, dir) : -1)).find(
          (next) => next >= 0 && (distance[next] as number) < (distance[here] as number),
        ) as number;
        puzzle.trail.push(here);
      }
    } else puzzle.helped = true;
    puzzle.sinceHint = 0;
    this.send(player, puzzle);
    return true;
  }

  // -------------------------------------------------------------------------
  // Meldungen an den Client
  // -------------------------------------------------------------------------

  private describe(puzzle: Puzzle, state: PuzzleInfo['state']): PuzzleInfo {
    const { spot, turn, level } = puzzle;
    const base = {
      state,
      turn,
      level,
      place: spot.name,
      look: spot.look,
      relative: spot.relative,
      coins: this.coinsOf(puzzle, state === 'solved'),
      coinGold: this.config.coinGold,
      hint: state === 'running' && this.hintReady(puzzle),
    };
    if (puzzle.kind === 'dig') {
      return { ...base, kind: 'dig', cols: puzzle.cols, rows: puzzle.rows, holes: puzzle.holes.map((hole) => ({ ...hole })), zone: [...puzzle.zone] };
    }
    if (puzzle.kind === 'maze') {
      const { cols, rows, at, goal } = puzzle;
      const dark = this.config.levels[level].maze.dark;
      return { ...base, kind: 'maze', cols, rows, cells: puzzle.cells.map((cell) => cell.toString(16)).join(''), at, goal, money: [...puzzle.coins], trail: [...puzzle.trail], dark };
    }
    return { ...base, kind: 'lock', pins: puzzle.pins.length, set: puzzle.set, last: puzzle.last, helped: puzzle.helped, ...this.pinNow(puzzle) };
  }

  private send(player: Player, puzzle: Puzzle, state: PuzzleInfo['state'] = 'running'): void {
    this.game.emit({ type: 'puzzle', playerId: player.id, puzzle: this.describe(puzzle, state) });
  }
}

