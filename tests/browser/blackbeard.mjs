// Etappe 6 im Browser: Ansehen, Kaperbrief, Rangliste, Schatzflotten-Bild, Überfall des bösen Piraten.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = process.env.TEST_PORT ?? '3100'; const URL = `http://localhost:${PORT}`;
const SAVE = `${OUT}/save-campaign.json`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };
writeFileSync(SAVE, JSON.stringify({ version: 1, nextId: 3, players: [
  { id: 1, name: 'Anna', token: 'd'.repeat(31) + '1', look: 0, shipType: 'brigg', x: 1600, y: 2253, heading: 0, gold: 1000, cargo: {}, hp: 150, bayId: 1,
    buildings: { haupthaus: 2, lager: 2, tuerme: 1, mauer: 1 }, storage: { holz: 12, tuch: 8 }, reputation: { england: -15, spanien: 20, frankreich: 0, holland: 0 },
    deeds: { loot: 340, pirates: 3, treasures: 1, relatives: 1, galleons: 0, boss: 0 } },
  { id: 2, name: 'Ben', token: 'd'.repeat(31) + '2', look: 1, shipType: 'schaluppe', x: 1700, y: 2300, heading: 0, gold: 200, cargo: {}, hp: 100, deeds: { loot: 120, pirates: 1, treasures: 0, relatives: 0, galleons: 0, boss: 0 } },
], island: { level: 1, have: { gold: 0, goods: {} }, contributions: { Anna: { gold: 150, goods: { holz: 10 } } } } }));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: ROOT, env: { ...process.env, PORT, SAVE_FILE: SAVE, DATA_DIR: `${OUT}/data6` }, stdio: ['ignore', 'ignore', 'pipe'] });
server.stderr.on('data', (d) => log('   server!', d.toString().trim()));
const stop = () => { try { server.kill('SIGINT'); } catch {} };
process.on('exit', stop);
setTimeout(() => { console.error('Zeit abgelaufen'); stop(); process.exit(2); }, 330000).unref();
await sleep(2500);
const browser = await chromium.launch();
const errors = [];
async function open(name) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text().slice(0, 200)}`); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  await page.goto(URL); await page.fill('#name', name); await page.click('#login-button');
  await page.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.session.sampleShips().length > 0 && window.piraten.game()?.scene.isActive('sea') === true);
  await sleep(800);
  return page;
}
const you = (page) => page.evaluate(() => window.piraten.session.you);
/** Blackbeard ruft etwas dieser Sorte. */
const shouts = (page, kind) => page.waitForFunction((k) => Object.keys(window.piraten.sound.state.counts).some((name) => name.startsWith(`stimmen/blackbeard/${k}_`)), kind, { timeout: 8000 }).then(() => log('Blackbeard ruft:', kind)).catch(() => fail(`Blackbeard ist nicht zu hören: ${kind}`));
const boss = (page) => page.evaluate(() => window.piraten.session.boss);
const lookAt = async (page, x, y, name, zoom = 1) => {
  await page.evaluate(([x, y, zoom]) => { const sc = window.piraten.game().scene.getScene('sea'); sc.scene.pause(); sc.cameras.main.setZoom(zoom); sc.cameras.main.centerOn(x, y); }, [x, y, zoom]);
  await sleep(400); await page.screenshot({ path: `${OUT}/${name}.png` });
  await page.evaluate(() => { const sc = window.piraten.game().scene.getScene('sea'); sc.cameras.main.setZoom(1); sc.scene.resume(); });
};

const anna = await open('Anna');
log('Ansehen:', JSON.stringify((await you(anna)).reputation), '| Briefe:', (await you(anna)).letters);
// Rangliste.
await anna.keyboard.press('KeyR'); await anna.waitForSelector('#ranking:not([hidden])'); await sleep(300);
log('Rangliste:', await anna.$$eval('#rank-rows tr', (rows) => rows.map((r) => [...r.children].slice(1, 4).map((c) => c.textContent).join(' | '))));
log('Bedrohung:', await anna.textContent('#rank-threat'));
await anna.screenshot({ path: `${OUT}/e6-rangliste.png` });
await anna.keyboard.press('Escape');
if (await anna.isVisible('#ranking')) fail('Esc schließt die Rangliste nicht');

// Gouverneur: Ansehen im Minus, begnadigen lassen, Kaperbrief kaufen.
await anna.keyboard.press('KeyH'); await anna.waitForSelector('#port:not([hidden])');
await anna.click('#go-governor'); await sleep(300);
if (await anna.isVisible('#port-governor')) fail('Gouverneur-Tafel ist ohne Klick offen');
await anna.click('#open-audience'); await sleep(400);
await anna.screenshot({ path: `${OUT}/e6-gouverneur-minus.png` });
log('Angebote:', await anna.$$eval('#governor-box .piece-offer', (n) => n.map((e) => e.textContent)));
await anna.click('.piece-offer[data-offer="pardon"] button');
await anna.waitForFunction(() => window.piraten.session.you.reputation.england === 0);
log('Nach der Begnadigung: Gold', (await you(anna)).gold);
await anna.click('.piece-offer[data-offer="letter"] button');
await anna.waitForSelector('#scene:not([hidden])'); await sleep(700);
await anna.screenshot({ path: `${OUT}/e6-kaperbrief.png` });
log('Szene:', await anna.textContent('#scene-title'), '|', (await anna.textContent('#scene-text')).slice(0, 90));
await anna.keyboard.press('Enter'); await sleep(300);
log('Briefe:', (await you(anna)).letters, '| Gold', (await you(anna)).gold);
await anna.screenshot({ path: `${OUT}/e6-gouverneur-brief.png` });
await anna.click('#port-leave');

// Schatzflotte: Alle sehen das Bild.
await anna.waitForSelector('#scene:not([hidden])', { timeout: 60000 }); await sleep(700);
log('Szene:', await anna.textContent('#scene-title'));
await anna.screenshot({ path: `${OUT}/e6-schatzflotte.png` });
await anna.keyboard.press('Enter');

// Der böse Pirat taucht auf.
await anna.waitForFunction(() => window.piraten.session.boss.state === 'sailing', null, { timeout: 120000 });
// Beim ersten Auftritt sehen alle seinen Steckbrief.
await anna.waitForSelector('#scene:not([hidden])', { timeout: 10000 }); await sleep(700);
log('Szene:', await anna.textContent('#scene-title'), '|', (await anna.textContent('#scene-text')).slice(0, 110));
await anna.screenshot({ path: `${OUT}/e6-steckbrief.png` });
await shouts(anna, 'sichtung');
await anna.keyboard.press('Enter');
let b = await boss(anna);
log('Böser Pirat:', b.name, '| Stufe', b.level, 'von', b.maxLevel, '| Ziel:', JSON.stringify(b.target));
await sleep(700);
log('Streifen:', await anna.textContent('#boss-banner'));
const ship = await anna.evaluate(() => { const s = window.piraten.session; const st = s.sampleShips().find((x) => x.id === s.boss.shipId); const info = s.ships.get(s.boss.shipId); return st && { x: st.x, y: st.y, name: info.name, model: info.model, maxHp: info.maxHp }; });
log('Sein Schiff:', JSON.stringify(ship));
await lookAt(anna, ship.x, ship.y, 'e6-boeser-pirat', 1.2);
await anna.screenshot({ path: `${OUT}/e6-warnung.png` });
await anna.waitForFunction(() => window.piraten.session.boss.state === 'raiding', null, { timeout: 150000 });
b = await boss(anna);
await shouts(anna, 'beschuss');
log('Beschuss:', await anna.textContent('#boss-banner'));
await lookAt(anna, b.target.x, b.target.y, 'e6-ueberfall', 0.9);
await anna.waitForFunction(() => window.piraten.session.boss.state !== 'raiding', null, { timeout: 90000 });
await shouts(anna, 'pluendert');
b = await boss(anna);
log('Danach:', b.state, '| Trümmer:', b.ruinedBays, '| geschlossen:', b.closedPorts, '| Lager:', JSON.stringify((await you(anna)).storage));
// Ohne Ziel: die Bluefields Bay (auf der kleinen Karte bei 1088, 2030, auf der großen 72 und 40 Kacheln weiter).
await lookAt(anna, b.target ? b.target.x : 1088 + 72 * 64, b.target ? b.target.y : 2030 + 40 * 64, 'e6-nach-ueberfall', 1.3);
log('Fehler:', errors.length, [...new Set(errors)].slice(0, 5));
if (errors.length) process.exitCode = 1;
await browser.close();
stop();
log(process.exitCode ? 'NICHT BESTANDEN' : 'BESTANDEN');
process.exit(process.exitCode ?? 0);
