import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = process.env.TEST_PORT ?? '3100'; const URL = `http://localhost:${PORT}`;
const SAVE = `${OUT}/save-fight.json`; rmSync(SAVE, { force: true });
const log = (...a) => console.log(...a);
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: ROOT, env: { ...process.env, PORT, SAVE_FILE: SAVE }, stdio: ['ignore', 'ignore', 'pipe'] });
server.stderr.on('data', (d) => log('   server!', d.toString().trim()));
await sleep(2500);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(URL); await page.fill('#name', 'Anna'); await page.click('#login-button');
await page.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.session.sampleShips().length > 0 && window.piraten.game()?.scene.isActive('sea') === true);
await sleep(1500);

const world = () => page.evaluate(() => {
  const s = window.piraten.session; const v = s.sampleView();
  const me = v.ships.find((x) => x.id === s.selfId);
  const others = v.ships.filter((x) => x.id !== s.selfId).map((x) => ({ ...x, kind: s.ships.get(x.id)?.kind, name: s.ships.get(x.id)?.name }));
  const toasts = [...document.querySelectorAll('.toast')].map((t) => t.textContent);
  return { me, others, balls: v.balls.length, wind: v.wind, you: s.you, toasts };
});
let w = await world();
log('Start: Rumpf', w.me.hp, 'geschützt', w.me.p === 1, '| Schiffe auf See:', w.others.map((o) => o.kind).sort().join(','));
log('Im Hafenbecken (Hinweis sichtbar):', await page.isVisible('#port-hint'), '-', await page.textContent('#port-hint-button'));
await page.screenshot({ path: `${OUT}/e3-start.png` });
await page.keyboard.press('KeyH'); await page.waitForSelector('#port:not([hidden])'); await page.keyboard.press('Escape');
// Im Hafen feuern geht nicht.
await page.keyboard.press('Space'); await sleep(300);
if ((await world()).balls !== 0) fail('im Hafenbecken wurde gefeuert');

// Jagd auf das nächste Handelsschiff, das nicht in einem Hafen liegt.
const ports = await page.evaluate(() => ({ ports: window.piraten.session.ports.map((p) => p.dock), range: window.piraten.session.tradeRange }));
const inBasin = (o) => ports.ports.some((d) => Math.hypot(o.x - d.x, o.y - d.y) < ports.range + 40);
let held = null; let sails = 0; let shots = 0; let sawBalls = 0; let shot1 = false; let wantedSeen = false;
const hold = async (key) => { if (held === key) return; if (held) await page.keyboard.up(held); if (key) await page.keyboard.down(key); held = key; };
const t0 = Date.now(); let sunk = false; let targetId = null;
while (Date.now() - t0 < 240000) {
  w = await world();
  if (!w.me) { await sleep(200); continue; }
  if (w.toasts.some((t) => t.includes('versenkt! Beute'))) { sunk = true; break; }
  sawBalls = Math.max(sawBalls, w.balls);
  wantedSeen ||= w.you.wanted;
  const merchants = w.others.filter((o) => o.kind === 'merchant' && !inBasin(o));
  let target = merchants.find((m) => m.id === targetId) ?? merchants.sort((a, b) => Math.hypot(a.x - w.me.x, a.y - w.me.y) - Math.hypot(b.x - w.me.x, b.y - w.me.y))[0];
  if (!target) { await hold(null); await sleep(300); continue; }
  targetId = target.id;
  const d = Math.hypot(target.x - w.me.x, target.y - w.me.y);
  const bearing = Math.atan2(target.y - w.me.y, target.x - w.me.x);
  const norm = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  // Erst abfangen (etwas vorhalten), dann längsseits gehen und mitfahren.
  let desired; let want = 2;
  if (d > 300) {
    const lead = d / 190;
    desired = Math.atan2(target.y + Math.sin(target.h) * target.v * lead - w.me.y, target.x + Math.cos(target.h) * target.v * lead - w.me.x);
  } else {
    const side = norm(bearing - target.h);
    desired = target.h + (d > 190 ? Math.max(-0.5, Math.min(0.5, side)) : d < 110 ? -Math.max(-0.4, Math.min(0.4, side)) : 0);
    const ahead = (w.me.x - target.x) * Math.cos(target.h) + (w.me.y - target.y) * Math.sin(target.h);
    want = ahead > 10 ? 1 : 2;
  }
  const diff = norm(desired - w.me.h);
  await hold(Math.abs(diff) < 0.1 ? null : diff > 0 ? 'ArrowRight' : 'ArrowLeft');
  while (sails < want) { await page.keyboard.press('ArrowUp'); sails++; }
  while (sails > want) { await page.keyboard.press('ArrowDown'); sails--; }
  const rel = norm(bearing - w.me.h);
  if (d < 380 && Math.abs(Math.abs(rel) - Math.PI / 2) < 0.3 && !inBasin(w.me)) {
    await page.keyboard.press(rel < 0 ? 'KeyQ' : 'KeyE'); shots++;
    if (!shot1) { await sleep(180); await page.screenshot({ path: `${OUT}/e3-feuer.png` }); shot1 = true; }
  }
  await sleep(70);
}
await hold(null);
w = await world();
log(`Jagd: ${Math.round((Date.now() - t0) / 1000)} s, ${shots} Breitseiten, Kugeln gleichzeitig bis ${sawBalls}, gesucht gesehen: ${wantedSeen}`);
log('Meldungen:', JSON.stringify(w.toasts));
log('Danach:', JSON.stringify(w.you), 'Rumpf', w.me?.hp);
if (!sunk) fail('kein Handelsschiff versenkt');
if (w.you.gold <= 100) fail('keine Beute bekommen');
await page.screenshot({ path: `${OUT}/e3-beute.png` });
if (errors.length) { fail('Fehler im Browser'); for (const e of errors.slice(0, 5)) log('  ', e); }
await browser.close();
const done = new Promise((r) => server.once('exit', r)); server.kill('SIGINT'); await done;
log(process.exitCode ? 'NICHT BESTANDEN' : 'BESTANDEN');
