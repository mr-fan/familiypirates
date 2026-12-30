// Schwarzer Pirat im Browser: Anna macht in der Taverne einen Tisch auf, Ben setzt sich dazu,
// zwei Gäste füllen die freien Stühle. Gespielt wird mit der Maus und mit den Tasten.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = process.env.TEST_PORT ?? '3100';
const DATA = `${OUT}/data14`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };
const ports = JSON.parse(readFileSync(`${DATA}/ports.json`, 'utf8'));
const { region } = JSON.parse(readFileSync(`${DATA}/world.json`, 'utf8'));
rmSync(`${OUT}/karten`, { recursive: true, force: true }); mkdirSync(`${OUT}/karten`, { recursive: true });
const SAVE = `${OUT}/karten/spielstand.json`;
const at = (id) => ({ x: ports[id].dock[0] * 64, y: ports[id].dock[1] * 64 });
const captain = (id, name, extra) => ({ id, name, token: String(id).repeat(32), look: id - 1, shipType: 'brigg', heading: 0, gold: 100, cargo: {}, hp: 100, exam: ['sea', 'buy', 'sell', 'build', 'pirate'], visited: Object.keys(ports), ...at('port_royal'), ...extra });
writeFileSync(SAVE, JSON.stringify({ version: 1, region, nextId: 3, players: [captain(1, 'Anna', { female: true }), captain(2, 'Ben', { gold: 12 })], island: { level: 0, have: { gold: 0, goods: {} }, contributions: {} } }));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: ROOT, env: { ...process.env, PORT, SAVE_FILE: SAVE, DATA_DIR: DATA }, stdio: ['ignore', 'ignore', 'pipe'] });
server.stderr.on('data', (d) => log('   server!', d.toString().trim()));
setTimeout(() => { console.error('Zeit abgelaufen'); server.kill('SIGINT'); process.exit(2); }, 200000).unref();
await sleep(2500);
const browser = await chromium.launch();
const errors = [];
const open = async (name) => {
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: Number(process.env.BILDSCHAERFE) || 1 })).newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text().slice(0, 200)}`); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  await page.goto(`http://localhost:${PORT}`); await page.fill('#name', name); await page.click('#login-button');
  await page.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.session.sampleShips().length > 0 && window.piraten.game()?.scene.isActive('sea') === true);
  return page;
};
const state = (page) => page.evaluate(() => window.piraten.cards.state);
const gold = (page) => page.evaluate(() => window.piraten.session.you.gold);
const heard = (page) => page.evaluate(() => Object.keys(window.piraten.sound.state.counts));
const picture = (page, name) => page.screenshot({ path: `${OUT}/karten-${name}.png` });
const tavern = async (page) => { await page.keyboard.press('KeyH'); await page.waitForSelector('#port:not([hidden])'); await page.click('#go-tavern'); await sleep(300); };

const anna = await open('Anna'); const ben = await open('Ben');
// --- Die Tafel in der Taverne: Regeln, Einsatz, hinsetzen ---
await tavern(anna);
if (await anna.isVisible('#port-cards')) fail('Die Tafel ist ohne Klick offen');
await anna.click('#open-cards'); await sleep(400);
if ((await anna.$$eval('#card-box .card-rules li', (n) => n.length)) !== 4) fail('Die Regeln stehen nicht in vier Sätzen da');
log('Einsätze:', await anna.$$eval('#card-box .card-stakes button', (n) => n.map((e) => e.textContent)));
await picture(anna, 'tafel');
await anna.click('#card-box [data-stake="20"]'); await anna.click('#card-box button:has-text("An den Tisch setzen")');
await anna.waitForSelector('#cards:not([hidden])', { timeout: 4000 }).catch(() => fail('Der Tisch geht nicht auf'));

