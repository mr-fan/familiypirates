// Schwarzer Pirat: das Kartenspiel in den Tavernen, gespielt wie Schwarzer Peter.
// Reihum zieht jeder eine Karte aus der Hand des Nachbarn. Zwei gleiche legt man ab.
// Wer zuerst keine Karten mehr hat, gewinnt, und wer am Ende auf dem Schwarzen Piraten
// sitzt, verliert. In jedem Hafen gibt es einen Tisch mit vier Plätzen. Kapitäne im selben
// Hafen spielen zusammen, auf freien Stühlen sitzen Gäste.
//
// Der Einsatz ist freiwillig und klein: Der Verlierer zahlt ihn an den Gewinner, die anderen
// behalten ihren. Mehr als einen Einsatz kann in einer Runde niemand verlieren.
// Jeder Client erfährt nur seine eigenen Karten. Die Werte stehen in data/cards.json.

import { CARD_FIGURES, CARD_MOTIFS, CARD_SEATS, type Card, type CardAction, type CardFace, type CardGuest, type CardTable, type CardTableInfo } from '../../shared/protocol.ts';
import type { CardsConfig, Config } from './config.ts';
import type { Game, Player } from './game.ts';

export type CardProblem = 'port' | 'none' | 'gold' | 'poor' | 'full' | 'running' | 'host' | 'stake';
export type CardResult = { ok: true } | { ok: false; problem: CardProblem };

/** Mit so vielen Karten auf der Hand beginnt mindestens jeder, sonst wäre die Runde zu schnell vorbei. */
const LEAST_CARDS = 2;
/** So viel schneller geht es, wenn nur noch Gäste Karten haben. */
const HURRY = 3;
/** Ein Gast schiebt so oft eine Karte hoch, wenn bei ihm gezogen wird. */
const GUEST_RAISES = 0.4;

interface Seat {
  /** 0: Hier sitzt ein Gast. */
  playerId: number;
  guest: CardGuest | null;
  hand: Card[];
  /** 0, solange er noch Karten hat, sonst als Wievielter er fertig war. */
  place: number;
  /** false: Der Kapitän ist aufgestanden, ein Freund spielt für ihn zu Ende. */
  present: boolean;
  face: CardFace;
  /** Die Karte, die er ein Stück herausgeschoben hat. -1: keine. */
  raised: number;
  /** Der Verlierer der letzten Runde bekommt einen Bart aus Ruß. */
  soot: boolean;
}

interface Table {
  portId: string;
  stake: number;
  phase: CardTable['phase'];
  seats: Seat[];
  /** Zählt bei jedem Zug hoch. */
  turn: number;
  drawer: number;
  from: number;
  /** true: Der Spieler sucht noch eine Karte aus. false: Alle sehen kurz, was gezogen wurde. */
  choosing: boolean;
  timer: number;
  /** Wie lange der Zug insgesamt dauert, wenn ihn ein Gast macht. */
  length: number;
  hover: number;
  drawn: CardTable['drawn'];
  /** Welches Gesicht der Gast zu welcher Karte macht. Bleibt den Zug über gleich, damit Hinsehen nicht mehr verrät. */
  faces: Map<number, CardFace>;
  winner: number;
  loser: number;
  paid: number;
}

export class CardTables {
  private readonly game: Game;
  private readonly config: CardsConfig;
  private readonly tables = new Map<string, Table>();
  /** Wann ein Kapitän zuletzt Mitspieler gerufen hat (Sekunden bis zum nächsten Mal). */
  private readonly calls = new Map<number, number>();
  /** Die Liste der Tische, wie sie zuletzt gemeldet wurde. */
  private lastInfo = '[]';

  constructor(game: Game, config: Config) {
    this.game = game;
    this.config = config.cards;
  }

  // -------------------------------------------------------------------------
  // An den Tisch setzen und aufstehen
  // -------------------------------------------------------------------------

  private tableOf(playerId: number): { table: Table; index: number } | null {
    for (const table of this.tables.values()) {
      const index = table.seats.findIndex((seat) => seat.playerId === playerId);
      if (index >= 0) return { table, index };
    }
    return null;
  }

