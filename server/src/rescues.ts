// Sonderaufträge: Ein Pirat hat jemanden entführt, und ein Kapitän holt ihn zurück.
// Vergeben werden sie an drei Stellen (Idee des Projektinhabers):
//   familie     beim Piratenkönig: ein Verwandter, den der Kapitän noch nicht gefunden hat
//   gouverneur  bei einem Gouverneur: seine Nichte oder sein Neffe
//   haendler    an einem Handelsposten: der Händler
// Der Pirat flieht vor seinem Verfolger. Sein Schiff lässt sich nicht versenken, solange jemand
// an Bord ist, sondern nur lahm schießen und entern. Wer den Fechtkampf verliert, versucht es
// noch einmal. Die Werte stehen in data/rescues.json.

import { rescuePicture, SCENE_PICTURES, type PortInfo, type RescueInfo, type RescueOffer, type RescueSource, type ScenePicture } from '../../shared/protocol.ts';
import type { Config, NpcDef, Relative, RescueConfig } from './config.ts';
import type { Game, Player } from './game.ts';
import type { Point } from './nav.ts';
import type { Npc } from './npc.ts';

/** So oft sucht der Fliehende einen neuen Weg (Sekunden). */
const REPLAN_SECONDS = 5;
/** So oft höchstens rufen Pirat und Gefangener etwas herüber (Sekunden). */
const SHOUT_SECONDS = 40;
/** So nah muss man sein, um den Gefangenen rufen zu hören (Pixel). */
const CALL_RANGE = 420;

/** Ein angenommener Sonderauftrag, wie er im Spielstand steht. */
export interface Rescue {
  source: RescueSource;
  portId: string;
  /** Wer entführt wurde: Kennung eines Verwandten, "nichte", "neffe" oder "haendler". */
  victim: string;
  pirate: string;
}

interface Offer extends Rescue {
  /** Sekunden, bis sich jemand anderes darum kümmert. */
  left: number;
}

interface Chase {
  ship: Npc;
  replanIn: number;
  shoutIn: number;
  callIn: number;
  /** Wurde schon gemeldet, dass man entern kann? */
  lame: boolean;
}

export type RescueProblem = 'noOffer' | 'busy' | 'noShip';
export type RescueResult = { ok: true } | { ok: false; problem: RescueProblem };

export class Rescues {
  private readonly game: Game;
  private readonly config: RescueConfig;
  private readonly relatives: Relative[];
  /** Ab diesem Anteil des Rumpfs lässt sich ein Schiff entern. */
  private readonly hullShare: number;
  /** Was gerade beim Gouverneur und am Handelsposten aushängt. */
  private readonly offers = new Map<'gouverneur' | 'haendler', Offer>();
  private readonly offerIn: Record<RescueSource, number>;
  /** Welcher Pirat zuletzt dran war, damit nicht zweimal derselbe kommt. */
  private pirateTurn: number;
  private turn = 0;
  private readonly chases = new Map<number, Chase>();

  constructor(game: Game, config: Config) {
    this.game = game;
    this.config = config.rescues;
    this.relatives = config.events.hunt.relatives;
    this.hullShare = config.fencing.hullShare;
    const first = this.config.firstSeconds;
    // Nacheinander, damit nicht alles auf einmal passiert.
    this.offerIn = { familie: first, gouverneur: first * 1.5, haendler: first * 2.5 };
    this.pirateTurn = 0;
  }

  // -------------------------------------------------------------------------
  // Angebote
  // -------------------------------------------------------------------------

  private get kingPort(): PortInfo | undefined {
    return this.game.ports.find((port) => port.view === 'piratennest');
  }

  private nextPirate(): string {
    const { pirates } = this.config;
    if (this.pirateTurn === 0) this.pirateTurn = 1 + Math.floor(this.game.random() * pirates.length);
    return pirates[this.pirateTurn++ % pirates.length] ?? 'Ein Pirat';
  }

