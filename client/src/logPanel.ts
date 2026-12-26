// Das Logbuch: alle Meldungen zum Nachlesen. Meldungen verschwinden nach ein
// paar Sekunden vom Bildschirm. Wer langsam liest, findet sie hier wieder.
// Im selben Fenster steht der Status: Gold, Laderaum, Crew, Rumpf, Segel, Fahrt.

import { agoText, statusRows } from './helpText.ts';
import type { Session } from './session.ts';
import { element, make } from './ui.ts';

/** So viele Einträge merkt sich das Logbuch. */
const MAX_ENTRIES = 80;
/** So oft wird der Status aufgefrischt, solange er offen ist (Millisekunden). */
const STATUS_REFRESH_MS = 400;

export type LogView = 'log' | 'status';

export class LogPanel {
  private readonly session: Session;
  private readonly panel = element<HTMLDivElement>('logbook');
  private readonly list = element<HTMLDivElement>('log-list');
  private readonly status = element<HTMLDivElement>('status-list');
  private readonly title = element<HTMLHeadingElement>('log-title');
  private readonly tabs = [...this.panel.querySelectorAll<HTMLButtonElement>('.journal-tabs button')];
  private view: LogView = 'log';
  private shownStatus = '';
  private readonly entries: { at: number; text: string }[] = [];
  private open = false;

  constructor(session: Session) {
    this.session = session;
    element<HTMLButtonElement>('log-close').addEventListener('click', () => this.close());
    // Solange es offen ist, zählen die Zeitangaben weiter.
    window.setInterval(() => this.render(), 20_000);
    window.setInterval(() => {
      if (this.open && this.view === 'status') this.renderStatus();
    }, STATUS_REFRESH_MS);
  }

  /** Welche Seite gerade zu sehen ist. */
  get currentView(): LogView {
    return this.view;
  }

  get isOpen(): boolean {
    return this.open;
  }

  /** Trägt eine Meldung ein. Dieselbe Meldung zweimal hintereinander steht nur einmal da. */
  add(text: string): void {
    if (this.entries[0]?.text === text) {
      this.entries[0].at = Date.now();
    } else {
      this.entries.unshift({ at: Date.now(), text });
      if (this.entries.length > MAX_ENTRIES) this.entries.pop();
    }
    this.render();
  }

  /** Taste L: das Logbuch auf und zu. */
  toggle(): void {
    if (this.open && this.view === 'log') this.close();
    else this.show('log');
  }

  /** Öffnet das Fenster mit dem Logbuch oder dem Status. */
  show(view: LogView): void {
    if (this.session.phase !== 'playing') return;
    this.view = view;
    this.open = true;
    this.panel.hidden = false;
    this.render();
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.panel.hidden = true;
  }

  private renderStatus(): void {
    const you = this.session.you;
    const own = this.session.sampleShips().find((ship) => ship.id === this.session.selfId);
    const maxHp = this.session.ships.get(this.session.selfId ?? -1)?.maxHp ?? own?.hp ?? 0;
    const rows = statusRows(you, own, maxHp);
    // Nur neu aufbauen, wenn sich etwas geändert hat.
    const text = rows.map((row) => row.join(': ')).join('|');
    if (text === this.shownStatus) return;
    this.shownStatus = text;
    this.status.replaceChildren(
      ...rows.map(([name, value]) => {
        const row = make('div', '', 'status-row');
        row.append(make('span', name), make('strong', value));
        return row;
      }),
    );
  }

  private render(): void {
    if (!this.open) return;
    const status = this.view === 'status';
    this.title.textContent = status ? 'Status von Schiff und Crew' : 'Logbuch';
    this.list.hidden = status;
    this.status.hidden = !status;
    for (const tab of this.tabs) tab.classList.toggle('active', tab.dataset.journal === this.view);
    if (status) {
      this.shownStatus = '';
      this.renderStatus();
      return;
    }
    if (this.entries.length === 0) {
      this.list.replaceChildren(make('p', 'Noch ist nichts passiert. Hier stehen bald alle Meldungen zum Nachlesen.', 'later'));
      return;
    }
    const now = Date.now();
    this.list.replaceChildren(
      ...this.entries.map((entry) => {
        const row = make('div', '', 'log-entry');
        row.append(make('small', agoText(now - entry.at)), make('span', entry.text));
        return row;
      }),
    );
  }
}
