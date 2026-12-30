// Computergesteuerte Schiffe: Handelsschiffe, Piraten und Patrouillen.
// Sie fahren mit denselben Regeln wie die Spieler. Die Steuerung hier
// entscheidet nur, was ein Kapitän auch könnte: Ruder, Segel, Feuern.

import type { Nation, PortInfo } from '../../shared/protocol.ts';
import type { NpcDef } from './config.ts';
import type { Game, Vessel } from './game.ts';
import type { Point } from './nav.ts';
import { normalizeAngle } from './wind.ts';

/** Computerschiffe bekommen Nummern weit über denen der Spieler. */
const FIRST_NPC_ID = 100_000;
/** Schiffe der Schatzflotte bekommen Nummern darüber. */
const FIRST_FLEET_ID = 500_000;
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
/** Ein im Menü abgewähltes Schiff verschwindet, wenn kein Kapitän näher ist (Pixel). */
const RETIRE_DISTANCE = 1100;
/**
 * So lange liegt ein geentertes Schiff noch da, bevor es untergeht (Sekunden). Das reicht, um das Ende des
 * Fechtkampfs zu lesen: Wer danach zurück aufs Schiff geht, sieht es meist noch sinken.
 */
const SINK_SECONDS = 8;
/** Piraten halten beim Kreuzen diesen Abstand zu den Häfen (Pixel). */
const PIRATE_PORT_DISTANCE = 700;
/** So lange dreht ein aufgelaufenes Schiff vom Land weg, bevor es neu plant (Sekunden). */
const ESCAPE_SECONDS = 1.6;
/** Ab so vielen Sekunden ohne Vorankommen sucht ein Schiff einen neuen Weg. */
const STUCK_REPLAN = 6;
/** Ab so vielen Sekunden ohne Vorankommen wird es neu eingesetzt. */
const STUCK_RESET = 20;
/** Ein Wegpunkt der Schatzflotte gilt als erreicht, wenn die Galeone so nah ist (Pixel). */
const ROUTE_REACHED = 170;
/** So lange meldet sich nach der ersten keine weitere Patrouille bei demselben Kapitän (Sekunden). */
const HELP_TOLD_SECONDS = 90;
/** Geleitschiffe jagen Angreifer höchstens so weit von der Galeone weg (Pixel). */
const ESCORT_LEASH = 1000;

/** Ein Schiff der Schatzflotte. Es folgt einem festen Weg und kommt nicht wieder. */
export interface FleetRole {
  /**
   * Zu welchem Verband das Schiff gehört: Schatzflotte, der böse Pirat mit seinen Begleitern
   * ein Handelsschiff, das ein Kapitän beschützt (convoy), oder ein Pirat mit einem Gefangenen (rescue).
   */
  group: 'fleet' | 'boss' | 'convoy' | 'rescue';
  /** leader: das Schiff, um das es geht (Galeone, böser Pirat). escort: ein Begleiter. raider: ein Räuber, der es jagt. */
  role: 'leader' | 'escort' | 'raider';
  /** Die Galeone, bei der ein Geleitschiff bleibt, oder das Schiff, das ein Räuber jagt. */
  leader: Npc | null;
  /** Wegpunkte, die noch vor dem Schiff liegen. rest: so viele Sekunden liegt die Flotte dort vor Anker. */
  route: (Point & { rest: number })[];
  /** true, sobald das Schiff am Ende des Wegs angekommen ist. */
  arrived: boolean;
  /** Platz im Verband: 0 rechts hinter der Galeone, 1 links, 2 weiter rechts ... */
  slot: number;
}

export interface FleetShip {
  def: NpcDef;
  name: string;
  nation: Nation | '';
  /** Rumpf im Vergleich zum normalen Schiff dieses Typs. */
  hullFactor: number;
  place: Point;
  heading: number;
  fleet: FleetRole;
}

