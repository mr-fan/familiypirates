// Entern und Fechten: der Hinweis neben einem beschädigten Schiff und das Fenster mit
// den beiden Fechtern an Deck. Der Server entscheidet jede Runde. Hier wird nur
// gezeigt, was er meldet: erst die Bewegung zur letzten Antwort, dann der nächste Spott.

import type { DuelInfo, DuelRound, FoeFigure, ShipState } from '../../shared/protocol.ts';
import { prefs } from './prefs.ts';
import type { Session } from './session.ts';
import type { EffectName, Sound } from './sound.ts';
import { element, make } from './ui.ts';
import { answerFile, type CaptainVoice, FOE_HIT, FOE_WINS, introFile, OWN_INTRO, reactionFile, tauntFile, turn } from './voiceLines.ts';

/** Reihenfolge der Posen im Bildstreifen (siehe tools/figuren_freistellen.py). */
const POSES = ['stand', 'attack', 'parry', 'hit', 'laugh', 'fall'] as const;
type Pose = (typeof POSES)[number];

/** Wo die beiden zu Beginn stehen und wo die Planken enden, in Prozent der Bildbreite. */
const START = { me: 38, foe: 62 };
const REACH = 27;
/** Der Hinweis erscheint erst etwas innerhalb der Reichweite, damit der Server sicher zustimmt. */
const RANGE_MARGIN = 10;

/** So lange dauern die Schritte einer Runde (Millisekunden). */
const SAY_MS = 700;
const HIT_MS = 1100;
const NEXT_MS = 2600;
/** Eine kleine Atempause, nachdem jemand ausgeredet hat. */
const BREATH_MS = 200;

/** Eine Figur an Deck: ein Bildstreifen, von dem immer nur eine Pose zu sehen ist. */
class Fencer {
  private readonly node: HTMLDivElement;
  private readonly picture: HTMLDivElement;

  constructor(id: string) {
    this.node = element<HTMLDivElement>(id);
    this.picture = make('div', '', 'fencer-picture');
    this.node.replaceChildren(this.picture);
  }

  dress(figure: FoeFigure | 'kapitaen' | 'kapitaenin'): void {
    this.picture.style.backgroundImage = `url("assets/fechten/${figure}.webp")`;
    this.node.dataset.figure = figure;
  }

  pose(pose: Pose): void {
    this.node.dataset.pose = pose;
    this.picture.style.backgroundPositionX = `${(POSES.indexOf(pose) * 100) / (POSES.length - 1)}%`;
  }

  place(percent: number): void {
    this.node.style.left = `${percent}%`;
  }
}

export class FencePanel {
  /** Wird aufgerufen, sobald ein Kampf beginnt: Alle anderen Fenster gehen zu. */
  onOpen: () => void = () => {};
  /** Und sobald das Fenster wieder zu ist. */
  onClose: () => void = () => {};
  private readonly session: Session;
  private readonly sound: Sound;
  private readonly hint = element<HTMLDivElement>('board-hint');
  private readonly hintButton = element<HTMLButtonElement>('board-hint-button');
  private readonly panel = element<HTMLDivElement>('fence');
  private readonly goal = element<HTMLParagraphElement>('fence-goal');
  private readonly quit = element<HTMLButtonElement>('fence-quit');
  private readonly myWords = element<HTMLParagraphElement>('fence-my-words');
  private readonly foeWords = element<HTMLParagraphElement>('fence-foe-words');
  private readonly foot = element<HTMLDivElement>('fence-foot');
  private readonly splash = element<HTMLDivElement>('fence-splash');
  private readonly me = new Fencer('fence-me');
  private readonly foe = new Fencer('fence-foe');
  /** Das Schiff nebenan, das man gerade entern kann. */
  private target = '';
  private duel: DuelInfo | null = null;
  /** Was die Eingabetaste gerade tut: weiter zur nächsten Runde oder zurück aufs Schiff. */
  private onNext: (() => void) | null = null;
  /** Warten gerade Antworten auf eine Wahl? */
  private choosing = false;
  /** Solange der Kapitän redet: Ein Klick oder die Eingabetaste kürzt es ab. */
  private skip: (() => void) | null = null;
  private timers: number[] = [];

