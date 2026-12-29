// Das Spruchbuch: alle Sprüche, mit denen der Kapitän beim Fechten schon getroffen hat,
// und das Dichterpult für eigene Sprüche. Die gelten sofort für die ganze Bande.

import { SAYING_MAX_LENGTH, cleanSaying, nameKey, type OwnSayingInfo } from '../../shared/protocol.ts';
import { rhymes, soundsAlike } from '../../shared/rhyme.ts';
import type { Session } from './session.ts';
import { button, make } from './ui.ts';

/** Von wem man die Sprüche einer Stufe hört. */
const LEVELS: Record<number, string> = {
  1: 'Sprüche von Kaufleuten und Piraten',
  2: 'Freche Sprüche von Piraten und Offizieren',
  3: 'Schwere Sprüche von Offizieren und Admiralen',
  4: 'Die frechsten Sprüche: Blackbeard',
};
/** So lange wartet der Knopf zum Löschen auf den zweiten Klick (Millisekunden). */
const CONFIRM_MS = 5000;

function pair(taunt: string, answer: string): HTMLDivElement {
  const row = make('div', '', 'saying');
  row.append(make('span', `„${taunt}“`), answer ? make('strong', `„${answer}“`) : make('em', 'Die Antwort musst du beim Fechten herausfinden.'));
  return row;
}

export class SayingsBook {
  private readonly session: Session;
  private readonly head = make('div');
  private readonly list = make('div');
  private readonly openButton = button('Eigenen Spruch dichten', true, () => this.write(true));
  /** Das Dichterpult bleibt beim Auffrischen stehen, sonst wäre der angefangene Spruch weg. */
  private readonly desk = make('form', '', 'poet');
  private readonly taunt = make('input');
  private readonly answer = make('input');
  private readonly verdict = make('p', '', 'poet-verdict');
  private readonly preview = make('div', '', 'poet-preview');
  private readonly submit = make('button', '', 'poet-submit');
  private readonly note = make('p', '', 'poet-note');
  /** Dieser Spott ist abgeschickt und wartet auf die Antwort des Servers. */
  private sent = '';
  /** Zwei falsche Antworten für die Vorschau. Sie wechseln nicht bei jedem Buchstaben. */
  private wrong: string[] = [];
  private place = 0;
  private confirming = '';

  constructor(box: HTMLElement, session: Session) {
    this.session = session;
    this.openButton.className = 'poet-open';
    this.desk.hidden = true;
    this.note.hidden = true;
    this.note.setAttribute('role', 'status');
    this.submit.type = 'submit';
    for (const input of [this.taunt, this.answer]) {
      input.type = 'text';
      input.maxLength = SAYING_MAX_LENGTH;
      input.autocomplete = 'off';
      input.addEventListener('input', () => this.check());
    }
    this.taunt.placeholder = 'Dein Hut riecht wie ein alter Fisch!';
    this.answer.placeholder = 'Kein Wunder, er lag auf deinem Tisch!';
    const field = (label: string, input: HTMLInputElement): HTMLLabelElement => {
      const node = make('label');
      node.append(make('span', label), input);
      return node;
    };
    const buttons = make('div', '', 'poet-buttons');
    buttons.append(this.submit, button('Abbrechen', true, () => this.write(false)), make('small', 'Tipp: Im Hafen kannst du in Ruhe dichten.'));
    this.desk.append(
      field('Der freche Spruch', this.taunt),
      field('Die Antwort, die sich darauf reimt', this.answer),
      this.verdict,
      this.preview,
      buttons,
    );
    this.desk.addEventListener('submit', (event) => {
      event.preventDefault();
      this.send();
    });
    box.replaceChildren(this.head, this.openButton, this.desk, this.note, this.list);
    session.onSayings = () => {
      const { own } = session.fencing;
      if (this.sent && own.some((one) => one.taunt === this.sent && this.isMine(one))) {
        this.sent = '';
        this.taunt.value = '';
        this.answer.value = '';
        this.write(false);
        this.say('Geschafft! Dein Spruch ist jetzt im Spiel.', true);
      }
      this.render();
    };
    session.onFailed((text) => {
      if (this.desk.hidden && !this.confirming) return;
      this.sent = '';
      this.say(text);
      this.check();
    });
  }

  /** Wird gerade gedichtet? Dann gehören alle Tasten dem Pult (siehe SeaScene.syncKeyboard). */
  get isWriting(): boolean {
    return !this.desk.hidden;
  }

  write(on: boolean): void {
    this.desk.hidden = !on;
    this.openButton.hidden = on;
    this.say('');
    if (!on) return;
    // Beim Dichten steuert niemand: Das Schiff holt die Segel ein.
    this.session.dropSails();
    this.sent = '';
    this.wrong = [];
    this.place = Math.floor(Math.random() * 3);
    this.check();
    this.taunt.focus();
  }

  private say(text: string, good = false): void {
    this.note.className = good ? 'poet-note good' : 'poet-note';
    this.note.textContent = text;
    this.note.hidden = text === '';
  }

  private isMine(one: OwnSayingInfo): boolean {
    return nameKey(one.by) === nameKey(this.session.selfName);
  }