export interface Npc extends Vessel {
  kind: 'merchant' | 'pirate' | 'patrol';
  def: NpcDef;
  alive: boolean;
  /** Sekunden, bis ein neues Schiff dieser Art erscheint. */
  respawnIn: number;
  /** Heimathafen einer Patrouille. */
  home: PortInfo | null;
  /** Nummer des Piraten, gegen den diese Patrouille gerade einem Kapitän hilft, sonst 0. */
  helps: number;
  /** Flagge, unter der das Schiff fährt. Leer bei Händlern und Piraten. */
  nation: Nation | '';
  /** Rumpfpunkte des heilen Schiffs. */
  maxHp: number;
  /** Nur bei Schiffen der Schatzflotte. */
  fleet: FleetRole | null;
  /** Die wievielte unter den Schiffen ihrer Art. Danach richtet sich, welche bei "weniger Gegner" wegfallen. */
  order: number;
  /** true, wenn das Schiff nach den Einstellungen gerade nicht gebraucht wird. */
  retired: boolean;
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
  /** Anteil der vollen Fahrt. Nur ein fliehender Pirat fährt langsamer als sein Schiff könnte (rescues.ts). */
  pace: number;
  /** Sekunden, bis man das Schiff nach einem verlorenen Fechtkampf wieder entern kann. */
  noBoarding: number;
  /** Geentert: Sekunden, bis das Schiff untergeht. Bis dahin liegt es still und wird nicht mehr getroffen. 0 = nein. */
  sinkingIn: number;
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
  /** Zähler, damit jedes Schiff der Schatzflotte eine neue Nummer bekommt. */
  private fleetShips = 0;
  /** Kapitäne, denen gerade eine Patrouille hilft, und wie lange noch keine neue Meldung kommt. */
  private readonly helpTold = new Map<number, number>();

  private readonly defs: NpcDef[];
  private nextId = FIRST_NPC_ID;

  constructor(game: Game, defs: Record<string, NpcDef>) {
    this.game = game;
    this.defs = Object.values(defs);
    for (const def of this.defs) {
      // Patrouillen gibt es je Hafen, alle anderen einmal für die ganze Karte.
      const homes = this.homesOf(def);
      for (let h = 0; h < homes.length; h++) {
        for (let i = 0; i < def.count; i++) this.list.push(this.create(def, homes[h] ?? null, i * homes.length + h));
      }
    }
  }

  private homesOf(def: NpcDef): (PortInfo | null)[] {
    return def.behavior === 'patrol' ? this.game.ports : [null];
  }

  /** Ein Schiff, das noch nicht auf See ist. order: seine Stelle unter den Schiffen dieser Art. */
  private create(def: NpcDef, home: PortInfo | null, order: number): Npc {
    return {
      id: this.nextId++,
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
      helps: 0,
      nation: home ? home.flag : '',
      maxHp: this.game.shipTypeById(def.ship)?.hull ?? 1,
      fleet: null,
      order,
      retired: false,
      path: [],
      wait: 0,
      grudges: new Map(),
      lootShares: new Set(),
      lastHitBy: 0,
      pace: 1,
      noBoarding: 0,
      sinkingIn: 0,
      stuckFor: 0,
      stuckX: 0,
      stuckY: 0,
      escapeFor: 0,
      escapeHeading: 0,
    };
  }

  /**
   * Stellt die Zahl der Piraten und Patrouillen nach den Einstellungen ein.
   * Kommen welche dazu, tauchen sie nach und nach auf. Fallen welche weg,
   * verschwinden sie, sobald kein Kapitän in der Nähe ist.
   */
  applyCounts(): void {
    const settings = this.game.settings;
    for (const def of this.defs) {
      const factor = def.behavior === 'pirate' ? settings.pirates : def.behavior === 'patrol' ? settings.patrols : 1;
      const homes = this.homesOf(def);
      const wanted = Math.max(0, Math.round(def.count * homes.length * factor));
      const mine = this.list.filter((npc) => npc.def === def && !npc.fleet);
      for (let order = mine.length; order < wanted; order++) {
        const npc = this.create(def, homes[order % homes.length] ?? null, order);
        this.list.push(npc);
        mine.push(npc);
      }
      for (const npc of mine) {
        const retired = npc.order >= wanted;
        if (npc.retired && !retired && !npc.alive) npc.respawnIn = 2 + npc.order * 3;
        npc.retired = retired;
      }
    }
  }

