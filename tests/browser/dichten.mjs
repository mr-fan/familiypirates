// Eigene Sprüche fürs Fechten: Anna dichtet im Spruchbuch, Ben sieht den Spruch ohne die Antwort
// und trifft beim Entern auf ihn. Löschen kann ihn nur Anna oder der Spielleiter.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = process.env.TEST_PORT ?? '3100';
const DATA = `${OUT}/data13`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };
const { region } = JSON.parse(readFileSync(`${DATA}/world.json`, 'utf8'));
const { route } = JSON.parse(readFileSync(`${DATA}/events.json`, 'utf8')).fleet;
rmSync(`${OUT}/dichten`, { recursive: true, force: true }); mkdirSync(`${OUT}/dichten`, { recursive: true });
const SAVE = `${OUT}/dichten/spielstand.json`;
// Die Galeone ankert gut zwei Felder vor dem ersten Punkt ihres Wegs. Anna und Ben warten dort zu beiden Seiten.
const [[x0, y0], [x1, y1]] = route;
const way = Math.hypot(x1 - x0, y1 - y0); const [dx, dy] = [(x1 - x0) / way, (y1 - y0) / way];
const beside = (side) => ({ x: (x1 - dx * 2.3 - dy * side) * 64, y: (y1 - dy * 2.3 + dx * side) * 64 });
const captain = (id, name, extra) => ({ id, name, token: String(id).repeat(32), look: id - 1, shipType: 'brigg', heading: 0, gold: 500, cargo: {}, hp: 150, exam: ['sea', 'buy', 'sell', 'build', 'pirate'], ...extra });
writeFileSync(SAVE, JSON.stringify({ version: 1, region, nextId: 3, players: [
  captain(1, 'Anna', { ...beside(1), female: true, sayings: ['fisch'] }),
  captain(2, 'Ben', { ...beside(-1) }),
], island: { level: 0, have: { gold: 0, goods: {} }, contributions: {} } }));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: ROOT, env: { ...process.env, PORT, SAVE_FILE: SAVE, SPIELLEITER: '4711', DATA_DIR: DATA }, stdio: ['ignore', 'pipe', 'pipe'] });
server.stderr.on('data', (d) => log('   server!', d.toString().trim()));
setTimeout(() => { console.error('Zeit abgelaufen'); server.kill('SIGINT'); process.exit(2); }, 150000).unref();
await sleep(2500);
const browser = await chromium.launch();
const errors = [];
const open = async (name) => {
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: Number(process.env.BILDSCHAERFE) || 1 })).newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text().slice(0, 200)}`); });
  await page.goto(`http://localhost:${PORT}`); await page.fill('#name', name); await page.click('#login-button');
  await page.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.session.sampleShips().length > 0 && window.piraten.game()?.scene.isActive('sea') === true);
  return page;
};
const anna = await open('Anna'); const ben = await open('Ben');

const own = (page) => page.evaluate(() => window.piraten.session.fencing.own);
const ship = (page) => page.evaluate(() => { const s = window.piraten.session; return s.sampleShips().find((one) => one.id === s.selfId); });
const openBook = async (page) => { await page.keyboard.press('KeyL'); await page.click('#logbook [data-journal="sayings"]'); };

// Beide tippen und klicken erst, wenn das Bild zur Schatzflotte wieder zu ist.
for (const page of [anna, ben]) { await page.waitForSelector('#scene:not([hidden])', { timeout: 30000 }); await page.keyboard.press('Enter'); }
await openBook(anna); await anna.click('.poet-open');
if (!(await anna.isDisabled('.poet-submit'))) fail('Ein leerer Spruch lässt sich abschicken');
// Beim Tippen steuert das Schiff nicht mit, und alle Buchstaben kommen an. H, L, M, A und D sind sonst Tasten des Spiels.
const before = await ship(anna);
await anna.keyboard.type('Dein Hund malt lahm am Haus herum', { delay: 25 });
if ((await anna.inputValue('.poet input >> nth=0')) !== 'Dein Hund malt lahm am Haus herum') fail('Beim Tippen fehlen Buchstaben');
await anna.fill('.poet input >> nth=0', 'Du riechst wie drei Wochen alter Käse');
await anna.fill('.poet input >> nth=1', 'Und du hast Popel auf dem Boot');
let verdict = await anna.textContent('.poet-verdict'); log('Ohne Reim:', verdict);
if (!verdict.includes('keinen Reim') || !(await anna.textContent('.poet-submit')).includes('Trotzdem')) fail('Kein Hinweis, dass es sich nicht reimt');
await anna.fill('.poet input >> nth=0', 'Dein Bart kratzt wie ein alter Besen');
await anna.fill('.poet input >> nth=1', 'Und du kannst nicht mal Karten lesen');
verdict = await anna.textContent('.poet-verdict');
if (verdict !== 'Das reimt sich!') fail(`Reim nicht erkannt: ${verdict}`);
if ((await anna.$$('.poet-answers > div')).length !== 3) fail('Die Vorschau zeigt nicht drei Antworten');
await sleep(200); await anna.screenshot({ path: `${OUT}/dichten-pult.png` });
const after = await ship(anna);
if (Math.hypot(after.x - before.x, after.y - before.y) > 2 || after.h !== before.h) fail('Beim Tippen hat sich das Schiff bewegt');
// Esc klappt nur das Pult zu, und der angefangene Spruch ist beim nächsten Mal noch da.
await anna.keyboard.press('Escape'); await sleep(200);
if (await anna.isVisible('.poet') || !(await anna.isVisible('#logbook'))) fail('Esc schließt nicht nur das Pult');
await anna.click('.poet-open');
if (!(await anna.inputValue('.poet input >> nth=1')).includes('Karten lesen')) fail('Der angefangene Spruch ist weg');
await anna.press('.poet input >> nth=1', 'Enter');
await anna.waitForSelector('.poet-note:has-text("Geschafft")').catch(() => fail('Keine Bestätigung'));
await sleep(200); await anna.screenshot({ path: `${OUT}/dichten-buch.png` });
// Denselben Spruch gibt es nicht zweimal.
await anna.click('.poet-open'); await anna.fill('.poet input >> nth=0', 'DEIN BART kratzt wie ein alter Besen?'); await anna.fill('.poet input >> nth=1', 'Das ist doch gar nicht wahr gewesen'); await anna.click('.poet-submit');
await anna.waitForSelector('.poet-note:has-text("gibt es schon")').catch(() => fail('Doppelter Spruch nicht abgelehnt'));
if (await anna.isDisabled('.poet-submit')) fail('Nach der Absage geht es nicht weiter');
await anna.fill('.poet input >> nth=0', 'Ich fange dich mit meinem Netz'); await anna.fill('.poet input >> nth=1', 'Dann hast du aber viel geschwätz'); await anna.click('.poet-submit');
await anna.waitForFunction(() => window.piraten.session.fencing.own.length === 2);

