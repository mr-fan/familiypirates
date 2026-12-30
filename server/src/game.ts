// Spielregeln und Simulation. Läuft ohne Phaser und ohne Netzwerk,
// damit sich alles hier direkt testen lässt.

import { randomBytes } from 'node:crypto';
import {
  EXAM_TASKS,
  PLAYER_LOOKS,
  SETTING_KEYS,
  SHIP_NAME_MAX_LENGTH,
  nameKey,
  sanitizeName,
  type BallState,
  type CampaignLength,
  type CaptainStats,
  type CrewStats,
  type Difficulty,
  type DuelInfo,
  type PuzzleInfo,
  type CardTable,
  type ErrorCode,
  type ExamInfo,
  type ExamTask,
  type FireSide,
  type FxMsg,
  type GameSettings,
  type GoodInfo,
  type Nation,
  type PortInfo,
  type RankEntry,
  type RelativeInfo,
  type Rudder,
  type Sails,
  type ScenePicture,
  type SettingKey,
  type ShipInfo,
  type ShipKind,
  type ShipState,
  type SignalKind,
  type TradeAction,
  type YouState,
  type Say,
} from '../../shared/protocol.ts';
import { firstFlag, flagCode, parseFlag } from '../../shared/flag.ts';
import { Boarding } from './boarding.ts';
import { Puzzles } from './puzzles.ts';
import { CardTables } from './cards.ts';
import { Boss, type SavedBoss } from './boss.ts';
import type { CombatConfig, Config, FameConfig, Relative, ShipType } from './config.ts';
import { Diplomacy, emptyReputation } from './diplomacy.ts';
import { Economy, type SavedIsland } from './economy.ts';
import { Nav } from './nav.ts';
import { NpcDirector, type Npc } from './npc.ts';
import { OwnSayings, type SayingResult } from './ownSayings.ts';
import { buildPorts } from './ports.ts';
import { Quests, type SavedQuests } from './quests.ts';
import { SeaEvents } from './seaEvents.ts';
import { Contracts, type Contract, type SavedContracts } from './contracts.ts';
import { Rescues, type Rescue } from './rescues.ts';
import { Encounters } from './encounters.ts';
import { MAX_ROUND, cleanSettings, levelOf } from './settings.ts';
import { Wind, normalizeAngle } from './wind.ts';
import { World } from './world.ts';

/** So viele abgemeldete Kapitäne merkt sich der Server höchstens. */
const MAX_REMEMBERED_PLAYERS = 64;
/** Abstand der Kanonen einer Breitseite entlang des Rumpfs (Pixel). */
const CANNON_SPACING = 16;

/** Taten eines Kapitäns, aus denen sich sein Ruhm ergibt. */
export interface Deeds {
  /** Gold aus Beute: versenkte Schiffe und gehobene Schätze. */
  loot: number;
  pirates: number;
  treasures: number;
  relatives: number;
  galleons: number;
  /** Wie oft der Kapitän geholfen hat, den bösen Piraten zu versenken. */
  boss: number;
}

/** Eine Flagge aus einem Spielstand, oder null, wenn sie nicht zu lesen ist. */
function cleanFlag(raw: unknown): string | null {
  const flag = parseFlag(raw);
  return flag ? flagCode(flag) : null;
}

export function emptyDeeds(): Deeds {
  return { loot: 0, pirates: 0, treasures: 0, relatives: 0, galleons: 0, boss: 0 };
}

/** Was ein Kapitän sonst noch erlebt hat. Nur für die Statistik, bringt keinen Ruhm. */
export interface Tally {
  /** Zeit an Bord in Sekunden und gesegelte Strecke in Pixeln. */
  seconds: number;
  distance: number;
  shots: number;
  hits: number;
  /** Versenkte Handelsschiffe und Patrouillen. */
  merchants: number;
  patrols: number;
  /** Wie oft das eigene Schiff versenkt wurde und wie oft es auf Grund lief. */
  sunk: number;
  grounded: number;
  /** Gewinn aus dem Handel: Erlös minus das, was die Ware im Einkauf gekostet hat. */
  tradeProfit: number;
  bestDeal: number;
  bestDealText: string;
  /** Erfüllte Aufträge, gewonnene Wettfahrten, gerettete Schiffbrüchige und beobachtete Wale. */
  contracts: number;
  races: number;
  castaways: number;
  whales: number;
  /** Gewonnene Fechtkämpfe beim Entern. */
  duels: number;
}

export function emptyTally(): Tally {
  return { seconds: 0, distance: 0, shots: 0, hits: 0, merchants: 0, patrols: 0, sunk: 0, grounded: 0, tradeProfit: 0, bestDeal: 0, bestDealText: '', contracts: 0, races: 0, castaways: 0, whales: 0, duels: 0 };
}

/** Was die Piratenbande zusammen erlebt hat. */
export interface Chronicle {
  /** Spielzeit: Sekunden, in denen mindestens ein Kapitän an Bord war. */
  seconds: number;
  treasures: number;
  relatives: number;
  galleons: number;
  raidsRepelled: number;
  raidsSuffered: number;
  /** Wie oft der böse Pirat endgültig besiegt wurde. */
  victories: number;
}

export function emptyChronicle(): Chronicle {
  return { seconds: 0, treasures: 0, relatives: 0, galleons: 0, raidsRepelled: 0, raidsSuffered: 0, victories: 0 };
}

/**
 * Bis Etappe 6 zeigte die Karte nur Jamaika, Ostkuba und Hispaniola. Spielstände
 * aus dieser Zeit nennen ihren Ausschnitt noch nicht: Für sie gilt dieser.
 */
const FIRST_REGION = { west: -80, north: 22 };

/** Wie die Aufgaben der Kapitänsprüfung in Meldungen heißen. */
const EXAM_NAMES: Record<ExamTask, string> = {
  sea: 'Stich in See',
  buy: 'Kaufe eine Ware',
  sell: 'Verkaufe in einem anderen Hafen',
  build: 'Baue dein Haupthaus',
  pirate: 'Versenke einen Piraten',
};

/** Zwischen zwei Signalen eines Kapitäns müssen so viele Sekunden liegen. */
const SIGNAL_PAUSE_SECONDS = 2;

/** Ab dieser Fahrt (Pixel pro Sekunde) zählt eine Berührung mit dem Land als "auf Grund gelaufen". */
const GROUNDING_SPEED = 25;

/** Alles, was ein Schiff zum Fahren und Kämpfen braucht: Spieler wie Computerschiffe. */
export interface Vessel {
  id: number;
  kind: ShipKind;
  name: string;
  look: number;
  shipType: string;
  x: number;
  y: number;
  heading: number;
  speed: number;
  rudder: Rudder;
  sails: Sails;
  /** Rumpfpunkte. Bei 0 sinkt das Schiff. */
  hp: number;
  /** Sekunden, bis die linke bzw. rechte Breitseite wieder geladen ist. */
  reloadLeft: number;
  reloadRight: number;
  /** Sekunden, die das Schiff noch geschützt ist (nach einem Neustart). */
  protectedFor: number;
  /** true, wenn das Schiff im letzten Schritt Land oder den Kartenrand berührt hat. */
  aground: boolean;
}

export interface Player extends Vessel {
  kind: 'player';
  key: string;
  token: string;
  online: boolean;
  gold: number;
  /** Menge je Ware im Laderaum. Waren mit Menge 0 stehen nicht drin. */
  cargo: Record<string, number>;
  /** Sekunden, bis das versenkte Schiff wieder auftaucht. 0 = schwimmt. */
  sunkFor: number;
  /** true, solange mindestens eine Patrouille den Spieler jagt. */
  wanted: boolean;
  /** Ausbaustufen des Schiffs je Ausbau (upgrades.json). */
  upgrades: Record<string, number>;
  /** Das Schiff mit allen Verbesserungen. Wird aus Schiffstyp, Ausbau und Bucht berechnet. */
  stats: ShipType;
  crew: number;
  /** Nummer der eigenen Bucht, 0 = keine. */
  bayId: number;
  /** Ausbaustufen der Gebäude in der Bucht und die Waren im Lager. */
  buildings: Record<string, number>;
  storage: Record<string, number>;
  /** Ansehen je Nation (-100 bis 100) und die Nationen, deren Kaperbrief der Kapitän hat. */
  reputation: Record<Nation, number>;
  letters: Nation[];
  /** Sekunden, bis die Gouverneure einer Nation wieder etwas Neues wissen, und was der Kapitän zuletzt erfuhr. */
  newsIn: Record<Nation, number>;
  newsText: string;
  /** So lange steht das noch beim Gouverneur (Sekunden). */
  newsTextFor: number;
  deeds: Deeds;
  tally: Tally;
  /** Was die Ware im Laderaum im Schnitt je Stück gekostet hat. Für den Handelsgewinn in der Statistik. */
  paid: Record<string, number>;
  /** Häfen, in denen der Kapitän schon war (für das Preisbuch). */
  visited: string[];
  /** Kennungen der geretteten Verwandten. Sie wohnen in der Bucht und bringen dort ihren Vorteil. */
  family: string[];
  /** Das Fest zur wieder vereinten Familie ist schon gefeiert. */
  feasted: boolean;
  /** true: Der Kapitän ist eine Kapitänin. Der Spieler stellt das im Menü ein. */
  female: boolean;
  /** Name des Schiffs, leer = keiner. Und die Flagge (siehe shared/flag.ts). */
  ship: string;
  flag: string;
  /** Der laufende Auftrag. */
  contract: Contract | null;
  /** Der laufende Sonderauftrag: Wen der Kapitän gerade befreien will. */
  rescue: Rescue | null;
  /** Ein geretteter Schiffbrüchiger an Bord, auf dem Weg in den nächsten Hafen. */
  guest: '' | 'mann' | 'frau';
  /** Sekunden, seit ein Verwandter zuletzt etwas ins Lager gebracht hat, je Kennung. Steht nicht im Spielstand. */
  familyWork: Record<string, number>;
  /** Kennungen der Sprüche im Spruchbuch (data/fencing.json). */
  sayings: string[];
  /** Erledigte Aufgaben der Kapitänsprüfung und der Hafen des letzten Einkaufs. */
  exam: ExamTask[];
  boughtAt: string;
  /** Tick, in dem der Spieler zuletzt verbunden war. */
  lastSeen: number;
  /** Tick des letzten Signals, damit niemand die anderen zuschüttet. */
  signalTick?: number;
}

