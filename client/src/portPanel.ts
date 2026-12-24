// Die Hafenansicht: Wer in einem Hafenbecken liegt, kann an Land gehen.
// Zuerst kommt das Bild der Stadt. Schilder im Bild führen zum Hafen, in die
// Taverne und zum Gouverneur. In jedem Raum klappt erst ein Klick auf das
// passende Schild die Tafel auf (Werft, Handelsposten, Crew ...). So bleibt
// das Bild frei, bis man etwas tun will.
// Das Fenster zeigt nur an und schickt Wünsche an den Server. Ob etwas
// klappt und was es kostet, entscheidet der Server.

import type { PortInfo, TradeAction } from '../../shared/protocol.ts';
import type { Session } from './session.ts';
import { colorOf } from './shipArt.ts';
import { amountOf, buildRow, button, canPay, costText, element, make, shipPicture, spotButton, symbol, type Spot } from './ui.ts';

const AMOUNTS = [1, 5, 10];
const SCENES = 'assets/szenen';

type Room = 'overview' | 'harbor' | 'tavern' | 'governor';
/** Tafeln, die über dem Bild aufklappen. */
type Board = 'yard' | 'trade' | 'crew' | 'audience' | 'island';

/** Bild je Raum. Der Überblick nimmt das Stadtbild des Hafens. */
const ROOM_PICTURE: Partial<Record<Room, string>> = {
  harbor: `${SCENES}/hafen.jpg`,
  tavern: `${SCENES}/taverne.jpg`,
  governor: `${SCENES}/gouverneur.jpg`,
};

/** Ein Schild führt entweder in einen Raum oder klappt eine Tafel auf. */
interface PortSpot extends Spot {
  room?: Room;
  board?: Board;
}

/**
 * Wo die Schilder im Stadtbild sitzen. Die Bilder der vier Nationen sind
 * gleich aufgebaut, das Piratennest sieht anders aus.
 */
const TOWN_SPOTS: Record<'nation' | 'piratennest', Record<'harbor' | 'tavern' | 'governor' | 'island', [number, number]>> = {
  nation: { harbor: [63, 55], tavern: [85, 62], governor: [34, 19], island: [22, 66] },
  piratennest: { harbor: [50, 62], tavern: [82, 67], governor: [18, 24], island: [15, 70] },
};

/** Schilder in den Räumen: Sie sitzen auf der passenden Stelle im Bild. */
const ROOM_SPOTS: Record<Exclude<Room, 'overview'>, PortSpot[]> = {
  harbor: [
    { id: 'open-yard', label: 'Werft', symbol: 'reparatur', x: 22, y: 46, board: 'yard' },
    { id: 'open-trade', label: 'Handelsposten', symbol: 'handel', x: 82, y: 36, board: 'trade' },
  ],
  tavern: [{ id: 'open-crew', label: 'Crew anheuern', symbol: 'crew', x: 38, y: 44, board: 'crew' }],
  governor: [{ id: 'open-audience', label: 'Gouverneur', symbol: 'ruhm', x: 29, y: 40, board: 'audience' }],
};

export class PortPanel {
  private readonly session: Session;
  private readonly hint = element<HTMLDivElement>('port-hint');
  private readonly hintButton = element<HTMLButtonElement>('port-hint-button');
  private readonly panel = element<HTMLDivElement>('port');
  private readonly card = element<HTMLDivElement>('port-card');
  private readonly title = element<HTMLHeadingElement>('port-title');
  private readonly nation = element<HTMLParagraphElement>('port-nation');
  private readonly info = element<HTMLParagraphElement>('port-info');
  private readonly spots = element<HTMLDivElement>('port-spots');
  private readonly boards: Record<Board, HTMLElement> = {
    yard: element('port-yard'),
    trade: element('port-harbor'),
    crew: element('port-tavern'),
    audience: element('port-governor'),
    island: element('port-island'),
  };
  private readonly backButton = element<HTMLButtonElement>('port-back');
  private readonly message = element<HTMLParagraphElement>('port-message');
  private readonly status = element<HTMLParagraphElement>('trade-status');
  private readonly amounts = element<HTMLSpanElement>('trade-amounts');
  private readonly rows = element<HTMLTableSectionElement>('trade-rows');
  private readonly yard = element<HTMLDivElement>('yard-rows');
  private readonly crew = element<HTMLDivElement>('tavern-crew');
  private readonly islandBox = element<HTMLDivElement>('island-box');

  /** Hafen, in dessen Becken das eigene Schiff gerade liegt. */
  private nearby: PortInfo | null = null;
  /** Hafen, dessen Ansicht offen ist. */
  private open: PortInfo | null = null;
  private room: Room = 'overview';
  /** Tafeln, die gerade aufgeklappt sind. */
  private readonly shown = new Set<Board>();
  private amount = 1;

