// Aufträge im Browser: Auftrag annehmen und zurückgeben,
// der Stadt nach dem Sturm helfen, zur Wettfahrt rufen und losfahren.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = process.env.TEST_PORT ?? '3100';
const SAVE = `${OUT}/auftraege/spielstand.json`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };
rmSync(`${OUT}/auftraege`, { recursive: true, force: true }); mkdirSync(`${OUT}/auftraege`, { recursive: true });
const full = { zucker: 6, tuch: 6, holz: 6 };
const captain = (id, name, x, y, cargo = {}) => ({ id, name, token: String(id).repeat(32), look: id - 1, shipType: 'schaluppe', x, y, heading: 0, gold: 500, cargo, hp: 100, bayId: id });
// Die Stadt, die Hilfe braucht, steht im Spielstand: Port Royal, dort liegen Anna und Ben.
const ports = JSON.parse(readFileSync(`${ROOT}/data/ports.json`, 'utf8'));
const royalId = Object.keys(ports).find((id) => ports[id].name === 'Port Royal');
const dock = ports[royalId].dock;
const at = Array.isArray(dock) ? { x: (dock[0] + 0.5) * 64, y: (dock[1] + 0.5) * 64 } : { x: (dock.x + 0.5) * 64, y: (dock.y + 0.5) * 64 };
writeFileSync(SAVE, JSON.stringify({
  version: 1, nextId: 3, region: { west: -89, north: 27 },
  players: [{ ...captain(1, 'Anna', at.x, at.y, full), guest: 'frau' }, { ...captain(2, 'Ben', at.x, at.y, full), guest: 'mann' }],
  island: { level: 0, have: { gold: 0, goods: {} }, contributions: {} },
  contracts: { relief: { portId: royalId, goodId: 'holz', need: 10, have: 0, left: 600, shares: [] } },
}));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: ROOT, env: { ...process.env, PORT, SAVE_FILE: SAVE, DATA_DIR: `${OUT}/data9` }, stdio: ['ignore', 'pipe', 'pipe'] });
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
const anna = await open('Anna'); const ben = await open('Ben');
const said = (page, part) => page.evaluate((p) => window.said.filter((t) => t.includes(p)), part);
const you = (page) => page.evaluate(() => { const { gold, cargo, contract, offers, guest } = window.piraten.session.you; return { gold, cargo, contract, offers, guest }; });
const board = async (page) => { await page.keyboard.press('KeyH'); await page.click('#go-governor'); await page.click('#open-contracts'); await page.waitForSelector('#contract-box .contract'); };

// --- Beim Gouverneur: Angebote, große Lieferung, Auftrag annehmen ---
// --- Beide haben jemanden vom Floß an Bord: Im Hafen kommt das passende Bild ---
for (const [page, name] of [[anna, 'rettung_frau'], [ben, 'rettung_mann']]) {
  await page.waitForSelector('#scene:not([hidden])'); await sleep(700);
  const shown = await page.evaluate(() => document.querySelector('#scene').innerHTML);
  if (!shown.includes(`${name}.jpg`)) fail(`Im Hafen fehlt das Bild ${name}`);
  await page.screenshot({ path: `${OUT}/auftraege-${name}.png` });
  await page.keyboard.press('Enter'); await sleep(300);
}
await sleep(1000);
await board(anna);
await sleep(400);
await anna.screenshot({ path: `${OUT}/auftraege-tafel.png` });
const offers = (await you(anna)).offers;
log('Angebote:', offers.map((o) => `${o.title} (${o.gold})`).join(', '));
if (offers.length !== 2) fail(`Es hängen ${offers.length} statt 2 Aufträge aus`);
const letter = offers.findIndex((o) => o.kind === 'letter');
await anna.click(`.contract[data-kind="letter"] button`);
await anna.waitForSelector('.contract.mine');
let now = await you(anna);
if (now.contract?.kind !== 'letter' || letter < 0) fail('Der Auftrag wurde nicht angenommen');
if (await anna.locator('.contract[data-kind="escort"] button').isEnabled()) fail('Ein zweiter Auftrag lässt sich annehmen');
await anna.screenshot({ path: `${OUT}/auftraege-angenommen.png` });