interface Ball {
  id: number;
  /** Schiff, das gefeuert hat. Es wird von der eigenen Kugel nicht getroffen. */
  ownerId: number;
  ownerKind: ShipKind | 'tower';
  /** Spieler, dem ein Treffer angerechnet wird (für die Beute), 0 = niemand. */
  creditId: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Strecke, die die Kugel noch fliegt. */
  left: number;
}

/** Was nach einem Schritt an die Clients gehen soll. */
export type GameEvent =
  | { type: 'roster' }
  | { type: 'bays' }
  | { type: 'island' }
  | { type: 'quests' }
  | { type: 'boss' }
  | { type: 'ranking' }
  | { type: 'settings' }
  | { type: 'sea' }
  | { type: 'signal'; from: number; name: string; look: number; female: boolean; kind: SignalKind; x: number; y: number }
  | { type: 'you'; playerId: number }
  | { type: 'toast'; playerId: number; text: string; say?: Say | undefined }
  | { type: 'toastAll'; text: string; say?: Say | undefined }
  | { type: 'duel'; playerId: number; duel: DuelInfo }
  | { type: 'puzzle'; playerId: number; puzzle: PuzzleInfo }
  | { type: 'cardTable'; playerId: number; table: CardTable | null }
  | { type: 'cardTables' }
  | { type: 'sayings' }
  | { type: 'scene'; playerId: number; picture: ScenePicture; title: string; text: string; say?: Say | undefined }
  | { type: 'fired'; playerId: number; side: 'left' | 'right'; reloadMs: number }
  | { type: 'fx'; kind: FxMsg['kind']; x: number; y: number; id?: number };

/** Warum ein Handel nicht geklappt hat. */
export type TradeProblem = 'offline' | 'port' | 'good' | 'range' | 'gold' | 'space' | 'nothing' | 'closed' | 'soldOut';

export type TradeResult =
  | { ok: true; amount: number; gold: number }
  | { ok: false; problem: TradeProblem };

/** Was ein Spieler an seinem Kapitän selbst gestaltet hat. Es überlebt auch ein neues Spiel. */
export interface SavedStyle {
  key: string;
  ship: string;
  look: number;
  flag: string;
  female: boolean;
}

/** Ein Kapitän, wie er in der Speicherdatei steht. */
export interface SavedPlayer {
  id: number;
  name: string;
  token: string;
  look: number;
  shipType: string;
  x: number;
  y: number;
  heading: number;
  gold: number;
  cargo: Record<string, number>;
  hp: number;
  upgrades: Record<string, number>;
  crew: number;
  bayId: number;
  buildings: Record<string, number>;
  storage: Record<string, number>;
  reputation: Record<Nation, number>;
  letters: Nation[];
  newsIn?: Record<Nation, number>;
  deeds: Deeds;
  tally: Tally;
  paid: Record<string, number>;
  /** Nummern der beanspruchten Verstecke. */
  hideouts: number[];
  visited: string[];
  family?: string[];
  feasted?: boolean;
  female?: boolean;
  ship?: string;
  flag?: string;
  contract?: Contract | null;
  rescue?: Rescue | null;
  guest?: string;
  exam: ExamTask[];
  boughtAt: string;
  sayings?: string[];
}

export interface SaveData {
  version: 1;
  nextId: number;
  players: SavedPlayer[];
  island: SavedIsland;
  quests: SavedQuests;
  contracts?: SavedContracts;
  /** Gestaltung der Kapitäne, die seit dem neuen Spiel noch nicht wieder da waren. */
  styles?: SavedStyle[];
  boss: SavedBoss;
  settings: GameSettings;
  chronicle: Chronicle;
  /** Der Kartenausschnitt, zu dem die Orte in diesem Spielstand gehören. null bei Karten ohne Bezug zur Erde. */
  region: { west: number; north: number } | null;
}

/** Warum eine Einstellung nicht geändert wurde. */
export type SettingProblem = 'unknown' | 'startChoice';

export type JoinResult =
  | { ok: true; player: Player; resumed: boolean; wasOnline: boolean }
  | { ok: false; code: ErrorCode };

/** Verschiebt die Flaschenposten eines gespeicherten Standes, wenn die Karte seitdem gewachsen ist. */
function shiftQuests(raw: unknown, shift: { x: number; y: number }): unknown {
  if ((shift.x === 0 && shift.y === 0) || typeof raw !== 'object' || raw === null) return raw;
  const quests = raw as { hunt?: { pieces?: unknown } | null };
  if (!quests.hunt || !Array.isArray(quests.hunt.pieces)) return raw;
  const pieces = quests.hunt.pieces.map((piece: unknown) => {
    if (typeof piece !== 'object' || piece === null) return piece;
    const one = piece as { x?: unknown; y?: unknown };
    return typeof one.x === 'number' && typeof one.y === 'number' ? { ...one, x: one.x + shift.x, y: one.y + shift.y } : piece;
  });
  return { ...quests, hunt: { ...quests.hunt, pieces } };
}

export class Game {
  readonly world: World;
  readonly nav: Nav;
  readonly wind: Wind;
  readonly tickRate: number;
  readonly maxPlayers: number;
  readonly tradeRange: number;
  readonly bayRange: number;
  readonly hirePrice: number;
  readonly combat: CombatConfig;
  /** Was im Einstellungsmenü gewählt ist. Ändern nur über setSetting, setGentle und newCampaign. */
  settings: GameSettings;
  /** Was die Bande zusammen erlebt hat (Statistik). */
  chronicle: Chronicle = emptyChronicle();
  readonly goods: GoodInfo[];
  readonly ports: PortInfo[];
  /** Zufallszahlen von 0 bis 1. In Tests austauschbar, damit sie wiederholbar sind. */
  readonly random: () => number;
  readonly npcs: NpcDirector;
  readonly economy: Economy;
  readonly quests: Quests;
  /** Treibgut, Strudel und Krake. */
  readonly sea: SeaEvents;
  /** Schiffbrüchige, Delfine, Wal, Marktschiff, Geisterschiff und das Wetter. */
  readonly encounters: Encounters;
  /** Aufträge, große Lieferung und Wettfahrt. */
  readonly contracts: Contracts;
  readonly rescues: Rescues;
  readonly diplomacy: Diplomacy;
  readonly boss: Boss;
  readonly boarding: Boarding;
  readonly puzzles: Puzzles;
  readonly cards: CardTables;
  /** Selbst gedichtete Fechtsprüche. Sie überleben ein neues Spiel (siehe server.ts). */
  readonly own: OwnSayings;
  tick = 0;
  /** true, sobald sich etwas geändert hat, das gespeichert werden sollte. */
  dirty = false;
  /** Gestaltung aus dem vorigen Spiel, bis der Kapitän wieder da ist. */
  private readonly styles = new Map<string, SavedStyle>();

  private readonly config: Config;
  private readonly ships: Record<string, ShipType>;
  private readonly sinkCrewLoss: number;
  private readonly fame: FameConfig;
  private readonly players = new Map<number, Player>();
  private nextId = 1;
  private balls: Ball[] = [];
  private nextBallId = 1;
  private events: GameEvent[] = [];

  /**
   * initialSettings: Einstellungen für ein neues Spiel aus dem Menü
   * (Schwierigkeit, Startbedingungen). Ohne Angabe gelten die Vorgaben.
   */
  constructor(config: Config, random: () => number = Math.random, initialSettings?: unknown, own: OwnSayings = new OwnSayings()) {
    this.own = own;
    this.random = random;
    this.config = config;
    this.settings = cleanSettings(initialSettings, config);
    this.world = new World(config.world);
    this.nav = new Nav(this.world);
    this.wind = new Wind(config.game.wind, random);
    this.tickRate = config.game.tickRate;
    this.maxPlayers = config.game.maxPlayers;
    this.combat = config.game.combat;
    this.ships = config.ships;
    this.sinkCrewLoss = config.game.crew.sinkLoss;
    this.tradeRange = config.game.tradeRange;
    this.bayRange = config.game.bayRange;
    this.hirePrice = config.game.crew.hirePrice;
    this.goods = Object.entries(config.goods).map(([id, good]) => ({ id, name: good.name, symbol: good.symbol }));
    this.ports = buildPorts(config.ports, this.world);
    this.fame = config.fame;
    this.diplomacy = new Diplomacy(this, config);
    this.npcs = new NpcDirector(this, config.npcs);
    this.economy = new Economy(this, config);
    this.quests = new Quests(this, config);
    this.sea = new SeaEvents(this, config);
    this.encounters = new Encounters(this, config);
    this.contracts = new Contracts(this, config);
    this.rescues = new Rescues(this, config);
    this.boss = new Boss(this, config);
    this.boarding = new Boarding(this, config, own);
    this.puzzles = new Puzzles(this, config);
    this.cards = new CardTables(this, config);
    this.npcs.applyCounts();
  }

  /** Dürfen Kapitäne sich gegenseitig beschießen? */
  get pvp(): boolean {
    return this.settings.pvp;
  }

  private get startShip(): string {
    return this.settings.startShip;
  }

  private get startGold(): number {
    return this.settings.startGold;
  }

  /** Alle Kapitäne, die das Spiel kennt, auch die, die gerade nicht an Bord sind. */
  allPlayers(): Player[] {
    return [...this.players.values()];
  }

  getPlayer(id: number): Player | undefined {
    return this.players.get(id);
  }

  onlinePlayers(): Player[] {
    return [...this.players.values()].filter((p) => p.online);
  }

  /** Die Werte eines Schiffstyps aus ships.json, ohne Verbesserungen. */
  shipTypeById(id: string): ShipType | undefined {
    return Object.hasOwn(this.ships, id) ? this.ships[id] : undefined;
  }

  /** Die Werte eines Schiffs. Bei Spielern mit allen Verbesserungen. */
  shipTypeOf(vessel: Vessel): ShipType | undefined {
    return vessel.kind === 'player' ? (vessel as Player).stats : this.ships[vessel.shipType];
  }

  /** Alle Schiffe, die gerade auf dem Wasser sind. */
  activeVessels(): Vessel[] {
    const list: Vessel[] = [];
    for (const p of this.players.values()) if (p.online && p.sunkFor <= 0) list.push(p);
    for (const npc of this.npcs.list) if (npc.alive) list.push(npc);
    return list;
  }

  /** Holt die seit dem letzten Aufruf angefallenen Meldungen ab. */
  drainEvents(): GameEvent[] {
    const events = this.events;
    this.events = [];
    return events;
  }

  emit(event: GameEvent): void {
    this.events.push(event);
  }

  // -------------------------------------------------------------------------
  // An- und Abmelden
  // -------------------------------------------------------------------------

