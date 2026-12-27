// Zeichnet die friedlichen Begegnungen auf See: Delfine, Wal, Schiffbrüchige,
// Marktschiff und Geisterschiff. Dazu Sturm, Flaute und den Nebel ums Geisterschiff.
// Wo etwas ist und was es bewirkt, bestimmt allein der Server (server/src/encounters.ts).

import * as Phaser from 'phaser';
import type { SeaThing, SeaThingKind, ShipState, WeatherKind } from '../../shared/protocol.ts';
import { prefs } from './prefs.ts';
import { SEA_SIGHT } from './seaThings.ts';
import type { EffectName } from './sound.ts';

const EXTRA = 'assets/piratenspiel';
/** Jeder Ordner ist zugleich der Name seines Atlas. */
const ATLASES = ['delfine', 'wal', 'schiffbruechige', 'geisterschiff', 'marktschiff'];
const KINDS: SeaThingKind[] = ['castaway', 'dolphins', 'whale', 'market', 'ghost'];
/** Der Bug zeigt im Bild nach unten, Kurs 0 heißt nach Osten. */
const SPRITE_TURN = -Math.PI / 2;
/** So groß wie die Schiffe der Spieler (die sind auf 80 Prozent verkleinert). */
const SHIP_SCALE = 0.85;
/** Ab dieser Nähe zieht der Nebel des Geisterschiffs auf (Pixel). */
const FOG_RANGE = 900;
/** Aus dieser Nähe läutet der Händler, und so weit trägt der Ruf vom Floß (Pixel). */
const BELL_RANGE = 480;
const CALL_RANGE = 750;
/** So lange Pause machen Schiffbrüchige zwischen zwei Rufen, und Delfine zwischen zwei Lauten (Millisekunden). */
const CALL_PAUSE_MS = 9000;
const CHIRP_PAUSE_MS = 10_000;
/** Die Plätze der Delfine neben einem Schiff: Abstand zur Seite, nach vorn, und welcher das Kind ist. */
const POD = [
  { side: 78, ahead: 34, frame: 0, young: false },
  { side: -82, ahead: 6, frame: 3, young: false },
  { side: 104, ahead: -34, frame: 5, young: true },
];

interface EncounterView {
  thing: SeaThing;
  sprites: Phaser.GameObjects.Sprite[];
  bubble: Phaser.GameObjects.Image | null;
  /** Letzter Kurs, geglättet. */
  heading: number;
  /** Was das Bild gerade zeigt, damit eine Animation nur einmal startet. */
  shows: string;
  jumpAt: number;
  /** Ab wann das nächste Geräusch dran ist. Infinity: Es hat seines schon gehabt. */
  noiseAt: number;
}

export function isEncounter(thing: SeaThing): boolean {
  return KINDS.includes(thing.kind);
}

/** Lädt die Bilder und Animationen. Gehört in preload() der Szene. */
export function loadEncounters(scene: Phaser.Scene): void {
  for (const atlas of ATLASES) {
    scene.load.atlas(atlas, `${EXTRA}/${atlas}/1x/${atlas}.png`, `${EXTRA}/${atlas}/1x/${atlas}.json`);
    scene.load.animation(`${atlas}_anim`, `${EXTRA}/${atlas}/animationen.json`);
  }
}

export class EncounterArt {
  private readonly scene: Phaser.Scene;
  private readonly depthWater: number;
  private readonly depthShip: number;
  private readonly views = new Map<number, EncounterView>();
  private readonly veil: Phaser.GameObjects.Graphics;
  private veilAlpha = 0;
  private veilColor = 0x23364a;
  /** Wird aufgerufen, wenn eine Begegnung zu hören ist. */
  onNoise: (name: EffectName, x: number, y: number) => void = () => {};

