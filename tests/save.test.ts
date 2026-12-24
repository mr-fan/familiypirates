import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Game } from '../server/src/game.ts';
import { loadSave, writeSave } from '../server/src/save.ts';
import { startServer } from '../server/src/server.ts';
import { projectRoot, testConfig } from './helpers.ts';

let dir: string;
let file: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'piraten-test-'));
  file = join(dir, 'unterordner', 'spielstand.json');
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function playedGame(): Game {
  const game = new Game(testConfig());
  const anna = game.join('Anna');
  const ben = game.join('Ben');
  if (!anna.ok || !ben.ok) throw new Error('Anmeldung abgelehnt');
  game.trade(anna.player.id, 'testhafen', 'holz', 'buy', 4);
  anna.player.heading = -Math.PI / 2;
  game.setInput(anna.player.id, 0, 2);
  for (let i = 0; i < 40; i++) game.step();
  return game;
}

describe('Speicherdatei', () => {
  it('meldet eine fehlende Datei', () => {
    expect(loadSave(file)).toEqual({ status: 'missing' });
  });

  it('schreibt und liest wieder dasselbe', () => {
    const data = playedGame().exportState();
    writeSave(file, data);
    expect(loadSave(file)).toEqual({ status: 'ok', data });
    expect(existsSync(`${file}.neu`)).toBe(false);
  });

  it('legt eine kaputte Datei zur Seite, statt sie zu überschreiben', () => {
    writeSave(file, {});
    writeFileSync(file, '{"players": [ das ist kein JSON', 'utf8');
    const result = loadSave(file);
    expect(result.status).toBe('broken');
    expect(existsSync(file)).toBe(false);
    const kept = readdirSync(join(dir, 'unterordner'));
    expect(kept).toHaveLength(1);
    expect(kept[0]).toContain('kaputt');
    expect(readFileSync(join(dir, 'unterordner', kept[0] ?? ''), 'utf8')).toContain('das ist kein JSON');
  });
});

describe('Spielstand im Spiel', () => {
  it('stellt Kapitäne mit Gold, Ladung und Position wieder her', () => {
    const before = playedGame();
    const saved = JSON.parse(JSON.stringify(before.exportState())) as unknown;

    const after = new Game(testConfig());
    expect(after.importState(saved)).toBe(2);
    expect(after.onlinePlayers()).toHaveLength(0);

    const old = before.onlinePlayers().find((p) => p.name === 'Anna');
    const back = after.join('Anna');
    expect(back.ok && back.resumed).toBe(true);
    if (!back.ok || !old) throw new Error('Anna fehlt');
    expect(back.player.id).toBe(old.id);
    expect(back.player.token).toBe(old.token);
    expect(back.player.gold).toBe(60);
    expect(back.player.cargo).toEqual({ holz: 4 });
    expect(back.player.x).toBeCloseTo(old.x, 1);
    expect(back.player.y).toBeCloseTo(old.y, 1);
    expect(back.player.speed).toBe(0);

    // Neue Kapitäne bekommen keine Nummer, die schon vergeben war.
    const neu = after.join('Papa');
    expect(neu.ok && neu.player.id).toBe(3);
  });

  it('berichtigt unsinnige Einträge und überspringt unbrauchbare', () => {
    const token = 'ab'.repeat(16);
    const game = new Game(testConfig());
    const count = game.importState({
      version: 1,
      nextId: 'viele',
      players: [
        // Mitten in der Insel, negatives Gold, unbekannte Ware, unbekanntes Schiff.
        { id: 7, name: 'Anna', token, look: 99, shipType: 'ufo', x: 640, y: 640, heading: 'x', gold: -50, cargo: { holz: 2.9, rum: 5, zucker: -1 } },
        { id: 7, name: 'Doppelte Nummer', token },
        { id: 8, name: 'anna', token },
        { id: 9, name: '   ', token },
        { id: 10, name: 'Ohne Kennzeichen' },
        { id: -1, name: 'Minus', token },
        null,
        'Quatsch',
      ],
    });
    expect(count).toBe(1);
    const anna = game.join('Anna');
    if (!anna.ok) throw new Error('Anna fehlt');
    expect(anna.player.gold).toBe(0);
    expect(anna.player.cargo).toEqual({ holz: 2 });
    expect(anna.player.shipType).toBe('test');
    expect(game.world.isLand(Math.floor(anna.player.x / 64), Math.floor(anna.player.y / 64))).toBe(false);
    const neu = game.join('Ben');
    expect(neu.ok && neu.player.id).toBe(8);
  });

  it('verkraftet völlig falsche Daten', () => {
    const game = new Game(testConfig());
    for (const junk of [null, 42, 'text', [], {}, { players: 'keine Liste' }]) {
      expect(game.importState(junk)).toBe(0);
    }
  });
});

describe('Server mit Speicherstand', () => {
  const options = () => ({
    config: testConfig(),
    clientDir: join(projectRoot, 'client', 'dist'),
    host: '127.0.0.1',
    port: 0,
    saveFile: file,
  });

  it('speichert beim Beenden und lädt beim nächsten Start', async () => {
    const first = await startServer(options());
    const anna = first.game.join('Anna');
    if (!anna.ok) throw new Error('Anmeldung abgelehnt');
    first.game.trade(anna.player.id, 'testhafen', 'zucker', 'buy', 2);
    await first.stop();
    expect(existsSync(file)).toBe(true);

    const second = await startServer(options());
    try {
      const back = second.game.join('Anna', anna.player.token);
      expect(back.ok && back.resumed).toBe(true);
      expect(back.ok && back.player.gold).toBe(40);
      expect(back.ok && back.player.cargo).toEqual({ zucker: 2 });
    } finally {
      await second.stop();
    }
  });

  it('startet auch mit kaputtem Spielstand', async () => {
    writeSave(file, {});
    writeFileSync(file, 'kaputt', 'utf8');
    const lines: string[] = [];
    const server = await startServer({ ...options(), log: (line) => lines.push(line) });
    try {
      expect(lines.join('\n')).toContain('nicht lesbar');
      expect(server.game.join('Anna').ok).toBe(true);
    } finally {
      await server.stop();
    }
  });

  it('schreibt nichts, solange sich nichts geändert hat', async () => {
    const server = await startServer(options());
    server.save();
    await server.stop();
    expect(existsSync(file)).toBe(false);
  });
});