  /**
   * Anmeldung. Wer mit einem bekannten Namen kommt, bekommt sein Schiff
   * zurück. Ist der Kapitän noch verbunden, braucht es dafür sein Kennzeichen
   * (token), sonst könnte man jemandem das Schiff wegnehmen.
   */
  join(rawName: string, token?: string): JoinResult {
    const name = sanitizeName(rawName);
    if (name === null) return { ok: false, code: 'name' };
    const key = nameKey(name);

    const existing = [...this.players.values()].find((p) => p.key === key);
    if (existing) {
      const wasOnline = existing.online;
      if (wasOnline && token !== existing.token) return { ok: false, code: 'taken' };
      if (!wasOnline && this.onlinePlayers().length >= this.maxPlayers) {
        return { ok: false, code: 'full' };
      }
      existing.name = name;
      existing.online = true;
      existing.lastSeen = this.tick;
      // Nach dem Wiedereinstieg liegt das Schiff erst einmal still.
      existing.rudder = 0;
      existing.sails = 0;
      existing.speed = 0;
      if (!wasOnline) existing.protectedFor = this.combat.protectSeconds;
      this.economy.assignBay(existing);
      // Der Hafen, in dem man einsteigt, steht ohne Meldung im Preisbuch.
      this.notePort(existing);
      this.dirty = true;
      return { ok: true, player: existing, resumed: true, wasOnline };
    }

    if (this.onlinePlayers().length >= this.maxPlayers) return { ok: false, code: 'full' };

    const id = this.nextId++;
    const spawn = this.pickSpawn();
    const style = this.styles.get(key);
    this.styles.delete(key);
    const look = style?.look ?? (id - 1) % PLAYER_LOOKS;
    const player: Player = {
      id,
      kind: 'player',
      name,
      key,
      token: randomBytes(16).toString('hex'),
      look,
      online: true,
      shipType: this.startShip,
      x: spawn.x,
      y: spawn.y,
      // Alle schauen zu Beginn zur Kartenmitte.
      heading: Math.atan2(this.world.pixelHeight / 2 - spawn.y, this.world.pixelWidth / 2 - spawn.x),
      speed: 0,
      rudder: 0,
      sails: 0,
      hp: this.ships[this.startShip]?.hull ?? 1,
      reloadLeft: 0,
      reloadRight: 0,
      protectedFor: this.combat.protectSeconds,
      aground: false,
      gold: this.startGold,
      cargo: {},
      sunkFor: 0,
      wanted: false,
      upgrades: {},
      stats: this.ships[this.startShip] as ShipType,
      crew: this.ships[this.startShip]?.crew ?? 1,
      bayId: 0,
      buildings: {},
      storage: {},
      reputation: emptyReputation(),
      letters: [],
      newsIn: emptyReputation(),
      newsText: '',
      newsTextFor: 0,
      deeds: emptyDeeds(),
      tally: emptyTally(),
      paid: {},
      visited: [],
      family: [],
      feasted: false,
      female: style?.female ?? false,
      ship: style?.ship ?? '',
      flag: style?.flag ?? firstFlag(look),
      contract: null,
      rescue: null,
      guest: '',
      familyWork: {},
      sayings: [],
      exam: [],
      boughtAt: '',
      lastSeen: this.tick,
    };
    this.players.set(id, player);
    this.economy.refresh(player);
    this.economy.assignBay(player);
    this.notePort(player);
    this.forgetOldPlayers();
    this.dirty = true;
    return { ok: true, player, resumed: false, wasOnline: false };
  }

  /** Verbindung weg: Das Schiff verschwindet vom Meer, der Stand bleibt. */
  leave(id: number): void {
    const player = this.players.get(id);
    if (!player) return;
    player.online = false;
    this.boarding.leave(id);
    this.puzzles.leave(id);
    this.cards.leave(id);
    player.lastSeen = this.tick;
    player.rudder = 0;
    player.sails = 0;
    player.speed = 0;
    this.dirty = true;
  }

  /** Ficht dieser Kapitän gerade, oder sitzt er an einem Rätsel? Dann steht er nicht am Steuer. */
  isBusy(id: number): boolean {
    return this.boarding.holds(id) || this.puzzles.holds(id);
  }

  setInput(id: number, rudder: Rudder, sails: Sails): void {
    const player = this.players.get(id);
    if (!player || !player.online || this.isBusy(id)) return;
    player.rudder = rudder;
    player.sails = sails;
  }

  // -------------------------------------------------------------------------
  // Ein Simulationsschritt
  // -------------------------------------------------------------------------

  step(): void {
    const dt = 1 / this.tickRate;
    this.tick++;
    this.wind.step(dt);
    this.boarding.step(dt);
    this.puzzles.step(dt);
    this.cards.step(dt);
    this.npcs.step(dt);
    this.economy.step(dt);
    this.quests.step(dt);
    this.diplomacy.step(dt);
    this.boss.step(dt);
    this.sea.step(dt);
    this.encounters.step(dt);
    this.contracts.step(dt);
    this.rescues.step(dt);

    let someoneAboard = false;
    for (const player of this.players.values()) {
      if (!player.online) continue;
      someoneAboard = true;
      player.tally.seconds += dt;
      if (player.sunkFor > 0) {
        player.sunkFor -= dt;
        if (player.sunkFor <= 0) this.respawn(player);
        continue;
      }
      const hunted = this.npcs.isHunted(player.id);
      if (hunted !== player.wanted) {
        player.wanted = hunted;
        this.emit({ type: 'you', playerId: player.id });
        const text = hunted
          ? 'Eine Patrouille hat deinen Angriff gesehen. Du wirst gesucht!'
          : 'Die Patrouillen haben dich aus den Augen verloren.';
        this.emit({ type: 'toast', playerId: player.id, text });
      }
    }

    if (someoneAboard) this.chronicle.seconds += dt;
    // Einmal in der Sekunde: besuchte Häfen ins Preisbuch, Fortschritt bei der Kapitänsprüfung.
    if (this.tick % this.tickRate === 0) {
      for (const player of this.players.values()) if (player.online && player.sunkFor <= 0) this.lookAround(player);
    }

    for (const vessel of this.activeVessels()) {
      const wasAground = vessel.aground;
      const speedBefore = vessel.speed;
      this.stepVessel(vessel, dt);
      if (vessel.kind !== 'player') continue;
      if (!this.isBusy(vessel.id)) this.sea.push(vessel as Player, dt);
      const tally = (vessel as Player).tally;
      tally.distance += vessel.speed * dt;
      if (vessel.aground && !wasAground && speedBefore >= GROUNDING_SPEED) tally.grounded++;
      if (vessel.speed > 0) this.dirty = true;
    }
    this.stepBalls(dt);
  }

  private stepVessel(v: Vessel, dt: number): void {
    const type = this.shipTypeOf(v);
    if (!type) return;

    if (v.reloadLeft > 0) v.reloadLeft = Math.max(0, v.reloadLeft - dt);
    if (v.reloadRight > 0) v.reloadRight = Math.max(0, v.reloadRight - dt);
    if (v.protectedFor > 0) v.protectedFor = Math.max(0, v.protectedFor - dt);
    // Im Hafenbecken und am eigenen Steg wird das Schiff eines Spielers von
    // selbst repariert. Computerschiffe behalten ihre Schäden, bis sie sinken.
    if (v.kind === 'player' && v.hp < type.hull) {
      const repair = this.economy.repairRate(v as Player);
      if (repair > 0) {
        v.hp = Math.min(type.hull, v.hp + repair * dt);
        this.dirty = true;
      }
    }

    const target = type.maxSpeed * (v.kind === 'player' ? 1 : (v as Npc).pace) * (type.sailSpeedFactors[v.sails] ?? 0) * this.wind.speedFactor(v.heading) * this.encounters.speedFactor(v);
    if (v.speed < target) v.speed = Math.min(target, v.speed + type.acceleration * dt);
    else if (v.speed > target) v.speed = Math.max(target, v.speed - type.deceleration * dt);

    // Je schneller das Schiff, desto besser wirkt das Ruder. Ein Rest bleibt
    // auch im Stand, damit man sich von einer Küste wegdrehen kann.
    const turnFactor = type.minTurnFactor + (1 - type.minTurnFactor) * Math.min(1, v.speed / type.maxSpeed);
    v.heading = normalizeAngle(v.heading + v.rudder * type.turnRate * turnFactor * dt);

    const x = v.x + Math.cos(v.heading) * v.speed * dt;
    const y = v.y + Math.sin(v.heading) * v.speed * dt;
    const resolved = this.world.resolveCircle(x, y, type.radius);
    v.x = resolved.x;
    v.y = resolved.y;
    v.aground = resolved.hit;
    if (resolved.hit) v.speed = Math.max(0, v.speed - type.groundingDrag * dt);
  }

  // -------------------------------------------------------------------------
  // Kampf
  // -------------------------------------------------------------------------

  /** Die Becken vor Häfen und Buchten sind sichere Zonen: Dort wird weder gefeuert noch getroffen. */
  inBasin(v: { x: number; y: number }): boolean {
    return this.economy.safeAt(v);
  }

  /** Darf eine Kugel dieses Absenders dieses Ziel beschädigen? */
  canDamage(ownerId: number, ownerKind: ShipKind | 'tower', target: Vessel): boolean {
    if (target.id === ownerId) return false;
    // Ein Schiff, das in diesem Augenblick schon gesunken ist, wird nicht noch
    // einmal getroffen. Sonst gäbe es Beute und Verluste mehrfach.
    if (target.kind === 'player' ? (target as Player).sunkFor > 0 : !(target as Npc).alive) return false;
    if (target.protectedFor > 0 || this.inBasin(target)) return false;
    // Die Türme einer Bucht schießen nur auf Piraten.
    if (ownerKind === 'tower') return target.kind === 'pirate';
    // Das Handelsschiff, das ein Kapitän beschützt, trifft kein Kapitän aus Versehen.
    if (ownerKind === 'player') return target.kind === 'player' ? this.pvp : (target as Npc).fleet?.group !== 'convoy' || target.kind === 'pirate';
    if (ownerKind === 'pirate') return target.kind !== 'pirate';
    // Handelsschiffe und Patrouillen halten zusammen.
    return target.kind === 'player' || target.kind === 'pirate';
  }

  /** Spieler möchte feuern. Gibt zurück, ob mindestens eine Seite geschossen hat. */
  firePlayer(id: number, side: FireSide): boolean {
    const player = this.players.get(id);
    if (!player || !player.online || player.sunkFor > 0 || this.isBusy(id)) return false;
    return this.fire(player, side);
  }