  /** Nach jedem Buchstaben: Reimt es sich, und wie sieht es im Kampf aus? */
  private check(): void {
    const taunt = cleanSaying(this.taunt.value);
    const answer = cleanSaying(this.answer.value);
    const ready = taunt !== null && answer !== null;
    const fits = ready && rhymes(taunt, answer);
    this.verdict.className = `poet-verdict${fits ? ' good' : ''}`;
    this.verdict.textContent = !ready
      ? 'Die letzten Wörter müssen sich reimen, so wie Fisch und Tisch.'
      : fits
        ? 'Das reimt sich!'
        : 'Ich höre noch keinen Reim. Lies beide Sätze laut vor. Reimt es sich doch? Dann nimm ihn trotzdem.';
    this.submit.disabled = !ready || this.sent !== '';
    this.submit.textContent = ready && !fits ? 'Trotzdem ins Spiel bringen' : 'Ins Spiel bringen';
    this.showPreview(taunt, answer);
  }

  private showPreview(taunt: string | null, answer: string | null): void {
    this.preview.hidden = taunt === null || answer === null;
    if (taunt === null || answer === null) return;
    const fine = (one: string): boolean => !soundsAlike(one, taunt) && !soundsAlike(one, answer);
    this.wrong = this.wrong.filter(fine);
    // Nur leichte Sprüche, genau wie im Kampf (server/src/boarding.ts).
    const pool = this.session.fencing.sayings.filter((one) => one.level <= 2 && fine(one.answer) && !this.wrong.includes(one.answer));
    while (this.wrong.length < 2 && pool.length > 0) {
      const [one] = pool.splice(Math.floor(Math.random() * pool.length), 1);
      if (one) this.wrong.push(one.answer);
    }
    const answers = [...this.wrong];
    answers.splice(this.place, 0, answer);
    const row = make('div', '', 'poet-answers');
    answers.forEach((text, i) => {
      const node = make('div', '', text === answer ? 'right' : '');
      node.append(make('kbd', String(i + 1)), make('span', text));
      row.append(node);
    });
    this.preview.replaceChildren(make('small', 'So sieht es beim Fechten aus:'), make('p', taunt, 'poet-taunt'), row);
  }

  private send(): void {
    const taunt = cleanSaying(this.taunt.value);
    const answer = cleanSaying(this.answer.value);
    if (taunt === null) {
      this.taunt.focus();
      return;
    }
    if (answer === null) {
      this.answer.focus();
      return;
    }
    if (this.sent) return;
    this.sent = taunt;
    this.say('');
    this.submit.disabled = true;
    this.session.addSaying(taunt, answer);
  }

  private ownRow(one: OwnSayingInfo, known: Set<string>): HTMLElement {
    const mine = this.isMine(one);
    // Fremde Sprüche verraten ihre Antwort erst, wenn man sie gelernt hat. Der Spielleiter darf alles lesen.
    const row = pair(one.taunt, mine || this.session.gm || known.has(one.id) ? one.answer : '');
    const foot = make('div', '', 'saying-foot');
    foot.append(make('small', mine ? 'Von dir gedichtet' : `Gedichtet von ${one.by}`));
    if (mine || this.session.gm) {
      const sure = this.confirming === one.id;
      const node = button(sure ? 'Wirklich löschen?' : 'Löschen', true, () => {
        if (sure) {
          this.session.removeSaying(one.id);
          return;
        }
        this.confirming = one.id;
        this.render();
        window.setTimeout(() => {
          if (this.confirming !== one.id) return;
          this.confirming = '';
          this.render();
        }, CONFIRM_MS);
      });
      node.className = sure ? 'saying-delete sure' : 'saying-delete';
      foot.append(node);
    }
    row.append(foot);
    return row;
  }

  render(): void {
    const { sayings, own } = this.session.fencing;
    const known = new Set(this.session.you.sayings);
    const { duels } = this.session.you;
    const won = duels === 0 ? 'noch keinen Fechtkampf' : duels === 1 ? 'einen Fechtkampf' : `${duels} Fechtkämpfe`;
    this.head.replaceChildren(
      make('p', `Du kennst ${known.size} von ${sayings.length + own.length} Sprüchen und hast ${won} gewonnen.`, 'sayings-count'),
      make('p', 'Neue Sprüche lernst du beim Entern: Beschädige ein Schiff, fahr nah heran und drück H. Findest du den richtigen Reim, kommt der Spruch in dieses Buch. Beim nächsten Mal zählt er doppelt.', 'sayings-help'),
    );
    const nodes: HTMLElement[] = [];
    if (own.length > 0) {
      nodes.push(make('h3', `Sprüche unserer Bande (${own.length})`));
      const list = make('div', '', 'sayings-list');
      list.append(...[...own].reverse().map((one) => this.ownRow(one, known)));
      nodes.push(list);
    }
    for (const level of [...new Set(sayings.map((one) => one.level))].sort((a, b) => a - b)) {
      const all = sayings.filter((one) => one.level === level);
      const mine = all.filter((one) => known.has(one.id));
      nodes.push(make('h3', `${LEVELS[level] ?? `Stufe ${level}`} (${mine.length} von ${all.length})`));
      if (mine.length === 0) {
        nodes.push(make('p', 'Hier ist noch alles leer.', 'later'));
        continue;
      }
      const list = make('div', '', 'sayings-list');
      list.append(...mine.map((one) => pair(one.taunt, one.answer)));
      nodes.push(list);
    }
    this.list.replaceChildren(...nodes);
  }
}
