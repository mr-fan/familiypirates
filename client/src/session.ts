// Verbindung zum Server und alles, was der Client vom Spiel weiß.
// Der Client entscheidet nichts: Er schickt Eingaben und zeigt an, was kommt.

import {
  PROTOCOL_VERSION,
  nameKey,
  type BayInfo,
  type BossInfo,
  type BuildOption,
  type DiplomacyInfo,
  type ClientMsg,
  type FireSide,
  type FxMsg,
  type GoodInfo,
  type IslandInfo,
  type MusicList,
  type PortInfo,
  type PortPrice,
  type QuestsInfo,
  type RankEntry,
  type Rudder,
  type SceneMsg,
  type Sails,
  type ServerMsg,
  type ShipInfo,
  type ShipOffer,
  type ShipState,
  type TradeAction,
  type WorldInfo,
  type YouState,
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
    buildings: {},
    storage: {},
    storageCapacity: 0,
    map: { hints: [], target: null },
    reputation: { england: 0, spanien: 0, frankreich: 0, holland: 0 },
    letters: [],
  };
  /** Nationen, ihre Feinde und was Kaperbrief und Begnadigung kosten. */
  diplomacy: DiplomacyInfo = { nations: [], letterPrice: 0, pardonGoldPerPoint: 0, bounty: 0 };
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
  /** Wann (eigene Uhr) das eigene Schiff zuletzt geschossen hat. Für die Kampfmusik. */
  firedAt = -Infinity;
  /** Die gemeinsamen Aufgaben: Schatzkarte, gesuchte Ware, Schatzflotte, Gerüchte. */
  quests: QuestsInfo = {
    hunt: null,
    piecePrice: 0,
    pieceSellPrice: 0,
    giveRange: 0,
    digRange: 0,
    demand: null,
    fleet: null,
    rumours: [],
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
  baysVersion = 0;
  bayRange = 0;
  hirePrice = 0;
  /** Die gemeinsame Pirateninsel. */
  island: IslandInfo | null = null;
  private readonly listeners: {
    you: (() => void)[];
    island: (() => void)[];
    quests: (() => void)[];
    boss: (() => void)[];
    ranking: (() => void)[];
    failed: ((text: string) => void)[];
  } = { you: [], island: [], quests: [], boss: [], ranking: [], failed: [] };
  /** Wird aufgerufen, wenn der Server ein Szenenbild zeigen lässt (z. B. Schatz gefunden). */
  onScene: (scene: SceneMsg) => void = () => {};
  /** Bis wann (eigene Uhr) die linke und rechte Breitseite nachladen, und wie lange das dauert. */
  reload = { left: 0, right: 0, durationMs: 1 };
  /** Wird aufgerufen, wenn es etwas zu zeigen gibt: Treffer, Einschlag, versenktes Schiff. */
  onFx: (fx: FxMsg) => void = () => {};
  /** Wird aufgerufen, wenn der Server eine kurze Meldung für diesen Spieler hat. */
  onToast: (text: string) => void = () => {};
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
  onBoss(listener: () => void): void {
    this.listeners.boss.push(listener);
  }

  /** Meldet sich, wenn sich die Rangliste geändert hat. */
  onRanking(listener: () => void): void {
    this.listeners.ranking.push(listener);
  }

  buyLetter(): void {
    if (this.phase === 'playing') this.send({ type: 'buyLetter' });
  }

  pardon(): void {
    if (this.phase === 'playing') this.send({ type: 'pardon' });
  }

  /** Der Preis, der in diesem Hafen gerade gilt: Eine gesuchte Ware bringt mehr. */
  priceAt(port: PortInfo, goodId: string): PortPrice | undefined {
    const demand = this.quests.demand;
    if (demand && demand.portId === port.id && demand.goodId === goodId) return { buy: demand.buy, sell: demand.sell };
    return Object.hasOwn(port.prices, goodId) ? port.prices[goodId] : undefined;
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

    ws.onopen = () => {
      const token = storageGet(`piraten.token.${nameKey(this.name)}`);
      this.send(
        token
          ? { type: 'join', protocol: PROTOCOL_VERSION, name: this.name, token }
          : { type: 'join', protocol: PROTOCOL_VERSION, name: this.name },
      );
    };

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
        this.baysVersion++;
        this.island = msg.island;
        this.quests = msg.quests;
        this.questsVersion++;
        this.diplomacy = msg.diplomacy;
        this.boss = msg.boss;
        this.bossAt = performance.now();
        this.ranking = msg.ranking;
        this.music = msg.music;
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
      case 'quests':
        this.quests = msg.quests;
        this.questsVersion++;
        for (const listener of this.listeners.quests) listener();
        break;
      case 'scene':
        this.onScene(msg);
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
        this.onToast(msg.text);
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
