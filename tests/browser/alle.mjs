// Spielt das Spiel im Browser durch: Handel, Hafen, Kampf, Bucht, Schatzsuche,
// Blackbeard und mehr. Jeder Durchlauf startet seinen eigenen Server mit eigenem
// Port, eigenem Spielstand und zum Teil verkürzten Wartezeiten. Deshalb können
// zwei gleichzeitig laufen (Umgebungsvariable ZUGLEICH, Vorgabe 2). Mehr macht
// die Bilder so langsam, dass Durchläufe an ihren Wartezeiten scheitern.
//
// Start: npm run test:browser            (alle)
//        npm run test:browser -- handel  (nur einer)
// Braucht Playwright mit Chromium. Bilder und Spielstände landen in tests/browser/ausgabe/.

import { spawn } from 'node:child_process';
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
  // Billige Waren kommen nur dort vor, wo es ein Durchlauf will: Sonst schwanken die Preise.
  edit('events.json', (d) => { d.bargain.most = 0; d.demand.most = 1; });
  // Treibgut, Strudel und Krake stören die Durchläufe, die etwas anderes prüfen.
  edit('events.json', (d) => { d.sea.flotsam.perCaptain = 0; d.sea.whirlpool.everySeconds = 0; d.sea.kraken.everySeconds = 0; d.encounters.everySeconds = 0; d.weather.everySeconds = 0; });
  edit('contracts.json', (d) => { d.relief.everySeconds = 0; });
  change(edit);
}

// Für alle Durchläufe ohne eigene Werte: wie im Spiel, nur mit ruhiger See.
variant('data', () => {});
// Ereignisse auf See: Alles kommt schnell, und Piraten kommen nicht dazwischen.
variant('data8', (edit) => {
  edit('events.json', (d) => {
    Object.assign(d.sea.flotsam, { perCaptain: 3, everySeconds: 2 });
    d.sea.whirlpool.everySeconds = 25;
    d.sea.kraken.everySeconds = 60;
    d.hunt.pauseSeconds = 9000; d.fleet.firstAfterSeconds = 9000;
  });
  edit('npcs.json', (d) => { d.pirat.count = 0; d.handelsschiff.count = 0; });
});

// Aufträge und Begegnungen: Alles kommt schnell, Computerschiffe kommen nicht dazwischen.
for (const [name, weights] of [
  ['data9', { castaway: 3, dolphins: 1, market: 1, whale: 0, ghost: 0 }],
  ['data10', { castaway: 0, dolphins: 0, market: 0, whale: 1, ghost: 1 }],
]) variant(name, (edit) => {
  edit('events.json', (d) => {
    Object.assign(d.encounters, { everySeconds: 4, weights, dolphinSeconds: 7, staySeconds: { castaway: 30, dolphins: 12, whale: 22, market: 22, ghost: 22 } });
    Object.assign(d.weather, { everySeconds: 22, stormSeconds: 12, calmSeconds: 6 });
    d.hunt.pauseSeconds = 9000; d.fleet.firstAfterSeconds = 9000; d.demand.pauseSeconds = 9000;
  });
  edit('contracts.json', (d) => { d.relief.everySeconds = 4; d.race.gatherSeconds = 12; for (const kind of ['delivery', 'explorer', 'pirates', 'kraken', 'flotsam']) d.kinds[kind].weight = 0; });
  edit('npcs.json', (d) => { d.pirat.count = 0; d.handelsschiff.count = 0; });
});

