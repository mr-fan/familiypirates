// Ausbau und Besitz: Schiff verbessern, Crew anheuern, die eigene Bucht
// ausbauen und gemeinsam in die Pirateninsel einzahlen.
// Wie überall entscheidet der Server. Die Clients schicken nur Wünsche.

import type { BayInfo, BuildOption, Cost, HideoutInfo, HideoutRules, IslandInfo, PortInfo, RelativeBonus, ShipOffer } from '../../shared/protocol.ts';
import { BUILDING_IDS, ConfigError, type BuildingId, type Config, type ShipType } from './config.ts';
import type { Game, Player } from './game.ts';

/** Die Türme und die Mauer einer Bucht stehen auf zwei Kacheln nebeneinander. */
export const PLOT_TILES = 2;
/** Unter diesem Namen stehen Reste aus geteilter Beute bei den Beiträgen zur Insel. */
export const TREASURY_NAME = 'Beutekasse';

/** Warum ein Ausbau, ein Kauf oder eine Einzahlung nicht geklappt hat. */
export type EconomyProblem =
  | 'offline'
  | 'port'
  | 'bay'
  | 'unknown'
  | 'max'
  | 'werft'
  | 'haupthaus'
  | 'sameShip'
  | 'gold'
  | 'goods'
  | 'crewFull'
  | 'noStorage'
  | 'storageFull'
  | 'space'
  | 'nothing'
  | 'island'
  | 'done'
  | 'notNeeded'
  | 'noHideout'
  | 'hideoutTaken'
  | 'noBay'
  | 'hideoutLimit';

export type ActionResult = { ok: true; amount: number } | { ok: false; problem: EconomyProblem };

interface Bay {
  id: number;
  name: string;
  plot: { x: number; y: number };
  /** Mitte des Beckens in Pixeln. */
  dock: { x: number; y: number };
  /** Nummer des Besitzers, 0 = frei. */
  ownerId: number;
  /** Sekunden, bis die Türme wieder schießen. */
  towerReload: number;
}

/** Die Pirateninsel, wie sie in der Speicherdatei steht. */
export interface SavedIsland {
  level: number;
  have: Cost;
  contributions: Record<string, Cost>;
}

function emptyCost(): Cost {
  return { gold: 0, goods: {} };
}

function amountOf(record: Record<string, number>, key: string): number {
  return Object.hasOwn(record, key) ? (record[key] ?? 0) : 0;
}

function add(record: Record<string, number>, key: string, amount: number): void {
  const total = amountOf(record, key) + amount;
  if (total > 0) record[key] = total;
  else delete record[key];
}

/** Ein Versteck auf der Karte. */
interface Hideout {
  id: number;
  name: string;
  plot: { x: number; y: number };
  dock: { x: number; y: number };
  ownerId: number;
}

/** Ein Becken vor einem Hafen, einer Bucht oder einem Versteck. */
interface Basin {
  x: number;
  y: number;
  range: number;
  port?: PortInfo;
  bay?: Bay;
  hideout?: Hideout;
}

/** Kantenlänge der Felder, in die die Becken zum schnellen Finden einsortiert sind (Pixel). */
const BASIN_CELL = 512;
const NO_BASINS: Basin[] = [];

export class Economy {
  readonly bays: Bay[];
  readonly hideouts: Hideout[];
  /** Alle Becken, nach Feldern der Karte sortiert: Bei vielen Häfen wäre jedes Mal alle durchsuchen zu langsam. */
  private readonly basinCells = new Map<number, Basin[]>();
  readonly upgradeOptions: BuildOption[];
  /** Schiffe, die es in der Werft zu kaufen gibt. */
  readonly shipOffers: ShipOffer[];
  readonly buildingOptions: BuildOption[];
  private readonly game: Game;
  private readonly config: Config;
  private readonly islandPort: PortInfo | undefined;
  private island: SavedIsland = { level: 0, have: emptyCost(), contributions: {} };

