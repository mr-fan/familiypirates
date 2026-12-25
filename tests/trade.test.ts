import { describe, expect, it } from 'vitest';
import { Game, type Player } from '../server/src/game.ts';
import { ConfigError } from '../server/src/config.ts';
import { realConfig, testConfig } from './helpers.ts';

/** Anna startet auf Startplatz 1 und liegt damit im Becken des Testhafens. */
function setup(): { game: Game; anna: Player } {
  const game = new Game(testConfig());
  const result = game.join('Anna');
  if (!result.ok) throw new Error('Anmeldung abgelehnt');
  return { game, anna: result.player };
}

describe('Handel', () => {
  it('gibt neuen Kapitänen Startgold und einen leeren Laderaum', () => {
    const { game, anna } = setup();
    expect(game.youState(anna)).toMatchObject({ gold: 100, cargo: {}, capacity: 10, wanted: false });
  });

  it('kauft Waren gegen Gold', () => {
    const { game, anna } = setup();
    expect(game.trade(anna.id, 'testhafen', 'holz', 'buy', 3)).toEqual({ ok: true, amount: 3, gold: -30 });
    expect(anna.gold).toBe(70);
    expect(anna.cargo).toEqual({ holz: 3 });
  });

  it('verkauft Waren zum Verkaufspreis des Hafens', () => {
    const { game, anna } = setup();
    game.trade(anna.id, 'testhafen', 'holz', 'buy', 3);
    expect(game.trade(anna.id, 'testhafen', 'holz', 'sell', 2)).toEqual({ ok: true, amount: 2, gold: 16 });
    expect(anna.gold).toBe(86);
    expect(anna.cargo).toEqual({ holz: 1 });
    game.trade(anna.id, 'testhafen', 'holz', 'sell', 1);
    expect(anna.cargo).toEqual({});
  });

  it('kauft nur so viel, wie Gold und Laderaum hergeben', () => {
    const { game, anna } = setup();
    // 100 Gold reichen für 3 Zucker zu je 30.
    expect(game.trade(anna.id, 'testhafen', 'zucker', 'buy', 99)).toMatchObject({ ok: true, amount: 3 });
    expect(anna.gold).toBe(10);
    // Im Laderaum (10) sind noch 7 Plätze frei, das Gold reicht aber nur für 1 Holz.
    expect(game.trade(anna.id, 'testhafen', 'holz', 'buy', 99)).toMatchObject({ ok: true, amount: 1 });
    expect(anna.gold).toBe(0);
    expect(game.trade(anna.id, 'testhafen', 'holz', 'buy', 1)).toEqual({ ok: false, problem: 'gold' });
  });

  it('füllt den Laderaum nie über die Grenze', () => {
    const { game, anna } = setup();
    anna.gold = 10_000;
    expect(game.trade(anna.id, 'testhafen', 'holz', 'buy', 99)).toMatchObject({ ok: true, amount: 10 });
    expect(game.cargoUsed(anna)).toBe(10);
    expect(game.trade(anna.id, 'testhafen', 'zucker', 'buy', 1)).toEqual({ ok: false, problem: 'space' });
  });

  it('verkauft höchstens, was an Bord ist', () => {
    const { game, anna } = setup();
    game.trade(anna.id, 'testhafen', 'holz', 'buy', 2);
    expect(game.trade(anna.id, 'testhafen', 'holz', 'sell', 50)).toMatchObject({ ok: true, amount: 2 });
    expect(game.trade(anna.id, 'testhafen', 'holz', 'sell', 1)).toEqual({ ok: false, problem: 'nothing' });
    expect(game.trade(anna.id, 'testhafen', 'zucker', 'sell', 1)).toEqual({ ok: false, problem: 'nothing' });
  });

  it('handelt nur im Hafenbecken', () => {
    const { game, anna } = setup();
    anna.x += 151; // Reichweite der Testkarte: 150
    expect(game.trade(anna.id, 'testhafen', 'holz', 'buy', 1)).toEqual({ ok: false, problem: 'range' });
    expect(anna.gold).toBe(100);
    anna.x -= 2;
    expect(game.trade(anna.id, 'testhafen', 'holz', 'buy', 1).ok).toBe(true);
  });

  it('lehnt unbekannte Häfen, Waren und Mengen ab', () => {
    const { game, anna } = setup();
    expect(game.trade(anna.id, 'nirgendwo', 'holz', 'buy', 1)).toEqual({ ok: false, problem: 'port' });
    expect(game.trade(anna.id, 'testhafen', 'gold', 'buy', 1)).toEqual({ ok: false, problem: 'good' });
    expect(game.trade(anna.id, 'testhafen', 'constructor', 'buy', 1)).toEqual({ ok: false, problem: 'good' });
    expect(game.trade(anna.id, 'testhafen', 'holz', 'buy', 0)).toEqual({ ok: false, problem: 'nothing' });
    expect(game.trade(anna.id, 'testhafen', 'holz', 'buy', -5)).toEqual({ ok: false, problem: 'nothing' });
    expect(game.trade(anna.id, 'testhafen', 'holz', 'buy', 1.5)).toEqual({ ok: false, problem: 'nothing' });
    expect(game.trade(999, 'testhafen', 'holz', 'buy', 1)).toEqual({ ok: false, problem: 'offline' });
    expect(anna.gold).toBe(100);
    expect(anna.cargo).toEqual({});
  });

  it('lässt abgemeldete Kapitäne nicht handeln', () => {
    const { game, anna } = setup();
    game.leave(anna.id);
    expect(game.trade(anna.id, 'testhafen', 'holz', 'buy', 1)).toEqual({ ok: false, problem: 'offline' });
  });

  it('macht im selben Hafen nie Gewinn', () => {
    const { game, anna } = setup();
    for (let i = 0; i < 20; i++) {
      game.trade(anna.id, 'testhafen', 'zucker', 'buy', 99);
      game.trade(anna.id, 'testhafen', 'zucker', 'sell', 99);
    }
    expect(anna.gold).toBeLessThan(100);
    expect(anna.gold).toBeGreaterThanOrEqual(0);
  });
});

