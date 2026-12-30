// Der böse Pirat: Er taucht immer wieder auf, überfällt eine Bucht oder
// einen Hafen und wird dabei jedes Mal stärker. Am Ende greift er die
// gemeinsame Pirateninsel an. Wer ihn dort versenkt, hat gewonnen.
// Kindgerecht: Ein Überfall kostet Waren aus dem Lager, nie Gebäude oder Gold.

import type { BossInfo, Say } from '../../shared/protocol.ts';
import type { BossConfig, BossLevel, CampaignDef, Config, NpcDef, SettingsConfig } from './config.ts';
import { PLOT_TILES } from './economy.ts';
import type { Game, Player } from './game.ts';
import type { Point } from './nav.ts';
import type { Npc } from './npc.ts';

interface Target {
  kind: 'bay' | 'port' | 'island';
  /** Nummer der Bucht oder Kennung des Hafens. */
  bayId: number;
  portId: string;
  name: string;
  /** Mitte des Beckens. */
  x: number;
  y: number;
  /** Wo er sich davor legt. */
  raid: Point;
}

/** Was vom bösen Piraten in der Speicherdatei steht. */
export interface SavedBoss {
  level: number;
  defeated: boolean;
  /** Sekunden bis zum nächsten Auftritt. */
  nextIn: number;
}

/**
 * Er legt sich so weit vor den Rand des sicheren Beckens (Pixel). Der Abstand
 * muss größer sein als die Strecke, bei der ein Wegpunkt als erreicht gilt.
 */
const NEAR = 120;
const FAR = 210;
/** Er überfällt nur einen der Häfen, die den Kapitänen am nächsten liegen. */
const NEAR_PORTS = 3;
/** So oft erfahren die Clients beim Beschuss, wie viel Zeit bleibt (Sekunden). */
const REPORT_SECONDS = 5;
/** So lange bleiben Begleiter noch auf See, nachdem ihr Anführer versenkt ist (Sekunden). */
const ESCORTS_LEAVE_SECONDS = 25;
/** Spätestens nach so vielen Sekunden ist er nach einem Überfall verschwunden. */
const LEAVE_SECONDS = 90;

export class Boss {
  private readonly game: Game;
  private readonly config: BossConfig;
  private state: BossInfo['state'] = 'quiet';
  /** Wie oft er schon aufgetreten ist. Ab levels.length kommt der große Angriff. */
  private level = 0;
  private timer: number;
  private ship: Npc | null = null;
  private target: Target | null = null;
  private final = false;
  private raidLeft = 0;
  private reportIn = 0;
  private fortressReload = 0;
  /** Hat er bei diesem Auftritt schon geplündert? Dann ist ein Sieg über ihn keine Abwehr mehr. */
  private plundered = false;
  private waitsFor: BossInfo['waitsFor'] = null;
  /** Hat er sich in dieser Sitzung des Servers schon mit seinem Steckbrief vorgestellt? */
  private introduced = false;
  private readonly closed = new Map<string, number>();
  private readonly ruins = new Map<number, number>();
  private readonly options: SettingsConfig;
  /** Die Stufen der laufenden Kampagne, berechnet aus campaign.json und ihrer Länge. */
  private levelCache: { campaign: string; levels: BossLevel[] } | null = null;

  constructor(game: Game, config: Config) {
    this.game = game;
    this.config = config.boss;
    this.options = config.settings;
    this.timer = this.firstSeconds();
  }

  get name(): string {
    return this.config.name;
  }

  private get campaign(): CampaignDef {
    return this.options.campaigns[this.game.settings.campaign];
  }

  /**
   * Die Überfälle vor dem großen Angriff. Eine kurze Kampagne lässt welche aus,
   * eine lange wiederholt welche, immer von leicht nach schwer.
   */
  private get levels(): BossLevel[] {
    const campaign = this.game.settings.campaign;
    if (this.levelCache?.campaign === campaign) return this.levelCache.levels;
    const base = this.config.levels;
    const count = Math.max(1, base.length + this.campaign.extraRaids);
    const levels =
      count === base.length
        ? base
        : Array.from({ length: count }, (_, i) => base[count > 1 ? Math.round((i * (base.length - 1)) / (count - 1)) : 0] ?? this.config.final);
    this.levelCache = { campaign, levels };
    return levels;
  }

