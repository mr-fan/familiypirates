// Ton im Browser: Geräusche werden geladen, die Musik wechselt mit dem Anlass, der Knopf schaltet stumm.
// Die Musikdateien liegen nicht im Repository. Fehlen sie, prüft der Durchlauf nur die Geräusche.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = process.env.TEST_PORT ?? '3100';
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
// Zählt unabhängig vom Spiel mit, wie viele Musikstücke höchstens zugleich zu hören waren.
await page.addInitScript(() => {
  const tracks = new Set(); window.musicMost = 0;
  const play = HTMLAudioElement.prototype.play;
  HTMLAudioElement.prototype.play = function (...args) { tracks.add(this); return play.apply(this, args); };
  setInterval(() => { window.musicMost = Math.max(window.musicMost, [...tracks].filter((t) => !t.paused && !t.ended && t.volume > 0.005).length); }, 20);
  window.musicPlaying = () => [...tracks].filter((t) => !t.paused && !t.ended).length;
});
await page.goto(`http://localhost:${PORT}`); await page.fill('#name', 'Anna'); await page.click('#login-button');
await page.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.session.sampleShips().length > 0 && window.piraten.game()?.scene.isActive('sea') === true);
const state = () => page.evaluate(() => window.piraten.sound.state);
const waitFor = async (occasion, track) => {
  await page.waitForFunction(([o, t]) => { const s = window.piraten.sound.state; return s.occasion === o && s.track === t && s.playing; }, [occasion, track], { timeout: 15000 })
    .catch(async () => fail(`Erwartet ${occasion} mit ${track}, ist aber ${JSON.stringify(await state())}`));
};
await page.waitForFunction(() => window.piraten.sound.state.loaded >= 52, null, { timeout: 15000 }).catch(() => {});
let s = await state();
log('Nach dem Start:', JSON.stringify(s));
if (!s.running) fail('Der Ton läuft nicht');
if (s.loaded < 52) fail(`Nur ${s.loaded} Geräusche geladen`);
if (await page.isHidden('#toolbar')) fail('Die Symbolleiste fehlt');

// --- Das Meer: Beide Schleifen laufen, vor Anker plätschert es nur ---
const sea = () => page.evaluate(() => window.piraten.sound.state.sea);
await page.waitForFunction(() => window.piraten.sound.state.sea?.playing, null, { timeout: 10000 }).catch(() => fail('Das Meer ist nicht zu hören'));
log('Meer vor Anker:', JSON.stringify(await sea()));
if ((await sea())?.rush !== 0 || !((await sea())?.calm > 0)) fail('Vor Anker rauscht das Meer wie in voller Fahrt');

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
  // Schneller Wechsel hin und her: Danach darf nur ein Stück laufen, und nie waren zwei zugleich zu hören.
  await sleep(600);
  for (let i = 0; i < 4; i++) { await page.keyboard.press('KeyH'); await sleep(i % 2 ? 120 : 700); await page.click('#port-leave').catch(() => {}); await sleep(i % 2 ? 900 : 150); }
  await sleep(3500);
  const music = await page.evaluate(() => ({ most: window.musicMost, now: window.musicPlaying(), state: window.piraten.sound.state.occasion }));
  log('Musikwechsel:', JSON.stringify(music));
  if (music.most !== 1) fail(`Es waren ${music.most} Musikstücke zugleich zu hören`);
  if (music.now !== 1) fail(`Nach dem schnellen Wechsel laufen ${music.now} Musikstücke`);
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

