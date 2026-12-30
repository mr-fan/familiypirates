// Gemeinsame Aufgaben: die Schatzkarte in drei Teilen, gesuchte Waren,
// die Schatzflotte und die Gerüchte in den Tavernen.
// Wie überall entscheidet der Server. Wo der Schatz liegt, erfährt ein
// Client erst, wenn sein Kapitän die ganze Karte hat.

import {
  SCENE_PICTURES,
  MAP_PIECES,
  MARKET_KINDS,
  type HuntKind,
  type MapState,
  type MarketKind,
  type MarketOffer,
  type PieceInfo,
  type PortInfo,
  type PortPrice,
  type PuzzleKind,
  type PuzzleLook,
  type QuestsInfo,
  type ScenePicture,
  type Say,
} from '../../shared/protocol.ts';
import { ConfigError, type Config, type EventsConfig, type LandmarkData, type NpcDef, type OfferConfig, type Relative } from './config.ts';
import type { Game, Player } from './game.ts';
import type { Point } from './nav.ts';
import type { Npc } from './npc.ts';
import type { World } from './world.ts';

/** Warum etwas mit der Schatzkarte nicht geklappt hat. */
export type QuestProblem =
  | 'offline'
  | 'noHunt'
  | 'port'
  | 'notForSale'
  | 'gold'
  | 'notYours'
  | 'unknown'
  | 'far'
  | 'incomplete'
  | 'wrongPlace'
  | 'held';

export type QuestResult = { ok: true } | { ok: false; problem: QuestProblem };

/** Der Schatzort, an dem ein Kapitän mit der ganzen Karte gerade liegt. */
export interface TreasureSpot {
  huntId: number;
  name: string;
  puzzle: PuzzleKind;
  look: PuzzleLook;
  /** Beim Hilferuf: wer hier wartet. Leer, wenn es ein Schatz ist. */
  relative: string;
}

interface Piece {
  where: PieceInfo['where'];
  /** Bei 'bottle': Ort in Pixeln. */
  x: number;
  y: number;
  /** Bei 'tavern': der Hafen. */
  portId: string;
  /** Bei 'player': der Kapitän, und wie lange er schon nicht mehr im Spiel ist. */
  holderId: number;
  awayFor: number;
  /** Alle, die dieses Teil gefunden, gekauft oder weitergegeben haben. Sie bekommen ihren Anteil. */
  contributors: Set<number>;
}

interface Hunt {
  id: number;
  kind: HuntKind;
  /** Kennung des Schatzorts. Bleibt auf dem Server. */
  landmarkId: string;
  /**
   * Bei 'family': das Los, das am Ort entscheidet, wer wartet (0 bis unter 1).
   * Wem der Verwandte gehört, zeigt sich erst beim Ankommen: dem Kapitän, dem noch jemand fehlt.
   */
  roll: number;
  pieces: Piece[];
}

/** Ein Angebot, das bald beginnt. */
interface Plan {
  kind: MarketKind;
  port: PortInfo;
  goodId: string;
}

interface Offer extends Plan {
  left: number;
}

interface Fleet {
  galleon: Npc;
  /** Sekunden, bis die Flotte spätestens vom Meer genommen wird, nachdem die Galeone gesunken ist. */
  leaveIn: number;
  /** Sekunden bis zur nächsten Meldung, wo die Flotte gerade ist. */
  reportIn: number;
}

/** Die Suche, wie sie in der Speicherdatei steht. */
export interface SavedQuests {
  nextHuntId: number;
  hunt: {
    id: number;
    kind: HuntKind;
    landmarkId: string;
    roll: number;
    pieces: { where: Piece['where']; x: number; y: number; portId: string; holderId: number; contributors: number[] }[];
  } | null;
}

/** Eine Flaschenpost treibt höchstens so weit vom nächsten Hafen entfernt (Pixel). */
const BOTTLE_PORT_DISTANCE = 2600;
const DIRECTIONS = ['östlich', 'südöstlich', 'südlich', 'südwestlich', 'westlich', 'nordwestlich', 'nördlich', 'nordöstlich'];
/** So oft meldet der Server, wo die Schatzflotte gerade ist (Sekunden). */
const FLEET_REPORT_SECONDS = 20;
/** So lange dürfen die Geleitschiffe nach dem Ende der Galeone noch bleiben (Sekunden). */
const FLEET_LEAVE_SECONDS = 180;

/** So lange vorher steht das nächste Angebot fest (Sekunden). */
const PLAN_SECONDS = 360;
/** So früh weiß ein Gouverneur von der Schatzflotte (Sekunden). */
const FLEET_NEWS_SECONDS = 600;

/** "Gleich", "In einer Minute", "In etwa 4 Minuten" */
function inMinutes(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return 'Gleich';
  return minutes === 1 ? 'In einer Minute' : `In etwa ${minutes} Minuten`;
}

function listNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} und ${names[names.length - 1] ?? ''}`;
}

/** Wie der Schatz gefunden wurde, je Rätsel. */
const FOUND_TEXT: Record<PuzzleKind, string> = {
  dig: 'hat gegraben und eine Truhe voller Gold gefunden.',
  maze: 'hat sich durchs Labyrinth gewagt und eine Truhe voller Gold gefunden.',
  lock: 'hat das Schloss geknackt und eine Truhe voller Gold gefunden.',
};

export class Quests {
  private readonly game: Game;
  private readonly config: EventsConfig;
  private hunt: Hunt | null = null;
  private nextHuntId = 1;
  /** Wo die letzte Suche hinführte. */
  private lastLandmarkId = '';
  private huntIn: number;
  private offers: Offer[] = [];
  private readonly plans: Record<MarketKind, Plan | null> = { wanted: null, cheap: null };
  /** Sekunden bis zum nächsten Angebot, gezählt nur, solange ein Platz frei ist. */
  private readonly offerIn: Record<MarketKind, number>;
  private fleet: Fleet | null = null;
  private fleetIn: number;

  constructor(game: Game, config: Config) {
    this.game = game;
    this.config = config.events;
    this.huntIn = config.events.hunt.pauseSeconds;
    this.offerIn = { wanted: config.events.demand.pauseSeconds, cheap: config.events.bargain.pauseSeconds };
    this.fleetIn = config.events.fleet.firstAfterSeconds;
    const ts = game.world.tileSize;
    config.events.fleet.route.forEach(([x, y], index) => {
      if (x < 1 || y < 1 || x > game.world.width - 1 || y > game.world.height - 1 || game.world.isLandAt(x * ts, y * ts)) {
        throw new ConfigError(`events.json ("fleet"): Wegpunkt ${index + 1} muss im Wasser liegen, nicht direkt am Kartenrand.`);
      }
    });
  }

  // -------------------------------------------------------------------------
  // Ablauf
  // -------------------------------------------------------------------------

  step(dt: number): void {
    this.stepMarket(dt);
    this.stepHunt(dt);
    this.stepFleet(dt);
  }

  private changed(): void {
    this.game.emit({ type: 'quests' });
  }

  private random(low: number, high: number): number {
    return low + Math.floor(this.game.random() * (high - low + 1));
  }

  /** Beschreibt einen Ort auf See so, wie man es sich in der Taverne erzählt. */
  describePlace(x: number, y: number): string {
    let nearest: PortInfo | undefined;
    let best = Infinity;
    for (const port of this.game.ports) {
      const distance = Math.hypot(x - port.dock.x, y - port.dock.y);
      if (distance < best) {
        best = distance;
        nearest = port;
      }
    }
    if (!nearest) return 'irgendwo auf dem Meer';
    if (best < this.game.tradeRange * 2) return `vor ${nearest.name}`;
    const angle = Math.atan2(y - nearest.dock.y, x - nearest.dock.x);
    const index = ((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8;
    return `${DIRECTIONS[index] ?? 'in der Nähe'} von ${nearest.name}`;
  }

  // -------------------------------------------------------------------------
  // Gesuchte und billige Waren
  // -------------------------------------------------------------------------

  private offerConfig(kind: MarketKind): OfferConfig {
    return kind === 'wanted' ? this.config.demand : this.config.bargain;
  }

  /** Sekunden, bis das nächste Angebot dieser Sorte beginnt. Sind alle Plätze belegt, muss erst eins enden. */
  private nextOfferIn(kind: MarketKind): number {
    const running = this.offers.filter((offer) => offer.kind === kind);
    if (this.offerConfig(kind).most < 1) return Infinity;
    const free = running.length < this.offerConfig(kind).most ? 0 : Math.min(...running.map((offer) => offer.left));
    return free + this.offerIn[kind];
  }

  private stepMarket(dt: number): void {
    const before = this.offers.length;
    for (const offer of this.offers) offer.left -= dt;
    this.offers = this.offers.filter((offer) => offer.left > 0);
    if (this.offers.length !== before) this.changed();

    for (const kind of MARKET_KINDS) {
      const config = this.offerConfig(kind);
      // Eine Weile vorher steht fest, was kommt: So kann ein Gouverneur es schon verraten.
      if (!this.plans[kind] && this.nextOfferIn(kind) <= PLAN_SECONDS) this.plans[kind] = this.planOffer(kind);
      if (this.offers.filter((offer) => offer.kind === kind).length >= config.most) continue;
      this.offerIn[kind] -= dt;
      if (this.offerIn[kind] > 0) continue;
      this.offerIn[kind] = config.pauseSeconds;
      const plan = this.plans[kind];
      this.plans[kind] = null;
      if (!plan) continue;
      this.offers.push({ ...plan, left: config.seconds });
      this.changed();
    }
  }

  /** Sucht Hafen und Ware für das nächste Angebot aus. Je Hafen gibt es höchstens eins. */
  private planOffer(kind: MarketKind): Plan | null {
    const game = this.game;
    const other = this.plans[kind === 'wanted' ? 'cheap' : 'wanted'];
    for (let attempt = 0; attempt < 10; attempt++) {
      const port = game.ports[Math.floor(game.random() * game.ports.length)];
      if (!port) return null;
      if (other?.port === port || this.offers.some((offer) => offer.port === port)) continue;
      const goods = Object.keys(port.prices);
      const goodId = goods[Math.floor(game.random() * goods.length)];
      const base = goodId === undefined ? undefined : port.prices[goodId];
      if (goodId === undefined || !base) continue;
      // Es muss sich lohnen: Eine gesuchte Ware gibt es anderswo billiger, eine billige bringt anderswo mehr.
      const price = this.offerPrice(kind, base);
      const worth = game.ports.some((one) => {
        const there = one === port ? undefined : one.prices[goodId];
        return there !== undefined && (kind === 'wanted' ? there.buy < price.sell : there.sell > price.buy);
      });
      if (worth) return { kind, port, goodId };
    }
    return null;
  }

  private offerPrice(kind: MarketKind, base: PortPrice): PortPrice {
    if (kind === 'wanted') {
      const sell = Math.round(base.sell * this.config.demand.sellFactor);
      return { buy: Math.max(base.buy, sell), sell };
    }
    // Der Verkaufspreis zieht mit, damit niemand im selben Hafen kauft und teurer verkauft.
    const buy = Math.max(1, Math.round(base.buy * this.config.bargain.buyFactor));
    return { buy, sell: Math.min(base.sell, buy) };
  }

  /** Wird diese Ware in diesem Hafen gerade gesucht oder billig verkauft? */
  offerAt(port: PortInfo, goodId: string): MarketKind | null {
    return this.offers.find((offer) => offer.port === port && offer.goodId === goodId)?.kind ?? null;
  }

  /** Der Preis, der in diesem Hafen gerade für alle gilt. Was ein Kapitän zahlt, sagt diplomacy.priceFor. */
  priceAt(port: PortInfo, goodId: string): PortPrice | undefined {
    const price = Object.hasOwn(port.prices, goodId) ? port.prices[goodId] : undefined;
    const kind = this.offerAt(port, goodId);
    return price && kind ? this.offerPrice(kind, price) : price;
  }

  /**
   * Was ein Gouverneur einem geachteten Kapitän verrät: ein Kartenteil oder etwas, das bald passiert
   * und noch in keiner Taverne erzählt wird. null: Er weiß gerade nichts.
   */
  tellNews(player: Player, port: PortInfo, pieceChance: number): string | null {
    const game = this.game;
    const hunt = this.hunt;
    const loose = hunt ? hunt.pieces.findIndex((piece) => piece.where === 'pirate' || piece.where === 'tavern') : -1;
    if (hunt && loose >= 0 && game.random() < pieceChance) {
      this.givePieceTo(hunt, loose, player);
      const what = hunt.kind === 'treasure' ? 'einer Schatzkarte' : 'eines Hilferufs';
      game.emit({ type: 'toastAll', text: `${player.name} hat in ${port.name} ein Stück ${what} geschenkt bekommen!` });
      return `Dieses Stück ${what} haben meine Leute gefunden. Bei dir ist es in guten Händen.`;
    }
    const news: string[] = [];
    for (const kind of MARKET_KINDS) {
      const plan = this.plans[kind];
      const base = plan?.port.prices[plan.goodId];
      const good = game.goods.find((one) => one.id === plan?.goodId)?.name;
      if (!plan || !base || !good) continue;
      const price = this.offerPrice(kind, base);
      const when = inMinutes(this.nextOfferIn(kind));
      news.push(
        kind === 'wanted'
          ? `${when} sucht ${plan.port.name} dringend ${good} und zahlt ${price.sell} Gold je Stück. Besorg dir schon welche!`
          : `${when} verkauft ${plan.port.name} ${good} besonders billig, für ${price.buy} Gold je Stück. Sei zuerst da!`,
      );
    }
    const start = this.config.fleet.route[0];
    if (!this.fleet && start && this.fleetIn > 0 && this.fleetIn <= FLEET_NEWS_SECONDS) {
      const ts = game.world.tileSize;
      news.push(`${inMinutes(this.fleetIn)} sticht die Schatzflotte in See, ${this.describePlace(start[0] * ts, start[1] * ts)}. Ruf die anderen zusammen!`);
    }
    return news[Math.floor(game.random() * news.length)] ?? null;
  }

  /** Was ein Kartenteil diesen Kapitän in der Taverne dieses Hafens kostet. */
  private piecePriceFor(player: Player, port: PortInfo): number {
    return this.game.diplomacy.respected(port.flag, player) ? this.friendPiecePrice() : this.config.hunt.piecePrice;
  }

  private friendPiecePrice(): number {
    return Math.round(this.config.hunt.piecePrice * this.game.diplomacy.respect.pieceFactor);
  }

  // -------------------------------------------------------------------------
  // Schatzkarte
  // -------------------------------------------------------------------------

  private stepHunt(dt: number): void {
    const game = this.game;
    const hunt = this.hunt;
    if (!hunt) {
      this.huntIn -= dt;
      if (this.huntIn <= 0) this.startHunt();
      return;
    }

    for (const [index, piece] of hunt.pieces.entries()) {
      if (piece.where === 'bottle') {
        // Wer nah genug heranfährt, fischt die Flaschenpost aus dem Wasser.
        const range = this.config.hunt.bottleRange;
        const finder = game
          .onlinePlayers()
          .find((p) => p.sunkFor <= 0 && Math.hypot(p.x - piece.x, p.y - piece.y) <= range);
        if (finder) {
          this.givePieceTo(hunt, index, finder);
          game.emit({ type: 'toastAll', text: `${finder.name} hat eine Flaschenpost gefunden. Darin steckt ein Stück einer Schatzkarte!` });
        }
      } else if (piece.where === 'player') {
        const holder = game.getPlayer(piece.holderId);
        if (holder?.online) {
          piece.awayFor = 0;
          continue;
        }
        // Der Besitzer ist nicht mehr im Spiel: Nach einer Weile treibt das Teil wieder im Meer.
        piece.awayFor += dt;
        if (!holder || piece.awayFor >= this.config.hunt.holderAwaySeconds) {
          this.toBottle(piece);
          this.changed();
        }
      }
    }
  }

  private toBottle(piece: Piece): void {
    const game = this.game;
    const players = game.onlinePlayers();
    const calm = (p: Point): boolean =>
      !game.inBasin(p) && players.every((q) => Math.hypot(p.x - q.x, p.y - q.y) > 600);
    // Nicht irgendwo im leeren Meer, sondern in Gewässern, die jemand befährt: in Reichweite eines Hafens.
    const travelled = (p: Point): boolean => game.ports.some((port) => Math.hypot(p.x - port.dock.x, p.y - port.dock.y) < BOTTLE_PORT_DISTANCE);
    const place =
      game.nav.randomOpenWater(game.random, (p) => calm(p) && travelled(p)) ??
      game.nav.randomOpenWater(game.random, calm) ??
      game.nav.randomOpenWater(game.random) ?? { x: game.world.pixelWidth / 2, y: game.world.pixelHeight / 2 };
    piece.where = 'bottle';
    piece.x = Math.round(place.x);
    piece.y = Math.round(place.y);
    piece.holderId = 0;
    piece.awayFor = 0;
    piece.portId = '';
  }

  /** Beginnt eine neue Suche: Der Server wählt den Ort und verteilt die drei Teile. */
  private startHunt(): void {
    const game = this.game;
    // Nie zweimal hintereinander derselbe Ort, sonst weiß ihn jeder schon.
    const all = game.world.landmarks;
    const landmarks = all.length > 1 ? all.filter((one) => one.id !== this.lastLandmarkId) : all;
    const landmark = landmarks[Math.floor(game.random() * landmarks.length)];
    if (!landmark) {
      // Karte ohne Schatzorte: Dann gibt es keine Suche.
      this.huntIn = Infinity;
      return;
    }
    const roll = game.random();
    const kind: HuntKind = game.random() < this.familyChance() ? 'family' : 'treasure';
    const piece = (): Piece => ({ where: 'pirate', x: 0, y: 0, portId: '', holderId: 0, awayFor: 0, contributors: new Set() });
    const pieces = Array.from({ length: MAP_PIECES }, piece);

    // Ein Teil treibt als Flaschenpost im Meer, eins liegt in einer Taverne,
    // eins hat ein Pirat an Bord. Ohne Piraten treibt auch das im Meer.
    const [first, second, third] = pieces;
    if (first) this.toBottle(first);
    const port = game.ports[Math.floor(game.random() * game.ports.length)];
    if (second) {
      if (port) {
        second.where = 'tavern';
        second.portId = port.id;
      } else {
        this.toBottle(second);
      }
    }
    if (third && !game.npcs.list.some((npc) => npc.kind === 'pirate' && !npc.fleet)) this.toBottle(third);

    this.lastLandmarkId = landmark.id;
    this.hunt = { id: this.nextHuntId++, kind, landmarkId: landmark.id, roll, pieces };
    game.dirty = true;
    game.emit({
      type: 'toastAll',
      text:
        kind === 'treasure'
          ? 'In den Tavernen erzählt man von einer zerrissenen Schatzkarte. Drei Teile sind im Umlauf!'
          : 'In den Tavernen erzählt man von einem Hilferuf in drei Teilen. Jemand ist gestrandet!',
    });
    this.changed();
  }

  private givePieceTo(hunt: Hunt, index: number, player: Player): void {
    const piece = hunt.pieces[index];
    if (!piece) return;
    piece.where = 'player';
    piece.holderId = player.id;
    piece.awayFor = 0;
    piece.portId = '';
    piece.contributors.add(player.id);
    this.game.dirty = true;
    this.game.emit({ type: 'you', playerId: player.id });
    this.changed();
  }

  private holds(hunt: Hunt, player: Player): number[] {
    return hunt.pieces.flatMap((piece, index) => (piece.where === 'player' && piece.holderId === player.id ? [index] : []));
  }

  private active(player: Player): boolean {
    return player.online && player.sunkFor <= 0;
  }

  /** Ein versenktes Schiff: Piraten können ein Kartenteil an Bord haben, die Galeone ist das Ende der Schatzflotte. */
  onNpcSunk(npc: Npc, sharers: Player[], last: Player | undefined): void {
    const game = this.game;
    if (this.fleet && npc === this.fleet.galleon) {
      const names = listNames(sharers.map((p) => p.name));
      game.emit({
        type: 'toastAll',
        text: names
          ? `Die Schatzgaleone ist versenkt! ${names} ${sharers.length > 1 ? 'teilen sich' : 'bekommt'} die Beute.`
          : 'Die Schatzgaleone ist gesunken.',
      });
      this.fleet.leaveIn = FLEET_LEAVE_SECONDS;
      this.changed();
      return;
    }
    const hunt = this.hunt;
    if (!hunt || npc.kind !== 'pirate' || !last) return;
    const index = hunt.pieces.findIndex((piece) => piece.where === 'pirate');
    if (index < 0) return;
    this.givePieceTo(hunt, index, last);
    game.emit({ type: 'toastAll', text: `${last.name} hat bei einem Piraten ein Stück einer Schatzkarte erbeutet!` });
  }

  /** Das Kartenteil kaufen, das die Taverne dieses Hafens anbietet. */
  buyPiece(player: Player): QuestResult {
    if (!this.active(player)) return { ok: false, problem: 'offline' };
    const hunt = this.hunt;
    if (!hunt) return { ok: false, problem: 'noHunt' };
    const port = this.game.economy.portAt(player);
    if (!port) return { ok: false, problem: 'port' };
    const index = hunt.pieces.findIndex((piece) => piece.where === 'tavern' && piece.portId === port.id);
    if (index < 0) return { ok: false, problem: 'notForSale' };
    const price = this.piecePriceFor(player, port);
    if (player.gold < price) return { ok: false, problem: 'gold' };
    player.gold -= price;
    this.givePieceTo(hunt, index, player);
    this.game.emit({ type: 'toastAll', text: `${player.name} hat in ${port.name} ein Stück der Schatzkarte gekauft.` });
    return { ok: true };
  }

  /** Ein eigenes Kartenteil dem Wirt verkaufen. Er bietet es dann anderen an. */
  sellPiece(player: Player, index: number): QuestResult {
    if (!this.active(player)) return { ok: false, problem: 'offline' };
    const hunt = this.hunt;
    if (!hunt) return { ok: false, problem: 'noHunt' };
    const port = this.game.economy.portAt(player);
    if (!port) return { ok: false, problem: 'port' };
    const piece = hunt.pieces[index];
    if (!piece || piece.where !== 'player' || piece.holderId !== player.id) return { ok: false, problem: 'notYours' };
    piece.where = 'tavern';
    piece.portId = port.id;
    piece.holderId = 0;
    // Wer verkauft, hat seinen Lohn schon bekommen und teilt später nicht mit.
    piece.contributors.delete(player.id);
    player.gold += this.config.hunt.pieceSellPrice;
    this.game.dirty = true;
    this.game.emit({ type: 'you', playerId: player.id });
    this.changed();
    return { ok: true };
  }

  /** Ein eigenes Kartenteil einem Kapitän in der Nähe geben. */
  givePiece(player: Player, index: number, toId: number): QuestResult {
    if (!this.active(player)) return { ok: false, problem: 'offline' };
    const hunt = this.hunt;
    if (!hunt) return { ok: false, problem: 'noHunt' };
    const piece = hunt.pieces[index];
    if (!piece || piece.where !== 'player' || piece.holderId !== player.id) return { ok: false, problem: 'notYours' };
    const other = this.game.getPlayer(toId);
    if (!other || other === player || !this.active(other)) return { ok: false, problem: 'unknown' };
    if (Math.hypot(other.x - player.x, other.y - player.y) > this.config.hunt.giveRange) return { ok: false, problem: 'far' };
    this.givePieceTo(hunt, index, other);
    this.game.emit({ type: 'you', playerId: player.id });
    this.game.emit({ type: 'toast', playerId: other.id, text: `${player.name} hat dir ein Stück der Schatzkarte gegeben.` });
    this.game.emit({ type: 'toast', playerId: player.id, text: `Du hast ${other.name} ein Stück der Schatzkarte gegeben. Dein Anteil bleibt dir.` });
    return { ok: true };
  }

  /**
   * Wie wahrscheinlich die nächste Karte ein Hilferuf ist. Je mehr Verwandte fehlen, desto öfter:
   * Am Anfang füllt sich der Stammbaum schnell, für die letzten braucht es Ausdauer.
   * Die Karte ist für alle gemeinsam. Es zählt deshalb der Kapitän, dem unter den gerade Spielenden
   * am meisten fehlt. So bremst ein fast fertiger Kapitän die anderen nicht.
   * Fehlt den Spielenden niemand mehr, zählen die Kapitäne, die gerade nicht da sind.
   */
  private familyChance(): number {
    const game = this.game;
    const most = (players: Player[]): number => Math.max(0, ...players.map((one) => game.missingRelatives(one).length));
    const missing = most(game.onlinePlayers()) || most(game.allPlayers());
    if (missing === 0) return 0;
    const chances = this.config.hunt.familyChances;
    return chances[Math.min(missing, chances.length) - 1] ?? 0;
  }

  /**
   * Wer am Ort eines Hilferufs wartet. Zuerst kommt der Kapitän dran, der ankommt.
   * Hat er schon alle, ist es ein Verwandter eines Helfers an dieser Karte, sonst eines anderen Kapitäns.
   * null: Niemandem fehlt mehr jemand.
   */
  private chooseRelative(hunt: Hunt, digger: Player, sharers: Player[]): { owner: Player; relative: Relative } | null {
    const game = this.game;
    const helpers = sharers.filter((one) => one.id !== digger.id);
    const rest = game.allPlayers().filter((one) => one.id !== digger.id && !helpers.includes(one));
    for (const owner of [digger, ...helpers, ...rest]) {
      const missing = game.missingRelatives(owner);
      const relative = missing[Math.min(missing.length - 1, Math.floor(hunt.roll * missing.length))];
      if (relative) return { owner, relative };
    }
    return null;
  }

  /**
   * Welches Rätsel an einem Ort wartet. Wer gerettet werden will, ist nie vergraben (Wunsch des Projektinhabers):
   * In Höhlen und Tempeln hat er sich verlaufen, überall sonst klemmt das Schloss seiner Hütte.
   */
  private puzzleAt(hunt: Hunt, landmark: LandmarkData): Pick<TreasureSpot, 'puzzle' | 'look'> {
    if (hunt.kind === 'family' && landmark.puzzle !== 'maze') return { puzzle: 'lock', look: 'huette' };
    return { puzzle: landmark.puzzle, look: landmark.look };
  }

  /** Alle, die ein Teil beigesteuert haben, und wer am Ort wartet. */
  private partyFor(hunt: Hunt, player: Player): { helpers: Set<number>; sharers: Player[]; found: { owner: Player; relative: Relative } | null } {
    const helpers = new Set<number>([player.id]);
    for (const piece of hunt.pieces) for (const id of piece.contributors) helpers.add(id);
    const sharers = [...helpers].map((id) => this.game.getPlayer(id)).filter((p): p is Player => p !== undefined);
    // Wer wartet hier, und zu wessen Familie gehört er? Fehlt niemandem mehr jemand, liegt hier ein Schatz.
    return { helpers, sharers, found: hunt.kind === 'family' ? this.chooseRelative(hunt, player, sharers) : null };
  }

  /** Darf dieser Kapitän hier ans Rätsel? Mit der ganzen Karte und nah genug am richtigen Ort. */
  treasureFor(player: Player): { ok: true; spot: TreasureSpot; hunt: Hunt; landmark: World['landmarks'][number] } | { ok: false; problem: QuestProblem } {
    if (!this.active(player)) return { ok: false, problem: 'offline' };
    const hunt = this.hunt;
    if (!hunt) return { ok: false, problem: 'noHunt' };
    if (this.holds(hunt, player).length < hunt.pieces.length) return { ok: false, problem: 'incomplete' };
    const game = this.game;
    const landmark = game.world.landmarks.find((l) => l.id === hunt.landmarkId);
    if (!landmark) return { ok: false, problem: 'wrongPlace' };
    if (Math.hypot(player.x - landmark.px, player.y - landmark.py) > this.config.hunt.digRange) {
      return { ok: false, problem: 'wrongPlace' };
    }
    const relative = this.partyFor(hunt, player).found?.relative.id ?? '';
    return { ok: true, spot: { huntId: hunt.id, name: landmark.name, relative, ...this.puzzleAt(hunt, landmark) }, hunt, landmark };
  }

  /** Das Rätsel ist gelöst (puzzles.ts): Der Schatz wird geteilt. bonus ist das Gold aus den Extra-Münzen. */
  dig(player: Player, bonus = 0): QuestResult {
    const treasure = this.treasureFor(player);
    if (!treasure.ok) return treasure;
    const { hunt, landmark, spot } = treasure;
    const game = this.game;

    // Piratenehre: Alle, die ein Teil beigesteuert haben, bekommen gleich viel.
    const { helpers, sharers, found } = this.partyFor(hunt, player);
    const family = found !== null;
    const [low, high] = family ? this.config.hunt.familyGold : this.config.hunt.treasureGold;
    const gold = this.random(low, high) + bonus;
    const names = listNames(sharers.map((p) => p.name));
    const extra = bonus > 0 ? `, davon ${bonus} extra fürs Rätsel` : '';
    const each = sharers.length > 1 ? `${names} bekommen je ${gold} Gold${extra}.` : `${names} bekommt ${gold} Gold${extra}.`;

    let picture: ScenePicture = 'schatzsuche';
    let title = 'Schatz gefunden!';
    let say: Say | undefined;
    let text =
      `${landmark.name}, ${landmark.island}: ${player.name} ${FOUND_TEXT[spot.puzzle]} ` +
      `Piratenehre: Wer ein Kartenteil beigesteuert hat, teilt mit. ${each}`;
    if (found) {
      const { owner, relative } = found;
      const benefit = game.benefitText(relative);
      // Jeder Verwandte hat sein eigenes Bild. Für einen, der neu in den Daten steht, gibt es die beiden allgemeinen.
      const own = SCENE_PICTURES.find((one) => one === `gefunden_${relative.id}`);
      picture = own ?? (relative.female ? 'verwandte_frau' : 'verwandter_mann');
      title = `${relative.name} gefunden!`;
      const lost = relative.female ? `die verschollene ${relative.name}` : `der verschollene ${relative.name}`;
      text =
        `${landmark.name}, ${landmark.island}: Hier wartete ${lost} von ${owner.name} schon lange auf Rettung. ` +
        `${relative.name}, ${relative.role}, wohnt jetzt in der Bucht von ${owner.name}: ${benefit}. ` +
        `Zum Dank gibt es Gold für alle, die geholfen haben. ${each}`;
      game.addRelative(owner, relative);
      say = { who: relative.id, kind: 'gefunden', turn: game.chronicle.relatives };
      // Wer nicht dabei war, erfährt es trotzdem gleich.
      if (!helpers.has(owner.id) && owner.online) {
        const whose = relative.female ? `deine ${relative.name}` : `deinen ${relative.name}`;
        const lives = relative.female ? 'Sie' : 'Er';
        game.emit({ type: 'toast', playerId: owner.id, text: `${names} ${sharers.length > 1 ? 'haben' : 'hat'} ${whose} gefunden! ${lives} wohnt jetzt in deiner Bucht: ${benefit}.`, say: { ...say, kind: 'bucht' } });
      }
    }

    game.emit({ type: 'fx', kind: 'dig', x: Math.round(landmark.px), y: Math.round(landmark.py) });
    if (family) game.chronicle.relatives++;
    else game.chronicle.treasures++;
    for (const sharer of sharers) {
      sharer.gold += gold;
      sharer.deeds.loot += gold;
      if (family) sharer.deeds.relatives++;
      else sharer.deeds.treasures++;
      // Solange die Szene läuft, ist das Schiff geschützt.
      if (sharer.online) sharer.protectedFor = Math.max(sharer.protectedFor, game.combat.protectSeconds);
      game.emit({ type: 'scene', playerId: sharer.id, picture, title, text, say });
    }
    const have = sharers.length > 1 ? 'haben' : 'hat';
    const others = found ? `${names} ${have} jemanden aus der Familie von ${found.owner.name} gerettet!` : `${names} ${have} einen Schatz gefunden!`;
    for (const other of game.onlinePlayers()) {
      if (!helpers.has(other.id) && other.id !== found?.owner.id) game.emit({ type: 'toast', playerId: other.id, text: others });
    }

    this.hunt = null;
    this.huntIn = this.config.hunt.pauseSeconds;
    game.dirty = true;
    game.emit({ type: 'ranking' });
    // Die Karte ist verbraucht: Bei allen verschwinden Hinweise und Ziel.
    for (const p of game.onlinePlayers()) game.emit({ type: 'you', playerId: p.id });
    this.changed();
    return { ok: true };
  }

  /** Die eigenen Kartenteile mit ihren Hinweisen. Das Ziel gibt es erst mit der ganzen Karte. */
  mapState(player: Player): MapState {
    const hunt = this.hunt;
    const hints = Array.from({ length: MAP_PIECES }, () => '');
    if (!hunt) return { hints, target: null };
    const landmark = this.game.world.landmarks.find((l) => l.id === hunt.landmarkId);
    if (!landmark) return { hints, target: null };
    const family = hunt.kind === 'family';
    const texts = [
      family ? `Jemand wartet ${landmark.island} auf Rettung.` : `Der Schatz liegt ${landmark.island}.`,
      `Sucht ${landmark.coast}.`,
      family ? `Haltet Ausschau nach diesem Ort: ${landmark.name}.` : landmark.hint,
    ];
    const mine = this.holds(hunt, player);
    for (const index of mine) hints[index] = texts[index] ?? '';
    const target = mine.length === hunt.pieces.length ? { x: landmark.px, y: landmark.py, name: landmark.name, puzzle: this.puzzleAt(hunt, landmark).puzzle } : null;
    return { hints, target };
  }

  // -------------------------------------------------------------------------
  // Schatzflotte
  // -------------------------------------------------------------------------

  private stepFleet(dt: number): void {
    const game = this.game;
    const fleet = this.fleet;
    if (!fleet) {
      this.fleetIn -= dt;
      if (this.fleetIn <= 0) this.startFleet();
      return;
    }

    const ships = game.npcs.list.filter((npc) => npc.fleet?.group === 'fleet');
    const galleon = fleet.galleon;
    if (galleon.alive) {
      if (galleon.fleet?.arrived) {
        game.emit({ type: 'toastAll', text: 'Die Schatzflotte ist entkommen und segelt heim nach Spanien.' });
        this.endFleet();
        return;
      }
      fleet.reportIn -= dt;
      if (fleet.reportIn <= 0) {
        fleet.reportIn = FLEET_REPORT_SECONDS;
        this.changed();
      }
      return;
    }
    // Die Galeone ist versenkt: Das Geleit fährt den Weg zu Ende und verschwindet.
    fleet.leaveIn -= dt;
    const underway = ships.some((npc) => npc.alive && !npc.fleet?.arrived);
    if (!underway || fleet.leaveIn <= 0) this.endFleet();
  }

  private endFleet(): void {
    this.game.npcs.removeFleetShips('fleet');
    this.fleet = null;
    this.fleetIn = this.config.fleet.everySeconds;
    this.changed();
  }

  /** Lässt die Schatzflotte losfahren. Ihre Stärke hängt davon ab, wie viele gerade mitspielen. */
  private startFleet(): void {
    const game = this.game;
    const config = this.config.fleet;
    const players = game.onlinePlayers().length;
    if (players < 1) {
      // Niemand da: später noch einmal nachsehen.
      this.fleetIn = 30;
      return;
    }
    const ts = game.world.tileSize;
    const route = config.route.map(([x, y, rest]) => ({ x: x * ts, y: y * ts, rest }));
    const start = route[0];
    const second = route[1];
    if (!start || !second) return;
    const heading = Math.atan2(second.y - start.y, second.x - start.x);

    const [goldLow, goldHigh] = config.lootGoldPerPlayer;
    const galleonDef: NpcDef = {
      name: config.galleonName,
      behavior: 'merchant',
      ship: config.galleonShip,
      count: 0,
      sightRange: 0,
      respawnSeconds: 1,
      // Mehr Spieler, mehr Gold: So bleibt für jeden gleich viel.
      lootGold: [goldLow * players, goldHigh * players],
      lootCargo: config.lootCargo,
    };
    const escortDef: NpcDef = {
      name: config.escortName,
      behavior: 'patrol',
      ship: config.escortShip,
      count: 0,
      sightRange: config.sightRange,
      respawnSeconds: 1,
      lootGold: config.escortLootGold,
      lootCargo: [0, 0],
    };

    const galleon = game.npcs.addFleetShip({
      def: galleonDef,
      name: config.galleonName,
      nation: config.nation,
      hullFactor: 1 + config.hullPerExtraPlayer * (players - 1),
      place: start,
      heading,
      fleet: { group: 'fleet', role: 'leader', leader: null, route: route.slice(1), arrived: false, slot: 0 },
    });
    const escorts = Math.min(config.maxEscorts, players);
    for (let slot = 0; slot < escorts; slot++) {
      const side = slot % 2 === 0 ? 1 : -1;
      const back = heading + side * 2.3;
      const distance = 150 + 70 * Math.floor(slot / 2);
      game.npcs.addFleetShip({
        def: escortDef,
        name: config.escortName,
        nation: config.nation,
        hullFactor: 1,
        place: { x: start.x + Math.cos(back) * distance, y: start.y + Math.sin(back) * distance },
        heading,
        fleet: { group: 'fleet', role: 'escort', leader: galleon, route: route.slice(1).map((point) => ({ ...point, rest: 0 })), arrived: false, slot },
      });
    }

    this.fleet = { galleon, leaveIn: FLEET_LEAVE_SECONDS, reportIn: FLEET_REPORT_SECONDS };
    const alone = players > 1 ? 'Gemeinsam könnt ihr sie stellen.' : 'Allein ist sie ein harter Brocken.';
    const where = this.describePlace(galleon.x, galleon.y);
    game.emit({ type: 'toastAll', text: `Schatzflotte gesichtet, ${where}!` });
    // Ein gemeinsames Ereignis: Alle sehen das Bild gleichzeitig und sind so lange geschützt.
    for (const player of game.onlinePlayers()) {
      player.protectedFor = Math.max(player.protectedFor, game.combat.protectSeconds);
      game.emit({
        type: 'scene',
        playerId: player.id,
        picture: 'schatzflotte',
        title: 'Schatzflotte gesichtet!',
        text:
          `Eine Galeone voller Gold segelt mit ihrem Geleit unter spanischer Flagge durch die Karibik. Zuletzt wurde sie ${where} gesehen. ` +
          `Auf der Seekarte ist sie der goldene Punkt. ${alone} Die Beute wird unter allen geteilt, die treffen.`,
      });
    }
    this.changed();
  }

  // -------------------------------------------------------------------------
  // Meldungen an die Clients
  // -------------------------------------------------------------------------

  /** Was alle wissen dürfen. Der Schatzort gehört nicht dazu. */
  info(): QuestsInfo {
    const game = this.game;
    const hunt = this.hunt;
    const rumours: string[] = [];
    const relief = this.game.contracts.reliefInfo();
    if (relief) {
      const town = this.game.ports.find((port) => port.id === relief.portId)?.name ?? '';
      const good = this.game.goods.find((one) => one.id === relief.goodId)?.name ?? '';
      rumours.push(`${town} wurde von einem Sturm getroffen. Die Stadt braucht noch ${relief.need - relief.have} ${good}.`);
    }

    rumours.push(...this.game.rescues.rumours());

    const market: MarketOffer[] = [];
    for (const { kind, port, goodId } of this.offers) {
      const price = this.priceAt(port, goodId);
      const good = game.goods.find((g) => g.id === goodId);
      if (!price || !good) continue;
      market.push({ kind, portId: port.id, goodId, buy: price.buy, sell: price.sell });
      rumours.push(
        kind === 'wanted'
          ? `${port.name} sucht dringend ${good.name}. Dort zahlt man jetzt ${price.sell} Gold je Stück.`
          : `${port.name} verkauft gerade ${good.name} besonders billig, für ${price.buy} Gold je Stück.`,
      );
    }

    const fleet = this.fleet?.galleon.alive ? this.fleet : null;
    if (fleet) {
      rumours.push(`Eine Schatzflotte mit Geleit ist unterwegs. Zuletzt wurde sie ${this.describePlace(fleet.galleon.x, fleet.galleon.y)} gesehen.`);
    }

    const pieces: PieceInfo[] = [];
    if (hunt) {
      const what = hunt.kind === 'treasure' ? 'einer Schatzkarte' : 'eines Hilferufs';
      for (const piece of hunt.pieces) {
        if (piece.where === 'bottle') {
          pieces.push({ where: 'bottle', x: piece.x, y: piece.y });
          rumours.push(`Fischer haben eine Flaschenpost treiben sehen, ${this.describePlace(piece.x, piece.y)}.`);
        } else if (piece.where === 'tavern') {
          const port = game.ports.find((p) => p.id === piece.portId);
          pieces.push({ where: 'tavern', portId: piece.portId });
          rumours.push(`Der Wirt in ${port?.name ?? 'einem Hafen'} verkauft ein Stück ${what}.`);
        } else if (piece.where === 'player') {
          const holder = game.getPlayer(piece.holderId);
          pieces.push({ where: 'player', holderId: piece.holderId, holderName: holder?.name ?? '?' });
        } else {
          pieces.push({ where: 'pirate' });
          rumours.push(`Ein Pirat soll ein Stück ${what} an Bord haben.`);
        }
      }
    }

    return {
      hunt: hunt ? { id: hunt.id, kind: hunt.kind, pieces } : null,
      piecePrice: this.config.hunt.piecePrice,
      pieceSellPrice: this.config.hunt.pieceSellPrice,
      giveRange: this.config.hunt.giveRange,
      digRange: this.config.hunt.digRange,
      friendPiecePrice: this.friendPiecePrice(),
      market,
      fleet: fleet ? { galleonId: fleet.galleon.id } : null,
      rumours,
      relief: this.game.contracts.reliefInfo(),
      race: this.game.contracts.raceInfo(),
    };
  }

  // -------------------------------------------------------------------------
  // Speichern und Laden
  // -------------------------------------------------------------------------

  exportState(): SavedQuests {
    const hunt = this.hunt;
    return {
      nextHuntId: this.nextHuntId,
      hunt: hunt
        ? {
            id: hunt.id,
            kind: hunt.kind,
            landmarkId: hunt.landmarkId,
            roll: hunt.roll,
            pieces: hunt.pieces.map((piece) => ({
              where: piece.where,
              x: piece.x,
              y: piece.y,
              portId: piece.portId,
              holderId: piece.holderId,
              contributors: [...piece.contributors],
            })),
          }
        : null,
    };
  }

  /** Übernimmt eine gespeicherte Suche. Passt etwas nicht, beginnt einfach eine neue. */
  importState(raw: unknown): void {
    if (typeof raw !== 'object' || raw === null) return;
    const data = raw as { nextHuntId?: unknown; hunt?: unknown };
    const whole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
    if (whole(data.nextHuntId) && data.nextHuntId >= 1) this.nextHuntId = data.nextHuntId;
    if (typeof data.hunt !== 'object' || data.hunt === null) return;
    const saved = data.hunt as Record<string, unknown>;
    const game = this.game;
    const landmark = game.world.landmarks.find((l) => l.id === saved.landmarkId);
    if (!landmark || !Array.isArray(saved.pieces) || saved.pieces.length !== MAP_PIECES) return;
    this.lastLandmarkId = landmark.id;

    const pieces: Piece[] = [];
    for (const entry of saved.pieces as Record<string, unknown>[]) {
      if (typeof entry !== 'object' || entry === null) return;
      const piece: Piece = { where: 'bottle', x: 0, y: 0, portId: '', holderId: 0, awayFor: 0, contributors: new Set() };
      if (Array.isArray(entry.contributors)) {
        for (const id of entry.contributors) if (whole(id) && game.getPlayer(id)) piece.contributors.add(id);
      }
      const port = game.ports.find((p) => p.id === entry.portId);
      if (entry.where === 'player' && whole(entry.holderId) && game.getPlayer(entry.holderId)) {
        piece.where = 'player';
        piece.holderId = entry.holderId;
      } else if (entry.where === 'tavern' && port) {
        piece.where = 'tavern';
        piece.portId = port.id;
      } else if (entry.where === 'pirate') {
        piece.where = 'pirate';
      } else if (
        entry.where === 'bottle' &&
        typeof entry.x === 'number' &&
        typeof entry.y === 'number' &&
        Number.isFinite(entry.x) &&
        Number.isFinite(entry.y) &&
        entry.x > 0 &&
        entry.y > 0 &&
        entry.x < game.world.pixelWidth &&
        entry.y < game.world.pixelHeight &&
        !game.world.isLandAt(entry.x, entry.y)
      ) {
        piece.x = entry.x;
        piece.y = entry.y;
      } else {
        this.toBottle(piece);
      }
      pieces.push(piece);
    }
    this.hunt = {
      id: whole(saved.id) ? saved.id : this.nextHuntId++,
      kind: saved.kind === 'family' ? 'family' : 'treasure',
      landmarkId: landmark.id,
      // Ältere Spielstände kennen das Los noch nicht.
      roll: typeof saved.roll === 'number' && saved.roll >= 0 && saved.roll < 1 ? saved.roll : 0,
      pieces,
    };
  }
}