  /** Pause zwischen zwei Auftritten: je nach Länge der Kampagne und dem Regler "wie oft er kommt". */
  private restSeconds(): number {
    return (this.config.restSeconds * this.campaign.pause) / this.game.settings.bossPace;
  }

  private firstSeconds(): number {
    return (this.config.firstAfterSeconds * this.campaign.first) / this.game.settings.bossPace;
  }

  /** Eine neue Kampagne: Er verschwindet vom Meer und beginnt von vorn. */
  restart(): void {
    this.game.npcs.removeFleetShips('boss');
    this.ship = null;
    this.target = null;
    this.final = false;
    this.plundered = false;
    this.level = 0;
    this.state = 'quiet';
    this.timer = this.firstSeconds();
    this.introduced = false;
    this.game.dirty = true;
    this.changed();
  }

  get defeated(): boolean {
    return this.state === 'defeated';
  }

  /** Ist der Handelsposten dieses Hafens gerade geplündert? */
  portClosed(portId: string): boolean {
    return this.closed.has(portId);
  }

  bayRuined(bayId: number): boolean {
    return this.ruins.has(bayId);
  }

  private changed(): void {
    this.game.emit({ type: 'boss' });
  }

  private all(text: string, say?: Say): void {
    this.game.emit({ type: 'toastAll', text, say });
  }

  /** Was er dazu ruft. Bei jedem Überfall ist der nächste Satz dran. */
  private shout(kind: string): Say {
    const { raidsSuffered, raidsRepelled } = this.game.chronicle;
    return { who: 'blackbeard', kind, turn: raidsSuffered + raidsRepelled };
  }

  // -------------------------------------------------------------------------
  // Ablauf
  // -------------------------------------------------------------------------

  step(dt: number): void {
    this.stepTimers(dt);
    if (this.state === 'defeated') return;

    if (this.state === 'quiet') {
      // Er kommt erst, wenn die Festung der Pirateninsel steht. Bis dahin läuft seine Zeit nicht.
      const fortress = this.game.economy.islandInfo()?.level ?? 0;
      const waits = !this.game.settings.boss ? 'off' : fortress < this.config.fortress.minLevel ? 'fortress' : null;
      if (waits !== this.waitsFor) {
        this.waitsFor = waits;
        this.changed();
      }
      if (waits) return;
      // Und sie läuft nur, solange jemand spielt.
      if (this.game.onlinePlayers().length > 0) this.timer -= dt;
      if (this.timer <= 0) this.appear();
      return;
    }

    const ship = this.ship;
    if (!ship || !ship.alive) {
      // Versenkt (siehe onNpcSunk) oder verschwunden: Die Begleiter ziehen noch kurz weiter.
      this.timer -= dt;
      if (this.timer <= 0) this.withdraw();
      return;
    }

    // Solange an Deck gefochten wird, steht der Überfall still.
    if (this.game.boarding.holds(ship.id)) return;

    if (this.state === 'sailing') {
      if (ship.fleet?.arrived) this.beginRaid();
    } else if (this.state === 'raiding') {
      this.stepRaid(dt, ship);
    } else if (this.state === 'leaving') {
      this.timer -= dt;
      if (ship.fleet?.arrived || this.timer <= 0) this.withdraw();
    }
  }

  private stepTimers(dt: number): void {
    for (const timers of [this.closed, this.ruins] as Map<string | number, number>[]) {
      for (const [key, left] of timers) {
        if (left - dt > 0) {
          timers.set(key, left - dt);
          continue;
        }
        timers.delete(key);
        if (timers === (this.ruins as Map<string | number, number>)) this.game.emit({ type: 'bays' });
        this.changed();
      }
    }
  }

  /**
   * Buchten, die er überfallen kann: Ihr Kapitän spielt gerade, das Haupthaus
   * steht, und Mauer und Türme sind mindestens so hoch wie in campaign.json verlangt.
   */
  private castles(): Game['economy']['bays'] {
    const game = this.game;
    const raid = this.config.raid;
    return game.economy.bays.filter((bay) => {
      const owner = bay.ownerId ? game.getPlayer(bay.ownerId) : undefined;
      if (!owner?.online) return false;
      const economy = game.economy;
      return economy.level(owner, 'haupthaus') > 0 && economy.level(owner, 'mauer') >= raid.minWall && economy.level(owner, 'tuerme') >= raid.minTowers;
    });
  }

