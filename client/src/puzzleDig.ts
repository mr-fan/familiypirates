// Heiß oder kalt: ein Stück Strand mit Feldern. Man klickt an, wo gegraben wird,
// und der Papagei ruft, wie nah die Truhe ist.

import type { DigHeat, DigInfo, PuzzleInfo } from '../../shared/protocol.ts';
import { pictureUrl, thing, type PuzzleHost, type PuzzleView } from './puzzleArt.ts';
import { make } from './ui.ts';

/** Der freie Sand im Bild, in Hundertsteln der Bildbreite. */
const ROOM = { left: 17.5, top: 11.5, width: 68, height: 42 };

/** Kurzes Wort am Loch: Die Farbe allein kann nicht jeder unterscheiden. */
const HEAT_WORDS: Record<DigHeat, string> = {
  kalt: 'kalt',
  lau: 'lau',
  warm: 'warm',
  heiss: 'heiß!',
  waermer: 'wärmer',
  kaelter: 'kälter',
  gleich: 'gleich',
  schatz: '',
};

export class DigView implements PuzzleView {
  private readonly host: PuzzleHost;
  private readonly field: HTMLElement;
  private cells: HTMLButtonElement[] = [];
  private cols = 1;
  private waiting = false;

  constructor(host: PuzzleHost, field: HTMLElement) {
    this.host = host;
    this.field = field;
  }

  show(info: PuzzleInfo, before: PuzzleInfo | null): void {
    if (info.kind !== 'dig') return;
    if (!before) this.build(info);
    this.waiting = false;
    const known = before?.kind === 'dig' ? before.holes.length : 0;
    info.holes.forEach((hole, index) => {
      const cell = this.cells[hole.cell];
      if (!cell || cell.classList.contains('dug')) return;
      const fresh = before !== null && index >= known;
      cell.classList.add('dug', ...(fresh ? ['fresh'] : []));
      cell.disabled = true;
      cell.dataset.heat = hole.heat;
      cell.append(thing('loch', 'dig-hole'));
      if (hole.junk) cell.append(thing(hole.junk, 'dig-junk'));
      if (hole.heat === 'schatz') cell.append(thing('truhe_zu', 'dig-junk'));
      else cell.append(make('span', HEAT_WORDS[hole.heat], 'dig-heat'));
      if (!fresh) return;
      this.host.play('shovel');
      if (hole.heat !== 'schatz') this.host.after(350, () => this.host.talk(hole.heat));
    });
    for (const [index, cell] of this.cells.entries()) cell.classList.toggle('glitter', info.state === 'running' && info.zone.includes(index));
  }

  private build(info: DigInfo): void {
    this.cols = info.cols;
    this.host.goal('Wo liegt die Truhe? Klick ein Feld an und grab!');
    const size = Math.min(ROOM.width / info.cols, ROOM.height / info.rows);
    const grid = make('div', '', 'dig-grid');
    grid.style.left = `${ROOM.left + (ROOM.width - size * info.cols) / 2}cqw`;
    grid.style.top = `${ROOM.top + (ROOM.height - size * info.rows) / 2}cqw`;
    grid.style.gridTemplateColumns = `repeat(${info.cols}, ${size}cqw)`;
    grid.style.gridAutoRows = `${size}cqw`;
    grid.style.setProperty('--cell', `${size}cqw`);
    this.cells = Array.from({ length: info.cols * info.rows }, (_, index) => {
      const cell = make('button', '', 'dig-cell');
      cell.type = 'button';
      cell.dataset.cell = String(index);
      cell.setAttribute('aria-label', `Feld ${(index % info.cols) + 1} in Reihe ${Math.floor(index / info.cols) + 1}`);
      cell.addEventListener('click', () => this.dig(index));
      return cell;
    });
    grid.append(...this.cells);
    this.field.style.backgroundImage = pictureUrl('strand');
    this.field.replaceChildren(grid);
  }

  private dig(index: number): void {
    if (this.waiting || this.cells[index]?.classList.contains('dug')) return;
    this.waiting = true;
    this.host.act({ action: 'dig', cell: index });
  }

  /** Mit den Pfeiltasten wandert die Auswahl, die Leertaste gräbt. */
  key(code: string, down: boolean): boolean {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -this.cols, ArrowDown: this.cols }[code];
    const at = this.cells.findIndex((cell) => cell.classList.contains('chosen'));
    if (step === undefined && !(code === 'Space' && at >= 0)) return false;
    if (!down) return true;
    if (step === undefined) {
      this.dig(at);
      return true;
    }
    const next = at < 0 ? 0 : at + step;
    // Am Rand bleibt die Auswahl stehen und springt nicht in die nächste Reihe.
    if (at >= 0 && Math.abs(step) === 1 && Math.floor(next / this.cols) !== Math.floor(at / this.cols)) return true;
    if (!this.cells[next]) return true;
    this.cells[at]?.classList.remove('chosen');
    this.cells[next].classList.add('chosen');
    return true;
  }

  close(): void {
    this.cells = [];
    this.waiting = false;
  }
}