// Schatzsuche: Die gesuchte Ware und die Schatzflotte kommen schnell. Die Flotte aber erst,
// wenn der Schatz gehoben ist (nach etwa 40 Sekunden), sonst warten zwei Szenenbilder zugleich.
variant('data5', (edit) => {
  edit('events.json', (d) => { d.demand.pauseSeconds = 3; d.demand.seconds = 600; d.hunt.pauseSeconds = 5; d.fleet.firstAfterSeconds = 65; });
});
// Ansehen: vier Häfen und vier Angebote zugleich, also hat jeder Hafen eins. Der Gouverneur weiß von der Schatzflotte.
variant('data11', (edit) => {
  edit('ports.json', (d) => ({ port_royal: d.port_royal, santiago_de_cuba: d.santiago_de_cuba, tortuga: d.tortuga, havanna: d.havanna }));
  edit('events.json', (d) => {
    Object.assign(d.demand, { pauseSeconds: 1, most: 2 }); Object.assign(d.bargain, { pauseSeconds: 1, most: 2 });
    d.hunt.pauseSeconds = 9000; d.fleet.firstAfterSeconds = 500;
  });
  edit('npcs.json', (d) => { d.pirat.count = 0; d.handelsschiff.count = 0; });
});
// Fechten: Die Schatzgaleone läuft sofort aus und ankert ohne Geleit gleich um die Ecke. Entern kann man auch ein heiles Schiff.
const fencing = (ownShare) => (edit) => {
  edit('events.json', (d) => { d.demand.pauseSeconds = 9000; d.hunt.pauseSeconds = 9000; d.fleet.firstAfterSeconds = 14; d.fleet.maxEscorts = 0; d.fleet.route.splice(1, 0, [113.5, 126, 300]); });
  edit('npcs.json', (d) => { d.pirat.count = 0; d.handelsschiff.count = 0; d.patrouille.count = 0; });
  edit('fencing.json', (d) => { d.hullShare = 1; d.foes.galleon.steps = 3; d.restSeconds = 0; d.ownShare = ownShare; });
};
variant('data12', fencing(0));
// Dichten: Der Admiral ruft nur, was die Kapitäne selbst gedichtet haben, solange er etwas Neues findet.
variant('data13', fencing(1));
// Sonderaufträge: Alle drei gibt es sofort, und die Piraten sind nicht weit.
variant('data15', (edit) => {
  edit('ports.json', (d) => ({ port_royal: d.port_royal, tortuga: d.tortuga }));
  edit('rescues.json', (d) => { d.firstSeconds = 0.5; d.distance = [700, 1300]; });
  edit('events.json', (d) => { d.fleet.firstAfterSeconds = 9000; d.hunt.pauseSeconds = 9000; d.demand.pauseSeconds = 9000; });
  edit('npcs.json', (d) => { for (const one of Object.values(d)) one.count = 0; });
});
// Kartentisch: Die Gäste überlegen kürzer, und keine Schatzflotte kommt dazwischen.
variant('data14', (edit) => {
  edit('cards.json', (d) => { d.drawSeconds = [0.8, 1.2]; d.showSeconds = 0.9; });
  edit('events.json', (d) => { d.fleet.firstAfterSeconds = 9000; d.hunt.pauseSeconds = 9000; });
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

// Die langen zuerst, dann sind am Ende beide Plätze etwa gleich lang belegt.
const all = ['blackbeard', 'ueberfall', 'schatzsuche', 'raetsel', 'ton', 'bucht', 'drei_kapitaene', 'see', 'auftraege', 'begegnungen', 'wal_und_geist', 'schiff', 'ansehen', 'fechten', 'dichten', 'stimmen', 'menue', 'handel', 'karte', 'hilfen', 'familie', 'kampf', 'hafen', 'karten', 'rettung', 'szenenbilder'];
const wanted = process.argv.slice(2);
// Ein Name darf mehrfach vorkommen, um einen Durchlauf mehrmals zu prüfen.
const runs = wanted.length > 0 ? wanted.filter((name) => all.includes(name)) : all;
if (runs.length === 0) {
  console.error(`Unbekannter Durchlauf. Es gibt: ${all.join(', ')}`);
  process.exit(1);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Spielt einen Durchlauf ab und sammelt, was er schreibt. Gibt zurück, ob er bestanden hat. */
async function play(name, port) {
  const env = { ...process.env, TEST_PORT: String(port), DATA_DIR: join(out, 'data') };
  const startedAt = Date.now();
  let text = '';
  // Eigene Prozessgruppe: Bricht der Durchlauf ab, lassen sich seine übrigen Server gezielt beenden.
  const start = (args, extra = {}) => {
    const child = spawn(process.execPath, args, { cwd: root, env: { ...env, ...extra }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', (d) => (text += d));
    child.stderr.on('data', (d) => (text += d));
    return child;
  };
  const stop = (child, signal) => {
    try {
      process.kill(-child.pid, signal);
    } catch {
      // Schon beendet.
    }
  };
  // Dieser Durchlauf erwartet einen Server, der schon läuft.
  let server = null;
  let args = [join(here, `${name}.mjs`), root, out];
  if (name === 'drei_kapitaene') {
    server = start(['--import', 'tsx', 'server/src/main.ts'], { PORT: String(port), SAVE_FILE: join(out, 'save-drei.json') });
    await sleep(3000);
    args = [join(here, `${name}.mjs`), `http://localhost:${port}`, out];
  }
  const child = start(args);
  const timer = setTimeout(() => stop(child, 'SIGKILL'), 420_000);
  const code = await new Promise((resolve) => child.on('close', resolve).on('exit', (status) => setTimeout(() => resolve(status), 500)));
  clearTimeout(timer);
  stop(child, 'SIGINT');
  if (server) stop(server, 'SIGINT');
  console.log(`\n=== ${name} ===\n${text.trimEnd()}\n--- ${name}: ${code === 0 ? 'bestanden' : 'NICHT bestanden'} (${Math.round((Date.now() - startedAt) / 1000)} s)`);
  await sleep(1000);
  return code === 0;
}

const failed = [];
const queue = [...runs];
const places = Math.max(1, Math.min(4, Number(process.env.ZUGLEICH) || 2));
await Promise.all(
  Array.from({ length: places }, async (_, place) => {
    for (let name = queue.shift(); name !== undefined; name = queue.shift()) {
      if (!(await play(name, 3100 + place))) failed.push(name);
    }
  }),
);

console.log(`\n${runs.length - failed.length} von ${runs.length} Durchläufen bestanden.`);
if (failed.length > 0) {
  console.log(`Nicht bestanden: ${failed.join(', ')}`);
  process.exit(1);
}
