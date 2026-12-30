// Verbindung zum Server und alles, was der Client vom Spiel weiß.
// Der Client entscheidet nichts: Er schickt Eingaben und zeigt an, was kommt.

import { firstFlag } from '../../shared/flag.ts';
import { friendPrice } from '../../shared/prices.ts';
import {
  PROTOCOL_VERSION,
  nameKey,
  type BayInfo,
  type BossInfo,
  type BuildOption,
  type DiplomacyInfo,
  type CampaignLength,
  type ClientMsg,
  type Difficulty,
  type DuelInfo,
  type CardAction,
  type RescueSource,
  type CardTable,
  type CardTableInfo,
  type PuzzleAction,
  type PuzzleInfo,
  type ExamInfo,
  type FencingInfo,
  type FireSide,
  type FxMsg,
  type GameSettings,
  type GoodInfo,
  type HideoutInfo,
  type HideoutRules,
  type IslandInfo,
  type MusicList,
  type MarketOffer,
  type Nation,
  type PortInfo,
  type PortPrice,
  type QuestsInfo,
  type RankEntry,
  type Rudder,
  type SceneMsg,
  type Sails,
  type ServerMsg,
  type RelativeInfo,
  type SeaThing,
  type WeatherKind,
  type SettingKey,
  type SettingsOptions,
  type SignalKind,
  type SignalledMsg,
  type SlotListMsg,
  type StatsMsg,
  type ShipInfo,
  type ShipOffer,
  type ShipState,
  type TradeAction,
  type WorldInfo,
  type YouState,
  type Say,
} from '../../shared/protocol.ts';
import { SnapshotBuffer, type View } from './interpolation.ts';

export type Phase = 'login' | 'connecting' | 'playing' | 'reconnecting' | 'stopped';

export interface SessionEvents {
  /** Erste erfolgreiche Anmeldung: Jetzt kann das Spiel angezeigt werden. */
  onStart(): void;
  /** Anmeldung abgelehnt oder Server nicht erreichbar (noch im Anmeldefenster). */
  onLoginError(text: string): void;
  /** Hinweis über dem laufenden Spiel. null = Hinweis ausblenden. */
  onNotice(text: string | null, offerReload: boolean): void;
}

const RECONNECT_MS = 1500;
/** So lange steht der Hinweis "Ein neues Spiel beginnt", bevor es weitergeht. */
const RESTART_MS = 2500;
/** Die Anzeige läuft so viele Server-Takte hinterher (siehe interpolation.ts). */
const DELAY_TICKS = 2;

// localStorage funktioniert auch ohne HTTPS. Es kann aber abgeschaltet sein.
function storageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Dann eben ohne Merken.
  }
}

function storageRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Dann eben nicht.
  }
}

const PIN_KEY = 'piraten.spielleiter';

export function loadLastName(): string {
  return storageGet('piraten.name') ?? '';
}