  constructor(game: Game, config: Config) {
    this.game = game;
    this.config = config;
    const world = game.world;
    this.bays = config.world.bays.map((bay, index) => {
      const [px, py] = bay.plot;
      for (let dx = 0; dx < PLOT_TILES; dx++) {
        if (!world.isLand(px + dx, py)) {
          throw new ConfigError(`world.json (Bucht "${bay.name}"): Der Bauplatz muss auf Land liegen.`);
        }
      }
      const [dx, dy] = bay.dock;
      if (dx < 0.5 || dy < 0.5 || dx > world.width - 0.5 || dy > world.height - 0.5 || world.isLand(Math.floor(dx), Math.floor(dy))) {
        throw new ConfigError(`world.json (Bucht "${bay.name}"): Das Becken muss im Wasser und auf der Karte liegen.`);
      }
      return {
        id: index + 1,
        name: bay.name,
        plot: { x: px, y: py },
        dock: { x: dx * world.tileSize, y: dy * world.tileSize },
        ownerId: 0,
        towerReload: 0,
      };
    });
    this.hideouts = config.world.hideouts.map((spot, index) => {
      const [px, py] = spot.plot;
      for (let dx = 0; dx < PLOT_TILES; dx++) {
        if (!world.isLand(px + dx, py)) throw new ConfigError(`world.json (Versteck "${spot.name}"): Der Platz an Land muss auf Land liegen.`);
      }
      const [dx, dy] = spot.dock;
      if (dx < 0.5 || dy < 0.5 || dx > world.width - 0.5 || dy > world.height - 0.5 || world.isLand(Math.floor(dx), Math.floor(dy))) {
        throw new ConfigError(`world.json (Versteck "${spot.name}"): Das Becken muss im Wasser und auf der Karte liegen.`);
      }
      return { id: index + 1, name: spot.name, plot: { x: px, y: py }, dock: { x: dx * world.tileSize, y: dy * world.tileSize }, ownerId: 0 };
    });
    for (const port of game.ports) this.addBasin({ x: port.dock.x, y: port.dock.y, range: game.tradeRange, port });
    for (const bay of this.bays) this.addBasin({ x: bay.dock.x, y: bay.dock.y, range: config.game.bayRange, bay });
    for (const hideout of this.hideouts) this.addBasin({ x: hideout.dock.x, y: hideout.dock.y, range: config.game.bayRange, hideout });
    this.upgradeOptions = Object.entries(config.upgrades).map(([id, def]) => ({
      id,
      name: def.name,
      text: def.text,
      levels: def.levels,
    }));
    this.shipOffers = Object.entries(config.ships).flatMap(([id, ship]) =>
      ship.price === null
        ? []
        : [
            {
              id,
              name: ship.name,
              text: ship.text,
              model: ship.model,
              price: ship.price,
              needsYard: ship.needsYard,
              hull: ship.hull,
              cannons: ship.cannons,
              cargo: ship.cargoCapacity,
              crew: ship.crew,
              speed: ship.maxSpeed,
            },
          ],
    );
    this.buildingOptions = BUILDING_IDS.map((id) => ({
      id,
      name: config.buildings[id].name,
      text: config.buildings[id].text,
      levels: config.buildings[id].levels,
    }));
    this.islandPort = game.ports.find((port) => port.id === config.island.port);
  }

  // -------------------------------------------------------------------------
  // Wo liegt das Schiff?
  // -------------------------------------------------------------------------

  private addBasin(basin: Basin): void {
    for (let cy = Math.floor((basin.y - basin.range) / BASIN_CELL); cy <= Math.floor((basin.y + basin.range) / BASIN_CELL); cy++) {
      for (let cx = Math.floor((basin.x - basin.range) / BASIN_CELL); cx <= Math.floor((basin.x + basin.range) / BASIN_CELL); cx++) {
        const key = cy * 100_000 + cx;
        const list = this.basinCells.get(key);
        if (list) list.push(basin);
        else this.basinCells.set(key, [basin]);
      }
    }
  }

  /** Das Becken, in dem der Punkt liegt. which wählt aus, welche Art gemeint ist. */
  private basinAt(v: { x: number; y: number }, which: (basin: Basin) => boolean): Basin | undefined {
    const list = this.basinCells.get(Math.floor(v.y / BASIN_CELL) * 100_000 + Math.floor(v.x / BASIN_CELL)) ?? NO_BASINS;
    for (const basin of list) {
      if (which(basin) && Math.hypot(v.x - basin.x, v.y - basin.y) <= basin.range) return basin;
    }
    return undefined;
  }

  portAt(v: { x: number; y: number }): PortInfo | undefined {
    return this.basinAt(v, (basin) => basin.port !== undefined)?.port;
  }

  bayAt(v: { x: number; y: number }): Bay | undefined {
    return this.basinAt(v, (basin) => basin.bay !== undefined)?.bay;
  }

  hideoutAt(v: { x: number; y: number }): Hideout | undefined {
    return this.basinAt(v, (basin) => basin.hideout !== undefined)?.hideout;
  }

