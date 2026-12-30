// Wann auf See Holz knarrt und Segel flattern, und wie laut das Wasser am Rumpf rauscht.
// Nur Rechnen, kein Ton: Abgespielt wird in sound.ts, gerufen einmal je Bild aus SeaScene.

export type ShipNoise = 'creak' | 'sail';

/** Bis zu dieser Fahrt (Pixel je Sekunde) hört man nur das ruhige Meer, ab der zweiten rauscht es voll. */
const QUIET_SPEED = 25;
const FULL_SPEED = 135;
/** So weit muss das Schiff in einem Zug drehen (Bogenmaß), bis das Holz knarrt und bis die Segel flattern. */
const CREAK_TURN = 0.9;
const SAIL_TURN = 1.7;
/** Hält der Kurs so lange (Sekunden), ist die Wende vorbei. */
const TURN_ENDS = 0.5;
/** Mindestens so lange (Sekunden) ist danach Ruhe, sonst nervt es. */
const CREAK_PAUSE = 10;
const SAIL_PAUSE = 5;
/** Auf gerader Fahrt knarrt es ab und zu von selbst (Sekunden, von bis). */
const IDLE_CREAK = [25, 50] as const;

/** Anteil der schnellen Fahrt am Rauschen, von 0 (still) bis 1 (volle Fahrt). */
export function rushOf(speed: number): number {
  const part = Math.min(1, Math.max(0, (speed - QUIET_SPEED) / (FULL_SPEED - QUIET_SPEED)));
  return part * part * (3 - 2 * part);
}

export class ShipNoises {
  private readonly random: () => number;
  private last: { h: number; s: number } | null = null;
  /** Wie weit das Schiff in diesem Zug schon gedreht hat, mit Vorzeichen. */
  private turned = 0;
  private straight = 0;
  private creaked = false;
  private flapped = false;
  private creakIn = 0;
  private sailIn = 0;
  private idleIn: number;

  constructor(random: () => number = Math.random) {
    this.random = random;
    this.idleIn = this.idlePause();
  }

  private idlePause(): number {
    return IDLE_CREAK[0] + this.random() * (IDLE_CREAK[1] - IDLE_CREAK[0]);
  }

  /** Ein Schritt. ship ist das eigene Schiff, null an Land oder ohne Schiff. Gibt zurück, was jetzt zu hören ist. */
  step(dt: number, ship: { h: number; v: number; s: number } | null): ShipNoise[] {
    const before = this.last;
    this.last = ship && { h: ship.h, s: ship.s };
    this.creakIn -= dt;
    this.sailIn -= dt;
    if (!ship || !before) {
      this.endTurn();
      return [];
    }
    const noises: ShipNoise[] = [];

    // Segel setzen und einholen.
    if (ship.s !== before.s) this.sail(noises);

    // Wenden: Gezählt wird nur in eine Richtung und nur in Fahrt.
    const delta = Math.atan2(Math.sin(ship.h - before.h), Math.cos(ship.h - before.h));
    if (Math.abs(delta) > 0.0005 && ship.v > QUIET_SPEED) {
      if (delta * this.turned < 0) this.endTurn();
      this.turned += delta;
      this.straight = 0;
    } else {
      this.straight += dt;
      if (this.straight > TURN_ENDS) this.endTurn();
    }
    if (!this.creaked && Math.abs(this.turned) >= CREAK_TURN) {
      this.creaked = true;
      this.creak(noises);
    }
    if (!this.flapped && Math.abs(this.turned) >= SAIL_TURN) {
      this.flapped = true;
      this.sail(noises);
    }

    if (ship.v > QUIET_SPEED) this.idleIn -= dt;
    if (this.idleIn <= 0) this.creak(noises);
    return noises;
  }

  private endTurn(): void {
    this.turned = 0;
    this.straight = 0;
    this.creaked = false;
    this.flapped = false;
  }

  private creak(noises: ShipNoise[]): void {
    this.idleIn = this.idlePause();
    if (this.creakIn > 0) return;
    this.creakIn = CREAK_PAUSE;
    noises.push('creak');
  }

  private sail(noises: ShipNoise[]): void {
    if (this.sailIn > 0) return;
    this.sailIn = SAIL_PAUSE;
    noises.push('sail');
  }
}