export class Session {
  phase: Phase = 'login';
  name = '';
  selfId = 0;
  world: WorldInfo | null = null;
  /** Alle Schiffe auf See: Spieler und Computerschiffe. */
  ships = new Map<number, ShipInfo>();
  /** Zählt hoch, wenn sich die Schiffsliste ändert. */
  rosterVersion = 0;
  rudder: Rudder = 0;
  sails: Sails = 0;
  goods: GoodInfo[] = [];
  ports: PortInfo[] = [];
  tradeRange = 0;
  /** Gold und Ladung des eigenen Schiffs. */
  you: YouState = {
    gold: 0,
    cargo: {},
    capacity: 0,
    wanted: false,
    shipType: '',
    upgrades: {},
    maxUpgradeLevel: 1,
    crew: 0,
    maxCrew: 0,
    bayId: 0,
    hideouts: [],
    maxHideouts: 0,
    buildings: {},
    storage: {},
    storageCapacity: 0,
    map: { hints: [], target: null },
    reputation: { england: 0, spanien: 0, frankreich: 0, holland: 0 },
    letters: [],
    news: { ready: [], text: '' },
    visited: [],
    family: [],
    female: false,
    ship: '',
    look: 0,
    flag: firstFlag(0),
    contract: null,
    rescue: null,
    rescueOffers: [],
    offers: [],
    sayings: [],
    duels: 0,
    guest: '',
    exam: [],
  };
  /** Kapitänsprüfung: Gold je Aufgabe. bonus -1 heißt: Auf diesem Server gibt es keine Prüfung. */
  /** Ab wann man entern kann, und alle Sprüche für das Spruchbuch. */
  fencing: FencingInfo = { hullShare: 0, range: 0, sayings: [], own: [] };
  exam: ExamInfo = { rewards: { sea: 0, buy: 0, sell: 0, build: 0, pirate: 0 }, bonus: -1 };
  /** Nationen, ihre Feinde und was Kaperbrief und Begnadigung kosten. */
  diplomacy: DiplomacyInfo = { nations: [], letterPrice: 0, pardonGoldPerPoint: 0, bounty: 0, allyAt: 100, respectAt: 100, pricePercent: 0 };
  /** Der böse Pirat. bossAt: wann (eigene Uhr) die letzte Meldung über ihn kam. */
  boss: BossInfo = {
    name: '',
    level: 0,
    maxLevel: 0,
    state: 'quiet',
    final: false,
    shipId: 0,
    target: null,
    secondsLeft: 0,
    closedPorts: [],
    ruinedBays: [],
    waitsFor: null,
  };
  bossAt = 0;
  ranking: RankEntry[] = [];
  /** Musikstücke je Anlass, die der Server bereithält. */
  music: MusicList = { sea: [], port: [], tavern: [], bay: [], battle: [], boss: [], raid: [] };
  /** Was für das ganze Spiel eingestellt ist, und was es im Menü zur Auswahl gibt. */
  settings: GameSettings = {
    level: 'mittel',
    pirates: 1,
    patrols: 1,
    enemyDamage: 1,
    sinkLoss: 1,
    bossHull: 1,
    bossPace: 1,
    hazards: 1,
    puzzles: 1,
    pvp: false,
    boss: true,
    gentle: [],
    startGold: 0,
    startShip: '',
    campaign: 'mittel',
    round: 1,
  };
  options: SettingsOptions = { levels: [], campaigns: [], startGold: [], startShips: [] };
  /** true, wenn der Server diesen Rechner als Spielleiter kennt. gmText: seine letzte Antwort dazu. */
  gm = false;
  gmText = '';
  /** Die zuletzt geholte Statistik und die Liste der Spielstände. */
  stats: StatsMsg | null = null;
  slots: SlotListMsg | null = null;
  /** Die Zahl, die gerade geprüft wird. Stimmt sie, merkt sie sich der Browser. */
  private pendingPin = '';
  /** Wann (eigene Uhr) das eigene Schiff zuletzt geschossen hat. Für die Kampfmusik. */
  firedAt = -Infinity;
  /** Die gemeinsamen Aufgaben: Schatzkarte, gesuchte Ware, Schatzflotte, Gerüchte. */
  quests: QuestsInfo = {
    hunt: null,
    piecePrice: 0,
    pieceSellPrice: 0,
    giveRange: 0,
    digRange: 0,
    friendPiecePrice: 0,
    market: [],
    fleet: null,
    relief: null, race: null, rumours: [],
  };
  /** Zählt hoch, wenn sich bei den Aufgaben etwas ändert. */
  questsVersion = 0;
  /** Was man am Schiff und in der Bucht bauen kann, mit Kosten je Stufe. */
  upgrades: BuildOption[] = [];
  buildings: BuildOption[] = [];
  /** Schiffe, die es in der Werft zu kaufen gibt. */
  shipyard: ShipOffer[] = [];
  /** Alle Buchten auf der Karte. baysVersion zählt hoch, wenn sich etwas ändert. */
  bays: BayInfo[] = [];
  /** Verstecke in der ganzen Karibik und was es kostet, eines zu beanspruchen. */
  hideouts: HideoutInfo[] = [];
  hideoutRules: HideoutRules = { minMainHouse: 99, perLevel: 0, cost: { gold: 0, goods: {} } };
  /** Die Verwandten, die jeder Kapitän finden kann, in der Reihenfolge des Stammbaums. */
  relatives: RelativeInfo[] = [];
  /** Treibgut, Strudel und Krake, die gerade zu sehen sind. */
  sea: SeaThing[] = [];
  /** Flaute oder Sturm, leer bei gutem Wetter. */
  weather: WeatherKind | '' = '';
  /** Wann die gemeinsamen Aufgaben zuletzt gemeldet wurden: Danach zählt die Wettfahrt ihre Sekunden. */
  questsAt = 0;
  baysVersion = 0;
  bayRange = 0;
  hirePrice = 0;
  /** Die gemeinsame Pirateninsel. */
  island: IslandInfo | null = null;
  private readonly listeners: {
    you: (() => void)[];
    cards: (() => void)[];
    island: (() => void)[];
    quests: (() => void)[];
    boss: (() => void)[];
    ranking: (() => void)[];
    menu: (() => void)[];
    failed: ((text: string) => void)[];
  } = { you: [], island: [], quests: [], boss: [], ranking: [], menu: [], cards: [], failed: [] };
  /** Wird aufgerufen, wenn der Server ein Szenenbild zeigen lässt (z. B. Schatz gefunden). */
  onScene: (scene: SceneMsg) => void = () => {};
  /** Bis wann (eigene Uhr) die linke und rechte Breitseite nachladen, und wie lange das dauert. */
  reload = { left: 0, right: 0, durationMs: 1 };
  /** Wird aufgerufen, wenn es etwas zu zeigen gibt: Treffer, Einschlag, versenktes Schiff. */
  onFx: (fx: FxMsg) => void = () => {};
  /** Wird aufgerufen, wenn der Server eine kurze Meldung für diesen Spieler hat. */
  onToast: (text: string, say?: Say) => void = () => {};
  /** Wird aufgerufen, wenn sich im eigenen Fechtkampf etwas tut. */
  onDuel: (duel: DuelInfo) => void = () => {};
  /** Der Kartentisch, an dem man sitzt. null: aufgestanden. */
  onCardTable: (table: CardTable | null) => void = () => {};
  /** Kartentische in den Tavernen, an denen jemand sitzt. */
  cardTables: CardTableInfo[] = [];
  cardStakes: number[] = [0];
  /** Es geht weiter mit dem Rätsel am Schatzort. */
  onPuzzle: (puzzle: PuzzleInfo) => void = () => {};
  /** Jemand hat einen Spruch gedichtet oder gelöscht. */
  onSayings: () => void = () => {};
  /** Wird aufgerufen, wenn ein Kapitän ein Signal gegeben hat. */
  onSignal: (signal: SignalledMsg) => void = () => {};
  /** Die Signale der letzten Sekunden, für die Seekarten. at: wann es ankam (eigene Uhr). */
  signals: (SignalledMsg & { at: number })[] = [];
  private ws: WebSocket | null = null;
  private buffer: SnapshotBuffer | null = null;
  private started = false;
  private delayMs = 0;
  private readonly events: SessionEvents;

