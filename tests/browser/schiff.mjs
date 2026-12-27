// Mein Schiff im Browser: Name taufen, Segelfarbe und Flagge wählen. Der andere Kapitän sieht
// es sofort, nach dem Neuladen und nach einem neuen Spiel ist alles noch da.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = process.env.TEST_PORT ?? '3100';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };
rmSync(`${OUT}/schiff`, { recursive: true, force: true }); mkdirSync(`${OUT}/schiff`, { recursive: true });
const SAVE = `${OUT}/schiff/spielstand.json`;
const captain = (id, name, extra) => ({ id, name, token: String(id).repeat(32), look: id - 1, shipType: 'schaluppe', heading: 0, gold: 400, cargo: {}, hp: 100, ...extra });
writeFileSync(SAVE, JSON.stringify({ version: 1, nextId: 3, players: [
  captain(1, 'Anna', { x: 89 * 64, y: 73 * 64, heading: 1.57, bayId: 1, buildings: { haupthaus: 1 } }),
  captain(2, 'Ben', { x: 91.5 * 64, y: 74.5 * 64, shipType: 'brigg' }),
], island: { level: 0, have: { gold: 0, goods: {} }, contributions: {} } }));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: ROOT, env: { ...process.env, PORT, SAVE_FILE: SAVE, SPIELLEITER: '4711', DATA_DIR: `${OUT}/data` }, stdio: ['ignore', 'pipe', 'pipe'] });
server.stderr.on('data', (d) => log('   server!', d.toString().trim()));
setTimeout(() => { console.error('Zeit abgelaufen'); server.kill('SIGINT'); process.exit(2); }, 120000).unref();
await sleep(2500);
const browser = await chromium.launch();
const errors = [];
const login = async (page, name) => {
  await page.fill('#name', name); await page.click('#login-button');
  await page.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.session.sampleShips().length > 0 && window.piraten.game()?.scene.isActive('sea') === true);
};
const open = async (name) => {
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text().slice(0, 200)}`); });
  await page.goto(`http://localhost:${PORT}`); await login(page, name);
  return page;
};
const anna = await open('Anna'); const ben = await open('Ben');
const openTab = async (page) => { await page.click('#menu-button'); await page.click('#settings-tabs button:has-text("Mein Schiff")'); await page.waitForSelector('.ship-tab'); };
const seenBy = (page, id) => page.evaluate((one) => { const i = window.piraten.session.ships.get(one); return i ? { ship: i.ship, look: i.look, flag: i.flag } : null; }, id);

