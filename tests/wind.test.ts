import { describe, expect, it } from 'vitest';
import { Game } from '../server/src/game.ts';
import { Wind } from '../server/src/wind.ts';
import { seededRandom, testConfig } from './helpers.ts';

describe('Wind', () => {
  it('schiebt von hinten und bremst von vorn', () => {
    const wind = new Wind({ blowsTowardDegrees: 90, swingDegrees: 0, changeSeconds: 60, headwindFactor: 0.5 }, seededRandom(1));
    expect(wind.speedFactor(Math.PI / 2)).toBeCloseTo(1); // Kurs Süden, Wind weht nach Süden
    expect(wind.speedFactor(-Math.PI / 2)).toBeCloseTo(0.5); // genau dagegen
    expect(wind.speedFactor(0)).toBeCloseTo(0.75); // quer dazu
  });

  it('pendelt um seine Grundrichtung und bleibt im eingestellten Bereich', () => {
    const wind = new Wind({ blowsTowardDegrees: 135, swingDegrees: 40, changeSeconds: 20, headwindFactor: 0.5 }, seededRandom(7));
    const base = (135 * Math.PI) / 180;
    let low = Infinity;
    let high = -Infinity;
    for (let i = 0; i < 20 * 60 * 30; i++) {
      wind.step(0.05);
      low = Math.min(low, wind.toward - base);
      high = Math.max(high, wind.toward - base);
    }
    const limit = (40 * Math.PI) / 180 + 0.001;
    expect(low).toBeGreaterThanOrEqual(-limit);
    expect(high).toBeLessThanOrEqual(limit);
    // Er hat sich auch wirklich bewegt.
    expect(high - low).toBeGreaterThan(0.3);
  });

  it('macht Schiffe mit Rückenwind schneller als gegen den Wind', () => {
    const config = testConfig();
    config.game.wind = { blowsTowardDegrees: -90, swingDegrees: 0, changeSeconds: 60, headwindFactor: 0.5 };
    const game = new Game(config);
    const withWind = game.join('Anna');
    const against = game.join('Ben');
    if (!withWind.ok || !against.ok) throw new Error('Anmeldung abgelehnt');
    Object.assign(withWind.player, { x: 300, y: 1100, heading: -Math.PI / 2 });
    Object.assign(against.player, { x: 1000, y: 200, heading: Math.PI / 2 });
    game.setInput(withWind.player.id, 0, 2);
    game.setInput(against.player.id, 0, 2);
    for (let i = 0; i < 4 * game.tickRate; i++) game.step();
    expect(withWind.player.speed).toBe(200);
    expect(against.player.speed).toBe(100);
    expect(game.wind.toward).toBeCloseTo(-Math.PI / 2);
  });
});
