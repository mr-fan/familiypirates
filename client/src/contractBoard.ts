// Aufträge an Land: laufender Auftrag, Angebote des Hafens, die große Lieferung
// und die Wettfahrt. Auf See: das Banner der Wettfahrt und der Handel mit dem Marktschiff.
// Entscheiden tut immer der Server, hier wird nur angezeigt und gefragt.

import { MARKET_RANGE, rescuePicture, type ContractInfo, type ContractKind, type PortInfo, type RescueOffer, type SeaThing } from '../../shared/protocol.ts';
import type { Session } from './session.ts';
import { amountOf, button, element, make } from './ui.ts';

const EXTRA = 'assets/piratenspiel/einzeln/PNG';
const PICTURES: Record<ContractKind | 'relief' | 'race' | 'rescue', string> = {
  rescue: `${EXTRA}/symbole/symbol_verwandte.png`,
  delivery: `${EXTRA}/symbole/symbol_handel.png`,
  letter: 'assets/auftraege/flaschenpost.webp',
  explorer: `${EXTRA}/symbole/symbol_kompass.png`,
  flotsam: `${EXTRA}/ereignisse_see/treibgut_kiste.png`,
  pirates: `${EXTRA}/symbole/symbol_angriff.png`,
  escort: 'assets/auftraege/geleitbrief.webp',
  kraken: `${EXTRA}/ereignisse_see/krakenarme.png`,
  relief: `${EXTRA}/symbole/symbol_holz.png`,
  race: `${EXTRA}/symbole/symbol_zeit.png`,
};

const portName = (session: Session, id: string): string => session.ports.find((port) => port.id === id)?.name ?? '';

/** "2 von 5", nur wenn es etwas zu zählen gibt. */
export function progressText(contract: ContractInfo): string {
  return contract.need > 1 ? `${contract.have} von ${contract.need}` : '';
}

/** Ein Ziel auf der Karte: wohin der Pfeil zeigt und wo der Ring sitzt (Pixel). */
export interface Goal {
  dock: { x: number; y: number };
  mark: { x: number; y: number };
  /** Ein Schiff, das davonfährt, bekommt ein rotes Kreuz statt des goldenen Rings. */
  ship: boolean;
}

/** Wohin der Kapitän gerade soll: erst die Wettfahrt, dann der Sonderauftrag, dann der Auftrag. Leer, wenn der Ort egal ist. */
export function destination(session: Session): Goal | null {
  const race = session.quests.race;
  const racing = race && race.phase === 'run' && session.selfId !== null && race.racers.includes(session.selfId);
  const shipId = session.you.rescue?.shipId;
  const chased = !racing && shipId !== undefined ? session.sampleShips().find((ship) => ship.id === shipId) : undefined;
  if (chased) return { dock: chased, mark: chased, ship: true };
  const id = racing ? race.toId : (session.you.contract?.toId ?? '');
  const port = session.ports.find((one) => one.id === id);
  if (!port) return null;
  const tile = session.world?.tileSize ?? 64;
  return { dock: port.dock, mark: { x: (port.fort.x + 1) * tile, y: (port.fort.y + 1) * tile }, ship: false };
}

