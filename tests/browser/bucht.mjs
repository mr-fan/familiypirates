import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { writeFileSync, readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = process.env.TEST_PORT ?? '3100'; const URL = `http://localhost:${PORT}`;
const SAVE = `${OUT}/save-base.json`;
const log = (...a) => console.log(...a);
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Zwei Kapitäne mit Gold und Waren: Anna in Port Royal, Ben auf Tortuga.
const captain = (id, name, x, y, cargo, extra = {}) => ({ id, name, token: String(id).repeat(32).slice(0, 32).replace(/[^0-9a-f]/g, 'a'), look: id - 1, shipType: 'schaluppe', x, y, heading: 0, gold: 3000, cargo, hp: 100, ...extra });
writeFileSync(SAVE, JSON.stringify({ version: 1, nextId: 3, players: [
  captain(1, 'Anna', 1600, 2253, { holz: 27 }, { crew: 6, upgrades: { laderaum: 1 } }),
  captain(2, 'Ben', 3904, 864, { holz: 12, tuch: 6, kanonen: 2 }, { buildings: { haupthaus: 2, werft: 2 } }),
] }));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: ROOT, env: { ...process.env, PORT, SAVE_FILE: SAVE }, stdio: ['ignore', 'pipe', 'pipe'] });
server.stdout.on('data', (d) => { for (const l of d.toString().split('\n')) if (l.includes('Spielstand geladen') || l.includes('ACHTUNG')) log('   server>', l.trim()); });
server.stderr.on('data', (d) => log('   server!', d.toString().trim()));
process.on('exit', () => server.kill('SIGINT'));
await sleep(2500);
const browser = await chromium.launch();
const errors = [];
async function open(name) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
  await page.goto(URL); await page.fill('#name', name); await page.click('#login-button');
  await page.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.session.sampleShips().length > 0 && window.piraten.game()?.scene.isActive('sea') === true);
  await sleep(600);
  return page;
}
const you = (page) => page.evaluate(() => window.piraten.session.you);
const me = (page) => page.evaluate(() => { const s = window.piraten.session; return s.sampleShips().find((x) => x.id === s.selfId); });
// Die Orte in diesem Durchlauf stehen in den Koordinaten der ersten, kleinen Karte, so wie im alten Spielstand oben.
// Der Server rückt den Spielstand beim Laden an seinen Platz auf der großen Karte. Feste Ziele bekommen hier dieselbe Verschiebung.
const MAP_SHIFT = { x: 72 * 64, y: 40 * 64 };
async function sailTo(page, tx, ty, reach = 90, timeoutMs = 90000) {
  const t0 = Date.now(); let held = null; let sails = 0;
  const hold = async (key) => { if (held === key) return; if (held) await page.keyboard.up(held); if (key) await page.keyboard.down(key); held = key; };
  for (;;) {
    const s = await me(page); const dist = Math.hypot(tx - s.x, ty - s.y);
    if (dist < reach) break;
    if (Date.now() - t0 > timeoutMs) { fail(`Ziel nicht erreicht, noch ${Math.round(dist)} px`); break; }
    let diff = Math.atan2(ty - s.y, tx - s.x) - s.h; while (diff > Math.PI) diff -= 2 * Math.PI; while (diff < -Math.PI) diff += 2 * Math.PI;
    await hold(Math.abs(diff) < 0.08 ? null : diff > 0 ? 'ArrowRight' : 'ArrowLeft');
    const want = Math.abs(diff) > 1.2 || dist < 200 ? 1 : 2;
    while (sails < want) { await page.keyboard.press('ArrowUp'); sails++; }
    while (sails > want) { await page.keyboard.press('ArrowDown'); sails--; }
    await sleep(60);
  }
  await hold(null); while (sails > 0) { await page.keyboard.press('ArrowDown'); sails--; }
}

