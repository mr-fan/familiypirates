// Etappe 5 im Browser: Schatzkarte, Gerüchte, Graben, Szenenbild, Schatzflotte.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { writeFileSync, readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = process.env.TEST_PORT ?? '3100'; const URL = `http://localhost:${PORT}`;
const SAVE = `${OUT}/save-quest.json`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const captain = (id, name, x, y, extra = {}) => ({ id, name, token: 'b'.repeat(31) + id, look: id - 1, shipType: 'schaluppe', x, y, heading: 0, gold: 500, cargo: { tuch: 4, zucker: 4, tabak: 4, holz: 4, kanonen: 4 }, hp: 100, ...extra });
// Eine Suche läuft schon: Anna hat Teil 1, Teil 2 liegt in der Taverne von Port Royal,
// Teil 3 treibt vor dem Hafen. Der Schatz liegt beim Schiffswrack an der Ostküste Jamaikas.
writeFileSync(SAVE, JSON.stringify({ version: 1, nextId: 3, players: [
  captain(1, 'Anna', 1600, 2253), captain(2, 'Ben', 1700, 2300),
], island: { level: 0, have: { gold: 0, goods: {} }, contributions: {} },
  quests: { nextHuntId: 2, hunt: { id: 1, kind: 'treasure', landmarkId: 'schiffswrack', relative: { name: 'Tante', female: true }, pieces: [
    { where: 'player', x: 0, y: 0, portId: '', holderId: 1, contributors: [1] },
    { where: 'tavern', x: 0, y: 0, portId: 'port_royal', holderId: 0, contributors: [] },
    { where: 'bottle', x: 1700, y: 2500, portId: '', holderId: 0, contributors: [] },
  ] } } }));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: ROOT, env: { ...process.env, PORT, SAVE_FILE: SAVE, DATA_DIR: `${OUT}/data5` }, stdio: ['ignore', 'ignore', 'pipe'] });
server.stderr.on('data', (d) => log('   server!', d.toString().trim()));
process.on('exit', () => server.kill('SIGINT'));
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
const quests = (page) => page.evaluate(() => window.piraten.session.quests);
const me = (page) => page.evaluate(() => { const s = window.piraten.session; return s.sampleShips().find((x) => x.id === s.selfId); });
// Die Orte in diesem Durchlauf stehen in den Koordinaten der ersten, kleinen Karte, so wie im alten Spielstand oben.
// Der Server rückt den Spielstand beim Laden an seinen Platz auf der großen Karte. Feste Ziele bekommen hier dieselbe Verschiebung.
const MAP_SHIFT = { x: 72 * 64, y: 40 * 64 };
async function sailTo(page, tx, ty, reach = 90, timeoutMs = 120000) {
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
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };

const anna = await open('Anna');
const ben = await open('Ben');
await anna.bringToFront();
log('Knopf:', (await anna.textContent('#map-button-label')));
log('Anna Hinweise:', JSON.stringify((await you(anna)).map));
// Schatzkarte öffnen.
await anna.keyboard.press('KeyK'); await anna.waitForSelector('#map:not([hidden])'); await sleep(300);
await anna.screenshot({ path: `${OUT}/e5-karte-1.png` });
log('Teile:', await anna.$$eval('.map-piece .map-where', (n) => n.map((e) => e.textContent)));
// Anna gibt Ben ihr Teil (beide liegen im Hafen nah beieinander) und bekommt es zurück.
await anna.click('.map-piece[data-piece="0"] button');
await ben.waitForFunction(() => window.piraten.session.you.map.hints[0] !== '');
log('Ben hat Teil 1:', (await you(ben)).map.hints[0]);
await ben.evaluate(() => { const s = window.piraten.session; s.givePiece(0, [...s.ships.values()].find((x) => x.name === 'Anna').id); });
await anna.waitForFunction(() => window.piraten.session.you.map.hints[0] !== '');
await anna.keyboard.press('Escape');
if (await anna.isVisible('#map')) fail('Esc schließt die Karte nicht');