  /** Sucht in der Nähe eines Beckens freies Wasser, in dem er sich vor sein Ziel legt. */
  private raidPoint(center: Point, near: number, far: number): Point {
    const game = this.game;
    const radius = game.shipTypeById(this.config.ship)?.radius ?? 40;
    for (let attempt = 0; attempt < 80; attempt++) {
      const angle = game.random() * 2 * Math.PI;
      const distance = near + game.random() * (far - near);
      const point = { x: center.x + Math.cos(angle) * distance, y: center.y + Math.sin(angle) * distance };
      if (point.x < 150 || point.y < 150 || point.x > game.world.pixelWidth - 150 || point.y > game.world.pixelHeight - 150) continue;
      // Auch ein Stück davor darf kein sicheres Becken liegen: Er bleibt kurz vor dem Punkt stehen.
      let safe = game.inBasin(point);
      for (let i = 0; i < 8 && !safe; i++) {
        const around = (i / 8) * 2 * Math.PI;
        safe = game.inBasin({ x: point.x + Math.cos(around) * 95, y: point.y + Math.sin(around) * 95 });
      }
      if (safe) continue;
      const resolved = game.world.resolveCircle(point.x, point.y, radius + 25);
      if (resolved.hit) continue;
      // Der Platz muss vom offenen Meer aus erreichbar sein.
      if (game.nav.findPath(point, center) === null) continue;
      return point;
    }
    return center;
  }

  private pickTarget(): Target | null {
    const game = this.game;
    const island = game.economy.islandInfo();
    const islandPort = game.ports.find((port) => port.id === island?.portId);
    if (this.final) {
      if (!islandPort || !island) return null;
      const raid = this.raidPoint(islandPort.dock, game.tradeRange + NEAR, game.tradeRange + FAR);
      return { kind: 'island', bayId: 0, portId: islandPort.id, name: `die ${island.name}`, x: islandPort.dock.x, y: islandPort.dock.y, raid };
    }

    const bays = this.castles();
    // Auf der großen Karte nur Häfen, die die Kapitäne auch erreichen können: die drei nächsten.
    const players = game.onlinePlayers();
    const distance = (port: { dock: Point }): number => Math.min(...players.map((p) => Math.hypot(p.x - port.dock.x, p.y - port.dock.y)), Number.MAX_VALUE);
    const ports = game.ports
      .filter((port) => port.id !== islandPort?.id)
      .sort((a, b) => distance(a) - distance(b))
      .slice(0, NEAR_PORTS);
    const bay = bays[Math.floor(game.random() * bays.length)];
    const port = ports[Math.floor(game.random() * ports.length)];
    if (bay && (!port || game.random() < 0.65)) {
      const owner = game.getPlayer(bay.ownerId);
      const raid = this.raidPoint(bay.dock, game.bayRange + NEAR, game.bayRange + FAR);
      return { kind: 'bay', bayId: bay.id, portId: '', name: `die Bucht von ${owner?.name ?? '?'}`, x: bay.dock.x, y: bay.dock.y, raid };
    }
    if (port) {
      const raid = this.raidPoint(port.dock, game.tradeRange + NEAR, game.tradeRange + FAR);
      return { kind: 'port', bayId: 0, portId: port.id, name: port.name, x: port.dock.x, y: port.dock.y, raid };
    }
    return null;
  }

  private currentLevel(): BossLevel {
    const levels = this.levels;
    return this.final ? this.config.final : (levels[Math.min(this.level, levels.length - 1)] ?? this.config.final);
  }