  /** Eine Kugel, die nicht von einem Schiff kommt (Türme einer Bucht). */
  shootFrom(x: number, y: number, angle: number, range: number, creditId: number): void {
    this.balls.push({
      id: this.nextBallId++,
      ownerId: 0,
      ownerKind: 'tower',
      creditId,
      x,
      y,
      vx: Math.cos(angle) * this.combat.ballSpeed,
      vy: Math.sin(angle) * this.combat.ballSpeed,
      left: range,
    });
  }

  fire(v: Vessel, side: FireSide): boolean {
    const type = this.shipTypeOf(v);
    if (!type || type.cannons < 1 || this.inBasin(v)) return false;
    // Mit weniger Crew dauert das Nachladen länger.
    const reload = type.reloadSeconds * (v.kind === 'player' ? this.economy.reloadFactor(v as Player) : 1);
    let fired = false;
    for (const one of side === 'both' ? (['left', 'right'] as const) : [side]) {
      if ((one === 'left' ? v.reloadLeft : v.reloadRight) > 0) continue;
      if (one === 'left') v.reloadLeft = reload;
      else v.reloadRight = reload;
      // Links vom Schiff heißt: Kurs minus 90 Grad (y wächst nach unten).
      const sideSign = one === 'left' ? -1 : 1;
      const out = v.heading + (sideSign * Math.PI) / 2;
      const spread = (this.combat.spreadDegrees * Math.PI) / 180;
      for (let i = 0; i < type.cannons; i++) {
        const along = (i - (type.cannons - 1) / 2) * CANNON_SPACING;
        const angle = out + (this.random() * 2 - 1) * spread;
        this.balls.push({
          id: this.nextBallId++,
          ownerId: v.id,
          ownerKind: v.kind,
          creditId: v.kind === 'player' ? v.id : 0,
          x: v.x + Math.cos(v.heading) * along + Math.cos(out) * type.radius * 0.6,
          y: v.y + Math.sin(v.heading) * along + Math.sin(out) * type.radius * 0.6,
          vx: Math.cos(angle) * this.combat.ballSpeed,
          vy: Math.sin(angle) * this.combat.ballSpeed,
          left: this.combat.ballRange,
        });
      }
      if (v.kind === 'player') {
        (v as Player).tally.shots += type.cannons;
        this.emit({ type: 'fired', playerId: v.id, side: one, reloadMs: Math.round(reload * 1000) });
      }
      fired = true;
    }
    // Wer schießt, gibt seinen Schutz auf.
    if (fired) v.protectedFor = 0;
    return fired;
  }

  private stepBalls(dt: number): void {
    if (this.balls.length === 0) return;
    const vessels = this.activeVessels();
    const remaining: Ball[] = [];
    for (const ball of this.balls) {
      const stepLength = Math.min(ball.left, this.combat.ballSpeed * dt);
      const speed = Math.hypot(ball.vx, ball.vy) || 1;
      const nx = ball.x + (ball.vx / speed) * stepLength;
      const ny = ball.y + (ball.vy / speed) * stepLength;

      // Trifft die Strecke dieses Schritts ein Schiff? Das nächste gewinnt.
      let hit: Vessel | null = null;
      let hitAt = Infinity;
      for (const target of vessels) {
        if (!this.canDamage(ball.ownerId, ball.ownerKind, target)) continue;
        const radius = (this.shipTypeOf(target)?.radius ?? 0) * 0.9;
        const dx = nx - ball.x;
        const dy = ny - ball.y;
        const t = Math.min(1, Math.max(0, ((target.x - ball.x) * dx + (target.y - ball.y) * dy) / (dx * dx + dy * dy || 1)));
        const px = ball.x + dx * t;
        const py = ball.y + dy * t;
        if (Math.hypot(target.x - px, target.y - py) <= radius && t < hitAt) {
          hit = target;
          hitAt = t;
        }
      }

      if (hit) {
        this.emit({ type: 'fx', kind: 'hit', x: Math.round(hit.x), y: Math.round(hit.y) });
        this.damage(hit, ball);
        continue;
      }
      if (ball.ownerKind === 'player' && this.sea.hitBy(ball.ownerId, ball, { x: nx, y: ny })) {
        const shooter = this.players.get(ball.ownerId);
        if (shooter) shooter.tally.hits++;
        continue;
      }
      ball.x = nx;
      ball.y = ny;
      ball.left -= stepLength;
      // Türme stehen an Land und schießen über die Küste hinweg.
      if (ball.ownerKind !== 'tower' && this.world.isLandAt(nx, ny)) {
        this.emit({ type: 'fx', kind: 'land', x: Math.round(nx), y: Math.round(ny) });
      } else if (ball.left <= 0) {
        this.emit({ type: 'fx', kind: 'splash', x: Math.round(nx), y: Math.round(ny) });
      } else {
        remaining.push(ball);
      }
    }
    this.balls = remaining;
  }

  /** Merkt sich den Hafen, in dem das Schiff liegt, und prüft, was sich bei der Kapitänsprüfung getan hat. */
  private lookAround(player: Player): void {
    const port = this.notePort(player);
    if (port) {
      this.emit({ type: 'you', playerId: player.id });
      this.emit({ type: 'toast', playerId: player.id, text: `${port.name} steht jetzt in deinem Preisbuch (Taste M).` });
    }
    this.economy.familyWork(player);
    this.celebrate(player);
    this.contracts.lookAround(player);
    this.encounters.landGuest(player);
    if (!this.examInfo || player.exam.length >= EXAM_TASKS.length) return;
    if (!this.inBasin(player) && player.speed > 0) this.passExam(player, 'sea');
    if (this.economy.level(player, 'haupthaus') > 0) this.passExam(player, 'build');
    if (player.deeds.pirates > 0) this.passExam(player, 'pirate');
  }

  /** Welche Verwandten dieser Kapitän noch nicht gefunden hat. */
  missingRelatives(player: Player): Relative[] {
    return this.config.events.hunt.relatives.filter((one) => !player.family.includes(one.id));
  }

  /** Die Verwandten für den Stammbaum, mit dem Vorteil als fertigem Satzteil. */
  get relativeInfos(): RelativeInfo[] {
    return this.config.events.hunt.relatives.map((one) => ({
      id: one.id,
      name: one.name,
      female: one.female,
      role: one.role,
      benefit: this.benefitText(one),
    }));
  }

  /** Was ein Verwandter bewirkt, in Worten. */
  benefitText(relative: Relative): string {
    const value = relative.value;
    switch (relative.bonus) {
      case 'crew':
        return `Platz für ${value} Matrosen mehr`;
      case 'produce': {
        const minutes = Math.round(value / 60);
        const good = this.config.goods[relative.good]?.name ?? relative.good;
        return `1 ${good} alle ${minutes === 1 ? 'Minute' : `${minutes} Minuten`} ins Lager`;
      }
      case 'repair':
        return value === 2 ? 'Reparatur in der Bucht doppelt so schnell' : `Reparatur in der Bucht ${value}-mal so schnell`;
      case 'storage':
        return `${value} Lagerplätze mehr`;
      case 'reload':
        return `Kanonen laden ${value} % schneller`;
      default:
        return `Schiff ${value} % schneller`;
    }
  }

  /**
   * Ein Verwandter ist gerettet und zieht in die Bucht seines Kapitäns.
   * Gibt false zurück, wenn er schon dort wohnt.
   */
  addRelative(player: Player, relative: Relative): boolean {
    if (player.family.includes(relative.id)) return false;
    player.family.push(relative.id);
    this.economy.refresh(player);
    this.dirty = true;
    this.emit({ type: 'you', playerId: player.id });
    return true;
  }

  /** Der Spieler legt fest, ob sein Kapitän eine Frau oder ein Mann ist. */
  setCaptain(playerId: number, female: boolean): void {
    const player = this.players.get(playerId);
    if (!player || player.female === female) return;
    player.female = female;
    this.dirty = true;
    this.emit({ type: 'you', playerId });
    // Die anderen sehen es im Stammbaum.
    this.emit({ type: 'ranking' });
  }

  /** Der Spieler gestaltet sein Schiff. Kostet nichts und geht überall. */
  setStyle(playerId: number, style: { ship: string; look: number; flag: string }): void {
    const player = this.players.get(playerId);
    if (!player || (player.ship === style.ship && player.look === style.look && player.flag === style.flag)) return;
    player.ship = style.ship;
    player.look = style.look;
    player.flag = style.flag;
    this.dirty = true;
    this.emit({ type: 'you', playerId });
    // Alle sehen es sofort: am Schiff, über Bucht und Verstecken und in der Rangliste.
    this.emit({ type: 'roster' });
    this.emit({ type: 'bays' });
  }

  /** Übernimmt die Gestaltung aller Kapitäne aus dem vorigen Spiel, für ein neues Spiel. */
  keepStyles(before: Game): void {
    for (const [key, style] of before.styles) this.styles.set(key, style);
    for (const { key, ship, look, flag, female } of before.players.values()) this.styles.set(key, { key, ship, look, flag, female });
  }

  /** Sind alle Verwandten gefunden, feiert die Familie ein Fest in der Bucht: einmal je Kapitän. */
  private celebrate(player: Player): void {
    const all = this.config.events.hunt.relatives;
    if (player.feasted || all.length === 0 || this.missingRelatives(player).length > 0) return;
    player.feasted = true;
    this.dirty = true;
    player.protectedFor = Math.max(player.protectedFor, this.combat.protectSeconds);
    this.emit({
      type: 'scene',
      playerId: player.id,
      picture: player.female ? 'piratenfest_frau' : 'piratenfest_mann',
      title: 'Die Familie ist wieder vereint!',
      text: `Alle ${all.length} Verwandten von ${player.name} sind gefunden. Heute Abend gibt es ein großes Fest in der Bucht!`,
      say: { who: 'familie', kind: 'fest', turn: 0 },
    });
    for (const other of this.onlinePlayers()) {
      if (other.id !== player.id) this.emit({ type: 'toast', playerId: other.id, text: `Die Familie von ${player.name} ist wieder vereint. In der Bucht wird gefeiert!` });
    }
  }

  /** Trägt den Hafen, in dem das Schiff liegt, ins Preisbuch ein. Gibt ihn zurück, wenn er neu ist. */
  private notePort(player: Player): PortInfo | undefined {
    const port = this.economy.portAt(player);
    if (!port || player.visited.includes(port.id)) return undefined;
    player.visited.push(port.id);
    this.dirty = true;
    return port;
  }