  /** Was der Piratenkönig für diesen Kapitän hat: der erste Verwandte, der ihm noch fehlt. */
  private familyOffer(player: Player): Rescue | null {
    const port = this.kingPort;
    if (!port || this.offerIn.familie > 0 || player.rescue) return null;
    const missing = this.game.missingRelatives(player);
    // Für jeden Kapitän ein anderer, aber bei jedem Hinsehen derselbe.
    const victim = missing[(player.id + player.family.length * 5) % (missing.length || 1)];
    const { pirates } = this.config;
    return victim ? { source: 'familie', portId: port.id, victim: victim.id, pirate: pirates[(player.id + player.family.length) % pirates.length] ?? 'Ein Pirat' } : null;
  }

  /** Alle Sonderaufträge, die dieser Kapitän gerade annehmen könnte, wo immer er ist. */
  offersFor(player: Player): RescueOffer[] {
    const own = this.familyOffer(player);
    return [...(own ? [own] : []), ...this.offers.values()].map((offer) => ({ ...this.texts(offer, player), source: offer.source, portId: offer.portId, victim: offer.victim }));
  }

  /** Was man sich in den Tavernen erzählt. */
  rumours(): string[] {
    const list = [...this.offers.values()].map((offer) => {
      const port = this.game.ports.find((one) => one.id === offer.portId)?.name ?? '';
      if (offer.source === 'haendler') return `Der Händler von ${port} wurde entführt! Am Handelsposten sucht man Hilfe.`;
      return `Der Gouverneur von ${port} sucht jemanden mit Mut: ${offer.victim === 'nichte' ? 'Seine Nichte' : 'Sein Neffe'} wurde entführt.`;
    });
    if (this.kingPort && this.offerIn.familie <= 0 && this.game.onlinePlayers().some((player) => this.familyOffer(player))) {
      list.push(`Der Piratenkönig auf ${this.kingPort.name} weiß etwas über ein verschwundenes Familienmitglied.`);
    }
    return list;
  }

  /** Überschrift, Bitte und Lohn eines Sonderauftrags. */
  private texts(rescue: Rescue, player: Player): { title: string; text: string; reward: string } {
    const { pirate } = rescue;
    if (rescue.source === 'gouverneur') {
      const niece = rescue.victim === 'nichte';
      const port = this.game.ports.find((one) => one.id === rescue.portId);
      return {
        title: niece ? 'Die Nichte des Gouverneurs' : 'Der Neffe des Gouverneurs',
        text: `Hilf mir! ${pirate} hat ${niece ? 'meine Nichte' : 'meinen Neffen'} entführt. Verfolge sein Schiff und bring ${niece ? 'sie' : 'ihn'} heil zurück!`,
        reward: `Gold und ${this.config.reputation} Punkte Ansehen${port ? ` in ${this.game.diplomacy.nameOf(port.flag)}` : ''}`,
      };
    }
    if (rescue.source === 'haendler') {
      return {
        title: 'Der entführte Händler',
        text: `Zu Hilfe! ${pirate} hat uns überfallen und meinen Händler mitgenommen. Verfolge sein Schiff und hol ihn zurück!`,
        reward: `Gold und ${this.config.goods} Stück Ware`,
      };
    }
    const relative = this.relatives.find((one) => one.id === rescue.victim);
    const name = relative?.name ?? 'Verwandter';
    return {
      title: `${relative?.female ? 'Deine' : 'Dein'} ${name} ist entführt!`,
      text: `Schlechte Nachrichten, ${player.name}: ${pirate} hat ${relative?.female ? 'deine' : 'deinen'} ${name} entführt! Verfolge sein Schiff und hol ${relative?.female ? 'sie' : 'ihn'} da raus.`,
      reward: `${name} zieht in deine Bucht, dazu gibt es Gold`,
    };
  }

  /** So sieht der Kapitän seinen laufenden Sonderauftrag. */
  describe(player: Player): RescueInfo | null {
    const rescue = player.rescue;
    if (!rescue) return null;
    const ship = this.chases.get(player.id)?.ship;
    return { ...this.texts(rescue, player), source: rescue.source, victim: rescue.victim, pirate: rescue.pirate, ...(ship?.alive ? { shipId: ship.id } : {}) };
  }

  private toast(playerId: number, text: string, who?: string, kind = ''): void {
    this.game.emit({ type: 'toast', playerId, text, ...(who ? { say: { who, kind, turn: this.turn++ } } : {}) });
  }

  private you(player: Player): void {
    this.game.dirty = true;
    this.game.emit({ type: 'you', playerId: player.id });
  }