  /** Eine Eingabe am Kartentisch. */
  act(player: Player, action: CardAction): CardResult {
    if (action.action === 'sit') return this.sit(player, action.stake);
    const seat = this.tableOf(player.id);
    // Ein letzter Klick, während man schon aufgestanden ist, braucht keine Antwort.
    if (!seat?.table.seats[seat.index]?.present) return action.action === 'start' || action.action === 'stake' ? { ok: false, problem: 'none' } : { ok: true };
    const { table, index } = seat;
    switch (action.action) {
      case 'leave':
        this.standUp(table, index);
        return { ok: true };
      case 'stake':
        return this.setStake(table, player, action.stake);
      case 'start':
        return this.start(table);
      case 'draw':
        if (table.phase === 'playing' && table.choosing && table.drawer === index) this.draw(table, action.index);
        return { ok: true };
      case 'hover':
        if (table.phase === 'playing' && table.choosing && table.drawer === index) this.hover(table, action.index);
        return { ok: true };
      case 'raise':
      case 'shuffle':
        this.arrange(table, index, action.action === 'raise' ? action.index : null);
        return { ok: true };
    }
  }

  /** Setzt sich an den Tisch des Hafens. Ist er leer, gilt der gewünschte Einsatz, sonst der des Tisches. */
  private sit(player: Player, stake: number): CardResult {
    const port = this.game.economy.portAt(player);
    if (!port || !player.online || player.sunkFor > 0) return { ok: false, problem: 'port' };
    const before = this.tableOf(player.id);
    if (before && before.table.portId === port.id) {
      const seat = before.table.seats[before.index] as Seat;
      seat.present = true;
      this.changed(before.table);
      return { ok: true };
    }
    if (before) this.standUp(before.table, before.index);
    let table = this.tables.get(port.id);
    if (table?.phase === 'playing') return { ok: false, problem: 'running' };
    const wanted = table?.stake ?? stake;
    if (!this.config.stakes.includes(wanted)) return { ok: false, problem: 'stake' };
    if (player.gold < wanted) return { ok: false, problem: 'gold' };
    const seat: Seat = { playerId: player.id, guest: null, hand: [], place: 0, present: true, face: 'ruhig', raised: -1, soot: false };
    if (!table) {
      table = { portId: port.id, stake: wanted, phase: 'waiting', seats: [seat], turn: 0, drawer: -1, from: -1, choosing: false, timer: 0, length: 0, hover: -1, drawn: null, faces: new Map(), winner: -1, loser: -1, paid: 0 };
      this.tables.set(port.id, table);
      this.call(player, port.name, wanted);
    } else {
      // Nach einer Runde macht ein Gast oder ein leerer Stuhl Platz.
      const free = table.seats.findIndex((one) => one.guest !== null || !one.present);
      if (free >= 0) table.seats[free] = seat;
      else if (table.seats.length < CARD_SEATS) table.seats.push(seat);
      else return { ok: false, problem: 'full' };
      table.timer = 0;
    }
    this.changed(table);
    return { ok: true };
  }

  /** Die anderen erfahren, dass jemand Mitspieler sucht. */
  private call(player: Player, port: string, stake: number): void {
    if ((this.calls.get(player.id) ?? 0) > 0) return;
    this.calls.set(player.id, this.config.callSeconds);
    const text = `${player.name} sitzt in ${port} am Kartentisch und sucht Mitspieler für Schwarzer Pirat${stake > 0 ? `, Einsatz ${stake} Gold` : ''}!`;
    for (const other of this.game.onlinePlayers()) if (other.id !== player.id) this.game.emit({ type: 'toast', playerId: other.id, text });
  }

  private setStake(table: Table, player: Player, stake: number): CardResult {
    if (table.phase === 'playing') return { ok: false, problem: 'running' };
    if (this.hostOf(table) !== player.id) return { ok: false, problem: 'host' };
    if (!this.config.stakes.includes(stake)) return { ok: false, problem: 'stake' };
    if (player.gold < stake) return { ok: false, problem: 'gold' };
    table.stake = stake;
    this.changed(table);
    return { ok: true };
  }

  /** Der Erste, der noch am Tisch sitzt, bestimmt den Einsatz. */
  private hostOf(table: Table): number {
    return table.seats.find((seat) => seat.playerId > 0 && seat.present)?.playerId ?? 0;
  }

