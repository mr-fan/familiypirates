// Schwarzer Pirat: das Fenster am Kartentisch einer Taverne. Der Server mischt, gibt und
// entscheidet (server/src/cards.ts). Hier wird gezeigt, was er meldet: die eigenen Karten,
// die Rückseiten der anderen und wer gerade bei wem zieht.

import type { CardAction, CardSeat, CardTable } from '../../shared/protocol.ts';
import { cardNode, portrait, rules, stakeButtons, stakeText } from './cardArt.ts';
import type { Session } from './session.ts';
import type { Sound } from './sound.ts';
import { element, make } from './ui.ts';
import { storyLine } from './voiceLines.ts';

/** Plätze am Tisch, vom eigenen aus im Uhrzeigersinn: man selbst, links, gegenüber, rechts. */
const PLACES = ['me', 'left', 'top', 'right'] as const;
/** So lange steht eine Sprechblase da (Millisekunden). */
const WORDS_MS = 3500;

export class CardPanel {
  /** Wird aufgerufen, sobald man am Tisch sitzt. */
  onOpen: () => void = () => {};
  /** Und sobald man aufgestanden ist. */
  onClose: () => void = () => {};
  private readonly session: Session;
  private readonly sound: Sound;
  private readonly panel = element<HTMLDivElement>('cards');
  private readonly goal = element<HTMLParagraphElement>('cards-goal');
  private readonly stake = element<HTMLParagraphElement>('cards-stake');
  private readonly seats = element<HTMLDivElement>('cards-seats');
  private readonly hand = element<HTMLDivElement>('cards-hand');
  private readonly reveal = element<HTMLDivElement>('cards-reveal');
  private readonly board = element<HTMLDivElement>('cards-board');
  private readonly mix = element<HTMLButtonElement>('cards-shuffle');
  private readonly words = element<HTMLParagraphElement>('cards-words');
  private table: CardTable | null = null;
  private wordsTimer = 0;
  private failed = '';
  /** Was die Fächer der anderen zuletzt zeigten: Neu gebaut wird nur, was sich geändert hat. */
  private shownSeats = '';

  constructor(session: Session, sound: Sound) {
    this.session = session;
    this.sound = sound;
    element<HTMLButtonElement>('cards-leave').addEventListener('click', () => this.act({ action: 'leave' }));
    this.mix.addEventListener('click', () => {
      this.mix.blur();
      this.act({ action: 'shuffle' });
    });
    session.onCardTable = (table) => this.show(table);
    session.onFailed((text) => {
      if (!this.table || this.table.phase === 'playing') return;
      this.failed = text;
      this.renderBoard(this.table);
    });
    document.addEventListener('keydown', (event) => this.onKey(event));
  }

  get isOpen(): boolean {
    return this.table !== null;
  }

  /** Der Tisch, wie der Server ihn zuletzt gemeldet hat, auch zum Nachsehen in Tests. */
  get state(): CardTable | null {
    return this.table;
  }

  private act(action: CardAction): void {
    this.failed = '';
    this.session.cards(action);
  }

  private show(table: CardTable | null): void {
    const before = this.table;
    if (!table) {
      this.close();
      return;
    }
    this.table = table;
    if (!before) {
      this.panel.hidden = false;
      this.shownSeats = '';
      this.onOpen();
    }
    this.stake.textContent = `Einsatz: ${table.stake > 0 ? stakeText(table.stake) : 'keiner'}`;
    this.goal.textContent = this.goalText(table);
    this.renderSeats(table);
    this.renderHand(table);
    this.renderReveal(table);
    this.renderBoard(table);
    if (before) this.hear(before, table);
  }

  close(): void {
    if (!this.table) return;
    this.table = null;
    this.failed = '';
    this.panel.hidden = true;
    this.words.hidden = true;
    window.clearTimeout(this.wordsTimer);
    this.sound.hush();
    this.onClose();
  }

  // -------------------------------------------------------------------------
  // Der Tisch
  // -------------------------------------------------------------------------

  /** Darf man gerade eine Karte ziehen? */
  private get myTurn(): boolean {
    const table = this.table;
    return table !== null && table.phase === 'playing' && table.choosing && table.drawer === table.me;
  }

