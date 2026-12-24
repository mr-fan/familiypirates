// Das Handelsfenster im Hafen. Es zeigt nur an und schickt Wünsche an den
// Server. Ob ein Handel klappt und was er kostet, entscheidet der Server.

import type { PortInfo, TradeAction } from '../../shared/protocol.ts';
import type { Session } from './session.ts';

const AMOUNTS = [1, 5, 10];

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Element #${id} fehlt in index.html.`);
  return found as T;
}

export class TradePanel {
  private readonly session: Session;
  private readonly hint = element<HTMLDivElement>('port-hint');
  private readonly hintButton = element<HTMLButtonElement>('port-hint-button');
  private readonly panel = element<HTMLDivElement>('trade');
  private readonly title = element<HTMLHeadingElement>('trade-title');
  private readonly nation = element<HTMLParagraphElement>('trade-nation');
  private readonly info = element<HTMLParagraphElement>('trade-info');
  private readonly status = element<HTMLParagraphElement>('trade-status');
  private readonly amounts = element<HTMLDivElement>('trade-amounts');
  private readonly rows = element<HTMLTableSectionElement>('trade-rows');
  private readonly message = element<HTMLParagraphElement>('trade-message');

  /** Hafen, in dessen Becken das eigene Schiff gerade liegt. */
  private nearby: PortInfo | null = null;
  /** Hafen, dessen Fenster offen ist. */
  private open: PortInfo | null = null;
  private amount = 1;

  constructor(session: Session) {
    this.session = session;
    this.hintButton.addEventListener('click', () => this.toggle());
    element<HTMLButtonElement>('trade-close').addEventListener('click', () => this.close());

    for (const amount of AMOUNTS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = String(amount);
      button.addEventListener('click', () => {
        this.amount = amount;
        this.render();
      });
      this.amounts.append(button);
    }

    session.onYouChanged = () => {
      this.message.textContent = '';
      this.render();
    };
    session.onTradeFailed = (text) => {
      this.message.textContent = text;
    };
  }

  get isOpen(): boolean {
    return this.open !== null;
  }

  /** Von der Szene in jedem Bild gemeldet: Welcher Hafen ist in Reichweite? */
  setNearby(port: PortInfo | null): void {
    if (port?.id === this.nearby?.id) return;
    this.nearby = port;
    // Treibt das Schiff aus dem Hafenbecken, schließt sich das Fenster.
    if (this.open && this.open.id !== port?.id) this.close();
    this.renderHint();
  }

  /** Taste E oder Klick auf den Hinweis. */
  toggle(): void {
    if (this.open) this.close();
    else if (this.nearby && this.session.phase === 'playing') this.show(this.nearby);
  }

  close(): void {
    if (!this.open) return;
    this.open = null;
    this.panel.hidden = true;
    this.renderHint();
  }

  private show(port: PortInfo): void {
    this.open = port;
    this.message.textContent = '';
    // Im Hafen wird angelegt: Segel runter, damit das Schiff nicht davonfährt.
    this.session.dropSails();
    this.panel.hidden = false;
    this.render();
    this.renderHint();
  }

  private renderHint(): void {
    const show = this.nearby !== null && this.open === null;
    this.hint.hidden = !show;
    if (show && this.nearby) {
      this.hintButton.textContent = `${this.nearby.name} (${this.nearby.nation}): Handeln mit Taste E`;
    }
  }

  private send(good: string, action: TradeAction): void {
    if (!this.open) return;
    this.message.textContent = '';
    this.session.trade(this.open.id, good, action, this.amount);
  }

  private render(): void {
    const port = this.open;
    if (!port) return;
    const { gold, cargo, capacity } = this.session.you;
    const used = Object.values(cargo).reduce((sum, n) => sum + n, 0);

    this.title.textContent = port.name;
    this.nation.textContent = `gehört um 1700 zu ${port.nation}`;
    this.info.textContent = port.info;
    this.status.textContent = `Dein Gold: ${gold}   ·   Laderaum: ${used} von ${capacity}`;
    [...this.amounts.querySelectorAll('button')].forEach((button, index) => {
      button.classList.toggle('active', AMOUNTS[index] === this.amount);
    });

    const cell = (text: string, className = ''): HTMLTableCellElement => {
      const td = document.createElement('td');
      td.textContent = text;
      if (className) td.className = className;
      return td;
    };
    const tradeButton = (label: string, enabled: boolean, onClick: () => void): HTMLTableCellElement => {
      const td = document.createElement('td');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.disabled = !enabled;
      button.addEventListener('click', onClick);
      td.append(button);
      return td;
    };

    const rows: HTMLTableRowElement[] = [];
    for (const good of this.session.goods) {
      const price = Object.hasOwn(port.prices, good.id) ? port.prices[good.id] : undefined;
      if (!price) continue;
      const owned = Object.hasOwn(cargo, good.id) ? (cargo[good.id] ?? 0) : 0;
      const tr = document.createElement('tr');
      tr.dataset.good = good.id;
      tr.append(
        cell(good.name, 'good'),
        cell(String(owned), 'owned'),
        tradeButton(`Kaufen für ${price.buy}`, gold >= price.buy && used < capacity, () => this.send(good.id, 'buy')),
        tradeButton(`Verkaufen für ${price.sell}`, owned > 0, () => this.send(good.id, 'sell')),
      );
      rows.push(tr);
    }
    this.rows.replaceChildren(...rows);
  }
}
