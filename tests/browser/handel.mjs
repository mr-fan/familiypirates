import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = process.env.TEST_PORT ?? '3100'; const URL = `http://localhost:${PORT}`;
const SAVE = `${OUT}/save-e2e.json`;
const log = (...a) => console.log(...a);
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
rmSync(SAVE, { force: true });

function startServer() {
  const child = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: ROOT, env: { ...process.env, PORT, SAVE_FILE: SAVE }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', (d) => { for (const l of d.toString().split('\n')) if (l.includes('Spielstand') || l.includes('ACHTUNG')) log('   server>', l.trim()); });
  child.stderr.on('data', (d) => log('   server!', d.toString().trim()));
  return child;
}
const stopServer = async (s) => { const done = new Promise((r) => s.once('exit', r)); s.kill('SIGINT'); await done; };
let server = startServer(); await sleep(2500);

const browser = await chromium.launch();
const errors = [];
async function open(name, ctx) {
  ctx ??= await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  // Der Server wird in diesem Durchlauf absichtlich neu gestartet: Solange er weg ist, darf das Laden (z. B. der Musik) scheitern.
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('ERR_CONNECTION_REFUSED')) errors.push(`${name}: ${m.text()}`); });
  await page.goto(URL); await page.fill('#name', name); await page.click('#login-button');
  await page.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.session.sampleShips().length > 0 && window.piraten.game()?.scene.isActive('sea') === true, null, { timeout: 10000 });
  return page;
}
const state = (page) => page.evaluate(() => { const s = window.piraten.session; const me = s.sampleShips().find((x) => x.id === s.selfId); return { you: s.you, x: me?.x, y: me?.y, h: me?.h, v: me?.v }; });

// Steuert ein Schiff per Tastatur zu einem Punkt (einfacher Autopilot nur für den Test).
// Die Orte in diesem Durchlauf stehen in den Koordinaten der ersten, kleinen Karte, so wie im alten Spielstand oben.
// Der Server rückt den Spielstand beim Laden an seinen Platz auf der großen Karte. Feste Ziele bekommen hier dieselbe Verschiebung.
const MAP_SHIFT = { x: 72 * 64, y: 40 * 64 };
async function sailTo(page, tx, ty, reach = 120, timeoutMs = 90000) {
  const t0 = Date.now(); let held = null; let sails = 0;
  const hold = async (key) => { if (held === key) return; if (held) await page.keyboard.up(held); if (key) await page.keyboard.down(key); held = key; };
  for (;;) {
    const s = await state(page);
    const dist = Math.hypot(tx - s.x, ty - s.y);
    if (dist < reach) break;
    if (Date.now() - t0 > timeoutMs) { fail(`Ziel nicht erreicht, noch ${Math.round(dist)} px`); break; }
    let diff = Math.atan2(ty - s.y, tx - s.x) - s.h; while (diff > Math.PI) diff -= 2 * Math.PI; while (diff < -Math.PI) diff += 2 * Math.PI;
    await hold(Math.abs(diff) < 0.08 ? null : diff > 0 ? 'ArrowRight' : 'ArrowLeft');
    const want = Math.abs(diff) > 1.2 ? 1 : 2;
    while (sails < want) { await page.keyboard.press('ArrowUp'); sails++; }
    while (sails > want) { await page.keyboard.press('ArrowDown'); sails--; }
    await sleep(60);
  }
  await hold(null);
  while (sails > 0) { await page.keyboard.press('ArrowDown'); sails--; }
}

const anna = await open('Anna');
const ports = await anna.evaluate(() => window.piraten.session.ports);
log('Häfen:', ports.map((p) => `${p.name} (${p.nation})`).join(', '));
const port = (id) => ports.find((p) => p.id === id);
log('Start:', JSON.stringify((await state(anna)).you));