  constructor(events: SessionEvents) {
    this.events = events;
  }

  /** Meldet sich, wenn sich Gold, Ladung, Schiff oder Bucht geändert haben. */
  onYou(listener: () => void): void {
    this.listeners.you.push(listener);
  }

  /** Meldet sich, wenn sich auf der Pirateninsel etwas getan hat. */
  onIsland(listener: () => void): void {
    this.listeners.island.push(listener);
  }

  /** Meldet sich, wenn sich bei Schatzkarte, Gerüchten oder Schatzflotte etwas getan hat. */
  onQuests(listener: () => void): void {
    this.listeners.quests.push(listener);
  }

  /** Meldet sich, wenn sich beim bösen Piraten etwas getan hat. */
  /** An einem Kartentisch hat sich jemand hingesetzt oder ist aufgestanden. */
  onCardTables(listener: () => void): void {
    this.listeners.cards.push(listener);
  }

  onBoss(listener: () => void): void {
    this.listeners.boss.push(listener);
  }

  /** Meldet sich, wenn sich die Rangliste geändert hat. */
  onRanking(listener: () => void): void {
    this.listeners.ranking.push(listener);
  }

  /** Meldet sich, wenn sich fürs Menü etwas getan hat: Einstellungen, Spielleiter, Statistik, Spielstände. */
  onMenu(listener: () => void): void {
    this.listeners.menu.push(listener);
  }

