// Spielregeln und Simulation. Läuft ohne Phaser und ohne Netzwerk,
// damit sich alles hier direkt testen lässt.

import { randomBytes } from 'node:crypto';
import {
  nameKey,
  sanitizeName,
  type ErrorCode,
  type GoodInfo,
  type PlayerInfo,
  type PortInfo,
  type Rudder,
  type Sails,
  type ShipState,
  type TradeAction,
  type YouState,
} from '../../shared/protocol.ts';
import type { Config, ShipType } from './config.ts';
import { buildPorts } from './ports.ts';
import { World } from './world.ts';

/** Anzahl der Schiffsfarben, zwischen denen der Server abwechselt. */
const LOOK_COUNT = 6;
/** So viele abgemeldete Kapitäne merkt sich der Server höchstens. */
const MAX_REMEMBERED_PLAYERS = 64;

export interface Player {
  id: number;
  name: string;
  key: string;
  token: string;
  look: number;
  online: boolean;
  shipType: string;
  x: number;
  y: number;
  heading: number;
  speed: number;
  rudder: Rudder;
  sails: Sails;
  gold: number;
  /** Menge je Ware im Laderaum. Waren mit Menge 0 stehen nicht drin. */
  cargo: Record<string, number>;
  /** Tick, in dem der Spieler zuletzt verbunden war. */
  lastSeen: number;
}

/** Warum ein Handel nicht geklappt hat. */
export type TradeProblem = 'offline' | 'port' | 'good' | 'range' | 'gold' | 'space' | 'nothing';

export type TradeResult =
  | { ok: true; amount: number; gold: number }
  | { ok: false; problem: TradeProblem };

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
}

export interface SaveData {
  version: 1;
  nextId: number;
  players: SavedPlayer[];
}

export type JoinResult =
  | { ok: true; player: Player; resumed: boolean; wasOnline: boolean }
  | { ok: false; code: ErrorCode };

export class Game {
  readonly world: World;
  readonly tickRate: number;
  readonly maxPlayers: number;
  readonly tradeRange: number;
  readonly goods: GoodInfo[];
  readonly ports: PortInfo[];
  tick = 0;
  /** true, sobald sich etwas geändert hat, das gespeichert werden sollte. */
  dirty = false;

  private readonly ships: Record<string, ShipType>;
  private readonly startShip: string;
  private readonly startGold: number;
  private readonly players = new Map<number, Player>();
  private nextId = 1;

  constructor(config: Config) {
    this.world = new World(config.world);
    this.tickRate = config.game.tickRate;
    this.maxPlayers = config.game.maxPlayers;
    this.ships = config.ships;
    this.startShip = config.game.startShip;
    this.startGold = config.game.startGold;
    this.tradeRange = config.game.tradeRange;
    this.goods = Object.entries(config.goods).map(([id, good]) => ({ id, name: good.name }));
    this.ports = buildPorts(config.ports, this.world);
  }

  getPlayer(id: number): Player | undefined {
    return this.players.get(id);
  }