  /**
   * Sichere Zone: das Becken vor einem Hafen, vor einer Bucht oder vor einem
   * Versteck, das schon jemand beansprucht hat.
   */
  safeAt(v: { x: number; y: number }): boolean {
    return this.basinAt(v, (basin) => basin.hideout === undefined || basin.hideout.ownerId !== 0) !== undefined;
  }

  /** Liegt der Spieler im Becken seiner eigenen Bucht? */
  private atOwnBay(player: Player): boolean {
    const bay = this.bayAt(player);
    return bay !== undefined && bay.ownerId === player.id;
  }

  /** Reparatur in Rumpfpunkten pro Sekunde an der Stelle, an der das Schiff liegt. */
  repairRate(player: Player): number {
    if (this.portAt(player)) return this.config.game.combat.repairPerSecond;
    // Der hölzerne Steg repariert einfach, der steinerne Kai doppelt so schnell.
    if (this.atOwnBay(player)) return this.config.game.bay.repairPerSecond * this.level(player, 'steg') * (this.familyBonus(player, 'repair') || 1);
    // Im eigenen Versteck wird repariert wie an einem einfachen Steg.
    if (this.hideoutAt(player)?.ownerId === player.id) return this.config.game.bay.repairPerSecond;
    return 0;
  }

  // -------------------------------------------------------------------------
  // Werte, die sich aus Ausbau und Bucht ergeben
  // -------------------------------------------------------------------------

  level(player: Player, building: BuildingId): number {
    return amountOf(player.buildings, building);
  }

  /**
   * Die erste Ausbaustufe baut jede Werft im Hafen. Mit der eigenen Werft
   * geht es höher: Stufe 1 erlaubt Ausbau bis 2, Stufe 2 und 3 bis 3.
   */
  maxUpgradeLevel(player: Player): number {
    return 1 + Math.min(2, this.level(player, 'werft'));
  }

  storageCapacity(player: Player): number {
    const base = this.level(player, 'lager') * this.config.game.bay.storagePerLevel;
    // Mehr Platz durch die Familie gibt es nur, wenn überhaupt ein Lagerhaus steht.
    return base > 0 ? base + this.familyBonus(player, 'storage') : 0;
  }

  /**
   * Was die geretteten Verwandten eines Kapitäns zusammen bewirken, für eine Art von Vorteil.
   * 0 heißt: Niemand aus der Familie hilft dabei.
   */
  familyBonus(player: Player, bonus: RelativeBonus): number {
    let sum = 0;
    for (const relative of this.config.events.hunt.relatives) {
      if (relative.bonus === bonus && player.family.includes(relative.id)) sum += relative.value;
    }
    return sum;
  }

  /**
   * Einmal in der Sekunde: Verwandte, die etwas herstellen, bringen ihre Ware ins Lager der Bucht.
   * Gearbeitet wird nur, solange der Kapitän spielt. Ist das Lager voll, wartet die Ware.
   */
  familyWork(player: Player): void {
    for (const relative of this.config.events.hunt.relatives) {
      if (relative.bonus !== 'produce' || !player.family.includes(relative.id)) continue;
      const waited = Math.min(relative.value, (player.familyWork[relative.id] ?? 0) + 1);
      player.familyWork[relative.id] = waited;
      if (waited < relative.value) continue;
      const used = Object.values(player.storage).reduce((sum, n) => sum + n, 0);
      if (used >= this.storageCapacity(player)) continue;
      player.familyWork[relative.id] = 0;
      player.storage[relative.good] = amountOf(player.storage, relative.good) + 1;
      this.game.dirty = true;
      this.game.emit({ type: 'you', playerId: player.id });
    }
  }

  /** Das Schiff des Spielers mit allen Verbesserungen. */
  statsFor(player: Player): ShipType {
    const base = this.config.ships[player.shipType] ?? this.config.ships[this.config.game.startShip];
    if (!base) throw new Error('Kein Schiffstyp vorhanden.');
    const stats: ShipType = { ...base };
    for (const [id, def] of Object.entries(this.config.upgrades)) {
      const levels = amountOf(player.upgrades, id);
      stats.hull += def.hull * levels;
      stats.cannons += def.cannons * levels;
      stats.maxSpeed *= 1 + (def.speedPercent * levels) / 100;
      stats.cargoCapacity += def.cargo * levels;
    }
    stats.crew += this.level(player, 'taverne') * this.config.game.bay.crewPerLevel;
    // Die Familie hilft: mehr Platz für Matrosen und bessere Segel.
    stats.crew += this.familyBonus(player, 'crew');
    stats.maxSpeed *= 1 + this.familyBonus(player, 'speed') / 100;
    return stats;
  }

