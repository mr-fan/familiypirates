// Die Familie im Browser: das Fest für eine vollständige Familie, der Stammbaum
// im Buch (eigene Familie und die der anderen) und das Schild in der eigenen Bucht.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = process.env.TEST_PORT ?? '3100';
const SAVE = `${OUT}/familie/spielstand.json`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };
rmSync(`${OUT}/familie`, { recursive: true, force: true }); mkdirSync(`${OUT}/familie`, { recursive: true });
// Anna ist Kapitänin, liegt vor ihrer Bucht (Bluefields Bay) und hat alle sechs Verwandten, das Fest steht noch aus.
// Ben hat erst zwei gefunden und spielt gerade nicht.
const ALL = ['grossvater', 'grossmutter', 'onkel', 'tante', 'schwester', 'bruder'];
writeFileSync(SAVE, JSON.stringify({ version: 1, nextId: 3, region: { west: -89, north: 27 }, players: [
  { id: 1, name: 'Anna', token: 'a'.repeat(32), look: 0, shipType: 'schaluppe', x: 89 * 64, y: 73 * 64, heading: 1.57, gold: 200, cargo: {}, hp: 100, bayId: 1, buildings: { haupthaus: 1, lager: 1 }, family: ALL, female: true },
  { id: 2, name: 'Ben', token: 'b'.repeat(32), look: 1, shipType: 'schaluppe', x: 6208, y: 4813, heading: 1.57, gold: 200, cargo: {}, hp: 100, bayId: 2, family: ['onkel', 'schwester'], feasted: false },
], island: { level: 0, have: { gold: 0, goods: {} }, contributions: {} } }));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: ROOT, env: { ...process.env, PORT, SAVE_FILE: SAVE, SPIELLEITER: '4711' }, stdio: ['ignore', 'pipe', 'pipe'] });
server.stderr.on('data', (d) => log('   server!', d.toString().trim()));
setTimeout(() => { console.error('Zeit abgelaufen'); server.kill('SIGINT'); process.exit(2); }, 150000).unref();
await sleep(2500);
const browser = await chromium.launch();
const errors = [];
const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
await page.goto(`http://localhost:${PORT}`); await page.fill('#name', 'Anna'); await page.click('#login-button');
await page.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.game()?.scene.isActive('sea') === true);

// --- Das Fest: einmal, sobald die Familie vollständig ist ---
await page.waitForSelector('#scene:not([hidden])', { timeout: 8000 }).catch(() => fail('Das Bild zum Fest erscheint nicht'));
await sleep(500);
const feast = await page.evaluate(() => ({ title: document.querySelector('#scene-title').textContent, text: document.querySelector('#scene-text').textContent, picture: document.querySelector('#scene-card').style.backgroundImage }));
log('Fest:', feast.title, '|', feast.text, '|', feast.picture);
if (feast.title !== 'Die Familie ist wieder vereint!' || !feast.picture.includes('piratenfest_frau.jpg') || !feast.text.includes('Alle 6 Verwandten von Anna')) fail('Das Fest zeigt nicht das richtige Bild oder den richtigen Text');
await page.screenshot({ path: `${OUT}/familie-fest.png` });
// Beim Fest redet die ganze Familie, einer nach dem anderen. Wer das Bild wegklickt, hört nichts mehr.
const spoken = () => page.evaluate(() => Object.keys(window.piraten.sound.state.counts).filter((name) => name.startsWith('stimmen/')).map((name) => name.slice(8)));
await page.waitForFunction(() => Object.keys(window.piraten.sound.state.counts).filter((name) => name.endsWith('/fest_1')).length >= 2, null, { timeout: 20000 }).catch(() => fail('Beim Fest reden nicht mehrere Verwandte'));
await page.click('#scene-next'); await sleep(400);
if (await page.evaluate(() => window.piraten.sound.state.voice)) fail('Die Familie redet weiter, obwohl das Bild zu ist');
log('Beim Fest geredet:', (await spoken()).join(' '));
if (await page.isVisible('#scene')) fail('Das Bild zum Fest geht nicht zu');

