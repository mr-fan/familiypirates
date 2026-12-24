// Die eigene Bucht: Wer im Becken seiner Bucht liegt, kann an Land gehen,
// Gebäude bauen und Waren ins Lager legen.
// Das Fenster zeigt nur an und schickt Wünsche an den Server.

import type { BayInfo } from '../../shared/protocol.ts';
import type { Session } from './session.ts';
import { amountOf, buildRow, button, element, make } from './ui.ts';

const AMOUNTS = [1, 5, 10];

export class BayPanel {
  private readonly session: Session;
  private readonly hint = element<HTMLDivElement>('bay-hint');
  private readonly hintButton = element<HTMLButtonElement>('bay-hint-button');
  private readonly panel = element<HTMLDivElement>('bay');
  private readonly title = element<HTMLHeadingElement>('bay-title');
  private readonly buildings = element<HTMLDivElement>('bay-buildings');
  private readonly storage = element<HTMLDivElement>('bay-storage');
  private readonly message = element<HTMLParagraphElement>('bay-message');

  /** Bucht, in deren Becken das eigene Schiff gerade liegt. */
  private nearby: BayInfo | null = null;
  private open = false;
  private amount = 1;

  constructor(session: Session) {
    this.session = session;
    this.hintButton.addEventListener('click', () => this.toggle());
    element<HTMLButtonElement>('bay-leave').addEventListener('click', () => this.close());
    session.onYou(() => {
      this.showMessage('');
      this.render();
    });
    session.onFailed((text) => {
      if (this.open) this.showMessage(text);
    });
  }

  get isOpen(): boolean {
    return this.open;
  }

  private isOwn(bay: BayInfo | null): boolean {
    return bay !== null && bay.id === this.session.you.bayId;
  }

  /** Von der Szene in jedem Bild gemeldet: Welche Bucht ist in Reichweite? */
  setNearby(bay: BayInfo | null): void {
    if (bay?.id === this.nearby?.id && bay?.ownerId === this.nearby?.ownerId) return;
    this.nearby = bay;
    if (this.open && !this.isOwn(bay)) this.close();
    this.renderHint();
  }

  /** Taste H oder Klick auf den Hinweis. Gibt zurück, ob es hier etwas zu öffnen oder schließen gab. */
  toggle(): boolean {
    if (this.open) {
      this.close();
      return true;
    }
    if (this.isOwn(this.nearby) && this.session.phase === 'playing') {
      this.open = true;
      // In der Bucht wird angelegt: Segel runter.
      this.session.dropSails();
      this.panel.hidden = false;
      this.showMessage('');
      this.render();
      this.renderHint();
      return true;
    }
    return false;
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.panel.hidden = true;
    this.renderHint();
  }

  private showMessage(text: string): void {
    this.message.textContent = text;
    this.message.hidden = text === '';
  }

  private renderHint(): void {
    const bay = this.nearby;
    this.hint.hidden = bay === null || this.open;
    if (!bay) return;
    const own = this.isOwn(bay);
    this.hintButton.disabled = !own;
    this.hintButton.textContent = own
      ? `${bay.name}, deine Bucht: An Land gehen mit Taste H`
      : bay.ownerName
        ? `${bay.name}: die Bucht von ${bay.ownerName}`
        : `${bay.name}: eine freie Bucht`;
  }

  private render(): void {
    const bay = this.nearby;
    if (!this.open || !bay) return;
    const you = this.session.you;
    this.title.textContent = `${bay.name}, deine Bucht`;

    // Gebäude: Zuerst muss der Steg stehen.
    const noDock = amountOf(you.buildings, 'steg') < 1;
    this.buildings.replaceChildren(
      ...this.session.buildings.map((option) => {
        const level = amountOf(you.buildings, option.id);
        const blocked = noDock && option.id !== 'steg' ? 'Baue zuerst den Steg' : '';
        return buildRow(option, level, you, this.session.goods, blocked, () => {
          this.showMessage('');
          this.session.build(option.id);
        });
      }),
    );

    this.renderStorage();
  }

  /** Lager: Waren einlagern und herausholen. Was im Lager liegt, geht beim Versenken nicht verloren. */
  private renderStorage(): void {
    const you = this.session.you;
    const used = Object.values(you.cargo).reduce((sum, n) => sum + n, 0);
    const stored = Object.values(you.storage).reduce((sum, n) => sum + n, 0);
    const nodes: HTMLElement[] = [make('h3', 'Lager')];
    nodes.push(make('p', `Gold: ${you.gold}   ·   Laderaum: ${used} von ${you.capacity}`, 'bay-status'));

    if (you.storageCapacity < 1) {
      nodes.push(make('p', 'Noch kein Lager. Im Lager sind Waren sicher, auch wenn dein Schiff versenkt wird.', 'later'));
      this.storage.replaceChildren(...nodes);
      return;
    }
    nodes.push(make('p', `Im Lager: ${stored} von ${you.storageCapacity}`, 'bay-status'));

    const amounts = make('div', '', 'amounts');
    amounts.append(make('span', 'Menge je Klick:'));
    for (const amount of AMOUNTS) {
      const node = button(String(amount), true, () => {
        this.amount = amount;
        this.render();
      });
      node.classList.toggle('active', amount === this.amount);
      amounts.append(node);
    }
    nodes.push(amounts);

    const table = make('table');
    const head = make('tr');
    head.append(make('th', 'Ware'), make('th', 'An Bord'), make('th', 'Im Lager'), make('th', ''), make('th', ''));
    table.append(head);
    for (const good of this.session.goods) {
      const onBoard = amountOf(you.cargo, good.id);
      const inStore = amountOf(you.storage, good.id);
      const row = make('tr');
      row.dataset.good = good.id;
      const put = make('td');
      put.append(
        button('Einlagern', onBoard > 0 && stored < you.storageCapacity, () => {
          this.showMessage('');
          this.session.store(good.id, 'in', this.amount);
        }),
      );
      const take = make('td');
      take.append(
        button('Holen', inStore > 0 && used < you.capacity, () => {
          this.showMessage('');
          this.session.store(good.id, 'out', this.amount);
        }),
      );
      row.append(make('td', good.name, 'good'), make('td', String(onBoard)), make('td', String(inStore)), put, take);
      table.append(row);
    }
    nodes.push(table);
    this.storage.replaceChildren(...nodes);
  }
}
