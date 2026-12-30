// Schloss knacken: Mit der Maus (oder den Pfeiltasten) dreht man den Dietrich, bis es wackelt.
// Dann hüpft ein Stift, und im grünen Bereich drückt man ihn mit der Leertaste oder einem Klick fest.

import type { LockInfo, PuzzleInfo } from '../../shared/protocol.ts';
import { PICK_RANGE, pinHeight } from '../../shared/puzzle.ts';
import { pictureUrl, type PuzzleHost, type PuzzleView } from './puzzleArt.ts';
import { make } from './ui.ts';

/** Wo das Schlüsselloch im Bild sitzt, in Hundertsteln der Bildbreite. */
const KEYHOLES: Record<string, { x: number; y: number }> = { truhe: { x: 50, y: 36.4 }, huette: { x: 50, y: 43.2 } };
/** Die Maus dreht den Dietrich zwischen diesen Stellen der Bildbreite ganz von links nach rechts. */
const MOUSE = { from: 0.25, to: 0.75 };
/** So schnell dreht er mit den Pfeiltasten (Grad je Sekunde). */
const KEY_SPEED = 55;
/** So weit vor der richtigen Stelle fängt es an zu wackeln (Grad). */
const NEAR = 28;

const PICK = `<svg viewBox="0 0 40 200" aria-hidden="true"><path d="M20 196 L20 178 L26 170 L26 62" fill="none" stroke="#2b2320" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 196 L20 178 L26 170 L26 62" fill="none" stroke="#b9bec4" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M26 66 C6 60 4 10 26 6 C48 10 46 60 26 66 Z" fill="#c9973f" stroke="#2b2320" stroke-width="4"/><ellipse cx="26" cy="32" rx="7" ry="12" fill="none" stroke="#7a5520" stroke-width="4"/></svg>`;

export class LockView implements PuzzleView {
  private readonly host: PuzzleHost;
  private readonly field: HTMLElement;
  private info: LockInfo | null = null;
  private angle = 0;
  private turning = 0;
  /** Seit wann der Stift hüpft (Uhr dieses Browsers). */
  private since = 0;
  private grips = false;
  private told = false;
  private waiting = false;
  private frame = 0;
  private lastFrame = 0;
  private pick: HTMLDivElement = make('div');
  private ring: HTMLDivElement = make('div');
  private tubes: { tube: HTMLDivElement; bolt: HTMLDivElement; zone: HTMLDivElement }[] = [];

  constructor(host: PuzzleHost, field: HTMLElement) {
    this.host = host;
    this.field = field;
    field.addEventListener('pointermove', (event) => {
      if (!this.info) return;
      const box = field.getBoundingClientRect();
      const part = ((event.clientX - box.left) / box.width - MOUSE.from) / (MOUSE.to - MOUSE.from);
      this.turn((Math.min(1, Math.max(0, part)) * 2 - 1) * PICK_RANGE);
    });
    field.addEventListener('pointerdown', () => this.press());
  }

  show(info: PuzzleInfo, before: PuzzleInfo | null): void {
    if (info.kind !== 'lock') return;
    const last = before?.kind === 'lock' ? before : null;
    this.info = info;
    if (!last) this.build(info);
    this.waiting = false;
    // Nach jedem Druck fängt der Stift von unten an. Hilft nur der Papagei, hüpft er weiter.
    if (!last || last.turn !== info.turn) this.since = performance.now();
    if (last && last.turn !== info.turn) {
      if (info.last === 'set') {
        this.host.play('pinSet');
        if (info.state === 'running') this.host.talk('sitzt');
      } else {
        this.host.play('pinDrop');
        this.host.talk('daneben');
        this.replay(this.tubes[info.set]?.tube, 'missed');
      }
    }
    this.tubes.forEach(({ tube, zone }, index) => {
      tube.classList.toggle('set', index < info.set);
      tube.classList.toggle('now', index === info.set);
      zone.style.bottom = `${info.low * 100}%`;
      zone.style.height = `${(info.high - info.low) * 100}%`;
    });
    this.grips = false;
    if (info.state !== 'running') {
      this.stop();
      this.host.play('lockOpen');
      if (info.look === 'huette') this.host.after(450, () => this.host.play('doorOpen'));
      this.field.classList.add('unlocked');
    }
  }