  /** Die Angebote haben sich geändert: Alle sehen neue Schilder und hören neue Gerüchte. */
  private changed(): void {
    for (const player of this.game.onlinePlayers()) this.game.emit({ type: 'you', playerId: player.id });
    this.game.emit({ type: 'quests' });
  }

  private stepOffers(dt: number): void {
    const game = this.game;
    if (this.offerIn.familie > 0) {
      this.offerIn.familie -= dt;
      if (this.offerIn.familie <= 0) this.changed();
    }
    for (const source of ['gouverneur', 'haendler'] as const) {
      const offer = this.offers.get(source);
      if (offer) {
        offer.left -= dt;
        if (offer.left > 0) continue;
        this.offers.delete(source);
        this.offerIn[source] = this.config.pauseSeconds;
        this.changed();
        continue;
      }
      this.offerIn[source] -= dt;
      if (this.offerIn[source] > 0) continue;
      const other = [...this.offers.values()][0]?.portId;
      const ports = game.ports.filter((port) => port.id !== other && (source === 'haendler' || port.governor));
      const port = ports[Math.floor(game.random() * ports.length)];
      this.offerIn[source] = this.config.pauseSeconds;
      if (!port) continue;
      const victim = source === 'haendler' ? 'haendler' : game.random() < 0.5 ? 'nichte' : 'neffe';
      this.offers.set(source, { source, portId: port.id, victim, pirate: this.nextPirate(), left: this.config.offerSeconds });
      const who = victim === 'haendler' ? `der Händler von ${port.name}` : victim === 'nichte' ? `die Nichte des Gouverneurs von ${port.name}` : `der Neffe des Gouverneurs von ${port.name}`;
      game.emit({ type: 'toastAll', text: `Alarm! Piraten haben jemanden entführt: ${who}. Wer dort anlegt, kann helfen!` });
      this.changed();
    }
  }

  // -------------------------------------------------------------------------
  // Annehmen und aufgeben
  // -------------------------------------------------------------------------

  take(player: Player, source: RescueSource): RescueResult {
    const game = this.game;
    if (player.rescue) return { ok: false, problem: 'busy' };
    const offer = source === 'familie' ? this.familyOffer(player) : this.offers.get(source);
    if (!offer || player.sunkFor > 0 || game.economy.portAt(player)?.id !== offer.portId) return { ok: false, problem: 'noOffer' };
    const rescue: Rescue = { source, portId: offer.portId, victim: offer.victim, pirate: offer.pirate };
    player.rescue = rescue;
    if (!this.launch(player, rescue)) {
      player.rescue = null;
      return { ok: false, problem: 'noShip' };
    }
    if (source !== 'familie') this.offers.delete(source);
    this.offerIn[source] = this.config.pauseSeconds;
    const ship = this.chases.get(player.id)?.ship;
    const { title } = this.texts(rescue, player);
    player.protectedFor = Math.max(player.protectedFor, game.combat.protectSeconds);
    game.emit({
      type: 'scene',
      playerId: player.id,
      picture: rescuePicture(source, rescue.victim),
      title,
      text: `${rescue.pirate} wurde ${ship ? game.quests.describePlace(ship.x, ship.y) : 'auf See'} gesehen. Auf der Seekarte ist sein Schiff das rote Kreuz, und der goldene Pfeil zeigt hin. Schieß es lahm und entere es! Versenken geht nicht, denn wir brauchen alle heil zurück.`,
    });
    for (const other of game.onlinePlayers()) if (other !== player) this.toast(other.id, `${player.name} jagt ${rescue.pirate}, um jemanden zu befreien. Wer mitschießt, bekommt auch einen Lohn!`);
    this.you(player);
    this.changed();
    return { ok: true };
  }

  cancel(player: Player): RescueResult {
    if (!player.rescue) return { ok: false, problem: 'noOffer' };
    this.drop(player, 'Sonderauftrag zurückgegeben. Das kostet nichts, vielleicht hilft jemand anderes.');
    return { ok: true };
  }

  private drop(player: Player, text: string): void {
    player.rescue = null;
    this.endChase(player.id);
    this.toast(player.id, text);
    this.you(player);
  }