  private standUp(table: Table, index: number): void {
    const seat = table.seats[index];
    if (!seat || seat.playerId === 0) return;
    const player = this.game.getPlayer(seat.playerId);
    seat.present = false;
    if (player) this.game.emit({ type: 'cardTable', playerId: player.id, table: null });
    if (table.phase !== 'playing') table.seats = table.phase === 'waiting' ? table.seats.filter((one) => one !== seat) : table.seats;
    if (table.seats.some((one) => one.playerId > 0 && one.present)) {
      // Mitten in der Runde spielt ein Freund für ihn zu Ende: So kann sich niemand vor dem Einsatz drücken.
      if (table.phase === 'playing' && table.choosing && table.drawer === index) table.timer = table.length = this.pause();
      this.changed(table);
      return;
    }
    if (table.phase === 'playing') this.rush(table);
    this.tables.delete(table.portId);
    this.announce();
  }

  /** Verbindung weg. */
  leave(playerId: number): void {
    const seat = this.tableOf(playerId);
    if (seat?.table.seats[seat.index]?.present) this.standUp(seat.table, seat.index);
  }

  // -------------------------------------------------------------------------
  // Ablauf
  // -------------------------------------------------------------------------

  step(dt: number): void {
    for (const [id, left] of this.calls) {
      if (left > dt) this.calls.set(id, left - dt);
      else this.calls.delete(id);
    }
    for (const table of [...this.tables.values()]) {
      for (const { playerId, present } of [...table.seats]) {
        if (playerId === 0 || !present) continue;
        const player = this.game.getPlayer(playerId);
        // Wer ablegt, steht auf.
        if (!player?.online || this.game.economy.portAt(player)?.id !== table.portId) this.leave(playerId);
      }
      if (!this.tables.has(table.portId)) continue;
      if (table.phase === 'playing') this.stepRound(table, dt);
      else {
        table.timer += dt;
        if (table.timer >= this.config.closeSeconds) for (const { playerId } of [...table.seats]) if (playerId > 0) this.leave(playerId);
      }
    }
  }

  private stepRound(table: Table, dt: number): void {
    const before = table.timer;
    // Sind alle Kapitäne ihre Karten los, spielen die Gäste den Rest schnell zu Ende.
    const watching = !table.seats.some((seat) => this.plays(seat) && seat.hand.length > 0);
    table.timer -= dt * (watching ? HURRY : 1);
    if (!table.choosing) {
      if (table.timer <= 0) this.next(table);
      return;
    }
    const drawer = table.seats[table.drawer] as Seat;
    if (this.plays(drawer)) {
      // Ein Kapitän hat Zeit. Nur wenn er gar nichts tut, zieht er irgendeine Karte.
      if (table.timer <= 0) this.draw(table, this.roll((table.seats[table.from] as Seat).hand.length));
      return;
    }
    // Ein Gast zögert erst über einer Karte, dann greift er zu.
    const passed = (part: number): boolean => before > table.length * part && table.timer <= table.length * part;
    if (passed(0.6)) this.point(table, this.roll((table.seats[table.from] as Seat).hand.length));
    else if (passed(0.28)) this.point(table, this.choose(table));
    else if (table.timer <= 0) this.draw(table, table.hover);
  }

  /** Sitzt hier ein Kapitän, der selbst spielt? */
  private plays(seat: Seat | undefined): boolean {
    return seat !== undefined && seat.playerId > 0 && seat.present;
  }

  private roll(count: number): number {
    return Math.floor(this.game.random() * count);
  }

  private pause(): number {
    const [low, high] = this.config.drawSeconds;
    return low + this.game.random() * (high - low);
  }

  /** Wie gut die Gäste flunkern: derselbe Regler wie bei den Rätseln, für alle am Tisch gleich. */
  private get skill(): CardsConfig['levels']['mittel'] {
    const value = this.game.settings.puzzles;
    return this.config.levels[value < 1 ? 'leicht' : value > 1 ? 'schwer' : 'mittel'];
  }

