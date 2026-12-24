// Computergesteuerte Schiffe: Handelsschiffe, Piraten und Patrouillen.
// Sie fahren mit denselben Regeln wie die Spieler. Die Steuerung hier
// entscheidet nur, was ein Kapitän auch könnte: Ruder, Segel, Feuern.

import type { PortInfo } from '../../shared/protocol.ts';
import type { NpcDef } from './config.ts';
import type { Game, Vessel } from './game.ts';
import type { Point } from './nav.ts';
import { normalizeAngle } from './wind.ts';

/** Computerschiffe bekommen Nummern weit über denen der Spieler. */
const FIRST_NPC_ID = 100_000;
/** Ein Wegpunkt gilt als erreicht, wenn das Schiff so nah ist (Pixel). */
const WAYPOINT_REACHED = 80;
/** Handelsschiffe halten im Hafen schon in diesem Abstand zum Becken-Mittelpunkt. */
const DOCK_REACHED = 100;
/** Patrouillen entfernen sich höchstens so weit von ihrem Hafen (Pixel). */
const PATROL_LEASH = 1300;
/** Patrouillen suchen ihre Wegpunkte in diesem Umkreis um den Hafen (Pixel). */
const PATROL_RADIUS = 650;
/** Piraten tauchen mindestens so weit von Spielern entfernt auf (Pixel). */
const PIRATE_SPAWN_DISTANCE = 900;
/** Piraten halten beim Kreuzen diesen Abstand zu den Häfen (Pixel). */
const PIRATE_PORT_DISTANCE = 700;
/** So lange dreht ein aufgelaufenes Schiff vom Land weg, bevor es neu plant (Sekunden). */
const ESCAPE_SECONDS = 1.6;
/** Ab so vielen Sekunden ohne Vorankommen sucht ein Schiff einen neuen Weg. */
const STUCK_REPLAN = 6;
/** Ab so vielen Sekunden ohne Vorankommen wird es neu eingesetzt. */
const STUCK_RESET = 20;

export interface Npc extends Vessel {
  kind: 'merchant' | 'pirate' | 'patrol';
  def: NpcDef;
  alive: boolean;
  /** Sekunden, bis ein neues Schiff dieser Art erscheint. */
  respawnIn: number;
  /** Heimathafen einer Patrouille. */
  home: PortInfo | null;
  path: Point[];
  /** Sekunden, die das Schiff noch im Hafen liegt. */
  wait: number;
  /**
   * Schiffe, auf die dieses Schiff gerade böse ist, mit den Sekunden, die das
   * noch anhält. Handelsschiffe wehren sich so gegen den, der sie beschossen
   * hat. Patrouillen jagen so den, dessen Angriff sie gesehen haben.
   */
  grudges: Map<number, number>;
  /** Spieler, die getroffen haben und sich die Beute teilen. */
  lootShares: Set<number>;
  lastHitBy: number;
  stuckFor: number;
  stuckX: number;
  stuckY: number;
  /** Sekunden, die das Schiff noch vom Land wegdreht, und in welche Richtung. */
  escapeFor: number;
  escapeHeading: number;
}

export class NpcDirector {
  readonly list: Npc[] = [];
  private readonly game: Game;

  constructor(game: Game, defs: Record<string, NpcDef>) {
    this.game = game;
    let id = FIRST_NPC_ID;
    for (const def of Object.values(defs)) {
      // Patrouillen gibt es je Hafen, alle anderen einmal für die ganze Karte.
      const homes: (PortInfo | null)[] = def.behavior === 'patrol' ? game.ports : [null];
      for (const home of homes) {
        for (let i = 0; i < def.count; i++) {
          this.list.push({
            id: id++,
            kind: def.behavior,
            name: home ? `${def.name} ${home.nation}` : def.name,
            look: 0,
            shipType: def.ship,
            x: 0,
            y: 0,
            heading: 0,
            speed: 0,
            rudder: 0,
            sails: 0,
            hp: 0,
            reloadLeft: 0,
            reloadRight: 0,
            protectedFor: 0,
            aground: false,
            def,
            alive: false,
            // Gestaffelt, damit nicht alle im selben Augenblick erscheinen.
            respawnIn: 0.2 + this.list.length * 0.3,
            home,
            path: [],
            wait: 0,
            grudges: new Map(),
            lootShares: new Set(),
            lastHitBy: 0,
            stuckFor: 0,
            stuckX: 0,
            stuckY: 0,
            escapeFor: 0,
            escapeHeading: 0,
          });
        }
      }
    }
  }