  private goalText(table: CardTable): string {
    if (table.phase === 'waiting') return 'Schwarzer Pirat';
    const name = (index: number): string => table.seats[index]?.name ?? '';
    if (table.phase === 'over') return table.winner === table.me ? 'Du hast gewonnen!' : table.loser === table.me ? 'Erwischt! Du hast den Schwarzen Piraten.' : `${name(table.winner)} hat gewonnen!`;
    if (!table.choosing && table.drawn) {
      const { to, from, pair, card } = table.drawn;
      if (pair) return to === table.me ? 'Ein Paar! Du legst es ab.' : `${name(to)} legt ein Paar ab.`;
      if (to === table.me) return card === 'pirat' ? 'Oh nein, der Schwarze Pirat!' : 'Die passt noch nicht.';
      return from === table.me && card === 'pirat' ? `${name(to)} hat den Piraten genommen!` : `${name(to)} hat eine Karte gezogen.`;
    }
    if (table.drawer === table.me) return `Du bist dran: Zieh eine Karte bei ${name(table.from)}!`;
    if (table.from === table.me) return `${name(table.drawer)} zieht bei dir. Schieb eine Karte hoch, um zu locken!`;
    return `${name(table.drawer)} zieht bei ${name(table.from)}.`;
  }

  private renderSeats(table: CardTable): void {
    const mine = this.myTurn;
    const count = table.seats.length;
    // Neu gebaut wird nur bei Zügen. Schwebt nur eine Hand über den Karten, wechseln bloß Klassen und Gesicht.
    const key = JSON.stringify([table.phase, table.from, table.drawer, mine, table.seats.map((seat) => ({ ...seat, face: '', raised: 0 }))]);
    if (key !== this.shownSeats) {
      this.shownSeats = key;
      this.seats.replaceChildren(
        ...table.seats.map((seat, index) => {
          const node = make('div', '', 'card-seat');
          node.dataset.place = PLACES[count < 4 ? (index === table.me ? 0 : ((index - table.me + count) % count) + (count === 2 ? 1 : 0)) : (index - table.me + 4) % 4] ?? 'left';
          node.dataset.seat = String(index);
          node.classList.toggle('drawing', index === table.drawer);
          node.classList.toggle('target', index === table.from);
          node.append(make('div', '', 'card-face'), make('strong', this.nameLine(seat, index === table.me), 'card-name'));
          if (index !== table.me && table.phase === 'playing') node.append(this.fan(seat, mine && index === table.from));
          return node;
        }),
      );
    }
    table.seats.forEach((seat, index) => {
      const node = this.seats.querySelector<HTMLElement>(`[data-seat="${index}"]`);
      node?.querySelector('.card-face')?.replaceChildren(portrait(seat));
      node?.querySelectorAll('.game-card').forEach((card, at) => {
        card.classList.toggle('raised', at === seat.raised);
        card.classList.toggle('hovered', index === table.from && at === table.hover);
      });
    });
  }

  private nameLine(seat: CardSeat, me: boolean): string {
    const name = me ? 'Du' : seat.name;
    if (seat.place > 0) return `${name}: ${seat.place === 1 ? 'Erster!' : 'fertig'}`;
    return seat.away ? `${name} (ein Freund spielt weiter)` : name;
  }

  /** Die Rückseiten eines Mitspielers. Ist man dran, lassen sie sich ziehen. */
  private fan(seat: CardSeat, open: boolean): HTMLElement {
    const fan = make('div', '', open ? 'card-fan open' : 'card-fan');
    for (let at = 0; at < seat.cards; at++) {
      const card = cardNode(null, open ? 'button' : 'div');
      if (open) {
        card.setAttribute('aria-label', `Karte ${at + 1} von ${seat.cards}`);
        card.addEventListener('pointerenter', () => this.hover(at));
        card.addEventListener('click', (event) => {
          // Mit dem Finger zeigt der erste Druck nur auf die Karte, so wie die Maus. Der zweite zieht sie.
          if (event instanceof PointerEvent && event.pointerType === 'touch' && this.table?.hover !== at) this.hover(at);
          else if (this.myTurn) this.act({ action: 'draw', index: at });
        });
      }
      fan.append(card);
    }
    if (open) fan.addEventListener('pointerleave', () => this.hover(-1));
    return fan;
  }