  /** Er taucht auf und nimmt Kurs auf sein Ziel. */
  private appear(): void {
    const game = this.game;
    const config = this.config;
    const players = game.onlinePlayers();
    this.final = this.level >= this.levels.length;
    const first = this.level === 0 && !this.introduced;
    this.introduced = true;
    const target = this.pickTarget();
    if (!target) {
      this.timer = 60;
      return;
    }
    // Weit genug weg, damit alle Zeit haben, zu Hilfe zu kommen.
    const far = (p: Point): boolean => {
      const distance = Math.hypot(p.x - target.raid.x, p.y - target.raid.y);
      return distance > 1500 && distance < 3200 && players.every((q) => Math.hypot(p.x - q.x, p.y - q.y) > 800) && !game.inBasin(p);
    };
    const start =
      game.nav.randomOpenWater(game.random, (p) => far(p) && game.nav.findPath(p, target.raid) !== null) ??
      game.nav.randomOpenWater(game.random, (p) => Math.hypot(p.x - target.raid.x, p.y - target.raid.y) > 900 && !game.inBasin(p)) ??
      game.nav.randomOpenWater(game.random);
    if (!start) {
      this.timer = 60;
      return;
    }

    const level = this.currentLevel();
    const heading = Math.atan2(target.raid.y - start.y, target.raid.x - start.x);
    const def: NpcDef = {
      name: config.name,
      behavior: 'pirate',
      ship: config.ship,
      count: 0,
      sightRange: config.sightRange,
      respawnSeconds: 1,
      lootGold: level.lootGold,
      lootCargo: [0, 0],
    };
    const escortDef: NpcDef = { ...def, name: config.escortName, ship: config.escortShip, lootGold: [20, 40] };
    // Mit jeder weiteren Kampagne hält er mehr aus. Dazu kommt der Regler aus dem Menü.
    const settings = game.settings;
    const hullFactor =
      level.hullFactor *
      (1 + config.hullPerExtraPlayer * Math.max(0, players.length - 1)) *
      settings.bossHull *
      (1 + this.options.roundHull * (settings.round - 1));
    const ship = game.npcs.addFleetShip({
      def,
      name: config.name,
      nation: '',
      hullFactor,
      place: start,
      heading,
      fleet: { group: 'boss', role: 'leader', leader: null, route: [{ ...target.raid, rest: 0 }], arrived: false, slot: 0 },
    });
    for (let slot = 0; slot < level.escorts; slot++) {
      const side = slot % 2 === 0 ? 1 : -1;
      const back = heading + side * 2.3;
      game.npcs.addFleetShip({
        def: escortDef,
        name: config.escortName,
        nation: '',
        hullFactor: 1,
        place: { x: start.x + Math.cos(back) * 150, y: start.y + Math.sin(back) * 150 },
        heading,
        fleet: { group: 'boss', role: 'escort', leader: ship, route: [{ ...target.raid, rest: 0 }], arrived: false, slot },
      });
    }

    this.ship = ship;
    this.target = target;
    this.plundered = false;
    this.state = 'sailing';
    const text = this.final
      ? `${config.name} greift mit allem an, was er hat! Sein Ziel: ${target.name}. Alle Mann nach ${game.ports.find((p) => p.id === target.portId)?.name ?? 'Hause'}!`
      : `${config.name} ist gesichtet worden! Er segelt auf ${target.name} zu. Wer hilft, ihn zu vertreiben?`;
    // Er ruft einmal: zum Bild, oder zur Meldung, wenn es keine Bilder gibt.
    const say = this.shout(this.final ? 'insel' : first ? 'sichtung' : 'angriff');
    this.all(text, config.scene ? undefined : say);
    if (config.scene) {
      // Ein gemeinsames Ereignis: Alle sehen das Bild und sind so lange geschützt.
      for (const player of players) {
        player.protectedFor = Math.max(player.protectedFor, game.combat.protectSeconds);
        game.emit({
          type: 'scene',
          playerId: player.id,
          // Beim ersten Mal der Steckbrief, danach das Bild vom Piratenangriff.
          picture: first ? 'blackbeard' : 'piratenangriff',
          title: first ? `Steckbrief: ${config.name}` : this.final ? `${config.name} greift die Pirateninsel an!` : `${config.name} greift an!`,
          text: `${first && config.intro ? `${config.intro} ` : ''}${text} Auf der Seekarte ist er der schwarze Punkt, sein Ziel blinkt rot.`,
          say,
        });
      }
    }
    this.changed();
  }

