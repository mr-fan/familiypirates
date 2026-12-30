// Labyrinth: von oben gesehen, wie auf Papier. Die Figur läuft mit den Pfeiltasten
// (oder dorthin, wo man mit der Maus drückt) Feld für Feld. Jeden Schritt bestätigt der Server.

import type { MazeInfo, PuzzleInfo } from '../../shared/protocol.ts';
import { DIRECTIONS } from '../../shared/puzzle.ts';
import { pictureUrl, prize, showFrame, strip, thing, WALKER_FRAMES, type PuzzleHost, type PuzzleView } from './puzzleArt.ts';
import { make } from './ui.ts';

/** Platz für das Labyrinth, in Hundertsteln der Bildbreite. */
const ROOM = { left: 17.5, top: 6.6, width: 81, height: 48.6 };
/** So viel eines Feldes ist Weg, der Rest ist Wand. */
const PATH = 0.68;
/** So lange dauert ein Schritt (Millisekunden, wie in style.css). */
const STEP_MS = 130;
/** Kommt so lange keine Antwort, darf man es noch einmal versuchen. */
const RETRY_MS = 500;

/** Farbe des Bodens: Er muss sich gut von der Wand abheben. */
const FLOORS: Record<string, { floor: string; speck: string }> = {
  tempel: { floor: '#6b5238', speck: '#8a6d4c' },
  hoehle: { floor: '#c9b48a', speck: '#a58f68' },
  lava: { floor: '#b39a82', speck: '#8c7560' },
};

const KEYS: Record<string, number> = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };

export class MazeView implements PuzzleView {
  private readonly host: PuzzleHost;
  private readonly field: HTMLElement;
  private info: MazeInfo | null = null;
  private walker: HTMLDivElement = make('div');
  private shade: HTMLDivElement | null = null;
  private readonly canvas = make('canvas', '', 'maze-floor');
  private things: HTMLDivElement = make('div');
  /** Gedrückte Richtungen, die neueste zuletzt. */
  private held: number[] = [];
  /** Kurz angetippt, während die Figur noch lief: Das ist der nächste Schritt. */
  private tapped: number | null = null;
  /** Wo die Maus drückt, in Hundertsteln der Bildbreite. */
  private pointer: { x: number; y: number } | null = null;
  private busyUntil = 0;
  private timer = 0;
  private odd = false;
  private readonly resize = new ResizeObserver(() => this.paint());

  constructor(host: PuzzleHost, field: HTMLElement) {
    this.host = host;
    this.field = field;
    field.addEventListener('pointerdown', (event) => {
      if (!this.info) return;
      this.point(event);
      this.go();
    });
    field.addEventListener('pointermove', (event) => {
      if (this.pointer) this.point(event);
    });
    for (const end of ['pointerup', 'pointercancel', 'pointerleave'] as const) field.addEventListener(end, () => (this.pointer = null));
  }

  private get size(): number {
    return this.info ? Math.min(ROOM.width / this.info.cols, ROOM.height / this.info.rows) : 1;
  }

  /** Mitte eines Feldes in Hundertsteln der Bildbreite. */
  private centre(cell: number): { x: number; y: number } {
    const info = this.info;
    if (!info) return { x: 0, y: 0 };
    const size = this.size;
    return {
      x: ROOM.left + (ROOM.width - size * info.cols) / 2 + ((cell % info.cols) + 0.5) * size,
      y: ROOM.top + (ROOM.height - size * info.rows) / 2 + (Math.floor(cell / info.cols) + 0.5) * size,
    };
  }

  private place(node: HTMLElement, cell: number): void {
    const { x, y } = this.centre(cell);
    node.style.left = `${x}cqw`;
    node.style.top = `${y}cqw`;
  }

  show(info: PuzzleInfo, before: PuzzleInfo | null): void {
    if (info.kind !== 'maze') return;
    const last = this.info;
    this.info = info;
    if (!before || !last) this.build(info);
    else if (last.at !== info.at) this.walk(last.at, info);
    if (last && info.money.length < last.money.length) {
      this.host.play('coin');
      this.host.talk('muenze');
    }
    this.drawThings(info);
  }

  private build(info: MazeInfo): void {
    this.host.goal(info.relative ? 'Da ruft jemand! Lauf mit den Pfeiltasten hin.' : 'Lauf mit den Pfeiltasten zur Truhe!');
    this.field.style.backgroundImage = pictureUrl(`wand_${info.look}`);
    this.field.style.setProperty('--cell', `${this.size}cqw`);
    this.things = make('div', '', 'maze-things');
    const goal = make('div', '', 'maze-goal');
    goal.append(prize(info.relative, false));
    this.place(goal, info.goal);
    this.walker = strip(this.host.female ? 'laeufer_kapitaenin' : 'laeufer_kapitaen', WALKER_FRAMES, 'maze-walker');
    showFrame(this.walker, 0, WALKER_FRAMES);
    this.place(this.walker, info.at);
    this.shade = info.dark ? make('div', '', 'maze-shade') : null;
    if (this.shade) this.place(this.shade, info.at);
    this.field.replaceChildren(this.canvas, this.things, goal, ...(this.shade ? [this.shade] : []), this.walker);
    this.resize.observe(this.field);
    this.paint();
  }

