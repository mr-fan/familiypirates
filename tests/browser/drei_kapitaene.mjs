import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const URL = process.argv[2] ?? 'http://localhost:3100';
const OUT = process.argv[3] ?? '.';
const log = (...a) => console.log(...a);
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };

const browser = await chromium.launch();
const errors = [];
async function open(name, size = { width: 1280, height: 720 }) {
  const context = await browser.newContext({ viewport: size });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${name} [${m.type()}]: ${m.text()}`); });
  await page.goto(URL);
  await page.fill('#name', name);
  await page.click('#login-button');
  await page.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.session.sampleShips().length > 0 && window.piraten.game()?.scene.isActive('sea') === true, null, { timeout: 10000 });
  return page;
}
const ships = (page) => page.evaluate(() => {
  const s = window.piraten.session;
  const players = [...s.ships.values()].filter((x) => x.kind === 'player');
  return { self: s.selfId, players, ships: s.sampleShips().filter((x) => players.some((p) => p.id === x.id)) };
});

const anna = await open('Anna');
const ben = await open('Ben', { width: 1366, height: 768 });
const papa = await open('Papa', { width: 1920, height: 1080 });
await anna.waitForTimeout(800);

for (const [n, p] of [['Anna', anna], ['Ben', ben], ['Papa', papa]]) {
  const s = await ships(p);
  log(n, 'sieht', s.ships.length, 'Schiffe,', s.players.map((x) => x.name).join(', '));
  if (s.ships.length !== 3) fail(`${n} sieht nicht 3 Schiffe`);
}
await anna.screenshot({ path: `${OUT}/01-start-anna.png` });

// Anna setzt volle Segel und steuert nach rechts, Ben fährt geradeaus.
const before = await ships(anna);
await anna.keyboard.press('KeyW'); await anna.keyboard.press('KeyW');
await ben.keyboard.press('ArrowUp'); await ben.keyboard.press('ArrowUp');
await anna.keyboard.down('KeyD');
await anna.waitForTimeout(1500);
await anna.keyboard.up('KeyD');
await anna.waitForTimeout(3500);
const after = await ships(papa);
for (const id of [before.self]) {
  const a = before.ships.find((s) => s.id === id), b = after.ships.find((s) => s.id === id);
  log('Anna bewegt (aus Papas Sicht):', Math.round(Math.hypot(b.x - a.x, b.y - a.y)), 'px, Kurs', a.h.toFixed(2), '->', b.h.toFixed(2), 'Tempo', b.v);
  if (Math.hypot(b.x - a.x, b.y - a.y) < 200) fail('Anna hat sich kaum bewegt');
}
await anna.screenshot({ path: `${OUT}/02-fahrt-anna.png` });
await papa.screenshot({ path: `${OUT}/03-fahrt-papa.png` });

// Flüssigkeit: Bildabstände und Sprünge der eigenen Position über 3 Sekunden.
const smooth = await ben.evaluate(() => new Promise((resolve) => {
  const s = window.piraten.session; const frames = []; const steps = []; let last = performance.now(); let prev = null; const t0 = last;
  function f(now) {
    frames.push(now - last); last = now;
    const me = s.sampleShips().find((x) => x.id === s.selfId);
    if (me && prev) steps.push(Math.hypot(me.x - prev.x, me.y - prev.y));
    prev = me;
    if (now - t0 < 3000) requestAnimationFrame(f); else resolve({ n: frames.length, maxFrame: Math.max(...frames), avgStep: steps.reduce((a, b) => a + b, 0) / steps.length, maxStep: Math.max(...steps), minStep: Math.min(...steps) });
  }
  requestAnimationFrame(f);
}));
log('Ben, 3 s volle Fahrt:', JSON.stringify(smooth));

// Ben steigt aus (Fenster zu) und wieder ein.
const benBefore = (await ships(ben)).ships.find((s) => s.id === (before.players.find((p) => p.name === 'Ben')?.id ?? -1));
const benState = await ships(ben);
const benShip = benState.ships.find((s) => s.id === benState.self);
const benStorage = await ben.context().storageState();
await ben.context().close();
await anna.waitForTimeout(700);
let s = await ships(anna);
log('Nach Bens Ausstieg sieht Anna', s.ships.length, 'Schiffe');
if (s.ships.length !== 2) fail('Bens Schiff ist nicht verschwunden');

const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, storageState: benStorage });
const ben2 = await ctx.newPage();
ben2.on('pageerror', (e) => errors.push(`Ben2: ${e.message}`));
await ben2.goto(URL);
log('Name vorbelegt:', await ben2.inputValue('#name'));
await ben2.click('#login-button');
await ben2.waitForFunction(() => { const s = window.piraten.session; return s.phase === 'playing' && [...s.ships.values()].filter((x) => x.kind === 'player').length === 3 && s.sampleShips().length >= 3; }, null, { timeout: 10000 });
const back = await ships(ben2);
const mine = back.ships.find((x) => x.id === back.self);
log('Ben wieder da: gleiche Nummer', back.self === benState.self, ', Abstand zur alten Position', Math.round(Math.hypot(mine.x - benShip.x, mine.y - benShip.y)), 'px');
if (back.self !== benState.self) fail('Ben hat ein neues Schiff bekommen');
await ben2.screenshot({ path: `${OUT}/04-ben-zurueck.png` });

// Ein vierter Kapitän passt noch hinein, ein fünfter nicht mehr.
const vier = await open('Vierter');
log('Vierter an Bord, Farbe:', await vier.evaluate(() => { const s = window.piraten.session; return s.ships.get(s.selfId).look; }));
const c4 = await browser.newContext(); const p4 = await c4.newPage();
await p4.goto(URL); await p4.fill('#name', 'Fünfter'); await p4.click('#login-button');
await p4.waitForFunction(() => document.getElementById('login-error').textContent.length > 0);
log('Fünfter:', await p4.textContent('#login-error'));
// Gleicher Name wie ein Spieler, der gerade spielt.
await p4.fill('#name', 'anna'); await p4.click('#login-button');
await p4.waitForFunction(() => document.getElementById('login-error').textContent.includes('Namen'));
log('Doppelter Name:', await p4.textContent('#login-error'));
await p4.screenshot({ path: `${OUT}/05-voll.png` });

if (errors.length) { log('Konsole:'); for (const e of errors) log('  ', e); }
await browser.close();
log(process.exitCode ? 'NICHT BESTANDEN' : 'BESTANDEN');