  /** Meldet dem Kapitän, dass eine Patrouille ihm hilft. Nicht bei jedem Schritt neu. */
  private tellHelp(patrol: Npc, pirate: Npc): void {
    const nation = patrol.nation;
    const friend = this.game.diplomacy.friendInNeed(nation, pirate);
    if (nation === '' || !friend || this.helpTold.has(friend.id)) return;
    this.helpTold.set(friend.id, HELP_TOLD_SECONDS);
    this.game.emit({ type: 'toast', playerId: friend.id, text: `Eine Patrouille aus ${this.game.diplomacy.nameOf(nation)} eilt dir gegen den Piraten zu Hilfe!` });
  }

  step(dt: number): void {
    for (const [id, left] of this.helpTold) {
      if (left - dt <= 0) this.helpTold.delete(id);
      else this.helpTold.set(id, left - dt);
    }
    for (const npc of this.list) {
      if (!npc.alive) {
        // Schiffe der Schatzflotte kommen nicht wieder, abgewählte auch nicht.
        if (npc.fleet || npc.retired) continue;
        npc.respawnIn -= dt;
        if (npc.respawnIn <= 0) this.spawn(npc);
        continue;
      }
      // Im Menü abgewählt: Das Schiff verschwindet, sobald es niemand sieht.
      if (npc.retired && this.game.onlinePlayers().every((p) => Math.hypot(p.x - npc.x, p.y - npc.y) > RETIRE_DISTANCE)) {
        npc.alive = false;
        this.game.emit({ type: 'roster' });
        continue;
      }
      // Hier wird gerade gefochten: Das Schiff liegt still.
      if (this.game.boarding.holds(npc.id)) continue;
      if (npc.noBoarding > 0) npc.noBoarding -= dt;
      if (npc.sinkingIn > 0) {
        npc.sinkingIn -= dt;
        if (npc.sinkingIn <= 0) this.sink(npc);
        continue;
      }
      for (const [id, left] of npc.grudges) {
        if (left - dt <= 0) npc.grudges.delete(id);
        else npc.grudges.set(id, left - dt);
      }
      if (!this.escapeLand(npc, dt)) {
        const enemy = this.pickEnemy(npc);
        npc.helps = enemy && enemy.kind === 'pirate' ? enemy.id : 0;
        if (npc.helps) this.tellHelp(npc, enemy as Npc);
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
    // Ein Kapitän im Schonmodus wird nicht gesucht und nicht beschossen, was er auch anstellt.
    if (this.game.isLeftAlone(attackerId)) return;
    const combat = this.game.combat;
    victim.grudges.set(attackerId, victim.kind === 'patrol' ? combat.wantedSeconds : combat.defendSeconds);
    for (const patrol of this.list) {
      if (!patrol.alive || patrol.kind !== 'patrol' || patrol === victim) continue;
      if (Math.hypot(patrol.x - victim.x, patrol.y - victim.y) > patrol.def.sightRange) continue;
      // Schiffe ihrer Feinde schützt eine Patrouille nicht vor ihren eigenen Verbündeten und Kaperfahrern.
      if (!this.game.diplomacy.defends(patrol.nation, victim.nation, attackerId)) continue;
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

  /** Geentert und ausgeräumt: Das Schiff bleibt liegen und geht gleich unter. */
  scuttle(npc: Npc): void {
    npc.sinkingIn = SINK_SECONDS;
    npc.protectedFor = SINK_SECONDS + 1;
    npc.speed = 0;
    npc.sails = 0;
    npc.rudder = 0;
  }

  /** Das Schiff geht vor aller Augen unter. */
  sink(npc: Npc): void {
    this.game.emit({ type: 'fx', kind: 'sunk', x: Math.round(npc.x), y: Math.round(npc.y), id: npc.id });
    this.kill(npc);
  }

  /** Schiff ist versenkt: nach einer Weile kommt ein neues. */
  kill(npc: Npc): void {
    npc.alive = false;
    npc.respawnIn = npc.def.respawnSeconds;
    this.game.emit({ type: 'roster' });
  }

  /** Setzt ein Schiff der Schatzflotte aufs Meer. */
  addFleetShip(ship: FleetShip): Npc {
    const game = this.game;
    const id = FIRST_FLEET_ID + this.fleetShips++;
    const type = game.shipTypeById(ship.def.ship);
    const resolved = game.world.resolveCircle(ship.place.x, ship.place.y, type?.radius ?? 0);
    const maxHp = Math.round((type?.hull ?? 1) * ship.hullFactor);
    const npc: Npc = {
      id,
      kind: ship.def.behavior,
      name: ship.name,
      look: 0,
      shipType: ship.def.ship,
      x: resolved.x,
      y: resolved.y,
      heading: ship.heading,
      speed: 0,
      rudder: 0,
      sails: 0,
      hp: maxHp,
      reloadLeft: 0,
      reloadRight: 0,
      protectedFor: 0,
      aground: false,
      def: ship.def,
      alive: true,
      respawnIn: 0,
      home: null,
      helps: 0,
      nation: ship.nation,
      maxHp,
      fleet: ship.fleet,
      order: 0,
      retired: false,
      path: [],
      wait: 0,
      grudges: new Map(),
      lootShares: new Set(),
      lastHitBy: 0,
      pace: 1,
      noBoarding: 0,
      sinkingIn: 0,
      stuckFor: 0,
      stuckX: resolved.x,
      stuckY: resolved.y,
      escapeFor: 0,
      escapeHeading: 0,
    };
    this.list.push(npc);
    game.emit({ type: 'roster' });
    return npc;
  }

  /** Nimmt die Schiffe eines Verbands wieder vom Meer. */
  removeFleetShips(group: FleetRole['group']): void {
    const before = this.list.length;
    for (let i = this.list.length - 1; i >= 0; i--) {
      if (this.list[i]?.fleet?.group === group) this.list.splice(i, 1);
    }
    if (this.list.length !== before) this.game.emit({ type: 'roster' });
  }

  /** Nimmt einzelne Schiffe vom Meer, z. B. einen Schützling, der angekommen ist. */
  removeShips(ships: Npc[]): void {
    for (const ship of ships) {
      const index = this.list.indexOf(ship);
      if (index >= 0) this.list.splice(index, 1);
    }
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
      // Ein Handelsschiff fährt unter der Flagge des Hafens, aus dem es ausläuft.
      if (port) {
        npc.nation = port.flag;
        npc.name = `${npc.def.name} ${port.nation}`;
      }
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
    npc.maxHp = type?.hull ?? 1;
    npc.hp = npc.maxHp;
    npc.reloadLeft = 0;
    npc.reloadRight = 0;
    npc.protectedFor = 0;
    npc.alive = true;
    npc.path = [];
    npc.grudges.clear();
    npc.lootShares.clear();
    npc.lastHitBy = 0;
    npc.noBoarding = 0;
    npc.sinkingIn = 0;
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
    // Wer im Schonmodus jemanden befreien will, wird dabei nicht beschossen.
    if (npc.fleet?.group === 'rescue' && other.kind === 'player' && this.game.isGentle(other.id)) return false;
    if (npc.kind === 'pirate') return other.kind === 'player' || other.kind === 'patrol' || (other as Npc).fleet?.group === 'convoy';
    // Patrouillen und Handelsschiffe lassen Kapitäne im Schonmodus in Ruhe. Piraten nicht: zum Üben.
    if (other.kind === 'player' && this.game.isLeftAlone(other.id)) return false;
    if (npc.kind === 'patrol') {
      // Piraten immer. Spieler, wenn die Patrouille ihren Angriff gesehen hat
      // oder wenn ihr Ansehen bei dieser Nation im Minus ist.
      if (other.kind === 'pirate' || npc.grudges.has(other.id)) return true;
      return other.kind === 'player' && npc.nation !== '' && this.game.diplomacy.hostile(npc.nation, other.id);
    }
    // Handelsschiffe greifen nie an. Sie wehren sich nur eine Weile gegen den,
    // der sie beschossen hat.
    return npc.grudges.has(other.id);
  }

  /** Das nächste Schiff, dem dieses nachjagt. Handelsschiffe jagen niemanden. */
  /**
   * Kommt ein Pirat einem geachteten Kapitän zu nahe, eilt die Patrouille herbei. Der Pirat wehrt sich
   * gegen sie, wenn sie näher ist: Erst dadurch lässt er vom Kapitän ab, und beide kommen zum Schuss.
   */
  private isDuel(npc: Npc, other: Npc): boolean {
    if (npc.kind === 'pirate') return !npc.fleet && other.helps === npc.id;
    return npc.home !== null && this.game.diplomacy.friendInNeed(npc.nation, other) !== undefined;
  }

  private pickEnemy(npc: Npc): Vessel | null {
    // Räuber haben es auf das Schiff abgesehen, das ein Kapitän beschützt.
    if (npc.fleet?.role === 'raider') return npc.fleet.leader?.alive && this.isHostile(npc, npc.fleet.leader) ? npc.fleet.leader : null;
    // Handelsschiffe jagen niemanden. Auch der böse Pirat bleibt auf seinem Kurs
    // und schießt nur, wenn ihm jemand vor die Kanonen kommt.
    if (npc.kind === 'merchant' || npc.def.sightRange <= 0 || npc.fleet?.role === 'leader') return null;
    let best: Vessel | null = null;
    let bestDistance = npc.def.sightRange;
    for (const other of this.game.activeVessels()) {
      if (other === npc || !this.isHostile(npc, other)) continue;
      // Gejagt werden nur Spieler. Auf andere Gegner wird geschossen, wenn sie
      // vor die Kanonen kommen (siehe fireWhenBearing). Die Ausnahme steht in isDuel.
      if (other.kind !== 'player' && !this.isDuel(npc, other as Npc)) continue;
      if (npc.home) {
        const dock = npc.home.dock;
        if (Math.hypot(other.x - dock.x, other.y - dock.y) > PATROL_LEASH) continue;
      }
      // Geleitschiffe bleiben in der Nähe ihrer Galeone.
      const leader = npc.fleet?.leader;
      if (leader?.alive && Math.hypot(other.x - leader.x, other.y - leader.y) > ESCORT_LEASH) continue;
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

  /**
   * Schiffe der Schatzflotte: Die Galeone folgt ihrem Weg, die Geleitschiffe
   * bleiben schräg hinter ihr. Ist die Galeone versenkt, fahren die
   * Geleitschiffe den Weg allein zu Ende.
   */
  private cruiseFleet(npc: Npc, fleet: FleetRole, dt: number): void {
    const leader = fleet.leader;
    if (fleet.role === 'escort' && leader?.alive) {
      const side = fleet.slot % 2 === 0 ? 1 : -1;
      const back = leader.heading + side * 2.3;
      const distance = 150 + 70 * Math.floor(fleet.slot / 2);
      const tx = leader.x + Math.cos(back) * distance;
      const ty = leader.y + Math.sin(back) * distance;
      const away = Math.hypot(tx - npc.x, ty - npc.y);
      npc.path = [];
      if (away < 50) {
        // Am Platz: gleicher Kurs und gleiche Segel wie die Galeone.
        this.steer(npc, leader.heading);
        npc.sails = leader.speed > 20 ? 1 : 0;
      } else {
        this.steer(npc, Math.atan2(ty - npc.y, tx - npc.x));
        npc.sails = away > 220 ? 2 : 1;
      }
      // Die Galeone hat schon einen Teil des Wegs hinter sich.
      if (leader.fleet) fleet.route = leader.fleet.route.map((point) => ({ ...point, rest: 0 }));
      return;
    }

    if (npc.wait > 0) npc.wait -= dt;
    if (fleet.arrived || npc.wait > 0) {
      npc.sails = 0;
      npc.rudder = 0;
      // Der böse Pirat liegt vor seinem Ziel und dreht seine Breitseite zum nächsten Gegner.
      if (fleet.group === 'boss') this.turnBroadside(npc);
      return;
    }
    const goal = fleet.route[0];
    if (!goal) {
      fleet.arrived = true;
      return;
    }
    // Der böse Pirat fährt genau bis vor sein Ziel: Bliebe er früher stehen,
    // läge er womöglich im sicheren Becken, wo ihn niemand treffen kann.
    const reach = fleet.group === 'boss' ? WAYPOINT_REACHED : ROUTE_REACHED;
    if (Math.hypot(goal.x - npc.x, goal.y - npc.y) < reach) {
      fleet.route.shift();
      npc.path = [];
      npc.wait = goal.rest;
      return;
    }
    if (npc.path.length === 0) npc.path = this.game.nav.findPath(npc, goal) ?? [goal];
    const next = npc.path[0];
    if (!next) return;
    if (npc.path.length > 1 && Math.hypot(next.x - npc.x, next.y - npc.y) < WAYPOINT_REACHED) {
      npc.path.shift();
      return;
    }
    const diff = this.steer(npc, Math.atan2(next.y - npc.y, next.x - npc.x));
    npc.sails = Math.abs(diff) > 1.2 ? 1 : 2;
  }

  /** Dreht ein liegendes Schiff so, dass der nächste Gegner in Reichweite quer vor den Kanonen liegt. */
  private turnBroadside(npc: Npc): void {
    let nearest: Vessel | null = null;
    let best = this.game.combat.ballRange * 1.1;
    for (const other of this.game.activeVessels()) {
      if (other === npc || !this.isHostile(npc, other)) continue;
      const distance = Math.hypot(other.x - npc.x, other.y - npc.y);
      if (distance < best) {
        best = distance;
        nearest = other;
      }
    }
    if (!nearest) return;
    const bearing = Math.atan2(nearest.y - npc.y, nearest.x - npc.x);
    const a = bearing + Math.PI / 2;
    const b = bearing - Math.PI / 2;
    const useA = Math.abs(normalizeAngle(a - npc.heading)) < Math.abs(normalizeAngle(b - npc.heading));
    this.steer(npc, useA ? a : b);
  }

  /** Ohne Gegner: dem Weg folgen oder ein neues Ziel suchen. */
  private cruise(npc: Npc, dt: number): void {
    if (npc.fleet) {
      this.cruiseFleet(npc, npc.fleet, dt);
      return;
    }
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
    if (npc.fleet) {
      // Die Schatzflotte wird nicht neu eingesetzt. Hängt die Galeone
      // hoffnungslos fest, gilt ihre Fahrt als beendet.
      if (npc.stuckFor >= STUCK_RESET * 2 && npc.fleet.role === 'leader') npc.fleet.arrived = true;
      return;
    }
    if (npc.stuckFor >= STUCK_RESET) {
      // Hoffnungslos festgefahren: Das Schiff wird still neu eingesetzt.
      npc.alive = false;
      npc.respawnIn = 1;
      this.game.emit({ type: 'roster' });
    }
  }
}