  /** Neue Runde: freie Stühle besetzen, mischen, geben, Paare ablegen. */
  private start(table: Table): CardResult {
    if (table.phase === 'playing') return { ok: false, problem: 'running' };
    const poor = table.seats.some((seat) => this.plays(seat) && (this.game.getPlayer(seat.playerId)?.gold ?? 0) < table.stake);
    if (poor) return { ok: false, problem: 'poor' };
    const taken = new Set(table.seats.flatMap((seat) => (seat.guest ? [seat.guest] : [])));
    const waiting = CARD_FIGURES.filter((one) => !taken.has(one));
    const guest = (): Seat => ({ playerId: 0, guest: waiting.splice(this.roll(waiting.length), 1)[0] ?? 'karl', hand: [], place: 0, present: true, face: 'ruhig', raised: -1, soot: false });
    table.seats = table.seats.map((seat) => (seat.present ? seat : guest()));
    while (table.seats.length < CARD_SEATS) table.seats.push(guest());

    do {
      const deck: Card[] = [...CARD_MOTIFS, ...CARD_MOTIFS, 'pirat'];
      for (let i = deck.length - 1; i > 0; i--) {
        const j = this.roll(i + 1);
        [deck[i], deck[j]] = [deck[j] as Card, deck[i] as Card];
      }
      const first = this.roll(CARD_SEATS);
      table.seats.forEach((seat, index) => {
        const mine = deck.filter((_, i) => (i + first) % CARD_SEATS === index);
        seat.hand = mine.filter((card) => mine.filter((one) => one === card).length === 1);
        Object.assign(seat, { place: 0, face: 'ruhig', raised: -1, soot: false });
      });
    } while (table.seats.some((seat) => seat.hand.length < LEAST_CARDS));

    Object.assign(table, { phase: 'playing', drawer: this.roll(CARD_SEATS), winner: -1, loser: -1, paid: 0, drawn: null });
    this.beginTurn(table);
    return { ok: true };
  }

  /** Der nächste Platz mit Karten, in die eine (1) oder die andere Richtung (-1). */
  private neighbour(table: Table, index: number, way: 1 | -1): number {
    for (let i = 1; i < CARD_SEATS; i++) {
      const at = (index + way * i + CARD_SEATS * 2) % CARD_SEATS;
      if ((table.seats[at]?.hand.length ?? 0) > 0) return at;
    }
    return index;
  }

  private beginTurn(table: Table): void {
    table.turn++;
    table.choosing = true;
    table.drawn = null;
    table.hover = -1;
    table.faces.clear();
    table.from = this.neighbour(table, table.drawer, -1);
    for (const seat of table.seats) {
      seat.face = 'ruhig';
      if (!this.plays(seat)) seat.raised = -1;
    }
    const target = table.seats[table.from] as Seat;
    // Auch die Gäste versuchen, einen zu locken.
    if (!this.plays(target) && target.hand.length > 1 && this.game.random() < GUEST_RAISES) {
      const pirate = target.hand.indexOf('pirat');
      target.raised = pirate >= 0 && this.game.random() < this.skill.lure ? pirate : this.roll(target.hand.length);
    }
    table.timer = table.length = this.plays(table.seats[table.drawer]) ? this.config.idleSeconds : this.pause();
    this.changed(table);
  }

  /** Nach dem Zeigen: der Nächste ist dran, oder die Runde ist vorbei. */
  private next(table: Table): void {
    const active = table.seats.filter((seat) => seat.hand.length > 0);
    if (active.length <= 1) {
      this.finish(table);
      return;
    }
    table.drawer = this.neighbour(table, table.drawer, 1);
    this.beginTurn(table);
  }

  /** Die Hand schwebt über einer Karte. Alle am Tisch sehen es, und ein Gast verzieht vielleicht das Gesicht. */
  private point(table: Table, index: number): void {
    const target = table.seats[table.from] as Seat;
    if (index < -1 || index >= target.hand.length) return;
    table.hover = index;
    if (!this.plays(target)) target.face = index < 0 ? 'ruhig' : this.faceFor(table, target, index);
    this.changed(table);
  }

  private hover(table: Table, index: number): void {
    if (index !== table.hover) this.point(table, index);
  }

  /** Hat der Gast den Piraten, freut er sich, wenn man danach greift. Meistens. */
  private faceFor(table: Table, target: Seat, index: number): CardFace {
    const known = table.faces.get(index);
    if (known) return known;
    const { honest, bluff } = this.skill;
    const holds = target.hand.includes('pirat');
    const glad = target.hand[index] === 'pirat';
    const luck = this.game.random();
    let face: CardFace = 'ruhig';
    if (holds && luck < honest) face = glad ? 'grinst' : 'bangt';
    else if (luck > 1 - bluff) face = holds ? (glad ? 'bangt' : 'grinst') : this.game.random() < 0.5 ? 'grinst' : 'bangt';
    table.faces.set(index, face);
    return face;
  }