  /** Rechnet das Schiff neu aus, nachdem sich Ausbau oder Bucht geändert haben. */
  refresh(player: Player): void {
    player.stats = this.statsFor(player);
    player.crew = Math.min(player.crew, player.stats.crew);
    player.hp = Math.min(player.hp, player.stats.hull);
  }

  /** Mit voller Crew lädt das Schiff am schnellsten nach. */
  reloadFactor(player: Player): number {
    const slowest = this.config.game.crew.slowestReloadFactor;
    const part = Math.min(1, Math.max(0, player.crew / Math.max(1, player.stats.crew)));
    // Ein Kanonier in der Familie macht die Mannschaft schneller, aber nie schneller als halbe Ladezeit.
    const family = Math.max(0.5, 1 - this.familyBonus(player, 'reload') / 100);
    return (slowest - (slowest - 1) * part) * family;
  }

  // -------------------------------------------------------------------------
  // Bezahlen
  // -------------------------------------------------------------------------

  private missing(player: Player, cost: Cost): EconomyProblem | null {
    if (player.gold < cost.gold) return 'gold';
    for (const [good, amount] of Object.entries(cost.goods)) {
      if (amountOf(player.cargo, good) < amount) return 'goods';
    }
    return null;
  }

  private pay(player: Player, cost: Cost): void {
    player.gold -= cost.gold;
    for (const [good, amount] of Object.entries(cost.goods)) add(player.cargo, good, -amount);
  }

  private changed(player: Player): void {
    this.game.dirty = true;
    this.game.emit({ type: 'you', playerId: player.id });
  }

  // -------------------------------------------------------------------------
  // Im Hafen: Werft und Taverne
  // -------------------------------------------------------------------------

  upgradeShip(player: Player, id: string): ActionResult {
    if (!this.active(player)) return { ok: false, problem: 'offline' };
    if (!this.portAt(player)) return { ok: false, problem: 'port' };
    const def = Object.hasOwn(this.config.upgrades, id) ? this.config.upgrades[id] : undefined;
    if (!def) return { ok: false, problem: 'unknown' };
    const current = amountOf(player.upgrades, id);
    const cost = def.levels[current];
    if (!cost) return { ok: false, problem: 'max' };
    if (current + 1 > this.maxUpgradeLevel(player)) return { ok: false, problem: 'werft' };
    const problem = this.missing(player, cost);
    if (problem) return { ok: false, problem };

    this.pay(player, cost);
    player.upgrades[id] = current + 1;
    this.refresh(player);
    // Ein stärkerer Rumpf ist sofort heil.
    player.hp = Math.min(player.stats.hull, player.hp + def.hull);
    this.changed(player);
    this.game.emit({ type: 'roster' });
    return { ok: true, amount: current + 1 };
  }

  /**
   * Ein anderes Schiff kaufen. Das alte geht dafür in Zahlung, der Ausbau,
   * die Crew und die Ladung ziehen mit um. Größere Schiffe brauchen die
   * Werft in der eigenen Bucht.
   */
  buyShip(player: Player, id: string): ActionResult {
    if (!this.active(player)) return { ok: false, problem: 'offline' };
    if (!this.portAt(player)) return { ok: false, problem: 'port' };
    const ship = Object.hasOwn(this.config.ships, id) ? this.config.ships[id] : undefined;
    if (!ship || ship.price === null) return { ok: false, problem: 'unknown' };
    if (player.shipType === id) return { ok: false, problem: 'sameShip' };
    if (this.level(player, 'werft') < ship.needsYard) return { ok: false, problem: 'werft' };
    const problem = this.missing(player, ship.price);
    if (problem) return { ok: false, problem };
    // Passt die Ladung nach dem Bezahlen nicht ins neue Schiff (kleineres Schiff), geht es nicht.
    const cargoAfter = this.game.cargoUsed(player) - Object.values(ship.price.goods).reduce((sum, n) => sum + n, 0);
    const previous = player.shipType;
    player.shipType = id;
    if (cargoAfter > this.statsFor(player).cargoCapacity) {
      player.shipType = previous;
      return { ok: false, problem: 'space' };
    }

    this.pay(player, ship.price);
    this.refresh(player);
    // Das neue Schiff kommt heil aus der Werft.
    player.hp = player.stats.hull;
    this.changed(player);
    this.game.emit({ type: 'roster' });
    return { ok: true, amount: 1 };
  }

