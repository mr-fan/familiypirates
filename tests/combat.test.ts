import { describe, expect, it } from 'vitest';
import { Game, type GameEvent, type Player } from '../server/src/game.ts';
import type { Config } from '../server/src/config.ts';
import { seededRandom, testConfig } from './helpers.ts';

// Auf der Testkarte liegt die Insel bei 512 bis 768 und das Hafenbecken um
// (224, 672). Diese Plätze liegen im freien Wasser südlich davon.
const OPEN = { x: 300, y: 1050 };

function join(game: Game, name: string, x: number, y: number, heading = 0): Player {
  const result = game.join(name);
  if (!result.ok) throw new Error(`Anmeldung abgelehnt: ${result.code}`);
  Object.assign(result.player, { x, y, heading });
  return result.player;
}

function run(game: Game, seconds: number): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds * game.tickRate); i++) {
    game.step();
    events.push(...game.drainEvents());
  }
  return events;
}

function pvpConfig(change: (config: Config) => void = () => {}): Config {
  const config = testConfig({ pvp: true });
  change(config);
  return config;
}

describe('Feuern', () => {
  it('schießt eine Breitseite mit so vielen Kugeln, wie das Schiff Kanonen hat', () => {
    const game = new Game(testConfig());
    const anna = join(game, 'Anna', OPEN.x, OPEN.y);
    expect(game.firePlayer(anna.id, 'left')).toBe(true);
    expect(game.ballStates()).toHaveLength(3);
    // Kurs Osten, links davon ist Norden: Die Kugeln fliegen nach oben.
    run(game, 0.2);
    for (const ball of game.ballStates()) expect(ball.y).toBeLessThan(OPEN.y - 80);
    expect(game.drainEvents()).toEqual([]);
  });

  it('muss nachladen, jede Seite für sich', () => {
    const game = new Game(testConfig());
    const anna = join(game, 'Anna', OPEN.x, OPEN.y);
    expect(game.firePlayer(anna.id, 'left')).toBe(true);
    expect(game.drainEvents()).toContainEqual({ type: 'fired', playerId: anna.id, side: 'left', reloadMs: 2000 });
    expect(game.firePlayer(anna.id, 'left')).toBe(false);
    expect(game.firePlayer(anna.id, 'right')).toBe(true);
    run(game, 1.9);
    expect(game.firePlayer(anna.id, 'both')).toBe(false);
    run(game, 0.2);
    expect(game.firePlayer(anna.id, 'both')).toBe(true);
    expect(game.ballStates()).toHaveLength(6);
  });

  it('feuert nicht aus dem Hafenbecken und nicht für Unbekannte', () => {
    const game = new Game(testConfig());
    const anna = join(game, 'Anna', 224, 672);
    expect(game.firePlayer(anna.id, 'both')).toBe(false);
    expect(game.firePlayer(999, 'left')).toBe(false);
    game.leave(anna.id);
    anna.x = OPEN.x;
    anna.y = OPEN.y;
    expect(game.firePlayer(anna.id, 'left')).toBe(false);
  });
});

