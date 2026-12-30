// Stimmen an Land und bei Signalen: Wirt, Gouverneur, Händlerin, Schiffsbauer, Piratenkönig und Piratenkönigin
// reden mit dem Kapitän, unterbrechen einander nicht unpassend und schweigen, wenn der Regler auf null steht.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = process.env.TEST_PORT ?? '3100';
const DATA = process.env.DATA_DIR ?? `${ROOT}/data`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };
const ports = JSON.parse(readFileSync(`${DATA}/ports.json`, 'utf8'));
const { region } = JSON.parse(readFileSync(`${DATA}/world.json`, 'utf8'));
rmSync(`${OUT}/stimmen`, { recursive: true, force: true }); mkdirSync(`${OUT}/stimmen`, { recursive: true });
const SAVE = `${OUT}/stimmen/spielstand.json`;
const at = (id) => ({ x: ports[id].dock[0] * 64, y: ports[id].dock[1] * 64 });
const captain = (id, name, extra) => ({ id, name, token: String(id).repeat(32), look: id - 1, shipType: 'brigg', heading: 0, gold: 2000, cargo: {}, hp: 100, exam: ['sea', 'buy', 'sell', 'build', 'pirate'], visited: Object.keys(ports), ...extra });
writeFileSync(SAVE, JSON.stringify({ version: 1, region, nextId: 4, players: [
  captain(1, 'Anna', { ...at('port_royal'), female: true, crew: 1, reputation: { england: 36, spanien: 0, frankreich: 0, holland: 0 } }),
  captain(2, 'Ben', { ...at('port_royal'), reputation: { england: -20, spanien: 0, frankreich: 0, holland: 0 } }),
  captain(3, 'Cleo', { ...at('tortuga'), female: true }),
], island: { level: 0, have: { gold: 0, goods: {} }, contributions: {} } }));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: ROOT, env: { ...process.env, PORT, SAVE_FILE: SAVE, DATA_DIR: DATA }, stdio: ['ignore', 'ignore', 'pipe'] });
server.stderr.on('data', (d) => log('   server!', d.toString().trim()));
setTimeout(() => { console.error('Zeit abgelaufen'); server.kill('SIGINT'); process.exit(2); }, 150000).unref();
await sleep(2500);
const browser = await chromium.launch();
const errors = [];
const open = async (name) => {
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text().slice(0, 200)}`); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  await page.goto(`http://localhost:${PORT}`); await page.fill('#name', name); await page.click('#login-button');
  await page.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.session.sampleShips().length > 0 && window.piraten.game()?.scene.isActive('sea') === true);
  return page;
};
/** Alles, was dieser Browser bisher gesprochen hat, ohne den Ordner stimmen/. */
const spoken = async (page) => Object.keys(await page.evaluate(() => window.piraten.sound.state.counts)).filter((name) => name.startsWith('stimmen/')).map((name) => name.slice(8));
const talking = (page) => page.evaluate(() => window.piraten.sound.state.voice);
const hears = (page, start, what) => page.waitForFunction((s) => Object.keys(window.piraten.sound.state.counts).some((name) => name.startsWith(`stimmen/${s}`)), start, { timeout: 5000 }).catch(() => fail(`${what}: ${start} ist nicht zu hören`));

// --- Anna ist in England geachtet ---
const anna = await open('Anna');
await anna.keyboard.press('KeyH'); await anna.waitForSelector('#port:not([hidden])'); await sleep(300);
if ((await spoken(anna)).length) fail('Schon beim Blick auf die Stadt redet jemand');
await anna.click('#go-tavern'); await hears(anna, 'wirt/gruss_', 'Taverne');
await anna.click('#open-crew'); await hears(anna, 'wirt/crew_', 'Crew anheuern');
// Solange jemand redet, ist die Musik leiser.
if (!(await anna.evaluate(() => window.piraten.sound.state.ducked))) fail('Die Musik bleibt laut, während der Wirt redet');
await anna.click('#port-tavern .panel-close'); await anna.click('#open-rumours');
await anna.waitForFunction(() => Object.keys(window.piraten.sound.state.counts).filter((name) => name.startsWith('stimmen/wirt/')).length === 3, null, { timeout: 5000 }).catch(() => {});
const before = await spoken(anna);
if (before.length !== 3) fail(`Der Wirt hat nicht dreimal geredet: ${before.join(' ')}`);
// Dieselbe Tafel noch einmal: Der Wirt wiederholt sich nicht.
await anna.click('#port-rumours .panel-close'); await sleep(200); await anna.click('#open-rumours'); await sleep(400);
if ((await spoken(anna)).length !== before.length) fail('Der Wirt sagt die Tafel zweimal an');
await anna.click('#port-back'); await sleep(200);
if (await talking(anna)) fail('Der Wirt redet weiter, obwohl Anna gegangen ist');
await anna.click('#go-harbor'); await sleep(300); await anna.click('#open-yard'); await hears(anna, 'schiffsbauer/gruss_', 'Werft');
await anna.click('#port-yard .panel-close'); await anna.click('#open-trade'); await hears(anna, 'haendlerin/', 'Handelsposten');
await anna.click('#port-back'); await anna.click('#go-governor'); await hears(anna, 'gouverneur/freund_', 'Geachtet beim Gouverneur');
await anna.click('#open-contracts'); await hears(anna, 'gouverneur/auftrag_', 'Aufträge');
log('Anna:', (await spoken(anna)).join(' '));

