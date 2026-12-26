// Spielt das Spiel im Browser durch: Handel, Hafen, Kampf, Bucht, Schatzsuche,
// Blackbeard. Jeder Durchlauf startet seinen eigenen Server auf Port 3100 mit
// eigenem Spielstand und zum Teil verkürzten Wartezeiten.
//
// Start: npm run test:browser            (alle)
//        npm run test:browser -- handel  (nur einer)
// Braucht Playwright mit Chromium. Bilder und Spielstände landen in tests/browser/ausgabe/.

import { spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const out = join(here, 'ausgabe');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

/** Legt eine Kopie von data/ an und ändert darin einzelne Werte. */
function variant(name, change) {
  const dir = join(out, name);
  cpSync(join(root, 'data'), dir, { recursive: true });
  const edit = (file, fn) => {
    const path = join(dir, file);
    const data = JSON.parse(readFileSync(path, 'utf8'));
    writeFileSync(path, JSON.stringify(fn(data) ?? data, null, 2));
  };
  change(edit);
}

// Schatzsuche: Die gesuchte Ware und die Schatzflotte kommen schnell.
variant('data5', (edit) => {
  edit('events.json', (d) => { d.demand.pauseSeconds = 3; d.demand.seconds = 600; d.hunt.pauseSeconds = 5; d.fleet.firstAfterSeconds = 40; });
});
// Blackbeard: Er kommt nach gut einer Minute und schießt kürzer.
variant('data6', (edit) => {
  edit('events.json', (d) => { d.demand.pauseSeconds = 3; d.hunt.pauseSeconds = 600; d.fleet.firstAfterSeconds = 25; });
  edit('campaign.json', (d) => { d.boss.firstAfterSeconds = 70; d.boss.raid.bombardSeconds = 25; d.boss.restSeconds = 600; });
});
// Überfall auf eine Bucht: nur der Hafen der Pirateninsel, damit das Ziel immer eine Bucht ist.
variant('data7', (edit) => {
  edit('ports.json', (d) => ({ tortuga: d.tortuga }));
  edit('events.json', (d) => { d.demand.pauseSeconds = 9000; d.hunt.pauseSeconds = 9000; d.fleet.firstAfterSeconds = 9000; });
  edit('campaign.json', (d) => { d.boss.firstAfterSeconds = 8; d.boss.restSeconds = 12; d.boss.raid.bombardSeconds = 12; d.boss.raid.secondsPerWallLevel = 0; });
  edit('game.json', (d) => { d.combat.ballDamage = 45; });
  edit('npcs.json', (d) => { d.pirat.count = 0; d.handelsschiff.count = 0; });
});

const all = ['handel', 'hafen', 'kampf', 'bucht', 'schatzsuche', 'blackbeard', 'ueberfall', 'drei_kapitaene', 'szenenbilder', 'ton', 'menue', 'karte', 'hilfen', 'familie'];
const wanted = process.argv.slice(2);
const runs = wanted.length > 0 ? all.filter((name) => wanted.includes(name)) : all;
if (runs.length === 0) {
  console.error(`Unbekannter Durchlauf. Es gibt: ${all.join(', ')}`);
  process.exit(1);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const failed = [];
for (const name of runs) {
  console.log(`\n=== ${name} ===`);
  // Dieser Durchlauf erwartet einen Server, der schon läuft.
  let server = null;
  let args = [join(here, `${name}.mjs`), root, out];
  if (name === 'drei_kapitaene') {
    server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], {
      cwd: root,
      env: { ...process.env, PORT: '3100', SAVE_FILE: join(out, 'save-drei.json') },
      stdio: 'ignore',
    });
    await sleep(3000);
    args = [join(here, `${name}.mjs`), 'http://localhost:3100', out];
  }
  const result = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit', timeout: 420_000 });
  if (server) {
    server.kill('SIGINT');
    await sleep(1000);
  }
  if (result.status !== 0) failed.push(name);
  // Bricht ein Durchlauf ab, bleibt sein Server sonst stehen und stört alle folgenden.
  // Getroffen werden nur Server, die diese Durchläufe selbst gestartet haben (mit --import tsx).
  spawnSync('pkill', ['-INT', '-f', 'import tsx server/src/main.ts'], { stdio: 'ignore' });
  await sleep(1500);
}

console.log(`\n${runs.length - failed.length} von ${runs.length} Durchläufen bestanden.`);
if (failed.length > 0) {
  console.log(`Nicht bestanden: ${failed.join(', ')}`);
  process.exit(1);
}