  hire(player: Player, wanted: number): ActionResult {
    if (!this.active(player)) return { ok: false, problem: 'offline' };
    if (!this.portAt(player)) return { ok: false, problem: 'port' };
    if (!Number.isInteger(wanted) || wanted < 1) return { ok: false, problem: 'nothing' };
    const free = player.stats.crew - player.crew;
    if (free < 1) return { ok: false, problem: 'crewFull' };
    const price = this.config.game.crew.hirePrice;
    const affordable = price > 0 ? Math.floor(player.gold / price) : free;
    if (affordable < 1) return { ok: false, problem: 'gold' };
    const amount = Math.min(wanted, free, affordable);
    player.gold -= amount * price;
    player.crew += amount;
    this.changed(player);
    return { ok: true, amount };
  }

  // -------------------------------------------------------------------------
  // In der eigenen Bucht: Bauen und Lager
  // -------------------------------------------------------------------------

  /** Gibt dem Spieler eine freie Bucht, falls er noch keine hat. */
  assignBay(player: Player): void {
    const own = this.bays.find((bay) => bay.id === player.bayId);
    if (own && (own.ownerId === 0 || own.ownerId === player.id)) {
      own.ownerId = player.id;
      return;
    }
    const free = this.bays.find((bay) => bay.ownerId === 0);
    player.bayId = free ? free.id : 0;
    if (free) {
      free.ownerId = player.id;
      this.game.dirty = true;
      this.game.emit({ type: 'bays' });
    }
  }

  build(player: Player, id: string): ActionResult {
    if (!this.active(player)) return { ok: false, problem: 'offline' };
    if (!this.atOwnBay(player)) return { ok: false, problem: 'bay' };
    const building = BUILDING_IDS.find((b) => b === id);
    if (!building) return { ok: false, problem: 'unknown' };
    const current = this.level(player, building);
    const cost = this.config.buildings[building].levels[current];
    if (!cost) return { ok: false, problem: 'max' };
    // Kein Gebäude kann höher ausgebaut sein als das Haupthaus.
    if (building !== 'haupthaus' && current + 1 > this.level(player, 'haupthaus')) {
      return { ok: false, problem: 'haupthaus' };
    }
    const problem = this.missing(player, cost);
    if (problem) return { ok: false, problem };

    this.pay(player, cost);
    player.buildings[building] = current + 1;
    this.refresh(player);
    this.changed(player);
    this.game.emit({ type: 'bays' });
    return { ok: true, amount: current + 1 };
  }

  store(player: Player, good: string, action: 'in' | 'out', wanted: number): ActionResult {
    if (!this.active(player)) return { ok: false, problem: 'offline' };
    if (!this.atOwnBay(player)) return { ok: false, problem: 'bay' };
    if (!this.game.goods.some((g) => g.id === good)) return { ok: false, problem: 'unknown' };
    if (!Number.isInteger(wanted) || wanted < 1) return { ok: false, problem: 'nothing' };
    const capacity = this.storageCapacity(player);
    if (capacity < 1) return { ok: false, problem: 'noStorage' };

    const stored = Object.values(player.storage).reduce((sum, n) => sum + n, 0);
    if (action === 'in') {
      const owned = amountOf(player.cargo, good);
      if (owned < 1) return { ok: false, problem: 'nothing' };
      if (capacity - stored < 1) return { ok: false, problem: 'storageFull' };
      const amount = Math.min(wanted, owned, capacity - stored);
      add(player.cargo, good, -amount);
      add(player.storage, good, amount);
      this.changed(player);
      return { ok: true, amount };
    }
    const inStorage = amountOf(player.storage, good);
    if (inStorage < 1) return { ok: false, problem: 'nothing' };
    const room = player.stats.cargoCapacity - this.game.cargoUsed(player);
    if (room < 1) return { ok: false, problem: 'space' };
    const amount = Math.min(wanted, inStorage, room);
    add(player.storage, good, -amount);
    add(player.cargo, good, amount);
    this.changed(player);
    return { ok: true, amount };
  }

  // -------------------------------------------------------------------------
  // Verstecke
  // -------------------------------------------------------------------------

  /** So viele Verstecke darf der Kapitän zurzeit haben: Es hängt an seinem Haupthaus. */
  maxHideouts(player: Player): number {
    const rules = this.config.game.hideouts;
    const level = player.bayId ? this.level(player, 'haupthaus') : 0;
    return level < rules.minMainHouse ? 0 : (level - rules.minMainHouse + 1) * rules.perLevel;
  }

  hideoutsOf(player: Player): Hideout[] {
    return this.hideouts.filter((hideout) => hideout.ownerId === player.id);
  }