// --- Hintergrundgeräusche an Land: je Ort eine Schleife, nie zwei zugleich ---
const ambience = () => page.evaluate(() => window.piraten.sound.state.ambience);
const waitLoop = async (prefix, where) => {
  await page.waitForFunction((p) => window.piraten.sound.state.ambience.startsWith(p), prefix, { timeout: 10000 })
    .catch(async () => fail(`${where}: erwartet ${prefix}, es läuft „${await ambience()}“`));
};
if ((await ambience()) !== '') fail(`Auf See läuft eine Schleife: ${await ambience()}`);
await page.keyboard.press('KeyH'); await page.waitForSelector('#port:not([hidden])');
await waitLoop('stadt_loop_', 'Stadt');
if (await sea()) fail('An Land ist das Meer noch zu hören');
const town = await ambience();
await page.click('#go-harbor'); await waitLoop('hafen_loop_', 'Hafen');
await page.keyboard.press('Escape'); await waitLoop('stadt_loop_', 'zurück in der Stadt');
await page.click('#go-tavern'); await waitLoop('taverne_loop', 'Taverne');
await page.keyboard.press('Escape'); await sleep(300);
await page.click('#go-governor'); await waitLoop('gouverneur_loop', 'Gouverneur');
log('Schleifen an Land: Stadt', town, '| Hafen, Taverne und Gouverneur wechseln, zuletzt', await ambience());
// Stumm schalten hält auch die Schleife an, wieder an bringt sie zurück.
await page.evaluate(() => window.piraten.sound.toggle()); await sleep(200);
if ((await ambience()) !== '') fail('Die Schleife läuft trotz Stummschaltung weiter');
await page.evaluate(() => window.piraten.sound.toggle()); await waitLoop('gouverneur_loop', 'nach dem Einschalten');
await page.click('#port-leave'); await sleep(600);
if ((await ambience()) !== '') fail(`Nach dem Ablegen läuft noch eine Schleife: ${await ambience()}`);

// --- Jedes Fenster der Symbolleiste hat sein Geräusch, per Klick und per Taste ---
// Gezählt wird je Datei, denn nebenher schießen auch die Computerschiffe.
const count = (file) => page.evaluate((f) => window.piraten.sound.state.counts[f] ?? 0, file);
const counts = () => page.evaluate(() => window.piraten.sound.state.counts);
const opens = async (how, file) => {
  const before = await count(file);
  await how(); await sleep(350);
  if ((await count(file)) !== before + 1) fail(`Beim Öffnen erklingt ${file} nicht genau einmal`);
  await page.keyboard.press('Escape'); await sleep(250);
};
await opens(() => page.click('#chart-button'), 'menue_seekarte');
await opens(() => page.keyboard.press('KeyM'), 'menue_seekarte');
await opens(() => page.click('#journal-button'), 'menue_logbuch');
await opens(() => page.keyboard.press('KeyL'), 'menue_logbuch');
await opens(() => page.click('#map-button'), 'menue_fracht');
await opens(() => page.click('#menu-button'), 'menue_einstellungen');
// Wer nur den Reiter wechselt, hört das Buch nicht noch einmal.
await page.click('#journal-button'); await sleep(300);
const before = await count('menue_logbuch');
await page.click('#rank-card .journal-tabs button[data-journal="status"]'); await sleep(300);
if ((await count('menue_logbuch')) !== before) fail('Beim Wechsel des Reiters erklingt das Buch noch einmal');
await page.keyboard.press('Escape'); await sleep(250);
log('Fenster-Geräusche:', JSON.stringify(Object.fromEntries(Object.entries(await counts()).filter(([f]) => f.startsWith('menue_')))));

// --- Gemeinsame Ereignisse: Die Musik tritt zurück, solange sie klingen ---
await page.evaluate(() => window.piraten.sound.play('treasure')); await sleep(150);
const ducked = await page.evaluate(() => window.piraten.sound.state);
if (ducked.counts.schatz_gefunden !== 1 || !ducked.ducked) fail('Beim Schatz tritt die Musik nicht zurück');
await page.waitForFunction(() => !window.piraten.sound.state.ducked, null, { timeout: 20000 }).catch(() => fail('Die Musik kommt nach dem Ereignis nicht zurück'));
await page.evaluate(() => window.piraten.sound.play('click')); await sleep(100);
if ((await page.evaluate(() => window.piraten.sound.state.ducked))) fail('Ein Klick lässt die Musik zurücktreten');

