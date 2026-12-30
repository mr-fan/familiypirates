// Aufträge vom Gouverneur und vom Piratenkönig, dazu zwei Vorhaben für die ganze
// Bande: die große Lieferung nach einem Sturm und die Wettfahrt. Jeder Kapitän hat
// höchstens einen Auftrag. Erledigt wird er von selbst: Wer mit der Ware im richtigen
// Hafen liegt, hat geliefert. Wer aufgibt, verliert nichts.
// Die Werte stehen in data/contracts.json.

import { CONTRACT_KINDS, type ContractInfo, type ContractKind, type PortInfo, type RaceInfo, type ReliefInfo } from '../../shared/protocol.ts';
import type { Config, ContractsConfig, NpcDef } from './config.ts';
import type { Game, Player } from './game.ts';
import type { Npc } from './npc.ts';

/** Friedliche Aufträge: Kapitäne im Schonmodus bekommen nur diese. */
const PEACEFUL: ContractKind[] = ['delivery', 'letter', 'explorer', 'flotsam'];
/** Entfernt sich der Kapitän weiter als so vom Schiff, das er begleitet, wartet es auf ihn (Pixel). */
const CONVOY_WAITS = 800;
/** Ist der Kapitän so lange nicht im Spiel, fährt das Schiff ohne ihn weiter (Sekunden). */
const CONVOY_PATIENCE = 60;
/** Wo auf dem Weg die Räuber auftauchen, als Teil der Strecke. */
const RAIDER_AT = [0.3, 0.65];
/** Wie weit vor dem Schiff sie auftauchen (Pixel). */
const RAIDER_DISTANCE = 750;

/** Ein angenommener oder angebotener Auftrag, wie ihn der Server und der Spielstand kennen. */
export interface Contract {
  kind: ContractKind;
  /** Aus welchem Hafen er stammt. */
  fromId: string;
  /** Wohin es geht. Leer, wenn der Ort egal ist. */
  toId: string;
  goodId: string;
  need: number;
  have: number;
  gold: number;
  /** Beim Entdecker: wie viele Häfen schon vorher im Preisbuch standen. */
  base: number;
}

interface Convoy {
  ship: Npc;
  raiders: Npc[];
  /** Länge der ganzen Strecke, um zu wissen, wann die Räuber kommen. */
  length: number;
  sent: number;
  awayFor: number;
}

interface Relief {
  portId: string;
  goodId: string;
  need: number;
  have: number;
  left: number;
  /** Wer wie viel gebracht hat. */
  shares: Map<number, number>;
}

interface Race {
  phase: 'gather' | 'run';
  from: PortInfo;
  to: PortInfo;
  left: number;
  racers: Set<number>;
  finished: number[];
  /** Allein gegen die Zeit: So viele Sekunden sind erlaubt. */
  par: number;
  ran: number;
}

export type ContractProblem = 'port' | 'noOffer' | 'busy' | 'noRelief' | 'goods' | 'raceRunning' | 'racePause' | 'noRace';
export type ContractResult = { ok: true } | { ok: false; problem: ContractProblem };

export interface SavedContracts {
  relief: { portId: string; goodId: string; need: number; have: number; left: number; shares: [number, number][] } | null;
}

const NOTHING: Omit<Contract, 'kind' | 'fromId' | 'gold'> = { toId: '', goodId: '', need: 1, have: 0, base: 0 };

export class Contracts {
  private readonly game: Game;
  private readonly config: ContractsConfig;
  /** Was jedem Kapitän im letzten Hafen angeboten wurde. */
  private readonly offers = new Map<number, { portId: string; list: Contract[]; at: number }>();
  private readonly convoys = new Map<number, Convoy>();
  private relief: Relief | null = null;
  private reliefIn: number;
  private race: Race | null = null;
  /** Sekunden, bis wieder jemand zur Wettfahrt rufen darf. */
  private racePause = 0;

  constructor(game: Game, config: Config) {
    this.game = game;
    this.config = config.contracts;
    // Zum ersten Mal schon nach der halben Zeit.
    this.reliefIn = config.contracts.relief.everySeconds / 2;
  }