  // -------------------------------------------------------------------------
  // Die Verfolgung
  // -------------------------------------------------------------------------

  /** Setzt das Piratenschiff aufs Meer, in passender Entfernung vom Kapitän. */
  private launch(player: Player, rescue: Rescue): boolean {
    const game = this.game;
    const config = this.config;
    const [near, far] = config.distance;
    const away = (p: Point): number => Math.hypot(p.x - player.x, p.y - player.y);
    const free = (p: Point): boolean => !game.inBasin(p) && game.nav.findPath(player, p) !== null;
    const place = game.nav.randomOpenWater(game.random, (p) => away(p) >= near && away(p) <= far && free(p)) ?? game.nav.randomOpenWater(game.random, (p) => away(p) >= near / 3 && free(p));
    if (!place) return false;
    const def: NpcDef = { name: rescue.pirate, behavior: 'pirate', ship: config.ship, count: 0, sightRange: 0, respawnSeconds: 1, lootGold: config.lootGold, lootCargo: [0, 0] };
    const ship = game.npcs.addFleetShip({
      def,
      name: rescue.pirate,
      nation: '',
      hullFactor: config.hullFactor,
      place,
      heading: Math.atan2(place.y - player.y, place.x - player.x),
      fleet: { group: 'rescue', role: 'leader', leader: null, route: [], arrived: false, slot: 0 },
    });
    // Im Schonmodus ist das Schiff schon lahm: Man kann es gleich entern.
    const gentle = game.isGentle(player.id);
    if (gentle) ship.hp = this.leastHp(ship);
    this.chases.set(player.id, { ship, replanIn: 0, shoutIn: 0, callIn: 0, lame: gentle });
    return true;
  }

  private endChase(playerId: number): void {
    const chase = this.chases.get(playerId);
    if (!chase) return;
    this.chases.delete(playerId);
    // Ein geentertes Schiff geht vor aller Augen unter, das räumt sich selbst weg.
    if (!chase.ship.alive || chase.ship.sinkingIn > 0) return;
    // Ficht dort gerade noch jemand, endet der Kampf damit.
    chase.ship.alive = false;
    this.game.npcs.removeShips([chase.ship]);
  }

  /** Mit so viel Rumpf schwimmt das Schiff immer noch: Es wird nie versenkt, solange jemand an Bord ist. */
  leastHp(npc: Npc): number {
    return Math.max(1, Math.ceil(npc.maxHp * this.config.keepHull));
  }

  step(dt: number): void {
    // Geenterte Schiffe, die inzwischen untergegangen sind.
    const gone = this.game.npcs.list.filter((npc) => !npc.alive && npc.fleet?.group === 'rescue');
    if (gone.length > 0) this.game.npcs.removeShips(gone);
    if (this.game.onlinePlayers().length > 0) this.stepOffers(dt);
    for (const id of [...this.chases.keys()]) {
      const player = this.game.getPlayer(id);
      if (!player?.online || !player.rescue) this.endChase(id);
    }
    for (const player of this.game.onlinePlayers()) {
      const { rescue } = player;
      if (!rescue) continue;
      // Über eine Schatzkarte schon gefunden: Dann ist er wohl selbst entkommen.
      if (rescue.source === 'familie' && player.family.includes(rescue.victim)) {
        this.drop(player, `Gute Nachricht: ${rescue.pirate} hat niemanden mehr an Bord. Dein Sonderauftrag ist erledigt.`);
        continue;
      }
      const chase = this.chases.get(player.id);
      if (chase?.ship.alive) this.stepChase(player, rescue, chase, dt);
      // Nach einer Pause (neu geladen, wieder angemeldet) taucht das Schiff woanders wieder auf.
      else if (player.sunkFor <= 0) {
        this.chases.delete(player.id);
        if (this.launch(player, rescue)) this.you(player);
      }
    }
  }

