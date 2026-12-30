// Bilder und Texte für Schwarzer Pirat (assets/karten/, geschnitten mit tools/raetselbilder.py).

import { CARD_FIGURES, CARD_MOTIFS, type Card, type CardSeat } from '../../shared/protocol.ts';
import { showFrame } from './puzzleArt.ts';
import { playerColor } from './shipArt.ts';
import { make } from './ui.ts';

const PICTURES = 'assets/karten';
/** Reihenfolge im Bildstreifen der Karten: die Motive, der Pirat, die Rückseite. */
const FRAMES: readonly string[] = [...CARD_MOTIFS, 'pirat', 'rueckseite'];
const FACES = ['ruhig', 'grinst', 'bangt'] as const;

export const CARD_RULES = [
  'Zieh reihum eine Karte aus der Hand deines Nachbarn.',
  'Hast du zwei gleiche, legst du sie ab.',
  'Wer zuerst keine Karten mehr hat, gewinnt.',
  'Wer am Ende auf dem Schwarzen Piraten sitzt, verliert und bekommt einen Bart aus Ruß.',
];

export const stakeText = (stake: number): string => (stake > 0 ? `${stake} Gold` : 'Nur zum Spaß');

export function rules(): HTMLElement {
  const list = make('ol', '', 'card-rules');
  list.append(...CARD_RULES.map((rule) => make('li', rule)));
  return list;
}

/** Knöpfe für den Einsatz. Wofür das Gold nicht reicht, lässt sich nicht wählen. */
export function stakeButtons(stakes: number[], chosen: number, gold: number, pick: (stake: number) => void): HTMLElement {
  const row = make('div', '', 'card-stakes');
  for (const stake of stakes) {
    const node = make('button', stakeText(stake), stake === chosen ? 'active' : '');
    node.type = 'button';
    node.dataset.stake = String(stake);
    node.disabled = gold < stake;
    node.addEventListener('click', () => pick(stake));
    row.append(node);
  }
  return row;
}

/** Eine Karte: mit Bild, oder die Rückseite, wenn card null ist. */
export function cardNode(card: Card | null, tag: 'div' | 'button' = 'div'): HTMLElement {
  const node = make(tag, '', card ? 'game-card' : 'game-card back');
  if (node instanceof HTMLButtonElement) node.type = 'button';
  if (card) node.dataset.card = card;
  const picture = make('div', '', 'game-card-picture');
  picture.style.backgroundImage = `url("${PICTURES}/motive.webp")`;
  picture.style.backgroundSize = `${FRAMES.length * 100}% 100%`;
  showFrame(picture, FRAMES.indexOf(card ?? 'rueckseite'), FRAMES.length);
  node.append(picture);
  return node;
}

/** Das Gesicht eines Mitspielers. Kapitäne haben einen Ring in der Farbe ihrer Segel. */
export function portrait(seat: CardSeat): HTMLElement {
  const node = make('div', '', 'card-portrait');
  const guest = CARD_FIGURES.findIndex((one) => one === seat.figure);
  const [file, count, index] =
    guest >= 0
      ? ['gaeste', CARD_FIGURES.length * FACES.length, guest * FACES.length + FACES.indexOf(seat.face)]
      : ['kapitaene', 4, (seat.figure === 'kapitaenin' ? 2 : 0) + (seat.soot ? 1 : 0)];
  node.style.backgroundImage = `url("${PICTURES}/${file}.webp")`;
  node.style.backgroundSize = `${(count as number) * 100}% 100%`;
  showFrame(node, index as number, count as number);
  node.dataset.figure = seat.figure;
  node.dataset.face = seat.face;
  // Den Gästen wird der Bart aus Ruß aufs Bild gemalt.
  if (seat.soot && guest >= 0) node.append(make('div', '', 'card-soot'));
  if (!seat.guest) node.style.setProperty('--ring', `#${playerColor(seat.look).toString(16).padStart(6, '0')}`);
  return node;
}
