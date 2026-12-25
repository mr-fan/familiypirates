import { describe, expect, it } from 'vitest';
import { Game } from '../server/src/game.ts';
import { Nav } from '../server/src/nav.ts';
import { World } from '../server/src/world.ts';
import { realConfig, seededRandom, testConfig } from './helpers.ts';

describe('Wegsuche', () => {
  it('führt um die Insel herum, nicht hindurch', () => {
    const world = new World(testConfig().world);
    const nav = new Nav(world);
    const from = { x: 300, y: 640 };
    const to = { x: 1000, y: 640 };
    const path = nav.findPath(from, to);
    expect(path).not.toBeNull();
    expect(path?.at(-1)).toEqual(to);
    let previous = from;
    for (const point of path ?? []) {
      expect(world.isLandAt(point.x, point.y)).toBe(false);
      expect(nav.clearLine(previous, point)).toBe(true);
      previous = point;
    }
    expect(nav.clearLine(from, to)).toBe(false);
  });

  it('findet keinen Weg an Land', () => {
    const nav = new Nav(new World(testConfig().world));
    expect(nav.findPath({ x: 300, y: 640 }, { x: 640, y: 640 })).toBeNull();
  });

  it('verbindet alle Häfen der echten Karte', () => {
    const game = new Game(realConfig(), seededRandom(1));
    for (const a of game.ports) {
      for (const b of game.ports) {
        if (a === b) continue;
        const path = game.nav.findPath(a.dock, b.dock);
        expect(path, `${a.name} nach ${b.name}`).not.toBeNull();
        for (const point of path ?? []) expect(game.world.isLandAt(point.x, point.y)).toBe(false);
      }
    }
  });

  it('wählt offenes Wasser als Zufallsziel', () => {
    const game = new Game(realConfig(), seededRandom(3));
    for (let i = 0; i < 50; i++) {
      const point = game.nav.randomOpenWater(game.random);
      expect(point).not.toBeNull();
      if (point) expect(game.world.isLandAt(point.x, point.y)).toBe(false);
    }
  });
});

describe('Computerschiffe auf der echten Karte', () => {
  it('fahren zehn Minuten, ohne an Land zu geraten oder festzustecken', () => {
    const game = new Game(realConfig(), seededRandom(11));
    const moved = new Map<number, number>();
    const last = new Map<number, { x: number; y: number }>();
    let rosterChanges = 0;
    let sunk = 0;
    let arrivals = 0;
    const waiting = new Set<number>();

    for (let i = 0; i < 10 * 60 * game.tickRate; i++) {
      game.step();
      for (const event of game.drainEvents()) {
        if (event.type === 'roster') rosterChanges++;
        if (event.type === 'fx' && event.kind === 'sunk') sunk++;
      }
      for (const npc of game.npcs.list) {
        if (!npc.alive) {
          last.delete(npc.id);
          continue;
        }
        expect(game.world.isLandAt(npc.x, npc.y)).toBe(false);
        const before = last.get(npc.id);
        if (before) moved.set(npc.id, (moved.get(npc.id) ?? 0) + Math.hypot(npc.x - before.x, npc.y - before.y));
        last.set(npc.id, { x: npc.x, y: npc.y });
        if (npc.kind === 'merchant') {
          const inPort = npc.wait > 0 && game.inBasin(npc);
          if (inPort && !waiting.has(npc.id)) arrivals++;
          if (inPort) waiting.add(npc.id);
          else waiting.delete(npc.id);
        }
      }
    }

    const kinds = game.npcs.list.map((n) => n.kind);
    expect(kinds.filter((k) => k === 'merchant')).toHaveLength(12);
    expect(kinds.filter((k) => k === 'pirate')).toHaveLength(8);
    // Eine Patrouille je Hafen, benannt nach der Nation: sechs spanische Häfen, drei englische, zwei französische, ein holländischer.
    const patrols = game.npcs.list.filter((n) => n.kind === 'patrol').map((n) => n.name);
    expect(patrols).toHaveLength(game.ports.length);
    expect(['England', 'Frankreich', 'Holland', 'Spanien'].map((nation) => patrols.filter((name) => name === `Patrouille ${nation}`).length)).toEqual([3, 2, 1, 6]);
    // Alle sind unterwegs gewesen, Handelsschiffe haben Häfen erreicht.
    for (const npc of game.npcs.list) expect(moved.get(npc.id) ?? 0, npc.name).toBeGreaterThan(5000);
    expect(arrivals).toBeGreaterThan(20);
    // Die Schiffsliste ändert sich nur beim Erscheinen und Versenken. Viel mehr
    // Änderungen hieße: Schiffe stecken fest und werden neu eingesetzt.
    expect(rosterChanges).toBeLessThanOrEqual(game.npcs.list.length + 2 * sunk + 4);
    // Ohne Spieler wird niemand gesucht, Handelsschiffe bleiben unbehelligt.
    for (const npc of game.npcs.list) if (npc.kind === 'merchant') expect(npc.hp).toBe(48);
  });

  it('greifen als Piraten einen Spieler auf offener See an, im Hafen aber nicht', () => {
    const game = new Game(realConfig(), seededRandom(5));
    const anna = game.join('Anna');
    if (!anna.ok) throw new Error('Anmeldung abgelehnt');
    const player = anna.player;
    // Neue Kapitäne starten im Hafenbecken von Port Royal: dort passiert nichts.
    expect(game.inBasin(player)).toBe(true);
    for (let i = 0; i < 5 * 60 * game.tickRate; i++) game.step();
    expect(player.hp).toBe(100);

    // Mitten in der Windward-Passage sieht es anders aus.
    Object.assign(player, { x: 7108, y: 3960 });
    let hits = 0;
    for (let i = 0; i < 6 * 60 * game.tickRate && hits === 0; i++) {
      game.step();
      if (player.hp < 100 || player.sunkFor > 0) hits++;
      game.drainEvents();
    }
    expect(hits).toBeGreaterThan(0);
  });

  it('jagen als Patrouille nur den, dessen Angriff sie gesehen haben', () => {
    const game = new Game(realConfig(), seededRandom(9));
    for (let i = 0; i < 2 * game.tickRate * 5; i++) game.step();
    const anna = game.join('Anna');
    if (!anna.ok) throw new Error('Anmeldung abgelehnt');
    const player = anna.player;
    const patrol = game.npcs.list.find((n) => n.name === 'Patrouille England');
    if (!patrol) throw new Error('Patrouille fehlt');
    // Spieler dicht bei der Patrouille, beide weit weg von Piraten gedacht:
    // Entscheidend ist nur, ob die Patrouille ihm nachsetzt.
    const place = (): void => {
      Object.assign(player, { x: 6208, y: 5160, speed: 0, hp: 100, protectedFor: 0 });
      Object.assign(patrol, { x: 6208, y: 4910, heading: 0, speed: 0, path: [], wait: 0, reloadLeft: 0, reloadRight: 0, alive: true });
    };

    place();
    for (let i = 0; i < 12 * game.tickRate; i++) game.step();
    const damageInnocent = 100 - player.hp;

    place();
    patrol.grudges.set(player.id, 60);
    for (let i = 0; i < 12 * game.tickRate; i++) game.step();
    expect(damageInnocent).toBe(0);
    expect(player.hp < 100 || player.sunkFor > 0).toBe(true);
  });
});