  constructor(session: Session) {
    this.session = session;
    this.hintButton.addEventListener('click', () => this.toggle());
    element<HTMLButtonElement>('port-leave').addEventListener('click', () => this.close());
    this.backButton.addEventListener('click', () => this.enter('overview'));
    for (const [board, node] of Object.entries(this.boards) as [Board, HTMLElement][]) {
      node.querySelector('.panel-close')?.addEventListener('click', () => this.setBoard(board, false));
    }

    for (const amount of AMOUNTS) {
      this.amounts.append(
        button(String(amount), true, () => {
          this.amount = amount;
          this.render();
        }),
      );
    }

    session.onYou(() => {
      this.showMessage('');
      this.render();
    });
    session.onIsland(() => this.render());
    session.onFailed((text) => {
      if (this.open) this.showMessage(text);
    });
  }

  get isOpen(): boolean {
    return this.open !== null;
  }

  /** Von der Szene in jedem Bild gemeldet: Welcher Hafen ist in Reichweite? */
  setNearby(port: PortInfo | null): void {
    if (port?.id === this.nearby?.id) return;
    this.nearby = port;
    // Treibt das Schiff aus dem Hafenbecken, schließt sich die Ansicht.
    if (this.open && this.open.id !== port?.id) this.close();
    this.renderHint();
  }

  /** Taste H oder Klick auf den Hinweis. Gibt zurück, ob es hier etwas zu öffnen oder schließen gab. */
  toggle(): boolean {
    if (this.open) {
      this.close();
      return true;
    }
    if (this.nearby && this.session.phase === 'playing') {
      this.show(this.nearby);
      return true;
    }
    return false;
  }

  /** Taste Esc: erst die Tafeln zuklappen, dann aus dem Raum zurück zur Stadt, dann aufs Schiff. */
  back(): void {
    if (!this.open) return;
    if (this.shown.size > 0) {
      this.shown.clear();
      this.showMessage('');
      this.render();
    } else if (this.room === 'overview') this.close();
    else this.enter('overview');
  }

  close(): void {
    if (!this.open) return;
    this.open = null;
    this.panel.hidden = true;
    this.renderHint();
  }

  private show(port: PortInfo): void {
    this.open = port;
    // Im Hafen wird angelegt: Segel runter, damit das Schiff nicht davonfährt.
    this.session.dropSails();
    this.title.textContent = port.name;
    this.nation.textContent = `gehört um 1700 zu ${port.nation}`;
    this.info.textContent = port.info;
    this.panel.hidden = false;
    this.enter('overview');
    this.renderHint();
  }

  private enter(room: Room): void {
    const port = this.open;
    if (!port) return;
    this.room = room;
    this.shown.clear();
    const picture = ROOM_PICTURE[room] ?? `${SCENES}/stadt_${port.view}.jpg`;
    this.card.style.backgroundImage = `url("${picture}")`;
    this.backButton.hidden = room === 'overview';
    this.showMessage('');
    this.render();
  }

  private setBoard(board: Board, show: boolean): void {
    if (show) this.shown.add(board);
    else this.shown.delete(board);
    this.showMessage('');
    this.render();
  }

  /** Die Schilder des Raums, in dem man gerade steht. */
  private spotsHere(port: PortInfo): PortSpot[] {
    if (this.room !== 'overview') return ROOM_SPOTS[this.room];
    const at = TOWN_SPOTS[port.view === 'piratennest' ? 'piratennest' : 'nation'];
    const spots: PortSpot[] = [
      { id: 'go-harbor', label: 'Hafen', symbol: 'anker', x: at.harbor[0], y: at.harbor[1], room: 'harbor' },
      { id: 'go-tavern', label: 'Taverne', symbol: 'rum', x: at.tavern[0], y: at.tavern[1], room: 'tavern' },
    ];
    if (port.governor) {
      spots.push({ id: 'go-governor', label: 'Gouverneur', symbol: 'ruhm', x: at.governor[0], y: at.governor[1], room: 'governor' });
    }
    if (this.session.island?.portId === port.id) {
      spots.push({ id: 'go-island', label: 'Festung der Piratenbande', symbol: 'verteidigung', x: at.island[0], y: at.island[1], board: 'island' });
    }
    return spots;
  }

  private showMessage(text: string): void {
    this.message.textContent = text;
    this.message.hidden = text === '';
  }

  private renderHint(): void {
    const show = this.nearby !== null && this.open === null;
    this.hint.hidden = !show;
    if (show && this.nearby) {
      this.hintButton.textContent = `${this.nearby.name} (${this.nearby.nation}): An Land gehen mit Taste H`;
    }
  }

