// Ereignisse auf See: Treibgut zum Einsammeln, Strudel und die Krake.
// Alles entsteht rund um die Kapitäne, die gerade fahren. Auf der großen Karte
// würde sonst kaum jemand etwas davon sehen. Die Werte stehen in data/events.json
// unter "sea". Im Spielstand steht nichts davon: Nach dem Laden beginnt das Meer neu.

import type { SeaThing, SeaThingKind } from '../../shared/protocol.ts';
import type { Config, SeaConfig } from './config.ts';
import type { Game, Player } from './game.ts';
import type { Point } from './nav.ts';

/** So weit vom Schiff entfernt taucht etwas auf: außerhalb des Bildes, aber bald zu finden (Pixel). */
const FLOTSAM_DISTANCE: [number, number] = [750, 1500];
const WHIRLPOOL_DISTANCE: [number, number] = [800, 1300];
/** Die Krake taucht im Bild auf, aber mit etwas Abstand. */
const KRAKEN_DISTANCE: [number, number] = [330, 430];
/** Ist kein Kapitän mehr in dieser Nähe, verschwindet etwas wieder. */
const FORGET_DISTANCE = 2600;
/** Aus dieser Nähe bekommt ein Kapitän beim ersten Mal erklärt, was er da sieht. */
const EXPLAIN_DISTANCE = 480;
/** Zwischen Strudel oder Krake und einem Hafen oder einer Bucht bleibt so viel Platz. */
const HARBOR_DISTANCE = 520;
/** So oft in der Sekunde erfahren die Clients, wo die Krake gerade ist. */
const KRAKEN_UPDATES = 5;
/** So lange blubbert es, bevor die Krake zupacken kann (Sekunden). */
const KRAKEN_RISE_SECONDS = 2;
/** So weit neben dem Schiff hängt die Krake, wenn sie es festhält. Dort treffen sie die Breitseiten. */
const KRAKEN_GRIP_DISTANCE = 88;
/** Tempo und Dauer, mit denen ein Strudel ein Schiff hinausschleudert. */
const FLING_SPEED = 330;
/** Weder Strudel noch Krake versenken ein Schiff: So viel vom Rumpf bleibt immer heil. */
const HULL_LEFT = 0.3;

interface Thing extends SeaThing {
  /** Sekunden, bis es von selbst verschwindet. */
  left: number;
}

interface Kraken extends Thing {
  /** Sekunden seit dem Auftauchen. */
  age: number;
  /** Wem sie folgt. */
  targetId: number;
  /** Seit wie vielen Sekunden sie ein Schiff festhält. */
  heldFor: number;
  /** Auf welcher Seite des Schiffs sie hängt: -1 links, 1 rechts. */
  side: number;
  hits: number;
  hitters: Set<number>;
}

/** Was das Meer für einen Kapitän bereithält. */
interface Watch {
  flotsamIn: number;
  whirlpoolIn: number;
  krakenIn: number;
  /** Was ihm schon erklärt wurde. */
  told: Set<string>;
  /** Wird gerade von einem Strudel hinausgeschleudert. */
  fling: { left: number; angle: number } | null;
  /** Dieser Strudel lässt ihn in Ruhe, bis er weit genug weg ist. */
  freeOf: number;
}

export class SeaEvents {
  private readonly game: Game;
  private readonly config: SeaConfig;
  private readonly goods: Config['goods'];
  private things: Thing[] = [];
  private kraken: Kraken | null = null;
  private readonly watches = new Map<number, Watch>();
  private nextId = 1;

  constructor(game: Game, config: Config) {
    this.game = game;
    this.config = config.events.sea;
    this.goods = config.goods;
  }