/** Baut die Tafel „Aufträge“ im Hafen. */
export function renderContracts(box: HTMLElement, session: Session, port: PortInfo): void {
  const { you, quests } = session;
  const row = (kind: ContractKind | 'relief' | 'race' | 'rescue', title: string, text: string, gold: string, side: HTMLElement | null): HTMLElement => {
    const node = make('div', '', 'contract');
    node.dataset.kind = kind;
    const picture = make('img');
    picture.src = PICTURES[kind];
    picture.alt = '';
    const body = make('div', '', 'contract-text');
    body.append(make('strong', title), make('span', text), make('small', gold));
    node.append(picture, body);
    if (side) node.append(side);
    return node;
  };
  const nodes: HTMLElement[] = [];

  const { rescue } = you;
  if (rescue) {
    nodes.push(make('h4', 'Dein Sonderauftrag'), row('rescue', rescue.title, rescue.text, `Lohn: ${rescue.reward}`, button('Zurückgeben', true, () => session.rescue('cancel'))));
    nodes[1]?.classList.add('mine');
  }

  const mine = you.contract;
  if (mine) {
    const progress = progressText(mine);
    nodes.push(make('h4', 'Dein Auftrag'), row(mine.kind, progress ? `${mine.title}: ${progress}` : mine.title, mine.text, `Lohn: ${mine.gold} Gold`, button('Zurückgeben', true, () => session.contract('cancel'))));
    nodes.at(-1)?.classList.add('mine');
  }

  // Erst, was die ganze Bande angeht.
  const relief = quests.relief;
  const race = quests.race;
  nodes.push(make('h4', 'Für alle zusammen'));
  if (relief) {
    const good = session.goods.find((one) => one.id === relief.goodId)?.name ?? '';
    const aboard = amountOf(you.cargo, relief.goodId);
    const here = relief.portId === port.id;
    const missing = relief.need - relief.have;
    nodes.push(
      row(
        'relief',
        `Hilfe für ${portName(session, relief.portId)}: ${relief.have} von ${relief.need} ${good}`,
        'Ein Sturm hat die Stadt getroffen. Sammelt gemeinsam, jeder Helfer bekommt am Ende gleich viel.',
        here ? `Du hast ${aboard} ${good} an Bord.` : `Abgeben kannst du nur in ${portName(session, relief.portId)}.`,
        here ? button(`${Math.min(aboard, missing) || 'Nichts'} abgeben`, aboard > 0, () => session.relief(Math.min(aboard, missing))) : null,
      ),
    );
  }
  const raceText = race
    ? race.phase === 'gather'
      ? `Start ist gleich in ${portName(session, race.fromId)}. Wer dort im Hafenbecken liegt, fährt mit.`
      : `Die Wettfahrt nach ${portName(session, race.toId)} läuft.`
    : session.quests.race === null && [...session.ships.values()].filter((ship) => ship.kind === 'player').length > 1
      ? `Ruf alle Kapitäne nach ${port.name}. Wer zuerst im Ziel ist, gewinnt.`
      : 'Heute fährst du allein gegen die Zeit. Schaffst du es?';
  nodes.push(row('race', 'Wettfahrt', raceText, race ? '' : 'Das Ziel erfahrt ihr beim Start-Ruf.', race ? null : button('Zur Wettfahrt rufen', true, () => session.race())));

  nodes.push(make('h4', port.governor ? `Aufträge aus ${port.name}` : 'Aufträge vom Piratenkönig'));
  if (you.offers.length === 0) nodes.push(make('p', 'Gerade hängt hier nichts Neues. In anderen Häfen gibt es andere Aufträge.', 'later'));
  you.offers.forEach((offer, index) => {
    nodes.push(row(offer.kind, offer.title, offer.text, `Lohn: ${offer.gold} Gold${port.governor ? ' und Ansehen' : ' und ein Zuschlag vom König'}`, button('Annehmen', !mine, () => session.contract('take', index))));
  });
  nodes.push(make('p', mine ? 'Du kannst immer nur einen Auftrag haben. Zurückgeben kostet nichts.' : 'Ist ein Auftrag geschafft, bekommst du den Lohn sofort. Zeitdruck gibt es keinen.', 'later'));
  box.replaceChildren(...nodes);
}