  /** depthWater: unter den Schiffen. depthShip: auf Höhe der Schiffe. depthVeil: über der ganzen Karte, unter den Anzeigen. */
  constructor(scene: Phaser.Scene, depthWater: number, depthShip: number, depthVeil: number) {
    this.scene = scene;
    this.depthWater = depthWater;
    this.depthShip = depthShip;
    this.veil = scene.add.graphics().setScrollFactor(0).setDepth(depthVeil);
  }

  /** Wie viele Begegnungen gerade gezeichnet sind. Für Tests. */
  get shown(): string[] {
    return [...this.views.values()].map((view) => `${view.thing.kind}:${view.shows}`);
  }

  update(things: SeaThing[], ships: ShipState[], ear: { x: number; y: number }, weather: WeatherKind | ''): void {
    const now = this.scene.time.now;
    const seen = new Set<number>();
    for (const thing of things) {
      if (!isEncounter(thing)) continue;
      seen.add(thing.id);
      let view = this.views.get(thing.id);
      if (!view) {
        view = this.create(thing);
        this.views.set(thing.id, view);
      }
      view.thing = thing;
      this.animate(view, ships, now);
      this.hear(view, ear, now);
    }
    for (const [id, view] of this.views) {
      if (seen.has(id)) continue;
      this.views.delete(id);
      this.remove(view);
    }
    this.drawVeil(ear, weather, now);
  }

  private sprite(thing: SeaThing, atlas: string, frame: string, depth: number): Phaser.GameObjects.Sprite {
    const sprite = this.scene.add.sprite(thing.x, thing.y, atlas, frame).setDepth(depth).setAlpha(0);
    this.scene.tweens.add({ targets: sprite, alpha: 1, duration: 700 });
    return sprite;
  }

  private create(thing: SeaThing): EncounterView {
    const view: EncounterView = { thing, sprites: [], bubble: null, heading: thing.h ?? 0, shows: '', jumpAt: this.scene.time.now + 1500, noiseAt: 0 };
    if (thing.kind === 'dolphins') {
      for (const one of POD) {
        const sprite = this.sprite(thing, 'delfine', one.young ? 'delfin_jung_1' : 'delfin_1', this.depthWater);
        sprite.play({ key: one.young ? 'delfin_jung_schwimmen' : 'delfin_schwimmen', startFrame: one.frame });
        view.sprites.push(sprite);
      }
    } else if (thing.kind === 'whale') {
      const whale = this.sprite(thing, 'wal', 'wal_taucht_auf_1', this.depthWater).setScale(1.1);
      whale.play('wal_taucht_auf');
      const blow = { key: 'wal_blaest' };
      const rest = { key: 'wal_schwimmt', repeat: 3 };
      whale.chain([blow, rest, blow, rest, blow, { key: 'wal_schwimmt', repeat: -1 }]);
      view.sprites.push(whale);
    } else if (thing.kind === 'castaway') {
      view.sprites.push(this.sprite(thing, 'schiffbruechige', 'floss_leer_1', this.depthWater));
    } else if (thing.kind === 'market') {
      view.sprites.push(this.sprite(thing, 'marktschiff', 'marktschiff_1', this.depthShip).setScale(SHIP_SCALE));
      view.bubble = this.scene.add.image(thing.x, thing.y, 'marktschiff', 'marktschiff_sprechblase').setDepth(this.depthShip + 3);
    } else {
      // Das Geisterschiff taucht so auf, wie es verschwindet, nur rückwärts.
      const ghost = this.scene.add.sprite(thing.x, thing.y, 'geisterschiff', 'geisterschiff_1').setDepth(this.depthShip).setScale(SHIP_SCALE);
      ghost.playReverse('geisterschiff_verschwindet');
      ghost.chain('geisterschiff_faehrt');
      view.sprites.push(ghost);
    }
    return view;
  }

