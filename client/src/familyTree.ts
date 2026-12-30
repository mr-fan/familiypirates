// Der Stammbaum: wer aus der Familie eines Kapitäns schon gefunden ist und
// was er oder sie in der Bucht bewirkt. Leere Porträts zeigen, wer noch fehlt.
// Die Bilder liegen in assets/familie/ und heißen wie die Kennung des Verwandten.

import type { RelativeInfo } from '../../shared/protocol.ts';
import type { Session } from './session.ts';
import { flagImage } from './flagArt.ts';
import { playerColor } from './shipArt.ts';
import { make } from './ui.ts';

const PICTURES = 'assets/familie';

interface Captain {
  id: number;
  name: string;
  look: number;
  flag: string;
  family: string[];
  female: boolean;
}

/** Alle Kapitäne, deren Stammbaum man ansehen kann. Man selbst steht vorn. */
function captains(session: Session): Captain[] {
  const self = session.selfId;
  const list: Captain[] = session.ranking.map((entry) => ({ id: entry.id, name: entry.name, look: entry.look, flag: entry.flag, family: entry.family, female: entry.female }));
  const own = list.find((one) => one.id === self);
  // Was der Server zuletzt über einen selbst gemeldet hat, ist am frischesten.
  if (own) {
    own.family = session.you.family;
    own.female = session.you.female;
    own.look = session.you.look;
    own.flag = session.you.flag;
  } else if (self !== null) {
    const ship = session.ships.get(self);
    list.unshift({ id: self, name: ship?.name ?? 'Du', look: session.you.look, flag: session.you.flag, family: session.you.family, female: session.you.female });
  }
  return list.sort((a, b) => Number(b.id === self) - Number(a.id === self));
}

/** Wer gefunden ist, redet mit einem, wenn man das Porträt anklickt. */
function person(relative: RelativeInfo, found: boolean, color: string, talk: (id: string) => void): HTMLElement {
  const node = make(found ? 'button' : 'div', '', found ? 'family-person found' : 'family-person');
  node.dataset.relative = relative.id;
  if (node instanceof HTMLButtonElement) {
    node.type = 'button';
    node.addEventListener('click', () => talk(relative.id));
  }
  const picture = make('img');
  picture.alt = '';
  picture.src = `${PICTURES}/${found ? relative.id : 'leer'}.webp`;
  // Fehlt ein Bild, bleibt das leere Porträt stehen.
  picture.addEventListener('error', () => {
    if (!picture.src.endsWith('leer.webp')) picture.src = `${PICTURES}/leer.webp`;
  });
  picture.style.borderColor = found ? color : '';
  node.append(
    picture,
    make('strong', relative.name),
    make('span', relative.role, 'family-role'),
    make('span', found ? relative.benefit : 'noch verschollen', found ? 'family-benefit' : 'family-lost'),
  );
  if (!found) node.append(make('small', `bringt: ${relative.benefit}`));
  return node;
}

/**
 * Zeichnet den Stammbaum in den Behälter. shown ist die Nummer des Kapitäns, dessen Familie zu sehen ist
 * (null = man selbst). pick wird aufgerufen, wenn der Spieler einen anderen Kapitän wählt.
 * talk wird beim Klick auf einen Gefundenen aufgerufen, said ist, was zuletzt jemand gesagt hat.
 */
export function renderFamily(
  container: HTMLElement,
  session: Session,
  shown: number | null,
  pick: (id: number) => void,
  talk: (id: string) => void,
  said: { id: string; text: string } | null,
): void {
  const relatives = session.relatives;
  const all = captains(session);
  const captain = all.find((one) => one.id === shown) ?? all[0];
  if (!captain || relatives.length === 0) {
    container.replaceChildren(make('p', 'In diesem Spiel gibt es keine verschollenen Verwandten.', 'later'));
    return;
  }
  const mine = captain.id === session.selfId;
  const have = relatives.filter((one) => captain.family.includes(one.id)).length;
  const color = `#${playerColor(captain.look).toString(16).padStart(6, '0')}`;

  // Wessen Familie: ein Knopf je Kapitän, mit Flagge und Zählung.
  const tabs = make('div', '', 'family-captains');
  for (const one of all) {
    const button = make('button', '', one.id === captain.id ? 'active' : '');
    button.type = 'button';
    button.dataset.captain = String(one.id);
    const count = relatives.filter((relative) => one.family.includes(relative.id)).length;
    button.append(flagImage(one.flag), `${one.id === session.selfId ? 'Deine Familie' : one.name}: ${count} von ${relatives.length}`);
    button.addEventListener('click', () => pick(one.id));
    tabs.append(button);
  }

  const whose = mine ? 'Deine Familie' : `Die Familie von ${captain.name}`;
  const intro =
    have === relatives.length
      ? `${whose} ist wieder vereint. Alle wohnen in der Bucht, das Fest ist gefeiert!`
      : mine
        ? `${have} von ${relatives.length} sind gefunden. Manche Schatzkarte ist ein Hilferuf: Dort wartet jemand aus deiner Familie. Wer gefunden ist, wohnt in deiner Bucht und hilft dir.`
        : `${have} von ${relatives.length} sind gefunden. Hast du selbst schon alle, findest du bei einem Hilferuf jemanden aus dieser Familie.`;

  const centre = make('div', '', 'family-person family-captain');
  const ship = flagImage(captain.flag);
  ship.style.borderColor = color;
  centre.append(ship, make('strong', mine ? `${captain.name} (du)` : captain.name), make('span', captain.female ? 'Kapitänin' : 'Kapitän', 'family-role'));

  const tree = make('div', '', 'family-tree');
  const row = (nodes: HTMLElement[]): HTMLElement => {
    // Ein Paar steht enger als eine Dreierreihe: Der Ast dazwischen ist kürzer.
    const line = make('div', '', nodes.length === 2 ? 'family-row pair' : 'family-row');
    line.append(...nodes);
    return line;
  };
  const cards = relatives.map((one) => person(one, captain.family.includes(one.id), color, talk));
  if (cards.length === 6) {
    // Oben die Großeltern, in der Mitte Onkel und Tante neben dem Kapitän, unten die Geschwister.
    tree.append(row(cards.slice(0, 2)), row([cards[2] as HTMLElement, centre, cards[3] as HTMLElement]), row(cards.slice(4, 6)));
  } else {
    tree.append(row([centre]), row(cards));
  }
  // Der Satz steht auch zum Lesen da: Ohne Ton passiert beim Klick sonst scheinbar nichts.
  const speaker = relatives.find((one) => one.id === said?.id);
  const words = said && speaker ? `${speaker.name}: „${said.text}“` : have > 0 ? 'Klick jemanden an, der gefunden ist!' : '';
  container.replaceChildren(tabs, make('p', intro, 'family-intro'), make('p', words, 'family-said'), tree);
}
