// Begegnungen auf See: Schiffbrüchige, Delfine, ein Wal, das Marktschiff und das
// Geisterschiff. Dazu das Wetter mit Flaute und Sturm. Hier ist nichts gefährlich.
// Wie bei den anderen Ereignissen entsteht alles in der Nähe fahrender Kapitäne.
// Die Werte stehen in data/events.json unter "encounters" und "weather".

import { MARKET_RANGE, type MarketDeal, type SeaThing, type WeatherKind } from '../../shared/protocol.ts';
import { ENCOUNTER_KINDS, type Config, type EncounterConfig, type EncounterKind, type WeatherConfig } from './config.ts';
import type { Game, Player, Vessel } from './game.ts';
import type { Point } from './nav.ts';
import { normalizeAngle } from './wind.ts';

/** Nummern weit über denen von Treibgut und Strudel, damit sich nichts überschneidet. */
const FIRST_ID = 1_000_000;
/** Ohne einen Kapitän in dieser Nähe verschwindet eine Begegnung wieder (Pixel). */
const FORGET_DISTANCE = 2400;
/** So oft in der Sekunde erfahren die Clients, wo Wal und Geisterschiff gerade sind. */
const UPDATES = 5;
/** Wie weit weg eine Begegnung auftaucht, von/bis (Pixel). */
const DISTANCE: Record<EncounterKind, [number, number]> = {
  castaway: [600, 1000],
  dolphins: [350, 600],
  whale: [420, 560],
  market: [550, 950],
  ghost: [430, 560],
};
/** Näher als so darf niemand an den Wal heran, sonst taucht er ab (Pixel). */
const WHALE_SHY = 135;
/** Aus dieser Nähe sieht man ihn gut, und so lange muss man zusehen (Sekunden). */
const WHALE_VIEW = 460;
const WHALE_WATCH_SECONDS = 6;
const WHALE_SPEED = 22;
const GHOST_SPEED = 105;
/** So nah muss ein Kapitän am Ende noch dran sein, damit das Geisterschiff etwas zurücklässt. */
const GHOST_FOLLOW = 750;

interface Encounter {
  id: number;
  kind: EncounterKind;
  x: number;
  y: number;
  h: number;
  left: number;
  /** Schiffbrüchige: Frau oder Mann. */
  female: boolean;
  /** Schiffbrüchige: gerettet, das leere Floß treibt noch kurz. Wal: taucht ab. */
  done: boolean;
  /** Delfine: wen sie begleiten. */
  follows: number;
  /** Marktschiff: was es verkauft. */
  deal: MarketDeal | null;
  /** Geisterschiff: der Weg, dem es folgt. */
  path: Point[];
  /** Wal: wie lange jeder Kapitän schon zusieht. */
  watched: Map<number, number>;
}

export type MarketResult = { ok: true } | { ok: false; problem: 'marketGone' | 'gold' | 'capacity' };

export class Encounters {
  private readonly game: Game;
  private readonly config: EncounterConfig;
  private readonly weatherConfig: WeatherConfig;
  private list: Encounter[] = [];
  private nextId = FIRST_ID;
  /** Je Kapitän: Sekunden bis zur nächsten Begegnung, und was zuletzt kam. */
  private readonly timers = new Map<number, { left: number; last: EncounterKind | '' }>();
  /** Je Kapitän: War zuletzt eine Frau auf dem Floß? */
  private readonly lastWasWoman = new Map<number, boolean>();
  weather: WeatherKind | '' = '';
  private weatherLeft = 0;
  private weatherIn: number;

  constructor(game: Game, config: Config) {
    this.game = game;
    this.config = config.events.encounters;
    this.weatherConfig = config.events.weather;
    this.weatherIn = this.weatherConfig.everySeconds;
  }

  info(): SeaThing[] {
    return this.list.map((one): SeaThing => {
      const thing: SeaThing = { id: one.id, kind: one.kind, x: Math.round(one.x), y: Math.round(one.y), h: Math.round(one.h * 100) / 100 };
      if (one.female) thing.female = true;
      if (one.done) thing.done = true;
      if (one.follows) thing.follows = one.follows;
      if (one.deal) thing.deal = { ...one.deal };
      return thing;
    });
  }