  constructor(session: Session, sound: Sound) {
    this.session = session;
    this.sound = sound;
    this.hintButton.addEventListener('click', () => {
      this.hintButton.blur();
      this.board();
    });
    this.quit.addEventListener('click', () => session.giveUp());
    this.panel.addEventListener('click', () => this.skip?.());
    session.onDuel = (duel) => this.show(duel);
    document.addEventListener('keydown', (event) => this.onKey(event));
  }

  get isOpen(): boolean {
    return this.duel !== null;
  }

  /** Von der Szene in jedem Bild gemeldet: alle Schiffe in Sicht, oder nichts, wenn das eigene an Land liegt. */
  setShips(own: ShipState | undefined, ships: ShipState[]): void {
    const { fencing, you } = this.session;
    let target = '';
    let nearest = fencing.range - RANGE_MARGIN;
    if (own && !this.isOpen) {
      for (const ship of ships) {
        const info = this.session.ships.get(ship.id);
        if (!info || info.kind === 'player' || ship.p || ship.hp <= 0 || ship.hp > info.maxHp * fencing.hullShare) continue;
        if (you.contract?.shipId === ship.id) continue;
        const distance = Math.hypot(ship.x - own.x, ship.y - own.y);
        if (distance > nearest) continue;
        nearest = distance;
        target = info.name;
      }
    }
    if (target === this.target) return;
    this.target = target;
    this.hint.hidden = target === '';
    this.hintButton.textContent = `${target}: Entern mit Taste H`;
  }

  /** Liegt ein Schiff zum Entern nebenan? */
  get canBoard(): boolean {
    return this.target !== '';
  }

  /** Taste H neben einem beschädigten Schiff. Gibt zurück, ob es hier etwas zu entern gab. */
  board(): boolean {
    if (!this.canBoard) return false;
    this.session.board();
    return true;
  }

  close(): void {
    if (!this.isOpen) return;
    this.stopTimers();
    this.sound.setTalking(false);
    this.duel = null;
    this.onNext = null;
    this.choosing = false;
    this.panel.hidden = true;
    this.onClose();
  }

  // -------------------------------------------------------------------------
  // Ablauf
  // -------------------------------------------------------------------------

  private stopTimers(): void {
    for (const timer of this.timers) window.clearTimeout(timer);
    this.timers = [];
    this.skip = null;
  }

  private after(ms: number, action: () => void): void {
    this.timers.push(window.setTimeout(action, ms));
  }

  private play(noise: EffectName): void {
    this.sound.play(noise);
  }

  private get myVoice(): CaptainVoice {
    return this.session.you.female ? 'kapitaenin' : 'kapitaen';
  }

  /** Die Aufnahme zum Spott. Selbst gedichtete Sprüche haben keine: Dafür gibt es eine Floskel. */
  private tauntVoice(duel: DuelInfo): string {
    const one = this.session.fencing.sayings.find((saying) => saying.taunt === duel.taunt);
    return one ? tauntFile(duel.voice, one.id) : introFile(duel.voice, turn(OWN_INTRO[duel.voice], duel.round));
  }

  private answerVoice(answer: string, round: number): string {
    const one = this.session.fencing.sayings.find((saying) => saying.answer === answer);
    return one ? answerFile(this.myVoice, one.id) : introFile(this.myVoice, turn(OWN_INTRO[this.myVoice], round));
  }

  private show(duel: DuelInfo): void {
    const fresh = this.duel === null;
    // Ein Ende ohne Kampf im Bild gibt es nur, wenn das Fenster schon wieder zu ist.
    if (fresh && duel.state !== 'running') return;
    this.stopTimers();
    this.duel = duel;
    if (fresh) {
      this.session.dropSails();
      this.onOpen();
      this.panel.hidden = false;
      this.me.dress(this.session.you.female ? 'kapitaenin' : 'kapitaen');
      this.foe.dress(duel.figure);
      this.panel.classList.remove('me-falls', 'foe-falls');
      this.play('bell');
      this.sound.setTalking(true);
      this.sound.prepareVoices([...FOE_WINS.map((_, i) => reactionFile(duel.voice, 'lacht', i)), ...FOE_HIT.map((_, i) => reactionFile(duel.voice, 'getroffen', i))]);
    }
    if (fresh || !duel.last || (duel.state === 'lost' && duel.lead > -duel.back)) {
      // Der erste Spott, oder der Kampf endet, ohne dass jemand ins Wasser fällt.
      if (duel.state === 'running') this.ask(duel);
      else this.finish(duel);
      return;
    }
    this.playRound(duel);
  }