  get hideoutRules(): HideoutRules {
    const rules = this.config.game.hideouts;
    return { minMainHouse: rules.minMainHouse, perLevel: rules.perLevel, cost: { gold: rules.gold, goods: { ...rules.goods } } };
  }

  /** Das freie Versteck beanspruchen, in dessen Becken das Schiff liegt. */
  claimHideout(player: Player): ActionResult {
    if (!this.active(player)) return { ok: false, problem: 'offline' };
    const hideout = this.hideoutAt(player);
    if (!hideout) return { ok: false, problem: 'noHideout' };
    if (hideout.ownerId !== 0) return { ok: false, problem: 'hideoutTaken' };
    if (!player.bayId) return { ok: false, problem: 'noBay' };
    const allowed = this.maxHideouts(player);
    if (allowed < 1) return { ok: false, problem: 'haupthaus' };
    if (this.hideoutsOf(player).length >= allowed) return { ok: false, problem: 'hideoutLimit' };
    const rules = this.config.game.hideouts;
    const cost: Cost = { gold: rules.gold, goods: rules.goods };
    const problem = this.missing(player, cost);
    if (problem) return { ok: false, problem };

    this.pay(player, cost);
    hideout.ownerId = player.id;
    this.changed(player);
    this.game.emit({ type: 'bays' });
    this.game.emit({ type: 'toastAll', text: `${player.name} hat das Versteck ${hideout.name} beansprucht. Dort seid ihr alle sicher.` });
    return { ok: true, amount: this.hideoutsOf(player).length };
  }

  /** Beim Laden: Der Spieler bekommt seine gespeicherten Verstecke zurück, soweit sie noch frei sind. */
  claimSavedHideouts(player: Player, raw: unknown): void {
    if (!Array.isArray(raw)) return;
    for (const id of raw) {
      const hideout = this.hideouts.find((one) => one.id === id);
      if (hideout && hideout.ownerId === 0) hideout.ownerId = player.id;
    }
  }

  hideoutInfos(): HideoutInfo[] {
    return this.hideouts.map((hideout) => {
      const owner = hideout.ownerId ? this.game.getPlayer(hideout.ownerId) : undefined;
      return {
        id: hideout.id,
        name: hideout.name,
        plot: hideout.plot,
        dock: hideout.dock,
        ownerId: owner ? owner.id : 0,
        ownerName: owner ? owner.name : '',
        ownerLook: owner ? owner.look : 0,
        ownerFlag: owner ? owner.flag : '',
      };
    });
  }

  bayInfos(): BayInfo[] {
    return this.bays.map((bay) => {
      const owner = bay.ownerId ? this.game.getPlayer(bay.ownerId) : undefined;
      return {
        id: bay.id,
        name: bay.name,
        plot: bay.plot,
        dock: bay.dock,
        ownerId: owner ? owner.id : 0,
        ownerName: owner ? owner.name : '',
        ownerLook: owner ? owner.look : 0,
        ownerFlag: owner ? owner.flag : '',
        haupthaus: owner ? this.level(owner, 'haupthaus') : 0,
        steg: owner ? this.level(owner, 'steg') : 0,
        tuerme: owner ? this.level(owner, 'tuerme') : 0,
        mauer: owner ? this.level(owner, 'mauer') : 0,
        ruins: this.game.boss.bayRuined(bay.id),
      };
    });
  }

  // -------------------------------------------------------------------------
  // Die gemeinsame Pirateninsel
  // -------------------------------------------------------------------------

  /** Die nächste Ausbaustufe oder undefined, wenn die Insel fertig ist. */
  private nextIslandLevel(): (Cost & { name: string }) | undefined {
    return this.config.island.levels[this.island.level];
  }

  donate(player: Player, what: string, wanted: number): ActionResult {
    if (!this.active(player)) return { ok: false, problem: 'offline' };
    const port = this.portAt(player);
    if (!this.islandPort || port?.id !== this.islandPort.id) return { ok: false, problem: 'island' };
    const need = this.nextIslandLevel();
    if (!need) return { ok: false, problem: 'done' };
    if (!Number.isInteger(wanted) || wanted < 1) return { ok: false, problem: 'nothing' };

    const isGold = what === 'gold';
    if (!isGold && !Object.hasOwn(need.goods, what)) return { ok: false, problem: 'notNeeded' };
    const open = isGold ? need.gold - this.island.have.gold : amountOf(need.goods, what) - amountOf(this.island.have.goods, what);
    if (open < 1) return { ok: false, problem: 'notNeeded' };
    const owned = isGold ? player.gold : amountOf(player.cargo, what);
    if (owned < 1) return { ok: false, problem: isGold ? 'gold' : 'nothing' };

    const amount = Math.min(wanted, open, owned);
    const given = (this.island.contributions[player.name] ??= emptyCost());
    if (isGold) {
      player.gold -= amount;
      this.island.have.gold += amount;
      given.gold += amount;
    } else {
      add(player.cargo, what, -amount);
      add(this.island.have.goods, what, amount);
      add(given.goods, what, amount);
    }
    this.changed(player);
    this.checkIslandLevel();
    this.game.emit({ type: 'island' });
    return { ok: true, amount };
  }