// --- Die Vorteile kommen beim Kapitän an ---
const you = await page.evaluate(() => { const y = window.piraten.session.you; return { family: y.family, maxCrew: y.maxCrew, storageCapacity: y.storageCapacity }; });
log('Anna:', JSON.stringify(you));
if (you.family.length !== 6 || you.maxCrew !== 12 || you.storageCapacity !== 30) fail('Die Vorteile der Familie fehlen (erwartet 12 Matrosen und 30 Lagerplätze)');

// --- Stammbaum im Buch: vierter Reiter ---
await page.click('#journal-button'); await page.waitForSelector('#ranking:not([hidden])');
await page.click('#rank-card .journal-tabs button[data-journal="family"]'); await sleep(300);
if (!(await page.isVisible('#family')) || (await page.isVisible('#log-list')) || (await page.isVisible('#status-list'))) fail('Der Reiter Familie zeigt nicht den Stammbaum');
const tree = () => page.$$eval('#family .family-person[data-relative]', (nodes) => nodes.map((n) => ({ id: n.dataset.relative, found: n.classList.contains('found'), picture: n.querySelector('img').getAttribute('src').split('/').pop(), lines: [...n.querySelectorAll('strong, span, small')].map((x) => x.textContent) })));
let people = await tree();
log('Annas Stammbaum:', people.map((p) => `${p.lines[0]} ${p.found ? '✔' : '?'}`).join(', '));
if (people.length !== 6 || people.some((p) => !p.found || p.picture !== `${p.id}.webp`)) fail('Annas Stammbaum ist nicht vollständig gefüllt');
if (!people.find((p) => p.id === 'tante').lines.includes('1 Zucker alle 5 Minuten ins Lager')) fail('Beim Verwandten steht nicht, was er bewirkt');
if (!(await page.textContent('#family .family-intro')).includes('wieder vereint')) fail('Der Stammbaum meldet die vollständige Familie nicht');
const loaded = await page.$$eval('#family .family-person img', (imgs) => imgs.every((img) => img.complete && img.naturalWidth > 0));
if (!loaded) fail('Ein Porträt lädt nicht');
// Die Verbindungen sind aus Seil, und unter Anna steht „Kapitänin“.
const rope = await page.evaluate(() => [getComputedStyle(document.querySelector('.family-tree'), '::before').backgroundImage, getComputedStyle(document.querySelector('.family-row'), '::before').backgroundImage]);
if (!rope[0].includes('seil_hoch.webp') || !rope[1].includes('seil.webp')) fail('Die Verbindungen im Stammbaum sind nicht aus Seil');
if ((await page.textContent('#family .family-captain .family-role')) !== 'Kapitänin') fail('Unter Anna steht nicht „Kapitänin“');
// Ein Klick auf ein Porträt: Man hört und liest, was die Großmutter sagt.
if (!(await page.textContent('#family .family-said')).includes('Klick jemanden an')) fail('Der Hinweis zum Anklicken fehlt');
await page.click('#family .family-person[data-relative="grossmutter"]');
await page.waitForFunction(() => Object.keys(window.piraten.sound.state.counts).some((name) => name.includes('grossmutter/bucht_')), null, { timeout: 5000 }).catch(() => fail('Die Großmutter sagt nichts'));
const first = await page.textContent('#family .family-said');
log('Im Stammbaum:', first);
if (!first.startsWith('Großmutter: „')) fail('Was die Großmutter sagt, steht nicht da');
await page.screenshot({ path: `${OUT}/familie-stammbaum.png` });
await page.click('#family .family-person[data-relative="grossmutter"]'); await sleep(300);
if ((await page.textContent('#family .family-said')) === first) fail('Die Großmutter wiederholt sich');