describe('Treffer', () => {
  it('beschädigt ein Schiff in Reichweite', () => {
    const game = new Game(pvpConfig());
    const anna = join(game, 'Anna', OPEN.x, OPEN.y);
    const ben = join(game, 'Ben', OPEN.x, OPEN.y - 150);
    game.firePlayer(anna.id, 'left');
    const events = run(game, 1);
    expect(ben.hp).toBe(70);
    expect(anna.hp).toBe(100);
    expect(events.filter((e) => e.type === 'fx' && e.kind === 'hit')).toHaveLength(3);
    expect(game.ballStates()).toEqual([]);
    expect(game.shipStates().find((s) => s.id === ben.id)?.hp).toBe(70);
  });

  it('lässt Spieler einander in Ruhe, wenn Kampf unter Spielern aus ist', () => {
    const game = new Game(testConfig());
    const anna = join(game, 'Anna', OPEN.x, OPEN.y);
    const ben = join(game, 'Ben', OPEN.x, OPEN.y - 150);
    game.firePlayer(anna.id, 'left');
    const events = run(game, 1.5);
    expect(ben.hp).toBe(100);
    // Die Kugeln fliegen durch und fallen am Ende ihrer Reichweite ins Wasser.
    expect(events.filter((e) => e.type === 'fx' && e.kind === 'splash')).toHaveLength(3);
  });

  it('reicht nur so weit wie eingestellt', () => {
    const game = new Game(pvpConfig());
    const anna = join(game, 'Anna', OPEN.x + 400, OPEN.y, Math.PI / 2);
    // Kurs Süden, rechts davon ist Westen. Ben liegt 450 entfernt, die Reichweite ist 400.
    const ben = join(game, 'Ben', OPEN.x - 50, OPEN.y);
    game.firePlayer(anna.id, 'right');
    run(game, 1.5);
    expect(ben.hp).toBe(100);
  });

  it('prallt an Land ab', () => {
    const game = new Game(pvpConfig());
    // Südlich der Insel, Kurs Osten: Die linke Breitseite zeigt auf die Insel.
    const anna = join(game, 'Anna', 640, 900);
    const ben = join(game, 'Ben', 640, 400);
    game.firePlayer(anna.id, 'left');
    const events = run(game, 1.5);
    expect(events.filter((e) => e.type === 'fx' && e.kind === 'land')).toHaveLength(3);
    expect(ben.hp).toBe(100);
  });

  it('schont Schiffe im Hafenbecken', () => {
    const game = new Game(pvpConfig());
    const ben = join(game, 'Ben', 224, 672);
    const anna = join(game, 'Anna', 224, 672 + 250);
    game.firePlayer(anna.id, 'left');
    run(game, 1.5);
    expect(ben.hp).toBe(100);
  });

  it('schont frisch gestartete Schiffe, bis sie selbst schießen', () => {
    const game = new Game(pvpConfig((c) => (c.game.combat.protectSeconds = 60)));
    const anna = join(game, 'Anna', OPEN.x, OPEN.y);
    const ben = join(game, 'Ben', OPEN.x, OPEN.y - 150);
    expect(game.shipStates().find((s) => s.id === ben.id)?.p).toBe(1);
    game.firePlayer(anna.id, 'left');
    run(game, 1);
    expect(ben.hp).toBe(100);
    expect(anna.protectedFor).toBe(0);

    // Ben schießt zurück und ist danach selbst nicht mehr geschützt.
    game.firePlayer(ben.id, 'right');
    run(game, 2.5);
    expect(anna.hp).toBe(70);
    game.firePlayer(anna.id, 'left');
    run(game, 1);
    expect(ben.hp).toBe(70);
    expect(game.shipStates().find((s) => s.id === ben.id)?.p).toBeUndefined();
  });
});

