// Spielregeln und Simulation. Läuft ohne Phaser und ohne Netzwerk,
// damit sich alles hier direkt testen lässt.

import { randomBytes } from 'node:crypto';
import {
  nameKey,
  sanitizeName,
  type BallState,
  type ErrorCode,
  type FireSide,
  type FxMsg,
  type GoodInfo,
  type Nation,
  type PortInfo,
  type RankEntry,
  type Rudder,
  type Sails,
  type ScenePicture,
  type ShipInfo,
  type ShipKind,
  type ShipState,
  type TradeAction,
  type YouState,
} from '../../shared/protocol.ts';
import { Boss, type SavedBoss } from './boss.ts';
import type { CombatConfig, Config, FameConfig, ShipType } from './config.ts';
import { Diplomacy, emptyReputation } from './diplomacy.ts';
import { Economy, type SavedIsland } from './economy.ts';
import { Nav } from './nav.ts';
import { NpcDirector, type Npc } from './npc.ts';
import { buildPorts } from './ports.ts';
import { Quests, type SavedQuests } from './quests.ts';
import { Wind, normalizeAngle } from './wind.ts';
import { World } from './world.ts';

/** Anzahl der Schiffsfarben für Spieler (Rot, Blau, Gelb, Grün). */
const PLAYER_LOOKS = 4;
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

export function emptyDeeds(): Deeds {
  return { loot: 0, pirates: 0, treasures: 0, relatives: 0, galleons: 0, boss: 0 };
}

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
  deeds: Deeds;
  /** Tick, in dem der Spieler zuletzt verbunden war. */
  lastSeen: number;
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
  | { type: 'you'; playerId: number }
  | { type: 'toast'; playerId: number; text: string }
  | { type: 'toastAll'; text: string }
  | { type: 'scene'; playerId: number; picture: ScenePicture; title: string; text: string }
  | { type: 'fired'; playerId: number; side: 'left' | 'right'; reloadMs: number }
  | { type: 'fx'; kind: FxMsg['kind']; x: number; y: number; id?: number };

/** Warum ein Handel nicht geklappt hat. */
export type TradeProblem = 'offline' | 'port' | 'good' | 'range' | 'gold' | 'space' | 'nothing' | 'closed';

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
  hp: number;
  upgrades: Record<string, number>;
  crew: number;
  bayId: number;
  buildings: Record<string, number>;
  storage: Record<string, number>;
  reputation: Record<Nation, number>;
  letters: Nation[];
  deeds: Deeds;
}

export interface SaveData {
  version: 1;
  nextId: number;
  players: SavedPlayer[];
  island: SavedIsland;
  quests: SavedQuests;
  boss: SavedBoss;
}

export type JoinResult =
  | { ok: true; player: Player; resumed: boolean; wasOnline: boolean }
  | { ok: false; code: ErrorCode };

export class Game {
  readonly world: World;
  readonly nav: Nav;
  readonly wind: Wind;
  readonly tickRate: number;
  readonly maxPlayers: number;
  readonly tradeRange: number;
  readonly bayRange: number;
  readonly hirePrice: number;
  readonly pvp: boolean;
  readonly combat: CombatConfig;
  readonly goods: GoodInfo[];
  readonly ports: PortInfo[];
  /** Zufallszahlen von 0 bis 1. In Tests austauschbar, damit sie wiederholbar sind. */
  readonly random: () => number;
  readonly npcs: NpcDirector;
  readonly economy: Economy;
  readonly quests: Quests;
  readonly diplomacy: Diplomacy;
  readonly boss: Boss;
  tick = 0;
  /** true, sobald sich etwas geändert hat, das gespeichert werden sollte. */
  dirty = false;

  private readonly ships: Record<string, ShipType>;
  private readonly startShip: string;
  private readonly startGold: number;
  private readonly sinkCrewLoss: number;
  private readonly fame: FameConfig;
  private readonly players = new Map<number, Player>();
  private nextId = 1;
  private balls: Ball[] = [];
  private nextBallId = 1;
  private events: GameEvent[] = [];

  constructor(config: Config, random: () => number = Math.random) {
    this.random = random;
    this.world = new World(config.world);
    this.nav = new Nav(this.world);
    this.wind = new Wind(config.game.wind, random);
    this.tickRate = config.game.tickRate;
    this.maxPlayers = config.game.maxPlayers;
    this.pvp = config.game.pvp;
    this.combat = config.game.combat;
    this.ships = config.ships;
    this.startShip = config.game.startShip;
    this.startGold = config.game.startGold;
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
    this.boss = new Boss(this, config);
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
      this.dirty = true;
      return { ok: true, player: existing, resumed: true, wasOnline };
    }