  /** Beide Fechter rücken gemeinsam über das Deck. */
  private place(duel: DuelInfo): void {
    const shift = REACH * (duel.lead > 0 ? duel.lead / duel.steps : duel.lead / duel.back);
    this.me.place(START.me + shift);
    this.foe.place(START.foe + shift);
    const left = duel.steps - duel.lead;
    this.goal.textContent = `${duel.foe} muss noch ${left === 1 ? 'einen Schritt' : `${left} Schritte`} zurück, dann fällt er ins Wasser.`;
    this.goal.hidden = duel.state !== 'running';
  }

  private say(who: 'me' | 'foe' | null, text = ''): void {
    this.myWords.hidden = who !== 'me';
    this.foeWords.hidden = who !== 'foe';
    if (who) (who === 'me' ? this.myWords : this.foeWords).textContent = text;
  }

  /** Der Gegner spottet, und drei Antworten stehen zur Wahl. */
  private ask(duel: DuelInfo): void {
    this.place(duel);
    this.me.pose('stand');
    this.foe.pose('stand');
    this.onNext = null;
    this.choosing = true;
    this.quit.hidden = false;
    this.say('foe', duel.taunt);
    this.sound.speak(this.tauntVoice(duel));
    this.sound.prepareVoices(duel.answers.map((answer) => this.answerVoice(answer, duel.round)));
    const { sayings, own } = this.session.fencing;
    const known = [...sayings, ...own].some((one) => one.taunt === duel.taunt && this.session.you.sayings.includes(one.id));
    const head = make('p', known ? 'Diesen Spruch kennst du schon: Er zählt doppelt! Welche Antwort reimt sich?' : 'Welche Antwort reimt sich?', 'fence-ask');
    if (duel.by) head.prepend(make('span', duel.by === this.session.selfName ? 'Diesen Spruch hast du gedichtet! ' : `Diesen Spruch hat ${duel.by} gedichtet! `, 'fence-poet'));
    const row = make('div', '', 'fence-answers');
    duel.answers.forEach((answer, index) => {
      const node = make('button', '', 'fence-answer');
      node.type = 'button';
      node.append(make('kbd', String(index + 1)), make('span', answer));
      node.addEventListener('click', () => this.choose(index));
      row.append(node);
    });
    this.foot.replaceChildren(head, row);
    this.foot.hidden = false;
  }

  private choose(index: number): void {
    const duel = this.duel;
    if (!duel || !this.choosing || index >= duel.answers.length) return;
    this.choosing = false;
    for (const node of this.foot.querySelectorAll('button')) node.disabled = true;
    this.session.answer(duel.round, index);
  }

  /** Erst die Bewegung zur letzten Antwort, dann geht es weiter. */
  private playRound(duel: DuelInfo): void {
    const last = duel.last;
    if (!last) return;
    this.choosing = false;
    this.onNext = null;
    this.quit.hidden = true;
    this.foot.hidden = true;
    this.say('me', last.chosen);
    // Erst ausreden, dann fechten. Die Floskel gehört zur Runde, in der die Antwort zur Wahl stand.
    const talk = this.sound.speak(this.answerVoice(last.chosen, duel.round - (duel.state === 'running' ? 1 : 0)));
    this.after(Math.max(SAY_MS, talk + BREATH_MS), () => this.clash(duel, last));
    this.skip = () => {
      this.stopTimers();
      this.sound.hush();
      this.clash(duel, last);
    };
  }