await openTab(anna);
await anna.screenshot({ path: `${OUT}/schiff-vorher.png` });
if (!(await anna.isDisabled('#ship-baptize'))) fail('„Taufen“ ist ohne neuen Namen schon möglich');
// Buchstaben wie A und D landen im Feld und steuern nicht das Schiff.
await anna.click('.ship-name input'); await anna.keyboard.type('  Wilde Hilda  '); await anna.click('#ship-baptize');
await anna.click('.ship-looks button[data-look="1"]');
await anna.click('.flag-choice[data-choice="herz"]'); await anna.click('.flag-color[data-choice="rosa"]');
await anna.click('.flag-choice[data-choice="halb"]');
await anna.click('.flag-line:has-text("Zweite Farbe") .flag-color[data-choice="lila"]');
const want = { ship: 'Wilde Hilda', look: 1, flag: 'rosa-halb-lila-herz-hell' };
const same = (a) => JSON.stringify(a) === JSON.stringify(want);
await ben.waitForFunction((w) => { const i = window.piraten.session.ships.get(1); return i?.ship === w.ship && i.look === w.look && i.flag === w.flag; }, want, { timeout: 5000 }).catch(async () => fail(`Ben sieht Annas Schiff nicht richtig: ${JSON.stringify(await seenBy(ben, 1))}`));
if (!(await anna.textContent('.ship-looks button[data-look="1"]')).includes('hat auch Ben')) fail('Es steht nicht dabei, dass Ben dieselbe Farbe hat');
if (!(await anna.textContent('.ship-preview')).includes('Wilde Hilda')) fail('Die Vorschau zeigt den Namen nicht');
await sleep(400); await anna.screenshot({ path: `${OUT}/schiff-reiter.png` });
// Ein angefangener Name geht nicht verloren, wenn der andere gerade etwas ändert.
await anna.click('.ship-name input'); await anna.keyboard.type(' II');
await openTab(ben); await ben.click('#ship-dice'); await ben.click('#flag-surprise'); await sleep(600);
if ((await anna.inputValue('.ship-name input')) !== 'Wilde Hilda II') fail('Der angefangene Name ist weg');
if (!(await anna.evaluate(() => document.activeElement?.matches('.ship-name input')))) fail('Das Feld verliert beim Tippen die Schreibmarke');
const bens = await seenBy(anna, 2);
log('Ben hat gewürfelt:', JSON.stringify(bens));
if (!bens?.ship || !bens.flag) fail('Würfeln oder Überraschung wirken nicht');
await ben.screenshot({ path: `${OUT}/schiff-ueberraschung.png` });
await anna.keyboard.press('Escape'); await ben.keyboard.press('Escape'); await sleep(900);
await anna.screenshot({ path: `${OUT}/schiff-see.png` });
// Auf See: Flagge, Name und Schiffsname sind da, und die Flagge ist fertig gemalt.
const drawn = await anna.evaluate(() => { const scene = window.piraten.game().scene.getScene('sea'); return [...scene.ships.values()].filter((v) => v.info.kind === 'player').map((v) => ({ name: v.label.text, title: v.title?.text ?? '', flag: v.flag?.visible === true && v.flag.texture.key === `flagge:${v.info.flag}` })); });
log('Auf See:', JSON.stringify(drawn));
if (drawn.length !== 2 || drawn.some((one) => !one.flag || !one.title)) fail('Auf See fehlen Flagge oder Schiffsname');
await anna.click('#journal-button'); await anna.click('#rank-card .journal-tabs button:has-text("Rangliste")').catch(() => {}); await sleep(300);
await anna.screenshot({ path: `${OUT}/schiff-rangliste.png` });
if (!(await anna.textContent('#rank-card')).includes('Wilde Hilda')) fail('In der Rangliste fehlt der Schiffsname');
await anna.keyboard.press('Escape');

// Nach dem Neuladen und nach einem neuen Spiel ist alles noch da.
await anna.reload(); await login(anna, 'Anna');
if (!same(await seenBy(anna, 1))) fail('Nach dem Neuladen stimmt das Schiff nicht mehr');
await anna.click('#menu-button'); await anna.click('#settings-tabs button:has-text("Neues Spiel")');
await anna.fill('#settings-pin', '4711'); await anna.click('#settings-gm-button'); await sleep(500);
await anna.evaluate(() => window.piraten.session.newGame('fresh', 100, 'schaluppe', 'kurz'));
await anna.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.session.you.gold <= 200, null, { timeout: 15000 }).catch(() => {});
const after = await anna.evaluate(() => ({ phase: window.piraten.session.phase, gold: window.piraten.session.you.gold, ship: window.piraten.session.you.ship, look: window.piraten.session.you.look, flag: window.piraten.session.you.flag }));
log('Nach dem neuen Spiel:', JSON.stringify(after));
if (after.ship !== want.ship || after.look !== want.look || after.flag !== want.flag) fail('Das neue Spiel vergisst das Schiff');
if (after.gold > 200) fail('Das neue Spiel hat gar nicht begonnen');
log('Fehler:', errors.length, JSON.stringify(errors.slice(0, 5)));
if (errors.length) fail('Es gab Fehler im Browser');
await browser.close(); server.kill('SIGINT');
log(process.exitCode ? 'NICHT BESTANDEN' : 'BESTANDEN');
setTimeout(() => process.exit(process.exitCode ?? 0), 300);