    if (this.onlinePlayers().length >= this.maxPlayers) return { ok: false, code: 'full' };

    const id = this.nextId++;
    const spawn = this.pickSpawn();
    const player: Player = {
      id,
      kind: 'player',
      name,
      key,
      token: randomBytes(16).toString('hex'),
      look: (id - 1) % PLAYER_LOOKS,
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
      deeds: emptyDeeds(),
      lastSeen: this.tick,
    };
    this.players.set(id, player);
    this.economy.refresh(player);
    this.economy.assignBay(player);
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

  // -------------------------------------------------------------------------
  // Ein Simulationsschritt
  // -------------------------------------------------------------------------

  step(): void {
    const dt = 1 / this.tickRate;
    this.tick++;
    this.wind.step(dt);
    this.npcs.step(dt);
    this.economy.step(dt);
    this.quests.step(dt);
    this.boss.step(dt);

    for (const player of this.players.values()) {
      if (!player.online) continue;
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

    for (const vessel of this.activeVessels()) {
      this.stepVessel(vessel, dt);
      if (vessel.kind === 'player' && vessel.speed > 0) this.dirty = true;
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

    const target = type.maxSpeed * (type.sailSpeedFactors[v.sails] ?? 0) * this.wind.speedFactor(v.heading);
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
    return this.economy.portAt(v) !== undefined || this.economy.bayAt(v) !== undefined;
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
    if (ownerKind === 'player') return target.kind === 'player' ? this.pvp : true;
    if (ownerKind === 'pirate') return target.kind !== 'pirate';
    // Handelsschiffe und Patrouillen halten zusammen.
    return target.kind === 'player' || target.kind === 'pirate';
  }

  /** Spieler möchte feuern. Gibt zurück, ob mindestens eine Seite geschossen hat. */
  firePlayer(id: number, side: FireSide): boolean {
    const player = this.players.get(id);
    if (!player || !player.online || player.sunkFor > 0) return false;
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

  private damage(target: Vessel, ball: Ball): void {
    target.hp -= this.combat.ballDamage;
    const shooter = ball.creditId ? this.players.get(ball.creditId) : undefined;

    if (target.kind !== 'player') {
      const npc = target as Npc;
      if (shooter) {
        npc.lootShares.add(shooter.id);
        npc.lastHitBy = shooter.id;
      }
      // Handelsschiffe und Patrouillen wehren sich, und Patrouillen in
      // Sichtweite jagen den Angreifer. Piraten kämpfen ohnehin.
      if (npc.kind !== 'pirate' && ball.ownerKind !== 'tower') this.npcs.reportAttack(npc, ball.ownerId);
      if (npc.hp <= 0) this.sinkNpc(npc);
      return;
    }

    const player = target as Player;
    this.dirty = true;
    if (player.hp <= 0) this.sinkPlayer(player, shooter);
  }

  private sinkNpc(npc: Npc): void {
    this.emit({ type: 'fx', kind: 'sunk', x: Math.round(npc.x), y: Math.round(npc.y), id: npc.id });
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
      const gold = goldLow + Math.floor(this.random() * (goldHigh - goldLow + 1));
      const share = Math.floor(gold / sharers.length);
      let rest = gold - share * sharers.length;
      if (rest > 0 && this.economy.addToTreasury(rest)) rest = 0;

      const [cargoLow, cargoHigh] = npc.def.lootCargo;
      const units = cargoLow + Math.floor(this.random() * (cargoHigh - cargoLow + 1));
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
        const myCargo = gotCargo.get(p.id) ?? 0;
        const parts = [`${myGold} Gold`];
        if (myCargo > 0 && good) parts.push(`${myCargo} ${good.name}`);
        const shared = sharers.length > 1 ? ' (geteilt)' : '';
        this.emit({ type: 'toast', playerId: p.id, text: `${npc.name} versenkt! Beute${shared}: ${parts.join(' und ')}.` });
        this.emit({ type: 'you', playerId: p.id });
      }
      this.dirty = true;
      this.emit({ type: 'ranking' });
    }
    this.npcs.kill(npc);
    this.diplomacy.onNpcSunk(npc, sharers);
    this.quests.onNpcSunk(npc, sharers, lastHit);
    this.boss.onNpcSunk(npc, sharers);
  }

  private sinkPlayer(player: Player, by: Player | undefined): void {
    this.emit({ type: 'fx', kind: 'sunk', x: Math.round(player.x), y: Math.round(player.y), id: player.id });
    // Kindgerecht: Es geht nur ein Teil der Ladung verloren, nie das Gold.
    const lost: string[] = [];
    for (const good of this.goods) {
      const owned = Object.hasOwn(player.cargo, good.id) ? (player.cargo[good.id] ?? 0) : 0;
      const amount = Math.ceil(owned * this.combat.sinkCargoLoss);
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
    const crewLost = Math.min(player.crew - 1, Math.ceil(player.crew * this.sinkCrewLoss));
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
    for (const port of this.ports) {
      const distance = Math.hypot(player.x - port.dock.x, player.y - port.dock.y);
      if (distance < best) {
        best = distance;
        place = port.dock;
        portName = port.name;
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
      buildings: { ...player.buildings },
      storage: { ...player.storage },
      storageCapacity: this.economy.storageCapacity(player),
      map: this.quests.mapState(player),
      reputation: { ...player.reputation },
      letters: [...player.letters],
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
    // Der Preis, der gerade gilt: Eine gesuchte Ware bringt mehr.
    const price = this.quests.priceAt(port, goodId);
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
    // Wer bringt, was eine Stadt dringend sucht, macht sich bei ihrer Nation beliebt.
    if (this.quests.isDemanded(port, goodId)) this.diplomacy.onDelivery(player, port.flag, amount);
    return { ok: true, amount, gold: amount * price.sell };
  }

  // -------------------------------------------------------------------------
  // Meldungen an die Clients
  // -------------------------------------------------------------------------

  /** Alle Spieler, die verbunden sind, und alle Computerschiffe auf See. */
  shipInfos(): ShipInfo[] {
    const list: ShipInfo[] = [];
    for (const p of this.players.values()) {
      if (p.online) list.push({ id: p.id, name: p.name, kind: p.kind, look: p.look, model: p.stats.model, nation: '', maxHp: p.stats.hull });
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
    const victory = this.boss.defeated ? fame.victory : 0;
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
        online: p.online,
        fame: Math.round(loot + deeds + base + island),
        loot,
        deeds: Math.round(deeds),
        base,
        island,
        pirates: d.pirates,
        treasures: d.treasures,
        relatives: d.relatives,
        galleons: d.galleons,
        boss: d.boss,
      };
    });
    return list.sort((a, b) => b.fame - a.fame || a.id - b.id).slice(0, 12);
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
        deeds: { ...p.deeds },
      })),
      island: this.economy.exportIsland(),
      quests: this.quests.exportState(),
      boss: this.boss.exportState(),
    };
  }

  /**
   * Übernimmt einen Spielstand. Jeder Eintrag wird geprüft. Was nicht passt,
   * wird übersprungen oder berichtigt, damit eine alte oder von Hand geänderte
   * Datei den Server nicht aus dem Tritt bringt. Gibt die Zahl der Kapitäne zurück.
   */
  importState(raw: unknown): number {
    if (typeof raw !== 'object' || raw === null) return 0;
    const data = raw as { players?: unknown; nextId?: unknown; island?: unknown; quests?: unknown; boss?: unknown };
    if (!Array.isArray(data.players)) return 0;
    this.economy.importIsland(data.island);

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
      const type = this.ships[shipType];
      // Hat sich die Karte geändert, landet das Schiff im nächsten freien Wasser.
      const place = this.world.resolveCircle(
        finite(entry.x) ? entry.x : this.world.pixelWidth / 2,
        finite(entry.y) ? entry.y : this.world.pixelHeight / 2,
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

      const player: Player = {
        id,
        kind: 'player',
        name,
        key,
        token,
        look: finite(entry.look) ? Math.abs(Math.floor(entry.look)) % PLAYER_LOOKS : (id - 1) % PLAYER_LOOKS,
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
        deeds: emptyDeeds(),
        lastSeen: 0,
      };
      // Ältere Spielstände kennen weder Ansehen noch Taten: Dann beginnt beides bei null.
      player.reputation = this.diplomacy.cleanReputation(entry.reputation);
      player.letters = this.diplomacy.cleanLetters(entry.letters, player.reputation);
      if (typeof entry.deeds === 'object' && entry.deeds !== null) {
        for (const key of Object.keys(player.deeds) as (keyof Deeds)[]) {
          const value = (entry.deeds as Record<string, unknown>)[key];
          if (finite(value) && value >= 0) player.deeds[key] = Math.floor(value);
        }
      }
      this.economy.refresh(player);
      this.economy.claimBay(player);
      this.players.set(id, player);
      highestId = Math.max(highestId, id);
    }

    // Erst jetzt: Die Kartenteile gehören Kapitänen, die dafür bekannt sein müssen.
    this.quests.importState(data.quests);
    this.boss.importState(data.boss);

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