  /** Wie lange er sein Ziel beschießt, bevor er plündert oder die Festung fällt. */
  private raidSeconds(target: Target): number {
    const game = this.game;
    const raid = this.config.raid;
    if (target.kind === 'island') {
      const level = game.economy.islandInfo()?.level ?? 0;
      return this.config.fortress.baseSeconds + this.config.fortress.secondsPerLevel * level;
    }
    if (target.kind === 'bay') {
      const owner = this.bayOwner(target);
      return raid.bombardSeconds + raid.secondsPerWallLevel * (owner ? game.economy.level(owner, 'mauer') : 0);
    }
    return raid.bombardSeconds;
  }

  private bayOwner(target: Target): Player | undefined {
    const bay = this.game.economy.bays.find((b) => b.id === target.bayId);
    return bay?.ownerId ? this.game.getPlayer(bay.ownerId) : undefined;
  }

  private beginRaid(): void {
    const target = this.target;
    if (!target) return;
    this.state = 'raiding';
    this.raidLeft = this.raidSeconds(target);
    this.reportIn = REPORT_SECONDS;
    this.fortressReload = 0;
    const seconds = Math.round(this.raidLeft);
    this.all(
      target.kind === 'island'
        ? `${this.config.name} beschießt ${target.name}! Die Festung hält noch ${seconds} Sekunden stand. Versenkt ihn!`
        : `${this.config.name} beschießt ${target.name}! In ${seconds} Sekunden plündert er. Versenkt ihn vorher!`,
      this.shout('beschuss'),
    );
    this.changed();
  }

  private stepRaid(dt: number, ship: Npc): void {
    const target = this.target;
    if (!target) return;
    const game = this.game;
    this.raidLeft -= dt;

    // Beim großen Angriff schießt die Festung zurück: eine Kanone je Stufe.
    if (target.kind === 'island') {
      this.fortressReload -= dt;
      const level = game.economy.islandInfo()?.level ?? 0;
      const port = game.ports.find((p) => p.id === target.portId);
      if (this.fortressReload <= 0 && level > 0 && port) {
        const ts = game.world.tileSize;
        const from = { x: (port.fort.x + PLOT_TILES / 2) * ts, y: (port.fort.y + PLOT_TILES / 2) * ts };
        const distance = Math.hypot(ship.x - from.x, ship.y - from.y);
        const angle = Math.atan2(ship.y - from.y, ship.x - from.x);
        for (let i = 0; i < level; i++) game.shootFrom(from.x, from.y, angle + (i - (level - 1) / 2) * 0.05, distance + 60, 0);
        this.fortressReload = this.config.fortress.reloadSeconds;
      }
    }

    if (this.raidLeft <= 0) {
      this.plunder(target);
      return;
    }
    this.reportIn -= dt;
    if (this.reportIn <= 0) {
      this.reportIn = REPORT_SECONDS;
      this.changed();
    }
  }

  /** Was nach diesem Auftritt kommt, in einem Satz für die Meldung an alle. */
  private outlook(): string {
    const config = this.config;
    return this.level + 1 < this.levels.length ? 'Beim nächsten Mal ist er stärker.' : 'Als Nächstes greift er die Pirateninsel an!';
  }