  /**
   * Reste aus geteilter Beute wandern in die Kasse der Insel (Piratenehre).
   * Gibt false zurück, wenn die Insel fertig ist und nichts mehr braucht.
   */
  /** Was ein Kapitän bisher in die Pirateninsel eingezahlt hat. */
  contributionOf(name: string): Cost {
    return Object.hasOwn(this.island.contributions, name) ? (this.island.contributions[name] ?? emptyCost()) : emptyCost();
  }

  /**
   * Die Festung ist gefallen: Ein Teil dessen, was für die nächste Stufe schon
   * gesammelt war, geht verloren. Fertige Stufen bleiben. Gibt zurück, ob etwas fehlt.
   */
  plunderIsland(share: number): boolean {
    const have = this.island.have;
    let lost = false;
    const goldLost = Math.round(have.gold * share);
    if (goldLost > 0) {
      have.gold -= goldLost;
      lost = true;
    }
    for (const [good, amount] of Object.entries(have.goods)) {
      const goodLost = Math.round(amount * share);
      if (goodLost < 1) continue;
      add(have.goods, good, -goodLost);
      lost = true;
    }
    if (lost) {
      this.game.dirty = true;
      this.game.emit({ type: 'island' });
    }
    return lost;
  }

  addToTreasury(gold: number): boolean {
    if (gold < 1 || !this.nextIslandLevel()) return false;
    this.island.have.gold += gold;
    (this.island.contributions[TREASURY_NAME] ??= emptyCost()).gold += gold;
    this.game.dirty = true;
    this.checkIslandLevel();
    this.game.emit({ type: 'island' });
    return true;
  }

  private checkIslandLevel(): void {
    for (let need = this.nextIslandLevel(); need; need = this.nextIslandLevel()) {
      const have = this.island.have;
      const enough = have.gold >= need.gold && Object.entries(need.goods).every(([good, amount]) => amountOf(have.goods, good) >= amount);
      if (!enough) return;
      have.gold -= need.gold;
      for (const [good, amount] of Object.entries(need.goods)) add(have.goods, good, -amount);
      this.island.level++;
      for (const player of this.game.onlinePlayers()) {
        this.game.emit({ type: 'toast', playerId: player.id, text: `Die Pirateninsel ist gewachsen: ${need.name} fertig!` });
      }
    }
  }

  islandInfo(): IslandInfo | null {
    if (!this.islandPort) return null;
    const need = this.nextIslandLevel();
    return {
      portId: this.islandPort.id,
      name: this.config.island.name,
      level: this.island.level,
      levelNames: this.config.island.levels.map((level) => level.name),
      have: { gold: this.island.have.gold, goods: { ...this.island.have.goods } },
      need: need ? { gold: need.gold, goods: { ...need.goods } } : null,
      contributions: Object.entries(this.island.contributions)
        .map(([name, cost]) => ({ name, gold: cost.gold, goods: { ...cost.goods } }))
        .sort((a, b) => b.gold - a.gold || a.name.localeCompare(b.name)),
    };
  }

  // -------------------------------------------------------------------------
  // Türme
  // -------------------------------------------------------------------------

  /** Die Türme einer Bucht schießen auf Piraten in ihrer Reichweite. */
  step(dt: number): void {
    const bayConfig = this.config.game.bay;
    for (const bay of this.bays) {
      if (bay.towerReload > 0) bay.towerReload -= dt;
      if (bay.ownerId === 0 || bay.towerReload > 0) continue;
      const owner = this.game.getPlayer(bay.ownerId);
      const towers = owner ? this.level(owner, 'tuerme') : 0;
      if (!owner || towers < 1) continue;

      const ts = this.game.world.tileSize;
      const from = { x: (bay.plot.x + PLOT_TILES / 2) * ts, y: (bay.plot.y + 0.5) * ts };
      let target: { x: number; y: number; heading: number; speed: number } | null = null;
      let nearest = bayConfig.towerRange;
      for (const npc of this.game.npcs.list) {
        if (!npc.alive || npc.kind !== 'pirate' || this.game.inBasin(npc)) continue;
        const distance = Math.hypot(npc.x - from.x, npc.y - from.y);
        if (distance < nearest) {
          nearest = distance;
          target = npc;
        }
      }
      if (!target) continue;

      // Etwas vorhalten: dorthin zielen, wo der Pirat ist, wenn die Kugel ankommt.
      const flight = nearest / this.game.combat.ballSpeed;
      const aimX = target.x + Math.cos(target.heading) * target.speed * flight;
      const aimY = target.y + Math.sin(target.heading) * target.speed * flight;
      const angle = Math.atan2(aimY - from.y, aimX - from.x);
      for (let i = 0; i < towers; i++) {
        this.game.shootFrom(from.x, from.y, angle + (i - (towers - 1) / 2) * 0.06, bayConfig.towerRange + 40, owner.id);
      }
      bay.towerReload = bayConfig.towerReloadSeconds;
    }
  }

