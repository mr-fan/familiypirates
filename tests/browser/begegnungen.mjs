// Friedliche Begegnungen im Browser: Schiffbrüchige retten, Delfine, beim Marktschiff
// kaufen, dazu das Wetter. Mit BEGEGNUNGEN=wal (siehe wal_und_geist.mjs) stattdessen Wal und
// Geisterschiff. Aufgeteilt, damit in kurzer Zeit sicher jede einmal ausgelost wird.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = process.env.TEST_PORT ?? '3100';
const WHALES = process.env.BEGEGNUNGEN === 'wal';
const SAVE = `${OUT}/${WHALES ? 'wal' : 'begegnungen'}/spielstand.json`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };
rmSync(`${OUT}/${WHALES ? 'wal' : 'begegnungen'}`, { recursive: true, force: true }); mkdirSync(`${OUT}/${WHALES ? 'wal' : 'begegnungen'}`, { recursive: true });
writeFileSync(SAVE, JSON.stringify({ version: 1, nextId: 2, region: { west: -89, north: 27 }, players: [{ id: 1, name: 'Clara', token: '1'.repeat(32), look: 0, shipType: 'schaluppe', x: 6400, y: 6400, heading: 0, gold: 500, cargo: {}, hp: 100, bayId: 1 }], island: { level: 0, have: { gold: 0, goods: {} }, contributions: {} } }));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: ROOT, env: { ...process.env, PORT, SAVE_FILE: SAVE, DATA_DIR: `${OUT}/${WHALES ? 'data10' : 'data9'}` }, stdio: ['ignore', 'pipe', 'pipe'] });
server.stderr.on('data', (d) => log('   server!', d.toString().trim()));
setTimeout(() => { console.error('Zeit abgelaufen'); server.kill('SIGINT'); process.exit(2); }, 330000).unref();
await sleep(2500);
const browser = await chromium.launch();
const errors = [];
const open = async (name) => {
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text().slice(0, 200)}`); });
  await page.addInitScript(() => { window.said = []; new MutationObserver((all) => { for (const m of all) for (const n of m.addedNodes) if (n.classList?.contains('toast')) window.said.push(n.textContent); }).observe(document, { childList: true, subtree: true }); });
  await page.goto(`http://localhost:${PORT}`); await page.fill('#name', name); await page.click('#login-button');
  await page.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.game()?.scene.isActive('sea') === true);
  return page;
};
const clara = await open('Clara');
let held = null;
const hold = async (key) => { if (held === key) return; if (held) await clara.keyboard.up(held); if (key) await clara.keyboard.down(key); held = key; };
await clara.keyboard.press('ArrowUp'); await clara.keyboard.press('ArrowUp');
const seen = new Set(); const shots = new Set(); let bought = false; let stormy = false;
const wanted = WHALES ? ['whale', 'ghost'] : ['castaway', 'dolphins', 'market'];
const range = { castaway: 330, dolphins: 0, whale: 430, market: 190, ghost: 420 };
const t0 = Date.now();
while (Date.now() - t0 < 150000 && !(wanted.every((k) => shots.has(k)) && (shots.has('storm') || shots.has('calm')) && (WHALES || (bought && seen.has('rettung-an-bord'))))) {
  const s = await clara.evaluate(() => { const p = window.piraten.session; const m = p.sampleShips().find((x) => x.id === p.selfId); return { me: m && { x: m.x, y: m.y, h: m.h }, sea: p.sea, weather: p.weather, guest: p.you.guest, cargo: Object.values(p.you.cargo).reduce((a, b) => a + b, 0) }; });
  if (!s.me) { await sleep(200); continue; }
  if (s.weather === 'storm') stormy ||= await clara.evaluate(() => window.piraten.sound.state.ambience.startsWith('sturm_loop_'));
  if (s.guest) seen.add('rettung-an-bord');
  const one = s.sea.filter((t) => wanted.includes(t.kind)).sort((a, b) => Math.hypot(a.x - s.me.x, a.y - s.me.y) - Math.hypot(b.x - s.me.x, b.y - s.me.y))[0];
  if (one) {
    const away = Math.hypot(one.x - s.me.x, one.y - s.me.y);
    seen.add(one.kind);
    if (!shots.has(one.kind) && (one.kind === 'dolphins' ? one.follows : away < range[one.kind])) { shots.add(one.kind); await sleep(one.kind === 'whale' ? 1500 : one.kind === 'castaway' ? 0 : 900); await clara.screenshot({ path: `${OUT}/begegnung-${one.kind}.png` }); }
    if (one.kind === 'market' && away < 190 && !bought) {
      const before = s.cargo;
      if (await clara.locator('#market-hint').isVisible()) { await clara.keyboard.press('KeyH'); await sleep(500); bought = (await clara.evaluate(() => Object.values(window.piraten.session.you.cargo).reduce((a, b) => a + b, 0))) > before; }
    }
  }
  if (s.weather && !shots.has(s.weather)) { await sleep(3500); shots.add(s.weather); await clara.screenshot({ path: `${OUT}/wetter-${s.weather}.png` }); }
  // Auf Wunsch hin, beim Wal aber mit Abstand vorbei. Am Rand der Gegend zurück.
  let to = one && !(one.kind === 'whale' && Math.hypot(one.x - s.me.x, one.y - s.me.y) < 380) && !one.follows ? one : null;
  if (!to && Math.hypot(s.me.x - 6400, s.me.y - 6400) > 1300) to = { x: 6400, y: 6400 };
  if (to) { let d = Math.atan2(to.y - s.me.y, to.x - s.me.x) - s.me.h; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; await hold(Math.abs(d) < 0.12 ? null : d > 0 ? 'ArrowRight' : 'ArrowLeft'); } else await hold(null);
  await sleep(60);
}
await hold(null);
log('Gesehen:', [...seen].join(', '), '| Bilder:', [...shots].join(', '), '| gekauft:', bought, '| Sekunden:', Math.round((Date.now() - t0) / 1000));
for (const kind of wanted) if (!shots.has(kind)) fail(`Clara hat nichts Nahes gesehen von: ${kind}`);
if (!WHALES && !bought) fail('Beim Marktschiff ließ sich nichts kaufen');
if (!WHALES && !seen.has('rettung-an-bord')) fail('Kein Schiffbrüchiger kam an Bord');
// Kam der Sturm als Letztes, lädt sein Geräusch vielleicht noch.
if (shots.has('storm') && !stormy) stormy = await clara.waitForFunction(() => window.piraten.sound.state.ambience.startsWith('sturm_loop_'), null, { timeout: 6000 }).then(() => true, () => false);
if (!shots.has('storm') && !shots.has('calm')) fail('Weder Sturm noch Flaute');
const noises = await clara.evaluate(() => window.piraten.sound.state.counts);
log('Gehört:', Object.entries(noises).map(([file, n]) => `${file} ${n}`).join(', '), '| Sturm:', stormy);
for (const file of WHALES ? ['wal_', 'geisterschiff_'] : ['delfine_', 'marktschiff', 'schiffbruechige']) if (!Object.keys(noises).some((name) => name.startsWith(file))) fail(`Nicht zu hören: ${file}`);
if (shots.has('storm') && !stormy) fail('Der Sturm ist nicht zu hören');
log('Meldungen:', (await clara.evaluate(() => [...new Set(window.said)])).slice(0, 14).join(' | '));
log('Fehler:', errors.length, [...new Set(errors)].slice(0, 5));
if (errors.length) process.exitCode = 1;
await browser.close(); server.kill('SIGINT');
log(process.exitCode ? 'NICHT BESTANDEN' : 'BESTANDEN');
process.exit(process.exitCode ?? 0);
