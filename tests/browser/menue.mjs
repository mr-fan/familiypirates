// Das Einstellungsmenü im Browser: Anzeige, Statistik, Spielleiter-Zahl, Schwierigkeit,
// Schonmodus, Spielstand sichern, neues Spiel und Spielstand laden. Mit zwei Kapitänen.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = process.env.TEST_PORT ?? '3100';
const SAVE = `${OUT}/menue/spielstand.json`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };
rmSync(`${OUT}/menue`, { recursive: true, force: true });
const { mkdirSync } = await import('node:fs');
mkdirSync(`${OUT}/menue`, { recursive: true });
writeFileSync(SAVE, JSON.stringify({ version: 1, nextId: 3, players: [
  { id: 1, name: 'Anna', token: 'a'.repeat(32), look: 0, shipType: 'schaluppe', x: 1600, y: 2253, heading: 0, gold: 432, cargo: { zucker: 3 }, hp: 100 },
  { id: 2, name: 'Ben', token: 'b'.repeat(32), look: 1, shipType: 'schaluppe', x: 1700, y: 2300, heading: 0, gold: 55, cargo: {}, hp: 100 },
], island: { level: 0, have: { gold: 0, goods: {} }, contributions: {} } }));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: ROOT, env: { ...process.env, PORT, SAVE_FILE: SAVE, SPIELLEITER: '4711' }, stdio: ['ignore', 'pipe', 'pipe'] });
let serverLog = '';
server.stdout.on('data', (d) => { serverLog += d.toString(); });
server.stderr.on('data', (d) => log('   server!', d.toString().trim()));
setTimeout(() => { console.error('Zeit abgelaufen'); server.kill('SIGINT'); process.exit(2); }, 240000).unref();
await sleep(2500);
if (!serverLog.includes('Spielleiter-Zahl: 4711')) fail('Der Server nennt die Spielleiter-Zahl nicht');
const browser = await chromium.launch();
const errors = [];
async function captain(name) {
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text().slice(0, 200)}`); });
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('/musik/')) errors.push(`${r.status()} ${r.url()}`); });
  await page.goto(`http://localhost:${PORT}`); await page.fill('#name', name); await page.click('#login-button');
  await page.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.session.sampleShips().length > 0 && window.piraten.game()?.scene.isActive('sea') === true);
  return page;
}
const anna = await captain('Anna');
const ben = await captain('Ben');
const s = (page, expr) => page.evaluate(`(() => { const s = window.piraten.session; return ${expr}; })()`);
const tab = async (page, name) => { await page.click(`#settings-tabs button:has-text("${name}")`); await sleep(250); };
const toasts = (page) => page.evaluate(() => [...document.querySelectorAll('.toast')].map((t) => t.textContent));

// --- Öffnen mit Esc, Bereich Anzeige ---
await anna.keyboard.press('Escape');
await anna.waitForSelector('#settings:not([hidden])', { timeout: 3000 }).catch(() => fail('Esc öffnet das Menü nicht'));
if (await anna.isHidden('#menu-button')) fail('Der Menü-Knopf fehlt');
await anna.screenshot({ path: `${OUT}/menue-anzeige.png` });
await anna.click('label.set-check:has-text("Große Schrift")');
await anna.click('label:has-text("Nie zeigen")');
await anna.click('label.set-check:has-text("Meldungen bleiben länger")');
const local = await anna.evaluate(() => ({ big: document.documentElement.classList.contains('big-text'), prefs: window.piraten.prefs, stored: JSON.parse(localStorage.getItem('piraten.anzeige')) }));
log('Anzeige:', JSON.stringify(local.prefs));
if (!local.big || !local.prefs.bigText || local.prefs.scenes !== 'off' || !local.stored.longToasts) fail('Die Anzeige-Einstellungen wirken nicht');
// Lautstärke der Musik
await anna.evaluate(() => { const r = document.querySelectorAll('#settings-body input[type=range]')[0]; r.value = '20'; r.dispatchEvent(new Event('input', { bubbles: true })); });
if ((await anna.evaluate(() => window.piraten.sound.prefs.music)) !== 0.2) fail('Der Regler für die Musik wirkt nicht');
await anna.click('label.set-check:has-text("Große Schrift")');

// --- Statistik ---
await tab(anna, 'Statistik');
await anna.waitForSelector('.set-table', { timeout: 4000 }).catch(() => fail('Die Statistik erscheint nicht'));
const statText = await anna.textContent('#settings-body');
log('Statistik:', statText.replace(/\s+/g, ' ').slice(0, 260));
for (const word of ['Spielzeit der Bande', 'Anna', 'Ben', 'Gesegelt', 'Kugeln abgefeuert', 'Auf Grund gelaufen']) if (!statText.includes(word)) fail(`In der Statistik fehlt "${word}"`);
await anna.screenshot({ path: `${OUT}/menue-statistik.png` });