  get racing(): boolean {
    return this.race !== null;
  }

  private port(id: string): PortInfo | undefined {
    return this.game.ports.find((port) => port.id === id);
  }

  private goodName(id: string): string {
    return this.game.goods.find((good) => good.id === id)?.name ?? id;
  }

  private toast(playerId: number, text: string): void {
    this.game.emit({ type: 'toast', playerId, text });
  }

  private you(player: Player): void {
    this.game.dirty = true;
    this.game.emit({ type: 'you', playerId: player.id });
  }

  private whole(range: [number, number]): number {
    return range[0] + Math.floor(this.game.random() * (range[1] - range[0] + 1));
  }

  // -------------------------------------------------------------------------
  // Angebote
  // -------------------------------------------------------------------------

  /** Aufträge gibt es beim Gouverneur und beim Piratenkönig, also in jedem Hafen. */
  offersFor(player: Player): Contract[] {
    const port = this.game.economy.portAt(player);
    const known = this.offers.get(player.id);
    return port && known?.portId === port.id ? known.list : [];
  }

  /** Einmal in der Sekunde für jeden Kapitän: Angebote erneuern, Lieferungen und Besuche erkennen. */
  lookAround(player: Player): void {
    const port = this.game.economy.portAt(player);
    if (port) {
      const known = this.offers.get(player.id);
      const old = this.game.tick - (known?.at ?? 0) > this.config.refreshSeconds * this.game.tickRate;
      if (this.config.offers > 0 && (!known || known.portId !== port.id || old)) {
        this.offers.set(player.id, { portId: port.id, list: this.makeOffers(player, port), at: this.game.tick });
        this.you(player);
      }
    }
    const contract = player.contract;
    if (!contract) return;
    if (contract.kind === 'delivery' && port?.id === contract.toId) {
      const aboard = player.cargo[contract.goodId] ?? 0;
      if (aboard < contract.need) return;
      if (aboard > contract.need) player.cargo[contract.goodId] = aboard - contract.need;
      else delete player.cargo[contract.goodId];
      contract.have = contract.need;
      this.complete(player, contract);
    } else if (contract.kind === 'letter' && port?.id === contract.toId) {
      this.complete(player, contract);
    } else if (contract.kind === 'explorer') {
      this.progress(player, 'explorer', player.visited.length - contract.base - contract.have);
    }
  }

  private makeOffers(player: Player, port: PortInfo): Contract[] {
    const game = this.game;
    const peaceful = game.isGentle(player.id);
    const possible = CONTRACT_KINDS.filter((kind) => {
      if (this.config.kinds[kind].weight <= 0) return false;
      if (peaceful && !PEACEFUL.includes(kind)) return false;
      if (kind === 'explorer') return game.ports.length - player.visited.length >= this.config.kinds.explorer.need;
      if (kind === 'pirates') return game.settings.pirates > 0;
      if (kind === 'kraken') return game.settings.hazards > 0;
      return game.ports.length > 1;
    });
    const list: Contract[] = [];
    while (list.length < this.config.offers && possible.length > 0) {
      let roll = game.random() * possible.reduce((sum, kind) => sum + this.config.kinds[kind].weight, 0);
      let index = possible.findIndex((kind) => (roll -= this.config.kinds[kind].weight) < 0);
      if (index < 0) index = possible.length - 1;
      const kind = possible.splice(index, 1)[0];
      const contract = kind ? this.make(kind, player, port) : null;
      if (contract) list.push(contract);
    }
    return list;
  }

  /** Ein Hafen in passender Entfernung. */
  private target(from: PortInfo, [low, high]: [number, number]): PortInfo | null {
    const distance = (port: PortInfo): number => Math.hypot(port.dock.x - from.dock.x, port.dock.y - from.dock.y);
    const fitting = this.game.ports.filter((port) => port !== from && distance(port) >= low && distance(port) <= high);
    const others = this.game.ports.filter((port) => port !== from).sort((a, b) => distance(a) - distance(b));
    const list = fitting.length > 0 ? fitting : others.slice(0, 1);
    return list[Math.floor(this.game.random() * list.length)] ?? null;
  }

