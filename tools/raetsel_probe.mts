// Zum Ausprobieren der Rätsel am Schatzort, ohne vorher eine Karte zu suchen.
// Startet einen zweiten Server auf Port 3001 mit einem eigenen, leeren Spielstand. Der richtige bleibt unberührt.
//
//   npm run probe                      zeigt alle Orte
//   npm run probe -- maya_tempel       der Kapitän "Probe" liegt mit der ganzen Karte vor dem Maya-Tempel
//   npm run probe -- hoehle schwer     auf der schweren Stufe (leicht, mittel, schwer)
//   npm run probe -- hoehle mittel hilferuf    dort wartet jemand aus der Familie
//
// Im Browser http://<Adresse des Servers>:3001 öffnen und als "Probe" anmelden. Strg+C beendet den Server.

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../server/src/config.ts';
import { Game } from '../server/src/game.ts';
import { DIFFICULTIES } from '../shared/protocol.ts';

const root = join(import.meta.dirname, '..');
const config = loadConfig(join(root, 'data'));
const game = new Game(config);
const [id = '', level = 'mittel', kind = 'schatz'] = process.argv.slice(2);
const place = game.world.landmarks.find((one) => one.id === id);
const stufe = DIFFICULTIES.find((one) => one === level);

if (!place || !stufe || (kind !== 'schatz' && kind !== 'hilferuf')) {
  const names = { maze: 'Labyrinth', dig: 'Heiß oder kalt', lock: 'Schloss knacken' };
  for (const [puzzle, name] of Object.entries(names)) {
    console.log(`${name}: ${game.world.landmarks.filter((one) => one.puzzle === puzzle).map((one) => one.id).join(', ')}`);
  }
  console.log('Aufruf: npm run probe -- <Ort> [leicht|mittel|schwer] [schatz|hilferuf]');
  process.exit(id ? 1 : 0);
}

/** Freies Wasser vor dem Schatzort. */
function water(): { x: number; y: number } {
  for (let away = 110; away < config.events.hunt.digRange - 5; away += 15) {
    for (let angle = 0; angle < 2 * Math.PI; angle += 0.2) {
      const spot = { x: Math.round((place?.px ?? 0) + Math.cos(angle) * away), y: Math.round((place?.py ?? 0) + Math.sin(angle) * away) };
      if (!game.world.resolveCircle(spot.x, spot.y, 60).hit) return spot;
    }
  }
  throw new Error('Vor diesem Ort ist kein Platz für ein Schiff.');
}

const result = game.join('Probe');
if (!result.ok) throw new Error(result.code);
const captain = result.player;
Object.assign(captain, water());
game.setSetting('level', stufe);
const piece = { where: 'player', x: 0, y: 0, portId: '', holderId: captain.id, contributors: [captain.id] };
game.quests.importState({ nextHuntId: 2, hunt: { id: 1, kind: kind === 'hilferuf' ? 'family' : 'treasure', landmarkId: place.id, roll: Math.random(), pieces: [piece, piece, piece] } });

const dir = mkdtempSync(join(tmpdir(), 'raetsel-probe-'));
const save = join(dir, 'spielstand.json');
writeFileSync(save, JSON.stringify(game.exportState()));
const port = process.env.PORT ?? '3001';
console.log(`${place.name}, Stufe ${stufe}. Im Browser Port ${port} öffnen, als "Probe" anmelden und die Taste H drücken.`);
const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: root, env: { ...process.env, PORT: port, SAVE_FILE: save }, stdio: 'inherit' });
process.on('SIGINT', () => server.kill('SIGINT'));
server.on('exit', () => {
  rmSync(dir, { recursive: true, force: true });
  process.exit(0);
});