  /** Was es für die Kapitänsprüfung gibt. null, wenn sie in game.json fehlt. */
  get examInfo(): ExamInfo | null {
    const exam = this.config.game.exam;
    return exam ? { rewards: { ...exam.rewards }, bonus: exam.bonus } : null;
  }

  /** Eine Aufgabe der Kapitänsprüfung ist geschafft: Es gibt Gold, am Ende noch einmal extra. */
  private passExam(player: Player, task: ExamTask): void {
    const exam = this.config.game.exam;
    if (!exam || player.exam.includes(task)) return;
    player.exam.push(task);
    const reward = exam.rewards[task];
    player.gold += reward;
    const left = EXAM_TASKS.length - player.exam.length;
    const next = left > 0 ? (left === 1 ? ' Noch eine Aufgabe.' : ` Noch ${left} Aufgaben.`) : '';
    this.emit({ type: 'toast', playerId: player.id, text: `Kapitänsprüfung: „${EXAM_NAMES[task]}“ ist geschafft!${reward > 0 ? ` Dafür gibt es ${reward} Gold.` : ''}${next}` });
    if (left === 0) {
      player.gold += exam.bonus;
      this.emit({ type: 'toastAll', text: `${player.name} hat die Kapitänsprüfung bestanden!${exam.bonus > 0 ? ` Zur Belohnung gibt es ${exam.bonus} Gold.` : ''}` });
    }
    this.dirty = true;
    this.emit({ type: 'you', playerId: player.id });
  }

  /** Ein Kapitän gibt ein Signal an alle. Gibt false zurück, wenn er zu schnell hintereinander ruft. */
  signal(playerId: number, kind: SignalKind): boolean {
    const player = this.players.get(playerId);
    if (!player || !player.online) return false;
    if (player.signalTick !== undefined && this.tick - player.signalTick < SIGNAL_PAUSE_SECONDS * this.tickRate) return false;
    player.signalTick = this.tick;
    this.emit({ type: 'signal', from: player.id, name: player.name, look: player.look, female: player.female, kind, x: Math.round(player.x), y: Math.round(player.y) });
    return true;
  }

  /** Rumpfpunkte eines heilen Schiffs. */
  maxHp(player: Player): number {
    return player.stats.hull;
  }

  /** Wie stark Strudel und Krake einem Kapitän schaden: nach der Schwierigkeit, im Schonmodus gar nicht oder weniger. */
  hazardDamage(playerId: number): number {
    return this.settings.enemyDamage * (this.isGentle(playerId) ? this.config.settings.gentle.damage : 1);
  }

  /** Gilt für diesen Kapitän der Schonmodus? */
  isGentle(playerId: number): boolean {
    return this.settings.gentle.includes(playerId);
  }

  /** Lassen Patrouillen und Handelsschiffe diesen Kapitän in Ruhe? Im Schonmodus ja (settings.json). */
  isLeftAlone(playerId: number): boolean {
    return this.config.settings.gentle.leftAlone && this.isGentle(playerId);
  }

  private damage(target: Vessel, ball: Ball): void {
    let amount = this.combat.ballDamage;
    if (target.kind === 'player') {
      // Die Schwierigkeit gilt für Kugeln der Gegner, der Schonmodus für alle.
      if (ball.ownerKind !== 'player') amount *= this.settings.enemyDamage;
      if (this.isGentle(target.id)) amount *= this.config.settings.gentle.damage;
    }
    const hpBefore = target.hp;
    target.hp -= amount;
    // Solange jemand befreit werden muss, sinkt das Schiff nicht.
    if (target.kind !== 'player' && (target as Npc).fleet?.group === 'rescue') target.hp = Math.max(target.hp, this.rescues.leastHp(target as Npc));
    const shooter = ball.creditId ? this.players.get(ball.creditId) : undefined;
    if (shooter && ball.ownerKind === 'player') shooter.tally.hits++;

    if (target.kind !== 'player') {
      const npc = target as Npc;
      if (shooter) {
        npc.lootShares.add(shooter.id);
        npc.lastHitBy = shooter.id;
      }
      // Handelsschiffe und Patrouillen wehren sich, und Patrouillen in
      // Sichtweite jagen den Angreifer. Piraten kämpfen ohnehin.
      if (npc.kind !== 'pirate' && ball.ownerKind !== 'tower') this.npcs.reportAttack(npc, ball.ownerId);
      if (npc.hp <= 0) this.defeatNpc(npc, false);
      else if (shooter && ball.ownerKind === 'player' && npc.fleet?.group !== 'rescue') this.boarding.onHit(shooter, npc, hpBefore);
      return;
    }

    const player = target as Player;
    this.dirty = true;
    if (player.hp <= 0) this.sinkPlayer(player, shooter);
  }

  /**
   * Das Schiff ist geentert: Es gibt mehr Beute als beim Versenken. Gibt zurück, was jeder bekommen hat.
   * Gewöhnliche Schiffe gehen kurz danach unter, damit man es nach dem Fechten noch sieht.
   * Galeone, böser Pirat und ihr Geleit sinken sofort, weil an ihrem Ende noch mehr hängt.
   */
  plunder(npc: Npc): Map<number, string> {
    return this.defeatNpc(npc, true);
  }

  /** Ein Kapitän hat einen Spruch fürs Fechten gedichtet. Er ist sofort dabei. */
  addSaying(player: Player, taunt: string, answer: string): SayingResult {
    const result = this.own.add(player.name, taunt, answer, this.config.fencing.sayings);
    if (result.ok) {
      this.emit({ type: 'sayings' });
      this.emit({ type: 'toastAll', text: `${player.name} hat einen neuen Spruch fürs Fechten gedichtet!` });
    }
    return result;
  }

  removeSaying(player: Player, id: string, gm: boolean): SayingResult {
    const result = this.own.remove(id, player.name, gm);
    if (result.ok) {
      // Der Spruch verschwindet auch aus allen Spruchbüchern.
      for (const one of this.players.values()) {
        if (!one.sayings.includes(id)) continue;
        one.sayings = one.sayings.filter((known) => known !== id);
        this.dirty = true;
        if (one.online) this.emit({ type: 'you', playerId: one.id });
      }
      this.emit({ type: 'sayings' });
    }
    return result;
  }

  private defeatNpc(npc: Npc, boarded: boolean): Map<number, string> {
    const { goldFactor, cargoFactor } = boarded ? this.config.fencing : { goldFactor: 1, cargoFactor: 1 };
    const booty = new Map<number, string>();
    const sharers = [...npc.lootShares]
      .map((id) => this.players.get(id))
      .filter((p): p is Player => p !== undefined && p.online);
    let lastHit: Player | undefined;
    if (sharers.length > 0) {
      // Piratenehre: Die Beute wird gleichmäßig unter allen geteilt, die
      // getroffen haben. Was nicht aufgeht, kommt in die Kasse der Pirateninsel.
      // Braucht die Insel nichts mehr, bekommt es der letzte Treffer.
      const last = sharers.find((p) => p.id === npc.lastHitBy) ?? sharers[0];
      lastHit = last;
      const [goldLow, goldHigh] = npc.def.lootGold;
      const gold = Math.round((goldLow + Math.floor(this.random() * (goldHigh - goldLow + 1))) * goldFactor);
      const share = Math.floor(gold / sharers.length);
      let rest = gold - share * sharers.length;
      if (rest > 0 && this.economy.addToTreasury(rest)) rest = 0;

      const [cargoLow, cargoHigh] = npc.def.lootCargo;
      const units = Math.round((cargoLow + Math.floor(this.random() * (cargoHigh - cargoLow + 1))) * cargoFactor);
      const good = this.goods[Math.floor(this.random() * this.goods.length)];
      const gotCargo = new Map<number, number>();
      if (good && units > 0) {
        // Reihum, beginnend beim letzten Treffer. Wer keinen Platz hat, setzt aus.
        const order = last ? [last, ...sharers.filter((p) => p !== last)] : sharers;
        let left = units;
        let gaveSome = true;
        while (left > 0 && gaveSome) {
          gaveSome = false;
          for (const p of order) {
            if (left <= 0) break;
            if (this.cargoUsed(p) >= this.cargoCapacity(p)) continue;
            p.cargo[good.id] = (Object.hasOwn(p.cargo, good.id) ? (p.cargo[good.id] ?? 0) : 0) + 1;
            gotCargo.set(p.id, (gotCargo.get(p.id) ?? 0) + 1);
            left--;
            gaveSome = true;
          }
        }
      }

      for (const p of sharers) {
        const myGold = share + (p === last ? rest : 0);
        p.gold += myGold;
        p.deeds.loot += myGold;
        if (npc.kind === 'pirate') p.deeds.pirates++;
        else if (npc.fleet?.group === 'fleet' && npc.fleet.role === 'leader') p.deeds.galleons++;
        else if (npc.kind === 'merchant') p.tally.merchants++;
        else p.tally.patrols++;
        const myCargo = gotCargo.get(p.id) ?? 0;
        const parts = [`${myGold} Gold`];
        if (myCargo > 0 && good) parts.push(`${myCargo} ${good.name}`);
        const shared = sharers.length > 1 ? ' (geteilt)' : '';
        this.emit({ type: 'toast', playerId: p.id, text: `${npc.name} ${boarded ? 'geentert' : 'versenkt'}! Beute${shared}: ${parts.join(' und ')}.` });
        booty.set(p.id, `${parts.join(' und ')}${shared}`);
        this.emit({ type: 'you', playerId: p.id });
      }
      if (npc.fleet?.group === 'fleet' && npc.fleet.role === 'leader') this.chronicle.galleons++;
      this.dirty = true;
      this.emit({ type: 'ranking' });
    }
    if (boarded && (npc.fleet === null || npc.fleet.group === 'rescue')) this.npcs.scuttle(npc);
    else this.npcs.sink(npc);
    this.diplomacy.onNpcSunk(npc, sharers, boarded ? this.config.fencing.reputationFactor : 1);
    this.quests.onNpcSunk(npc, sharers, lastHit);
    this.contracts.onNpcSunk(npc, sharers);
    this.rescues.onNpcSunk(npc, sharers);
    this.boss.onNpcSunk(npc, sharers);
    return booty;
  }

