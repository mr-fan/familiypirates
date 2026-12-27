// Zeichnet, was auf See passiert: Treibgut mit kreisenden Haien, Strudel und die Krake.
// Wo etwas ist und was es bewirkt, bestimmt allein der Server (server/src/seaEvents.ts).

import * as Phaser from 'phaser';
import type { SeaThing, SeaThingKind } from '../../shared/protocol.ts';
import { prefs } from './prefs.ts';

/** So weit vom Schiff entfernt sieht man etwas auf der kleinen Seekarte (Pixel). */
export const SEA_SIGHT = 1500;
/** Was diese Datei zeichnet. Die friedlichen Begegnungen stehen in encounterArt.ts. */
const FRAMES: Partial<Record<SeaThingKind, string>> = { crate: 'treibgut_kiste', barrel: 'treibgut_fass', whirlpool: 'strudel', kraken: 'krakenarme' };
const SHARK_CIRCLE = 62;
const KRAKEN_SCALE = 1.35;
/** So lange dauert das Auftauchen (Millisekunden). Der Server lässt die Krake so lange in Ruhe. */
const KRAKEN_RISE_MS = 2000;

interface ThingView {
  thing: SeaThing;
  image: Phaser.GameObjects.Image;
  sharks: Phaser.GameObjects.Image[];
  bornAt: number;
}

export class SeaThings {
  private readonly scene: Phaser.Scene;
  private readonly depthLow: number;
  private readonly depthHigh: number;
  private readonly views = new Map<number, ThingView>();
  /** Wird aufgerufen, wenn die Krake auftaucht oder verschwindet. */
  onKraken: (x: number, y: number, rising: boolean) => void = () => {};
  /** Wird aufgerufen, wenn Treibgut verschwindet: aufgefischt oder untergegangen. */
  onFlotsamGone: (x: number, y: number) => void = () => {};

  /** depthLow: unter den Schiffen, für Treibgut und Strudel. depthHigh: darüber, für die Arme der Krake. */
  constructor(scene: Phaser.Scene, depthLow: number, depthHigh: number) {
    this.scene = scene;
    this.depthLow = depthLow;
    this.depthHigh = depthHigh;
  }

  /** Einmal je Bild: Neues anlegen, Verschwundenes wegräumen, alles bewegen. */
  update(all: SeaThing[]): void {
    const things = all.filter((thing) => thing.kind in FRAMES);
    const now = this.scene.time.now;
    const ids = new Set(things.map((thing) => thing.id));
    for (const [id, view] of this.views) {
      if (ids.has(id)) continue;
      this.views.delete(id);
      this.remove(view);
    }
    for (const thing of things) {
      let view = this.views.get(thing.id);
      if (!view) {
        view = this.create(thing, now);
        this.views.set(thing.id, view);
      }
      view.thing = thing;
      this.animate(view, now);
    }
  }

  private create(thing: SeaThing, now: number): ThingView {
    const image = this.scene.add.image(thing.x, thing.y, 'objekte', FRAMES[thing.kind]);
    image.setDepth(thing.kind === 'kraken' ? this.depthHigh : thing.kind === 'whirlpool' ? this.depthLow - 0.5 : this.depthLow);
    // Der Strudel ist so groß gemalt, wie er spürbar zieht.
    if (thing.kind === 'whirlpool') image.setScale(3).setAlpha(0);
    else if (thing.kind !== 'kraken') image.setScale(1.15);
    else this.onKraken(thing.x, thing.y, true);
    const sharks = thing.rich ? [0, 1, 2].map(() => this.scene.add.image(thing.x, thing.y, 'objekte', 'haiflosse').setDepth(this.depthLow + 0.1)) : [];
    return { thing, image, sharks, bornAt: now };
  }