  private hover(index: number): void {
    if (this.myTurn && this.table?.hover !== index) this.act({ action: 'hover', index });
  }

  private renderHand(table: CardTable): void {
    const playing = table.phase === 'playing';
    const raised = table.seats[table.me]?.raised ?? -1;
    const drawn = table.drawn;
    this.hand.replaceChildren(
      ...(table.phase === 'waiting' ? [] : table.hand).map((card, index) => {
        const node = cardNode(card, playing ? 'button' : 'div');
        node.classList.toggle('raised', index === raised);
        node.classList.toggle('hovered', table.from === table.me && index === table.hover);
        node.classList.toggle('fresh', drawn?.to === table.me && !drawn.pair && drawn.card === card);
        if (playing) node.addEventListener('click', () => this.act({ action: 'raise', index }));
        return node;
      }),
    );
    this.hand.classList.toggle('target', playing && table.from === table.me && table.choosing);
    this.mix.hidden = !playing || table.hand.length < 2;
  }

  /** Was gerade gezogen wurde, groß in der Mitte. Fremde Karten sieht man nur von hinten. */
  private renderReveal(table: CardTable): void {
    const { drawn } = table;
    if (!drawn || table.choosing) {
      this.reveal.replaceChildren();
      return;
    }
    if (this.reveal.dataset.turn === String(table.turn) && this.reveal.childElementCount > 0) return;
    this.reveal.dataset.turn = String(table.turn);
    this.reveal.replaceChildren(...(drawn.pair ? [cardNode(drawn.pair), cardNode(drawn.pair)] : [cardNode(drawn.card)]));
  }

  /** Vor und nach der Runde: Regeln, Einsatz, wer gewonnen hat und wie es weitergeht. */
  private renderBoard(table: CardTable): void {
    this.board.hidden = table.phase === 'playing';
    if (this.board.hidden) return;
    const { you, cardStakes } = this.session;
    const nodes: HTMLElement[] = [];
    const name = (index: number): string => (index === table.me ? 'Du' : (table.seats[index]?.name ?? ''));
    if (table.phase === 'over') {
      const [winner, loser] = [name(table.winner), name(table.loser)];
      nodes.push(make('h3', `${winner} ${winner === 'Du' ? 'gewinnst' : 'gewinnt'}${table.paid > 0 ? ` ${table.paid} Gold` : ''}!`));
      nodes.push(make('p', `${loser} ${loser === 'Du' ? 'bist' : 'ist'} auf dem Schwarzen Piraten sitzen geblieben${loser === 'Du' ? ' und trägst' : ' und trägt'} jetzt einen Bart aus Ruß.${table.stake > 0 ? ' Alle anderen behalten ihren Einsatz.' : ''}`));
    } else {
      nodes.push(rules());
      const others = table.seats.filter((_, index) => index !== table.me).map((seat) => seat.name);
      nodes.push(make('p', others.length > 0 ? `Mit dir am Tisch: ${others.join(', ')}. Auf freie Stühle setzen sich Gäste.` : 'Wer noch in diesem Hafen liegt, kann sich dazusetzen. Auf freie Stühle setzen sich Gäste.'));
    }
    if (table.host) {
      nodes.push(make('p', 'Um wie viel wollt ihr spielen? Der Verlierer zahlt es dem Gewinner.', 'card-ask'));
      nodes.push(stakeButtons(cardStakes, table.stake, you.gold, (stake) => this.act({ action: 'stake', stake })));
    } else nodes.push(make('p', `Einsatz: ${stakeText(table.stake)}`, 'card-ask'));
    if (this.failed) nodes.push(make('p', this.failed, 'card-failed'));
    const go = make('button', table.phase === 'over' ? 'Noch eine Runde!' : "Los geht's!", 'fence-next');
    go.id = 'cards-start';
    go.type = 'button';
    go.addEventListener('click', () => this.act({ action: 'start' }));
    nodes.push(go);
    this.board.replaceChildren(...nodes);
  }

  // -------------------------------------------------------------------------
  // Ton
  // -------------------------------------------------------------------------