describe('Versenkt werden', () => {
  function sinkBen(): { game: Game; anna: Player; ben: Player; events: GameEvent[] } {
    const game = new Game(pvpConfig());
    const anna = join(game, 'Anna', OPEN.x, OPEN.y);
    const ben = join(game, 'Ben', OPEN.x, OPEN.y - 150);
    ben.hp = 25;
    ben.gold = 77;
    ben.cargo = { holz: 5, zucker: 1 };
    game.firePlayer(anna.id, 'left');
    return { game, anna, ben, events: run(game, 0.5) };
  }

  it('kostet die halbe Ladung, aber kein Gold', () => {
    const { game, anna, ben, events } = sinkBen();
    expect(ben.sunkFor).toBeGreaterThan(0);
    expect(ben.gold).toBe(77);
    expect(ben.cargo).toEqual({ holz: 2 });
    expect(game.shipStates().map((s) => s.id)).toEqual([anna.id]);
    expect(events).toContainEqual(expect.objectContaining({ type: 'fx', kind: 'sunk', id: ben.id }));
    const toast = events.find((e) => e.type === 'toast' && e.playerId === ben.id);
    expect(toast?.type === 'toast' && toast.text).toContain('3 Holz');
    // Bei Kampf unter Spielern bekommt der Sieger die verlorene Ladung.
    expect(anna.cargo).toEqual({ holz: 3, zucker: 1 });
  });

  it('zählt nur einmal, auch wenn mehrere Kugeln gleichzeitig treffen', () => {
    const game = new Game(pvpConfig());
    const anna = join(game, 'Anna', OPEN.x, OPEN.y);
    const ben = join(game, 'Ben', OPEN.x, OPEN.y - 150);
    // Schon die erste der drei Kugeln versenkt Ben.
    ben.hp = 5;
    ben.cargo = { holz: 8 };
    game.firePlayer(anna.id, 'left');
    const events = run(game, 0.5);
    expect(ben.cargo).toEqual({ holz: 4 });
    expect(events.filter((e) => e.type === 'fx' && e.kind === 'sunk')).toHaveLength(1);
    expect(events.filter((e) => e.type === 'toast' && e.playerId === ben.id)).toHaveLength(1);
  });

  it('bringt das Schiff repariert in den nächsten Hafen zurück', () => {
    const { game, ben } = sinkBen();
    const events = run(game, 2.1);
    expect(ben.sunkFor).toBe(0);
    expect(ben.hp).toBe(100);
    expect(Math.hypot(ben.x - 224, ben.y - 672)).toBeLessThan(5);
    expect(game.shipStates().map((s) => s.id)).toContain(ben.id);
    const toast = events.find((e) => e.type === 'toast' && e.playerId === ben.id);
    expect(toast?.type === 'toast' && toast.text).toContain('Testhafen');
  });

  it('lässt versenkte Schiffe weder feuern noch handeln', () => {
    const { game, ben } = sinkBen();
    expect(game.firePlayer(ben.id, 'both')).toBe(false);
    expect(game.trade(ben.id, 'testhafen', 'holz', 'sell', 1)).toEqual({ ok: false, problem: 'offline' });
  });
});

describe('Reparatur', () => {
  it('flickt den Rumpf im Hafenbecken, auf See nicht', () => {
    const game = new Game(testConfig());
    const anna = join(game, 'Anna', OPEN.x, OPEN.y);
    anna.hp = 40;
    run(game, 2);
    expect(anna.hp).toBe(40);
    anna.x = 224;
    anna.y = 672;
    run(game, 2);
    expect(anna.hp).toBeCloseTo(80);
    run(game, 5);
    expect(anna.hp).toBe(100);
  });
});