// --- Kanone: eine der drei Dateien, jedes Mal ausgelost. Hafeneinfahrt beim Einlaufen ins Becken. ---
await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
await page.waitForFunction(() => { const s = window.piraten.session; const me = s.sampleShips().find((x) => x.id === s.selfId); return me && Math.hypot(me.x - (1600 + 72 * 64), me.y - (2253 + 40 * 64)) > 260; }, null, { timeout: 40000 }).catch(() => fail('Das Schiff kommt nicht aus dem Becken'));
if ((await count('hafen_einfahrt')) !== 0) fail('Die Hafeneinfahrt erklingt, obwohl niemand eingelaufen ist');
const shots = new Set();
for (let i = 0; i < 6 && shots.size < 2; i++) {
  await page.keyboard.press('Space'); await sleep(400);
  for (const file of Object.keys(await counts())) if (file.startsWith('kanone_')) shots.add(file);
  await sleep(2600);
}
log('Kanonen:', [...shots].join(', '));
// In Fahrt rauscht es, und beim Segelsetzen haben die Segel geflattert.
const moving = await sea();
const speed = await page.evaluate(() => { const s = window.piraten.session; return Math.round(s.sampleShips().find((x) => x.id === s.selfId)?.v ?? 0); });
log('Meer bei Fahrt', speed, JSON.stringify(moving));
if (!(moving?.rush > 0.1) || moving.calm >= 0.45) fail('In Fahrt rauscht das Meer nicht lauter');
if (!Object.keys(await counts()).some((file) => file.startsWith('segel_'))) fail('Beim Segelsetzen flattert nichts');
// Der eigene Regler: ganz links ist das Meer aus, die übrigen Geräusche bleiben.
await page.evaluate(() => window.piraten.sound.setVolume('sea', 0)); await sleep(200);
if (await sea()) fail('Das Meer läuft weiter, obwohl sein Regler auf null steht');
await page.evaluate(() => window.piraten.sound.setVolume('sea', 0.5));
await page.waitForFunction(() => window.piraten.sound.state.sea?.playing, null, { timeout: 5000 }).catch(() => fail('Das Meer kommt nicht zurück'));
if (shots.size === 0) fail('Die Kanone ist nicht zu hören');
if (shots.size < 2) fail('Die Kanone klingt immer gleich, die Varianten werden nicht ausgelost');
// Wenden und zurück ins Becken: Dann erklingt die Einfahrt, genau einmal.
if (withMusic) {
  await page.waitForFunction(() => window.piraten.sound.state.occasion === 'battle', null, { timeout: 8000 }).catch(() => fail('Nach den Breitseiten läuft keine Kampfmusik'));
  log('Kampfmusik nach den Breitseiten.');
}
{
  // Einfacher Autopilot nur für den Test: per Tastatur auf den Anleger von Port Royal zu.
  const dock = await page.evaluate(() => { const p = window.piraten.session.ports.find((one) => one.id === 'port_royal'); return { x: p.dock.x, y: p.dock.y }; });
  const me = () => page.evaluate(() => { const s = window.piraten.session; const m = s.sampleShips().find((x) => x.id === s.selfId); return m ? { x: m.x, y: m.y, h: m.h } : null; });
  let held = null;
  const hold = async (key) => { if (held === key) return; if (held) await page.keyboard.up(held); if (key) await page.keyboard.down(key); held = key; };
  const t0 = Date.now();
  while ((await count('hafen_einfahrt')) === 0 && Date.now() - t0 < 70000) {
    const m = await me();
    if (m) {
      let diff = Math.atan2(dock.y - m.y, dock.x - m.x) - m.h; while (diff > Math.PI) diff -= 2 * Math.PI; while (diff < -Math.PI) diff += 2 * Math.PI;
      await hold(Math.abs(diff) < 0.08 ? null : diff > 0 ? 'ArrowRight' : 'ArrowLeft');
    }
    await sleep(80);
  }
  await hold(null);
  if ((await count('hafen_einfahrt')) === 0) fail('Beim Einlaufen ins Becken erklingt keine Hafeneinfahrt');
}
await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
await sleep(1500);
log('Holz und Segel:', JSON.stringify(Object.fromEntries(Object.entries(await counts()).filter(([f]) => /^(holz|segel)_/.test(f)))));
if (!Object.keys(await counts()).some((file) => file.startsWith('holz_'))) fail('Bei der Wende knarrt kein Holz');
log('Hafeneinfahrt gehört:', await count('hafen_einfahrt'), 'mal');
if ((await count('hafen_einfahrt')) !== 1) fail('Die Hafeneinfahrt erklingt mehr als einmal');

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