  private stepChase(player: Player, rescue: Rescue, chase: Chase, dt: number): void {
    const game = this.game;
    const config = this.config;
    const { ship } = chase;
    if (!ship.fleet || ship.sinkingIn > 0 || game.boarding.holds(ship.id)) return;
    chase.replanIn -= dt;
    chase.shoutIn -= dt;
    chase.callIn -= dt;
    const lame = ship.hp <= ship.maxHp * this.hullShare;
    // Immer etwas langsamer als sein Verfolger, sonst erwischt ihn niemand. Mit zerfetzten Segeln schleicht er nur noch.
    const own = game.shipTypeOf(ship)?.maxSpeed ?? 1;
    ship.pace = Math.min(1, (player.stats.maxSpeed * (lame ? config.lamePace : config.pace)) / own);
    if (lame && !chase.lame) {
      chase.lame = true;
      this.toast(player.id, `Die Segel von ${rescue.pirate} sind zerfetzt! Fahr nah heran und entere sein Schiff mit der Taste H.`, 'rotbart', 'lahm');
    }

    const distance = Math.hypot(player.x - ship.x, player.y - ship.y);
    const hunted = player.sunkFor <= 0 && distance < config.fleeRange && !game.inBasin(player);
    if (hunted && chase.shoutIn <= 0 && !chase.lame) {
      chase.shoutIn = SHOUT_SECONDS;
      this.toast(player.id, `${rescue.pirate} hat dich entdeckt und flieht!`, 'rotbart', 'flucht');
    } else if (distance < CALL_RANGE && chase.callIn <= 0 && !game.isBusy(player.id)) {
      chase.callIn = SHOUT_SECONDS;
      this.toast(player.id, `${this.nameOf(rescue)} ruft dir vom Schiff aus zu!`, rescue.victim, 'schiff');
    }

    if (ship.fleet.arrived) {
      ship.fleet.arrived = false;
      ship.fleet.route = [];
    }
    if (ship.fleet.route.length > 0 && !(hunted && chase.replanIn <= 0)) return;
    chase.replanIn = REPLAN_SECONDS;
    const goal = hunted ? this.escape(ship, player) : game.nav.randomOpenWater(game.random, (p) => Math.hypot(p.x - ship.x, p.y - ship.y) < 1600 && !game.inBasin(p));
    if (!goal) return;
    ship.fleet.route = [{ ...goal, rest: 0 }];
    ship.path = [];
  }