  private sinkPlayer(player: Player, by: Player | undefined): void {
    this.emit({ type: 'fx', kind: 'sunk', x: Math.round(player.x), y: Math.round(player.y), id: player.id });
    player.tally.sunk++;
    // Kindgerecht: Es geht nur ein Teil der Ladung verloren, nie das Gold.
    // Im Schonmodus geht nichts verloren, sonst zählt der Regler der Schwierigkeit.
    const lossFactor = this.isGentle(player.id) ? this.config.settings.gentle.sinkLoss : this.settings.sinkLoss;
    const lost: string[] = [];
    for (const good of this.goods) {
      const owned = Object.hasOwn(player.cargo, good.id) ? (player.cargo[good.id] ?? 0) : 0;
      const amount = Math.ceil(owned * Math.min(1, this.combat.sinkCargoLoss * lossFactor));
      if (amount < 1) continue;
      if (owned - amount > 0) player.cargo[good.id] = owned - amount;
      else delete player.cargo[good.id];
      lost.push(`${amount} ${good.name}`);
      // Bei Kampf unter Spielern geht die verlorene Ladung an den Sieger, soweit Platz ist.
      if (by) {
        const room = this.cargoCapacity(by) - this.cargoUsed(by);
        const taken = Math.min(room, amount);
        if (taken > 0) by.cargo[good.id] = (Object.hasOwn(by.cargo, good.id) ? (by.cargo[good.id] ?? 0) : 0) + taken;
      }
    }
    // Ein Teil der Crew geht von Bord, mindestens ein Matrose bleibt.
    const crewLost = Math.min(player.crew - 1, Math.ceil(player.crew * Math.min(1, this.sinkCrewLoss * lossFactor)));
    if (crewLost > 0) {
      player.crew -= crewLost;
      lost.push(crewLost === 1 ? '1 Matrose' : `${crewLost} Matrosen`);
    }
    player.hp = 0;
    player.speed = 0;
    player.sunkFor = Math.max(1 / this.tickRate, this.combat.respawnSeconds);
    this.npcs.forgive(player.id);
    player.wanted = false;
    const lostText = lost.length > 0 ? ` Verloren: ${lost.join(', ')}.` : '';
    this.emit({ type: 'toast', playerId: player.id, text: `Dein Schiff wurde versenkt!${lostText} Dein Gold behältst du.` });
    this.emit({ type: 'you', playerId: player.id });
    if (by) {
      this.emit({ type: 'toast', playerId: by.id, text: `Du hast ${player.name} versenkt.` });
      this.emit({ type: 'you', playerId: by.id });
    }
    this.dirty = true;
  }

  /** Das Schiff taucht repariert im nächsten Hafen wieder auf. */
  private respawn(player: Player): void {
    const type = player.stats;
    let place = { x: player.x, y: player.y };
    let portName = '';
    let best = Infinity;
    // Der nächste Hafen oder das nächste eigene Versteck: Auf der großen Karte spart das lange Wege.
    const havens = [...this.ports.map((port) => ({ dock: port.dock, name: port.name })), ...this.economy.hideoutsOf(player).map((h) => ({ dock: h.dock, name: `deinem Versteck ${h.name}` }))];
    for (const haven of havens) {
      const distance = Math.hypot(player.x - haven.dock.x, player.y - haven.dock.y);
      if (distance < best) {
        best = distance;
        place = haven.dock;
        portName = haven.name;
      }
    }
    const resolved = this.world.resolveCircle(place.x, place.y, type?.radius ?? 0);
    player.x = resolved.x;
    player.y = resolved.y;
    player.sunkFor = 0;
    player.speed = 0;
    player.hp = type?.hull ?? 1;
    player.reloadLeft = 0;
    player.reloadRight = 0;
    player.protectedFor = this.combat.protectSeconds;
    const where = portName ? ` und liegt in ${portName}` : '';
    this.emit({ type: 'toast', playerId: player.id, text: `Dein Schiff ist repariert${where}.` });
    this.dirty = true;
  }

  // -------------------------------------------------------------------------
  // Handel
  // -------------------------------------------------------------------------

  cargoUsed(player: Player): number {
    return Object.values(player.cargo).reduce((sum, n) => sum + n, 0);
  }

  cargoCapacity(player: Player): number {
    return player.stats.cargoCapacity;
  }

  youState(player: Player): YouState {
    return {
      gold: player.gold,
      cargo: { ...player.cargo },
      capacity: this.cargoCapacity(player),
      wanted: player.wanted,
      shipType: player.shipType,
      upgrades: { ...player.upgrades },
      maxUpgradeLevel: this.economy.maxUpgradeLevel(player),
      crew: player.crew,
      maxCrew: player.stats.crew,
      bayId: player.bayId,
      hideouts: this.economy.hideoutsOf(player).map((hideout) => hideout.id),
      maxHideouts: this.economy.maxHideouts(player),
      buildings: { ...player.buildings },
      storage: { ...player.storage },
      storageCapacity: this.economy.storageCapacity(player),
      map: this.quests.mapState(player),
      reputation: { ...player.reputation },
      letters: [...player.letters],
      news: { ready: this.diplomacy.newsReady(player), text: player.newsText },
      visited: [...player.visited],
      family: [...player.family],
      female: player.female,
      ship: player.ship,
      look: player.look,
      flag: player.flag,
      contract: player.contract ? this.contracts.describe(player.contract, player) : null,
      rescue: this.rescues.describe(player),
      rescueOffers: this.rescues.offersFor(player),
      offers: this.contracts.offersFor(player).map((offer) => this.contracts.describe(offer, player)),
      guest: player.guest,
      exam: [...player.exam],
      sayings: [...player.sayings],
      duels: player.tally.duels,
    };
  }

  /**
   * Kaufen oder Verkaufen. Reichen Gold, Platz oder Ladung nicht für die
   * ganze Menge, wird so viel gehandelt wie möglich.
   */
  trade(id: number, portId: string, goodId: string, action: TradeAction, wanted: number): TradeResult {
    const player = this.players.get(id);
    if (!player || !player.online || player.sunkFor > 0) return { ok: false, problem: 'offline' };
    const port = this.ports.find((p) => p.id === portId);
    if (!port) return { ok: false, problem: 'port' };
    // Hat der böse Pirat den Hafen geplündert, ist der Handelsposten eine Weile zu.
    if (this.boss.portClosed(port.id)) return { ok: false, problem: 'closed' };
    // Der Preis, der gerade für diesen Kapitän gilt.
    const price = this.diplomacy.priceFor(player, port, goodId);
    if (!price) return { ok: false, problem: 'good' };
    if (!Number.isInteger(wanted) || wanted < 1) return { ok: false, problem: 'nothing' };
    if (Math.hypot(player.x - port.dock.x, player.y - port.dock.y) > this.tradeRange) {
      return { ok: false, problem: 'range' };
    }

    const owned = Object.hasOwn(player.cargo, goodId) ? (player.cargo[goodId] ?? 0) : 0;
    if (action === 'buy') {
      // Was eine Stadt dringend sucht, hat sie nicht zu verkaufen. Sonst gäbe es Ansehen fürs Hin und Her.
      if (this.quests.offerAt(port, goodId) === 'wanted') return { ok: false, problem: 'soldOut' };
      const space = this.cargoCapacity(player) - this.cargoUsed(player);
      if (space < 1) return { ok: false, problem: 'space' };
      const affordable = Math.floor(player.gold / price.buy);
      if (affordable < 1) return { ok: false, problem: 'gold' };
      const amount = Math.min(wanted, space, affordable);
      player.gold -= amount * price.buy;
      player.cargo[goodId] = owned + amount;
      // Kapitänsprüfung: erst kaufen, dann in einem anderen Hafen verkaufen.
      player.boughtAt = port.id;
      this.passExam(player, 'buy');
      // Für die Statistik: was die Ware an Bord im Schnitt gekostet hat. Beute kostet nichts.
      const before = owned > 0 && Object.hasOwn(player.paid, goodId) ? (player.paid[goodId] ?? 0) : 0;
      player.paid[goodId] = (before * owned + price.buy * amount) / (owned + amount);
      this.dirty = true;
      return { ok: true, amount, gold: -amount * price.buy };
    }

    if (owned < 1) return { ok: false, problem: 'nothing' };
    const amount = Math.min(wanted, owned);
    player.gold += amount * price.sell;
    if (player.boughtAt !== '' && player.boughtAt !== port.id) this.passExam(player, 'sell');
    const profit = Math.round(amount * (price.sell - (Object.hasOwn(player.paid, goodId) ? (player.paid[goodId] ?? 0) : 0)));
    player.tally.tradeProfit += profit;
    if (profit > player.tally.bestDeal) {
      player.tally.bestDeal = profit;
      player.tally.bestDealText = `${amount} ${this.goods.find((g) => g.id === goodId)?.name ?? goodId} in ${port.name}`;
    }
    if (owned - amount > 0) player.cargo[goodId] = owned - amount;
    else {
      delete player.cargo[goodId];
      delete player.paid[goodId];
    }
    this.dirty = true;
    // Wer bringt, was eine Stadt dringend sucht, macht sich bei ihrer Nation beliebt.
    if (this.quests.offerAt(port, goodId) === 'wanted') this.diplomacy.onDelivery(player, port.flag, amount);
    return { ok: true, amount, gold: amount * price.sell };
  }

  // -------------------------------------------------------------------------
  // Meldungen an die Clients
  // -------------------------------------------------------------------------

  /** Alle Spieler, die verbunden sind, und alle Computerschiffe auf See. */
  shipInfos(): ShipInfo[] {
    const list: ShipInfo[] = [];
    for (const p of this.players.values()) {
      if (p.online) list.push({ id: p.id, name: p.name, kind: p.kind, look: p.look, flag: p.flag, ship: p.ship, model: p.stats.model, nation: '', maxHp: p.stats.hull });
    }
    for (const npc of this.npcs.list) {
      if (npc.alive) {
        const type = this.ships[npc.shipType];
        // Patrouillen fahren unter der Flagge ihres Heimathafens, die Schatzflotte unter ihrer eigenen.
        list.push({ id: npc.id, name: npc.name, kind: npc.kind, look: 0, model: type?.model ?? 'brigg', nation: npc.nation, maxHp: npc.maxHp });
      }
    }
    return list;
  }