describe('Häfen in den Spieldaten', () => {
  it('lädt die echten Häfen und Waren', () => {
    const game = new Game(realConfig());
    expect(game.ports).toHaveLength(12);
    // Jede der vier Nationen hat mindestens einen Hafen.
    expect([...new Set(game.ports.map((port) => port.flag))].sort()).toEqual(['england', 'frankreich', 'holland', 'spanien']);
    expect(game.goods.length).toBeGreaterThanOrEqual(3);
    for (const port of game.ports) {
      for (const [good, price] of Object.entries(port.prices)) {
        expect(game.goods.map((g) => g.id)).toContain(good);
        expect(price.sell).toBeLessThanOrEqual(price.buy);
      }
    }
  });

  it('bietet zwischen den echten Häfen lohnende Fahrten', () => {
    const game = new Game(realConfig());
    for (const good of game.goods) {
      const cheapest = Math.min(...game.ports.map((p) => p.prices[good.id]?.buy ?? Infinity));
      const best = Math.max(...game.ports.map((p) => p.prices[good.id]?.sell ?? 0));
      expect(best).toBeGreaterThan(cheapest);
    }
  });

  it('lehnt eine Festung im Wasser ab', () => {
    const config = testConfig();
    config.ports.testhafen!.fort = [2, 2];
    expect(() => new Game(config)).toThrow(ConfigError);
  });

  it('lehnt ein Hafenbecken an Land ab', () => {
    const config = testConfig();
    config.ports.testhafen!.dock = [9.5, 9.5];
    expect(() => new Game(config)).toThrow(ConfigError);
  });
});
