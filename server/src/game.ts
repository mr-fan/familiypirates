// Spielregeln und Simulation. Läuft ohne Phaser und ohne Netzwerk,
// damit sich alles hier direkt testen lässt.

import { randomBytes } from 'node:crypto';
import {
  nameKey,
  sanitizeName,
  type ErrorCode,
  type PlayerInfo,
  type Rudder,
  type Sails,
  type ShipState,
} from '../../shared/protocol.ts';
import type { Config, ShipType } from './config.ts';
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
  /** Tick, in dem der Spieler zuletzt verbunden war. */
  lastSeen: number;
}

export type JoinResult =
  | { ok: true; player: Player; resumed: boolean; wasOnline: boolean }
  | { ok: false; code: ErrorCode };

export class Game {
  readonly world: World;
  readonly tickRate: number;
  readonly maxPlayers: number;
  tick = 0;

  private readonly ships: Record<string, ShipType>;
  private readonly startShip: string;
  private readonly players = new Map<number, Player>();
  private nextId = 1;

  constructor(config: Config) {
    this.world = new World(config.world);
    this.tickRate = config.game.tickRate;
    this.maxPlayers = config.game.maxPlayers;
    this.ships = config.ships;
    this.startShip = config.game.startShip;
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
      lastSeen: this.tick,
    };
    this.players.set(id, player);
    this.forgetOldPlayers();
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
      if (player.online) this.stepShip(player, dt);
    }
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