  /** Was gerade zu sehen ist, für die Clients. */
  info(): SeaThing[] {
    const list = this.things.map(({ id, kind, x, y, rich }): SeaThing => ({ id, kind, x: Math.round(x), y: Math.round(y), ...(rich ? { rich } : {}) }));
    const kraken = this.kraken;
    if (kraken) list.push({ id: kraken.id, kind: 'kraken', x: Math.round(kraken.x), y: Math.round(kraken.y), holds: kraken.holds ?? 0 });
    return list;
  }

  /** Setzt etwas ins Meer. Benutzen auch die Tests. */
  place(kind: SeaThingKind, x: number, y: number, extra: { rich?: boolean; targetId?: number } = {}): SeaThing {
    const base = { id: this.nextId++, kind, x, y };
    this.changed();
    if (kind === 'kraken') {
      this.kraken = { ...base, left: this.config.kraken.staySeconds, age: 0, targetId: extra.targetId ?? 0, holds: 0, heldFor: 0, side: 1, hits: 0, hitters: new Set() };
      return this.kraken;
    }
    const left = kind === 'whirlpool' ? this.config.whirlpool.staySeconds : this.config.flotsam.staySeconds;
    const thing: Thing = { ...base, left, ...(extra.rich ? { rich: true } : {}) };
    this.things.push(thing);
    return thing;
  }

  step(dt: number): void {
    const captains = this.game.onlinePlayers().filter((p) => p.sunkFor <= 0);
    for (const player of captains) this.stepCaptain(player, dt);
    this.stepThings(captains, dt);
    this.stepKraken(captains, dt);
  }

  private changed(): void {
    this.game.emit({ type: 'sea' });
  }

  private random(low: number, high: number): number {
    return low + this.game.random() * (high - low);
  }

  private whole(range: [number, number]): number {
    return range[0] + Math.floor(this.game.random() * (range[1] - range[0] + 1));
  }

  private watch(player: Player): Watch {
    let watch = this.watches.get(player.id);
    if (!watch) {
      watch = {
        flotsamIn: this.config.flotsam.everySeconds / 3,
        whirlpoolIn: this.config.whirlpool.everySeconds,
        krakenIn: this.config.kraken.everySeconds,
        told: new Set(),
        fling: null,
        freeOf: 0,
      };
      this.watches.set(player.id, watch);
    }
    return watch;
  }

  // -------------------------------------------------------------------------
  // Wann und wo etwas auftaucht
  // -------------------------------------------------------------------------

  private stepCaptain(player: Player, dt: number): void {
    const game = this.game;
    // Die Zeit läuft nur auf offener See und nur in Fahrt. Wer vor Anker liegt, hat seine Ruhe.
    if (game.inBasin(player) || player.speed <= 0) return;
    const { flotsam, whirlpool, kraken } = this.config;
    const watch = this.watch(player);
    const near = (one: { x: number; y: number }, range: number): boolean => Math.hypot(one.x - player.x, one.y - player.y) < range;

    if (flotsam.perCaptain > 0) {
      watch.flotsamIn -= dt;
      if (watch.flotsamIn <= 0) {
        watch.flotsamIn = flotsam.everySeconds;
        const around = this.things.filter((one) => one.kind !== 'whirlpool' && near(one, FORGET_DISTANCE)).length;
        const spot = around < flotsam.perCaptain ? this.spotNear(player, FLOTSAM_DISTANCE, 0) : null;
        if (spot) this.place(game.random() < 0.5 ? 'crate' : 'barrel', spot.x, spot.y, { rich: game.random() < flotsam.richChance });
      }
    }

    // Wie viele Gefahren es gibt, stellt der Spielleiter im Menü ein.
    const hazards = game.settings.hazards;
    if (hazards <= 0) return;
    if (whirlpool.everySeconds > 0) {
      watch.whirlpoolIn -= dt * hazards;
      if (watch.whirlpoolIn <= 0) {
        watch.whirlpoolIn = whirlpool.everySeconds * this.random(0.7, 1.3);
        const spot = this.things.some((one) => one.kind === 'whirlpool' && near(one, FORGET_DISTANCE)) ? null : this.spotNear(player, WHIRLPOOL_DISTANCE, whirlpool.range);
        if (spot) this.place('whirlpool', spot.x, spot.y);
      }
    }
    // Die Krake sucht sich keinen Kapitän im Schonmodus aus, keinen frisch Geretteten und keinen, der gerade kämpft.
    if (kraken.everySeconds > 0 && !game.isGentle(player.id)) {
      watch.krakenIn -= dt * hazards;
      if (watch.krakenIn <= 0 && !this.kraken && player.protectedFor <= 0 && !player.wanted && player.hp > game.maxHp(player) * 0.6) {
        const spot = this.spotNear(player, KRAKEN_DISTANCE, 120);
        if (spot) {
          watch.krakenIn = kraken.everySeconds * this.random(0.7, 1.3);
          this.place('kraken', spot.x, spot.y, { targetId: player.id });
          game.emit({ type: 'toast', playerId: player.id, text: 'Das Meer brodelt: Eine Krake taucht auf! Fahr schnell weg oder feuere auf sie.' });
        }
      }
    }
  }

