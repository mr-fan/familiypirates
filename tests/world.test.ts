import { describe, expect, it } from 'vitest';
import { ConfigError } from '../server/src/config.ts';
import { World } from '../server/src/world.ts';
import { realConfig, testConfig } from './helpers.ts';

describe('World', () => {
  const world = new World(testConfig().world);

  it('macht aus einem Zeichen einen Block aus 2 x 2 Kacheln', () => {
    expect(world.info.islands[0]?.rows).toEqual(['####', '####', '####', '####']);
    expect(world.isLand(8, 8)).toBe(true);
    expect(world.isLand(11, 11)).toBe(true);
    expect(world.isLand(12, 11)).toBe(false);
    expect(world.isLand(7, 8)).toBe(false);
  });

  it('lässt ein Schiff im freien Wasser in Ruhe', () => {
    expect(world.resolveCircle(200, 200, 30)).toEqual({ x: 200, y: 200, hit: false });
  });

  it('schiebt ein Schiff aus einer geraden Küste heraus', () => {
    // Insel reicht von 512 bis 768. Das Schiff steckt von Westen 10 px tief drin.
    const r = world.resolveCircle(512 - 20, 640, 30);
    expect(r.hit).toBe(true);
    expect(r.x).toBeCloseTo(512 - 30);
    expect(r.y).toBeCloseTo(640);
  });

  it('holt ein Schiff auch aus der Mitte der Insel wieder heraus', () => {
    const r = world.resolveCircle(640, 650, 30);
    expect(r.hit).toBe(true);
    expect(world.resolveCircle(r.x, r.y, 30).hit).toBe(false);
  });

  it('rundet die äußeren Ecken der Insel ab', () => {
    // Knapp außerhalb der Nordwestecke (512, 512): Bei einer eckigen Kachel
    // wäre das ein Treffer, am Viertelkreis ist dort schon Wasser.
    expect(world.resolveCircle(512 - 15, 512 - 15, 30).hit).toBe(false);
    // Weiter innen sitzt das Schiff dann wirklich auf.
    const r = world.resolveCircle(512 + 12, 512 + 12, 30);
    expect(r.hit).toBe(true);
    expect(Math.hypot(r.x - 576, r.y - 576)).toBeCloseTo(64 + 30);
  });

  it('hält Schiffe auf der Karte', () => {
    const r = world.resolveCircle(-50, 5000, 30);
    expect(r).toEqual({ x: 30, y: 20 * 64 - 30, hit: true });
  });

  it('lehnt Inseln ab, die sich berühren', () => {
    const data = testConfig().world;
    data.islands.push({ name: 'Nachbar', x: 12, y: 8, rows: ['#'] });
    expect(() => new World(data)).toThrow(ConfigError);
  });

  it('lehnt Startplätze an Land ab', () => {
    const data = testConfig().world;
    data.spawns.push([9, 9]);
    expect(() => new World(data)).toThrow(ConfigError);
  });

  it('lädt die echte Karte aus data/', () => {
    const real = new World(realConfig().world);
    expect(real.info.islands.length).toBeGreaterThanOrEqual(3);
    expect(real.spawns.length).toBeGreaterThanOrEqual(3);
  });
});
