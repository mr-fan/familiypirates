// Ereignisse auf See im Browser: Treibgut einsammeln, in einen Strudel geraten,
// von der Krake festgehalten werden und sie mit Breitseiten vertreiben.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = process.env.TEST_PORT ?? '3100';
const SAVE = `${OUT}/see/spielstand.json`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };
rmSync(`${OUT}/see`, { recursive: true, force: true }); mkdirSync(`${OUT}/see`, { recursive: true });
const captain = (id, name, x, y) => ({ id, name, token: String(id).repeat(32), look: id - 1, shipType: 'schaluppe', x, y, heading: 0, gold: 100, cargo: {}, hp: 100, bayId: id });
// Anna fährt mitten im Karibischen Meer, Ben liegt vor Port Royal.
writeFileSync(SAVE, JSON.stringify({ version: 1, nextId: 3, region: { west: -89, north: 27 }, players: [captain(1, 'Anna', 6400, 6400), captain(2, 'Ben', 5900, 4850)], island: { level: 0, have: { gold: 0, goods: {} }, contributions: {} } }));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: ROOT, env: { ...process.env, PORT, SAVE_FILE: SAVE, DATA_DIR: `${OUT}/data8` }, stdio: ['ignore', 'pipe', 'pipe'] });
server.stderr.on('data', (d) => log('   server!', d.toString().trim()));
setTimeout(() => { console.error('Zeit abgelaufen'); server.kill('SIGINT'); process.exit(2); }, 330000).unref();
await sleep(2500);
const browser = await chromium.launch();
const errors = [];
const open = async (name) => {
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text().slice(0, 200)}`); });
  // Merkt sich alle Meldungen, auch die schon wieder verschwundenen.
  await page.addInitScript(() => { window.said = []; new MutationObserver((all) => { for (const m of all) for (const n of m.addedNodes) if (n.classList?.contains('toast')) window.said.push(n.textContent); }).observe(document, { childList: true, subtree: true }); });
  await page.goto(`http://localhost:${PORT}`); await page.fill('#name', name); await page.click('#login-button');
  await page.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.game()?.scene.isActive('sea') === true);
  return page;
};
const anna = await open('Anna'); const ben = await open('Ben');
const said = (page, part) => page.evaluate((p) => window.said.filter((t) => t.includes(p)), part);
const look = () => anna.evaluate(() => { const s = window.piraten.session; const m = s.sampleShips().find((x) => x.id === s.selfId); return { me: m ? { x: m.x, y: m.y, h: m.h, hp: m.hp } : null, sea: s.sea, gold: s.you.gold, cargo: Object.values(s.you.cargo).reduce((a, b) => a + b, 0) }; });

// Einfacher Autopilot nur für den Test: auf ein Ziel zu, bis done() zutrifft.
let held = null;
const hold = async (key) => { if (held === key) return; if (held) await anna.keyboard.up(held); if (key) await anna.keyboard.down(key); held = key; };
await anna.keyboard.press('ArrowUp'); await anna.keyboard.press('ArrowUp');
const steer = async (pick, done, ms) => {
  const t0 = Date.now(); let wasAt = null;
  while (Date.now() - t0 < ms) {
    const now = await look();
    if (now.me && (await done(now, wasAt))) { await hold(null); return true; }
    const to = now.me ? pick(now) : null;
    if (to) {
      wasAt = to;
      let diff = Math.atan2(to.y - now.me.y, to.x - now.me.x) - now.me.h; while (diff > Math.PI) diff -= 2 * Math.PI; while (diff < -Math.PI) diff += 2 * Math.PI;
      await hold(Math.abs(diff) < 0.1 ? null : diff > 0 ? 'ArrowRight' : 'ArrowLeft');
    } else await hold(null);
    await sleep(60);
  }
  await hold(null);
  return false;
};
const nearest = (now, ok) => now.sea.filter(ok).sort((a, b) => Math.hypot(a.x - now.me.x, a.y - now.me.y) - Math.hypot(b.x - now.me.x, b.y - now.me.y))[0];
// Vor dem Rand der Karte kehrt das Schiff um, wenn gerade nichts zu sehen ist.
const home = (now) => (Math.hypot(now.me.x - 6400, now.me.y - 6400) > 1500 ? { x: 6400, y: 6400 } : null);