  private make(kind: ContractKind, player: Player, from: PortInfo): Contract | null {
    const { gold, goldPerDistance, need } = this.config.kinds[kind];
    const contract: Contract = { ...NOTHING, kind, fromId: from.id, gold, need };
    if (kind === 'delivery' || kind === 'letter' || kind === 'escort') {
      const to = this.target(from, this.config.kinds[kind].distance);
      if (!to) return null;
      contract.toId = to.id;
      contract.gold += Math.hypot(to.dock.x - from.dock.x, to.dock.y - from.dock.y) * goldPerDistance;
      if (kind === 'delivery') {
        // Eine Ware, die es am Ziel nicht am billigsten gibt: Sonst wäre die Fahrt sinnlos.
        const goods = this.game.goods.filter((good) => this.game.ports.some((port) => port !== to && (port.prices[good.id]?.buy ?? Infinity) <= (to.prices[good.id]?.buy ?? 0)));
        const good = goods[Math.floor(this.game.random() * goods.length)] ?? this.game.goods[0];
        if (!good) return null;
        contract.goodId = good.id;
        const [low, high] = this.config.deliveryAmount;
        const price = Math.min(...this.game.ports.map((port) => port.prices[good.id]?.buy ?? Infinity));
        // Teure Waren in kleinen Mengen, damit sich auch junge Kapitäne den Einkauf leisten können.
        contract.need = Math.max(1, Math.min(low + Math.floor(this.game.random() * (high - low + 1)), Math.floor(this.config.deliveryBudget / price)));
        contract.gold += contract.need * price * this.config.deliveryFactor;
      }
    }
    if (kind === 'explorer') contract.base = player.visited.length;
    contract.gold = Math.round(contract.gold / 5) * 5;
    return contract;
  }

  /** So sieht der Kapitän einen Auftrag: Titel, Aufgabe und wie weit er ist. */
  describe(contract: Contract, player: Player): ContractInfo {
    const to = this.port(contract.toId)?.name ?? '';
    const n = contract.need;
    const texts: Record<ContractKind, [string, string]> = {
      delivery: ['Eilige Lieferung', `Bring ${n} ${this.goodName(contract.goodId)} nach ${to}. Kaufen musst du die Ware selbst.`],
      letter: ['Flaschenpost', `Bring diese Flaschenpost nach ${to}. Aber nicht lesen!`],
      explorer: ['Entdecker', `Besuche ${n} Häfen, in denen du noch nie warst.`],
      flotsam: ['Treibgut sammeln', `Fische ${n} Kisten oder Fässer aus dem Meer.`],
      pirates: ['Piratenjagd', `Versenke ${n} Piratenschiffe.`],
      escort: ['Geleitschutz', `Bring ein Handelsschiff sicher nach ${to}. Bleib bei ihm, unterwegs lauern Räuber.`],
      kraken: ['Krakenjäger', 'Vertreibe eine Krake. Zusammen mit anderen geht es leichter.'],
    };
    const [title, text] = texts[contract.kind];
    const have = contract.kind === 'delivery' ? Math.min(n, player.cargo[contract.goodId] ?? 0) : contract.have;
    const info: ContractInfo = { kind: contract.kind, title, text, gold: contract.gold, need: n, have, toId: contract.toId };
    const ship = this.convoys.get(player.id)?.ship;
    if (contract === player.contract && ship) info.shipId = ship.id;
    return info;
  }

  // -------------------------------------------------------------------------
  // Annehmen, erfüllen, aufgeben
  // -------------------------------------------------------------------------

  take(player: Player, index: number): ContractResult {
    const contract = this.offersFor(player)[index];
    if (!contract) return { ok: false, problem: 'noOffer' };
    if (player.contract) return { ok: false, problem: 'busy' };
    // Ein eigenes Exemplar: Das Angebot verschwindet vom Brett.
    player.contract = { ...contract, base: player.visited.length };
    this.offers.get(player.id)?.list.splice(index, 1);
    if (contract.kind === 'escort') this.startConvoy(player, player.contract);
    const info = this.describe(player.contract, player);
    this.toast(player.id, `Auftrag angenommen: ${info.text}`);
    this.you(player);
    return { ok: true };
  }