  step(dt: number): void {
    for (const npc of this.list) {
      if (!npc.alive) {
        npc.respawnIn -= dt;
        if (npc.respawnIn <= 0) this.spawn(npc);
        continue;
      }
      for (const [id, left] of npc.grudges) {
        if (left - dt <= 0) npc.grudges.delete(id);
        else npc.grudges.set(id, left - dt);
      }
      if (!this.escapeLand(npc, dt)) {
        const enemy = this.pickEnemy(npc);
        if (enemy) this.engage(npc, enemy);
        else this.cruise(npc, dt);
        this.avoidLand(npc);
      }
      this.fireWhenBearing(npc);
      this.checkStuck(npc, dt);
    }
  }

  /**
   * Ein Spieler hat ein Handelsschiff oder eine Patrouille getroffen. Das
   * Opfer wehrt sich, und jede Patrouille, die das sehen konnte, jagt ihn.
   * Ohne Zeugen bleibt der Angriff ohne Folgen.
   */
  reportAttack(victim: Npc, attackerId: number): void {
    const combat = this.game.combat;
    victim.grudges.set(attackerId, victim.kind === 'patrol' ? combat.wantedSeconds : combat.defendSeconds);
    for (const patrol of this.list) {
      if (!patrol.alive || patrol.kind !== 'patrol' || patrol === victim) continue;
      if (Math.hypot(patrol.x - victim.x, patrol.y - victim.y) > patrol.def.sightRange) continue;
      patrol.grudges.set(attackerId, combat.wantedSeconds);
    }
  }

  /** Jagt gerade eine Patrouille dieses Schiff? */
  isHunted(vesselId: number): boolean {
    return this.list.some((npc) => npc.alive && npc.kind === 'patrol' && npc.grudges.has(vesselId));
  }

  /** Nach dem Versenken ist die Sache erledigt: Niemand trägt dem Schiff mehr etwas nach. */
  forgive(vesselId: number): void {
    for (const npc of this.list) npc.grudges.delete(vesselId);
  }

  /** Schiff ist versenkt: nach einer Weile kommt ein neues. */
  kill(npc: Npc): void {
    npc.alive = false;
    npc.respawnIn = npc.def.respawnSeconds;
    this.game.emit({ type: 'roster' });
  }

  private spawn(npc: Npc): void {
    const game = this.game;
    const type = game.shipTypeOf(npc);
    let place: Point | null = null;

    if (npc.kind === 'merchant') {
      const port = game.ports[Math.floor(game.random() * game.ports.length)];
      place = port ? { x: port.dock.x, y: port.dock.y } : null;
      npc.wait = 2 + game.random() * 6;
    } else if (npc.kind === 'patrol' && npc.home) {
      const dock = npc.home.dock;
      place = game.nav.randomOpenWater(game.random, (p) => Math.hypot(p.x - dock.x, p.y - dock.y) < PATROL_RADIUS);
      place ??= { x: dock.x, y: dock.y };
    } else {
      const players = game.onlinePlayers();
      const farFromPlayers = (p: Point): boolean =>
        players.every((q) => Math.hypot(p.x - q.x, p.y - q.y) > PIRATE_SPAWN_DISTANCE) && !game.inBasin(p);
      place = game.nav.randomOpenWater(game.random, farFromPlayers) ?? game.nav.randomOpenWater(game.random);
    }
    if (!place) {
      // Kein Platz gefunden (z. B. Karte ohne Hafen): später noch einmal versuchen.
      npc.respawnIn = 5;
      return;
    }

    const resolved = game.world.resolveCircle(place.x, place.y, type?.radius ?? 0);
    npc.x = resolved.x;
    npc.y = resolved.y;
    npc.heading = normalizeAngle(game.random() * 2 * Math.PI);
    npc.speed = 0;
    npc.rudder = 0;
    npc.sails = 0;
    npc.hp = type?.hull ?? 1;
    npc.reloadLeft = 0;
    npc.reloadRight = 0;
    npc.protectedFor = 0;
    npc.alive = true;
    npc.path = [];
    npc.grudges.clear();
    npc.lootShares.clear();
    npc.lastHitBy = 0;
    npc.stuckFor = 0;
    npc.stuckX = npc.x;
    npc.stuckY = npc.y;
    npc.aground = false;
    npc.escapeFor = 0;
    game.emit({ type: 'roster' });
  }

  // -------------------------------------------------------------------------
  // Wen greift das Schiff an?
  // -------------------------------------------------------------------------

