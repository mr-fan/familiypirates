// Die große Karte im Browser: ein Spielstand von der kleinen Karte zieht um,
// das Fracht-Fenster zeigt die Ladung, und ein Versteck wird beansprucht.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = process.env.TEST_PORT ?? '3100';
const SAVE = `${OUT}/karte/spielstand.json`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };
rmSync(`${OUT}/karte`, { recursive: true, force: true }); mkdirSync(`${OUT}/karte`, { recursive: true });
// Ein Spielstand, wie ihn Etappe 6 geschrieben hat: ohne Angabe des Kartenausschnitts.
// Ben liegt im Becken von Port Royal. Anna liegt dort, wo auf der großen Karte das
// Versteck am Kap Gracias a Dios ist (auf der kleinen Karte war das außerhalb).
writeFileSync(SAVE, JSON.stringify({ version: 1, nextId: 3, players: [
  { id: 1, name: 'Anna', token: 'a'.repeat(32), look: 0, shipType: 'schaluppe', x: 47 * 64 - 72 * 64, y: 97 * 64 - 40 * 64, heading: 0, gold: 500, cargo: { holz: 12, zucker: 3 }, hp: 100, bayId: 1, buildings: { haupthaus: 2, lager: 1 }, storage: { holz: 4, kanonen: 2 } },
  { id: 2, name: 'Ben', token: 'b'.repeat(32), look: 1, shipType: 'schaluppe', x: 1600, y: 2253, heading: 0, gold: 55, cargo: {}, hp: 100, bayId: 2 },
], island: { level: 0, have: { gold: 0, goods: {} }, contributions: {} } }));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: ROOT, env: { ...process.env, PORT, SAVE_FILE: SAVE, SPIELLEITER: '4711' }, stdio: ['ignore', 'pipe', 'pipe'] });
server.stderr.on('data', (d) => log('   server!', d.toString().trim()));
setTimeout(() => { console.error('Zeit abgelaufen'); server.kill('SIGINT'); process.exit(2); }, 200000).unref();
await sleep(2500);
const browser = await chromium.launch();
const errors = [];
async function captain(name) {
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text().slice(0, 200)}`); });
  const started = Date.now();
  await page.goto(`http://localhost:${PORT}`); await page.fill('#name', name); await page.click('#login-button');
  await page.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.session.sampleShips().length > 0 && window.piraten.game()?.scene.isActive('sea') === true);
  await page.waitForSelector('canvas');
  log(`${name} ist an Bord nach ${Date.now() - started} ms`);
  return page;
}
const s = (page, expr) => page.evaluate(`(() => { const s = window.piraten.session; return ${expr}; })()`);
const ben = await captain('Ben');
const anna = await captain('Anna');

// --- Die Karte ---
const world = await s(ben, '({ width: s.world.width, height: s.world.height, ports: s.ports.map((p) => p.name), hideouts: s.hideouts.length, bays: s.bays.length })');
log('Karte:', JSON.stringify(world));
if (world.width !== 248 || world.height !== 144 || world.ports.length !== 15 || world.hideouts < 15) fail('Die große Karte ist nicht angekommen');
for (const name of ['Havanna', 'Willemstad', 'Cartagena', 'Bridgetown']) if (!world.ports.includes(name)) fail(`Der Hafen ${name} fehlt`);

// --- Ben: der alte Spielstand liegt wieder vor Port Royal ---
await ben.waitForSelector('#port-hint:not([hidden])', { timeout: 6000 }).catch(() => fail('Ben liegt nicht mehr im Hafenbecken'));
const benHint = (await ben.textContent('#port-hint-button')).trim();
log('Ben:', benHint, JSON.stringify(await s(ben, '(() => { const me = s.sampleShips().find((x) => x.id === s.selfId); return { x: me.x, y: me.y }; })()')));
if (!benHint.includes('Port Royal')) fail('Ben ist nicht vor Port Royal');
await ben.screenshot({ path: `${OUT}/karte-port-royal.png` });