// Ben liest den Spruch, aber weder die Antwort noch einen Knopf zum Löschen.
await openBook(ben); await sleep(200);
const book = await ben.textContent('#sayings');
if (!book.includes('alter Besen') || !book.includes('Gedichtet von Anna') || book.includes('Karten lesen')) fail('Ben sieht nicht das Richtige');
if (await ben.isVisible('.saying-delete')) fail('Ben kann fremde Sprüche löschen');
await ben.screenshot({ path: `${OUT}/dichten-ben.png` });
await ben.keyboard.press('Escape');
if (!(await ben.evaluate(() => document.querySelector('#logbook').hidden))) fail('Esc schließt das Buch nicht');

// Beim Entern ruft der Admiral Annas Sprüche.
await ben.waitForSelector('#board-hint:not([hidden])', { timeout: 30000 }); await ben.keyboard.press('KeyH');
await ben.waitForSelector('.fence-answer:enabled'); await sleep(500); await ben.screenshot({ path: `${OUT}/dichten-kampf.png` });
if (!(await ben.textContent('.fence-ask')).includes('hat Anna gedichtet')) fail('Beim Fechten fehlt der Name der Dichterin');
const index = await ben.evaluate(() => {
  const { own } = window.piraten.session.fencing; const said = document.querySelector('#fence-foe-words').textContent;
  return [...document.querySelectorAll('.fence-answer span')].findIndex((node) => node.textContent === own.find((one) => one.taunt === said)?.answer);
});
// Für eigene Sprüche gibt es keine Aufnahme, dafür eine Floskel: erst vom Admiral, dann vom Kapitän.
const spoken = () => ben.evaluate(() => Object.keys(window.piraten.sound.state.counts).filter((name) => name.startsWith('stimmen/')));
if (!(await spoken()).some((name) => name.startsWith('stimmen/admiral/floskel_'))) fail('Der Admiral ruft keine Floskel');
await ben.keyboard.press(`Digit${index + 1}`);
await ben.waitForSelector('.fence-next:has-text("Weiter")');
if (!(await spoken()).some((name) => /^stimmen\/kapitaen(in)?\/floskel_/.test(name))) fail('Der Kapitän ruft keine Floskel');
if (!(await ben.textContent('#fence-foot')).includes('Spruchbuch')) fail('Der Spruch ist nicht gelernt');
await ben.waitForSelector('.fence-answer:enabled'); await ben.click('#fence-quit'); await ben.waitForSelector('.fence-next:has-text("Zurück")'); await ben.keyboard.press('Enter'); await sleep(300);
await openBook(ben); await sleep(200);
if ((await ben.$$('#sayings .saying strong')).length !== 1) fail('Ben kennt nicht genau eine Antwort');

// Anna löscht einen Spruch mit zwei Klicks, der Spielleiter den anderen.
await anna.click('.saying-delete >> nth=0'); await anna.click('.saying-delete.sure');
await anna.waitForFunction(() => window.piraten.session.fencing.own.length === 1).catch(() => fail('Anna kann ihren Spruch nicht löschen'));
await ben.evaluate(() => window.piraten.session.unlock('4711')); await ben.waitForFunction(() => window.piraten.session.gm);
await ben.keyboard.press('Escape'); await openBook(ben);
await ben.click('.saying-delete'); await ben.click('.saying-delete.sure');
await ben.waitForFunction(() => window.piraten.session.fencing.own.length === 0).catch(() => fail('Der Spielleiter kann nicht löschen'));
if ((await own(anna)).length !== 0) fail('Anna sieht noch gelöschte Sprüche');
log('Fehler:', errors.length, JSON.stringify(errors.slice(0, 5)));
if (errors.length) fail('Es gab Fehler im Browser');
await browser.close(); server.kill('SIGINT');
log(process.exitCode ? 'NICHT BESTANDEN' : 'BESTANDEN');
setTimeout(() => process.exit(process.exitCode ?? 0), 300);
