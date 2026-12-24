// Die Hafenansicht: Wer in einem Hafenbecken liegt, kann an Land gehen.
// Zuerst kommt der Überblick über die Stadt, von dort geht es zum Hafen
// (Handelsposten und Werft), in die Taverne (Crew), zum Gouverneur und auf
// Tortuga zur Festung der Piratenbande.
// Das Fenster zeigt nur an und schickt Wünsche an den Server. Ob etwas
// klappt und was es kostet, entscheidet der Server.

import type { PortInfo, TradeAction } from '../../shared/protocol.ts';
import type { Session } from './session.ts';
import { amountOf, buildRow, button, element, make } from './ui.ts';

const AMOUNTS = [1, 5, 10];
const SCENES = 'assets/szenen';

type Room = 'overview' | 'harbor' | 'tavern' | 'governor' | 'island';

/** Bild je Raum. Überblick und Festung nehmen das Stadtbild des Hafens. */
const ROOM_PICTURE: Partial<Record<Room, string>> = {
  harbor: `${SCENES}/hafen.jpg`,
  tavern: `${SCENES}/taverne.jpg`,
  governor: `${SCENES}/gouverneur.jpg`,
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
  private readonly rooms: Record<Room, HTMLElement> = {
    overview: element('port-overview'),
    harbor: element('port-harbor'),
    tavern: element('port-tavern'),
    governor: element('port-governor'),
    island: element('port-island'),
  };
  private readonly governorButton = element<HTMLButtonElement>('go-governor');
  private readonly islandButton = element<HTMLButtonElement>('go-island');
  private readonly backButton = element<HTMLButtonElement>('port-back');
  private readonly message = element<HTMLParagraphElement>('port-message');
  private readonly status = element<HTMLParagraphElement>('trade-status');
  private readonly amounts = element<HTMLSpanElement>('trade-amounts');
  private readonly rows = element<HTMLTableSectionElement>('trade-rows');
  private readonly yardPanel = element<HTMLDivElement>('port-yard');
  private readonly yard = element<HTMLDivElement>('yard-rows');
  private readonly crew = element<HTMLDivElement>('tavern-crew');
  private readonly islandBox = element<HTMLDivElement>('island-box');

  /** Hafen, in dessen Becken das eigene Schiff gerade liegt. */
  private nearby: PortInfo | null = null;
  /** Hafen, dessen Ansicht offen ist. */
  private open: PortInfo | null = null;
  private room: Room = 'overview';
  private amount = 1;

  constructor(session: Session) {
    this.session = session;
    this.hintButton.addEventListener('click', () => this.toggle());
    element<HTMLButtonElement>('port-leave').addEventListener('click', () => this.close());
    this.backButton.addEventListener('click', () => this.enter('overview'));
    element<HTMLButtonElement>('go-harbor').addEventListener('click', () => this.enter('harbor'));
    element<HTMLButtonElement>('go-tavern').addEventListener('click', () => this.enter('tavern'));
    this.governorButton.addEventListener('click', () => this.enter('governor'));
    this.islandButton.addEventListener('click', () => this.enter('island'));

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

  /** Taste Esc: aus einem Raum zurück zum Überblick, vom Überblick aufs Schiff. */
  back(): void {
    if (!this.open) return;
    if (this.room === 'overview') this.close();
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
    this.governorButton.hidden = !port.governor;
    this.islandButton.hidden = this.session.island?.portId !== port.id;
    this.panel.hidden = false;
    this.enter('overview');
    this.renderHint();
  }

  private enter(room: Room): void {
    const port = this.open;
    if (!port) return;
    this.room = room;
    const picture = ROOM_PICTURE[room] ?? `${SCENES}/stadt_${port.view}.jpg`;
    this.card.style.backgroundImage = `url("${picture}")`;
    for (const [name, node] of Object.entries(this.rooms)) node.hidden = name !== room;
    // Die Werft gehört zum Hafen: links die Werft, rechts der Handelsposten.
    this.yardPanel.hidden = room !== 'harbor';
    this.backButton.hidden = room === 'overview';
    this.showMessage('');
    this.render();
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
    if (!this.open) return;
    if (this.room === 'harbor') {
      this.renderTrade(this.open);
      this.renderYard();
    } else if (this.room === 'tavern') {
      this.renderTavern();
    } else if (this.room === 'island') {
      this.renderIsland();
    }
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
      tr.append(make('td', good.name, 'good'), make('td', String(owned), 'owned'), buy, sell);
      rows.push(tr);
    }
    this.rows.replaceChildren(...rows);
  }

  /** Werft: das Schiff verbessern. Höhere Stufen brauchen die Werft in der eigenen Bucht. */
  private renderYard(): void {
    const you = this.session.you;
    const rows = this.session.upgrades.map((option) => {
      const level = amountOf(you.upgrades, option.id);
      const blocked =
        level < option.levels.length && level + 1 > you.maxUpgradeLevel
          ? `Braucht die Werft in deiner Bucht (Stufe ${level})`
          : '';
      return buildRow(option, level, you, this.session.goods, blocked, () => {
        this.showMessage('');
        this.session.upgradeShip(option.id);
      });
    });
    this.yard.replaceChildren(...rows);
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