// --- Ben erfährt davon. Für 20 Gold reicht es bei ihm nicht, Anna senkt den Einsatz. ---
await ben.waitForFunction(() => [...document.querySelectorAll('#toasts .toast')].some((n) => n.textContent.includes('sucht Mitspieler')), null, { timeout: 4000 }).catch(() => fail('Ben erfährt nichts vom Tisch'));
await ben.keyboard.press('KeyH'); await ben.waitForSelector('#port:not([hidden])');
log('Schild in der Stadt:', await ben.textContent('#go-tavern'));
if (!(await ben.textContent('#go-tavern')).includes('Anna spielt Karten')) fail('Auf dem Schild der Taverne steht nichts von Anna');
await ben.click('#go-tavern'); await ben.click('#open-cards'); await sleep(300);
if (await ben.isEnabled('#card-box button:has-text("Dazusetzen")')) fail('Ben kann sich trotz zu wenig Gold dazusetzen');
await anna.click('#cards-board [data-stake="10"]');
await ben.waitForSelector('#card-box button:has-text("Dazusetzen"):enabled', { timeout: 4000 }).catch(() => fail('Der neue Einsatz kommt bei Ben nicht an'));
await ben.click('#card-box button:has-text("Dazusetzen")');
await ben.waitForSelector('#cards:not([hidden])', { timeout: 4000 }).catch(() => fail('Ben sitzt nicht am Tisch'));
await anna.waitForFunction(() => window.piraten.cards.state.seats.length === 2, null, { timeout: 4000 }).catch(() => fail('Anna sieht Ben nicht'));
await sleep(300); await picture(anna, 'warten');
if (await ben.$('#cards-board .card-stakes')) fail('Ben kann den Einsatz ändern, obwohl Anna zuerst da war');

// --- Eine Runde ---
const before = { anna: await gold(anna), ben: await gold(ben) };
await anna.click('#cards-start');
await ben.waitForFunction(() => window.piraten.cards.state.phase === 'playing', null, { timeout: 4000 }).catch(() => fail('Die Runde beginnt nicht'));
await sleep(500); await picture(anna, 'runde');
{
  const [a, b] = [await state(anna), await state(ben)];
  log('Anna:', a.hand.join(' '), '| Ben:', b.hand.join(' '), '| am Tisch:', a.seats.map((s) => `${s.name} ${s.cards}`).join(', '));
  if (JSON.stringify(a.seats) !== JSON.stringify(b.seats)) fail('Anna und Ben sehen verschiedene Tische');
  // Eine Karte herausschieben: Das sehen alle, aber nur von hinten.
  await anna.click('#cards-hand .game-card:first-child');
  await ben.waitForFunction((me) => window.piraten.cards.state.seats[me].raised === 0, a.me, { timeout: 3000 }).catch(() => fail('Ben sieht die herausgeschobene Karte nicht'));
  if ((await ben.$$('.card-fan [data-card]')).length) fail('Ben sieht fremde Karten von vorn');
  await anna.click('#cards-shuffle');
}
let turns = 0; let shownHover = false; let shot = { zug: false, ziehen: false, paar: false };
const t0 = Date.now();
while (Date.now() - t0 < 120000) {
  const now = await state(anna); if (!now || now.phase === 'over') break;
  if (!shot.paar && now.drawn?.pair && !now.choosing) { shot.paar = true; await sleep(350); await picture(anna, 'paar'); }
  for (const page of [anna, ben]) {
    const s = await state(page); if (s?.phase !== 'playing' || !s.choosing || s.drawer !== s.me) continue;
    turns++;
    await page.waitForSelector('.card-fan.open .game-card', { timeout: 3000 }).catch(() => fail('Die Karten zum Ziehen fehlen'));
    if (page === anna) {
      // Mit der Maus: erst zeigen, dann ziehen. Der andere sieht, wo die Hand schwebt.
      await page.hover('.card-fan.open .game-card:last-child');
      if (s.from === (await state(ben))?.me && !shownHover) { shownHover = true; await ben.waitForSelector('#cards-hand .game-card.hovered', { timeout: 3000 }).catch(() => fail('Ben sieht nicht, wo Annas Hand schwebt')); await picture(ben, 'schwebt'); }
      if (!shot.zug) { shot.zug = true; await sleep(300); await picture(page, 'zug'); }
      await page.click('.card-fan.open .game-card:last-child');
    } else {
      await page.keyboard.press('ArrowRight'); await page.waitForFunction(() => window.piraten.cards.state.hover >= 0 || !window.piraten.cards.state.choosing, null, { timeout: 3000 }).catch(() => fail('Mit den Pfeiltasten wandert keine Hand')); await page.keyboard.press('Space');
    }
    await page.waitForFunction((t) => window.piraten.cards.state?.turn !== t || !window.piraten.cards.state.choosing, s.turn, { timeout: 3000 }).catch(() => fail('Das Ziehen kommt nicht an'));
  }
  await sleep(60);
}
await anna.waitForFunction(() => window.piraten.cards.state?.phase === 'over', null, { timeout: 5000 }).catch(() => fail('Die Runde endet nicht'));
await sleep(700);
const end = await state(anna); const after = { anna: await gold(anna), ben: await gold(ben) };
log('Züge von Hand:', turns, '| Dauer', Math.round((Date.now() - t0) / 1000), 's | Gewinner', end.seats[end.winner].name, '| Verlierer', end.seats[end.loser].name, '| Gold', JSON.stringify(before), JSON.stringify(after));
for (const [page, name, seat] of [[anna, 'anna', end.me], [ben, 'ben', (await state(ben)).me]]) {
  const want = seat === end.winner ? 10 : seat === end.loser ? -10 : 0;
  if (after[name] - before[name] !== want) fail(`${name}: Gold ändert sich um ${after[name] - before[name]} statt ${want}`);
}
if (!(await anna.textContent('#cards-board')).includes('sitzen geblieben')) fail('Am Ende steht nicht da, wer verloren hat');
const loserNode = `[data-seat="${end.loser}"] .card-portrait`;
if (end.seats[end.loser].guest && !(await anna.$(`${loserNode} .card-soot`))) fail('Der Verlierer hat keinen Bart aus Ruß');
await picture(anna, 'ende');
await sleep(1800);
const noises = await heard(anna);
log('Gehört:', noises.filter((n) => n.includes('kart') || n.includes('taverne_') || /stimmen\/(karl|rieke|smutje|viola|wirt)/.test(n)).join(' '));
for (const start of ['karten_mischen', 'karte_ziehen_', 'karte_ablegen', 'stimmen/wirt/karten_tafel', 'stimmen/wirt/karten_start', 'stimmen/wirt/karten_russ']) if (!noises.some((n) => n.startsWith(start))) fail(`Nicht zu hören: ${start}`);