  private menuChanged(): void {
    for (const listener of this.listeners.menu) listener();
  }

  requestStats(): void {
    if (this.phase === 'playing') this.send({ type: 'stats' });
  }

  requestSlots(): void {
    if (this.phase === 'playing') this.send({ type: 'slots' });
  }

  /** Schickt die Spielleiter-Zahl. Die Antwort kommt über onMenu. */
  unlock(pin: string): void {
    if (this.phase !== 'playing') return;
    this.pendingPin = pin;
    this.send({ type: 'gm', pin });
  }

  /** Auf diesem Rechner nicht mehr Spielleiter sein. */
  lock(): void {
    storageRemove(PIN_KEY);
    this.pendingPin = '';
    if (this.phase === 'playing') this.send({ type: 'gmOff' });
  }

  setSetting(key: SettingKey | 'level' | 'pvp' | 'boss', value: number | boolean | Difficulty): void {
    if (this.phase === 'playing') this.send({ type: 'setting', key, value });
  }

  setGentle(id: number, on: boolean): void {
    if (this.phase === 'playing') this.send({ type: 'gentle', id, on });
  }

  newGame(mode: 'fresh' | 'campaign', startGold: number, startShip: string, campaign: CampaignLength): void {
    if (this.phase === 'playing') this.send({ type: 'newGame', mode, startGold, startShip, campaign });
  }

  saveSlot(name: string): void {
    if (this.phase === 'playing') this.send({ type: 'saveSlot', name });
  }

  loadSlot(id: string): void {
    if (this.phase === 'playing') this.send({ type: 'loadSlot', id });
  }

  deleteSlot(id: string): void {
    if (this.phase === 'playing') this.send({ type: 'deleteSlot', id });
  }

  /** Legt fest, ob der eigene Kapitän eine Frau oder ein Mann ist. */
  setCaptain(female: boolean): void {
    if (this.phase === 'playing') this.send({ type: 'captain', female });
  }

  /** Schiffsname, Segelfarbe und Flagge. Der Server prüft sie und sagt es allen. */
  setStyle(ship: string, look: number, flag: string): void {
    if (this.phase === 'playing') this.send({ type: 'style', ship, look, flag });
  }

  /** Ein Signal an alle Kapitäne geben. */
  signal(kind: SignalKind): void {
    if (this.phase === 'playing') this.send({ type: 'signal', kind });
  }

  /** Signale, die noch frisch genug sind, um auf den Karten zu blinken. */
  recentSignals(maxAgeMs: number): (SignalledMsg & { at: number })[] {
    const now = performance.now();
    this.signals = this.signals.filter((signal) => now - signal.at < 60_000);
    return this.signals.filter((signal) => now - signal.at < maxAgeMs);
  }

  /** Das freie Versteck beanspruchen, in dessen Becken das Schiff liegt. */
  claim(): void {
    if (this.phase === 'playing') this.send({ type: 'claim' });
  }