  cancel(player: Player): ContractResult {
    if (!player.contract) return { ok: false, problem: 'noOffer' };
    this.drop(player, 'Auftrag zurückgegeben. Das kostet nichts, der Nächste wartet schon.');
    return { ok: true };
  }

  private drop(player: Player, text: string): void {
    player.contract = null;
    this.endConvoy(player.id);
    this.toast(player.id, text);
    this.you(player);
  }

  /** Ein Schritt weiter bei einem Auftrag zum Zählen. */
  progress(player: Player, kind: ContractKind, amount = 1): void {
    const contract = player.contract;
    if (!contract || contract.kind !== kind || amount < 1) return;
    contract.have = Math.min(contract.need, contract.have + amount);
    if (contract.have >= contract.need) this.complete(player, contract);
    else {
      this.toast(player.id, `${this.describe(contract, player).title}: ${contract.have} von ${contract.need} geschafft.`);
      this.you(player);
    }
  }

  private complete(player: Player, contract: Contract): void {
    const game = this.game;
    const { title } = this.describe(contract, player);
    player.contract = null;
    this.endConvoy(player.id);
    player.gold += contract.gold;
    player.deeds.loot += contract.gold;
    player.tally.contracts++;
    const from = this.port(contract.fromId);
    // Der Piratenkönig vergibt kein Ansehen bei den Nationen, dafür zahlt er mehr.
    const nation = from?.governor ? from.flag : null;
    const bonus = nation ? 0 : Math.round(contract.gold * this.config.pirateBonus);
    player.gold += bonus;
    player.deeds.loot += bonus;
    this.toast(player.id, `Auftrag erfüllt: ${title}! Du bekommst ${contract.gold + bonus} Gold${nation ? ` und ${this.config.reputation} Punkte Ansehen in ${game.diplomacy.nameOf(nation)}` : ''}.`);
    if (nation) game.diplomacy.change(player, nation, this.config.reputation);
    this.you(player);
    game.emit({ type: 'ranking' });
  }

  onNpcSunk(npc: Npc, sharers: Player[]): void {
    if (npc.kind === 'pirate') for (const player of sharers) this.progress(player, 'pirates');
  }

  // -------------------------------------------------------------------------
  // Geleitschutz
  // -------------------------------------------------------------------------

  private startConvoy(player: Player, contract: Contract): void {
    const from = this.port(contract.fromId);
    const to = this.port(contract.toId);
    if (!from || !to) return;
    const path = this.game.nav.findPath(from.dock, to.dock) ?? [to.dock];
    let length = 0;
    path.forEach((point, i) => {
      const before = i === 0 ? from.dock : path[i - 1];
      if (before) length += Math.hypot(point.x - before.x, point.y - before.y);
    });
    const def: NpcDef = { name: 'Handelsschiff', behavior: 'merchant', ship: this.config.escort.ship, count: 0, sightRange: 0, respawnSeconds: 1, lootGold: [0, 0], lootCargo: [0, 0] };
    const first = path[0] ?? to.dock;
    const ship = this.game.npcs.addFleetShip({
      def,
      name: `Schützling von ${player.name}`,
      nation: from.flag,
      hullFactor: this.config.escort.hullFactor,
      place: from.dock,
      heading: Math.atan2(first.y - from.dock.y, first.x - from.dock.x),
      fleet: { group: 'convoy', role: 'leader', leader: null, route: [{ ...to.dock, rest: 0 }], arrived: false, slot: 0 },
    });
    this.convoys.set(player.id, { ship, raiders: [], length, sent: 0, awayFor: 0 });
  }

  private endConvoy(playerId: number): void {
    const convoy = this.convoys.get(playerId);
    if (!convoy) return;
    this.convoys.delete(playerId);
    this.game.npcs.removeShips([convoy.ship, ...convoy.raiders]);
  }