  /** Die Zeit ist um, und niemand hat ihn versenkt: Er nimmt sich, was er kriegen kann, und zieht ab. */
  private plunder(target: Target): void {
    const game = this.game;
    const config = this.config;
    const say = this.shout('pluendert');
    if (target.kind === 'bay') {
      const owner = this.bayOwner(target);
      const wall = owner ? game.economy.level(owner, 'mauer') : 0;
      const share = Math.max(0, config.raid.storageLoss * (1 - config.raid.lossPerWallLevel * wall));
      const lost: string[] = [];
      // Wer gerade nicht spielt, verliert nichts.
      if (owner?.online) {
        for (const good of game.goods) {
          const stored = Object.hasOwn(owner.storage, good.id) ? (owner.storage[good.id] ?? 0) : 0;
          const amount = Math.round(stored * share);
          if (amount < 1) continue;
          if (stored - amount > 0) owner.storage[good.id] = stored - amount;
          else delete owner.storage[good.id];
          lost.push(`${amount} ${good.name}`);
        }
        const wallText = wall > 0 ? ' Deine Mauer hat das Schlimmste verhindert.' : ' Eine Mauer hätte geholfen.';
        const lostText = lost.length > 0 ? `Aus dem Lager fehlen: ${lost.join(', ')}.` : 'Dein Lager war leer, er ging leer aus.';
        game.emit({ type: 'toast', playerId: owner.id, text: `${config.name} hat deine Bucht geplündert! ${lostText}${wallText}` });
        game.emit({ type: 'you', playerId: owner.id });
      }
      this.ruins.set(target.bayId, config.raid.ruinsSeconds);
      game.emit({ type: 'bays' });
      this.all(`${config.name} hat ${target.name} geplündert und zieht ab. ${this.outlook()}`, say);
    } else if (target.kind === 'port') {
      this.closed.set(target.portId, config.raid.portClosedSeconds);
      this.all(`${config.name} hat ${target.name} geplündert. Der Handelsposten dort bleibt eine Weile geschlossen.`, say);
    } else {
      const lost = game.economy.plunderIsland(config.fortress.haveLoss);
      this.all(
        `Die Festung ist gefallen! ${config.name} plündert die Pirateninsel${lost ? ' und nimmt mit, was für den Ausbau gesammelt war' : ''}. ` +
          'Baut die Festung aus und rüstet eure Schiffe: Er kommt wieder.',
        say,
      );
    }
    game.dirty = true;
    this.plundered = true;
    game.chronicle.raidsSuffered++;

    // Er segelt davon. Die Stufe steigt, außer beim großen Angriff: Den wiederholt er.
    const ship = this.ship;
    // Ein Stück weg, aber nicht quer über die ganze Karibik: Sonst wäre er ewig unterwegs.
    const distance = (p: Point): number => Math.hypot(p.x - target.raid.x, p.y - target.raid.y);
    const away =
      game.nav.randomOpenWater(game.random, (p) => distance(p) > 1200 && distance(p) < 2600 && game.nav.findPath(target.raid, p) !== null) ??
      game.nav.randomOpenWater(game.random, (p) => distance(p) > 1200);
    if (ship?.fleet && away) {
      ship.fleet.route = [{ ...away, rest: 0 }];
      ship.fleet.arrived = false;
      ship.path = [];
      this.state = 'leaving';
      this.timer = LEAVE_SECONDS;
      this.changed();
    } else {
      this.withdraw();
    }
  }

  /** Nimmt ihn und seine Begleiter vom Meer. Nach einer Pause kommt er wieder, eine Stufe stärker. */
  private withdraw(): void {
    this.game.npcs.removeFleetShips('boss');
    this.ship = null;
    this.target = null;
    this.state = 'quiet';
    this.timer = this.restSeconds();
    // Mehr als "bereit für den großen Angriff" gibt es nicht.
    if (!this.final) this.level = Math.min(this.level + 1, this.levels.length);
    this.game.dirty = true;
    this.changed();
  }