  private changed(): void {
    this.game.emit({ type: 'sea' });
  }

  private random(low: number, high: number): number {
    return low + this.game.random() * (high - low);
  }

  private toast(playerId: number, text: string): void {
    this.game.emit({ type: 'toast', playerId, text });
  }

  // -------------------------------------------------------------------------
  // Ablauf
  // -------------------------------------------------------------------------

  step(dt: number): void {
    const captains = this.game.onlinePlayers().filter((p) => p.sunkFor <= 0);
    if (captains.length > 0) this.stepWeather(captains, dt);
    if (this.config.everySeconds > 0) for (const player of captains) this.stepTimer(player, dt);
    if (this.list.length === 0) return;

    const before = this.list.length;
    this.list = this.list.filter((one) => {
      one.left -= dt;
      const near = captains.some((p) => Math.hypot(p.x - one.x, p.y - one.y) < FORGET_DISTANCE);
      const stays = near && this.act(one, captains, dt) && one.left > 0;
      if (!stays && near && one.kind === 'ghost') this.leaveLoot(one, captains);
      return stays;
    });
    const moving = this.list.some((one) => one.kind === 'whale' || one.kind === 'ghost' || one.follows > 0);
    if (this.list.length !== before || (moving && this.game.tick % Math.max(1, Math.round(this.game.tickRate / UPDATES)) === 0)) this.changed();
  }

  private stepTimer(player: Player, dt: number): void {
    if (this.game.inBasin(player) || player.speed <= 0) return;
    let timer = this.timers.get(player.id);
    if (!timer) {
      timer = { left: this.config.everySeconds * 0.6, last: '' };
      this.timers.set(player.id, timer);
    }
    timer.left -= dt;
    if (timer.left > 0) return;
    timer.left = this.config.everySeconds * this.random(0.7, 1.3);
    // Ist schon jemand anderem in der Nähe etwas begegnet, reicht das für alle.
    if (this.list.some((one) => Math.hypot(one.x - player.x, one.y - player.y) < 1300)) return;
    const kind = this.pickKind(timer.last, player);
    if (!kind) return;
    const spot = this.game.sea.spotNear(player, DISTANCE[kind], kind === 'dolphins' || kind === 'castaway' ? 0 : 90);
    if (!spot) {
      timer.left = 10;
      return;
    }
    timer.last = kind;
    this.place(kind, spot.x, spot.y);
  }

  /** Lost aus, was kommt. Nie zweimal hintereinander dasselbe. */
  private pickKind(last: EncounterKind | '', player: Player): EncounterKind | null {
    const kinds = ENCOUNTER_KINDS.filter((kind) => kind !== last && this.config.weights[kind] > 0 && !(kind === 'castaway' && player.guest !== ''));
    let roll = this.game.random() * kinds.reduce((sum, kind) => sum + this.config.weights[kind], 0);
    for (const kind of kinds) {
      roll -= this.config.weights[kind];
      if (roll < 0) return kind;
    }
    return kinds[0] ?? null;
  }

  /** Setzt eine Begegnung ins Meer. Benutzen auch die Tests. */
  place(kind: EncounterKind, x: number, y: number): number {
    const one: Encounter = {
      id: this.nextId++,
      kind,
      x,
      y,
      h: this.random(-Math.PI, Math.PI),
      left: this.config.staySeconds[kind],
      female: false,
      done: false,
      follows: 0,
      deal: null,
      path: [],
      watched: new Map(),
    };
    if (kind === 'castaway') one.female = this.womanNext(x, y);
    if (kind === 'market') one.deal = this.makeDeal();
    if (kind === 'ghost') {
      const goal = this.game.nav.randomOpenWater(this.game.random, (p) => Math.hypot(p.x - x, p.y - y) > 1800 && Math.hypot(p.x - x, p.y - y) < 5000 && !this.game.inBasin(p));
      one.path = goal ? (this.game.nav.findPath(one, goal) ?? []) : [];
    }
    this.list.push(one);
    this.changed();
    const hello: Record<EncounterKind, string> = {
      castaway: 'Hilferufe über dem Wasser! Irgendwo in der Nähe treibt jemand auf einem Floß.',
      dolphins: 'Delfine voraus! Fahr zu ihnen hin, vielleicht spielen sie mit dir.',
      whale: 'Da bläst er! Ein Wal ist aufgetaucht. Sieh ihm mit etwas Abstand zu.',
      market: 'Ein Marktschiff ist in der Nähe. Der Händler verkauft billig, direkt auf See.',
      ghost: 'Was ist das? Ein Geisterschiff! Es tut niemandem etwas. Folge ihm, wenn du dich traust.',
    };
    for (const player of this.game.onlinePlayers()) {
      if (Math.hypot(player.x - x, player.y - y) < 1300) this.toast(player.id, hello[kind]);
    }
    return one.id;
  }

