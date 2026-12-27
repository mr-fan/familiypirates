// Die Hilfen im Browser: Kapitänsprüfung, große Seekarte mit Preisbuch, Logbuch,
// Tipps am Handelsposten und die Lade-Anzeige am eigenen Schiff.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = process.env.TEST_PORT ?? '3100';
const SAVE = `${OUT}/hilfen/spielstand.json`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };
rmSync(`${OUT}/hilfen`, { recursive: true, force: true }); mkdirSync(`${OUT}/hilfen`, { recursive: true });
// Anna liegt vor Port Royal und war schon in Tortuga und Santiago: Deren Preise stehen im Preisbuch.
// Der Stand stammt von der großen Karte (mit Angabe des Ausschnitts), also wird nichts verschoben.
writeFileSync(SAVE, JSON.stringify({ version: 1, nextId: 2, region: { west: -89, north: 27 }, players: [
  { id: 1, name: 'Anna', token: 'a'.repeat(32), look: 0, shipType: 'schaluppe', x: 6208, y: 4813, heading: 1.57, gold: 200, cargo: {}, hp: 100, bayId: 1, visited: ['tortuga', 'santiago_de_cuba'] },
], island: { level: 0, have: { gold: 0, goods: {} }, contributions: {} } }));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: ROOT, env: { ...process.env, PORT, SAVE_FILE: SAVE, SPIELLEITER: '4711' }, stdio: ['ignore', 'pipe', 'pipe'] });
server.stderr.on('data', (d) => log('   server!', d.toString().trim()));
setTimeout(() => { console.error('Zeit abgelaufen'); server.kill('SIGINT'); process.exit(2); }, 200000).unref();
await sleep(2500);
const browser = await chromium.launch();
const errors = [];
const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
await page.goto(`http://localhost:${PORT}`); await page.fill('#name', 'Anna'); await page.click('#login-button');
await page.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.session.sampleShips().length > 0 && window.piraten.game()?.scene.isActive('sea') === true);
const s = (expr) => page.evaluate(`(() => { const s = window.piraten.session; return ${expr}; })()`);
const toasts = () => page.evaluate(() => [...document.querySelectorAll('.toast')].map((t) => t.textContent));
await sleep(800);

// --- Kapitänsprüfung: Tafel links ---
await page.waitForSelector('#exam:not([hidden])', { timeout: 4000 }).catch(() => fail('Die Tafel der Kapitänsprüfung fehlt'));
log('Prüfung:', (await page.textContent('#exam-title')).trim(), '|', (await page.textContent('.exam-task.next')).replace(/\s+/g, ' ').trim());
if (!(await page.textContent('#exam-title')).includes('0 von 5')) fail('Die Prüfung beginnt nicht bei 0 von 5');
if (!(await page.textContent('.exam-task.next')).includes('Stich in See')) fail('Die erste Aufgabe ist nicht „Stich in See“');
log('Besucht:', JSON.stringify(await s('s.you.visited')));
if ((await s('s.you.visited.length')) !== 3) fail('Port Royal steht nicht im Preisbuch');

// --- Handelsposten: Tipps aus dem Preisbuch, und der erste Kauf ---
await page.keyboard.press('KeyH'); await page.waitForSelector('#port:not([hidden])');
await page.click('#go-harbor'); await sleep(500); await page.click('#open-trade'); await sleep(300);
const tips = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#trade-rows tr')].map((tr) => [tr.dataset.good, tr.querySelector('td.tip').textContent.replace(/\s+/g, ' ').trim()])));
log('Tipps:', JSON.stringify(tips));
if (!tips.zucker.includes('bringt mehr: Tortuga 20')) fail('Der Tipp für Zucker stimmt nicht');
if (!tips.tabak.includes('billiger: Santiago de Cuba 12')) fail('Der Tipp für Tabak stimmt nicht');
await page.screenshot({ path: `${OUT}/hilfen-handel.png` });
await page.click('tr[data-good="zucker"] td:nth-child(3) button');
await page.waitForFunction(() => window.piraten.session.you.exam.includes('buy'), null, { timeout: 4000 }).catch(() => fail('Der Kauf zählt nicht für die Prüfung'));
if (!(await toasts()).some((t) => t.includes('Kaufe eine Ware') && t.includes('10 Gold'))) fail('Keine Meldung zur Aufgabe');
await page.click('#port-leave'); await sleep(300);