// --- Treibgut ---
const start = await look();
let shot = false; let sharks = false;
const fished = await steer((now) => nearest(now, (t) => t.kind === 'crate' || t.kind === 'barrel') ?? home(now), async (now) => {
  const near = nearest(now, (t) => t.kind === 'crate' || t.kind === 'barrel');
  if (!shot && near && Math.hypot(near.x - now.me.x, near.y - now.me.y) < 260) { shot = true; await anna.screenshot({ path: `${OUT}/see-treibgut.png` }); }
  return (await said(anna, 'aus dem Meer gefischt')).length > 0;
}, 60000);
const after = await look();
log('Treibgut:', (await said(anna, 'aus dem Meer gefischt'))[0], '| Gold', start.gold, '→', after.gold, '| Ladung', after.cargo);
const counts = () => anna.evaluate(() => window.piraten.sound.state.counts);
const heard = async (prefix) => Object.keys(await counts()).filter((f) => f.startsWith(prefix));
log('Geräusch dazu:', (await heard('treibgut_')).join(', '));
if ((await heard('treibgut_')).length === 0) fail('Beim Auffischen ist nichts zu hören');
if (!fished || (after.gold <= start.gold && after.cargo === 0)) fail('Anna hat kein Treibgut eingesammelt');
if ((await said(anna, 'Treibgut voraus')).length + (await said(anna, 'Wo Haie kreisen')).length === 0) fail('Das Treibgut wird beim ersten Mal nicht erklärt');

// --- Strudel ---
let loudest = 0;
shot = false;
const spun = await steer((now) => nearest(now, (t) => t.kind === 'whirlpool') ?? home(now), async (now) => {
  const pool = nearest(now, (t) => t.kind === 'whirlpool');
  loudest = Math.max(loudest, await anna.evaluate(() => window.piraten.sound.state.whirlpool?.volume ?? 0));
  if (!shot && pool && Math.hypot(pool.x - now.me.x, pool.y - now.me.y) < 240) { shot = true; await anna.screenshot({ path: `${OUT}/see-strudel.png` }); }
  if (!sharks && now.sea.some((t) => t.rich && Math.abs(t.x - now.me.x) < 550 && Math.abs(t.y - now.me.y) < 300)) { sharks = true; await anna.screenshot({ path: `${OUT}/see-haie.png` }); }
  return (await said(anna, 'ausgespuckt')).length > 0;
}, 100000);
log('Strudel:', (await said(anna, 'ausgespuckt'))[0] ?? 'nicht erreicht', '| Rumpf', Math.round((await look()).me?.hp ?? -1));
// Das Rauschen: erst leise, in der Nähe laut, danach wieder still.
log('Rauschen: lauteste Stelle', loudest.toFixed(2), '|', (await heard('strudel_loop_')).join(', '));
if (loudest < 0.3 || (await heard('strudel_loop_')).length === 0) fail('Der Strudel ist nicht zu hören, oder er wird nicht lauter');
if (!spun) fail('Der Strudel hat das Schiff nicht herumgewirbelt');

// --- Krake: Anna fährt ihr entgegen und feuert, sobald sie festhängt ---
const caught = await steer((now) => nearest(now, (t) => t.kind === 'kraken') ?? home(now), (now) => now.sea.some((t) => t.kind === 'kraken' && t.holds === 1), 120000);
if (!caught) fail('Die Krake hat das Schiff nicht festgehalten');
else {
  await sleep(900);
  await anna.screenshot({ path: `${OUT}/see-krake.png` });
  await ben.keyboard.press('KeyM'); await sleep(700); await ben.screenshot({ path: `${OUT}/see-krake-karte.png` });
  const before = (await look()).gold;
  const t0 = Date.now();
  while (Date.now() - t0 < 15000 && (await look()).sea.some((t) => t.kind === 'kraken')) { await anna.keyboard.press('Space'); await sleep(300); }
  await sleep(600);
  const gone = await look();
  log('Krake:', (await said(anna, 'Krake')).join(' | '), '| Gold', before, '→', gone.gold, '| Rumpf', Math.round(gone.me?.hp ?? -1));
  log('Geräusch dazu:', (await heard('krake_')).join(', '));
  if ((await heard('krake_')).length === 0) fail('Die Krake taucht lautlos auf');
  if ((await said(anna, 'Du hast die Krake vertrieben')).length !== 1 || gone.gold < before + 80) fail('Die Krake ließ sich nicht mit Breitseiten vertreiben');
  if ((await said(ben, 'Eine Krake hält das Schiff von Anna fest')).length !== 1) fail('Ben erfährt nicht, dass Anna Hilfe braucht');
  if ((gone.me?.hp ?? 0) <= 0) fail('Die Krake hat das Schiff versenkt');
}
log('Fehler:', errors.length, [...new Set(errors)].slice(0, 5));
if (errors.length) process.exitCode = 1;
await browser.close(); server.kill('SIGINT');
log(process.exitCode ? 'NICHT BESTANDEN' : 'BESTANDEN');
process.exit(process.exitCode ?? 0);