// --- Anna: Fracht-Fenster mit Taste F ---
if (!(await anna.textContent('#map-button-label')).includes('Fracht')) fail('Der Knopf heißt nicht Fracht');
await sleep(800);
await anna.keyboard.press('KeyF');
await anna.waitForSelector('#map:not([hidden])', { timeout: 3000 }).catch(() => fail('F öffnet das Fracht-Fenster nicht'));
const cargo = await anna.evaluate(() => ({
  status: document.querySelector('#cargo-status').textContent,
  goods: [...document.querySelectorAll('.cargo-good')].map((box) => `${box.querySelector('strong').textContent} ${box.querySelector('span').textContent}${box.classList.contains('none') ? ' (leer)' : ''}`),
  storage: document.querySelector('#cargo-storage').textContent,
  title: document.querySelector('#map-title').textContent,
}));
log('Fracht:', JSON.stringify(cargo));
// 500 Gold aus dem Spielstand und 20 aus der Kapitänsprüfung: Das Haupthaus steht schon.
if (!cargo.status.includes('Gold: 520') || !cargo.status.includes('15 von 20')) fail('Die Übersicht stimmt nicht');
if (!cargo.goods.includes('12 Holz') || !cargo.goods.includes('3 Zucker') || !cargo.goods.includes('0 Tabak (leer)')) fail('Die Waren stimmen nicht');
if (!cargo.storage.includes('4 Holz') || !cargo.storage.includes('2 Kanonen')) fail('Das Lager der Bucht fehlt');
if (!cargo.title.includes('drei Teilen')) fail('Die Schatzkarte fehlt im Fracht-Fenster');
await anna.screenshot({ path: `${OUT}/karte-fracht.png` });
await anna.keyboard.press('KeyK'); await sleep(200);
if (!(await anna.isHidden('#map'))) fail('K schließt das Fracht-Fenster nicht');

// --- Anna: das Versteck beanspruchen ---
await anna.waitForSelector('#hideout-hint:not([hidden])', { timeout: 6000 }).catch(() => fail('Kein Hinweis auf das Versteck'));
const before = (await anna.textContent('#hideout-hint-button')).trim();
log('Hinweis:', before);
if (!before.includes('Kap Gracias a Dios') || !before.includes('Taste H') || !before.includes('150 Gold')) fail('Der Hinweis nennt Versteck, Taste oder Preis nicht');
if (await s(anna, 's.you.maxHideouts') !== 1) fail('Mit Haupthaus Stufe 2 sollte ein Versteck erlaubt sein');
await anna.screenshot({ path: `${OUT}/karte-versteck-frei.png` });
await anna.keyboard.press('KeyH');
await anna.waitForFunction(() => window.piraten.session.you.hideouts.length === 1, null, { timeout: 4000 }).catch(() => fail('H beansprucht das Versteck nicht'));
await sleep(600);
const after = (await anna.textContent('#hideout-hint-button')).trim();
log('Danach:', after, '| Gold', await s(anna, 's.you.gold'), '| Holz', await s(anna, 's.you.cargo.holz'));
if (!after.startsWith('Dein Versteck')) fail('Der Hinweis zeigt das eigene Versteck nicht');
if ((await s(anna, 's.you.gold')) !== 370 || (await s(anna, 's.you.cargo.holz')) !== 2) fail('Der Preis wurde nicht richtig abgezogen');
// Ben erfährt davon.
await ben.waitForFunction(() => window.piraten.session.hideouts.some((h) => h.ownerName === 'Anna'), null, { timeout: 4000 }).catch(() => fail('Ben sieht Annas Versteck nicht'));
if (!(await ben.evaluate(() => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('Kap Gracias a Dios'))))) fail('Ben bekommt keine Meldung');
await anna.screenshot({ path: `${OUT}/karte-versteck.png` });

// --- Segeln geht, und die Seekarte zeigt die ganze Karibik ---
const p0 = await s(anna, '(() => { const me = s.sampleShips().find((x) => x.id === s.selfId); return { x: me.x, y: me.y }; })()');
await anna.keyboard.press('ArrowUp'); await anna.keyboard.press('ArrowUp'); await sleep(4000);
const p1 = await s(anna, '(() => { const me = s.sampleShips().find((x) => x.id === s.selfId); return { x: me.x, y: me.y }; })()');
log('Gefahren:', Math.round(Math.hypot(p1.x - p0.x, p1.y - p0.y)), 'Pixel');
if (Math.hypot(p1.x - p0.x, p1.y - p0.y) < 100) fail('Das Schiff kommt nicht voran');
const fps = await anna.evaluate(() => new Promise((resolve) => { let n = 0; const t = performance.now(); const tick = () => { n++; if (performance.now() - t < 3000) requestAnimationFrame(tick); else resolve(Math.round(n / 3)); }; requestAnimationFrame(tick); }));
log('Bilder je Sekunde beim Segeln:', fps);
log('Fehler:', errors.length, [...new Set(errors)].slice(0, 6));
if (errors.length) process.exitCode = 1;
await browser.close(); server.kill('SIGINT');
log(process.exitCode ? 'NICHT BESTANDEN' : 'BESTANDEN');
process.exit(process.exitCode ?? 0);