// --- Schwierigkeit: erst gesperrt, dann mit der Spielleiter-Zahl ---
await tab(anna, 'Schwierigkeit');
if (!(await anna.isDisabled('.set-levels button >> nth=0'))) fail('Ohne Spielleiter-Zahl sind die Stufen nicht gesperrt');
await anna.fill('#settings-pin', '1111'); await anna.click('#settings-gm-button'); await sleep(400);
if (await s(anna, 's.gm')) fail('Eine falsche Zahl schaltet frei');
log('Falsche Zahl:', (await anna.textContent('#settings-gm-text')).trim());
await anna.fill('#settings-pin', '4711'); await anna.click('#settings-gm-button');
await anna.waitForFunction(() => window.piraten.session.gm, null, { timeout: 3000 }).catch(() => fail('Die richtige Zahl schaltet nicht frei'));
await sleep(200);
await anna.click('.set-levels button:has-text("Leichtmatrose")');
await ben.waitForFunction(() => window.piraten.session.settings.level === 'leicht', null, { timeout: 3000 }).catch(() => fail('Ben erfährt nichts von der neuen Stufe'));
log('Stufe bei Ben:', JSON.stringify(await s(ben, 's.settings')));
if (!(await toasts(ben)).some((t) => t.includes('Leichtmatrose'))) fail('Ben bekommt keine Meldung zur Stufe');
// Ein einzelner Regler: Piraten auf "keine"
await anna.evaluate(() => { const r = document.querySelector('#settings-body label.set-slider.wide input'); r.value = '0'; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); });
await anna.waitForFunction(() => window.piraten.session.settings.pirates === 0 && window.piraten.session.settings.level === 'eigen', null, { timeout: 3000 }).catch(() => fail('Der Regler für Piraten wirkt nicht'));
await sleep(200);
if (!(await anna.textContent('#settings-body')).includes('eigene Einstellung')) fail('Der Hinweis auf die eigene Einstellung fehlt');
// Schonmodus für Ben
await anna.click('.set-captains label:has-text("Ben")');
await ben.waitForFunction(() => window.piraten.session.settings.gentle.includes(window.piraten.session.selfId), null, { timeout: 3000 }).catch(() => fail('Der Schonmodus kommt bei Ben nicht an'));
if (!(await toasts(ben)).some((t) => t.includes('Schonmodus'))) fail('Ben bekommt keine Meldung zum Schonmodus');
await sleep(300);
await anna.screenshot({ path: `${OUT}/menue-schwierigkeit.png` });
// Ben sieht dasselbe, darf aber nichts ändern.
await ben.click('#menu-button'); await tab(ben, 'Schwierigkeit');
if (!(await ben.isDisabled('.set-levels button >> nth=0'))) fail('Ben kann ohne Zahl ändern');
await ben.keyboard.press('Escape'); await sleep(200);
if (!(await ben.isHidden('#settings'))) fail('Esc schließt das Menü nicht');

// --- Spielstand sichern: Beim Tippen darf das Schiff nicht steuern ---
await tab(anna, 'Spielstände');
await anna.waitForSelector('.set-save input', { timeout: 4000 });
const sailsBefore = await s(anna, 's.sails');
await anna.click('.set-save input');
await anna.keyboard.type('Samstagabend wd');
const typed = await anna.inputValue('.set-save input');
if (typed !== 'Samstagabend wd') fail(`Beim Tippen fehlen Buchstaben: "${typed}"`);
if ((await s(anna, 's.sails')) !== sailsBefore || (await s(anna, 's.rudder')) !== 0) fail('Beim Tippen steuert das Schiff mit');
await anna.keyboard.press('Enter');
await anna.waitForSelector('.set-slot:has-text("Samstagabend wd")', { timeout: 4000 }).catch(() => fail('Der Spielstand erscheint nicht in der Liste'));
log('Spielstände:', (await anna.textContent('#settings-body')).replace(/\s+/g, ' ').slice(-170));
await anna.screenshot({ path: `${OUT}/menue-staende.png` });