  private stepConvoys(dt: number): void {
    for (const [id, convoy] of this.convoys) {
      const player = this.game.getPlayer(id);
      const contract = player?.contract;
      if (!player || contract?.kind !== 'escort') {
        this.endConvoy(id);
        continue;
      }
      if (!player.online) {
        convoy.ship.wait = 1;
        convoy.awayFor += dt;
        if (convoy.awayFor > CONVOY_PATIENCE) this.drop(player, 'Das Handelsschiff ist ohne dich weitergefahren.');
        continue;
      }
      convoy.awayFor = 0;
      if (!convoy.ship.alive) {
        this.drop(player, 'Das Handelsschiff wurde versenkt. Schade! Die Mannschaft ist gerettet, versuch es ruhig noch einmal.');
        continue;
      }
      const to = this.port(contract.toId);
      if (!to || convoy.ship.fleet?.arrived || Math.hypot(convoy.ship.x - to.dock.x, convoy.ship.y - to.dock.y) < this.game.tradeRange) {
        contract.have = contract.need;
        this.complete(player, contract);
        continue;
      }
      // Ohne seinen Beschützer fährt es nicht weiter.
      if (this.game.isBusy(id)) {
        // Während sein Beschützer ficht oder rätselt, ist es selbst in Sicherheit.
        convoy.ship.wait = 0.5;
        convoy.ship.protectedFor = Math.max(convoy.ship.protectedFor, 0.5);
        continue;
      }
      if (player.sunkFor > 0 || Math.hypot(player.x - convoy.ship.x, player.y - convoy.ship.y) > CONVOY_WAITS) {
        convoy.ship.wait = 0.5;
        continue;
      }
      const togo = Math.hypot(convoy.ship.x - to.dock.x, convoy.ship.y - to.dock.y);
      const at = RAIDER_AT[convoy.sent];
      if (at !== undefined && convoy.sent < this.config.escort.raiders && this.game.settings.pirates > 0 && togo < convoy.length * (1 - at) && !this.game.inBasin(convoy.ship)) {
        convoy.sent++;
        this.sendRaider(player, convoy);
      }
    }
  }

  private sendRaider(player: Player, convoy: Convoy): void {
    const game = this.game;
    const ship = convoy.ship;
    let place = null;
    for (let attempt = 0; attempt < 16 && !place; attempt++) {
      const angle = ship.heading + (game.random() - 0.5) * 2.4;
      const spot = { x: ship.x + Math.cos(angle) * RAIDER_DISTANCE, y: ship.y + Math.sin(angle) * RAIDER_DISTANCE };
      if (game.nav.isOpenWater(spot) && !game.inBasin(spot)) place = spot;
    }
    if (!place) return;
    const def: NpcDef = { name: 'Räuber', behavior: 'pirate', ship: this.config.escort.raiderShip, count: 0, sightRange: 900, respawnSeconds: 1, lootGold: this.config.escort.raiderGold, lootCargo: [0, 0] };
    convoy.raiders.push(
      game.npcs.addFleetShip({
        def,
        name: 'Räuber',
        nation: '',
        hullFactor: this.config.escort.raiderHullFactor,
        place,
        heading: Math.atan2(ship.y - place.y, ship.x - place.x),
        fleet: { group: 'convoy', role: 'raider', leader: ship, route: [], arrived: false, slot: 0 },
      }),
    );
    this.toast(player.id, 'Räuber voraus! Beschütze das Handelsschiff.');
  }

  // -------------------------------------------------------------------------
  // Große Lieferung nach einem Sturm
  // -------------------------------------------------------------------------

  private stepRelief(dt: number): void {
    const config = this.config.relief;
    if (this.relief) {
      this.relief.left -= dt;
      if (this.relief.left <= 0) this.endRelief(this.relief, false);
      return;
    }
    if (config.everySeconds <= 0) return;
    this.reliefIn -= dt;
    if (this.reliefIn <= 0) {
      this.reliefIn = config.everySeconds;
      this.startRelief();
    }
  }

