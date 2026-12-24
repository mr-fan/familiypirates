import { describe, expect, it } from 'vitest';
import { SnapshotBuffer, lerpAngle } from '../client/src/interpolation.ts';
import type { ShipState } from '../shared/protocol.ts';

const ship = (id: number, x: number, h = 0): ShipState => ({ id, x, y: 0, h, v: 100, s: 2, hp: 100 });

describe('lerpAngle', () => {
  it('nimmt den kurzen Weg über die Grenze bei Pi', () => {
    const mid = lerpAngle(3.1, -3.1, 0.5);
    expect(Math.abs(Math.abs(mid) - Math.PI)).toBeLessThan(0.05);
  });
});

describe('SnapshotBuffer', () => {
  it('rechnet zwischen zwei Meldungen die Zwischenposition aus', () => {
    const buffer = new SnapshotBuffer(50, 100);
    buffer.push(10, [ship(1, 0)], 1000);
    buffer.push(11, [ship(1, 10)], 1050);
    buffer.push(12, [ship(1, 20)], 1100);
    buffer.push(13, [ship(1, 30)], 1150);
    // Uhr 1175 minus 100 Verzögerung = Serverzeit zwischen Tick 11 und 12.
    const [s] = buffer.sample(1175).ships;
    expect(s?.x).toBeCloseTo(15);
  });

  it('bleibt bei der letzten Meldung stehen, wenn nichts mehr kommt', () => {
    const buffer = new SnapshotBuffer(50, 100);
    buffer.push(1, [ship(1, 0)], 0);
    buffer.push(2, [ship(1, 10)], 50);
    expect(buffer.sample(5000).ships[0]?.x).toBe(10);
  });

  it('zeigt neue Schiffe sofort und entfernt verschwundene', () => {
    const buffer = new SnapshotBuffer(50, 100);
    buffer.push(1, [ship(1, 0)], 0);
    buffer.push(2, [ship(1, 10), ship(2, 500)], 50);
    buffer.push(3, [ship(2, 510)], 100);
    expect(buffer.sample(125).ships.map((s) => s.id).sort()).toEqual([1, 2]);
    expect(buffer.sample(175).ships.map((s) => s.id)).toEqual([2]);
  });

  it('verwirft veraltete Meldungen', () => {
    const buffer = new SnapshotBuffer(50, 0);
    buffer.push(5, [ship(1, 50)], 0);
    buffer.push(4, [ship(1, 40)], 10);
    expect(buffer.sample(1000).ships[0]?.x).toBe(50);
  });

  it('kommt mit verspäteten Meldungen zurecht', () => {
    const buffer = new SnapshotBuffer(50, 100);
    buffer.push(1, [ship(1, 0)], 0);
    buffer.push(2, [ship(1, 10)], 90); // 40 ms zu spät
    buffer.push(3, [ship(1, 20)], 100);
    buffer.push(4, [ship(1, 30)], 150);
    const x = buffer.sample(225).ships[0]?.x ?? 0;
    expect(x).toBeGreaterThan(20);
    expect(x).toBeLessThanOrEqual(30);
  });

  it('glättet auch Kanonenkugeln und den Wind', () => {
    const buffer = new SnapshotBuffer(50, 100);
    buffer.push(1, [], 0, [{ id: 7, x: 0, y: 0 }], 1.0);
    buffer.push(2, [], 50, [{ id: 7, x: 20, y: 10 }, { id: 8, x: 300, y: 300 }], 1.2);
    buffer.push(3, [], 100, [{ id: 8, x: 320, y: 300 }], 1.2);
    const view = buffer.sample(125); // zwischen Tick 1 und 2
    expect(view.balls.find((b) => b.id === 7)).toEqual({ id: 7, x: 10, y: 5 });
    expect(view.balls.find((b) => b.id === 8)).toEqual({ id: 8, x: 300, y: 300 });
    expect(view.wind).toBeCloseTo(1.1);
    expect(buffer.sample(175).balls.map((b) => b.id)).toEqual([8]);
  });

  it('ist ohne Meldungen leer', () => {
    expect(new SnapshotBuffer(50, 100).sample(100)).toEqual({ wind: 0, ships: [], balls: [] });
  });
});
