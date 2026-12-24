// Der Wind: eine Richtung für die ganze Karte, die sich langsam ändert.
// In der Karibik weht meist der Passat aus Nordost. Darum pendelt der Wind
// um eine feste Grundrichtung, statt sich beliebig zu drehen.

import type { WindConfig } from './config.ts';

const DEG = Math.PI / 180;
/** So schnell dreht der Wind höchstens (Bogenmaß pro Sekunde). */
const TURN_SPEED = 0.03;

export function normalizeAngle(angle: number): number {
  let a = angle % (2 * Math.PI);
  if (a > Math.PI) a -= 2 * Math.PI;
  else if (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

export class Wind {
  /** Richtung, in die der Wind gerade weht (Bogenmaß, 0 = nach Osten, im Uhrzeigersinn). */
  toward: number;
  private target: number;
  private untilChange: number;
  private readonly config: WindConfig;
  private readonly random: () => number;

  constructor(config: WindConfig, random: () => number) {
    this.config = config;
    this.random = random;
    this.toward = normalizeAngle(config.blowsTowardDegrees * DEG);
    this.target = this.toward;
    this.untilChange = config.changeSeconds * (0.5 + random());
  }

  step(dt: number): void {
    this.untilChange -= dt;
    if (this.untilChange <= 0) {
      const swing = (this.random() * 2 - 1) * this.config.swingDegrees * DEG;
      this.target = normalizeAngle(this.config.blowsTowardDegrees * DEG + swing);
      this.untilChange = this.config.changeSeconds * (0.5 + this.random());
    }
    const diff = normalizeAngle(this.target - this.toward);
    const turn = Math.sign(diff) * Math.min(Math.abs(diff), TURN_SPEED * dt);
    this.toward = normalizeAngle(this.toward + turn);
  }

  /**
   * Wie viel der Höchstgeschwindigkeit ein Schiff auf diesem Kurs schafft:
   * 1 mit dem Wind im Rücken, headwindFactor genau gegen den Wind.
   */
  speedFactor(heading: number): number {
    const withWind = (1 + Math.cos(heading - this.toward)) / 2;
    return this.config.headwindFactor + (1 - this.config.headwindFactor) * withWind;
  }
}
