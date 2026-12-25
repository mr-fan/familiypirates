// Das Logbuch: alle Meldungen zum Nachlesen. Meldungen verschwinden nach ein
// paar Sekunden vom Bildschirm. Wer langsam liest, findet sie hier wieder.

import { agoText } from './helpText.ts';
import type { Session } from './session.ts';
import { element, make } from './ui.ts';

/** So viele Einträge merkt sich das Logbuch. */
const MAX_ENTRIES = 80;

export class LogPanel {
  private readonly session: Session;
  private readonly panel = element<HTMLDivElement>('logbook');
  private readonly list = element<HTMLDivElement>('log-list');
  private readonly openButton = element<HTMLButtonElement>('log-button');
  private readonly entries: { at: number; text: string }[] = [];
  private open = false;

  constructor(session: Session) {
    this.session = session;
    this.openButton.addEventListener('click', () => this.toggle());
    element<HTMLButtonElement>('log-close').addEventListener('click', () => this.close());
    // Solange es offen ist, zählen die Zeitangaben weiter.
    window.setInterval(() => this.render(), 20_000);
  }

  get isOpen(): boolean {
    return this.open;
  }

  /** Erst sichtbar, wenn das Spiel läuft. */
  start(): void {
    this.openButton.hidden = false;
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

  /** Taste L oder Klick auf den Knopf am Bildrand. */
  toggle(): void {
    if (this.open) {
      this.close();
      return;
    }
    if (this.session.phase !== 'playing') return;
    this.open = true;
    this.panel.hidden = false;
    this.render();
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.panel.hidden = true;
  }

  private render(): void {
    if (!this.open) return;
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