// --- In See stechen und feuern: Lade-Anzeige am Schiff ---
await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
await page.waitForFunction(() => window.piraten.session.you.exam.includes('sea'), null, { timeout: 20000 }).catch(() => fail('In See stechen zählt nicht'));
log('Prüfung:', (await page.textContent('#exam-title')).trim(), '| als Nächstes:', (await page.textContent('.exam-task.next strong')).trim());
await page.waitForFunction(() => { const x = window.piraten.session; const me = x.sampleShips().find((ship) => ship.id === x.selfId); return me && Math.hypot(me.x - 6208, me.y - 4813) > 300; }, null, { timeout: 30000 });
await page.keyboard.press('Space'); await sleep(500);
const loading = await s('({ left: s.reload.left > performance.now(), right: s.reload.right > performance.now() })');
if (!loading.left || !loading.right) fail('Nach der Breitseite lädt nichts nach');
await page.screenshot({ path: `${OUT}/hilfen-laden.png` });
await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');

// --- Große Seekarte mit Preisbuch ---
await page.keyboard.press('KeyM');
await page.waitForSelector('#chart:not([hidden])', { timeout: 3000 }).catch(() => fail('M öffnet die Seekarte nicht'));
await sleep(1300);
const chart = await page.evaluate(() => {
  const c = document.querySelector('#chart-canvas'); const g = c.getContext('2d');
  const data = g.getImageData(0, 0, c.width, c.height).data; const colors = new Set();
  for (let i = 0; i < data.length; i += 4 * 997) colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
  return { width: c.width, height: c.height, colors: colors.size, rows: [...document.querySelectorAll('#chart-prices tbody tr')].map((tr) => tr.dataset.port), intro: document.querySelector('#chart-prices p').textContent,
    cheap: [...document.querySelectorAll('#chart-prices .cheap')].length, dear: [...document.querySelectorAll('#chart-prices .dear')].length };
});
log('Seekarte:', JSON.stringify(chart));
if (chart.colors < 6) fail('Die Seekarte ist leer');
if (Math.abs(chart.width / chart.height - 248 / 144) > 0.02) fail('Die Seekarte hat nicht die Form der Karte');
if (chart.rows.join() !== 'port_royal,santiago_de_cuba,tortuga') fail('Im Preisbuch stehen nicht die drei besuchten Häfen');
if (!chart.intro.includes('12 Häfen fehlen')) fail('Das Preisbuch sagt nicht, wie viele Häfen fehlen');
const poster = await page.evaluate(async () => {
  const answer = await fetch(document.querySelector('#chart-print a').href);
  return { type: answer.headers.get('content-type'), start: (await answer.text()).slice(0, 5) };
});
if (poster.type !== 'application/pdf' || poster.start !== '%PDF-') fail(`Die Karte zum Ausdrucken fehlt: ${JSON.stringify(poster)}`);
if (chart.cheap < 5 || chart.dear < 5) fail('Die besten Preise sind nicht markiert');
await page.screenshot({ path: `${OUT}/hilfen-seekarte.png` });
await page.keyboard.press('Escape'); await sleep(200);
if (!(await page.isHidden('#chart'))) fail('Esc schließt die Seekarte nicht');

// --- Logbuch ---
await page.keyboard.press('KeyL');
await page.waitForSelector('#logbook:not([hidden])', { timeout: 3000 }).catch(() => fail('L öffnet das Logbuch nicht'));
const entries = await page.evaluate(() => [...document.querySelectorAll('.log-entry')].map((e) => e.textContent));
log('Logbuch:', entries.length, 'Einträge, zuletzt:', entries[0]);
if (entries.length < 2 || !entries.some((e) => e.includes('Stich in See')) || !entries.some((e) => e.includes('Kaufe eine Ware'))) fail('Im Logbuch fehlen die Meldungen zur Prüfung');
if (!entries[0].startsWith('gerade eben') && !entries[0].startsWith('vor ')) fail('Im Logbuch fehlt die Zeitangabe');
await page.screenshot({ path: `${OUT}/hilfen-logbuch.png` });
await page.click('#log-close'); await sleep(200);
if (!(await page.isHidden('#logbook'))) fail('Das Logbuch schließt nicht');