  contract(action: 'take' | 'cancel', index = 0): void {
    if (this.phase === 'playing') this.send({ type: 'contract', action, index });
  }

  relief(amount: number): void {
    if (this.phase === 'playing' && amount > 0) this.send({ type: 'relief', amount });
  }

  race(): void {
    if (this.phase === 'playing') this.send({ type: 'race' });
  }

  market(amount: number): void {
    if (this.phase === 'playing') this.send({ type: 'market', amount });
  }

  buyLetter(): void {
    if (this.phase === 'playing') this.send({ type: 'buyLetter' });
  }

  pardon(): void {
    if (this.phase === 'playing') this.send({ type: 'pardon' });
  }

  askNews(): void {
    if (this.phase === 'playing') this.send({ type: 'news' });
  }

  /** Ist der eigene Kapitän bei dieser Nation geachtet? Dann sind dort die Preise besser. */
  respected(nation: Nation): boolean {
    return this.you.reputation[nation] >= this.diplomacy.respectAt;
  }

  /** Das besondere Angebot für diese Ware in diesem Hafen: gesucht oder billig. */
  offerAt(port: PortInfo, goodId: string): MarketOffer | undefined {
    return this.quests.market.find((offer) => offer.portId === port.id && offer.goodId === goodId);
  }

  /** Der Preis, der in diesem Hafen für den eigenen Kapitän gerade gilt, mit Angebot und Ansehen. */
  priceAt(port: PortInfo, goodId: string): PortPrice | undefined {
    const offer = this.offerAt(port, goodId);
    if (!offer) return this.bookPrice(port, goodId);
    const price = { buy: offer.buy, sell: offer.sell };
    return this.respected(port.flag) ? friendPrice(price, this.diplomacy.pricePercent, offer.kind) : price;
  }

  /** Der Preis fürs Preisbuch: mit Ansehen, aber ohne Angebote, die bald wieder vorbei sind. */
  bookPrice(port: PortInfo, goodId: string): PortPrice | undefined {
    const price = Object.hasOwn(port.prices, goodId) ? port.prices[goodId] : undefined;
    return price && this.respected(port.flag) ? friendPrice(price, this.diplomacy.pricePercent, null) : price;
  }

  buyPiece(): void {
    if (this.phase === 'playing') this.send({ type: 'buyPiece' });
  }

  sellPiece(piece: number): void {
    if (this.phase === 'playing') this.send({ type: 'sellPiece', piece });
  }

  givePiece(piece: number, to: number): void {
    if (this.phase === 'playing') this.send({ type: 'givePiece', piece, to });
  }

  dig(): void {
    if (this.phase === 'playing') this.send({ type: 'dig' });
  }

  /** Das beschädigte Schiff nebenan entern. */
  board(): void {
    if (this.phase === 'playing') this.send({ type: 'board' });
  }

  /** Einen Sonderauftrag annehmen oder zurückgeben. */
  rescue(action: 'take', source: RescueSource): void;
  rescue(action: 'cancel'): void;
  rescue(action: 'take' | 'cancel', source?: RescueSource): void {
    if (this.phase !== 'playing') return;
    if (action === 'cancel') this.send({ type: 'rescue', action });
    else if (source) this.send({ type: 'rescue', action, source });
  }

  /** Eine Eingabe am Kartentisch. */
  cards(action: CardAction): void {
    if (this.phase === 'playing') this.send({ type: 'cards', ...action });
  }

  /** Eine Eingabe zum Rätsel am Schatzort. */
  puzzle(action: PuzzleAction): void {
    if (this.phase === 'playing') this.send({ type: 'puzzle', ...action });
  }

  answer(round: number, choice: number): void {
    if (this.phase === 'playing') this.send({ type: 'answer', round, choice });
  }