  /** Ein Schiff ist versenkt. War es der böse Pirat, ist der Überfall abgewehrt oder das Spiel gewonnen. */
  onNpcSunk(npc: Npc, sharers: Player[]): void {
    if (npc !== this.ship || this.state === 'defeated') return;
    const game = this.game;
    const config = this.config;
    const names = sharers.map((p) => p.name);
    const have = names.length > 1 ? 'haben' : 'hat';
    const heroes = names.length > 1 ? `${names.slice(0, -1).join(', ')} und ${names[names.length - 1] ?? ''}` : (names[0] ?? '');
    for (const player of sharers) player.deeds.boss++;
    game.emit({ type: 'ranking' });

    if (this.final) {
      // Gewonnen: Alle sehen das Szenenbild, und er kommt nicht wieder.
      game.npcs.removeFleetShips('boss');
      this.ship = null;
      this.target = null;
      this.state = 'defeated';
      game.chronicle.victories++;
      game.dirty = true;
      for (const player of game.onlinePlayers()) {
        player.protectedFor = Math.max(player.protectedFor, game.combat.protectSeconds);
        game.emit({
          type: 'scene',
          playerId: player.id,
          picture: 'sieg',
          title: 'Die Piratenbande hat gesiegt!',
          text:
            `${config.name} ist besiegt. ${heroes ? `${heroes} ${have}` : 'Die Kanonen der Festung haben'} sein Schiff vor der Pirateninsel versenkt. ` +
            'Die Karibik gehört wieder der Piratenbande. In der Rangliste (Taste R) steht, wer wie viel Ruhm gesammelt hat.',
          say: this.shout('besiegt'),
        });
      }
      this.changed();
      return;
    }

    // Hat er schon geplündert, war es keine Abwehr mehr, sondern ein Sieg auf seiner Flucht.
    // Ohne Kapitän unter den Schützen (z. B. nur eine Patrouille) gibt es eine Meldung, aber kein Siegerbild.
    const text = !heroes
      ? `${config.name} ist versenkt worden! ${this.plundered ? '' : 'Der Überfall ist abgewehrt. '}Aber er kommt wieder. ${this.outlook()}`
      : this.plundered
        ? `${heroes} ${have} ${config.name} auf der Flucht versenkt! Aber er kommt wieder. ${this.outlook()}`
        : `${config.name} ist versenkt! ${heroes} ${have} den Überfall abgewehrt. Aber er kommt wieder. ${this.outlook()}`;
    const title = this.plundered ? `${config.name} versenkt!` : 'Überfall abgewehrt!';
    const say = this.shout('versenkt');
    if (!this.plundered) game.chronicle.raidsRepelled++;
    this.all(text, config.scene && heroes ? undefined : say);
    // Wer einen Hafen vor ihm bewahrt, dem dankt es die Nation des Hafens.
    const saved = !this.plundered && this.target?.kind === 'port' ? game.ports.find((port) => port.id === this.target?.portId) : undefined;
    if (saved && sharers.length > 0) {
      game.diplomacy.onPortDefended(sharers, saved.flag);
      for (const player of sharers) {
        game.emit({ type: 'toast', playerId: player.id, text: `${saved.name} ist gerettet. ${game.diplomacy.nameOf(saved.flag)} dankt es dir: Dein Ansehen dort steigt.` });
      }
    }
    if (config.scene && heroes) {
      // Ein gemeinsamer Erfolg: Alle sehen das Siegerbild.
      for (const player of game.onlinePlayers()) {
        player.protectedFor = Math.max(player.protectedFor, game.combat.protectSeconds);
        game.emit({ type: 'scene', playerId: player.id, picture: 'sieg', title, text, say });
      }
    }
    this.state = 'leaving';
    this.timer = ESCORTS_LEAVE_SECONDS;
    this.changed();
  }

  // -------------------------------------------------------------------------
  // Meldungen, Speichern und Laden
  // -------------------------------------------------------------------------

  info(): BossInfo {
    const ship = this.ship?.alive ? this.ship : null;
    const target = this.target;
    return {
      name: this.config.name,
      level: Math.min(this.level, this.levels.length),
      maxLevel: this.levels.length,
      state: this.state,
      final: this.final && this.state !== 'quiet',
      shipId: ship ? ship.id : 0,
      target: target && this.state !== 'quiet' && this.state !== 'defeated' ? { kind: target.kind, name: target.name, x: Math.round(target.x), y: Math.round(target.y) } : null,
      secondsLeft: this.state === 'raiding' && ship ? Math.max(0, Math.ceil(this.raidLeft)) : 0,
      closedPorts: [...this.closed.keys()],
      ruinedBays: [...this.ruins.keys()],
      waitsFor: this.state === 'defeated' ? null : this.waitsFor,
    };
  }

  exportState(): SavedBoss {
    return {
      level: this.level,
      defeated: this.state === 'defeated',
      // Mitten in einem Überfall gespeichert: Danach beginnt er mit einer Pause.
      nextIn: this.state === 'quiet' ? Math.max(1, Math.round(this.timer)) : Math.round(this.restSeconds()),
    };
  }

  importState(raw: unknown): void {
    if (typeof raw !== 'object' || raw === null) return;
    const data = raw as Partial<SavedBoss>;
    if (typeof data.level === 'number' && Number.isInteger(data.level) && data.level >= 0) {
      this.level = Math.min(data.level, this.levels.length);
    }
    if (data.defeated === true) this.state = 'defeated';
    if (typeof data.nextIn === 'number' && Number.isFinite(data.nextIn) && data.nextIn > 0) {
      this.timer = Math.min(data.nextIn, Math.max(this.firstSeconds(), this.restSeconds()));
    }
  }
}