  /** Die Säbel klirren, und einer von beiden weicht zurück. */
  private clash(duel: DuelInfo, last: DuelRound): void {
    this.skip = null;
    const [winner, loser] = last.right ? [this.me, this.foe] : [this.foe, this.me];
    winner.pose('attack');
    loser.pose('parry');
    this.play('sword');
    this.after(HIT_MS / 3, () => {
      loser.pose('hit');
      this.place(duel);
      this.play('sword');
    });
    this.after(HIT_MS, () => {
      const over = duel.state !== 'running';
      if (over) {
        this.splashDown(duel);
        return;
      }
      if (last.right) {
        this.me.pose('stand');
      } else {
        this.me.pose('parry');
        this.foe.pose('laugh');
      }
      const lineup = last.right ? FOE_HIT : FOE_WINS;
      const index = turn(lineup, duel.round);
      this.say('foe', lineup[index]);
      const talk = this.sound.speak(reactionFile(duel.voice, last.right ? 'getroffen' : 'lacht', index));
      const lines = last.right
        ? [make('strong', last.known ? 'Volltreffer! Den Spruch kanntest du schon.' : 'Treffer! Das reimt sich.'), make('span', last.learned ? 'Der Spruch steht jetzt in deinem Spruchbuch. Beim nächsten Mal zählt er doppelt.' : `${duel.foe} weicht zwei Schritte zurück.`)]
        : [make('strong', 'Das hat sich nicht gereimt.'), make('span', `„${last.taunt}“ – „${last.answer}“`)];
      this.next(lines, 'Weiter', () => this.ask(duel));
      // Wer getroffen hat, muss nicht klicken. Nach einem Fehler bleibt Zeit, den richtigen Reim zu lesen.
      if (last.right) this.after(Math.max(prefs.longToasts ? NEXT_MS * 2 : NEXT_MS, talk + BREATH_MS), () => this.ask(duel));
    });
  }

  /** Einer von beiden fällt von der Planke. */
  private splashDown(duel: DuelInfo): void {
    const won = duel.state === 'won';
    const [winner, loser] = won ? [this.me, this.foe] : [this.foe, this.me];
    winner.pose('laugh');
    loser.pose('fall');
    this.say(null);
    this.splash.style.left = `${won ? START.foe + REACH - 1 : START.me - REACH + 1}%`;
    this.panel.classList.add(won ? 'foe-falls' : 'me-falls');
    this.after(650, () => {
      // Derselbe Platscher wie bei einem Schiff, das untergeht (Wunsch des Projektinhabers).
      this.play('sunk');
      this.play(won ? 'success' : 'error');
    });
    this.after(1500, () => this.finish(duel));
  }

  private finish(duel: DuelInfo): void {
    const won = duel.state === 'won';
    this.choosing = false;
    this.quit.hidden = true;
    this.say(null);
    this.goal.hidden = false;
    this.goal.textContent = won ? `${duel.foe} ist besiegt!` : 'Der Kampf ist vorbei.';
    const learned = won && duel.last?.learned ? ' Der letzte Spruch steht jetzt in deinem Spruchbuch.' : '';
    this.next([make('strong', won ? 'Gewonnen!' : 'Diesmal hat es nicht geklappt.'), make('span', `${duel.text}${learned}`)], 'Zurück aufs Schiff', () => this.close());
  }

  /** Unten steht ein kurzer Text mit einem Knopf. Die Eingabetaste drückt ihn auch. */
  private next(lines: HTMLElement[], label: string, action: () => void): void {
    this.onNext = () => {
      this.stopTimers();
      action();
    };
    const text = make('p', '', 'fence-result');
    text.append(...lines);
    const node = make('button', label, 'fence-next');
    node.type = 'button';
    node.addEventListener('click', () => this.onNext?.());
    const row = make('div', '', 'fence-after');
    row.append(text, node);
    this.foot.replaceChildren(row);
    this.foot.hidden = false;
  }

  /** Solange gefochten wird, bekommt das Schiff keine Tasten (siehe SeaScene.syncKeyboard). */
  private onKey(event: KeyboardEvent): void {
    if (!this.isOpen || event.repeat) return;
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(event.code);
    if (digit) this.choose(Number(digit[1]) - 1);
    else if ((event.code === 'Enter' || event.code === 'NumpadEnter' || event.code === 'Space') && (this.onNext ?? this.skip)) {
      event.preventDefault();
      (this.onNext ?? this.skip)?.();
    }
  }
}