  /** Frauen und Männer wechseln sich ab, für jeden Kapitän einzeln. Die Erste auf dem Floß ist eine Frau. */
  private womanNext(x: number, y: number): boolean {
    const near = this.game.onlinePlayers().sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
    const woman = !this.lastWasWoman.get(near?.id ?? 0);
    this.lastWasWoman.set(near?.id ?? 0, woman);
    return woman;
  }

  /** Was eine Begegnung in diesem Schritt tut. false: Sie ist vorbei. */
  private act(one: Encounter, captains: Player[], dt: number): boolean {
    switch (one.kind) {
      case 'castaway':
        return this.rescue(one, captains);
      case 'dolphins':
        return this.play(one, captains);
      case 'whale':
        this.swim(one, captains, dt);
        return true;
      case 'ghost':
        return this.haunt(one, dt);
      case 'market':
        return (one.deal?.left ?? 0) > 0;
    }
  }

  // -------------------------------------------------------------------------
  // Schiffbrüchige
  // -------------------------------------------------------------------------

  private rescue(one: Encounter, captains: Player[]): boolean {
    if (one.done) return true;
    const saver = captains.find((p) => p.guest === '' && Math.hypot(p.x - one.x, p.y - one.y) <= this.config.reach);
    if (!saver) return true;
    saver.guest = one.female ? 'frau' : 'mann';
    one.done = true;
    one.left = 4;
    this.game.dirty = true;
    this.game.emit({ type: 'you', playerId: saver.id });
    this.toast(saver.id, one.female ? 'Gerettet! Bring die Schiffbrüchige in den nächsten Hafen.' : 'Gerettet! Bring den Schiffbrüchigen in den nächsten Hafen.');
    this.changed();
    return true;
  }

  /** Einmal in der Sekunde: Liegt ein Kapitän mit einem Geretteten an Bord im Hafen, geht der an Land. */
  landGuest(player: Player): void {
    if (player.guest === '') return;
    const port = this.game.economy.portAt(player);
    if (!port) return;
    const female = player.guest === 'frau';
    player.guest = '';
    const [low, high] = this.config.rescueGold;
    const gold = low + Math.floor(this.game.random() * (high - low + 1));
    player.gold += gold;
    player.deeds.loot += gold;
    player.tally.castaways++;
    // Mancher bleibt gleich an Bord: Ist noch Platz, wird aus dem Geretteten ein Matrose.
    const joins = player.crew < player.stats.crew && this.game.random() < 0.5;
    if (joins) player.crew++;
    player.protectedFor = Math.max(player.protectedFor, this.game.combat.protectSeconds);
    this.game.dirty = true;
    const who = female ? 'Die Schiffbrüchige' : 'Der Schiffbrüchige';
    this.game.emit({
      type: 'scene',
      playerId: player.id,
      picture: female ? 'rettung_frau' : 'rettung_mann',
      title: 'Endlich in Sicherheit!',
      text: `${who} ist wohlbehalten in ${port.name} angekommen. Zum Dank gibt es ${gold} Gold.${joins ? ` Und ${female ? 'sie möchte als Matrosin' : 'er möchte als Matrose'} bei dir bleiben!` : ''}`,
    });
    this.game.emit({ type: 'you', playerId: player.id });
    this.game.emit({ type: 'ranking' });
  }

  // -------------------------------------------------------------------------
  // Delfine
  // -------------------------------------------------------------------------