  /** Der Name des eigenen Kapitäns, so wie ihn der Server kennt. */
  get selfName(): string {
    return this.name;
  }

  addSaying(taunt: string, answer: string): void {
    if (this.phase === 'playing') this.send({ type: 'addSaying', taunt, answer });
  }

  removeSaying(id: string): void {
    if (this.phase === 'playing') this.send({ type: 'removeSaying', id });
  }

  giveUp(): void {
    if (this.phase === 'playing') this.send({ type: 'giveUp' });
  }

  /** Meldet sich, wenn der Server einen Handel, Ausbau oder eine Einzahlung abgelehnt hat. */
  onFailed(listener: (text: string) => void): void {
    this.listeners.failed.push(listener);
  }

  start(name: string): void {
    if (this.phase !== 'login') return;
    this.name = name;
    this.phase = 'connecting';
    this.open();
  }

  /** Geglätteter Zustand der Welt für das aktuelle Bild. */
  sampleView(): View {
    return this.buffer ? this.buffer.sample(performance.now()) : { wind: 0, ships: [], balls: [] };
  }

  sampleShips(): ShipState[] {
    return this.sampleView().ships;
  }

  /** Bittet den Server zu feuern. Ob geladen ist, entscheidet der Server. */
  fire(side: FireSide): void {
    if (this.phase === 'playing') this.send({ type: 'fire', side });
  }

  setRudder(rudder: Rudder): void {
    if (rudder === this.rudder) return;
    this.rudder = rudder;
    this.sendInput();
  }

  changeSails(delta: -1 | 1): void {
    const next = Math.min(2, Math.max(0, this.sails + delta)) as Sails;
    if (next === this.sails) return;
    this.sails = next;
    this.sendInput();
  }

  /** Segel ganz einholen, z. B. beim Anlegen im Hafen. */
  dropSails(): void {
    if (this.sails === 0) return;
    this.sails = 0;
    this.sendInput();
  }

  /** Bittet den Server um einen Handel. Das Ergebnis kommt als Nachricht zurück. */
  trade(port: string, good: string, action: TradeAction, amount: number): void {
    if (this.phase === 'playing') this.send({ type: 'trade', port, good, action, amount });
  }

  /** Wünsche an den Server. Ob sie gehen, entscheidet er und meldet den neuen Stand. */
  upgradeShip(id: string): void {
    if (this.phase === 'playing') this.send({ type: 'upgrade', id });
  }

  buyShip(id: string): void {
    if (this.phase === 'playing') this.send({ type: 'buyShip', id });
  }

  hire(amount: number): void {
    if (this.phase === 'playing') this.send({ type: 'hire', amount });
  }

  build(id: string): void {
    if (this.phase === 'playing') this.send({ type: 'build', id });
  }

  store(good: string, action: 'in' | 'out', amount: number): void {
    if (this.phase === 'playing') this.send({ type: 'store', good, action, amount });
  }

  donate(what: string, amount: number): void {
    if (this.phase === 'playing') this.send({ type: 'donate', what, amount });
  }

  private sendInput(): void {
    if (this.phase === 'playing') this.send({ type: 'input', rudder: this.rudder, sails: this.sails });
  }

  private send(msg: ClientMsg): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  private open(): void {
    const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${scheme}://${window.location.host}/ws`);
    this.ws = ws;

    ws.onopen = () => this.join();

    ws.onmessage = (event) => {
      if (ws !== this.ws || typeof event.data !== 'string') return;
      let msg: ServerMsg;
      try {
        msg = JSON.parse(event.data) as ServerMsg;
      } catch {
        return;
      }
      this.handle(msg);
    };

    ws.onclose = () => {
      if (ws !== this.ws) return;
      this.ws = null;
      this.handleClose();
    };
  }