  /** Malt den Boden der Gänge. Die Wände sind das Bild dahinter. */
  private paint(): void {
    const info = this.info;
    const width = this.field.clientWidth;
    if (!info || width === 0) return;
    const sharp = Math.min(2, window.devicePixelRatio || 1);
    const { canvas } = this;
    canvas.width = Math.round(width * sharp);
    canvas.height = Math.round(this.field.clientHeight * sharp);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Ganze Bildpunkte, damit zwischen den Feldern keine feinen Linien bleiben.
    const unit = canvas.width / 100;
    const size = this.size * unit;
    const corner = this.centre(0);
    const at = (cells: number, start: number): number => Math.round(start * unit + (cells - 0.5) * size);
    const gap = Math.round((size * (1 - PATH)) / 2);
    const path = new Path2D();
    for (let i = 0; i < info.cells.length; i++) {
      const x = i % info.cols;
      const y = Math.floor(i / info.cols);
      const open = Number.parseInt(info.cells[i] ?? '0', 16);
      const [left, right, top, bottom] = [at(x, corner.x) + gap, at(x + 1, corner.x) - gap, at(y, corner.y) + gap, at(y + 1, corner.y) - gap];
      path.rect(left, top, right - left, bottom - top);
      if (open & 2) path.rect(right, top, 2 * gap, bottom - top);
      if (open & 4) path.rect(left, bottom, right - left, 2 * gap);
    }
    const colors = FLOORS[info.look] ?? { floor: '#c9b48a', speck: '#a58f68' };
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = colors.floor;
    ctx.fill(path);
    ctx.save();
    ctx.clip(path);
    // Ein paar Steinchen, immer an denselben Stellen.
    ctx.fillStyle = colors.speck;
    for (let i = 0; i < info.cells.length * 7; i++) {
      const spot = (n: number): number => ((Math.sin(i * 127.1 + n * 311.7) * 43758.5453) % 1 + 1) % 1;
      ctx.globalAlpha = 0.25 + spot(3) * 0.4;
      ctx.beginPath();
      ctx.ellipse(spot(1) * canvas.width, spot(2) * canvas.height, size * (0.015 + spot(4) * 0.03), size * (0.01 + spot(5) * 0.02), spot(6) * 3, 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Schatten der Wände auf dem Boden: Alles außerhalb der Gänge wirft ihn hinein.
    const walls = new Path2D();
    walls.rect(-50, -50, canvas.width + 100, canvas.height + 100);
    walls.addPath(path);
    ctx.shadowColor = 'rgba(15, 8, 2, 0.95)';
    ctx.shadowBlur = size * 0.13;
    ctx.shadowOffsetY = size * 0.07;
    ctx.fillStyle = '#1c120a';
    ctx.fill(walls, 'evenodd');
    ctx.restore();
  }

  private drawThings(info: MazeInfo): void {
    const nodes: HTMLElement[] = [];
    for (const cell of info.trail) {
      const dot = make('div', '', 'maze-dot');
      this.place(dot, cell);
      nodes.push(dot);
    }
    for (const cell of info.money) {
      const coin = thing('muenze', 'maze-coin');
      this.place(coin, cell);
      nodes.push(coin);
    }
    this.things.replaceChildren(...nodes);
  }

  /** Ein bestätigter Schritt: Die Figur läuft hin, danach geht es weiter, solange die Taste gedrückt ist. */
  private walk(from: number, info: MazeInfo): void {
    const dx = (info.at % info.cols) - (from % info.cols);
    const dy = Math.floor(info.at / info.cols) - Math.floor(from / info.cols);
    this.odd = !this.odd;
    showFrame(this.walker, (dx !== 0 ? 2 : dy < 0 ? 1 : 0) + (this.odd ? 3 : 0), WALKER_FRAMES);
    this.walker.classList.toggle('mirrored', dx < 0);
    this.place(this.walker, info.at);
    if (this.shade) this.place(this.shade, info.at);
    this.host.play('step', 0.8);
    this.wait(STEP_MS);
  }

  private wait(ms: number): void {
    this.busyUntil = performance.now() + ms;
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.go(), ms);
  }

  private isOpen(dir: number | undefined | null): dir is number {
    const info = this.info;
    const step = dir === undefined || dir === null ? undefined : DIRECTIONS[dir];
    return info !== null && step !== undefined && (Number.parseInt(info.cells[info.at] ?? '0', 16) & step.bit) !== 0;
  }

  /** Der nächste Schritt, wenn einer gewünscht ist und der Weg offen steht. */
  private go(): void {
    if (this.info?.state !== 'running' || performance.now() < this.busyUntil - 5) return;
    const wishes = [this.tapped, ...[...this.held].reverse(), ...this.towardsPointer()];
    this.tapped = null;
    const dir = wishes.find((one) => this.isOpen(one));
    if (dir === undefined || dir === null) return;
    this.wait(RETRY_MS);
    this.host.act({ action: 'step', dir });
  }

  private point(event: PointerEvent): void {
    const box = this.field.getBoundingClientRect();
    this.pointer = { x: ((event.clientX - box.left) / box.width) * 100, y: ((event.clientY - box.top) / box.width) * 100 };
  }

  /** Richtungen zur gedrückten Maus, die wichtigere zuerst. */
  private towardsPointer(): number[] {
    if (!this.pointer || !this.info) return [];
    const here = this.centre(this.info.at);
    const dx = this.pointer.x - here.x;
    const dy = this.pointer.y - here.y;
    const near = this.size * 0.5;
    const side = Math.abs(dx) > near ? [dx > 0 ? 1 : 3] : [];
    const up = Math.abs(dy) > near ? [dy > 0 ? 2 : 0] : [];
    return Math.abs(dx) > Math.abs(dy) ? [...side, ...up] : [...up, ...side];
  }

  key(code: string, down: boolean): boolean {
    const dir = KEYS[code];
    if (dir === undefined) return false;
    this.held = this.held.filter((one) => one !== dir);
    if (!down) return true;
    this.held.push(dir);
    this.tapped = dir;
    this.go();
    return true;
  }

  close(): void {
    this.resize.disconnect();
    window.clearTimeout(this.timer);
    this.info = null;
    this.held = [];
    this.tapped = null;
    this.pointer = null;
    this.busyUntil = 0;
  }
}
