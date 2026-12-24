import { describe, expect, it } from 'vitest';
import { Game, type Player } from '../server/src/game.ts';
import { testConfig } from './helpers.ts';

function join(game: Game, name: string, token?: string): Player {
  const result = game.join(name, token);
  if (!result.ok) throw new Error(`Anmeldung abgelehnt: ${result.code}`);
  return result.player;
}

function run(game: Game, seconds: number): void {
  for (let i = 0; i < seconds * game.tickRate; i++) game.step();
}

describe('Anmeldung', () => {
  it('setzt drei Kapitäne auf verschiedene Startplätze', () => {
    const game = new Game(testConfig());
    const a = join(game, 'Anna');
    const b = join(game, 'Ben');
    const c = join(game, 'Papa');
    expect(new Set([a.id, b.id, c.id]).size).toBe(3);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(100);
    expect(Math.hypot(a.x - c.x, a.y - c.y)).toBeGreaterThan(100);
    expect(game.shipStates()).toHaveLength(3);
  });

  it('lässt nicht mehr Kapitäne hinein als eingestellt', () => {
    const game = new Game(testConfig({ maxPlayers: 2 }));
    join(game, 'Anna');
    join(game, 'Ben');
    expect(game.join('Papa')).toEqual({ ok: false, code: 'full' });
  });

  it('vergibt einen Namen nicht doppelt, solange der Kapitän spielt', () => {
    const game = new Game(testConfig());
    join(game, 'Anna');
    expect(game.join('ANNA')).toEqual({ ok: false, code: 'taken' });
    expect(game.join('anna', 'f'.repeat(32))).toEqual({ ok: false, code: 'taken' });
  });

  it('lehnt unbrauchbare Namen ab', () => {
    const game = new Game(testConfig());
    expect(game.join('   ')).toEqual({ ok: false, code: 'name' });
  });
});

describe('Aussteigen und Wiedereinsteigen', () => {
  it('nimmt das Schiff vom Meer und gibt es an derselben Stelle zurück', () => {
    const game = new Game(testConfig());
    const anna = join(game, 'Anna');
    join(game, 'Ben');
    game.setInput(anna.id, 1, 2);
    run(game, 3);
    const { x, y, heading } = anna;

    game.leave(anna.id);
    expect(game.shipStates().map((s) => s.id)).not.toContain(anna.id);
    run(game, 2);

    const back = game.join('Anna');
    expect(back.ok && back.resumed).toBe(true);
    expect(back.ok && back.player.id).toBe(anna.id);
    expect(anna.x).toBe(x);
    expect(anna.y).toBe(y);
    expect(anna.heading).toBe(heading);
    // Nach dem Einstieg liegt das Schiff still.
    expect(anna.speed).toBe(0);
    expect(anna.sails).toBe(0);
  });

  it('übergibt das Schiff mit Kennzeichen an ein neues Fenster', () => {
    const game = new Game(testConfig());
    const anna = join(game, 'Anna');
    const again = game.join('Anna', anna.token);
    expect(again).toMatchObject({ ok: true, resumed: true, wasOnline: true });
    expect(game.onlinePlayers()).toHaveLength(1);
  });

  it('macht den Platz eines ausgestiegenen Kapitäns frei', () => {
    const game = new Game(testConfig({ maxPlayers: 1 }));
    const anna = join(game, 'Anna');
    game.leave(anna.id);
    join(game, 'Ben');
    expect(game.join('Anna')).toEqual({ ok: false, code: 'full' });
  });

  it('übersteht unbekannte Nummern', () => {
    const game = new Game(testConfig());
    game.leave(999);
    game.setInput(999, 1, 2);
    game.step();
    expect(game.shipStates()).toEqual([]);
  });
});

describe('Segeln', () => {
  it('bleibt ohne Segel liegen', () => {
    const game = new Game(testConfig());
    const anna = join(game, 'Anna');
    const { x, y } = anna;
    run(game, 2);
    expect(anna.x).toBe(x);
    expect(anna.y).toBe(y);
  });

  it('beschleunigt mit vollen Segeln bis zur Höchstgeschwindigkeit', () => {
    const game = new Game(testConfig());
    const anna = join(game, 'Anna');
    anna.heading = -Math.PI / 2; // nach Norden, dort ist freies Wasser
    const startY = anna.y;
    game.setInput(anna.id, 0, 2);
    run(game, 1);
    expect(anna.speed).toBeCloseTo(100);
    run(game, 1);
    expect(anna.speed).toBe(200);
    expect(anna.y).toBeLessThan(startY - 100);
  });

  it('fährt mit halben Segeln halb so schnell und bremst beim Einholen', () => {
    const game = new Game(testConfig());
    const anna = join(game, 'Anna');
    anna.heading = -Math.PI / 2;
    game.setInput(anna.id, 0, 1);
    run(game, 3);
    expect(anna.speed).toBe(100);
    game.setInput(anna.id, 0, 0);
    run(game, 2);
    expect(anna.speed).toBe(0);
  });

  it('dreht mit dem Ruder, auch im Stand ein wenig', () => {
    const game = new Game(testConfig());
    const anna = join(game, 'Anna');
    const before = anna.heading;
    game.setInput(anna.id, 1, 0);
    run(game, 1);
    expect(anna.heading - before).toBeCloseTo(1.5 * 0.35);
  });

  it('fährt nicht durch eine Insel', () => {
    const game = new Game(testConfig());
    const anna = join(game, 'Anna');
    // Startplatz 1 liegt westlich der Insel, Kurs genau nach Osten.
    anna.heading = 0;
    game.setInput(anna.id, 0, 2);
    let maxX = 0;
    for (let i = 0; i < 20 * game.tickRate; i++) {
      game.step();
      maxX = Math.max(maxX, anna.x);
      const tx = Math.floor(anna.x / 64);
      const ty = Math.floor(anna.y / 64);
      expect(game.world.isLand(tx, ty)).toBe(false);
    }
    // Die Insel beginnt bei x = 512, das Schiff ist 30 breit.
    expect(maxX).toBeLessThanOrEqual(512 - 30 + 0.001);
    expect(anna.speed).toBeLessThan(20);
  });

  it('gleitet schräg an der Küste entlang und kommt vorbei', () => {
    const game = new Game(testConfig());
    const anna = join(game, 'Anna');
    anna.heading = 0.5; // schräg nach Südosten auf die Insel zu
    game.setInput(anna.id, 0, 2);
    run(game, 25);
    expect(anna.x).toBeGreaterThan(768);
  });

  it('bleibt auf der Karte', () => {
    const game = new Game(testConfig());
    const anna = join(game, 'Anna');
    anna.heading = Math.PI; // nach Westen zum Kartenrand
    game.setInput(anna.id, 0, 2);
    run(game, 10);
    expect(anna.x).toBe(30);
  });

  it('rundet die Meldungen an die Clients', () => {
    const game = new Game(testConfig());
    const anna = join(game, 'Anna');
    game.setInput(anna.id, 1, 2);
    run(game, 1);
    const [state] = game.shipStates();
    expect(state).toBeDefined();
    expect(Number.isInteger((state?.x ?? 0.5) * 10)).toBe(true);
    expect(state?.s).toBe(2);
  });
});