  // -------------------------------------------------------------------------
  // Speichern und Laden
  // -------------------------------------------------------------------------

  exportIsland(): SavedIsland {
    return JSON.parse(JSON.stringify(this.island)) as SavedIsland;
  }

  importIsland(raw: unknown): void {
    if (typeof raw !== 'object' || raw === null) return;
    const data = raw as { level?: unknown; have?: unknown; contributions?: unknown };
    const maxLevel = this.config.island.levels.length;
    const level = typeof data.level === 'number' && Number.isInteger(data.level) ? Math.min(maxLevel, Math.max(0, data.level)) : 0;
    this.island = { level, have: this.cleanCost(data.have), contributions: {} };
    if (typeof data.contributions === 'object' && data.contributions !== null) {
      for (const [name, cost] of Object.entries(data.contributions).slice(0, 200)) {
        if (name.length > 0 && name.length <= 40) this.island.contributions[name] = this.cleanCost(cost);
      }
    }
  }

  /** Nur ganze, nicht negative Mengen bekannter Waren übernehmen. */
  cleanCost(raw: unknown): Cost {
    const cost = emptyCost();
    if (typeof raw !== 'object' || raw === null) return cost;
    const data = raw as { gold?: unknown; goods?: unknown };
    if (typeof data.gold === 'number' && Number.isFinite(data.gold)) cost.gold = Math.max(0, Math.floor(data.gold));
    cost.goods = this.cleanGoods(data.goods);
    return cost;
  }

  /** Ausbaustufen aus einem Spielstand: nur bekannte Namen, höchstens die höchste Stufe. */
  cleanLevels(raw: unknown, kind: 'upgrades' | 'buildings'): Record<string, number> {
    const levels: Record<string, number> = {};
    if (typeof raw !== 'object' || raw === null) return levels;
    const defs: Record<string, { levels: Cost[] }> = kind === 'upgrades' ? this.config.upgrades : this.config.buildings;
    for (const [id, def] of Object.entries(defs)) {
      const value = Object.hasOwn(raw, id) ? (raw as Record<string, unknown>)[id] : 0;
      if (typeof value === 'number' && Number.isFinite(value) && value >= 1) {
        levels[id] = Math.min(def.levels.length, Math.floor(value));
      }
    }
    // Spielstände aus Etappe 4 kennen das Haupthaus noch nicht: Es ist dann
    // so hoch wie das höchste Gebäude, damit nichts ungültig wird.
    if (kind === 'buildings' && !Object.hasOwn(levels, 'haupthaus')) {
      const highest = Math.max(0, ...Object.values(levels));
      const max = this.config.buildings.haupthaus.levels.length;
      if (highest > 0) levels.haupthaus = Math.min(max, highest);
    }
    return levels;
  }

  /** Beim Laden: Der Spieler bekommt seine gespeicherte Bucht zurück, wenn sie noch frei ist. */
  claimBay(player: Player): void {
    const bay = this.bays.find((b) => b.id === player.bayId);
    if (bay && bay.ownerId === 0) bay.ownerId = player.id;
    else player.bayId = 0;
  }

  cleanGoods(raw: unknown): Record<string, number> {
    const goods: Record<string, number> = {};
    if (typeof raw !== 'object' || raw === null) return goods;
    for (const good of this.game.goods) {
      const amount = Object.hasOwn(raw, good.id) ? (raw as Record<string, unknown>)[good.id] : 0;
      if (typeof amount === 'number' && Number.isFinite(amount) && amount >= 1) goods[good.id] = Math.floor(amount);
    }
    return goods;
  }

  private active(player: Player): boolean {
    return player.online && player.sunkFor <= 0;
  }
}