  startRelief(): void {
    const game = this.game;
    const ports = game.ports.filter((port) => port.governor);
    const port = ports[Math.floor(game.random() * ports.length)];
    const goods = this.config.relief.goods.filter((id) => game.goods.some((good) => good.id === id));
    const goodId = goods[Math.floor(game.random() * goods.length)];
    if (!port || goodId === undefined) return;
    this.relief = { portId: port.id, goodId, need: this.config.relief.perCaptain * Math.max(1, game.onlinePlayers().length), have: 0, left: this.config.relief.seconds, shares: new Map() };
    game.dirty = true;
    game.emit({ type: 'toastAll', text: `Ein Sturm hat ${port.name} getroffen! Die Stadt braucht ${this.relief.need} ${this.goodName(goodId)}. Helft zusammen und gebt es beim Gouverneur ab.` });
    game.emit({ type: 'quests' });
  }

  /** Ein Kapitän gibt beim Gouverneur der getroffenen Stadt Waren ab. */
  help(player: Player, amount: number): ContractResult {
    const relief = this.relief;
    if (!relief) return { ok: false, problem: 'noRelief' };
    if (this.game.economy.portAt(player)?.id !== relief.portId) return { ok: false, problem: 'port' };
    const aboard = player.cargo[relief.goodId] ?? 0;
    const count = Math.min(amount, aboard, relief.need - relief.have);
    if (count < 1) return { ok: false, problem: 'goods' };
    if (aboard > count) player.cargo[relief.goodId] = aboard - count;
    else delete player.cargo[relief.goodId];
    relief.have += count;
    relief.shares.set(player.id, (relief.shares.get(player.id) ?? 0) + count);
    this.you(player);
    if (relief.have >= relief.need) this.endRelief(relief, true);
    else this.game.emit({ type: 'quests' });
    return { ok: true };
  }

  private endRelief(relief: Relief, done: boolean): void {
    const game = this.game;
    this.relief = null;
    this.reliefIn = this.config.relief.everySeconds;
    const port = this.port(relief.portId);
    const helpers = [...relief.shares.keys()].map((id) => game.getPlayer(id)).filter((p): p is Player => p !== undefined);
    const price = Math.max(...game.ports.map((one) => one.prices[relief.goodId]?.buy ?? 0));
    if (helpers.length > 0) {
      // Piratenehre: Geschafft wird gemeinsam, also bekommt jeder Helfer gleich viel.
      // Reicht es nicht ganz, bezahlt die Stadt jedem, was er gebracht hat.
      const equal = Math.round((relief.need * price * this.config.relief.factor) / helpers.length / 5) * 5;
      for (const player of helpers) {
        const gold = done ? equal : (relief.shares.get(player.id) ?? 0) * price;
        player.gold += gold;
        player.deeds.loot += gold;
        const thanks = done ? `${port?.name ?? 'Die Stadt'} ist gerettet! Alle Helfer bekommen gleich viel: ${gold} Gold für dich.` : `Die Zeit ist um. ${port?.name ?? 'Die Stadt'} dankt trotzdem und bezahlt deine Waren: ${gold} Gold.`;
        this.toast(player.id, thanks);
        if (port) game.diplomacy.change(player, port.flag, done ? this.config.relief.reputation : Math.round(this.config.relief.reputation / 2));
        this.you(player);
      }
      game.emit({ type: 'ranking' });
    }
    for (const other of game.onlinePlayers()) {
      if (!helpers.includes(other)) this.toast(other.id, done ? `${port?.name ?? 'Die Stadt'} hat alles, was sie nach dem Sturm brauchte.` : `Die Sammlung für ${port?.name ?? 'die Stadt'} ist vorbei.`);
    }
    game.dirty = true;
    game.emit({ type: 'quests' });
  }

  reliefInfo(): ReliefInfo | null {
    const relief = this.relief;
    return relief ? { portId: relief.portId, goodId: relief.goodId, need: relief.need, have: relief.have } : null;
  }

  // -------------------------------------------------------------------------
  // Wettfahrt
  // -------------------------------------------------------------------------