// --- Ben hat in England Ärger ---
const ben = await open('Ben');
await ben.keyboard.press('KeyH'); await ben.click('#go-governor'); await hears(ben, 'gouverneur/feind_', 'Feindlicher Empfang');
await ben.click('#open-audience'); await hears(ben, 'gouverneur/spende_', 'Begnadigung');
await ben.click('#port-leave'); await sleep(200);
if (await talking(ben)) fail('Der Gouverneur redet auf See weiter');

// --- Signale: Alle hören die Stimme dessen, der ruft. Wer gerade zuhört, wird nicht unterbrochen. ---
await anna.click('#port-leave'); await sleep(300); await anna.keyboard.press('Digit2');
await hears(ben, 'kapitaenin/signal_help', 'Annas Hilferuf'); await hears(anna, 'kapitaenin/signal_help', 'Der eigene Ruf');
await ben.waitForFunction(() => !window.piraten.sound.state.voice, null, { timeout: 5000 });
await ben.keyboard.press('Digit4'); await hears(anna, 'kapitaen/signal_thanks', 'Bens Dank');

// --- Cleo im Piratennest: Die Königin liest die Tafel vor, Satz für Satz ---
const cleo = await open('Cleo');
await cleo.keyboard.press('KeyH'); await cleo.click('#go-king'); await hears(cleo, 'piratenkoenig/gruss_', 'Empfang');
await cleo.click('#open-tasks'); await hears(cleo, 'piratenkoenigin/', 'Aufgaben');
const board = await cleo.$$eval('#task-list li', (nodes) => nodes.map((node) => node.textContent));
log('Tafel:', JSON.stringify(board));
if (board.length !== 4 || board.some((text) => !/^„.+“/.test(text))) fail('Auf der Tafel stehen nicht vier Aufgaben');
await cleo.screenshot({ path: `${OUT}/stimmen-aufgaben.png` });
// Ein Signal platzt nicht dazwischen.
const reading = await talking(cleo); await sleep(1800); await ben.keyboard.press('Digit1'); await sleep(700);
if ((await spoken(cleo)).some((name) => name.includes('signal_'))) fail('Ein Signal unterbricht die Königin');
if (!reading || !(await talking(cleo)).includes('piratenkoenigin')) fail('Die Königin verstummt');
await cleo.waitForFunction(() => Object.keys(window.piraten.sound.state.counts).filter((name) => name.includes('piratenkoenigin/')).length >= 2, null, { timeout: 15000 }).catch(() => fail('Die Königin liest nur einen Satz'));
await cleo.keyboard.press('Escape'); await sleep(200);
if (await talking(cleo)) fail('Die Königin liest weiter, obwohl die Tafel zu ist');
const read = (await spoken(cleo)).length;
await cleo.evaluate(() => window.piraten.sound.setVolume('voices', 0));
await cleo.click('#open-contracts'); await sleep(500);
if ((await spoken(cleo)).length !== read) fail('Mit dem Regler auf null redet trotzdem jemand');
log('Cleo:', (await spoken(cleo)).join(' '));

log('Fehler:', errors.length, JSON.stringify(errors.slice(0, 5)));
if (errors.length) fail('Es gab Fehler im Browser');
await browser.close(); server.kill('SIGINT');
log(process.exitCode ? 'NICHT BESTANDEN' : 'BESTANDEN');
setTimeout(() => process.exit(process.exitCode ?? 0), 300);
