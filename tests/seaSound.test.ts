import { describe, expect, it } from 'vitest';
import { rushOf, ShipNoises, type ShipNoise } from '../client/src/seaSound.ts';

const DT = 1 / 60;

/** Lässt ein Schiff eine Weile fahren und sammelt, was zu hören ist. turn ist die Drehung in Bogenmaß je Sekunde. */
function sail(noises: ShipNoises, seconds: number, ship: { h: number; v: number; s: number }, turn = 0): ShipNoise[] {
  const heard: ShipNoise[] = [];
  for (let t = 0; t < seconds; t += DT) {
    ship.h += turn * DT;
    // Wie in der Zustandsmeldung springt der Kurs bei einer vollen Umdrehung zurück.
    if (ship.h > Math.PI) ship.h -= 2 * Math.PI;
    heard.push(...noises.step(DT, ship));
  }
  return heard;
}

describe('Das Meer', () => {
  it('rauscht mit der Fahrt, vor Anker gar nicht', () => {
    expect(rushOf(0)).toBe(0);
    expect(rushOf(20)).toBe(0);
    expect(rushOf(80)).toBeGreaterThan(rushOf(50));
    expect(rushOf(200)).toBe(1);
  });

  it('lässt beim Segelsetzen die Segel flattern, aber nicht bei jedem Tastendruck', () => {
    const noises = new ShipNoises(() => 0.5);
    const ship = { h: 0, v: 0, s: 0 };
    expect(sail(noises, 1, ship)).toEqual([]);
    ship.s = 1;
    expect(sail(noises, 0.5, ship)).toEqual(['sail']);
    ship.s = 2;
    expect(sail(noises, 0.5, ship)).toEqual([]);
  });

  it('knarrt bei einer Wende und flattert erst bei einer weiten', () => {
    const noises = new ShipNoises(() => 0.5);
    const ship = { h: 3, v: 100, s: 2 };
    expect(sail(noises, 1, ship, 0.5)).toEqual([]);
    expect(sail(noises, 1, ship, 0.5)).toEqual(['creak']);
    expect(sail(noises, 2, ship, 0.5)).toEqual(['sail']);
    // Wer im Kreis fährt, hört nicht ständig dasselbe.
    expect(sail(noises, 10, ship, 0.5)).toEqual([]);
  });

  it('bleibt beim Schlängeln ruhig und knarrt auf gerader Fahrt nur ab und zu', () => {
    const noises = new ShipNoises(() => 0.5);
    const ship = { h: 0, v: 100, s: 2 };
    for (let i = 0; i < 6; i++) expect(sail(noises, 1, ship, i % 2 ? 0.6 : -0.6)).toEqual([]);
    const heard = sail(noises, 120, ship);
    expect(heard.every((one) => one === 'creak')).toBe(true);
    expect(heard.length).toBeGreaterThanOrEqual(2);
    expect(heard.length).toBeLessThanOrEqual(5);
  });

  it('schweigt vor Anker und an Land, und ein Neustart zählt nicht als Wende', () => {
    const noises = new ShipNoises(() => 0.5);
    expect(sail(noises, 200, { h: 0, v: 0, s: 0 })).toEqual([]);
    expect(noises.step(DT, null)).toEqual([]);
    expect(noises.step(DT, { h: 2.5, v: 100, s: 2 })).toEqual([]);
  });
});
