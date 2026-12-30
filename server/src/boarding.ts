// Entern und Fechten: Ist ein Schiff schwer beschädigt, kann ein Kapitän längsseits
// gehen und an Bord springen. Dort wird mit frechen Sprüchen gefochten: Der Gegner
// ruft einen Spott, und die richtige von drei Antworten reimt sich darauf.
//
// Solange gefochten wird, liegen beide Schiffe still und sind geschützt. Es gibt
// keinen Zeitdruck. Die Sprüche und Werte stehen in data/fencing.json, dazu kommen
// die selbst gedichteten Sprüche der Kapitäne (ownSayings.ts).

import type { DuelInfo, DuelRound, FencingInfo, FoeKind } from '../../shared/protocol.ts';
import { soundsAlike } from '../../shared/rhyme.ts';
import type { Config, FencingConfig, Saying } from './config.ts';
import type { Game, Player } from './game.ts';
import type { Npc } from './npc.ts';
import type { OwnSayings } from './ownSayings.ts';

/** So viele Antworten stehen zur Wahl. */
const ANSWERS = 3;
/** So oft nimmt der Gegner einen Spruch, der noch nicht im Spruchbuch steht, wenn er beides könnte. */
const NEW_SAYING_CHANCE = 0.6;
/** Selbst gedichtete Sprüche haben keine Stufe. Ihre falschen Antworten kommen aus den leichten Sprüchen. */
const OWN_WRONG_LEVEL = 2;
/** So viele Schiffe lang erinnert eine Meldung daran, dass man entern kann, bis der erste Kampf gewonnen ist. */
const BOARDING_TIPS = 3;

export type BoardingProblem = 'offline' | 'none' | 'far' | 'healthy' | 'rest' | 'busy' | 'held';
export type BoardingResult = { ok: true } | { ok: false; problem: BoardingProblem };

/** Was für eine Runde nötig ist. Selbst gedichtete Sprüche haben dazu einen Dichter. */
type Taunt = Pick<Saying, 'id' | 'taunt' | 'answer'> & { by?: string };

interface Duel {
  npc: Npc;
  kind: FoeKind;
  /** Schritte, die der Kapitän den Gegner zurückgedrängt hat. Negativ: Er selbst musste zurück. */
  lead: number;
  round: number;
  saying: Taunt;
  answers: string[];
  used: Set<string>;
  last: DuelRound | null;
  /** Sekunden seit der letzten Antwort. */
  idle: number;
}

export class Boarding {
  private readonly game: Game;
  private readonly config: FencingConfig;
  private readonly own: OwnSayings;
  /** Wer gerade ficht, je Kapitän. */
  private readonly duels = new Map<number, Duel>();
  private readonly tips = new Map<number, number>();

  constructor(game: Game, config: Config, own: OwnSayings) {
    this.game = game;
    this.config = config.fencing;
    this.own = own;
  }

  /** Was der Client wissen muss: ab wann man entern kann, und alle Sprüche fürs Spruchbuch. */
  get info(): FencingInfo {
    return {
      hullShare: this.config.hullShare,
      range: this.config.range,
      sayings: this.config.sayings.map(({ id, level, taunt, answer }) => ({ id, level, taunt, answer })),
      own: [...this.own.list],
    };
  }

  /** Gibt es diesen Spruch? Für Spielstände. */
  knows(id: string): boolean {
    return this.config.sayings.some((one) => one.id === id) || this.own.list.some((one) => one.id === id);
  }

  /** Ficht dieser Kapitän gerade, oder wird auf diesem Schiff gefochten? */
  holds(vesselId: number): boolean {
    if (this.duels.has(vesselId)) return true;
    for (const duel of this.duels.values()) if (duel.npc.id === vesselId) return true;
    return false;
  }

  step(dt: number): void {
    for (const [id, duel] of this.duels) {
      const player = this.game.getPlayer(id);
      if (!player || !player.online) {
        this.duels.delete(id);
        continue;
      }
      if (!duel.npc.alive) {
        // Vom Meer genommen, etwa weil der Spielleiter den bösen Piraten abgeschaltet hat.
        this.duels.delete(id);
        this.send(player, duel, 'lost', 'Das andere Schiff ist verschwunden. Du bist wieder an Bord.');
        continue;
      }
      this.hold(player, duel.npc);
      duel.idle += dt;
      if (duel.idle >= this.config.idleSeconds) this.lose(player, duel, 'Deine Crew hat dich zurück aufs Schiff geholt.');
    }
  }

  /** Beide Schiffe liegen still, und niemand kann sie treffen. */
  private hold(player: Player, npc: Npc): void {
    for (const vessel of [player, npc]) {
      vessel.speed = 0;
      vessel.sails = 0;
      vessel.rudder = 0;
      vessel.protectedFor = Math.max(vessel.protectedFor, 1);
    }
  }