  onlinePlayers(): Player[] {
    return [...this.players.values()].filter((p) => p.online);
  }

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
      this.dirty = true;
      return { ok: true, player: existing, resumed: true, wasOnline };
    }

    if (this.onlinePlayers().length >= this.maxPlayers) return { ok: false, code: 'full' };

    const id = this.nextId++;
    const spawn = this.pickSpawn();
    const player: Player = {
      id,
      name,
      key,
      token: randomBytes(16).toString('hex'),
      look: (id - 1) % LOOK_COUNT,
      online: true,
      shipType: this.startShip,
      x: spawn.x,
      y: spawn.y,
      // Alle schauen zu Beginn zur Kartenmitte.
      heading: Math.atan2(this.world.pixelHeight / 2 - spawn.y, this.world.pixelWidth / 2 - spawn.x),
      speed: 0,
      rudder: 0,
      sails: 0,
      gold: this.startGold,
      cargo: {},
      lastSeen: this.tick,
    };
    this.players.set(id, player);
    this.forgetOldPlayers();
    this.dirty = true;
    return { ok: true, player, resumed: false, wasOnline: false };
  }

  /** Verbindung weg: Das Schiff verschwindet vom Meer, der Stand bleibt. */
  leave(id: number): void {
    const player = this.players.get(id);
    if (!player) return;
    player.online = false;
    player.lastSeen = this.tick;
    player.rudder = 0;
    player.sails = 0;
    player.speed = 0;
    this.dirty = true;
  }

  setInput(id: number, rudder: Rudder, sails: Sails): void {
    const player = this.players.get(id);
    if (!player || !player.online) return;
    player.rudder = rudder;
    player.sails = sails;
  }

  /** Ein Simulationsschritt für alle Schiffe auf See. */
  step(): void {
    const dt = 1 / this.tickRate;
    this.tick++;
    for (const player of this.players.values()) {
      if (!player.online) continue;
      this.stepShip(player, dt);
      if (player.speed > 0) this.dirty = true;
    }
  }

  // -------------------------------------------------------------------------
  // Handel
  // -------------------------------------------------------------------------

  cargoUsed(player: Player): number {
    return Object.values(player.cargo).reduce((sum, n) => sum + n, 0);
  }

  cargoCapacity(player: Player): number {
    return this.ships[player.shipType]?.cargoCapacity ?? 0;
  }

  youState(player: Player): YouState {
    return { gold: player.gold, cargo: { ...player.cargo }, capacity: this.cargoCapacity(player) };
  }

  /**
   * Kaufen oder Verkaufen. Reichen Gold, Platz oder Ladung nicht für die
   * ganze Menge, wird so viel gehandelt wie möglich.
   */
  trade(id: number, portId: string, goodId: string, action: TradeAction, wanted: number): TradeResult {
    const player = this.players.get(id);
    if (!player || !player.online) return { ok: false, problem: 'offline' };
    const port = this.ports.find((p) => p.id === portId);
    if (!port) return { ok: false, problem: 'port' };
    // Object.hasOwn: Namen wie "constructor" dürfen nicht als Ware durchgehen.
    const price = Object.hasOwn(port.prices, goodId) ? port.prices[goodId] : undefined;
    if (!price) return { ok: false, problem: 'good' };
    if (!Number.isInteger(wanted) || wanted < 1) return { ok: false, problem: 'nothing' };
    if (Math.hypot(player.x - port.dock.x, player.y - port.dock.y) > this.tradeRange) {
      return { ok: false, problem: 'range' };
    }

    const owned = Object.hasOwn(player.cargo, goodId) ? (player.cargo[goodId] ?? 0) : 0;
    if (action === 'buy') {
      const space = this.cargoCapacity(player) - this.cargoUsed(player);
      if (space < 1) return { ok: false, problem: 'space' };
      const affordable = Math.floor(player.gold / price.buy);
      if (affordable < 1) return { ok: false, problem: 'gold' };
      const amount = Math.min(wanted, space, affordable);
      player.gold -= amount * price.buy;
      player.cargo[goodId] = owned + amount;
      this.dirty = true;
      return { ok: true, amount, gold: -amount * price.buy };
    }

    if (owned < 1) return { ok: false, problem: 'nothing' };
    const amount = Math.min(wanted, owned);
    player.gold += amount * price.sell;
    if (owned - amount > 0) player.cargo[goodId] = owned - amount;
    else delete player.cargo[goodId];
    this.dirty = true;
    return { ok: true, amount, gold: amount * price.sell };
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
      })),
    };
  }

  /**
   * Übernimmt einen Spielstand. Jeder Eintrag wird geprüft. Was nicht passt,
   * wird übersprungen oder berichtigt, damit eine alte oder von Hand geänderte
   * Datei den Server nicht aus dem Tritt bringt. Gibt die Zahl der Kapitäne zurück.
   */
  importState(raw: unknown): number {
    if (typeof raw !== 'object' || raw === null) return 0;
    const data = raw as { players?: unknown; nextId?: unknown };
    if (!Array.isArray(data.players)) return 0;

    const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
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
      const radius = this.ships[shipType]?.radius ?? 0;
      // Hat sich die Karte geändert, landet das Schiff im nächsten freien Wasser.
      const place = this.world.resolveCircle(
        finite(entry.x) ? entry.x : this.world.pixelWidth / 2,
        finite(entry.y) ? entry.y : this.world.pixelHeight / 2,
        radius,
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

      this.players.set(id, {
        id,
        name,
        key,
        token,
        look: finite(entry.look) ? Math.abs(Math.floor(entry.look)) % LOOK_COUNT : (id - 1) % LOOK_COUNT,
        online: false,
        shipType,
        x: place.x,
        y: place.y,
        heading: finite(entry.heading) ? entry.heading : 0,
        speed: 0,
        rudder: 0,
        sails: 0,
        gold: finite(entry.gold) ? Math.max(0, Math.floor(entry.gold)) : this.startGold,
        cargo,
        lastSeen: 0,
      });
      highestId = Math.max(highestId, id);
    }

    const savedNext = finite(data.nextId) && Number.isInteger(data.nextId) ? data.nextId : 1;
    this.nextId = Math.max(this.nextId, savedNext, highestId + 1);
    return this.players.size;
  }

  private stepShip(p: Player, dt: number): void {
    const type = this.ships[p.shipType];
    if (!type) return;

    const target = type.maxSpeed * (type.sailSpeedFactors[p.sails] ?? 0);
    if (p.speed < target) p.speed = Math.min(target, p.speed + type.acceleration * dt);
    else if (p.speed > target) p.speed = Math.max(target, p.speed - type.deceleration * dt);

    // Je schneller das Schiff, desto besser wirkt das Ruder. Ein Rest bleibt
    // auch im Stand, damit man sich von einer Küste wegdrehen kann.
    const turnFactor = type.minTurnFactor + (1 - type.minTurnFactor) * (p.speed / type.maxSpeed);
    p.heading += p.rudder * type.turnRate * turnFactor * dt;
    if (p.heading > Math.PI) p.heading -= 2 * Math.PI;
    else if (p.heading < -Math.PI) p.heading += 2 * Math.PI;

    const x = p.x + Math.cos(p.heading) * p.speed * dt;
    const y = p.y + Math.sin(p.heading) * p.speed * dt;
    const resolved = this.world.resolveCircle(x, y, type.radius);
    p.x = resolved.x;
    p.y = resolved.y;
    if (resolved.hit) p.speed = Math.max(0, p.speed - type.groundingDrag * dt);
  }

  playerInfos(): PlayerInfo[] {
    return this.onlinePlayers().map((p) => ({ id: p.id, name: p.name, look: p.look }));
  }

  shipStates(): ShipState[] {
    return this.onlinePlayers().map((p) => ({
      id: p.id,
      x: Math.round(p.x * 10) / 10,
      y: Math.round(p.y * 10) / 10,
      h: Math.round(p.heading * 1000) / 1000,
      v: Math.round(p.speed),
      s: p.sails,
    }));
  }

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