  /** Wohin der Pirat flieht: ein Stück weit weg vom Verfolger und am liebsten in seiner jetzigen Richtung. */
  private escape(ship: Npc, hunter: Point): Point | null {
    const game = this.game;
    let best: Point | null = null;
    let bestScore = -Infinity;
    const from = Math.atan2(ship.y - hunter.y, ship.x - hunter.x);
    for (let i = 0; i < 16; i++) {
      const angle = from + ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI) / 10;
      for (const reach of [1100, 650]) {
        const spot = { x: ship.x + Math.cos(angle) * reach, y: ship.y + Math.sin(angle) * reach };
        if (!game.nav.isOpenWater(spot) || game.inBasin(spot) || !game.nav.clearLine(ship, spot)) continue;
        // Geradeaus kostet am wenigsten Fahrt. Auf den Verfolger zu ist am schlechtesten.
        const score = reach / 1100 + 1.6 * Math.cos(angle - from) + 0.6 * Math.cos(angle - ship.heading);
        if (score > bestScore) {
          bestScore = score;
          best = spot;
        }
        break;
      }
    }
    return best ?? game.nav.randomOpenWater(game.random, (p) => Math.hypot(p.x - ship.x, p.y - ship.y) < 1800 && !game.inBasin(p));
  }

  // -------------------------------------------------------------------------
  // Befreit
  // -------------------------------------------------------------------------

  /** "Die Tante", "Der Neffe": für Meldungen. */
  private nameOf(rescue: Rescue): string {
    if (rescue.victim === 'nichte') return 'Die Nichte des Gouverneurs';
    if (rescue.victim === 'neffe') return 'Der Neffe des Gouverneurs';
    if (rescue.victim === 'haendler') return 'Der Händler';
    const relative = this.relatives.find((one) => one.id === rescue.victim);
    return `${relative?.female ? 'Deine' : 'Dein'} ${relative?.name ?? 'Verwandter'}`;
  }

  /** Das Schiff ist geentert: Der Gefangene ist frei, auch wenn ein anderer Kapitän gefochten hat. */
  onNpcSunk(npc: Npc, sharers: Player[]): void {
    const found = [...this.chases].find(([, chase]) => chase.ship === npc);
    const hunter = found && this.game.getPlayer(found[0]);
    const rescue = hunter?.rescue;
    if (!hunter || !rescue) return;
    const game = this.game;
    hunter.rescue = null;
    this.endChase(hunter.id);
    hunter.tally.contracts++;

    // Piratenehre: Alle, die mitgeholfen haben, bekommen gleich viel Gold.
    const party = [hunter, ...sharers.filter((one) => one !== hunter)];
    const [low, high] = this.config.gold[rescue.source];
    const gold = low + Math.floor(game.random() * (high - low + 1));
    for (const one of party) {
      one.gold += gold;
      one.deeds.loot += gold;
    }
    const thanks: string[] = [party.length > 1 ? `Alle Helfer bekommen je ${gold} Gold.` : `Du bekommst ${gold} Gold.`];
    let text = '';
    let title = '';
    if (rescue.source === 'familie') {
      const relative = this.relatives.find((one) => one.id === rescue.victim);
      if (relative && game.addRelative(hunter, relative)) {
        title = `${relative.name} ist frei!`;
        text = `${relative.name}, ${relative.role}, wohnt jetzt in der Bucht von ${hunter.name}: ${game.benefitText(relative)}.`;
        game.chronicle.relatives++;
        for (const one of party) one.deeds.relatives++;
      }
    } else {
      const port = game.ports.find((one) => one.id === rescue.portId);
      if (rescue.source === 'gouverneur' && port) {
        title = rescue.victim === 'nichte' ? 'Die Nichte ist frei!' : 'Der Neffe ist frei!';
        text = `Der Gouverneur von ${port.name} dankt es ${party.length > 1 ? 'euch: Euer' : 'dir: Dein'} Ansehen in ${game.diplomacy.nameOf(port.flag)} steigt um ${this.config.reputation}.`;
        for (const one of party) game.diplomacy.change(one, port.flag, this.config.reputation);
      } else {
        title = 'Der Händler ist frei!';
        const good = game.goods[Math.floor(game.random() * game.goods.length)];
        const amount = Math.max(0, Math.min(this.config.goods, game.cargoCapacity(hunter) - game.cargoUsed(hunter)));
        if (good && amount > 0) hunter.cargo[good.id] = (Object.hasOwn(hunter.cargo, good.id) ? (hunter.cargo[good.id] ?? 0) : 0) + amount;
        text = good && amount > 0 ? `Zum Dank schenkt er ${hunter.name} ${amount} ${good.name}.` : 'Er lädt alle zum Essen ein.';
      }
    }
    const picture: ScenePicture = SCENE_PICTURES.find((one) => one === `befreit_${rescue.victim}`) ?? 'befreit_haendler';
    const say = { who: rescue.victim, kind: rescue.source === 'familie' ? 'gefunden' : 'befreit', turn: this.turn++ };
    for (const one of party) {
      if (one.online) one.protectedFor = Math.max(one.protectedFor, game.combat.protectSeconds);
      game.emit({ type: 'scene', playerId: one.id, picture, title, text: `${rescue.pirate} ist besiegt! ${text} ${thanks.join(' ')}`, say });
      this.you(one);
    }
    for (const other of game.onlinePlayers()) if (!party.includes(other)) this.toast(other.id, `${hunter.name} hat ${rescue.pirate} erwischt und den Gefangenen befreit!`);
    game.emit({ type: 'ranking' });
    this.changed();
  }

  /** Prüft einen gespeicherten Sonderauftrag. Das Schiff selbst steht nicht im Spielstand, es taucht neu auf. */
  clean(raw: unknown): Rescue | null {
    if (typeof raw !== 'object' || raw === null) return null;
    const { source, portId, victim, pirate } = raw as Record<string, unknown>;
    if (typeof portId !== 'string' || typeof victim !== 'string' || typeof pirate !== 'string') return null;
    if (!this.game.ports.some((port) => port.id === portId) || !this.config.pirates.includes(pirate)) return null;
    const fits =
      source === 'familie' ? this.relatives.some((one) => one.id === victim) : source === 'gouverneur' ? victim === 'nichte' || victim === 'neffe' : source === 'haendler' && victim === 'haendler';
    return fits ? { source: source as RescueSource, portId, victim, pirate } : null;
  }
}