// --- Symbolleiste: vier Bilder ohne Text, Logbuch und Rangliste teilen sich eines ---
const bar = await page.evaluate(() => [...document.querySelectorAll('#toolbar button')].map((b) => ({ id: b.id, text: [...b.childNodes].filter((n) => !(n instanceof Element && n.classList.contains('unseen'))).map((n) => n.textContent.trim()).join(''), img: b.querySelector('img')?.naturalWidth ?? 0, w: b.getBoundingClientRect().width })));
log('Symbolleiste:', JSON.stringify(bar));
if (bar.map((b) => b.id).join() !== 'chart-button,journal-button,map-button,menu-button') fail('Die Symbolleiste hat nicht die vier Knöpfe in der gewünschten Reihenfolge');
if (bar.some((b) => b.text !== '' || b.img < 100)) fail('Ein Knopf zeigt Text oder kein Bild');
if (await page.locator('#sound-button, #rank-button, #log-button').count()) fail('Alte Knöpfe sind noch da');
await page.click('#journal-button');
await page.waitForSelector('#ranking:not([hidden])', { timeout: 3000 }).catch(() => fail('Das Buch-Symbol öffnet die Rangliste nicht'));
await page.click('#rank-card .journal-tabs button[data-journal="log"]'); await sleep(200);
if (!(await page.isVisible('#logbook')) || (await page.isVisible('#ranking'))) fail('Der Reiter wechselt nicht zum Logbuch');
// Dritter Reiter: der Status, der früher links unten im Bild stand.
await page.click('#log-card .journal-tabs button[data-journal="status"]'); await sleep(600);
const status = await page.$$eval('#status-list .status-row', (rows) => rows.map((r) => r.textContent));
log('Status:', JSON.stringify(status));
if (status.length < 6 || !status.some((row) => row.startsWith('Gold')) || !status.some((row) => row.startsWith('Segel'))) fail('Der Status im Buch ist unvollständig');
if (await page.isVisible('#log-list')) fail('Hinter dem Status ist noch das Logbuch zu sehen');
await page.click('#log-card .journal-tabs button[data-journal="log"]'); await sleep(200);
// Das Fenster liegt über der Symbolleiste: Zu geht es mit dem Kreuz oder mit Esc.
await page.click('#log-close'); await sleep(200);
if (await page.isVisible('#logbook')) fail('Das Kreuz schließt das Logbuch nicht');
await page.click('#journal-button'); await sleep(200);
if (!(await page.isVisible('#logbook'))) fail('Das Buch-Symbol merkt sich den letzten Reiter nicht');
await page.keyboard.press('Escape'); await sleep(200);
const frame = await page.evaluate(() => { const f = document.querySelector('#minimap-frame'); const r = f.getBoundingClientRect(); return { hidden: f.hidden, w: Math.round(r.width), h: Math.round(r.height), right: Math.round(window.innerWidth - r.right) }; });
log('Rahmen der kleinen Seekarte:', JSON.stringify(frame));
if (frame.hidden || frame.w < 330 || frame.h < 190) fail('Der Rahmen der kleinen Seekarte fehlt');
// Die Signale stehen als Spalte in der linken unteren Ecke.
const corner = await page.evaluate(() => { const r = document.querySelector('#signals').getBoundingClientRect(); return { left: Math.round(r.left), bottom: Math.round(window.innerHeight - r.bottom), tall: r.height > r.width }; });
log('Signale:', JSON.stringify(corner));
if (corner.left > 20 || corner.bottom > 20 || !corner.tall) fail('Die Signale stehen nicht als Spalte links unten');

// --- Signale: Ben kommt dazu, Anna ruft um Hilfe ---
const ben = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
ben.on('pageerror', (e) => errors.push(`Ben: ${e.message}`));
await ben.goto(`http://localhost:${PORT}`); await ben.fill('#name', 'Ben'); await ben.click('#login-button');
await ben.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.game()?.scene.isActive('sea') === true);
await sleep(800);
await page.keyboard.press('Digit2');
await ben.waitForFunction(() => window.piraten.session.signals.length === 1, null, { timeout: 4000 }).catch(() => fail('Das Signal kommt bei Ben nicht an'));
const heard = await ben.evaluate(() => [...document.querySelectorAll('.toast')].map((t) => t.textContent));
const said = await page.evaluate(() => [...document.querySelectorAll('.toast')].map((t) => t.textContent));
log('Ben hört:', heard.at(-1), '| Anna sieht:', said.at(-1));
if (!heard.includes('Anna ruft: Hilfe!')) fail('Ben bekommt keine Meldung zum Signal');
if (!said.includes('Du rufst: Hilfe!')) fail('Anna sieht ihr eigenes Signal nicht');
await sleep(2200);
await ben.click('#signals button[data-signal="come"]');
await page.waitForFunction(() => window.piraten.session.signals.some((s) => s.kind === 'come'), null, { timeout: 4000 }).catch(() => fail('Bens Signal per Knopf kommt nicht an'));
await sleep(400);
await page.screenshot({ path: `${OUT}/hilfen-signal.png` });

// --- Die Tafel lässt sich zuklappen ---
await page.click('#exam-title'); await sleep(200);
if (!(await page.isHidden('#exam-body'))) fail('Die Tafel der Prüfung klappt nicht zu');
log('Fehler:', errors.length, [...new Set(errors)].slice(0, 6));
if (errors.length) process.exitCode = 1;
await browser.close(); server.kill('SIGINT');
log(process.exitCode ? 'NICHT BESTANDEN' : 'BESTANDEN');
process.exit(process.exitCode ?? 0);