  private play(one: Encounter, captains: Player[]): boolean {
    if (one.follows) {
      const friend = captains.find((p) => p.id === one.follows);
      if (!friend || this.game.inBasin(friend)) return false;
      one.x = friend.x;
      one.y = friend.y;
      one.h = friend.heading;
      return true;
    }
    const friend = captains.find((p) => Math.hypot(p.x - one.x, p.y - one.y) <= this.config.dolphinRange && !this.list.some((other) => other.follows === p.id));
    if (friend) {
      one.follows = friend.id;
      one.left = this.config.dolphinSeconds;
      this.toast(friend.id, 'Die Delfine begleiten dich! In ihrer Bugwelle ist dein Schiff schneller.');
      this.changed();
    }
    return true;
  }

  // -------------------------------------------------------------------------
  // Wal und Geisterschiff
  // -------------------------------------------------------------------------

  private swim(one: Encounter, captains: Player[], dt: number): void {
    const x = one.x + Math.cos(one.h) * WHALE_SPEED * dt;
    const y = one.y + Math.sin(one.h) * WHALE_SPEED * dt;
    if (this.game.nav.isOpenWater({ x, y })) {
      one.x = x;
      one.y = y;
    } else one.h = normalizeAngle(one.h + 0.5 * dt);
    if (one.done) return;
    for (const player of captains) {
      const distance = Math.hypot(player.x - one.x, player.y - one.y);
      if (distance < WHALE_SHY) {
        // Zu nah: Er taucht ab.
        one.done = true;
        one.left = Math.min(one.left, 2.5);
        this.toast(player.id, 'Zu nah! Der Wal ist abgetaucht. Beim nächsten Mal mit mehr Abstand.');
        this.changed();
        return;
      }
      if (distance > WHALE_VIEW) continue;
      const seen = (one.watched.get(player.id) ?? 0) + dt;
      if (seen >= WHALE_WATCH_SECONDS && seen - dt < WHALE_WATCH_SECONDS) {
        player.tally.whales++;
        this.game.dirty = true;
        this.toast(player.id, `Deine Mannschaft staunt: ein Buckelwal, größer als dein Schiff! ${player.tally.whales === 1 ? 'Es ist dein erster Wal.' : `Es ist schon dein ${player.tally.whales}. Wal.`}`);
      }
      one.watched.set(player.id, seen);
    }
    if (one.left < 2.5) one.done = true;
  }

  private haunt(one: Encounter, dt: number): boolean {
    const next = one.path[0];
    if (!next) return false;
    if (Math.hypot(next.x - one.x, next.y - one.y) < 60) {
      one.path.shift();
      return one.path.length > 0;
    }
    const turn = normalizeAngle(Math.atan2(next.y - one.y, next.x - one.x) - one.h);
    one.h = normalizeAngle(one.h + Math.sign(turn) * Math.min(Math.abs(turn), 1.4 * dt));
    // In engen Kurven langsamer, sonst käme es vom Weg ab.
    const speed = GHOST_SPEED * (Math.abs(turn) > 0.8 ? 0.4 : 1);
    one.x += Math.cos(one.h) * speed * dt;
    one.y += Math.sin(one.h) * speed * dt;
    return true;
  }

  /** Das Geisterschiff ist weg. Wer ihm gefolgt ist, findet, was es zurücklässt. */
  private leaveLoot(one: Encounter, captains: Player[]): void {
    const followers = captains.filter((p) => Math.hypot(p.x - one.x, p.y - one.y) <= GHOST_FOLLOW);
    if (followers.length === 0) return;
    let dropped = 0;
    for (let i = 0; i < 8 && dropped < this.config.ghostLoot; i++) {
      const angle = (i / 8) * 2 * Math.PI;
      const spot = { x: Math.round(one.x + Math.cos(angle) * 90), y: Math.round(one.y + Math.sin(angle) * 90) };
      if (this.game.world.isLandAt(spot.x, spot.y)) continue;
      this.game.sea.place(dropped % 2 === 0 ? 'barrel' : 'crate', spot.x, spot.y, { rich: dropped === 0 });
      dropped++;
    }
    for (const player of followers) this.toast(player.id, 'Das Geisterschiff ist im Nebel verschwunden. Aber was treibt da im Wasser?');
  }

  // -------------------------------------------------------------------------
  // Marktschiff
  // -------------------------------------------------------------------------