  /** Ist das andere Schiff für dieses ein Gegner, auf den es schießt? */
  private isHostile(npc: Npc, other: Vessel): boolean {
    if (!this.game.canDamage(npc.id, npc.kind, other)) return false;
    if (npc.kind === 'pirate') return other.kind === 'player' || other.kind === 'patrol';
    if (npc.kind === 'patrol') {
      // Piraten immer, Spieler nur, wenn die Patrouille ihren Angriff gesehen hat.
      return other.kind === 'pirate' || npc.grudges.has(other.id);
    }
    // Handelsschiffe greifen nie an. Sie wehren sich nur eine Weile gegen den,
    // der sie beschossen hat.
    return npc.grudges.has(other.id);
  }

  /** Das nächste Schiff, dem dieses nachjagt. Handelsschiffe jagen niemanden. */
  private pickEnemy(npc: Npc): Vessel | null {
    if (npc.kind === 'merchant' || npc.def.sightRange <= 0) return null;
    let best: Vessel | null = null;
    let bestDistance = npc.def.sightRange;
    for (const other of this.game.activeVessels()) {
      if (other === npc || !this.isHostile(npc, other)) continue;
      // Gejagt werden nur Spieler. Auf andere Gegner wird geschossen, wenn sie
      // vor die Kanonen kommen (siehe fireWhenBearing).
      if (other.kind !== 'player') continue;
      if (npc.home) {
        const dock = npc.home.dock;
        if (Math.hypot(other.x - dock.x, other.y - dock.y) > PATROL_LEASH) continue;
      }
      const distance = Math.hypot(other.x - npc.x, other.y - npc.y);
      if (distance < bestDistance) {
        best = other;
        bestDistance = distance;
      }
    }
    return best;
  }

  // -------------------------------------------------------------------------
  // Steuern
  // -------------------------------------------------------------------------

  private steer(npc: Npc, desired: number): number {
    const diff = normalizeAngle(desired - npc.heading);
    npc.rudder = Math.abs(diff) < 0.06 ? 0 : diff > 0 ? 1 : -1;
    return diff;
  }

  /** Auf den Gegner zu, in Reichweite dann quer zu ihm, damit die Breitseite zeigt. */
  private engage(npc: Npc, enemy: Vessel): void {
    npc.path = [];
    npc.wait = 0;
    const distance = Math.hypot(enemy.x - npc.x, enemy.y - npc.y);
    const bearing = Math.atan2(enemy.y - npc.y, enemy.x - npc.x);
    if (distance > this.game.combat.ballRange * 0.75) {
      this.steer(npc, bearing);
      npc.sails = 2;
      return;
    }
    const a = bearing + Math.PI / 2;
    const b = bearing - Math.PI / 2;
    const useA = Math.abs(normalizeAngle(a - npc.heading)) < Math.abs(normalizeAngle(b - npc.heading));
    this.steer(npc, useA ? a : b);
    npc.sails = 1;
  }

  /** Ohne Gegner: dem Weg folgen oder ein neues Ziel suchen. */
  private cruise(npc: Npc, dt: number): void {
    if (npc.wait > 0) {
      npc.wait -= dt;
      npc.sails = 0;
      npc.rudder = 0;
      return;
    }
    if (npc.path.length === 0) {
      this.plan(npc);
      if (npc.path.length === 0) {
        npc.sails = 0;
        npc.rudder = 0;
        return;
      }
    }

    const next = npc.path[0];
    if (!next) return;
    const last = npc.path.length === 1;
    const reach = last && npc.kind === 'merchant' ? DOCK_REACHED : WAYPOINT_REACHED;
    if (Math.hypot(next.x - npc.x, next.y - npc.y) < reach) {
      npc.path.shift();
      if (npc.path.length === 0 && npc.kind === 'merchant') npc.wait = 4 + this.game.random() * 6;
      return;
    }
    const diff = this.steer(npc, Math.atan2(next.y - npc.y, next.x - npc.x));
    npc.sails = Math.abs(diff) > 1.2 ? 1 : 2;
  }

  private plan(npc: Npc): void {
    const game = this.game;
    let goal: Point | null = null;
    if (npc.kind === 'merchant') {
      // Zum nächsten Hafen, aber nicht zu dem, in dem das Schiff gerade liegt.
      const others = game.ports.filter((p) => Math.hypot(p.dock.x - npc.x, p.dock.y - npc.y) > game.tradeRange);
      const port = others[Math.floor(game.random() * others.length)];
      goal = port ? port.dock : null;
    } else if (npc.home) {
      const dock = npc.home.dock;
      goal = game.nav.randomOpenWater(game.random, (p) => Math.hypot(p.x - dock.x, p.y - dock.y) < PATROL_RADIUS);
    } else {
      const farFromPorts = (p: Point): boolean =>
        game.ports.every((port) => Math.hypot(p.x - port.dock.x, p.y - port.dock.y) > PIRATE_PORT_DISTANCE);
      goal = game.nav.randomOpenWater(game.random, farFromPorts) ?? game.nav.randomOpenWater(game.random);
    }
    npc.path = goal ? (game.nav.findPath(npc, goal) ?? []) : [];
    // Kein Weg gefunden: kurz warten und es dann mit einem anderen Ziel versuchen.
    if (npc.path.length === 0) npc.wait = 1;
  }