describe('Computerschiffe versenken', () => {
  const EAST = 1000;

  function withMerchant(gold: number): { game: Game; anna: Player; ben: Player } {
    const config = testConfig();
    config.ships.kahn = { ...config.ships.test!, hull: 30, cannons: 0 };
    config.npcs = {
      kahn: {
        name: 'Kahn',
        behavior: 'merchant',
        ship: 'kahn',
        count: 1,
        sightRange: 0,
        respawnSeconds: 30,
        lootGold: [gold, gold],
        lootCargo: [2, 2],
      },
    };
    const game = new Game(config, seededRandom(4));
    run(game, 1); // der Kahn erscheint
    // Östlich der Insel, weit weg vom Hafenbecken (dort darf niemand feuern).
    const anna = join(game, 'Anna', EAST, OPEN.y);
    const ben = join(game, 'Ben', EAST, OPEN.y - 300, Math.PI);
    return { game, anna, ben };
  }

  /** Hält den Kahn zwischen Anna (südlich) und Ben (nördlich) fest. */
  function hold(game: Game): void {
    const kahn = game.npcs.list[0];
    if (kahn) Object.assign(kahn, { x: EAST, y: OPEN.y - 150, speed: 0, sails: 0, wait: 99 });
  }

  it('teilt die Beute gleichmäßig unter allen, die getroffen haben', () => {
    const { game, anna, ben } = withMerchant(11);
    const kahn = game.npcs.list[0];
    expect(kahn?.alive).toBe(true);
    hold(game);
    game.firePlayer(anna.id, 'left'); // 3 Treffer: 30 Rumpf weg wären zu viel, darum ...
    kahn!.hp = 60; // ... hält der Kahn hier zwei Breitseiten aus.
    run(game, 0.5);
    expect(kahn?.hp).toBe(30);
    hold(game);
    game.firePlayer(ben.id, 'left'); // Ben schaut nach Westen, links von ihm ist Süden
    const events = run(game, 0.5);

    expect(kahn?.alive).toBe(false);
    // 11 Gold für zwei: je 5. Der Rest wandert in die Kasse der Pirateninsel.
    expect(anna.gold).toBe(105);
    expect(ben.gold).toBe(105);
    expect(game.economy.islandInfo()?.contributions).toEqual([{ name: 'Beutekasse', gold: 1, goods: {} }]);
    expect(game.cargoUsed(anna) + game.cargoUsed(ben)).toBe(2);
    expect(events.filter((e) => e.type === 'toast' && e.text.includes('geteilt'))).toHaveLength(2);
    expect(events).toContainEqual({ type: 'roster' });
    expect(game.shipInfos().some((s) => s.kind === 'merchant')).toBe(false);
  });

  it('gibt die Beute nur einmal, auch wenn mehrere Kugeln gleichzeitig treffen', () => {
    const { game, anna } = withMerchant(10);
    hold(game);
    game.npcs.list[0]!.hp = 5;
    game.firePlayer(anna.id, 'left');
    const events = run(game, 0.5);
    expect(anna.gold).toBe(110);
    expect(events.filter((e) => e.type === 'toast' && e.text.includes('versenkt'))).toHaveLength(1);
  });

  it('bleibt ohne Folgen, wenn keine Patrouille den Angriff sieht', () => {
    const { game, anna } = withMerchant(10);
    hold(game);
    game.npcs.list[0]!.hp = 60;
    game.firePlayer(anna.id, 'left');
    const events = run(game, 0.5);
    expect(game.npcs.list[0]?.hp).toBe(30);
    expect(game.youState(anna).wanted).toBe(false);
    expect(events.some((e) => e.type === 'toast')).toBe(false);
  });

  it('wehrt sich als Handelsschiff nur eine Weile gegen den Angreifer', () => {
    const { game, anna, ben } = withMerchant(10);
    const kahn = game.npcs.list[0]!;
    hold(game);
    kahn.hp = 60;
    expect(kahn.grudges.size).toBe(0);
    game.firePlayer(anna.id, 'left');
    run(game, 0.5);
    expect([...kahn.grudges.keys()]).toEqual([anna.id]);
    expect(kahn.grudges.has(ben.id)).toBe(false);
    // Nach 20 Sekunden (Testwert) ist der Ärger verflogen.
    hold(game);
    run(game, 20);
    expect(kahn.grudges.size).toBe(0);
  });

  it('lässt nach einer Weile ein neues Schiff erscheinen', () => {
    const { game, anna } = withMerchant(10);
    hold(game);
    game.firePlayer(anna.id, 'left');
    run(game, 0.5);
    expect(game.npcs.list[0]?.alive).toBe(false);
    run(game, 31);
    expect(game.npcs.list[0]?.alive).toBe(true);
    expect(game.npcs.list[0]?.hp).toBe(30);
  });
});