  private render(): void {
    const port = this.open;
    if (!port) return;
    // Schilder: Ist die Tafel eines Schilds offen, verschwindet es so lange.
    this.spots.replaceChildren(
      ...this.spotsHere(port)
        .filter((spot) => !spot.board || !this.shown.has(spot.board))
        .map((spot) =>
          spotButton(spot, () => {
            if (spot.room) this.enter(spot.room);
            else if (spot.board) this.setBoard(spot.board, true);
          }),
        ),
    );
    for (const [board, node] of Object.entries(this.boards) as [Board, HTMLElement][]) node.hidden = !this.shown.has(board);
    // Der Satz über die Stadt steht nur im Überblick und macht Platz, wenn eine Tafel offen ist.
    this.info.hidden = this.room !== 'overview' || this.shown.size > 0;

    if (this.shown.has('trade')) this.renderTrade(port);
    if (this.shown.has('yard')) this.renderYard();
    if (this.shown.has('crew')) this.renderTavern();
    if (this.shown.has('island')) this.renderIsland();
  }

  // -------------------------------------------------------------------------
  // Hafen: Handelsposten und Werft
  // -------------------------------------------------------------------------

  private trade(port: PortInfo, good: string, action: TradeAction): void {
    this.showMessage('');
    this.session.trade(port.id, good, action, this.amount);
  }

  private renderTrade(port: PortInfo): void {
    const { gold, cargo, capacity } = this.session.you;
    const used = Object.values(cargo).reduce((sum, n) => sum + n, 0);

    this.status.textContent = `Dein Gold: ${gold}   ·   Laderaum: ${used} von ${capacity}`;
    [...this.amounts.querySelectorAll('button')].forEach((node, index) => {
      node.classList.toggle('active', AMOUNTS[index] === this.amount);
    });

    const rows: HTMLTableRowElement[] = [];
    for (const good of this.session.goods) {
      const price = Object.hasOwn(port.prices, good.id) ? port.prices[good.id] : undefined;
      if (!price) continue;
      const owned = amountOf(cargo, good.id);
      const tr = make('tr');
      tr.dataset.good = good.id;
      const buy = make('td');
      buy.append(button(`Kaufen für ${price.buy}`, gold >= price.buy && used < capacity, () => this.trade(port, good.id, 'buy')));
      const sell = make('td');
      sell.append(button(`Verkaufen für ${price.sell}`, owned > 0, () => this.trade(port, good.id, 'sell')));
      const name = make('td', '', 'good');
      const icon = symbol(good.symbol);
      if (icon) name.append(icon);
      name.append(good.name);
      tr.append(name, make('td', String(owned), 'owned'), buy, sell);
      rows.push(tr);
    }
    this.rows.replaceChildren(...rows);
  }

  /** Ein Schiff zum Kaufen: Bild, Werte, Preis und Knopf. */
  private shipRow(offer: Session['shipyard'][number]): HTMLElement {
    const you = this.session.you;
    const self = this.session.ships.get(this.session.selfId);
    const color = self ? colorOf(self) : { name: 'rot', kenney: 3 };
    const row = make('div', '', 'build-row ship-row');
    row.dataset.ship = offer.id;
    const image = make('img', '', 'ship-picture');
    image.src = shipPicture(offer.model, color.name, color.kenney);
    image.alt = '';
    const body = make('div', '', 'build-body');
    const head = make('div', '', 'build-head');
    head.append(make('strong', offer.name));
    const stats = `Rumpf ${offer.hull} · ${offer.cannons} Kanonen je Seite · Laderaum ${offer.cargo} · Crew ${offer.crew}`;
    body.append(head, make('p', `${offer.text} ${stats}`, 'build-text'));

    const foot = make('div', '', 'build-foot');
    const yard = amountOf(you.buildings, 'werft');
    if (you.shipType === offer.id) {
      foot.append(make('span', 'Dein Schiff', 'build-done'));
    } else {
      const blocked = yard < offer.needsYard ? `Braucht die Werft in deiner Bucht auf Stufe ${offer.needsYard}` : '';
      const affordable = canPay(you, offer.price);
      foot.append(make('span', blocked || costText(offer.price, this.session.goods), blocked || !affordable ? 'build-cost missing' : 'build-cost'));
      foot.append(
        button('Kaufen', !blocked && affordable, () => {
          this.showMessage('');
          this.session.buyShip(offer.id);
        }),
      );
    }
    body.append(foot);
    row.append(image, body);
    return row;
  }