  private replay(node: HTMLElement | undefined, name: string): void {
    if (!node) return;
    node.classList.remove(name);
    void node.offsetWidth;
    node.classList.add(name);
  }

  private build(info: LockInfo): void {
    const hole = KEYHOLES[info.look] ?? { x: 50, y: 36 };
    this.field.style.backgroundImage = pictureUrl(info.look);
    this.field.classList.remove('unlocked');
    this.pick = make('div', '', 'lock-pick');
    this.pick.innerHTML = PICK;
    this.ring = make('div', '', 'lock-ring');
    for (const node of [this.pick, this.ring]) {
      node.style.left = `${hole.x}cqw`;
      node.style.top = `${hole.y}cqw`;
    }
    const box = make('div', '', 'lock-pins parchment');
    this.tubes = Array.from({ length: info.pins }, () => {
      const tube = make('div', '', 'lock-tube');
      const zone = make('div', '', 'lock-zone');
      const bolt = make('div', '', 'lock-bolt');
      tube.append(zone, bolt);
      box.append(tube);
      return { tube, zone, bolt };
    });
    this.field.replaceChildren(this.ring, this.pick, box);
    this.angle = 0;
    this.told = false;
    this.goal();
    this.lastFrame = performance.now();
    this.frame = window.requestAnimationFrame(() => this.draw());
  }

  private goal(): void {
    this.host.goal(this.grips ? 'Jetzt die Leertaste oder ein Klick, wenn der Stift im Grünen ist!' : 'Dreh den Dietrich mit der Maus, bis es wackelt.');
  }

  private turn(angle: number): void {
    this.angle = Math.min(PICK_RANGE, Math.max(-PICK_RANGE, angle));
  }

  /** Jedes Bild: der Dietrich, das Wackeln und der hüpfende Stift. */
  private draw(): void {
    const info = this.info;
    if (!info) return;
    const now = performance.now();
    if (this.turning !== 0) this.turn(this.angle + (this.turning * KEY_SPEED * (now - this.lastFrame)) / 1000);
    this.lastFrame = now;
    const off = Math.abs(this.angle - info.angle);
    const grips = off <= info.tolerance;
    const near = grips ? 1 : Math.max(0, 1 - (off - info.tolerance) / NEAR);
    if (grips !== this.grips) {
      this.grips = grips;
      this.goal();
      if (grips) {
        this.host.play('lockRattle');
        if (!this.told) {
          this.told = true;
          this.host.talk('greift');
        }
      }
    }
    const shake = near * (grips ? 1.6 : 0.9) * Math.sin(now / 22);
    this.pick.style.transform = `translate(-65%, -98%) rotate(${this.angle + shake}deg)`;
    this.ring.style.opacity = String(near * 0.9);
    this.ring.classList.toggle('grips', grips);
    this.tubes.forEach(({ bolt, tube }, index) => {
      tube.classList.toggle('grips', grips && index === info.set);
      const height = index < info.set ? 0.72 : index === info.set && grips ? pinHeight(now - this.since, info.seconds) : 0;
      bolt.style.bottom = `${height * 100}%`;
    });
    this.frame = window.requestAnimationFrame(() => this.draw());
  }

  private press(): void {
    const info = this.info;
    if (info?.state !== 'running' || this.waiting) return;
    if (!this.grips) {
      this.host.play('lockRattle', 0.5);
      return;
    }
    this.waiting = true;
    this.host.act({ action: 'pick', angle: Math.round(this.angle), ms: Math.round(performance.now() - this.since) });
    // Nimmt der Server den Druck nicht an, darf man es gleich noch einmal versuchen.
    window.setTimeout(() => (this.waiting = false), 400);
  }

  key(code: string, down: boolean): boolean {
    if (code === 'Space') {
      if (down) this.press();
      return true;
    }
    const side = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 }[code];
    if (side === undefined) return false;
    if (down) this.turning = side;
    else if (this.turning === side) this.turning = 0;
    return true;
  }

  private stop(): void {
    window.cancelAnimationFrame(this.frame);
  }

  close(): void {
    this.stop();
    this.info = null;
    this.turning = 0;
    this.waiting = false;
  }
}