// --- Hilfe nach dem Sturm: beide geben Holz ab, beide bekommen gleich viel ---
const golds = [(await you(anna)).gold, (await you(ben)).gold];
await anna.click('.contract[data-kind="relief"] button'); await sleep(400);
await board(ben); await ben.click('.contract[data-kind="relief"] button'); await sleep(600);
const won = [(await you(anna)).gold - golds[0], (await you(ben)).gold - golds[1]];
log('Hilfe nach dem Sturm:', won.join(' und '), 'Gold |', (await said(anna, 'ist gerettet'))[0]);
const heard = (page, file) => page.evaluate((f) => Object.entries(window.piraten.sound.state.counts).filter(([name]) => name.startsWith(f)).reduce((sum, [, n]) => sum + n, 0), file);
if ((await heard(anna, 'auftrag_erfuellt_')) !== 1) fail('Der Lohn klingt nicht genau einmal');
if (won[0] !== won[1] || won[0] <= 0) fail('Die Helfer bekommen nicht gleich viel');
if ((await you(ben)).cargo.holz !== 2) fail('Ben hat falsch viel Holz abgegeben');

// --- Geleitschutz annehmen: Das Schiff erscheint, Zurückgeben kostet nichts ---
await ben.click('.contract[data-kind="escort"] button'); await ben.waitForSelector('.contract.mine');
await ben.click('#port-leave'); await sleep(1500);
await ben.screenshot({ path: `${OUT}/auftraege-geleit.png` });
const shipName = await ben.evaluate(() => { const s = window.piraten.session; return s.ships.get(s.you.contract?.shipId)?.name; });
log('Geleitschutz:', shipName);
if (shipName !== 'Schützling von Ben') fail('Das Handelsschiff fehlt');
await board(ben); await ben.click('.contract.mine button'); await sleep(400);
if ((await you(ben)).contract !== null) fail('Der Auftrag lässt sich nicht zurückgeben');

// --- Wettfahrt: Ben ruft, beide liegen am Start ---
await ben.click('.contract[data-kind="race"] button');
await ben.waitForSelector('#scene:not([hidden])'); await sleep(500);
await ben.screenshot({ path: `${OUT}/auftraege-wettfahrt-ruf.png` });
for (const page of [anna, ben]) { await page.keyboard.press('Enter'); await sleep(300); if (await page.locator('#port').isVisible()) await page.click('#port-leave'); }
await anna.waitForFunction(() => window.said.some((t) => t.startsWith('Los!')), null, { timeout: 20000 });
await anna.keyboard.press('ArrowUp'); await anna.keyboard.press('ArrowUp'); await sleep(2500);
if ((await heard(anna, 'wettrennen_start')) !== 1) fail('Der Startschuss ist nicht genau einmal zu hören');
await anna.screenshot({ path: `${OUT}/auftraege-wettfahrt.png` });
const banner = await anna.textContent('#race-banner');
log('Banner:', banner);
if (!banner.includes('Wettfahrt nach')) fail('Das Banner der Wettfahrt fehlt');
if (!(await anna.evaluate(() => window.piraten.game().scene.getScene('sea').goalArrow.visible))) fail('Der Pfeil zum Ziel fehlt');
await anna.keyboard.press('KeyM'); await sleep(500); await anna.screenshot({ path: `${OUT}/auftraege-karte.png` }); await anna.keyboard.press('Escape');
await anna.keyboard.press('KeyL'); await anna.click('#logbook .journal-tabs [data-journal="status"]'); await sleep(500);
if (!(await anna.textContent('#status-list')).includes('Flaschenpost')) fail('Der Auftrag steht nicht im Status');
log('Fehler:', errors.length, [...new Set(errors)].slice(0, 5));
if (errors.length) process.exitCode = 1;
await browser.close(); server.kill('SIGINT');
log(process.exitCode ? 'NICHT BESTANDEN' : 'BESTANDEN');
process.exit(process.exitCode ?? 0);
