// Die Kapitänsprüfung als kleine Tafel am linken Bildrand: fünf Aufgaben für
// den Einstieg. Was erledigt ist, entscheidet der Server. Die Tafel zeigt es
// nur an und erklärt die nächste Aufgabe.

import { EXAM_TASKS } from '../../shared/protocol.ts';
import { EXAM_TEXT } from './helpText.ts';
import type { Session } from './session.ts';
import { element, make } from './ui.ts';

export class ExamCard {
  private readonly session: Session;
  private readonly card = element<HTMLDivElement>('exam');
  private readonly title = element<HTMLButtonElement>('exam-title');
  private readonly body = element<HTMLDivElement>('exam-body');
  private folded = false;
  private shown = '';

  constructor(session: Session) {
    this.session = session;
    // Ein Klick auf die Überschrift klappt die Tafel zu, damit sie nicht im Weg ist.
    this.title.addEventListener('click', () => {
      this.folded = !this.folded;
      this.shown = '';
      this.render();
    });
    session.onYou(() => this.render());
  }

  private render(): void {
    const session = this.session;
    const done = session.you.exam;
    // bonus -1: Auf diesem Server gibt es keine Prüfung. Alles erledigt: Die Tafel hat ausgedient.
    const active = session.phase === 'playing' && session.exam.bonus >= 0 && done.length < EXAM_TASKS.length;
    const key = `${active}|${done.join(',')}|${this.folded}`;
    if (key === this.shown) return;
    this.shown = key;
    this.card.hidden = !active;
    if (!active) return;

    this.title.textContent = `Kapitänsprüfung: ${done.length} von ${EXAM_TASKS.length}${this.folded ? ' ▸' : ''}`;
    this.body.hidden = this.folded;
    const next = EXAM_TASKS.find((task) => !done.includes(task));
    const rows = EXAM_TASKS.map((task) => {
      const finished = done.includes(task);
      const row = make('div', '', finished ? 'exam-task done' : task === next ? 'exam-task next' : 'exam-task');
      row.dataset.task = task;
      row.append(make('span', finished ? '✔' : '○', 'exam-mark'), make('strong', EXAM_TEXT[task].name), make('small', `${session.exam.rewards[task]} Gold`));
      if (task === next) row.append(make('p', EXAM_TEXT[task].how));
      return row;
    });
    this.body.replaceChildren(...rows);
  }
}