  /** Die Rangliste nach Ruhm: Beute, Taten, Bucht und Beiträge zur Pirateninsel. */
  ranking(): RankEntry[] {
    const fame = this.fame;
    const victory = this.boss.defeated || this.chronicle.victories > 0 ? fame.victory : 0;
    const list = [...this.players.values()].map((p): RankEntry => {
      const d = p.deeds;
      const loot = Math.round(d.loot * fame.lootPerGold);
      const deeds =
        d.pirates * fame.pirate + d.treasures * fame.treasure + d.relatives * fame.relative + d.galleons * fame.galleon + d.boss * fame.boss + (d.boss > 0 ? victory : 0);
      const base = Object.values(p.buildings).reduce((sum, level) => sum + level, 0) * fame.buildingLevel;
      const given = this.economy.contributionOf(p.name);
      const island = Math.round(given.gold * fame.islandGold + Object.values(given.goods).reduce((sum, n) => sum + n, 0) * fame.islandGood);
      return {
        id: p.id,
        name: p.name,
        look: p.look,
        flag: p.flag,
        ship: p.ship,
        online: p.online,
        fame: Math.round(loot + deeds + base + island),
        loot,
        deeds: Math.round(deeds),
        base,
        island,
        pirates: d.pirates,
        treasures: d.treasures,
        relatives: d.relatives,
        family: [...p.family],
        female: p.female,
        galleons: d.galleons,
        boss: d.boss,
      };
    });
    return list.sort((a, b) => b.fame - a.fame || a.id - b.id).slice(0, 12);
  }

  /** Die Statistik: Zahlen zu jedem Kapitän und zur ganzen Bande. */
  stats(): { captains: CaptainStats[]; crew: CrewStats } {
    const island = this.economy.islandInfo();
    const captains = [...this.players.values()].map((p): CaptainStats => {
      const given = this.economy.contributionOf(p.name);
      return {
        id: p.id,
        name: p.name,
        look: p.look,
        flag: p.flag,
        online: p.online,
        seconds: Math.round(p.tally.seconds),
        distance: Math.round(p.tally.distance),
        shots: p.tally.shots,
        hits: p.tally.hits,
        merchants: p.tally.merchants,
        patrols: p.tally.patrols,
        pirates: p.deeds.pirates,
        galleons: p.deeds.galleons,
        boss: p.deeds.boss,
        treasures: p.deeds.treasures,
        relatives: p.deeds.relatives,
        loot: p.deeds.loot,
        sunk: p.tally.sunk,
        grounded: p.tally.grounded,
        tradeProfit: p.tally.tradeProfit,
        bestDeal: p.tally.bestDeal,
        bestDealText: p.tally.bestDealText,
        contracts: p.tally.contracts,
        races: p.tally.races,
        castaways: p.tally.castaways,
        whales: p.tally.whales,
        duels: p.tally.duels,
        islandGold: given.gold,
        islandGoods: Object.values(given.goods).reduce((sum, n) => sum + n, 0),
      };
    });
    const c = this.chronicle;
    return {
      captains: captains.sort((a, b) => Number(b.online) - Number(a.online) || a.id - b.id).slice(0, 12),
      crew: {
        seconds: Math.round(c.seconds),
        fortress: island?.level ?? 0,
        fortressName: island && island.level > 0 ? (island.levelNames[island.level - 1] ?? '') : '',
        treasures: c.treasures,
        relatives: c.relatives,
        galleons: c.galleons,
        raidsRepelled: c.raidsRepelled,
        raidsSuffered: c.raidsSuffered,
        victories: c.victories,
      },
    };
  }

  /** Kurz, was in einem Spielstand steckt: für die Liste der Spielstände. */
  summary(): { captains: string[]; bossLevel: number; bossMax: number; bossDefeated: boolean; fortress: number } {
    const boss = this.boss.info();
    return {
      captains: [...this.players.values()].map((p) => p.name).slice(0, 8),
      bossLevel: boss.level,
      bossMax: boss.maxLevel,
      bossDefeated: boss.state === 'defeated',
      fortress: this.economy.islandInfo()?.level ?? 0,
    };
  }

  // -------------------------------------------------------------------------
  // Einstellungen
  // -------------------------------------------------------------------------

  settingsInfo(): GameSettings {
    return { ...this.settings, gentle: [...this.settings.gentle] };
  }

  private settingsChanged(): void {
    this.settings.level = levelOf(this.settings, this.config);
    this.npcs.applyCounts();
    this.dirty = true;
    this.emit({ type: 'settings' });
    // Der böse Pirat richtet sich nach den Einstellungen (abgeschaltet, Tempo).
    this.emit({ type: 'boss' });
  }

  /** Eine Stufe wählen, einen Regler verstellen oder einen Schalter umlegen. */
  setSetting(key: SettingKey | 'level' | 'pvp' | 'boss', value: number | boolean | Difficulty): boolean {
    const settings = this.settings;
    if (key === 'level') {
      if (typeof value !== 'string' || !Object.hasOwn(this.config.settings.levels, value)) return false;
      const level = this.config.settings.levels[value];
      Object.assign(settings, level.values);
      this.emit({ type: 'toastAll', text: `Die Schwierigkeit steht jetzt auf „${level.name}“.` });
    } else if (key === 'pvp' || key === 'boss') {
      if (typeof value !== 'boolean') return false;
      settings[key] = value;
      const boss = this.boss.name;
      const text =
        key === 'pvp'
          ? value
            ? 'Achtung: Kapitäne können sich jetzt gegenseitig beschießen. In Häfen und Buchten seid ihr sicher.'
            : 'Kapitäne können sich nicht mehr gegenseitig beschießen.'
          : value
            ? `${boss} treibt wieder sein Unwesen.`
            : `${boss} bleibt fürs Erste fern.`;
      this.emit({ type: 'toastAll', text });
    } else {
      if (typeof value !== 'number' || !SETTING_KEYS.includes(key)) return false;
      settings[key] = value;
    }
    this.settingsChanged();
    return true;
  }

  /** Schonmodus für einen Kapitän an oder aus. */
  setGentle(playerId: number, on: boolean): boolean {
    const player = this.players.get(playerId);
    if (!player) return false;
    const gentle = this.settings.gentle.filter((id) => id !== playerId);
    if (on) gentle.push(playerId);
    this.settings.gentle = gentle;
    this.emit({
      type: 'toast',
      playerId,
      text: on
        ? this.config.settings.gentle.damage === 0
          ? 'Für dich gilt jetzt der Schonmodus: Dein Schiff nimmt keinen Schaden, und Patrouillen lassen dich in Ruhe.'
          : 'Für dich gilt jetzt der Schonmodus: Dein Schiff hält mehr aus, und beim Versenken verlierst du nichts.'
        : 'Der Schonmodus ist für dich ausgeschaltet.',
    });
    this.settingsChanged();
    return true;
  }

  /**
   * Eine neue Kampagne: Die Kapitäne behalten alles, der böse Pirat beginnt
   * von vorn und hält mehr aus als beim letzten Mal.
   */
  newCampaign(campaign: CampaignLength): void {
    this.settings.campaign = campaign;
    this.settings.round = Math.min(this.settings.round + 1, MAX_ROUND);
    this.boss.restart();
    this.emit({ type: 'toastAll', text: `Eine neue Kampagne beginnt! ${this.boss.name} ist zurück, und er ist stärker als zuvor.` });
    this.settingsChanged();
    this.emit({ type: 'ranking' });
  }

  shipStates(): ShipState[] {
    return this.activeVessels().map((v) => {
      const state: ShipState = {
        id: v.id,
        x: Math.round(v.x * 10) / 10,
        y: Math.round(v.y * 10) / 10,
        h: Math.round(v.heading * 1000) / 1000,
        v: Math.round(v.speed),
        s: v.sails,
        hp: Math.max(0, Math.ceil(v.hp)),
      };
      if (v.protectedFor > 0) state.p = 1;
      return state;
    });
  }

  ballStates(): BallState[] {
    return this.balls.map((b) => ({ id: b.id, x: Math.round(b.x), y: Math.round(b.y) }));
  }

  // -------------------------------------------------------------------------
  // Speichern und Laden
  // -------------------------------------------------------------------------

  exportState(): SaveData {
    return {
      version: 1,
      nextId: this.nextId,
      players: [...this.players.values()].map((p) => ({
        id: p.id,
        name: p.name,
        token: p.token,
        look: p.look,
        shipType: p.shipType,
        x: Math.round(p.x * 10) / 10,
        y: Math.round(p.y * 10) / 10,
        heading: Math.round(p.heading * 1000) / 1000,
        gold: p.gold,
        cargo: { ...p.cargo },
        hp: Math.max(1, Math.ceil(p.hp)),
        upgrades: { ...p.upgrades },
        crew: p.crew,
        bayId: p.bayId,
        buildings: { ...p.buildings },
        storage: { ...p.storage },
        reputation: { ...p.reputation },
        letters: [...p.letters],
        newsIn: { ...p.newsIn },
        deeds: { ...p.deeds },
        tally: { ...p.tally, seconds: Math.round(p.tally.seconds), distance: Math.round(p.tally.distance) },
        paid: { ...p.paid },
        hideouts: this.economy.hideoutsOf(p).map((hideout) => hideout.id),
        visited: [...p.visited],
        family: [...p.family],
        feasted: p.feasted,
        female: p.female,
        ship: p.ship,
        flag: p.flag,
        contract: p.contract ? { ...p.contract } : null,
        rescue: p.rescue ? { ...p.rescue } : null,
        guest: p.guest,
        exam: [...p.exam],
        boughtAt: p.boughtAt,
        sayings: [...p.sayings],
      })),
      island: this.economy.exportIsland(),
      quests: this.quests.exportState(),
      contracts: this.contracts.exportState(),
      styles: [...this.styles.values()],
      boss: this.boss.exportState(),
      settings: this.settingsInfo(),
      chronicle: { ...this.chronicle, seconds: Math.round(this.chronicle.seconds) },
      region: this.world.region ? { west: this.world.region.west, north: this.world.region.north } : null,
    };
  }

  /**
   * Um wie viele Pixel die Orte eines Spielstands verschoben werden müssen,
   * weil er von einem anderen Kartenausschnitt stammt (die Karte ist gewachsen).
   */
  private savedShift(raw: unknown): { x: number; y: number } {
    const region = this.world.region;
    if (!region) return { x: 0, y: 0 };
    const saved = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : FIRST_REGION;
    const west = typeof saved.west === 'number' && Number.isFinite(saved.west) ? saved.west : FIRST_REGION.west;
    const north = typeof saved.north === 'number' && Number.isFinite(saved.north) ? saved.north : FIRST_REGION.north;
    const blockPixels = this.world.blockTiles * this.world.tileSize;
    return {
      x: Math.round(((west - region.west) / region.degreesPerBlock) * blockPixels),
      y: Math.round(((region.north - north) / region.degreesPerBlock) * blockPixels),
    };
  }