  /** Welches Geräusch jetzt dran ist: Wal und Geisterschiff beim Auftauchen, die anderen aus der Nähe. */
  private hear(view: EncounterView, ear: { x: number; y: number }, now: number): void {
    if (now < view.noiseAt) return;
    const { thing } = view;
    const away = Math.hypot(thing.x - ear.x, thing.y - ear.y);
    let name: EffectName | null = null;
    let pause = Infinity;
    if (thing.kind === 'whale') name = 'whale';
    else if (thing.kind === 'ghost') name = 'ghost';
    else if (thing.kind === 'market' && away < BELL_RANGE) name = 'market';
    else if (thing.kind === 'castaway' && !thing.done && away < CALL_RANGE) {
      name = thing.female ? 'castawayWoman' : 'castawayMan';
      pause = CALL_PAUSE_MS;
    } else if (thing.kind === 'dolphins' && thing.follows) {
      name = 'dolphins';
      pause = CHIRP_PAUSE_MS;
    }
    if (!name) return;
    view.noiseAt = now + pause;
    this.onNoise(name, thing.x, thing.y);
  }

  private animate(view: EncounterView, ships: ShipState[], now: number): void {
    const { thing, sprites } = view;
    const first = sprites[0];
    if (!first) return;
    if (thing.h !== undefined) view.heading += Phaser.Math.Angle.Wrap(thing.h - view.heading) * 0.1;
    // Der Server meldet die Orte fünfmal in der Sekunde. Dazwischen gleitet das Bild.
    const glide = (sprite: Phaser.GameObjects.Sprite): void => {
      sprite.x += (thing.x - sprite.x) * 0.12;
      sprite.y += (thing.y - sprite.y) * 0.12;
    };

    switch (thing.kind) {
      case 'dolphins':
        this.swim(view, ships, now);
        return;
      case 'whale':
        glide(first);
        first.setRotation(view.heading + SPRITE_TURN);
        if (thing.done && view.shows !== 'ab') {
          view.shows = 'ab';
          first.chain();
          first.play('wal_taucht_ab');
        }
        return;
      case 'castaway': {
        const wanted = thing.done ? 'floss_leer' : thing.female ? 'schiffbruechige_winkt' : 'schiffbruechiger_winkt';
        if (view.shows !== wanted) {
          view.shows = wanted;
          first.play(wanted);
        }
        first.setPosition(thing.x, thing.y + 3 * Math.sin(now / 600)).setAngle(8 * Math.sin(now / 900 + thing.id));
        return;
      }
      case 'market': {
        // Kommt jemand längsseits, winkt der Händler mit seinen Waren.
        const near = ships.some((ship) => Math.hypot(ship.x - thing.x, ship.y - thing.y) < 330);
        const wanted = near ? 'marktschiff_handelt' : 'marktschiff_faehrt';
        if (view.shows !== wanted) {
          view.shows = wanted;
          first.play(wanted);
        }
        first.setRotation(view.heading + SPRITE_TURN);
        view.bubble?.setPosition(thing.x, thing.y - 112 + 4 * Math.sin(now / 350));
        return;
      }
      default:
        glide(first);
        first.setRotation(view.heading + SPRITE_TURN);
    }
  }

  /** Delfine kreisen, bis jemand kommt. Dann schwimmen sie neben ihm her und springen ab und zu. */
  private swim(view: EncounterView, ships: ShipState[], now: number): void {
    const { thing, sprites } = view;
    const friend = thing.follows ? ships.find((ship) => ship.id === thing.follows) : undefined;
    view.shows = friend ? 'begleiten' : 'spielen';
    sprites.forEach((sprite, index) => {
      const place = POD[index];
      if (!place) return;
      let x: number;
      let y: number;
      let heading: number;
      if (friend) {
        const ahead = place.ahead + 14 * Math.sin(now / 700 + index * 2);
        x = friend.x + Math.cos(friend.h) * ahead - Math.sin(friend.h) * place.side;
        y = friend.y + Math.sin(friend.h) * ahead + Math.cos(friend.h) * place.side;
        heading = friend.h;
      } else {
        const angle = now / 1700 + (index * 2 * Math.PI) / sprites.length;
        x = thing.x + Math.cos(angle) * 80;
        y = thing.y + Math.sin(angle) * 80;
        heading = angle + Math.PI / 2;
      }
      const speed = friend ? 0.16 : 0.08;
      sprite.x += (x - sprite.x) * speed;
      sprite.y += (y - sprite.y) * speed;
      sprite.rotation += Phaser.Math.Angle.Wrap(heading + SPRITE_TURN - sprite.rotation) * 0.12;
    });
    if (now < view.jumpAt) return;
    view.jumpAt = now + 2200 + 1300 * Math.abs(Math.sin(now));
    const jumper = sprites[Math.floor(now / 1000) % 2];
    jumper?.play('delfin_sprung');
    jumper?.chain('delfin_schwimmen');
  }