  /** Meldet den Kapitän an. Mit dem Kennzeichen vom letzten Mal bekommt er sein Schiff zurück. */
  private join(): void {
    const token = storageGet(`piraten.token.${nameKey(this.name)}`);
    this.send(
      token
        ? { type: 'join', protocol: PROTOCOL_VERSION, name: this.name, token }
        : { type: 'join', protocol: PROTOCOL_VERSION, name: this.name },
    );
  }

  private handle(msg: ServerMsg): void {
    switch (msg.type) {
      case 'welcome': {
        // Hat der Server inzwischen eine andere Karte oder andere Häfen, fängt die Seite neu an.
        const before = JSON.stringify([this.world, this.ports, this.goods, this.upgrades, this.buildings, this.shipyard]);
        const now = JSON.stringify([msg.world, msg.ports, msg.goods, msg.upgrades, msg.buildings, msg.shipyard]);
        if (this.world && before !== now) {
          window.location.reload();
          return;
        }
        this.selfId = msg.id;
        this.name = msg.name;
        this.world = msg.world;
        this.goods = msg.goods;
        this.ports = msg.ports;
        this.tradeRange = msg.tradeRange;
        this.bayRange = msg.bayRange;
        this.hirePrice = msg.hirePrice;
        this.upgrades = msg.upgrades;
        this.shipyard = msg.shipyard;
        this.buildings = msg.buildings;
        this.bays = msg.bays;
        this.hideouts = msg.hideouts;
        this.hideoutRules = msg.hideoutRules;
        this.relatives = msg.relatives;
        this.sea = msg.sea;
        this.weather = msg.weather;
        this.questsAt = performance.now();
        this.baysVersion++;
        this.island = msg.island;
        this.quests = msg.quests;
        this.questsVersion++;
        this.diplomacy = msg.diplomacy;
        this.boss = msg.boss;
        this.bossAt = performance.now();
        this.ranking = msg.ranking;
        this.music = msg.music;
        this.settings = msg.settings;
        this.options = msg.options;
        this.exam = msg.exam;
        this.fencing = msg.fencing;
        this.cardTables = msg.cardTables;
        this.cardStakes = msg.cardStakes;
        this.stats = null;
        this.slots = null;
        this.you = msg.you;
        this.setShips(msg.ships);
        const stepMs = 1000 / msg.tickRate;
        this.delayMs = stepMs * DELAY_TICKS;
        this.buffer = new SnapshotBuffer(stepMs, this.delayMs);
        this.reload = { left: 0, right: 0, durationMs: 1 };
        storageSet('piraten.name', msg.name);
        storageSet(`piraten.token.${nameKey(msg.name)}`, msg.token);
        // Der Server legt das Schiff nach jedem Einstieg still.
        this.sails = 0;
        this.phase = 'playing';
        this.sendInput();
        if (!this.started) {
          this.started = true;
          this.events.onStart();
        }
        this.events.onNotice(null, false);
        for (const listener of this.listeners.you) listener();
        for (const listener of this.listeners.quests) listener();
        for (const listener of this.listeners.boss) listener();
        for (const listener of this.listeners.ranking) listener();
        // Wer auf diesem Rechner schon Spielleiter war, ist es nach dem Wiedereinstieg wieder.
        const pin = storageGet(PIN_KEY);
        if (pin && /^[0-9]{4}$/.test(pin)) this.unlock(pin);
        this.menuChanged();
        break;
      }
      case 'settings':
        this.settings = msg.settings;
        this.menuChanged();
        break;
      case 'gm':
        this.gm = msg.ok;
        this.gmText = msg.text;
        if (msg.ok && this.pendingPin) storageSet(PIN_KEY, this.pendingPin);
        // Eine gemerkte Zahl, die nicht mehr stimmt, wird vergessen.
        else if (!msg.ok && this.pendingPin && storageGet(PIN_KEY) === this.pendingPin) storageRemove(PIN_KEY);
        this.pendingPin = '';
        this.menuChanged();
        break;
      case 'stats':
        this.stats = msg;
        this.menuChanged();
        break;
      case 'slots':
        this.slots = msg;
        this.menuChanged();
        break;
      case 'restart': {
        // Ein neues Spiel oder ein geladener Stand: kurz Bescheid sagen, dann neu anmelden.
        const ws = this.ws;
        this.phase = 'reconnecting';
        this.events.onNotice(msg.text, false);
        window.setTimeout(() => {
          if (this.ws === ws && this.phase === 'reconnecting') this.join();
        }, RESTART_MS);
        break;
      }
      case 'boss':
        this.boss = msg.boss;
        this.bossAt = performance.now();
        for (const listener of this.listeners.boss) listener();
        break;
      case 'ranking':
        this.ranking = msg.ranking;
        for (const listener of this.listeners.ranking) listener();
        break;
      case 'sea':
        this.sea = msg.things;
        this.weather = msg.weather;
        break;
      case 'quests':
        this.quests = msg.quests;
        this.questsAt = performance.now();
        this.questsVersion++;
        for (const listener of this.listeners.quests) listener();
        break;
      case 'scene':
        this.onScene(msg);
        break;
      case 'sayings':
        this.fencing = { ...this.fencing, own: msg.own };
        this.onSayings();
        break;
      case 'duel':
        this.onDuel(msg.duel);
        break;
      case 'cardTable':
        this.onCardTable(msg.table);
        break;
      case 'cardTables':
        this.cardTables = msg.tables;
        for (const listener of this.listeners.cards) listener();
        break;
      case 'puzzle':
        this.onPuzzle(msg.puzzle);
        break;
      case 'you':
        this.you = msg.you;
        for (const listener of this.listeners.you) listener();
        break;
      case 'failed':
        for (const listener of this.listeners.failed) listener(msg.text);
        break;
      case 'bays':
        this.bays = msg.bays;
        this.hideouts = msg.hideouts;
        this.baysVersion++;
        break;
      case 'island':
        this.island = msg.island;
        for (const listener of this.listeners.island) listener();
        break;
      case 'roster':
        this.setShips(msg.ships);
        break;
      case 'state':
        this.buffer?.push(msg.tick, msg.ships, performance.now(), msg.balls, msg.wind);
        break;
      case 'fired':
        this.firedAt = performance.now();
        this.reload[msg.side] = performance.now() + msg.reloadMs;
        this.reload.durationMs = msg.reloadMs;
        break;
      case 'fx':
        // Die Anzeige läuft ein Stück hinterher, also auch der Knall dazu.
        window.setTimeout(() => this.onFx(msg), this.delayMs);
        break;
      case 'toast':
        this.onToast(msg.text, msg.say);
        break;
      case 'signal':
        // Je Kapitän zählt nur sein letztes Signal.
        this.signals = [...this.signals.filter((signal) => signal.from !== msg.from), { ...msg, at: performance.now() }];
        this.onSignal(msg);
        break;
      case 'error':
        if (this.started || msg.code === 'version') {
          this.phase = 'stopped';
          this.events.onNotice(msg.text, true);
        } else {
          this.phase = 'login';
          this.events.onLoginError(msg.text);
        }
        this.ws?.close();
        break;
    }
  }

  private handleClose(): void {
    if (this.phase === 'stopped' || this.phase === 'login') return;
    if (!this.started) {
      this.phase = 'login';
      this.events.onLoginError('Der Server antwortet nicht. Läuft er noch?');
      return;
    }
    this.phase = 'reconnecting';
    this.events.onNotice('Verbindung verloren. Ich versuche es wieder …', false);
    window.setTimeout(() => {
      if (this.phase === 'reconnecting') this.open();
    }, RECONNECT_MS);
  }

  private setShips(ships: ShipInfo[]): void {
    this.ships = new Map(ships.map((s) => [s.id, s]));
    this.rosterVersion++;
  }
}