  /**
   * Übernimmt einen Spielstand. Jeder Eintrag wird geprüft. Was nicht passt,
   * wird übersprungen oder berichtigt, damit eine alte oder von Hand geänderte
   * Datei den Server nicht aus dem Tritt bringt. Gibt die Zahl der Kapitäne zurück.
   */
  importState(raw: unknown): number {
    if (typeof raw !== 'object' || raw === null) return 0;
    const data = raw as { players?: unknown; nextId?: unknown; island?: unknown; quests?: unknown; contracts?: unknown; boss?: unknown; settings?: unknown; chronicle?: unknown; region?: unknown; styles?: unknown };
    if (!Array.isArray(data.players)) return 0;
    // Stammt der Spielstand von einer kleineren Karte, rücken alle Orte an ihren neuen Platz.
    const shift = this.savedShift(data.region);
    // Ältere Spielstände kennen keine Einstellungen: Dann gelten die Vorgaben.
    if (data.settings !== undefined) this.settings = cleanSettings(data.settings, this.config);
    this.economy.importIsland(data.island);

    const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
    const count = (v: unknown): number => (finite(v) && v >= 0 ? Math.floor(v) : 0);
    if (typeof data.chronicle === 'object' && data.chronicle !== null) {
      for (const key of Object.keys(this.chronicle) as (keyof Chronicle)[]) {
        this.chronicle[key] = count((data.chronicle as Record<string, unknown>)[key]);
      }
    }
    let highestId = 0;
    for (const entry of data.players as Record<string, unknown>[]) {
      if (typeof entry !== 'object' || entry === null) continue;
      const name = sanitizeName(entry.name);
      const { id, token } = entry;
      if (name === null || !finite(id) || !Number.isInteger(id) || id < 1) continue;
      if (typeof token !== 'string' || !/^[0-9a-f]{32}$/.test(token)) continue;
      const key = nameKey(name);
      if (this.players.has(id) || [...this.players.values()].some((p) => p.key === key)) continue;

      const shipType =
        typeof entry.shipType === 'string' && Object.hasOwn(this.ships, entry.shipType)
          ? entry.shipType
          : this.startShip;
      const type = this.ships[shipType];
      // Hat sich die Karte geändert, landet das Schiff im nächsten freien Wasser.
      const place = this.world.resolveCircle(
        finite(entry.x) ? entry.x + shift.x : this.world.pixelWidth / 2,
        finite(entry.y) ? entry.y + shift.y : this.world.pixelHeight / 2,
        type?.radius ?? 0,
      );

      const cargo: Record<string, number> = {};
      if (typeof entry.cargo === 'object' && entry.cargo !== null) {
        for (const good of this.goods) {
          const amount = Object.hasOwn(entry.cargo, good.id)
            ? (entry.cargo as Record<string, unknown>)[good.id]
            : 0;
          if (finite(amount) && amount >= 1) cargo[good.id] = Math.floor(amount);
        }
      }

      const look = finite(entry.look) ? Math.abs(Math.floor(entry.look)) % PLAYER_LOOKS : (id - 1) % PLAYER_LOOKS;
      const player: Player = {
        id,
        kind: 'player',
        name,
        key,
        token,
        look,
        online: false,
        shipType,
        x: place.x,
        y: place.y,
        heading: finite(entry.heading) ? entry.heading : 0,
        speed: 0,
        rudder: 0,
        sails: 0,
        // Ältere Spielstände kennen noch keinen Rumpf: dann ist das Schiff heil.
        // Die Obergrenze setzt refresh() weiter unten, wenn der Ausbau bekannt ist.
        hp: finite(entry.hp) ? Math.max(1, entry.hp) : Number.MAX_SAFE_INTEGER,
        reloadLeft: 0,
        reloadRight: 0,
        protectedFor: 0,
        aground: false,
        gold: finite(entry.gold) ? Math.max(0, Math.floor(entry.gold)) : this.startGold,
        cargo,
        sunkFor: 0,
        wanted: false,
        upgrades: this.economy.cleanLevels(entry.upgrades, 'upgrades'),
        stats: type as ShipType,
        // Ältere Spielstände kennen noch keine Crew: dann ist sie vollzählig.
        crew: finite(entry.crew) ? Math.max(1, Math.floor(entry.crew)) : Number.MAX_SAFE_INTEGER,
        bayId: finite(entry.bayId) && Number.isInteger(entry.bayId) ? entry.bayId : 0,
        buildings: this.economy.cleanLevels(entry.buildings, 'buildings'),
        storage: this.economy.cleanGoods(entry.storage),
        reputation: emptyReputation(),
        letters: [],
        newsIn: emptyReputation(),
        newsText: '',
        newsTextFor: 0,
        deeds: emptyDeeds(),
        tally: emptyTally(),
        paid: {},
        visited: Array.isArray(entry.visited) ? this.ports.map((port) => port.id).filter((id) => (entry.visited as unknown[]).includes(id)) : [],
        // Nur Verwandte, die es in den Daten noch gibt, jeder höchstens einmal.
        family: Array.isArray(entry.family) ? this.config.events.hunt.relatives.map((one) => one.id).filter((id) => (entry.family as unknown[]).includes(id)) : [],
        feasted: entry.feasted === true,
        female: entry.female === true,
        // Ältere Spielstände kennen beides nicht: kein Schiffsname, Flagge passend zur Farbe.
        ship: sanitizeName(entry.ship, SHIP_NAME_MAX_LENGTH) ?? '',
        flag: cleanFlag(entry.flag) ?? firstFlag(look),
        contract: this.contracts.cleanContract(entry.contract),
        rescue: this.rescues.clean(entry.rescue),
        guest: entry.guest === 'mann' || entry.guest === 'frau' ? entry.guest : '',
        familyWork: {},
        // Nur Sprüche, die es noch gibt, jeder höchstens einmal.
        sayings: Array.isArray(entry.sayings) ? [...new Set(entry.sayings as unknown[])].filter((id): id is string => typeof id === 'string' && this.boarding.knows(id)) : [],
        exam: Array.isArray(entry.exam) ? EXAM_TASKS.filter((task) => (entry.exam as unknown[]).includes(task)) : [],
        boughtAt: typeof entry.boughtAt === 'string' && this.ports.some((port) => port.id === entry.boughtAt) ? entry.boughtAt : '',
        lastSeen: 0,
      };
      // Ältere Spielstände kennen weder Ansehen noch Taten: Dann beginnt beides bei null.
      player.reputation = this.diplomacy.cleanReputation(entry.reputation);
      player.letters = this.diplomacy.cleanLetters(entry.letters, player.reputation);
      player.newsIn = this.diplomacy.cleanNewsIn(entry.newsIn);
      if (typeof entry.deeds === 'object' && entry.deeds !== null) {
        for (const key of Object.keys(player.deeds) as (keyof Deeds)[]) {
          const value = (entry.deeds as Record<string, unknown>)[key];
          if (finite(value) && value >= 0) player.deeds[key] = Math.floor(value);
        }
      }
      // Auch die Statistik beginnt bei älteren Spielständen bei null.
      if (typeof entry.tally === 'object' && entry.tally !== null) {
        const saved = entry.tally as Record<string, unknown>;
        for (const key of Object.keys(player.tally) as (keyof Tally)[]) {
          if (key === 'bestDealText') player.tally[key] = typeof saved[key] === 'string' ? (saved[key] as string).slice(0, 80) : '';
          else if (key === 'tradeProfit') player.tally[key] = finite(saved[key]) ? Math.round(saved[key] as number) : 0;
          else player.tally[key] = count(saved[key]);
        }
      }
      if (typeof entry.paid === 'object' && entry.paid !== null) {
        for (const good of this.goods) {
          const value = (entry.paid as Record<string, unknown>)[good.id];
          if (finite(value) && value >= 0 && Object.hasOwn(cargo, good.id)) player.paid[good.id] = value;
        }
      }
      this.economy.refresh(player);
      this.economy.claimBay(player);
      this.economy.claimSavedHideouts(player, entry.hideouts);
      this.players.set(id, player);
      highestId = Math.max(highestId, id);
    }

    // Erst jetzt: Die Kartenteile gehören Kapitänen, die dafür bekannt sein müssen.
    this.quests.importState(shiftQuests(data.quests, shift));
    if (Array.isArray(data.styles)) {
      for (const raw of (data.styles as unknown[]).slice(0, MAX_REMEMBERED_PLAYERS)) {
        if (typeof raw !== 'object' || raw === null) continue;
        const style = raw as Partial<Record<keyof SavedStyle, unknown>>;
        const flag = cleanFlag(style.flag);
        if (typeof style.key !== 'string' || !flag || !finite(style.look)) continue;
        this.styles.set(style.key, {
          key: style.key,
          ship: sanitizeName(style.ship, SHIP_NAME_MAX_LENGTH) ?? '',
          look: Math.abs(Math.floor(style.look)) % PLAYER_LOOKS,
          flag,
          female: style.female === true,
        });
      }
    }
    this.contracts.importState(data.contracts);
    this.boss.importState(data.boss);
    // Ein alter Spielstand mit besiegtem Piraten zählt als ein Sieg.
    if (this.boss.defeated && this.chronicle.victories === 0) this.chronicle.victories = 1;
    // Schonmodus nur für Kapitäne, die es gibt.
    this.settings.gentle = this.settings.gentle.filter((id) => this.players.has(id));
    this.npcs.applyCounts();

    const savedNext = finite(data.nextId) && Number.isInteger(data.nextId) ? data.nextId : 1;
    this.nextId = Math.max(this.nextId, savedNext, highestId + 1);
    return this.players.size;
  }

  // -------------------------------------------------------------------------

  /** Nimmt den ersten Startplatz, an dem gerade kein anderes Schiff liegt. */
  private pickSpawn(): { x: number; y: number } {
    const online = this.onlinePlayers();
    const minDistance = this.world.tileSize * 2;
    const free = this.world.spawns.find((s) =>
      online.every((p) => Math.hypot(p.x - s.x, p.y - s.y) >= minDistance),
    );
    if (free) return free;
    const fallback = this.world.spawns[(this.nextId - 1) % this.world.spawns.length];
    return fallback ?? { x: this.world.pixelWidth / 2, y: this.world.pixelHeight / 2 };
  }

  private forgetOldPlayers(): void {
    if (this.players.size <= MAX_REMEMBERED_PLAYERS) return;
    const offline = [...this.players.values()]
      .filter((p) => !p.online)
      .sort((a, b) => a.lastSeen - b.lastSeen);
    for (const p of offline) {
      if (this.players.size <= MAX_REMEMBERED_PLAYERS) break;
      this.players.delete(p.id);
    }
  }
}