  private remove(view: EncounterView): void {
    const all = [...view.sprites, ...(view.bubble ? [view.bubble] : [])];
    const destroy = (): void => {
      for (const one of all) one.destroy();
    };
    const first = view.sprites[0];
    if (view.thing.kind === 'ghost' && first) {
      first.chain();
      first.play('geisterschiff_verschwindet');
      first.once(Phaser.Animations.Events.ANIMATION_COMPLETE, destroy);
      return;
    }
    this.scene.tweens.killTweensOf(all);
    this.scene.tweens.add({ targets: all, alpha: 0, duration: 800, onComplete: destroy });
  }

  /** Sturm macht das Bild dunkler und es regnet. Ums Geisterschiff liegt Nebel. */
  private drawVeil(ear: { x: number; y: number }, weather: WeatherKind | '', now: number): void {
    let fog = 0;
    for (const { thing } of this.views.values()) {
      if (thing.kind === 'ghost') fog = Math.max(fog, 1 - Math.hypot(thing.x - ear.x, thing.y - ear.y) / FOG_RANGE);
    }
    const storm = weather === 'storm';
    const wanted = storm ? 0.3 : fog > 0 ? 0.12 + 0.28 * fog : 0;
    if (wanted > 0) this.veilColor = storm ? 0x23364a : 0xe6eef0;
    this.veilAlpha += (wanted - this.veilAlpha) * 0.03;
    this.veil.clear();
    if (this.veilAlpha < 0.01) return;
    const { width, height } = this.scene.scale;
    this.veil.fillStyle(this.veilColor, this.veilAlpha).fillRect(0, 0, width, height);
    if (!storm || prefs.fewEffects) return;
    this.veil.lineStyle(1.5, 0xdcecf5, 0.4);
    for (let i = 0; i < 90; i++) {
      // Jeder Tropfen hat seine eigene Bahn, ohne dass wir uns etwas merken müssen.
      const x = (i * 197 + now * 0.25) % (width + 60) - 30;
      const y = (i * 131 + now * (0.9 + (i % 5) * 0.12)) % (height + 60) - 30;
      this.veil.lineBetween(x, y, x + 5, y + 20);
    }
  }

  /** Punkte auf der kleinen Seekarte für alles, was in Sichtweite ist. */
  drawOnMap(dots: Phaser.GameObjects.Graphics, self: { x: number; y: number } | undefined, scale: number): void {
    if (!self) return;
    const colors: Partial<Record<SeaThingKind, number>> = { castaway: 0xff9b3d, dolphins: 0x7fd6ff, whale: 0x3f6fa8, market: 0x4fc06b, ghost: 0xd8f5ea };
    for (const { thing } of this.views.values()) {
      if (thing.follows || Math.hypot(thing.x - self.x, thing.y - self.y) > SEA_SIGHT) continue;
      // Schiffbrüchige blinken, damit man sie nicht übersieht.
      const pulse = thing.kind === 'castaway' && !thing.done ? 1.6 * Math.abs(Math.sin(this.scene.time.now / 300)) : 0;
      dots.fillStyle(0x3b2a1a, 1).fillCircle(thing.x * scale, thing.y * scale, 4 + pulse);
      dots.fillStyle(colors[thing.kind] ?? 0xffffff, 1).fillCircle(thing.x * scale, thing.y * scale, 2.8 + pulse);
    }
  }
}