  /** Ein Kapitän ruft im Hafen zur Wettfahrt. Alle haben Zeit, dorthin zu kommen. */
  callRace(player: Player): ContractResult {
    const game = this.game;
    const from = game.economy.portAt(player);
    if (!from) return { ok: false, problem: 'port' };
    if (this.race) return { ok: false, problem: 'raceRunning' };
    if (this.racePause > 0) return { ok: false, problem: 'racePause' };
    const to = this.target(from, this.config.race.distance);
    if (!to) return { ok: false, problem: 'noRace' };
    const alone = game.onlinePlayers().length < 2;
    this.race = { phase: 'gather', from, to, left: alone ? this.config.race.aloneSeconds : this.config.race.gatherSeconds, racers: new Set(), finished: [], par: 0, ran: 0 };
    for (const other of game.onlinePlayers()) {
      other.protectedFor = Math.max(other.protectedFor, game.combat.protectSeconds);
      game.emit({
        type: 'scene',
        playerId: other.id,
        picture: 'wettrennen',
        title: `Wettfahrt nach ${to.name}!`,
        text: alone
          ? `Du fährst gegen die Zeit. Der Start ist in ${this.race.left} Sekunden hier in ${from.name}. Warte im Hafenbecken auf das Kommando!`
          : `${player.name} ruft zur Wettfahrt. Start ist in ${this.race.left} Sekunden in ${from.name}. Wer dann im Hafenbecken liegt, fährt mit!`,
      });
    }
    game.emit({ type: 'quests' });
    return { ok: true };
  }

  private stepRace(dt: number): void {
    const race = this.race;
    if (this.racePause > 0) this.racePause -= dt;
    if (!race) return;
    const game = this.game;
    const before = race.left;
    race.left -= dt;
    if (race.phase === 'gather') {
      const inside = game.onlinePlayers().filter((p) => p.sunkFor <= 0 && game.economy.portAt(p) === race.from);
      if (before > 5 && race.left <= 5) for (const p of inside) this.toast(p.id, 'Macht euch bereit ...');
      if (race.left > 0) return;
      if (inside.length === 0) {
        this.endRace();
        game.emit({ type: 'toastAll', text: 'Die Wettfahrt fällt aus: Am Start war niemand da.' });
        return;
      }
      const path = game.nav.findPath(race.from.dock, race.to.dock) ?? [race.to.dock];
      let length = 0;
      let last = race.from.dock;
      for (const point of path) {
        length += Math.hypot(point.x - last.x, point.y - last.y);
        last = point;
      }
      const slowest = Math.min(...inside.map((p) => p.stats.maxSpeed));
      race.phase = 'run';
      race.racers = new Set(inside.map((p) => p.id));
      race.par = Math.round(length / (slowest * this.config.race.parSpeed)) + 6;
      race.left = race.par * 2.5;
      for (const p of inside) this.toast(p.id, race.racers.size > 1 ? `Los! Wer zuerst in ${race.to.name} ist, gewinnt!` : `Los! Du hast ${race.par} Sekunden bis ${race.to.name}.`);
      game.emit({ type: 'quests' });
      return;
    }

    race.ran += dt;
    for (const id of race.racers) {
      if (race.finished.includes(id)) continue;
      const player = game.getPlayer(id);
      if (!player?.online) race.racers.delete(id);
      else if (player.sunkFor <= 0 && game.economy.portAt(player) === race.to) this.finish(race, player);
    }
    const alone = race.par > 0 && race.racers.size === 1 && race.finished.length === 0;
    if (alone && race.ran > race.par && race.ran - dt <= race.par) {
      const only = [...race.racers][0];
      if (only !== undefined) this.toast(only, 'Die Zeit ist um. Fahr ruhig noch ins Ziel, einen Trostpreis gibt es trotzdem.');
    }
    if (race.left <= 0 || race.finished.length >= race.racers.size) {
      this.endRace();
    }
  }

  private endRace(): void {
    this.race = null;
    this.racePause = this.config.race.pauseSeconds;
    this.game.emit({ type: 'quests' });
  }