  private kindOf(npc: Npc): FoeKind {
    // Wer jemanden entführt hat, ist ein gewöhnlicher Pirat mit eigenem Namen (rescues.ts).
    if (npc.fleet?.role === 'leader' && npc.fleet.group !== 'rescue') return npc.fleet.group === 'boss' ? 'boss' : 'galleon';
    return npc.kind;
  }

  private damaged(npc: Npc): boolean {
    return npc.hp <= npc.maxHp * this.config.hullShare;
  }

  /** Das nächste Schiff in Reichweite entern. */
  start(player: Player): BoardingResult {
    const game = this.game;
    if (!player.online || player.sunkFor > 0) return { ok: false, problem: 'offline' };
    if (this.duels.has(player.id)) return { ok: false, problem: 'busy' };
    if (game.inBasin(player)) return { ok: false, problem: 'none' };
    // Wen die Krake festhält, der kommt nicht vom Schiff.
    if (game.sea.info().some((thing) => thing.holds === player.id)) return { ok: false, problem: 'held' };
    let best: Npc | null = null;
    let bestDistance = this.config.range;
    let problem: BoardingProblem = 'none';
    for (const npc of game.npcs.list) {
      if (!npc.alive) continue;
      const distance = Math.hypot(npc.x - player.x, npc.y - player.y);
      if (distance > this.config.range * 2 || !game.canDamage(player.id, 'player', npc)) continue;
      if (!this.damaged(npc)) problem = distance <= this.config.range ? 'healthy' : problem;
      else if (distance > this.config.range) problem = 'far';
      else if (npc.noBoarding > 0) problem = 'rest';
      else if (distance <= bestDistance) {
        best = npc;
        bestDistance = distance;
      }
    }
    if (!best) return { ok: false, problem };

    const duel: Duel = { npc: best, kind: this.kindOf(best), lead: 0, round: 0, saying: this.config.sayings[0] as Saying, answers: [], used: new Set(), last: null, idle: 0 };
    this.nextRound(player, duel);
    this.duels.set(player.id, duel);
    this.hold(player, best);
    this.send(player, duel, 'running', '');
    return { ok: true };
  }

  /** Der Kapitän hat eine Antwort gewählt. Antworten auf eine alte Runde (Doppelklick) zählen nicht. */
  answer(player: Player, round: number, choice: number): boolean {
    const duel = this.duels.get(player.id);
    const chosen = duel?.answers[choice];
    if (!duel || chosen === undefined || round !== duel.round) return false;
    const saying = duel.saying;
    const foe = this.config.foes[duel.kind];
    const right = chosen === saying.answer;
    const known = player.sayings.includes(saying.id);
    duel.idle = 0;
    // Was schon im Spruchbuch steht, sitzt: Dann weicht der Gegner zwei Schritte zurück.
    // Im Schonmodus kostet ein falscher Reim nichts.
    if (right) duel.lead += known ? 2 : 1;
    else if (!this.game.isGentle(player.id)) duel.lead -= 1;
    duel.lead = Math.max(-this.config.back, Math.min(foe.steps, duel.lead));
    // Mitten im Kampf gelöschte Sprüche kommen nicht mehr ins Buch.
    const learned = right && !known && this.knows(saying.id);
    if (learned) {
      player.sayings.push(saying.id);
      this.game.dirty = true;
      this.game.emit({ type: 'you', playerId: player.id });
    }
    duel.last = { right, known, taunt: saying.taunt, chosen, answer: saying.answer, learned };
    if (duel.lead >= foe.steps) this.win(player, duel);
    else if (duel.lead <= -this.config.back) this.lose(player, duel, 'Du bist ins Wasser gefallen! Deine Crew hat dich herausgefischt.');
    else {
      this.nextRound(player, duel);
      this.send(player, duel, 'running', '');
    }
    return true;
  }

  /** Der Kapitän will nicht mehr und springt zurück auf sein Schiff. */
  giveUp(player: Player): boolean {
    const duel = this.duels.get(player.id);
    if (!duel) return false;
    this.lose(player, duel, 'Du bist zurück auf dein Schiff gesprungen.');
    return true;
  }

  /** Verbindung weg: Das andere Schiff kommt frei, verloren ist nichts. */
  leave(playerId: number): void {
    this.duels.delete(playerId);
  }

  /** Der laufende Kampf, wenn sich jemand auf derselben Verbindung neu anmeldet. */
  current(player: Player): DuelInfo | null {
    const duel = this.duels.get(player.id);
    return duel ? this.describe(duel, 'running', '') : null;
  }

  /** Ein Treffer hat das Schiff schwer beschädigt: Wer noch nie gewonnen hat, erfährt, dass er entern kann. */
  onHit(player: Player, npc: Npc, hpBefore: number): void {
    if (npc.hp <= 0 || !this.damaged(npc) || hpBefore <= npc.maxHp * this.config.hullShare || player.tally.duels > 0) return;
    const told = this.tips.get(player.id) ?? 0;
    if (told >= BOARDING_TIPS) return;
    this.tips.set(player.id, told + 1);
    this.game.emit({ type: 'toast', playerId: player.id, text: 'Das Schiff ist schwer beschädigt. Fahr nah heran und entere es mit der Taste H: Das bringt mehr Beute!' });
  }