// Taverne: Gerüchte lesen und das Teil kaufen.
await anna.keyboard.press('KeyH'); await anna.waitForSelector('#port:not([hidden])');
await anna.click('#go-tavern'); await sleep(300);
if (await anna.isVisible('#port-rumours')) fail('Gerüchte sind ohne Klick offen');
await anna.click('#open-rumours'); await sleep(400);
log('Gerüchte:', await anna.$$eval('#rumour-list li', (n) => n.map((e) => e.textContent)));
await anna.screenshot({ path: `${OUT}/e5-geruechte.png` });
await anna.click('.piece-offer[data-offer="buy"] button');
await anna.waitForFunction(() => window.piraten.session.you.map.hints[1] !== '');
log('Nach dem Kauf: Gold', (await you(anna)).gold, '| Hinweis 2:', (await you(anna)).map.hints[1]);
// Gesuchte Ware: Preis im Handelsposten.
const demand = (await quests(anna)).market.find((offer) => offer.kind === 'wanted');
log('Gesucht:', JSON.stringify(demand));
await anna.click('#port-back'); await anna.click('#go-governor'); await anna.click('#open-audience'); await sleep(300);
log('Gouverneur:', await anna.textContent('#governor-text'));
await anna.click('#port-leave');

// Flaschenpost vor dem Hafen fischen.
await sailTo(anna, 1700 + MAP_SHIFT.x, 2500 + MAP_SHIFT.y, 50);
await anna.waitForFunction(() => window.piraten.session.you.map.target !== null, null, { timeout: 30000 });
const map = (await you(anna)).map;
log('Ganze Karte:', JSON.stringify(map));
await anna.keyboard.press('KeyK'); await sleep(300);
await anna.screenshot({ path: `${OUT}/e5-karte-ganz.png` });
await anna.keyboard.press('KeyK');
// Zum Schatzort segeln: erst nach Osten um die Spitze, dann vor das Wrack.
await sailTo(anna, 2050 + MAP_SHIFT.x, 2350 + MAP_SHIFT.y, 80);
await sailTo(anna, 1975 + MAP_SHIFT.x, 1990 + MAP_SHIFT.y, 45); // nah genug, damit es nach dem Ausrollen noch zum Graben reicht
await sleep(500);
log('Abstand zum Schatzort:', await anna.evaluate(([x, y]) => { const s = window.piraten.session; const m = s.sampleShips().find((one) => one.id === s.selfId); return Math.round(Math.hypot(m.x - x, m.y - y)); }, [map.target.x, map.target.y]), 'Pixel, graben geht bis', JSON.parse(readFileSync(`${OUT}/data5/events.json`, 'utf8')).hunt.digRange);
log('Hinweis am Ort:', await anna.isVisible('#dig-hint') ? await anna.textContent('#dig-hint-button') : '(keiner)');
await anna.screenshot({ path: `${OUT}/e5-schatzort.png` });
const gold = (await you(anna)).gold; const benGold = (await you(ben)).gold;
await anna.keyboard.press('KeyH');
// Im Wrack steht die Truhe hinter einem Schloss. Wie man es mit Maus und Tasten knackt, prüft der Durchlauf raetsel.
await anna.waitForSelector('#puzzle:not([hidden])', { timeout: 5000 }).catch(() => fail('Das Rätsel geht nicht auf'));
await anna.evaluate(async () => {
  const { puzzle, session } = window.piraten; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 6 && puzzle.state?.state === 'running'; i++) {
    const { angle, low, high, seconds, turn } = puzzle.state;
    let ms = 0; while ((1 - Math.cos((2 * Math.PI * ms) / (seconds * 1000))) / 2 < (low + high) / 2) ms += 5;
    session.puzzle({ action: 'pick', angle, ms });
    for (let k = 0; k < 40 && puzzle.state?.turn === turn; k++) await wait(50);
  }
});
await anna.waitForSelector('#scene:not([hidden])', { timeout: 10000 }).catch(() => fail('Das Schloss geht nicht auf')); await sleep(600);
await anna.screenshot({ path: `${OUT}/e5-szene.png` });
log('Szene:', await anna.textContent('#scene-title'), '|', await anna.textContent('#scene-text'));
log('Gold Anna +', (await you(anna)).gold - gold, '| Ben +', (await you(ben)).gold - benGold, '| Ben sieht Szene:', await ben.isVisible('#scene'));
await anna.keyboard.press('Enter');
// Das Spiel verarbeitet Tasten erst im nächsten Bild.
await anna.waitForFunction(() => document.querySelector('#scene').hidden, null, { timeout: 2000 }).catch(() => fail('Enter schließt die Szene nicht'));
await sleep(1500);
await anna.screenshot({ path: `${OUT}/e5-truhe.png` });