  private finish(race: Race, player: Player): void {
    const game = this.game;
    race.finished.push(player.id);
    const place = race.finished.length;
    const seconds = Math.round(race.ran);
    const won = race.racers.size > 1 ? place === 1 : race.ran <= race.par;
    const gold = won ? this.config.race.gold : this.config.race.consolation;
    player.gold += gold;
    player.deeds.loot += gold;
    if (won) player.tally.races++;
    this.toast(
      player.id,
      race.racers.size > 1 ? `Du bist als ${place}. im Ziel, nach ${seconds} Sekunden! Preis: ${gold} Gold.` : won ? `Geschafft in ${seconds} Sekunden! Preis: ${gold} Gold.` : `Im Ziel nach ${seconds} Sekunden. Trostpreis: ${gold} Gold.`,
    );
    if (race.racers.size > 1 && place === 1) {
      for (const other of game.onlinePlayers()) if (other.id !== player.id) this.toast(other.id, `${player.name} gewinnt die Wettfahrt nach ${race.to.name}!`);
    }
    this.you(player);
    game.emit({ type: 'ranking' });
  }

  raceInfo(): RaceInfo | null {
    const race = this.race;
    if (!race) return null;
    return { phase: race.phase, fromId: race.from.id, toId: race.to.id, seconds: Math.max(0, Math.round(race.phase === 'gather' ? race.left : race.racers.size > 1 ? 0 : race.par - race.ran)), racers: [...race.racers] };
  }

  // -------------------------------------------------------------------------
  // Ablauf und Spielstand
  // -------------------------------------------------------------------------

  step(dt: number): void {
    this.stepConvoys(dt);
    this.stepRace(dt);
    if (this.game.onlinePlayers().length > 0) this.stepRelief(dt);
  }

  /** Prüft einen gespeicherten Auftrag. Geleitschutz lässt sich nicht fortsetzen: Das Schiff ist nicht mehr da. */
  cleanContract(raw: unknown): Contract | null {
    if (typeof raw !== 'object' || raw === null) return null;
    const data = raw as Record<string, unknown>;
    const kind = CONTRACT_KINDS.find((one) => one === data.kind);
    const count = (value: unknown, low: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= low && value <= 100_000;
    if (!kind || kind === 'escort' || !count(data.need, 1) || !count(data.have, 0) || !count(data.gold, 0)) return null;
    const known = (id: unknown): string => (typeof id === 'string' && this.port(id) ? id : '');
    const goodId = typeof data.goodId === 'string' && this.game.goods.some((good) => good.id === data.goodId) ? data.goodId : '';
    const contract: Contract = { kind, fromId: known(data.fromId), toId: known(data.toId), goodId, need: data.need, have: Math.min(data.have, data.need), gold: data.gold, base: count(data.base, 0) ? data.base : 0 };
    if ((kind === 'delivery' || kind === 'letter') && !contract.toId) return null;
    if (kind === 'delivery' && !contract.goodId) return null;
    return contract;
  }

  exportState(): SavedContracts {
    const relief = this.relief;
    return { relief: relief ? { portId: relief.portId, goodId: relief.goodId, need: relief.need, have: relief.have, left: Math.round(relief.left), shares: [...relief.shares] } : null };
  }

  importState(raw: unknown): void {
    this.relief = null;
    if (typeof raw !== 'object' || raw === null) return;
    const saved = (raw as { relief?: unknown }).relief;
    if (typeof saved !== 'object' || saved === null) return;
    const data = saved as Record<string, unknown>;
    const good = this.game.goods.find((one) => one.id === data.goodId);
    const port = this.game.ports.find((one) => one.id === data.portId);
    const whole = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;
    if (!good || !port || !whole(data.need) || data.need < 1 || !whole(data.have) || !whole(data.left)) return;
    const shares = new Map<number, number>();
    if (Array.isArray(data.shares)) for (const entry of data.shares) if (Array.isArray(entry) && whole(entry[0]) && whole(entry[1])) shares.set(entry[0], entry[1]);
    this.relief = { portId: port.id, goodId: good.id, need: data.need, have: Math.min(data.have, data.need - 1), left: data.left, shares };
  }
}