  /** Welche Karte ein Gast nimmt. Eine herausgeschobene lockt ihn, je nach Stufe. */
  private choose(table: Table): number {
    const target = table.seats[table.from] as Seat;
    const { raised } = target;
    if (raised < 0 || target.hand.length < 2) return this.roll(target.hand.length);
    if (this.game.random() < this.skill.fooled) return raised;
    const other = this.roll(target.hand.length - 1);
    return other >= raised ? other + 1 : other;
  }

  private draw(table: Table, index: number): void {
    const from = table.seats[table.from] as Seat;
    const to = table.seats[table.drawer] as Seat;
    const at = Number.isInteger(index) && index >= 0 && index < from.hand.length ? index : this.roll(from.hand.length);
    const card = from.hand.splice(at, 1)[0] as Card;
    from.raised = -1;
    to.raised = -1;
    const twin = to.hand.indexOf(card);
    if (twin >= 0) to.hand.splice(twin, 1);
    else to.hand.splice(this.roll(to.hand.length + 1), 0, card);
    // Zuerst ist fertig, wer seine letzte Karte hergegeben hat, dann wer sein letztes Paar ablegt.
    for (const seat of [from, to]) {
      if (seat.hand.length === 0 && seat.place === 0) seat.place = Math.max(...table.seats.map((one) => one.place)) + 1;
    }
    table.drawn = { to: table.drawer, from: table.from, index: at, card, pair: twin >= 0 ? card : null };
    table.choosing = false;
    table.hover = -1;
    table.timer = this.config.showSeconds;
    from.face = !this.plays(from) && card === 'pirat' ? 'grinst' : 'ruhig';
    // Wer den Piraten gerade gezogen hat, kann es auf den leichten Stufen nicht verbergen.
    if (!this.plays(to) && card === 'pirat' && this.game.random() < this.skill.honest) to.face = 'bangt';
    // Hat ein Gast den Piraten an einen Gast verloren, soll sein Grinsen das nicht verraten.
    if (!this.plays(from) && !this.plays(to)) from.face = 'ruhig';
    this.changed(table);
  }

  /** Die eigene Hand ordnen: eine Karte herausschieben (noch einmal: zurück) oder alles mischen. */
  private arrange(table: Table, index: number, raise: number | null): void {
    const seat = table.seats[index] as Seat;
    if (table.phase !== 'playing' || seat.hand.length === 0) return;
    // Greift gerade jemand zu, bleiben die Karten, wie sie sind.
    if (raise !== null) {
      if (raise >= seat.hand.length) return;
      seat.raised = seat.raised === raise ? -1 : raise;
    } else {
      if (table.choosing && table.from === index && table.hover >= 0) return;
      for (let i = seat.hand.length - 1; i > 0; i--) {
        const j = this.roll(i + 1);
        [seat.hand[i], seat.hand[j]] = [seat.hand[j] as Card, seat.hand[i] as Card];
      }
      seat.raised = -1;
    }
    this.changed(table);
  }

  /** Alle Kapitäne sind aufgestanden: Der Rest der Runde läuft in einem Augenblick ab. */
  private rush(table: Table): void {
    for (let i = 0; i < 1000 && table.phase === 'playing'; i++) {
      if (table.choosing) this.draw(table, this.roll((table.seats[table.from] as Seat).hand.length));
      else this.next(table);
    }
  }