  private animate(view: ThingView, now: number): void {
    const { thing, image, sharks, bornAt } = view;
    const age = now - bornAt;
    if (thing.kind === 'whirlpool') {
      image.setAlpha(Math.min(0.9, age / 1500));
      image.rotation = prefs.fewEffects ? -now / 2600 : -now / 700;
      return;
    }
    if (thing.kind === 'kraken') {
      // Der Server meldet die Krake fünfmal in der Sekunde. Dazwischen gleitet sie.
      image.x += (thing.x - image.x) * 0.15;
      image.y += (thing.y - image.y) * 0.15;
      const risen = Math.min(1, age / KRAKEN_RISE_MS);
      const wave = 0.06 * Math.sin(now / 230);
      image.setAlpha(0.35 + 0.65 * risen).setScale(KRAKEN_SCALE * (0.35 + 0.65 * risen) * (1 - wave), KRAKEN_SCALE * (0.35 + 0.65 * risen) * (1 + wave));
      image.setAngle((thing.holds ? 7 : 4) * Math.sin(now / (thing.holds ? 170 : 420)));
      return;
    }
    // Treibgut schaukelt auf den Wellen.
    image.setPosition(thing.x, thing.y + 4 * Math.sin(now / 520 + thing.id)).setAngle(9 * Math.sin(now / 760 + thing.id));
    sharks.forEach((shark, index) => {
      const angle = now / 1500 + (index * 2 * Math.PI) / sharks.length;
      shark.setPosition(thing.x + Math.cos(angle) * SHARK_CIRCLE, thing.y + Math.sin(angle) * SHARK_CIRCLE * 0.75);
      // Im Bild schwimmt der Hai nach links, die Spitze der Flosse zeigt nach hinten.
      shark.setFlipX(-Math.sin(angle) > 0);
    });
  }

  private remove(view: ThingView): void {
    const all = [view.image, ...view.sharks];
    if (view.thing.kind === 'kraken') this.onKraken(view.image.x, view.image.y, false);
    else if (view.thing.kind !== 'whirlpool') this.onFlotsamGone(view.thing.x, view.thing.y);
    this.scene.tweens.add({
      targets: all,
      alpha: 0,
      scale: view.thing.kind === 'whirlpool' ? 1 : 0.4,
      duration: view.thing.kind === 'whirlpool' ? 900 : 350,
      onComplete: () => {
        for (const image of all) image.destroy();
      },
    });
  }

  /** Punkte auf der kleinen Seekarte: nur, was in Sichtweite ist. Hält die Krake ein Schiff fest, sehen es alle. */
  drawOnMap(dots: Phaser.GameObjects.Graphics, things: SeaThing[], self: { x: number; y: number } | undefined, scale: number): void {
    for (const thing of things) {
      if (!(thing.kind in FRAMES)) continue;
      const seen = self !== undefined && Math.hypot(thing.x - self.x, thing.y - self.y) <= SEA_SIGHT;
      if (!seen && !thing.holds) continue;
      const x = thing.x * scale;
      const y = thing.y * scale;
      if (thing.kind === 'whirlpool') {
        dots.lineStyle(1.6, 0x1d4f6e, 1).strokeCircle(x, y, 4.2);
        dots.lineStyle(1.2, 0xffffff, 1).strokeCircle(x, y, 2.4);
      } else if (thing.kind === 'kraken') {
        const pulse = thing.holds ? 2.2 * Math.abs(Math.sin(this.scene.time.now / 250)) : 0;
        dots.fillStyle(0xffffff, 1).fillCircle(x, y, 5 + pulse);
        dots.fillStyle(0xc9516b, 1).fillCircle(x, y, 3.6 + pulse);
      } else {
        dots.fillStyle(0x4a2f16, 1).fillRect(x - 2.4, y - 2.4, 4.8, 4.8);
        dots.fillStyle(thing.rich ? 0xffe45c : 0xd99a4e, 1).fillRect(x - 1.5, y - 1.5, 3, 3);
      }
    }
  }
}