// --- Anna in Port Royal: Werft und Taverne ---
const anna = await open('Anna');
let y = await you(anna);
log('Anna:', `Gold ${y.gold}, Crew ${y.crew}/${y.maxCrew}, Bucht ${y.bayId}, Ausbau bis Stufe ${y.maxUpgradeLevel}`);
await anna.keyboard.press('KeyH'); await anna.waitForSelector('#port:not([hidden])');
log('Festung-Knopf in Port Royal sichtbar:', await anna.isVisible('#go-island'));
await anna.click('#go-harbor'); await sleep(400);
if (await anna.isVisible('#port-yard') || await anna.isVisible('#port-harbor')) throw new Error('Tafeln sind ohne Klick offen');
await anna.screenshot({ path: `${OUT}/e4-hafen-frei.png` });
await anna.click('#open-yard'); await sleep(300);
await anna.click('.build-row[data-id="rumpf"] button');
await anna.waitForFunction(() => window.piraten.session.you.upgrades.rumpf === 1);
await anna.click('.build-row[data-id="rumpf"] button').catch(() => {});
await sleep(300);
log('Zweite Stufe ohne eigene Werft:', (await you(anna)).upgrades.rumpf, '|', await anna.textContent('.build-row[data-id="rumpf"] .build-cost'));
await anna.screenshot({ path: `${OUT}/e4-werft.png` });
await anna.keyboard.press('Escape'); // klappt die Tafel zu
if (await anna.isVisible('#port-yard')) throw new Error('Esc klappt die Werft nicht zu');
await anna.keyboard.press('Escape'); // zurück zur Stadt
await anna.click('#go-tavern'); await sleep(300);
await anna.screenshot({ path: `${OUT}/e4-taverne-frei.png` });
await anna.click('#open-crew'); await sleep(300);
await anna.click('.crew-buttons button:nth-child(2)');
await anna.waitForFunction(() => window.piraten.session.you.crew === 10);
await anna.screenshot({ path: `${OUT}/e4-taverne.png` });
y = await you(anna);
log('Nach Werft und Taverne:', `Gold ${y.gold}, Crew ${y.crew}/${y.maxCrew}, Holz ${y.cargo.holz}, Rumpf-Stufe ${y.upgrades.rumpf}`);
await anna.click('#port-leave');

// --- Zur eigenen Bucht (Bluefields Bay) ---
const bays = await anna.evaluate(() => window.piraten.session.bays);
const home = bays.find((b) => b.id === y.bayId);
log('Annas Bucht:', home.name, '| Besitzer laut Karte:', bays.map((b) => `${b.name}=${b.ownerName || 'frei'}`).join(', '));
await sailTo(anna, 1500 + MAP_SHIFT.x, 2420 + MAP_SHIFT.y, 80); // erst nach Süden aus dem Hafen, dann nach Westen
await sailTo(anna, home.dock.x, home.dock.y, 70);
await anna.waitForSelector('#bay-hint:not([hidden])', { timeout: 5000 });
log('Hinweis:', await anna.textContent('#bay-hint-button'));
await anna.screenshot({ path: `${OUT}/e4-bucht-leer.png` });
await anna.keyboard.press('KeyH'); await anna.waitForSelector('#bay:not([hidden])');
await anna.screenshot({ path: `${OUT}/e4-bucht-neu.png` });
if (await anna.isVisible('#bay-build')) throw new Error('Gebäude-Tafel ist ohne Klick offen');
await anna.click('#open-buildings'); await sleep(300);
for (const id of ['haupthaus', 'steg', 'lager']) {
  await anna.click(`#bay-buildings .build-row[data-id="${id}"] button`);
  await anna.waitForFunction((b) => window.piraten.session.you.buildings[b] === 1, id);
}
y = await you(anna);
log('Gebaut:', JSON.stringify(y.buildings), '| Ladung:', JSON.stringify(y.cargo), '| Lagerplatz:', y.storageCapacity);
await anna.click('#bay-build .panel-close'); await anna.click('#open-storage'); await sleep(300);
await anna.click('#bay-storage .amounts button:nth-of-type(2)'); // Menge 5
await anna.click('#bay-storage tr[data-good="holz"] td:nth-child(4) button');
await anna.waitForFunction(() => window.piraten.session.you.storage.holz > 0);
await anna.screenshot({ path: `${OUT}/e4-bucht-fenster.png` });
y = await you(anna);
log('Lager:', JSON.stringify(y.storage), '| an Bord:', JSON.stringify(y.cargo));
// Was nicht geht, meldet der Server im Fenster.
await anna.evaluate(() => window.piraten.session.build('lager'));
await sleep(300);
log('Lager Stufe 2 ohne größeres Haupthaus:', (await anna.textContent('#bay-message')) || '(gebaut)');
await anna.click('#bay-leave'); await sleep(500);
await anna.screenshot({ path: `${OUT}/e4-bucht-karte.png` });