// Die Familie von Ben: zwei gefunden, vier leere Porträts.
const buttons = await page.$$eval('#family .family-captains button', (nodes) => nodes.map((n) => n.textContent.trim()));
log('Kapitäne:', buttons.join(' | '));
if (buttons.join('|') !== 'Deine Familie: 6 von 6|Ben: 2 von 6') fail('Die Knöpfe der Kapitäne stimmen nicht');
await page.click('#family .family-captains button[data-captain="2"]'); await sleep(300);
people = await tree();
log('Bens Stammbaum:', people.map((p) => `${p.lines[0]} ${p.found ? '✔' : '?'}`).join(', '));
if (await page.$('#family button.family-person:not(.found)')) fail('Wer verschollen ist, lässt sich anklicken');
if (people.filter((p) => p.found).map((p) => p.id).join() !== 'onkel,schwester') fail('Bens Stammbaum zeigt nicht Onkel und Schwester');
const lost = people.find((p) => p.id === 'tante');
if (lost.picture !== 'leer.webp' || !lost.lines.includes('noch verschollen') || !lost.lines.includes('bringt: 1 Zucker alle 5 Minuten ins Lager')) fail('Ein fehlender Verwandter hat kein leeres Porträt');
await page.screenshot({ path: `${OUT}/familie-stammbaum-ben.png` });
await page.keyboard.press('Escape'); await sleep(300);
if (await page.isVisible('#logbook')) fail('Esc schließt den Stammbaum nicht');
if (await page.evaluate(() => window.piraten.sound.state.voice)) fail('Die Großmutter redet weiter, obwohl das Buch zu ist');

// --- Im Menü: Kapitän oder Kapitänin, gespeichert beim Kapitän ---
await page.click('#menu-button'); await page.waitForSelector('#settings:not([hidden])');
const chosen = () => page.$$eval('input[name="captain"]', (nodes) => nodes.map((n) => n.checked));
if ((await chosen()).join() !== 'false,true') fail('Im Menü ist nicht „Kapitänin“ gewählt');
await page.click('.set-choice label:has-text("Kapitän"):not(:has-text("Kapitänin"))');
await page.waitForFunction(() => window.piraten.session.you.female === false, null, { timeout: 4000 }).catch(() => fail('Die Wahl „Kapitän“ kommt nicht beim Server an'));
await page.click('.set-choice label:has-text("Kapitänin")');
await page.waitForFunction(() => window.piraten.session.you.female === true, null, { timeout: 4000 }).catch(() => fail('Die Wahl „Kapitänin“ kommt nicht beim Server an'));
await page.screenshot({ path: `${OUT}/familie-menue.png` });
await page.click('#settings-close'); await sleep(300);

// --- In der eigenen Bucht führt ein Schild zum Stammbaum ---
await page.keyboard.press('KeyH'); await page.waitForSelector('#bay:not([hidden])', { timeout: 5000 }).catch(() => fail('Die Bucht öffnet sich nicht'));
await sleep(400);
const sign = await page.textContent('#open-family').catch(() => '');
log('Schild in der Bucht:', sign.trim());
if (!sign.includes('Familie 6 von 6')) fail('Das Schild der Familie fehlt in der Bucht');
await page.screenshot({ path: `${OUT}/familie-bucht.png` });
await page.click('#open-family'); await sleep(400);
if (!(await page.isVisible('#family'))) fail('Das Schild öffnet den Stammbaum nicht');
// Zuerst ist wieder die eigene Familie zu sehen, und das Fenster liegt über der Bucht.
if (!(await page.textContent('#family .family-captains button.active')).includes('Deine Familie')) fail('Der Stammbaum öffnet nicht mit der eigenen Familie');
await page.click('#log-close'); await sleep(300);
if (!(await page.isVisible('#bay'))) fail('Nach dem Stammbaum ist die Bucht nicht mehr offen');

// --- Kein zweites Fest nach dem Neuladen ---
await page.reload(); await page.fill('#name', 'Anna'); await page.click('#login-button');
await page.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.game()?.scene.isActive('sea') === true);
await sleep(2500);
if (await page.isVisible('#scene')) fail('Das Fest kommt nach dem Neuladen noch einmal');
if ((await page.evaluate(() => window.piraten.session.you.female)) !== true) fail('Die Wahl „Kapitänin“ ist nach dem Neuladen weg');

log('Fehler:', errors.length, [...new Set(errors)].slice(0, 5));
if (errors.length) process.exitCode = 1;
await browser.close(); server.kill('SIGINT');
log(process.exitCode ? 'NICHT BESTANDEN' : 'BESTANDEN');
process.exit(process.exitCode ?? 0);