  /** Eine zufällige Ware, billiger als in jedem Hafen. */
  private makeDeal(): MarketDeal {
    const game = this.game;
    const good = game.goods[Math.floor(game.random() * game.goods.length)];
    const goodId = good?.id ?? '';
    const cheapest = Math.min(...game.ports.map((port) => port.prices[goodId]?.buy ?? Infinity));
    const [low, high] = this.config.marketStock;
    return {
      goodId,
      price: Math.max(1, Math.floor((Number.isFinite(cheapest) ? cheapest : 10) * this.config.marketPrice)),
      left: low + Math.floor(game.random() * (high - low + 1)),
    };
  }

  buy(player: Player, amount: number): MarketResult {
    const ship = this.list.find((one) => one.kind === 'market' && one.deal && Math.hypot(one.x - player.x, one.y - player.y) <= MARKET_RANGE);
    if (!ship?.deal || player.sunkFor > 0) return { ok: false, problem: 'marketGone' };
    const deal = ship.deal;
    const room = this.game.cargoCapacity(player) - this.game.cargoUsed(player);
    if (room < 1) return { ok: false, problem: 'capacity' };
    const count = Math.min(amount, deal.left, room, Math.floor(player.gold / deal.price));
    if (count < 1) return { ok: false, problem: 'gold' };
    player.gold -= count * deal.price;
    player.cargo[deal.goodId] = (Object.hasOwn(player.cargo, deal.goodId) ? (player.cargo[deal.goodId] ?? 0) : 0) + count;
    deal.left -= count;
    if (deal.left <= 0) this.toast(player.id, 'Alles verkauft! Der Händler winkt und segelt weiter.');
    this.game.dirty = true;
    this.game.emit({ type: 'you', playerId: player.id });
    this.changed();
    return { ok: true };
  }

  // -------------------------------------------------------------------------
  // Wetter
  // -------------------------------------------------------------------------

  private stepWeather(captains: Player[], dt: number): void {
    const config = this.weatherConfig;
    if (config.everySeconds <= 0) return;
    if (this.weather !== '') {
      this.weatherLeft -= dt;
      if (this.weatherLeft <= 0) this.setWeather('');
      return;
    }
    const hazards = this.game.settings.hazards;
    if (hazards <= 0 || captains.every((p) => this.game.inBasin(p))) return;
    this.weatherIn -= dt * hazards;
    // Eine Wettfahrt soll am Können hängen, nicht am Wetter.
    if (this.weatherIn > 0 || this.game.contracts.racing) return;
    this.weatherIn = config.everySeconds * this.random(0.7, 1.3);
    this.setWeather(this.game.random() < 0.5 ? 'calm' : 'storm');
  }

  setWeather(kind: WeatherKind | ''): void {
    if (kind === this.weather) return;
    const before = this.weather;
    this.weather = kind;
    this.weatherLeft = kind === 'calm' ? this.weatherConfig.calmSeconds : this.weatherConfig.stormSeconds;
    const text =
      kind === 'calm'
        ? 'Flaute! Der Wind schläft ein, alle Schiffe werden langsam. Gleich weht er wieder.'
        : kind === 'storm'
          ? 'Ein Sturm zieht auf! Mit dem Wind im Rücken wirst du richtig schnell, gegen ihn kommst du kaum voran.'
          : before === 'calm'
            ? 'Der Wind ist zurück. Volle Fahrt!'
            : 'Der Sturm ist vorbei.';
    this.game.emit({ type: 'toastAll', text });
    this.changed();
  }

  /** Wie viel schneller oder langsamer ein Schiff gerade fährt: Delfine und Wetter. */
  speedFactor(vessel: Vessel): number {
    let factor = 1;
    if (vessel.kind === 'player' && this.list.some((one) => one.follows === vessel.id)) factor *= this.config.dolphinSpeed;
    if (this.weather === 'calm') factor *= this.weatherConfig.calmSpeed;
    else if (this.weather === 'storm') {
      const withWind = (1 + Math.cos(vessel.heading - this.game.wind.toward)) / 2;
      factor *= this.weatherConfig.stormAgainst + (this.weatherConfig.stormWith - this.weatherConfig.stormAgainst) * withWind;
    }
    return factor;
  }
}
