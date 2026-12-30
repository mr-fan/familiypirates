// Das Rätsel am Schatzort: ein Fenster für alle drei Spiele, begleitet vom Papagei.
// Welches Spiel kommt, bestimmt der Ort. Der Server denkt es sich aus und prüft jede Eingabe
// (server/src/puzzles.ts), hier wird nur gezeigt, was er meldet.

import type { PuzzleAction, PuzzleInfo, PuzzleKind } from '../../shared/protocol.ts';
import { PARROT_POSES, prize, showFrame, strip, type ParrotPose, type PuzzleHost, type PuzzleView } from './puzzleArt.ts';
import { DigView } from './puzzleDig.ts';
import { LockView } from './puzzleLock.ts';
import { MazeView } from './puzzleMaze.ts';
import type { Session } from './session.ts';
import type { Ambience, Sound } from './sound.ts';
import { element, make } from './ui.ts';
import { storyLine } from './voiceLines.ts';

/** So lange bleibt am Ende die offene Truhe stehen, bevor das große Bild kommt. */
const SOLVED_MS = 3000;
/** So lange steht ein Satz des Papageien mindestens da. */
const WORDS_MS = 4500;

/** Wie der Papagei dabei aussieht. Was hier fehlt, sagt er im Stehen. */
const POSES: Record<string, ParrotPose> = {
  kalt: 'cold',
  kaelter: 'cold',
  lau: 'think',
  gleich: 'think',
  daneben: 'think',
  angebot: 'think',
  heiss: 'hot',
  greift: 'hot',
  muenze: 'cheer',
  sitzt: 'cheer',
  schatz: 'cheer',
  gerettet: 'cheer',
  hilfe_dig: 'point',
  hilfe_maze: 'point',
  hilfe_lock: 'point',
};

export class PuzzlePanel {
  /** Wird aufgerufen, sobald ein Rätsel beginnt: Alle anderen Fenster gehen zu. */
  onOpen: () => void = () => {};
  /** Und sobald das Fenster wieder zu ist. */
  onClose: () => void = () => {};
  private readonly session: Session;
  private readonly sound: Sound;
  private readonly panel = element<HTMLDivElement>('puzzle');
  private readonly goal = element<HTMLParagraphElement>('puzzle-goal');
  private readonly count = element<HTMLParagraphElement>('puzzle-count');
  private readonly quit = element<HTMLButtonElement>('puzzle-quit');
  private readonly field = element<HTMLDivElement>('puzzle-field');
  private readonly words = element<HTMLParagraphElement>('puzzle-words');
  private readonly helpButton = element<HTMLButtonElement>('puzzle-help');
  private readonly prizeBox = element<HTMLDivElement>('puzzle-prize');
  private readonly parrot = strip('papagei', PARROT_POSES.length, 'parrot-picture');
  private view: PuzzleView | null = null;
  private info: PuzzleInfo | null = null;
  private readonly turns = new Map<string, number>();
  private timers: number[] = [];
  private wordsTimer = 0;

  constructor(session: Session, sound: Sound) {
    this.session = session;
    this.sound = sound;
    element<HTMLDivElement>('puzzle-parrot').replaceChildren(this.parrot);
    this.quit.addEventListener('click', () => this.leave());
    this.helpButton.addEventListener('click', () => {
      this.helpButton.blur();
      this.act({ action: 'hint' });
    });
    session.onPuzzle = (info) => this.show(info);
    document.addEventListener('keydown', (event) => this.onKey(event, true));
    document.addEventListener('keyup', (event) => this.onKey(event, false));
  }

  get isOpen(): boolean {
    return this.info !== null;
  }

  /** Der laufende Stand, auch zum Nachsehen in Tests. */
  get state(): PuzzleInfo | null {
    return this.info;
  }

  /** In Höhlen und Tempeln tropft es, sonst hört man das Meer. */
  get ambience(): Ambience | null {
    return this.info?.kind === 'maze' ? 'cave' : null;
  }

  private act(action: PuzzleAction): void {
    this.session.puzzle(action);
  }

  private leave(): void {
    if (this.info?.state === 'running') this.act({ action: 'leave' });
  }

  private show(info: PuzzleInfo): void {
    const before = this.info;
    if (info.state === 'left') {
      this.close();
      return;
    }
    if (!before) {
      if (info.state !== 'running') return;
      this.open(info);
    } else this.info = info;
    this.view?.show(info, before);
    this.count.textContent = this.countText(info);
    this.helpButton.hidden = !info.hint;
    if (info.state === 'solved') this.celebrate(info);
    else if (before && info.hint && !before.hint) this.after(1400, () => this.offer());
    else if (before && this.helped(before, info)) this.talk(`hilfe_${info.kind}`);
  }

  /** Hat der Papagei gerade geholfen? */
  private helped(before: PuzzleInfo, info: PuzzleInfo): boolean {
    if (info.kind === 'dig') return before.kind === 'dig' && before.zone.length === 0 && info.zone.length > 0;
    if (info.kind === 'maze') return before.kind === 'maze' && before.trail.length === 0 && info.trail.length > 0;
    return before.kind === 'lock' && before.set === info.set && !before.helped && info.helped;
  }