// --- Ben auf Tortuga: Pirateninsel ---
const ben = await open('Ben');
await ben.keyboard.press('KeyH'); await ben.waitForSelector('#port:not([hidden])');
log('Tortuga: Gouverneur sichtbar:', await ben.isVisible('#go-governor'), '| Festung sichtbar:', await ben.isVisible('#go-island'));
// Ben hat eine Werft der Stufe 2 und kauft eine Brigg.
await ben.click('#go-harbor'); await ben.click('#open-yard'); await sleep(400);
log('Fregatte für Ben:', await ben.textContent('.ship-row[data-ship="fregatte"] .build-cost'));
await ben.click('.ship-row[data-ship="brigg"] button');
await ben.waitForFunction(() => window.piraten.session.you.shipType === 'brigg');
const benShip = await ben.evaluate(() => { const s = window.piraten.session; return { you: s.you.shipType, capacity: s.you.capacity, maxCrew: s.you.maxCrew, model: s.ships.get(s.selfId).model, maxHp: s.ships.get(s.selfId).maxHp }; });
log('Ben nach dem Kauf:', JSON.stringify(benShip));
await ben.screenshot({ path: `${OUT}/e4-brigg-gekauft.png` });
await ben.click('#port-back');
await ben.screenshot({ path: `${OUT}/e4-tortuga-frei.png` });
await ben.click('#go-island'); await sleep(300);
await ben.click('.island-row[data-what="gold"] .island-buttons button:nth-child(2)'); // +50
await ben.click('.island-row[data-what="kanonen"] .island-buttons button:last-child'); // alles
await ben.waitForFunction(() => window.piraten.session.island.have.goods.kanonen === 2);
await ben.screenshot({ path: `${OUT}/e4-festung.png` });
const seenByAnna = await anna.evaluate(() => window.piraten.session.island);
log('Insel aus Annas Sicht:', JSON.stringify({ level: seenByAnna.level, have: seenByAnna.have, contributions: seenByAnna.contributions }));
await ben.click('.island-row[data-what="gold"] .island-buttons button:last-child');
await sleep(500);
const island = await ben.evaluate(() => window.piraten.session.island);
log('Nach weiterem Einzahlen: Gold', island.have.gold, 'von', island.need.gold, '| Kanonen', island.have.goods.kanonen, 'von', island.need.goods.kanonen, '| Stufe', island.level);

if (errors.length) { fail('Fehler im Browser'); for (const e of errors.slice(0, 6)) log('  ', e); }
await browser.close();
const done = new Promise((r) => server.once('exit', r)); server.kill('SIGINT'); await done;
const saved = JSON.parse(readFileSync(SAVE, 'utf8'));
log('Gespeichert:', JSON.stringify(saved.players.map((p) => ({ n: p.name, up: p.upgrades, crew: p.crew, bay: p.bayId, b: p.buildings, s: p.storage }))), 'Insel:', JSON.stringify(saved.island.have));
log(process.exitCode ? 'NICHT BESTANDEN' : 'BESTANDEN');