// --- Neues Spiel: 300 Gold, Brigg, kurze Kampagne ---
await tab(anna, 'Neues Spiel');
await anna.click('label:has-text("300 Gold")');
await anna.click('label:has-text("Brigg")');
await anna.click('.set-choice label:has-text("Kurz")');
await anna.screenshot({ path: `${OUT}/menue-neu.png` });
await anna.click('button:has-text("Neues Spiel: alles neu")');
await anna.waitForSelector('.set-question', { timeout: 2000 }).catch(() => fail('Die Rückfrage fehlt'));
await anna.click('button:has-text("Ja, neues Spiel beginnen")');
await ben.waitForSelector('#notice:not([hidden])', { timeout: 4000 }).catch(() => fail('Ben sieht keinen Hinweis auf das neue Spiel'));
log('Hinweis bei Ben:', (await ben.textContent('#notice-text')).trim());
for (const page of [anna, ben]) {
  await page.waitForFunction(() => { const x = window.piraten.session; return x.phase === 'playing' && x.you.gold === 300 && x.you.shipType === 'brigg' && x.sampleShips().some((ship) => ship.id === x.selfId); }, null, { timeout: 12000 })
    .catch(async () => fail(`Nach dem neuen Spiel stimmt etwas nicht: ${JSON.stringify(await s(page, '({ phase: s.phase, gold: s.you.gold, ship: s.you.shipType, id: s.selfId })'))}`));
  if (!(await page.isHidden('#notice'))) fail('Der Hinweis bleibt stehen');
}
log('Neues Spiel:', JSON.stringify(await s(anna, '({ id: s.selfId, gold: s.you.gold, ship: s.you.shipType, cargo: s.you.cargo, settings: s.settings, bossMax: s.boss.maxLevel, gm: s.gm })')));
if ((await s(anna, 's.settings.campaign')) !== 'kurz' || (await s(anna, 's.boss.maxLevel')) !== 2) fail('Die kurze Kampagne gilt nicht');
if ((await s(anna, 's.settings.gentle.length')) !== 0) fail('Der Schonmodus hat das neue Spiel überlebt');
if (!(await s(anna, 's.gm'))) fail('Anna ist nach dem neuen Spiel keine Spielleiterin mehr');
// Das Spiel läuft: Segel setzen und fahren.
await sleep(600);
const before = await s(anna, '(() => { const me = s.sampleShips().find((x) => x.id === s.selfId); return { x: me.x, y: me.y }; })()');
await anna.keyboard.press('ArrowUp'); await anna.keyboard.press('ArrowUp'); await sleep(3000);
const after = await s(anna, '(() => { const me = s.sampleShips().find((x) => x.id === s.selfId); return { x: me.x, y: me.y }; })()');
if (Math.hypot(after.x - before.x, after.y - before.y) < 20) fail('Nach dem neuen Spiel fährt das Schiff nicht');
await anna.keyboard.press('ArrowDown'); await anna.keyboard.press('ArrowDown');

// --- Spielstand laden: zurück zum Samstagabend ---
await anna.keyboard.press('Escape'); await anna.waitForSelector('#settings:not([hidden])');
await tab(anna, 'Spielstände');
await anna.waitForSelector('.set-slot:has-text("Vor dem neuen Spiel")', { timeout: 4000 }).catch(() => fail('Die Sicherung vor dem neuen Spiel fehlt'));
await anna.click('.set-slot:has-text("Samstagabend wd") button:has-text("Laden")');
await anna.click('button:has-text("Ja, laden")');
for (const [page, gold] of [[anna, 432], [ben, 55]]) {
  await page.waitForFunction((g) => { const x = window.piraten.session; return x.phase === 'playing' && x.you.gold === g && x.you.shipType === 'schaluppe'; }, gold, { timeout: 12000 })
    .catch(async () => fail(`Nach dem Laden stimmt etwas nicht: ${JSON.stringify(await s(page, '({ phase: s.phase, gold: s.you.gold, ship: s.you.shipType })'))}`));
}
log('Geladen:', JSON.stringify(await s(anna, '({ gold: s.you.gold, cargo: s.you.cargo, level: s.settings.level, pirates: s.settings.pirates, gentle: s.settings.gentle })')));
if ((await s(anna, 's.settings.pirates')) !== 0 || (await s(anna, 's.settings.gentle.length')) !== 1) fail('Die Einstellungen aus dem Spielstand fehlen');
await sleep(500);
await anna.screenshot({ path: `${OUT}/menue-danach.png` });
log('Fehler:', errors.length, [...new Set(errors)].slice(0, 6));
if (errors.length) process.exitCode = 1;
await browser.close(); server.kill('SIGINT');
log(process.exitCode ? 'NICHT BESTANDEN' : 'BESTANDEN');
process.exit(process.exitCode ?? 0);