describe('Patrouillen und Handelsschiffe', () => {
  const EAST = 1000;

  /** Ein bewaffnetes Handelsschiff und eine Patrouille, beide vom Test hingestellt. */
  function scene(): { game: Game; anna: Player; merchant: Game['npcs']['list'][number]; patrol: Game['npcs']['list'][number] } {
    const config = testConfig();
    config.ships.wache = { ...config.ships.test!, cannons: 0 };
    config.npcs = {
      frachter: { name: 'Frachter', behavior: 'merchant', ship: 'test', count: 1, sightRange: 0, respawnSeconds: 30, lootGold: [0, 0], lootCargo: [0, 0] },
      wache: { name: 'Wache', behavior: 'patrol', ship: 'wache', count: 1, sightRange: 400, respawnSeconds: 30, lootGold: [0, 0], lootCargo: [0, 0] },
    };
    const game = new Game(config, seededRandom(2));
    run(game, 2);
    const anna = join(game, 'Anna', EAST, OPEN.y);
    const merchant = game.npcs.list.find((n) => n.kind === 'merchant');
    const patrol = game.npcs.list.find((n) => n.kind === 'patrol');
    if (!merchant || !patrol) throw new Error('Computerschiffe fehlen');
    return { game, anna, merchant, patrol };
  }

  /** Das Handelsschiff liegt still nördlich von Anna, seine rechte Breitseite zeigt auf sie. */
  function park(merchant: Game['npcs']['list'][number], patrol: Game['npcs']['list'][number], patrolX: number): void {
    Object.assign(merchant, { x: EAST, y: OPEN.y - 150, heading: 0, speed: 0, sails: 0, wait: 99, path: [] });
    Object.assign(patrol, { x: patrolX, y: 150, heading: 0, speed: 0, sails: 0, wait: 99, path: [] });
  }

  it('lassen friedliche Kapitäne in Ruhe', () => {
    const { game, anna, merchant, patrol } = scene();
    for (let i = 0; i < 10; i++) {
      park(merchant, patrol, EAST);
      run(game, 1);
    }
    expect(anna.hp).toBe(100);
    expect(game.ballStates()).toEqual([]);
    expect(game.youState(anna).wanted).toBe(false);
  });

  it('schießen als Handelsschiff zurück, wenn sie getroffen werden', () => {
    const { game, anna, merchant, patrol } = scene();
    park(merchant, patrol, 200); // die Patrouille ist weit weg
    game.firePlayer(anna.id, 'left');
    run(game, 1.5);
    expect(merchant.hp).toBe(70);
    expect(anna.hp).toBeLessThan(100);
    expect(game.youState(anna).wanted).toBe(false);
  });

  it('machen den Angreifer zum Gesuchten, wenn eine Patrouille zusieht', () => {
    const { game, anna, merchant, patrol } = scene();
    // Die Patrouille liegt 350 vom Handelsschiff entfernt, ihre Sichtweite ist 400.
    Object.assign(patrol, { x: EAST, y: OPEN.y - 500, heading: 0, speed: 0, sails: 0, wait: 99, path: [] });
    Object.assign(merchant, { x: EAST, y: OPEN.y - 150, heading: 0, speed: 0, sails: 0, wait: 99, path: [] });
    game.firePlayer(anna.id, 'left');
    const events = run(game, 0.5);
    expect(patrol.grudges.has(anna.id)).toBe(true);
    expect(game.youState(anna).wanted).toBe(true);
    expect(events.some((e) => e.type === 'toast' && e.playerId === anna.id && e.text.includes('gesucht'))).toBe(true);
    expect(events).toContainEqual({ type: 'you', playerId: anna.id });

    // Nach 30 Sekunden (Testwert) gibt die Patrouille auf.
    Object.assign(anna, { x: 100, y: 1200 });
    const later = run(game, 31);
    expect(game.youState(anna).wanted).toBe(false);
    expect(later.some((e) => e.type === 'toast' && e.text.includes('aus den Augen'))).toBe(true);
  });

  it('vergessen alles, sobald der Gesuchte versenkt wurde', () => {
    const { game, anna, merchant, patrol } = scene();
    merchant.grudges.set(anna.id, 99);
    patrol.grudges.set(anna.id, 99);
    run(game, 0.1);
    expect(game.youState(anna).wanted).toBe(true);
    game.npcs.forgive(anna.id);
    run(game, 0.1);
    expect(game.youState(anna).wanted).toBe(false);
    expect(merchant.grudges.size).toBe(0);
  });
});

describe('Rumpf im Spielstand', () => {
  it('merkt sich den Schaden und macht alte Spielstände heil', () => {
    const game = new Game(testConfig());
    const anna = join(game, 'Anna', OPEN.x, OPEN.y);
    anna.hp = 41.3;
    const saved = JSON.parse(JSON.stringify(game.exportState())) as { players: Record<string, unknown>[] };
    expect(saved.players[0]?.hp).toBe(42);

    const loaded = new Game(testConfig());
    loaded.importState(saved);
    expect(loaded.join('Anna').ok && loaded.getPlayer(anna.id)?.hp).toBe(42);

    delete saved.players[0]?.hp;
    const old = new Game(testConfig());
    old.importState(saved);
    expect(old.getPlayer(anna.id)?.hp).toBe(100);
  });
});
