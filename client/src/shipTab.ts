// Der Bereich "Mein Schiff" im Einstellungsmenü: Schiffsname, Segelfarbe und der Flaggen-Baukasten.
// Jeder Klick geht gleich an den Server, einen Knopf zum Speichern gibt es nicht. Nur der Name
// wird erst mit "Taufen" (oder der Eingabetaste) übernommen.

import {
  FLAG_COLORS,
  FLAG_INKS,
  FLAG_PATTERNS,
  FLAG_SIGNS,
  firstFlag,
  flagCode,
  parseFlag,
  type Flag,
} from '../../shared/flag.ts';
import { PLAYER_LOOKS, SHIP_NAME_MAX_LENGTH, sanitizeName, type ShipModel } from '../../shared/protocol.ts';
import { CLOTH_COLORS, COLOR_NAMES, PATTERN_NAMES, SIGN_NAMES, flagImage } from './flagArt.ts';
import type { Session } from './session.ts';
import { playerShipPicture } from './shipArt.ts';
import { button, make } from './ui.ts';

/** Vorschläge für den Würfel. Höchstens SHIP_NAME_MAX_LENGTH Zeichen lang. */
export const SHIP_NAMES = [
  'Wilde Hilde', 'Donnerfisch', 'Seestern', 'Mondfee', 'Sturmkatze', 'Flinke Flunder', 'Goldener Hering', 'Rote Krabbe',
  'Salzige Susi', 'Krummer Anker', 'Nebelprinzessin', 'Fliegender Rochen', 'Tanzende Qualle', 'Mutige Möwe', 'Silberflosse',
  'Wellenreiterin', 'Kecke Kokosnuss', 'Brummbär', 'Sieben Winde', 'Freche Makrele', 'Schatzschnüffler', 'Muschelkönigin',
  'Sturmvogel', 'Nasser Socken', 'Glückspilz', 'Tapferes Entlein', 'Haifischzahn', 'Morgenröte', 'Kichernde Robbe', 'Rumpelkiste',
];

const LOOK_NAMES = ['Rot', 'Blau', 'Gelb', 'Grün'];

function pickOther<T>(list: readonly T[], not?: T): T {
  const rest = list.filter((one) => one !== not);
  return (rest[Math.floor(Math.random() * rest.length)] ?? list[0]) as T;
}

export class ShipTab {
  private readonly session: Session;
  private readonly root = make('div', '', 'ship-tab');
  private readonly name = make('input');
  private readonly baptize: HTMLButtonElement;
  private readonly preview = make('div', '', 'ship-preview');
  private readonly choices = make('div', '', 'ship-choices');
  /** Was gerade eingestellt ist. Gilt sofort, auch wenn die Antwort des Servers noch unterwegs ist. */
  private ship = '';
  private look = 0;
  private flag: Flag = parseFlag(firstFlag(0)) as Flag;
  private shown = '';