// 1. Nach Santiago de Cuba, Tabak kaufen.
let t = Date.now();
await sailTo(anna, 2000 + MAP_SHIFT.x, 2330 + MAP_SHIFT.y, 150);
await sailTo(anna, 2300 + MAP_SHIFT.x, 1500 + MAP_SHIFT.y, 150);
await sailTo(anna, port('santiago_de_cuba').dock.x, port('santiago_de_cuba').dock.y);
log(`In Santiago de Cuba nach ${Math.round((Date.now() - t) / 1000)} s`);
await anna.waitForSelector('#port-hint:not([hidden])', { timeout: 5000 });
log('Hinweis:', await anna.textContent('#port-hint-button'));
await anna.keyboard.press('KeyH');
await anna.waitForSelector('#port:not([hidden])');
await anna.click('#go-harbor');
await anna.click('#open-trade');
await anna.click('#trade-amounts button:nth-child(2)'); // Menge 5
await anna.click('tr[data-good="tabak"] td:nth-child(3) button');
await anna.waitForFunction(() => window.piraten.session.you.cargo.tabak === 5);
await anna.click('tr[data-good="tabak"] td:nth-child(3) button');
// Das Startgold und die ersten Belohnungen der Kapitänsprüfung reichen für mindestens 8 Tabak zu je 12.
await anna.waitForFunction(() => window.piraten.session.you.cargo.tabak >= 8);
const bought = (await state(anna)).you;
await anna.screenshot({ path: `${OUT}/e2-handel.png` });
log('Nach dem Kauf:', JSON.stringify((await state(anna)).you), '| Status:', await anna.textContent('#trade-status'));
const buyDisabled = await anna.isDisabled('tr[data-good="tabak"] td:nth-child(3) button');
log('Kaufen-Knopf gesperrt (Gold reicht nicht mehr):', buyDisabled);

// 2. Server abschießen-freundlich neu starten: Stand muss bleiben.
await stopServer(server);
const saved = JSON.parse(readFileSync(SAVE, 'utf8'));
log('Gespeichert:', JSON.stringify(saved.players.map((p) => ({ name: p.name, gold: p.gold, cargo: p.cargo }))));
server = startServer(); await sleep(2500);
// Der Client versucht es in wachsenden Abständen neu. Startet der Server langsam, dauert das länger.
await anna.waitForFunction(() => window.piraten.session.phase === 'playing', null, { timeout: 40000 });
await sleep(500);
const after = await state(anna);
log('Nach Server-Neustart:', JSON.stringify(after.you), 'Handelsfenster zu:', await anna.isHidden('#port'));
if (after.you.cargo.tabak !== bought.cargo.tabak || after.you.gold !== bought.gold) fail('Spielstand nach Neustart falsch');

// 3. Nach Port Royal, Tabak verkaufen.
t = Date.now();
await sailTo(anna, 2400 + MAP_SHIFT.x, 1500 + MAP_SHIFT.y, 150); // erst hinaus aufs offene Meer, an Jamaikas Ostspitze vorbei
await sailTo(anna, 2000 + MAP_SHIFT.x, 2330 + MAP_SHIFT.y, 150);
await sailTo(anna, port('port_royal').dock.x, port('port_royal').dock.y);
log(`In Port Royal nach ${Math.round((Date.now() - t) / 1000)} s`);
await anna.waitForSelector('#port-hint:not([hidden])', { timeout: 5000 });
await anna.click('#port-hint-button');
await anna.waitForSelector('#port:not([hidden])');
await anna.click('#go-harbor');
await anna.click('#open-trade');
await anna.click('#trade-amounts button:nth-child(3)'); // Menge 10
await anna.click('tr[data-good="tabak"] td:nth-child(4) button');
await anna.waitForFunction(() => !window.piraten.session.you.cargo.tabak);
const end = await state(anna);
log('Nach dem Verkauf:', JSON.stringify(end.you));
// Der Tabak bringt 22 je Stück. Dazu kommt einmal die Belohnung der Kapitänsprüfung für den Verkauf in einem anderen Hafen.
const earned = end.you.gold - bought.gold;
const reward = (await anna.evaluate(() => window.piraten.session.exam.rewards.sell));
if (earned !== bought.cargo.tabak * 22 + reward) fail(`Erlös ${earned}, erwartet ${bought.cargo.tabak * 22 + reward}`);
if (!end.you.exam.includes('sell') || !end.you.exam.includes('buy') || !end.you.exam.includes('sea')) fail('Die Kapitänsprüfung hat den Handel nicht mitgezählt');
await anna.screenshot({ path: `${OUT}/e2-port-royal.png` });

// 4. Wegfahren schließt das Fenster; aus der Ferne handeln lehnt der Server ab.
await anna.keyboard.press('ArrowUp');
if (!(await anna.isHidden('#port'))) fail('Fenster bleibt beim Segelsetzen offen');
await anna.keyboard.press('ArrowDown');
const far = await open('Ben');
const reply = await far.evaluate(() => new Promise((resolve) => { const s = window.piraten.session; s.onTradeFailed = resolve; s.trade('port_royal', 'zucker', 'buy', 5); setTimeout(() => resolve('keine Antwort'), 2000); }));
log('Ben handelt aus der Ferne:', reply, '| Gold:', (await state(far)).you.gold);

if (errors.length) { fail('Fehler im Browser'); for (const e of errors) log('  ', e); }
await browser.close(); await stopServer(server);
log(process.exitCode ? 'NICHT BESTANDEN' : 'BESTANDEN');