// Schatzflotte: kommt nach 40 Sekunden.
await anna.waitForFunction(() => window.piraten.session.quests.fleet !== null, null, { timeout: 90000 });
await anna.waitForSelector('#scene:not([hidden])', { timeout: 10000 }); await sleep(500);
log('Szene:', await anna.textContent('#scene-title'));
await anna.keyboard.press('Enter');
const fleet = await anna.evaluate(() => { const s = window.piraten.session; return [...s.ships.values()].filter((x) => x.nation === 'spanien' && x.name !== 'Patrouille Spanien').map((x) => `${x.name} (${x.model}, Rumpf ${x.maxHp})`); });
log('Schatzflotte:', fleet.join(', '));
log('Gerücht:', (await quests(anna)).rumours.find((r) => r.includes('Schatzflotte')));
// Ton: Sinkt die Schatzgaleone, erklingt ihr eigenes Geräusch, bei anderen Schiffen der normale Untergang.
// Hier wird nur die Meldung des Servers nachgestellt, mit den echten Nummern der Schiffe.
const tone = await anna.evaluate(() => {
  const s = window.piraten.session; const sea = window.piraten.game().scene.getScene('sea');
  const galleon = s.quests.fleet.galleonId; const other = [...s.ships.values()].find((x) => x.kind !== 'player' && x.id !== galleon);
  const me = s.sampleShips().find((x) => x.id === s.selfId);
  sea.showFx({ type: 'fx', kind: 'sunk', x: 0, y: 0, id: galleon });
  sea.showFx({ type: 'fx', kind: 'sunk', x: me.x, y: me.y, id: other.id });
  const c = window.piraten.sound.state.counts;
  return { model: s.ships.get(galleon)?.model, galleon: c.schatzgaleone_besiegt ?? 0, normal: Object.keys(c).filter((f) => f.startsWith('schiff_versenkt_')).length, ducked: window.piraten.sound.state.ducked };
});
log('Ton beim Untergang:', JSON.stringify(tone));
if (tone.model !== 'schatzgaleone' || tone.galleon !== 1 || tone.normal < 1 || !tone.ducked) fail('Die Untergänge klingen nicht richtig');
const at = await anna.evaluate(() => { const s = window.piraten.session; const st = s.sampleShips().find((x) => x.id === s.quests.fleet.galleonId); return st && { x: st.x, y: st.y }; });
await anna.evaluate(([x, y]) => { const sc = window.piraten.game().scene.getScene('sea'); sc.scene.pause(); sc.cameras.main.centerOn(x, y); }, [at.x, at.y]);
await sleep(400); await anna.screenshot({ path: `${OUT}/e5-flotte.png` });
await anna.evaluate(() => { window.piraten.game().scene.getScene('sea').scene.resume(); });
// Piratenkönig auf Tortuga ansehen (nur das Fenster, ohne hinzusegeln).
log('Neue Suche nach der Pause:', JSON.stringify((await quests(anna)).hunt?.pieces.map((p) => p.where)));
log('Fehler:', errors.length, [...new Set(errors)].slice(0, 5));
if (errors.length) process.exitCode = 1;
await browser.close();
const done = new Promise((r) => server.once('exit', r)); server.kill('SIGINT'); await done;
const saved = JSON.parse(readFileSync(SAVE, 'utf8'));
log('Gespeichert: Suche', saved.quests.hunt?.id, saved.quests.hunt?.pieces.map((p) => p.where).join(','));
log(process.exitCode ? 'NICHT BESTANDEN' : 'BESTANDEN');