  private hear(before: CardTable, table: CardTable): void {
    const guest = (index: number): string => (table.seats[index]?.guest ? (table.seats[index]?.figure ?? '') : '');
    if (table.phase === 'playing' && before.phase !== 'playing') {
      this.sound.play('cardShuffle');
      const welcome = table.seats.findIndex((seat) => seat.guest);
      this.talk([['wirt', 'karten_start'], ...(welcome >= 0 ? [[guest(welcome), 'setzt'] as [string, string]] : [])], welcome);
      return;
    }
    if (table.phase === 'over' && before.phase === 'playing') {
      this.sound.play(table.loser === table.me ? 'tavernLaugh' : 'tavernCheer');
      if (table.winner === table.me) this.sound.play('success');
      const speaker = guest(table.loser) ? table.loser : guest(table.winner) ? table.winner : -1;
      window.setTimeout(() => {
        if (this.table?.phase === 'over') this.talk([['wirt', 'karten_russ'], ...(speaker >= 0 ? [[guest(speaker), speaker === table.loser ? 'verloren' : 'gewonnen'] as [string, string]] : [])], speaker);
      }, 1300);
      return;
    }
    if (table.phase !== 'playing') return;
    if (table.drawn && !table.choosing && before.choosing) {
      this.sound.play('cardDraw');
      const { pair, to } = table.drawn;
      if (pair) window.setTimeout(() => this.sound.play('cardDrop'), 450);
      const done = table.seats.findIndex((seat, index) => seat.place > 0 && (before.seats[index]?.place ?? 0) === 0 && seat.guest);
      if (done >= 0) this.talk([[guest(done), 'fertig']], done);
      else if (pair && guest(to) && table.turn % 3 === 0) this.talk([[guest(to), 'paar']], to);
    } else if (table.choosing && table.turn !== before.turn) {
      const { drawer, from } = table;
      if (drawer === table.me) this.sound.play('notice');
      // Wer eine Karte herausschiebt, empfiehlt sie auch. Ob man ihm glauben darf ...
      if (guest(from) && (table.seats[from]?.raised ?? -1) >= 0 && drawer === table.me) this.talk([[guest(from), 'lockt']], from);
      else if (guest(drawer) && from === table.me && table.turn % 2 === 0) this.talk([[guest(drawer), 'zieht']], drawer);
    }
  }

  /** Jemand sagt etwas, der Reihe nach. Die Sprechblase zeigt den Satz des Gastes auf dem Platz bubble. */
  private talk(lines: [string, string][], bubble: number): void {
    const found = lines.flatMap(([who, kind]) => storyLine(who, kind, this.table?.turn ?? 0) ?? []);
    const [first, ...rest] = found;
    if (!first) return;
    this.sound.speak(first.file, rest.map((one) => one.file));
    const place = this.seats.querySelector<HTMLElement>(`[data-seat="${bubble}"]`)?.dataset.place;
    if (!place) return;
    this.words.textContent = found.at(-1)?.text ?? '';
    this.words.dataset.place = place;
    this.words.hidden = false;
    window.clearTimeout(this.wordsTimer);
    this.wordsTimer = window.setTimeout(() => (this.words.hidden = true), WORDS_MS * found.length);
  }

  /** Mit den Pfeiltasten wandert die Hand über die Karten, die Leertaste zieht. Eingabe startet die Runde. */
  private onKey(event: KeyboardEvent): void {
    const table = this.table;
    if (!table) return;
    const { code } = event;
    if (code === 'Escape' && table.phase !== 'playing') this.act({ action: 'leave' });
    else if ((code === 'Enter' || code === 'NumpadEnter') && table.phase !== 'playing') {
      if (!event.repeat) this.act({ action: 'start' });
    } else if ((code === 'ArrowLeft' || code === 'ArrowRight') && this.myTurn) {
      const count = table.seats[table.from]?.cards ?? 1;
      const step = code === 'ArrowLeft' ? -1 : 1;
      this.hover(table.hover < 0 ? 0 : (table.hover + step + count) % count);
    } else if ((code === 'Space' || code === 'Enter') && this.myTurn && table.hover >= 0) {
      if (!event.repeat) this.act({ action: 'draw', index: table.hover });
    } else return;
    event.preventDefault();
  }
}