/** Baut die Tafel eines Sonderauftrags: das Bild, die Bitte und der Lohn. */
export function renderRescue(box: HTMLElement, session: Session, offer: RescueOffer): void {
  const picture = make('img', '', 'rescue-picture');
  picture.src = `assets/szenen/${rescuePicture(offer.source, offer.victim)}.jpg`;
  picture.alt = '';
  const busy = session.you.rescue !== null;
  const take = button('Ich helfe!', !busy, () => session.rescue('take', offer.source));
  take.classList.add('fence-next');
  box.replaceChildren(
    make('h3', offer.title),
    picture,
    make('p', `„${offer.text}“`),
    make('p', `Lohn: ${offer.reward}`, 'card-ask'),
    take,
    ...(busy ? [make('p', 'Du verfolgst schon einen Piraten. Bring das zuerst zu Ende.', 'later')] : []),
  );
}

/** Banner der Wettfahrt oben in der Mitte: Start, Restzeit und wie weit es noch ist. */
export class RaceBanner {
  private readonly session: Session;
  private readonly banner = element<HTMLDivElement>('race-banner');

  constructor(session: Session) {
    this.session = session;
    window.setInterval(() => this.render(), 250);
  }

  private render(): void {
    const session = this.session;
    const race = session.quests.race;
    const id = session.selfId;
    let text = '';
    if (race && session.phase === 'playing') {
      const left = Math.max(0, Math.round(race.seconds - (performance.now() - session.questsAt) / 1000));
      const to = portName(session, race.toId);
      if (race.phase === 'gather') text = `Wettfahrt nach ${to}! Start in ${left} Sekunden in ${portName(session, race.fromId)}.`;
      else if (id !== null && race.racers.includes(id)) text = race.racers.length > 1 ? `Wettfahrt nach ${to}! Folge dem gelben Pfeil.` : left > 0 ? `Wettfahrt nach ${to}! Noch ${left} Sekunden.` : `Wettfahrt nach ${to}! Die Zeit ist um, der Trostpreis wartet.`;
    }
    if (text === this.banner.textContent) return;
    this.banner.textContent = text;
    this.banner.hidden = text === '';
  }
}

/** Handel mit dem Marktschiff, solange es in Reichweite ist. */
export class MarketHint {
  private readonly session: Session;
  private readonly hint = element<HTMLDivElement>('market-hint');
  private near: SeaThing | null = null;
  private shown = '';

  constructor(session: Session) {
    this.session = session;
    session.onYou(() => this.render());
  }

  /** Von der Szene in jedem Bild gemeldet: das eigene Schiff, oder nichts. */
  setShip(own: { x: number; y: number } | undefined): void {
    this.near = own ? (this.session.sea.find((thing) => thing.kind === 'market' && thing.deal && Math.hypot(thing.x - own.x, thing.y - own.y) <= MARKET_RANGE) ?? null) : null;
    this.render();
  }

  /** Taste H neben dem Marktschiff: ein Stück kaufen. */
  buy(amount = 1): boolean {
    if (!this.near) return false;
    this.session.market(amount);
    return true;
  }

  private render(): void {
    const deal = this.near?.deal;
    const { you, goods } = this.session;
    const free = you.capacity - Object.values(you.cargo).reduce((sum, count) => sum + count, 0);
    const can = deal ? Math.min(deal.left, free, Math.floor(you.gold / deal.price)) : 0;
    const key = deal ? `${deal.goodId}|${deal.price}|${deal.left}|${can}` : '';
    if (key === this.shown) return;
    this.shown = key;
    this.hint.hidden = !deal;
    if (!deal) return;
    const good = goods.find((one) => one.id === deal.goodId)?.name ?? '';
    const why = can > 0 ? '' : free < 1 ? ' Dein Laderaum ist voll.' : ' Dafür reicht dein Gold nicht.';
    const buttons = [button('1 kaufen (Taste H)', can >= 1, () => this.buy(1)), button('5 kaufen', can >= 5, () => this.buy(5))];
    // Die Tastatur gehört gleich wieder dem Schiff.
    for (const one of buttons) one.addEventListener('click', () => one.blur());
    this.hint.replaceChildren(make('span', `Marktschiff: ${good} für nur ${deal.price} Gold je Stück, noch ${deal.left} da.${why}`), ...buttons);
  }
}
