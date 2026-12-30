// Bilder der Rätsel am Schatzort (assets/raetsel/, geschnitten mit tools/raetselbilder.py).
// Jeder Streifen besteht aus gleich großen Feldern, die Reihenfolge steht hier.

import type { PuzzleAction, PuzzleInfo } from '../../shared/protocol.ts';
import type { EffectName } from './sound.ts';
import { make } from './ui.ts';

const PICTURES = 'assets/raetsel';

/** Posen des Papageien. */
export const PARROT_POSES = ['stand', 'cold', 'think', 'hot', 'cheer', 'point'] as const;
export type ParrotPose = (typeof PARROT_POSES)[number];

/** Fundstücke und Truhen. */
export const THINGS = ['stiefel', 'krebs', 'holzbein', 'flasche', 'knochen', 'kokosnuss', 'seestern', 'gabel', 'loch', 'truhe_zu', 'truhe_offen', 'muenze'] as const;
export type Thing = (typeof THINGS)[number];

/** Der Läufer im Labyrinth: von vorn, von hinten, von der Seite, dann dieselben mit dem anderen Fuß. */
export const WALKER_FRAMES = 6;

/** Zeigt aus einem Streifen mit count Feldern das Feld index. */
export function showFrame(node: HTMLElement, index: number, count: number): void {
  node.style.backgroundPositionX = `${(index * 100) / (count - 1)}%`;
}

export function strip(name: string, count: number, className: string): HTMLDivElement {
  const node = make('div', '', className);
  node.style.backgroundImage = `url("${PICTURES}/${name}.webp")`;
  node.style.backgroundSize = `${count * 100}% 100%`;
  return node;
}

export function thing(name: Thing, className = ''): HTMLDivElement {
  const node = strip('funde', THINGS.length, `puzzle-thing ${className}`);
  node.dataset.thing = name;
  showFrame(node, THINGS.indexOf(name), THINGS.length);
  return node;
}

/** Das Porträt eines Verwandten, sonst die Truhe. */
export function prize(relative: string, open: boolean): HTMLElement {
  if (!relative) return thing(open ? 'truhe_offen' : 'truhe_zu', 'puzzle-chest');
  const node = make('img', '', 'puzzle-portrait');
  node.alt = '';
  node.src = `assets/familie/${relative}.webp`;
  return node;
}

export const pictureUrl = (name: string): string => `url("${PICTURES}/${name}.jpg")`;

/** Was ein Spiel vom Fenster braucht. */
export interface PuzzleHost {
  act(action: PuzzleAction): void;
  play(noise: EffectName, volume?: number): void;
  /** Der Papagei sagt etwas (Sorte aus STORY_LINES.papagei). */
  talk(kind: string): void;
  /** Der Satz oben: was gerade zu tun ist. */
  goal(text: string): void;
  after(ms: number, action: () => void): void;
  readonly female: boolean;
}

/** Eines der drei Spiele. before ist der Stand davor, null beim Öffnen. */
export interface PuzzleView {
  show(info: PuzzleInfo, before: PuzzleInfo | null): void;
  /** Eine Taste geht nach unten oder oben. Gibt zurück, ob das Spiel sie braucht. */
  key(code: string, down: boolean): boolean;
  close(): void;
}