  /** Werft: ein größeres Schiff kaufen und das Schiff verbessern. Beides hängt an der Werft in der eigenen Bucht. */
  private renderYard(): void {
    const you = this.session.you;
    const ships = this.session.shipyard.map((offer) => this.shipRow(offer));
    const rows = this.session.upgrades.map((option) => {
      const level = amountOf(you.upgrades, option.id);
      const blocked =
        level < option.levels.length && level + 1 > you.maxUpgradeLevel
          ? `Braucht die Werft in deiner Bucht auf Stufe ${level}`
          : '';
      return buildRow(option, level, you, this.session.goods, blocked, () => {
        this.showMessage('');
        this.session.upgradeShip(option.id);
      });
    });
    this.yard.replaceChildren(make('h4', 'Schiffe'), ...ships, make('h4', 'Ausbau'), ...rows);
  }

  // -------------------------------------------------------------------------
  // Taverne: Crew anheuern
  // -------------------------------------------------------------------------

  private renderTavern(): void {
    const { crew, maxCrew, gold } = this.session.you;
    const price = this.session.hirePrice;
    const missing = maxCrew - crew;
    const hire = (amount: number): void => {
      this.showMessage('');
      this.session.hire(amount);
    };
    const status = make('p', `Deine Crew: ${crew} von ${maxCrew} Matrosen   ·   Dein Gold: ${gold}`, 'crew-status');
    const why = make(
      'p',
      missing > 0
        ? 'Mit voller Crew laden deine Kanonen am schnellsten nach.'
        : 'Deine Crew ist vollzählig. Mehr Platz gibt es mit einer Taverne in deiner Bucht.',
    );
    const buttons = make('div', '', 'crew-buttons');
    buttons.append(
      button(`1 Matrose für ${price} Gold`, missing > 0 && gold >= price, () => hire(1)),
      button(
        missing > 1 ? `Alle ${missing} für ${missing * price} Gold` : 'Alle anheuern',
        missing > 1 && gold >= price,
        () => hire(missing),
      ),
    );
    this.crew.replaceChildren(status, why, buttons);
  }

  // -------------------------------------------------------------------------
  // Festung der Piratenbande: gemeinsam einzahlen
  // -------------------------------------------------------------------------

  private renderIsland(): void {
    const island = this.session.island;
    if (!island) return;
    const you = this.session.you;
    const nodes: HTMLElement[] = [make('h3', island.name)];

    const steps = make('p', '', 'island-steps');
    island.levelNames.forEach((name, index) => {
      steps.append(make('span', name, index < island.level ? 'done' : index === island.level ? 'next' : ''));
    });
    nodes.push(steps);

    const need = island.need;
    if (!need) {
      nodes.push(make('p', 'Die Festung ist fertig ausgebaut. Gut gemacht, Piratenbande!'));
    } else {
      nodes.push(make('p', `Nächste Stufe: ${island.levelNames[island.level] ?? ''}. Alle zahlen gemeinsam ein.`));
      const donate = (what: string, amount: number): void => {
        this.showMessage('');
        this.session.donate(what, amount);
      };
      const line = (label: string, what: string, have: number, wanted: number, owned: number, steps: number[]): HTMLElement => {
        const row = make('div', '', 'island-row');
        row.dataset.what = what;
        const open = wanted - have;
        row.append(make('strong', label), make('span', `${have} von ${wanted}`, open > 0 ? '' : 'full'));
        const buttons = make('span', '', 'island-buttons');
        for (const amount of steps) {
          buttons.append(button(`+${amount}`, open > 0 && owned >= 1, () => donate(what, amount)));
        }
        buttons.append(button('alles', open > 0 && owned >= 1, () => donate(what, Math.min(open, owned))));
        row.append(buttons);
        return row;
      };
      nodes.push(line('Gold', 'gold', island.have.gold, need.gold, you.gold, [10, 50]));
      for (const good of this.session.goods) {
        const wanted = amountOf(need.goods, good.id);
        if (wanted < 1) continue;
        nodes.push(line(good.name, good.id, amountOf(island.have.goods, good.id), wanted, amountOf(you.cargo, good.id), [1, 5]));
      }
    }

    // Piratenehre: Jeder sieht, wer wie viel beigetragen hat.
    if (island.contributions.length > 0) {
      const list = make('p', '', 'island-givers');
      list.append(make('strong', 'Beiträge: '));
      list.append(
        island.contributions
          .map((entry) => {
            const parts = [`${entry.gold} Gold`];
            for (const good of this.session.goods) {
              const amount = amountOf(entry.goods, good.id);
              if (amount > 0) parts.push(`${amount} ${good.name}`);
            }
            return `${entry.name} ${parts.join(', ')}`;
          })
          .join('   ·   '),
      );
      nodes.push(list);
    }
    this.islandBox.replaceChildren(...nodes);
  }
}