  /** Das Angebot kommt nur, wenn er nicht gerade etwas anderes sagt. */
  private offer(): void {
    if (this.info?.hint && !this.sound.isSpeaking) this.talk('angebot');
  }

  private open(info: PuzzleInfo): void {
    this.info = info;
    this.session.dropSails();
    this.onOpen();
    this.panel.hidden = false;
    this.panel.dataset.kind = info.kind;
    this.panel.classList.remove('solved');
    this.prizeBox.replaceChildren();
    this.quit.hidden = false;
    this.view = this.viewFor(info.kind);
    this.sound.play('parrot');
    // Wer hier wartet, ruft zuerst. Danach macht der Papagei Mut.
    const start = this.line(`start_${info.kind}`);
    const call = info.relative ? storyLine(info.relative, info.kind === 'maze' ? 'hoehle' : 'huette', 0) : null;
    if (!start) return;
    this.sayWords(start.text, 'stand', call ? WORDS_MS * 2 : WORDS_MS);
    this.sound.prepareVoices([start.file, ...(call ? [call.file] : [])]);
    this.after(500, () => (call ? this.sound.speak(call.file, [start.file]) : this.sound.speak(start.file)));
  }

  private viewFor(kind: PuzzleKind): PuzzleView {
    // Ein frisches Feld: So bleiben von einem früheren Rätsel keine Zuhörer übrig.
    const area = make('div', '', 'puzzle-area');
    this.field.replaceChildren(area);
    const panel = this;
    const host: PuzzleHost = {
      act: (action) => this.act(action),
      play: (noise, volume) => this.sound.play(noise, volume),
      talk: (what) => this.talk(what),
      goal: (text) => (this.goal.textContent = text),
      after: (ms, action) => this.after(ms, action),
      get female() {
        return panel.session.you.female;
      },
    };
    return kind === 'maze' ? new MazeView(host, area) : kind === 'dig' ? new DigView(host, area) : new LockView(host, area);
  }

  private countText(info: PuzzleInfo): string {
    if (info.state === 'solved' && info.coins > 0) return `Extra: ${info.coins * info.coinGold} Gold`;
    if (info.kind === 'maze') return `Münzen: ${info.coins}`;
    return info.kind === 'dig' ? `Löcher: ${info.holes.length}` : `Stifte: ${info.set} von ${info.pins}`;
  }

  /** Geschafft: Truhe oder Verwandter groß in die Mitte, dann geht das Fenster von selbst zu. */
  private celebrate(info: PuzzleInfo): void {
    this.quit.hidden = true;
    this.goal.textContent = 'Geschafft!';
    this.after(500, () => {
      this.panel.classList.add('solved');
      this.prizeBox.replaceChildren(prize(info.relative, true));
      this.sound.play('success');
      this.talk(info.relative ? 'gerettet' : 'schatz');
    });
    this.after(SOLVED_MS, () => this.close());
  }

  /** Der nächste Satz einer Sorte. */
  private line(kind: string): { file: string; text: string } | null {
    const round = this.turns.get(kind) ?? 0;
    this.turns.set(kind, round + 1);
    return storyLine('papagei', kind, round);
  }

  private talk(kind: string): void {
    const line = this.line(kind);
    if (!line || !this.isOpen) return;
    this.sayWords(line.text, POSES[kind] ?? 'stand');
    this.sound.speak(line.file);
  }

  private sayWords(text: string, pose: ParrotPose, ms = WORDS_MS): void {
    this.words.textContent = text;
    this.words.hidden = false;
    this.pose(pose);
    window.clearTimeout(this.wordsTimer);
    this.wordsTimer = window.setTimeout(() => {
      this.words.hidden = true;
      this.pose('stand');
    }, ms);
  }

  private pose(pose: ParrotPose): void {
    this.parrot.dataset.pose = pose;
    showFrame(this.parrot, PARROT_POSES.indexOf(pose), PARROT_POSES.length);
  }

  private after(ms: number, action: () => void): void {
    this.timers.push(window.setTimeout(action, ms));
  }

  close(): void {
    if (!this.info) return;
    for (const timer of this.timers) window.clearTimeout(timer);
    this.timers = [];
    window.clearTimeout(this.wordsTimer);
    this.view?.close();
    this.view = null;
    this.info = null;
    this.words.hidden = true;
    this.panel.hidden = true;
    this.sound.hush();
    this.onClose();
  }

  /** Solange gerätselt wird, bekommt das Schiff keine Tasten (siehe SeaScene.syncKeyboard). */
  private onKey(event: KeyboardEvent, down: boolean): void {
    if (!this.info || !this.view) return;
    if (event.code === 'Escape') {
      if (down && !event.repeat) this.leave();
      event.preventDefault();
      return;
    }
    if (event.repeat) {
      // Gehaltene Tasten zählen einmal. Verschieben soll der Browser die Seite trotzdem nicht.
      if (/^(Arrow|Space)/.test(event.code)) event.preventDefault();
      return;
    }
    if (this.view.key(event.code, down)) event.preventDefault();
  }
}