  private blocked(npc: Npc, angle: number, reach: number): boolean {
    const world = this.game.world;
    const x = npc.x + Math.cos(angle) * reach;
    const y = npc.y + Math.sin(angle) * reach;
    return x < 40 || y < 40 || x > world.pixelWidth - 40 || y > world.pixelHeight - 40 || world.isLandAt(x, y);
  }

  /**
   * Ist das Schiff aufgelaufen, dreht es erst vom Land weg ins freie Wasser
   * und sucht sich danach einen neuen Weg. Gibt true zurück, solange das läuft.
   */
  private escapeLand(npc: Npc, dt: number): boolean {
    if (npc.aground && npc.escapeFor <= 0) {
      // Mittlere Richtung aller freien Blickrichtungen rundherum.
      let sumX = 0;
      let sumY = 0;
      for (let i = 0; i < 16; i++) {
        const angle = (i / 16) * 2 * Math.PI;
        if (this.blocked(npc, angle, 110)) continue;
        sumX += Math.cos(angle);
        sumY += Math.sin(angle);
      }
      npc.escapeHeading = sumX === 0 && sumY === 0 ? npc.heading + Math.PI : Math.atan2(sumY, sumX);
      npc.escapeFor = ESCAPE_SECONDS;
    }
    if (npc.escapeFor <= 0) return false;
    npc.escapeFor -= dt;
    this.steer(npc, npc.escapeHeading);
    npc.sails = 1;
    if (npc.escapeFor <= 0) npc.path = [];
    return true;
  }

  /** Liegt voraus oder schräg voraus Land oder der Kartenrand, dreht das Schiff zur freien Seite ab. */
  private avoidLand(npc: Npc): void {
    if (npc.sails === 0) return;
    const reach = 80 + npc.speed * 0.5;
    const ahead = this.blocked(npc, npc.heading, reach);
    const left = this.blocked(npc, npc.heading - 0.5, reach * 0.85);
    const right = this.blocked(npc, npc.heading + 0.5, reach * 0.85);
    if (!ahead && !left && !right) return;
    if (left && !right) {
      npc.rudder = 1;
    } else if (right && !left) {
      npc.rudder = -1;
    } else {
      // Geradeaus oder auf beiden Seiten versperrt: weiter außen nach freiem Wasser sehen.
      const farLeft = this.blocked(npc, npc.heading - 1.2, reach);
      const farRight = this.blocked(npc, npc.heading + 1.2, reach);
      if (!farLeft && farRight) npc.rudder = -1;
      else if (!farRight && farLeft) npc.rudder = 1;
      else if (npc.rudder === 0) npc.rudder = 1;
    }
    npc.sails = 1;
  }

  /** Feuert die Seite ab, vor der gerade ein Gegner liegt. */
  private fireWhenBearing(npc: Npc): void {
    if (npc.reloadLeft > 0 && npc.reloadRight > 0) return;
    const range = this.game.combat.ballRange * 0.95;
    for (const other of this.game.activeVessels()) {
      if (other === npc || !this.isHostile(npc, other)) continue;
      if (Math.hypot(other.x - npc.x, other.y - npc.y) > range) continue;
      const relative = normalizeAngle(Math.atan2(other.y - npc.y, other.x - npc.x) - npc.heading);
      if (Math.abs(Math.abs(relative) - Math.PI / 2) > 0.3) continue;
      this.game.fire(npc, relative < 0 ? 'left' : 'right');
    }
  }

  private checkStuck(npc: Npc, dt: number): void {
    if (npc.sails === 0 || Math.hypot(npc.x - npc.stuckX, npc.y - npc.stuckY) > 40) {
      npc.stuckFor = 0;
      npc.stuckX = npc.x;
      npc.stuckY = npc.y;
      return;
    }
    const before = npc.stuckFor;
    npc.stuckFor += dt;
    if (before < STUCK_REPLAN && npc.stuckFor >= STUCK_REPLAN) npc.path = [];
    if (npc.stuckFor >= STUCK_RESET) {
      // Hoffnungslos festgefahren: Das Schiff wird still neu eingesetzt.
      npc.alive = false;
      npc.respawnIn = 1;
      this.game.emit({ type: 'roster' });
    }
  }
}