  constructor(session: Session) {
    this.session = session;
    this.name.type = 'text';
    this.name.maxLength = SHIP_NAME_MAX_LENGTH;
    this.name.placeholder = 'Name des Schiffs';
    this.name.setAttribute('aria-label', 'Name des Schiffs');
    this.name.autocomplete = 'off';
    this.baptize = button('Taufen', true, () => this.rename());
    this.baptize.id = 'ship-baptize';
    this.name.addEventListener('input', () => this.showButton());
    this.name.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') this.rename();
    });
    const dice = button('Würfeln', true, () => {
      this.name.value = pickOther(SHIP_NAMES, this.name.value);
      this.rename();
    });
    dice.id = 'ship-dice';
    dice.title = 'Einen lustigen Namen vorschlagen';

    const naming = make('section');
    const row = make('div', '', 'ship-name');
    row.append(this.name, this.baptize, dice);
    naming.append(make('h3', 'Wie heißt dein Schiff?'), row);
    const right = make('div', '', 'ship-right');
    right.append(naming, this.choices);
    this.root.append(this.preview, right);
  }

  /** Beim Öffnen des Bereichs: alles so zeigen, wie es der Server kennt. */
  open(): HTMLElement {
    const { you } = this.session;
    this.ship = you.ship;
    this.look = you.look;
    this.flag = parseFlag(you.flag) ?? (parseFlag(firstFlag(you.look)) as Flag);
    this.name.value = you.ship;
    this.shown = '';
    this.refresh();
    return this.root;
  }

  /** Neu malen, wenn sich etwas geändert hat, auch bei den anderen Kapitänen (wer hat welche Farbe?). */
  refresh(): void {
    const others = this.session.ranking.filter((one) => one.id !== this.session.selfId);
    const model = this.session.ships.get(this.session.selfId ?? -1)?.model ?? 'schaluppe';
    const state = JSON.stringify([this.look, this.flag, model, this.ship, others.map((one) => [one.name, one.look])]);
    if (state === this.shown) return;
    this.shown = state;
    this.showButton();
    this.drawPreview(model);

    const sails = make('section');
    const looks = make('div', '', 'ship-looks');
    for (let look = 0; look < PLAYER_LOOKS; look++) {
      const node = button('', true, () => {
        this.look = look;
        this.send();
      });
      node.dataset.look = String(look);
      node.classList.toggle('active', look === this.look);
      const picture = make('img');
      picture.src = playerShipPicture(model, look);
      picture.alt = '';
      const same = others.filter((one) => one.look === look).map((one) => one.name);
      node.append(picture, make('strong', LOOK_NAMES[look]), make('small', same.length > 0 ? `hat auch ${same.slice(0, 3).join(', ')}` : ''));
      looks.append(node);
    }
    sails.append(make('h3', 'Farbe der Segel'), looks);

    const kit = make('section');
    const surprise = button('Überrasch mich!', true, () => {
      const cloth = pickOther(FLAG_COLORS, this.flag.cloth);
      this.flag = {
        cloth,
        pattern: pickOther(FLAG_PATTERNS),
        second: pickOther(FLAG_COLORS, cloth),
        sign: pickOther(FLAG_SIGNS, this.flag.sign),
        ink: cloth === 'weiss' || cloth === 'gelb' ? 'dunkel' : 'hell',
      };
      this.send();
    });
    surprise.id = 'flag-surprise';
    const title = make('h3', 'Deine Flagge');
    title.append(surprise);
    kit.append(title);
    kit.append(this.line('Zeichen', FLAG_SIGNS.map((sign) => this.flagButton({ sign }, SIGN_NAMES[sign], sign === this.flag.sign))));
    kit.append(this.line('Tuch', FLAG_COLORS.map((cloth) => this.colorButton({ cloth }, cloth === this.flag.cloth))));
    kit.append(this.line('Muster', FLAG_PATTERNS.map((pattern) => this.flagButton({ pattern }, PATTERN_NAMES[pattern], pattern === this.flag.pattern))));
    // Die zweite Farbe sieht man nur, wenn das Tuch ein Muster hat.
    if (this.flag.pattern !== 'glatt') kit.append(this.line('Zweite Farbe', FLAG_COLORS.map((second) => this.colorButton({ second }, second === this.flag.second))));
    kit.append(this.line('Farbe des Zeichens', FLAG_INKS.map((ink) => this.flagButton({ ink }, ink === 'hell' ? 'Hell' : 'Dunkel', ink === this.flag.ink))));
    this.choices.replaceChildren(sails, kit);
  }

  private drawPreview(model: ShipModel): void {
    const big = flagImage(flagCode(this.flag));
    big.classList.add('ship-flag');
    const ship = make('img', '', 'preview-ship');
    ship.src = playerShipPicture(model, this.look);
    ship.alt = '';
    const self = this.session.ships.get(this.session.selfId ?? -1)?.name ?? '';
    this.preview.replaceChildren(big, ship, make('strong', this.ship || 'Noch ohne Namen'), make('span', self ? `Kapitän${this.session.you.female ? 'in' : ''} ${self}` : ''));
  }

  private line(label: string, nodes: HTMLElement[]): HTMLElement {
    const line = make('div', '', 'flag-line');
    const row = make('div', '', 'flag-row');
    row.append(...nodes);
    line.append(make('strong', label), row);
    return line;
  }

  private change(part: Partial<Flag>): void {
    this.flag = { ...this.flag, ...part };
    // Zweimal dieselbe Farbe ergäbe kein Muster.
    if (this.flag.pattern !== 'glatt' && this.flag.second === this.flag.cloth) this.flag.second = this.flag.cloth === 'weiss' ? 'schwarz' : 'weiss';
    this.send();
  }

  /** Ein Knopf, der zeigt, wie die eigene Flagge mit dieser Wahl aussähe. */
  private flagButton(part: Partial<Flag>, label: string, active: boolean): HTMLButtonElement {
    const node = button('', true, () => this.change(part));
    node.className = active ? 'flag-choice active' : 'flag-choice';
    node.dataset.choice = Object.values(part)[0];
    node.append(flagImage(flagCode({ ...this.flag, ...part })), make('small', label));
    return node;
  }

  private colorButton(part: Partial<Flag>, active: boolean): HTMLButtonElement {
    const color = part.cloth ?? part.second ?? 'weiss';
    const node = button('', true, () => this.change(part));
    node.className = active ? 'flag-color active' : 'flag-color';
    node.dataset.choice = color;
    node.style.background = CLOTH_COLORS[color];
    node.title = COLOR_NAMES[color];
    node.setAttribute('aria-label', COLOR_NAMES[color]);
    return node;
  }

  private showButton(): void {
    this.baptize.disabled = (sanitizeName(this.name.value, SHIP_NAME_MAX_LENGTH) ?? '') === this.ship;
  }

  /** Erst jetzt gilt der Name, der im Feld steht. Leer heißt: wieder ohne Namen. */
  private rename(): void {
    this.ship = sanitizeName(this.name.value, SHIP_NAME_MAX_LENGTH) ?? '';
    this.name.value = this.ship;
    this.send();
  }

  private send(): void {
    this.session.setStyle(this.ship, this.look, flagCode(this.flag));
    this.refresh();
  }
}