// --- Noch eine Runde, Ben steht mittendrin auf und kommt zurück ---
// Nach einer Niederlage reicht Bens Gold nicht mehr für 10: Jetzt geht es nur noch zum Spaß.
await anna.click('#cards-board [data-stake="0"]');
await ben.waitForFunction(() => window.piraten.cards.state.stake === 0, null, { timeout: 4000 }).catch(() => fail('Der neue Einsatz kommt nicht an'));
await ben.keyboard.press('Enter');
await anna.waitForFunction(() => window.piraten.cards.state.phase === 'playing', null, { timeout: 4000 }).catch(async () => fail(`Die zweite Runde beginnt nicht: ${await ben.textContent('#cards-board')}`));
await ben.click('#cards-leave'); await ben.waitForSelector('#cards', { state: 'hidden', timeout: 3000 }).catch(() => fail('Ben kann nicht aufstehen'));
await sleep(300);
if (!(await ben.isVisible('#port-cards'))) fail('Nach dem Aufstehen ist die Taverne nicht mehr offen');
if (!(await anna.textContent('#cards-seats')).includes('ein Freund spielt weiter')) fail('Anna sieht nicht, dass Ben weg ist');
await ben.click('#card-box button:has-text("Zurück an den Tisch")');
await ben.waitForSelector('#cards:not([hidden])', { timeout: 3000 }).catch(() => fail('Ben kommt nicht zurück an den Tisch'));
// Das Schiff bekommt keine Tasten, solange gespielt wird.
await ben.keyboard.press('ArrowUp'); await sleep(300);
if (!(await ben.isVisible('#cards')) || (await ben.evaluate(() => window.piraten.session.sails)) !== 0) fail('Am Kartentisch steuert man das Schiff');

log('Fehler:', errors.length, JSON.stringify([...new Set(errors)].slice(0, 5)));
if (errors.length) fail('Es gab Fehler im Browser');
await browser.close(); server.kill('SIGINT');
log(process.exitCode ? 'NICHT BESTANDEN' : 'BESTANDEN');
setTimeout(() => process.exit(process.exitCode ?? 0), 300);
