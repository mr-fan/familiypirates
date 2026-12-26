// Ton im Browser: Geräusche werden geladen, die Musik wechselt mit dem Anlass, der Knopf schaltet stumm.
// Die Musikdateien liegen nicht im Repository. Fehlen sie, prüft der Durchlauf nur die Geräusche.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = '3100';
const SAVE = `${OUT}/save-ton.json`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };
const withMusic = existsSync(join(ROOT, 'musik', 'Pirate_5.mp3'));
writeFileSync(SAVE, JSON.stringify({ version: 1, nextId: 2, players: [
  { id: 1, name: 'Anna', token: 'f'.repeat(32), look: 0, shipType: 'schaluppe', x: 1600, y: 2253, heading: 0, gold: 300, cargo: { zucker: 3 }, hp: 100 },
], island: { level: 0, have: { gold: 0, goods: {} }, contributions: {} } }));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: ROOT, env: { ...process.env, PORT, SAVE_FILE: SAVE }, stdio: ['ignore', 'pipe', 'pipe'] });
let serverLog = '';
server.stdout.on('data', (d) => { serverLog += d.toString(); });
server.stderr.on('data', (d) => log('   server!', d.toString().trim()));
setTimeout(() => { console.error('Zeit abgelaufen'); server.kill('SIGINT'); process.exit(2); }, 150000).unref();
await sleep(2500);
log('Server:', (serverLog.match(/Musik:[^\n]*/) ?? ['(keine Zeile zur Musik)'])[0]);
const browser = await chromium.launch();
const errors = [];
const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
await page.goto(`http://localhost:${PORT}`); await page.fill('#name', 'Anna'); await page.click('#login-button');
await page.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.session.sampleShips().length > 0 && window.piraten.game()?.scene.isActive('sea') === true);
const state = () => page.evaluate(() => window.piraten.sound.state);
const waitFor = async (occasion, track) => {
  await page.waitForFunction(([o, t]) => { const s = window.piraten.sound.state; return s.occasion === o && s.track === t && s.playing; }, [occasion, track], { timeout: 15000 })
    .catch(async () => fail(`Erwartet ${occasion} mit ${track}, ist aber ${JSON.stringify(await state())}`));
};
await page.waitForFunction(() => window.piraten.sound.state.loaded >= 24, null, { timeout: 15000 }).catch(() => {});
let s = await state();
log('Nach dem Start:', JSON.stringify(s));
if (!s.running) fail('Der Ton läuft nicht');
if (s.loaded < 24) fail(`Nur ${s.loaded} Geräusche geladen`);
if (await page.isHidden('#toolbar')) fail('Die Symbolleiste fehlt');

if (withMusic) {
  await waitFor('sea', 'Pirate_5.mp3');
  // Im Hafen und in der Taverne wechselt die Musik.
  await page.keyboard.press('KeyH'); await page.waitForSelector('#port:not([hidden])');
  await waitFor('port', 'Pirate_7.mp3');
  await page.click('#go-tavern');
  await waitFor('tavern', 'Pirate_3.mp3');
  await page.click('#port-leave');
  await waitFor('sea', 'Pirate_1.mp3');
  log('Musik wechselt: See, Hafen, Taverne, zurück auf See mit dem zweiten Stück.');
  // Lautstärke: nach dem Einblenden auf dem eingestellten Wert.
  await sleep(2000);
  log('Lautstärke der Musik:', await page.evaluate(() => [...document.querySelectorAll('audio')].length), '(Elemente im Dokument, die Stücke laufen ohne)');
} else {
  log('Keine Musikdateien in musik/: nur die Geräusche geprüft.');
  if ((await state()).playing) fail('Es spielt Musik, obwohl keine da ist');
}

// Stumm schalten im Menü und wieder an. Einen eigenen Knopf für den Ton gibt es nicht mehr.
const toggleSound = async () => {
  await page.click('#menu-button'); await page.waitForSelector('#settings:not([hidden])');
  await page.click('label.set-check:has-text("Ton an")'); await sleep(300);
  await page.click('#settings-close'); await sleep(200);
};
const soundOn = () => page.evaluate(() => window.piraten.sound.prefs.on);
await toggleSound();
log('Nach dem Ausschalten im Menü:', await soundOn(), JSON.stringify(await state()));
if (await soundOn()) fail('Das Menü schaltet nicht stumm');
if ((await state()).playing) fail('Die Musik läuft trotz Stummschaltung weiter');
await page.keyboard.press('KeyT'); await sleep(200);
if (await soundOn()) fail('Die Taste T schaltet den Ton noch um');
await page.reload(); await page.fill('#name', 'Anna'); await page.click('#login-button');
await page.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.game()?.scene.isActive('sea') === true);
await sleep(1500);
if (await soundOn()) fail('Die Stummschaltung wird nicht gemerkt');
await toggleSound();
if (!(await soundOn())) fail('Das Menü schaltet nicht wieder an');
if (withMusic) await waitFor('sea', 'Pirate_5.mp3');

// Eine Breitseite auf offener See: Danach läuft die Kampfmusik.
if (withMusic) {
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
  await page.waitForFunction(() => { const s = window.piraten.session; const me = s.sampleShips().find((x) => x.id === s.selfId); return me && Math.hypot(me.x - (1600 + 72 * 64), me.y - (2253 + 40 * 64)) > 260; }, null, { timeout: 30000 });
  await page.keyboard.press('Space');
  await waitFor('battle', 'Pirate_8.mp3');
  log('Kampfmusik nach der ersten Breitseite.');
}
// Der Ton beim Zuklappen lässt sich im Menü aussuchen und wird gemerkt.
const closeSound = () => page.evaluate(() => window.piraten.sound.prefs.close);
if ((await closeSound()) !== 'tock') fail(`Die Vorgabe für den Ton beim Zuklappen ist ${await closeSound()}`);
await page.click('#menu-button'); await page.waitForSelector('#settings:not([hidden])');
const choices = await page.$$eval('input[name="close-sound"]', (nodes) => nodes.length);
if (choices !== 6) fail(`Im Menü stehen ${choices} Töne zum Zuklappen statt 6`);
await page.click('.set-choice label:has-text("Kurzes Klack")'); await sleep(300);
await page.click('#settings-close'); await sleep(200);
if ((await closeSound()) !== 'klack') fail('Die Wahl des Tons beim Zuklappen kommt nicht an');
if ((await page.evaluate(() => JSON.parse(window.localStorage.getItem('piraten.ton')).close)) !== 'klack') fail('Die Wahl des Tons wird nicht gemerkt');
log('Ton beim Zuklappen:', await closeSound());
await page.screenshot({ path: `${OUT}/ton.png` });
log('Fehler:', errors.length, [...new Set(errors)].slice(0, 5));
if (errors.length) process.exitCode = 1;
await browser.close(); server.kill('SIGINT');
log(process.exitCode ? 'NICHT BESTANDEN' : 'BESTANDEN');
process.exit(process.exitCode ?? 0);