  private pick<T>(list: T[]): T {
    return list[Math.floor(this.game.random() * list.length)] as T;
  }

  /** Der nächste Spott mit einer richtigen und zwei falschen Antworten. */
  private nextRound(player: Player, duel: Duel): void {
    const all = this.config.sayings;
    // Die Sprüche der Kapitäne kennt jeder Gegner. In einem Kampf kommt jeder höchstens einmal.
    const own = this.own.list.filter((one) => !duel.used.has(one.id));
    if (own.length > 0 && this.game.random() < this.config.ownShare) {
      const saying = this.pick(own);
      const wrong = all.filter((one) => one.level <= OWN_WRONG_LEVEL && !soundsAlike(one.answer, saying.taunt) && !soundsAlike(one.answer, saying.answer));
      this.pose(duel, saying, wrong, '');
      return;
    }
    const levels = this.config.foes[duel.kind].levels;
    const mine = all.filter((one) => levels.includes(one.level));
    let open = mine.filter((one) => !duel.used.has(one.id));
    if (open.length === 0) {
      duel.used.clear();
      open = mine;
    }
    const fresh = open.filter((one) => !player.sayings.includes(one.id));
    const familiar = open.filter((one) => player.sayings.includes(one.id));
    const saying = this.pick(fresh.length > 0 && (familiar.length === 0 || this.game.random() < NEW_SAYING_CHANCE) ? fresh : familiar);
    // Die falschen Antworten reimen sich nie auf den Spott. Ab der zweiten Stufe
    // passen sie aber zum Thema: Dann hilft nur noch der Reim.
    const wrong = all.filter((one) => one.rhyme !== saying.rhyme && Math.abs(one.level - saying.level) <= 1);
    this.pose(duel, saying, wrong, saying.level > 1 ? saying.topic : '');
  }

  /** Stellt den Spott mit drei gemischten Antworten zur Wahl. Falsche mit diesem Thema gehen vor. */
  private pose(duel: Duel, saying: Taunt, pool: Saying[], topic: string): void {
    duel.used.add(saying.id);
    const answers = [saying.answer];
    let wrong = pool;
    while (answers.length < ANSWERS && wrong.length > 0) {
      const close = wrong.filter((one) => one.topic === topic);
      const other = this.pick(close.length > 0 ? close : wrong);
      answers.push(other.answer);
      wrong = wrong.filter((one) => one.rhyme !== other.rhyme);
    }
    for (let i = answers.length - 1; i > 0; i--) {
      const j = Math.floor(this.game.random() * (i + 1));
      [answers[i], answers[j]] = [answers[j] as string, answers[i] as string];
    }
    duel.saying = saying;
    duel.answers = answers;
    duel.round++;
  }

  private win(player: Player, duel: Duel): void {
    const game = this.game;
    const npc = duel.npc;
    this.duels.delete(player.id);
    player.tally.duels++;
    npc.lootShares.add(player.id);
    npc.lastHitBy = player.id;
    const loot = game.plunder(npc).get(player.id) ?? '';
    this.send(player, duel, 'won', `Deine Beute: ${loot}.`);
    this.rest(player);
  }

  private lose(player: Player, duel: Duel, text: string): void {
    const npc = duel.npc;
    this.duels.delete(player.id);
    const end = `${text} Das andere Schiff segelt mitsamt seiner Ladung weiter.`;
    npc.noBoarding = this.config.restSeconds;
    this.send(player, duel, 'lost', end);
    this.game.emit({ type: 'toast', playerId: player.id, text: end });
    this.rest(player);
  }

  /** Nach dem Kampf bleibt Zeit, den Ausgang zu lesen und wieder Segel zu setzen. */
  private rest(player: Player): void {
    player.protectedFor = Math.max(player.protectedFor, this.game.combat.protectSeconds);
  }

  private describe(duel: Duel, state: DuelInfo['state'], text: string): DuelInfo {
    const foe = this.config.foes[duel.kind];
    return {
      state,
      text,
      foe: duel.npc.fleet?.group === 'rescue' ? duel.npc.name : foe.name,
      figure: foe.figure,
      voice: foe.voice,
      ship: duel.npc.name,
      lead: duel.lead,
      steps: foe.steps,
      back: this.config.back,
      round: duel.round,
      taunt: state === 'running' ? duel.saying.taunt : '',
      by: state === 'running' ? (duel.saying.by ?? '') : '',
      answers: state === 'running' ? [...duel.answers] : [],
      last: duel.last,
    };
  }

  private send(player: Player, duel: Duel, state: DuelInfo['state'], text: string): void {
    this.game.emit({ type: 'duel', playerId: player.id, duel: this.describe(duel, state, text) });
  }
}