  /** Ein Platz im offenen Wasser rund um den Kapitän. room > 0: so viel freies Wasser ringsum und weg von den Häfen. */
  spotNear(player: Player, [low, high]: [number, number], room: number): Point | null {
    const game = this.game;
    const havens = room > 0 ? [...game.ports, ...game.economy.bayInfos(), ...game.economy.hideoutInfos()] : [];
    for (let attempt = 0; attempt < 20; attempt++) {
      const angle = this.random(0, 2 * Math.PI);
      const distance = this.random(low, high);
      const spot = { x: Math.round(player.x + Math.cos(angle) * distance), y: Math.round(player.y + Math.sin(angle) * distance) };
      if (!game.nav.isOpenWater(spot) || game.inBasin(spot)) continue;
      // Nicht direkt vor der Nase eines anderen Kapitäns.
      if (game.onlinePlayers().some((p) => p !== player && Math.hypot(p.x - spot.x, p.y - spot.y) < low)) continue;
      if (this.things.some((one) => Math.hypot(one.x - spot.x, one.y - spot.y) < 260 + room)) continue;
      if (room > 0) {
        if (havens.some((one) => Math.hypot(one.dock.x - spot.x, one.dock.y - spot.y) < HARBOR_DISTANCE + room)) continue;
        const dry = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4).every((a) => !game.world.isLandAt(spot.x + Math.cos(a) * room, spot.y + Math.sin(a) * room));
        if (!dry) continue;
      }
      return spot;
    }
    return null;
  }

  private explain(player: Player, key: string, text: string): void {
    const told = this.watch(player).told;
    if (told.has(key)) return;
    told.add(key);
    this.game.emit({ type: 'toast', playerId: player.id, text });
  }

  // -------------------------------------------------------------------------
  // Treibgut und Strudel
  // -------------------------------------------------------------------------

  private stepThings(captains: Player[], dt: number): void {
    if (this.things.length === 0) return;
    const before = this.things.length;
    const hazards = this.game.settings.hazards > 0;
    this.things = this.things.filter((thing) => {
      thing.left -= dt;
      if (thing.left <= 0 || (thing.kind === 'whirlpool' && !hazards)) return false;
      let someoneNear = false;
      for (const player of captains) {
        const distance = Math.hypot(player.x - thing.x, player.y - thing.y);
        if (distance > FORGET_DISTANCE) continue;
        someoneNear = true;
        if (thing.kind === 'whirlpool') {
          if (distance < EXPLAIN_DISTANCE) this.explain(player, 'whirlpool', 'Achtung, ein Strudel! Er zieht Schiffe an. Fahr lieber einen Bogen darum.');
          continue;
        }
        if (distance <= this.config.flotsam.range) {
          this.collect(player, thing);
          return false;
        }
        if (distance < EXPLAIN_DISTANCE) {
          if (thing.rich) this.explain(player, 'sharks', 'Wo Haie kreisen, schwimmt fette Beute! Dein Schiff ist sicher, fahr einfach darüber.');
          else this.explain(player, 'flotsam', 'Treibgut voraus! Fahr darüber, um es einzusammeln.');
        }
      }
      return someoneNear;
    });
    if (this.things.length !== before) this.changed();
  }

  /** In Fässern ist Gold, in Kisten sind Waren. Kreisen Haie darum, ist es doppelt so viel. */
  private collect(player: Player, thing: Thing): void {
    const game = this.game;
    const factor = thing.rich ? 2 : 1;
    const name = thing.kind === 'barrel' ? 'Fass' : 'Kiste';
    let found = '';
    if (thing.kind === 'crate') {
      const ids = Object.keys(this.goods);
      const goodId = ids[Math.floor(game.random() * ids.length)];
      const amount = Math.min(this.whole(this.config.flotsam.goods) * factor, game.cargoCapacity(player) - game.cargoUsed(player));
      if (goodId !== undefined && amount > 0) {
        player.cargo[goodId] = (Object.hasOwn(player.cargo, goodId) ? (player.cargo[goodId] ?? 0) : 0) + amount;
        found = `${amount} ${this.goods[goodId]?.name ?? goodId}`;
      }
    }
    // Ein Fass, oder eine Kiste, für die an Bord kein Platz mehr ist.
    if (!found) {
      const gold = this.whole(this.config.flotsam.gold) * factor;
      player.gold += gold;
      player.deeds.loot += gold;
      found = `${gold} Gold`;
      game.emit({ type: 'ranking' });
    }
    game.dirty = true;
    game.contracts.progress(player, 'flotsam');
    game.emit({ type: 'toast', playerId: player.id, text: `${name} aus dem Meer gefischt: ${found}!` });
    game.emit({ type: 'you', playerId: player.id });
  }

  /**
   * Was das Meer mit dem Schiff eines Kapitäns macht, nach seiner eigenen Bewegung.
   * Computerschiffe trifft das nicht: Sie kennen ihre Gewässer.
   */
  push(player: Player, dt: number): void {
    const watch = this.watches.get(player.id);
    if (this.kraken?.holds === player.id) {
      // Festgehalten: Das Schiff kommt nicht vom Fleck, lässt sich aber noch drehen.
      player.speed = Math.min(player.speed, this.config.kraken.heldSpeed);
      return;
    }
    // Wer inzwischen im Hafen liegt (z. B. nach dem Versenken), wird nicht weiter geschleudert.
    if (watch?.fling && this.game.inBasin(player)) watch.fling = null;
    if (watch?.fling) {
      const fling = watch.fling;
      fling.left -= dt;
      this.move(player, Math.cos(fling.angle) * FLING_SPEED * dt, Math.sin(fling.angle) * FLING_SPEED * dt);
      // Das Schiff kreiselt und zeigt am Ende vom Strudel weg.
      player.heading = fling.left > 0 ? Math.atan2(Math.sin(player.heading + 9 * dt), Math.cos(player.heading + 9 * dt)) : fling.angle;
      if (fling.left <= 0) watch.fling = null;
      return;
    }
    const { range, core, pull, swirl } = this.config.whirlpool;
    for (const pool of this.things) {
      if (pool.kind !== 'whirlpool') continue;
      const dx = player.x - pool.x;
      const dy = player.y - pool.y;
      const distance = Math.hypot(dx, dy);
      if (distance >= range) {
        if (watch?.freeOf === pool.id && distance > range * 1.2) watch.freeOf = 0;
        continue;
      }
      // Frisch gestartete Schiffe und Schiffe im Hafen bleiben verschont.
      if (watch?.freeOf === pool.id || player.protectedFor > 0 || this.game.inBasin(player)) continue;
      if (distance <= core) {
        this.fling(player, pool);
        return;
      }
      const strength = 1 - distance / range;
      const angle = Math.atan2(dy, dx);
      // Nach innen und im Kreis herum. Mit vollen Segeln kommt man immer heraus.
      this.move(
        player,
        (-Math.cos(angle) * pull * strength - Math.sin(angle) * swirl * strength) * dt,
        (-Math.sin(angle) * pull * strength + Math.cos(angle) * swirl * strength) * dt,
      );
      return;
    }
  }

  private move(player: Player, dx: number, dy: number): void {
    const place = this.game.world.resolveCircle(player.x + dx, player.y + dy, player.stats.radius);
    player.x = place.x;
    player.y = place.y;
  }

  private fling(player: Player, pool: Thing): void {
    const watch = this.watch(player);
    const { range, damage } = this.config.whirlpool;
    watch.fling = { left: (range * 1.25) / FLING_SPEED, angle: this.random(0, 2 * Math.PI) };
    watch.freeOf = pool.id;
    this.hurt(player, damage);
    this.game.emit({ type: 'fx', kind: 'splash', x: Math.round(player.x), y: Math.round(player.y) });
    this.game.emit({ type: 'toast', playerId: player.id, text: 'Huiii! Der Strudel hat dein Schiff herumgewirbelt und wieder ausgespuckt.' });
  }

  /** Schaden durch das Meer: nach der Schwierigkeit, nie im Schonmodus, und nie so viel, dass ein Schiff sinkt. */
  private hurt(player: Player, amount: number): void {
    const least = this.game.maxHp(player) * HULL_LEFT;
    if (player.hp <= least) return;
    player.hp = Math.max(least, player.hp - amount * this.game.hazardDamage(player.id));
    this.game.dirty = true;
  }

  // -------------------------------------------------------------------------
  // Die Krake
  // -------------------------------------------------------------------------

  private stepKraken(captains: Player[], dt: number): void {
    const kraken = this.kraken;
    if (!kraken) return;
    const { speed, gripRange, damagePerSecond, holdSeconds } = this.config.kraken;
    kraken.left -= dt;
    kraken.age += dt;
    const held = captains.find((p) => p.id === kraken.holds);

    if (held) {
      kraken.heldFor += dt;
      this.hurt(held, damagePerSecond * dt);
      const angle = held.heading + (kraken.side * Math.PI) / 2;
      kraken.x = held.x + Math.cos(angle) * KRAKEN_GRIP_DISTANCE;
      kraken.y = held.y + Math.sin(angle) * KRAKEN_GRIP_DISTANCE;
      const tired = kraken.heldFor >= holdSeconds;
      const weak = held.hp <= this.game.maxHp(held) * HULL_LEFT;
      // In einem Hafen, im Schonmodus oder bei abgeschalteten Gefahren lässt sie sofort los.
      if (tired || weak || this.game.settings.hazards <= 0 || this.game.isGentle(held.id) || this.game.inBasin(held)) {
        this.game.emit({ type: 'toast', playerId: held.id, text: 'Die Krake hat genug und taucht ab. Dein Schiff ist wieder frei!' });
        this.leave();
        return;
      }
    } else {
      const target = captains.find((p) => p.id === kraken.targetId);
      const lost = !target || Math.hypot(target.x - kraken.x, target.y - kraken.y) > 900 || this.game.inBasin(target) || this.game.isGentle(target.id);
      if (kraken.holds !== 0 || kraken.left <= 0 || lost || this.game.settings.hazards <= 0) {
        this.leave();
        return;
      }
      if (kraken.age >= KRAKEN_RISE_SECONDS) {
        const dx = target.x - kraken.x;
        const dy = target.y - kraken.y;
        const distance = Math.hypot(dx, dy) || 1;
        if (distance <= gripRange && target.protectedFor <= 0) this.grab(kraken, target);
        else {
          const step = Math.min(distance, speed * dt);
          const x = kraken.x + (dx / distance) * step;
          const y = kraken.y + (dy / distance) * step;
          // Ins Flachwasser an der Küste folgt sie nicht.
          if (this.game.nav.isOpenWater({ x, y })) {
            kraken.x = x;
            kraken.y = y;
          }
        }
      }
    }
    if (this.game.tick % Math.max(1, Math.round(this.game.tickRate / KRAKEN_UPDATES)) === 0) this.changed();
  }

  private grab(kraken: Kraken, player: Player): void {
    const game = this.game;
    kraken.holds = player.id;
    kraken.heldFor = 0;
    // Sie hängt sich an die Seite, auf der sie gerade ist.
    const toKraken = Math.atan2(kraken.y - player.y, kraken.x - player.x);
    kraken.side = Math.sin(toKraken - player.heading) >= 0 ? 1 : -1;
    game.emit({ type: 'toast', playerId: player.id, text: 'Eine Krake hält dein Schiff fest! Feuere mit der Leertaste. Mit Taste 2 rufst du die anderen zu Hilfe.' });
    for (const other of game.onlinePlayers()) {
      if (other.id !== player.id) game.emit({ type: 'toast', playerId: other.id, text: `Eine Krake hält das Schiff von ${player.name} fest, ${game.quests.describePlace(player.x, player.y)}. Wer hilft?` });
    }
    this.changed();
  }

  /** Trifft diese Kugel auf ihrem Weg die Krake? Dann ist die Kugel verbraucht. */
  hitBy(shooterId: number, from: Point, to: Point): boolean {
    const kraken = this.kraken;
    if (!kraken) return false;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const t = Math.min(1, Math.max(0, ((kraken.x - from.x) * dx + (kraken.y - from.y) * dy) / (dx * dx + dy * dy || 1)));
    if (Math.hypot(kraken.x - from.x - dx * t, kraken.y - from.y - dy * t) > this.config.kraken.radius) return false;
    this.game.emit({ type: 'fx', kind: 'splash', x: Math.round(kraken.x), y: Math.round(kraken.y) });
    kraken.hits++;
    kraken.hitters.add(shooterId);
    if (kraken.hits >= this.config.kraken.hits) this.defeat(kraken);
    return true;
  }

  /** Vertrieben: Piratenehre, wer getroffen hat, bekommt gleich viel. */
  private defeat(kraken: Kraken): void {
    const game = this.game;
    const gold = this.whole(this.config.kraken.gold);
    const winners = [...kraken.hitters].map((id) => game.getPlayer(id)).filter((p): p is Player => p !== undefined);
    for (const player of winners) {
      player.gold += gold;
      player.deeds.loot += gold;
      const text = winners.length > 1 ? `Gemeinsam habt ihr die Krake vertrieben! In ihren Armen hing altes Piratengold: je ${gold} Gold für euch.` : `Du hast die Krake vertrieben! In ihren Armen hing altes Piratengold: ${gold} Gold.`;
      game.emit({ type: 'toast', playerId: player.id, text });
      game.emit({ type: 'you', playerId: player.id });
      game.contracts.progress(player, 'kraken');
    }
    const held = kraken.holds ? game.getPlayer(kraken.holds) : undefined;
    if (held && !kraken.hitters.has(held.id)) game.emit({ type: 'toast', playerId: held.id, text: 'Deine Freunde haben die Krake vertrieben. Dein Schiff ist wieder frei!' });
    game.dirty = true;
    game.emit({ type: 'ranking' });
    this.leave();
  }

  private leave(): void {
    const kraken = this.kraken;
    if (!kraken) return;
    this.kraken = null;
    this.game.emit({ type: 'fx', kind: 'splash', x: Math.round(kraken.x), y: Math.round(kraken.y) });
    this.changed();
  }
}