  /** Abrechnen: Der Verlierer zahlt seinen Einsatz an den Gewinner, die anderen behalten ihren. */
  private finish(table: Table): void {
    const game = this.game;
    table.phase = 'over';
    table.choosing = false;
    table.drawn = null;
    table.timer = 0;
    table.winner = table.seats.findIndex((seat) => seat.place === 1);
    table.loser = table.seats.findIndex((seat) => seat.hand.length > 0);
    for (const [index, seat] of table.seats.entries()) {
      seat.soot = index === table.loser;
      seat.face = seat.playerId > 0 ? 'ruhig' : index === table.winner ? 'grinst' : index === table.loser ? 'bangt' : 'ruhig';
    }
    const winner = game.getPlayer(table.seats[table.winner]?.playerId ?? 0);
    const loser = game.getPlayer(table.seats[table.loser]?.playerId ?? 0);
    // Wer sein Gold inzwischen ausgegeben hat, zahlt, was er noch hat.
    table.paid = loser ? Math.min(table.stake, loser.gold) : table.stake;
    const nameOf = (index: number): string => this.nameOf(table.seats[index]);
    for (const seat of table.seats) {
      const player = game.getPlayer(seat.playerId);
      if (!player) continue;
      let text = '';
      if (player === winner) {
        text = `Schwarzer Pirat: Gewonnen!${table.paid > 0 ? ` ${nameOf(table.loser)} zahlt dir ${table.paid} Gold.` : ''}`;
        player.gold += table.paid;
      } else if (player === loser) {
        text = `Schwarzer Pirat: Du bist auf dem Piraten sitzen geblieben.${table.paid > 0 ? ` ${nameOf(table.winner)} bekommt ${table.paid} Gold von dir.` : ''}`;
        player.gold -= table.paid;
      } else if (!seat.present) text = 'Schwarzer Pirat: Die Runde ist vorbei, dein Einsatz gehört wieder dir.';
      if (text && (table.paid > 0 || !seat.present)) game.emit({ type: 'toast', playerId: player.id, text });
      if (table.paid > 0 && (player === winner || player === loser)) {
        game.dirty = true;
        game.emit({ type: 'you', playerId: player.id });
      }
    }
    this.changed(table);
  }

  // -------------------------------------------------------------------------
  // Meldungen an die Clients
  // -------------------------------------------------------------------------

  private nameOf(seat: Seat | undefined): string {
    if (seat?.guest) return this.config.guests[seat.guest];
    return this.game.getPlayer(seat?.playerId ?? 0)?.name ?? '?';
  }

  /** Was alle wissen dürfen: an welchen Tischen jemand sitzt. */
  info(): CardTableInfo[] {
    return [...this.tables.values()].map((table) => ({
      portId: table.portId,
      stake: table.stake,
      playing: table.phase === 'playing',
      names: table.seats.filter((seat) => seat.playerId > 0 && seat.present).map((seat) => this.nameOf(seat)),
      players: table.seats.filter((seat) => seat.playerId > 0).map((seat) => seat.playerId),
    }));
  }

  get stakes(): number[] {
    return [...this.config.stakes];
  }

  /** Der Tisch, an dem dieser Kapitän sitzt, aus seiner Sicht. */
  current(player: Player): CardTable | null {
    const seat = this.tableOf(player.id);
    return seat?.table.seats[seat.index]?.present ? this.describe(seat.table, seat.index) : null;
  }

  private describe(table: Table, me: number): CardTable {
    const { drawn } = table;
    // Welche Karte gezogen wurde, wissen nur die beiden. Ein abgelegtes Paar sehen alle.
    const secret = drawn && !drawn.pair && drawn.to !== me && drawn.from !== me;
    return {
      portId: table.portId,
      stake: table.stake,
      phase: table.phase,
      host: this.hostOf(table) === table.seats[me]?.playerId,
      me,
      hand: [...(table.seats[me]?.hand ?? [])],
      seats: table.seats.map((seat) => {
        const player = this.game.getPlayer(seat.playerId);
        return {
          name: this.nameOf(seat),
          figure: seat.guest ?? (player?.female ? 'kapitaenin' : 'kapitaen'),
          look: player?.look ?? 0,
          guest: seat.guest !== null,
          cards: seat.hand.length,
          place: seat.place,
          face: seat.face,
          raised: seat.raised,
          soot: seat.soot,
          away: !seat.present,
        };
      }),
      turn: table.turn,
      drawer: table.phase === 'playing' ? table.drawer : -1,
      from: table.phase === 'playing' ? table.from : -1,
      choosing: table.choosing,
      hover: table.hover,
      drawn: drawn ? { ...drawn, card: secret ? null : drawn.card } : null,
      winner: table.winner,
      loser: table.loser,
      paid: table.paid,
    };
  }

  private changed(table: Table): void {
    table.seats.forEach((seat, index) => {
      if (this.plays(seat)) this.game.emit({ type: 'cardTable', playerId: seat.playerId, table: this.describe(table, index) });
    });
    this.announce();
  }

  /** Die Liste für alle. Sie ändert sich nur, wenn jemand kommt oder geht oder eine Runde beginnt oder endet. */
  private announce(): void {
    const summary = JSON.stringify(this.info());
    if (summary === this.lastInfo) return;
    this.lastInfo = summary;
    this.game.emit({ type: 'cardTables' });
  }

}
