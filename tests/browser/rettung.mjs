// Sonderaufträge im Browser: Der Gouverneur von Port Royal vermisst jemanden. Anna (im Schonmodus) jagt den Piraten,
// entert sein Schiff und gewinnt den Fechtkampf. Ben erfährt auf Tortuga vom Piratenkönig, wer aus seiner Familie fehlt.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = process.env.TEST_PORT ?? '3100';
const DATA = `${OUT}/data15`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };
const ports = JSON.parse(readFileSync(`${DATA}/ports.json`, 'utf8'));
const { region } = JSON.parse(readFileSync(`${DATA}/world.json`, 'utf8'));
rmSync(`${OUT}/rettung`, { recursive: true, force: true }); mkdirSync(`${OUT}/rettung`, { recursive: true });
const SAVE = `${OUT}/rettung/spielstand.json`;
const at = (id) => ({ x: ports[id].dock[0] * 64, y: ports[id].dock[1] * 64 });
const captain = (id, name, extra) => ({ id, name, token: String(id).repeat(32), look: id - 1, shipType: 'brigg', heading: 0, gold: 100, cargo: {}, hp: 100, exam: ['sea', 'buy', 'sell', 'build', 'pirate'], visited: Object.keys(ports), ...extra });
writeFileSync(SAVE, JSON.stringify({ version: 1, region, nextId: 3, settings: { level: 'mittel', gentle: [1] }, players: [
  captain(1, 'Anna', { ...at('port_royal'), female: true }), captain(2, 'Ben', { ...at('tortuga'), family: ['grossvater', 'onkel', 'tante', 'schwester', 'bruder'], feasted: false }),
], island: { level: 0, have: { gold: 0, goods: {} }, contributions: {} } }));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: ROOT, env: { ...process.env, PORT, SAVE_FILE: SAVE, DATA_DIR: DATA }, stdio: ['ignore', 'ignore', 'pipe'] });
server.stderr.on('data', (d) => log('   server!', d.toString().trim()));
setTimeout(() => { console.error('Zeit abgelaufen'); server.kill('SIGINT'); process.exit(2); }, 280000).unref();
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
const you = (page) => page.evaluate(() => { const { rescue, rescueOffers, gold, family, reputation } = window.piraten.session.you; return { rescue, rescueOffers, gold, family, reputation }; });
const picture = (page, name) => page.screenshot({ path: `${OUT}/rettung-${name}.png` });
const hears = (page, start) => page.waitForFunction((s) => Object.keys(window.piraten.sound.state.counts).some((name) => name.startsWith(s)), start, { timeout: 12000 }).then(() => log('Zu hören:', start)).catch(() => fail(`Nicht zu hören: ${start}`));

// --- Anna beim Gouverneur ---
const anna = await open('Anna');
await anna.waitForFunction(() => window.piraten.session.you.rescueOffers.length === 3, null, { timeout: 15000 }).catch(() => fail('Es gibt keine drei Sonderaufträge'));
log('Angebote:', (await you(anna)).rescueOffers.map((o) => `${o.source} in ${o.portId}: ${o.title}`).join(' | '));
await anna.keyboard.press('KeyH'); await anna.waitForSelector('#port:not([hidden])'); await sleep(300);
if (!(await anna.textContent('#go-governor')).includes('Sonderauftrag!')) fail('Auf dem Schild des Gouverneurs steht nichts vom Sonderauftrag');
await anna.click('#go-governor'); await sleep(300);
if (await anna.isVisible('#port-rescue')) fail('Die Tafel ist ohne Klick offen');
await picture(anna, 'schild');
await anna.click('#open-rescue'); await hears(anna, 'stimmen/gouverneur/entfuehrt_'); await sleep(400);
await picture(anna, 'tafel');
await anna.click('#rescue-box button:has-text("Ich helfe!")');
await anna.waitForSelector('#scene:not([hidden])', { timeout: 5000 }).catch(() => fail('Nach dem Annehmen kommt kein Bild')); await sleep(600);
log('Bild:', await anna.textContent('#scene-title'), '|', await anna.textContent('#scene-text'));
await picture(anna, 'angenommen'); await anna.click('#scene-next'); await sleep(300);
if (await anna.$('#open-rescue')) fail('Das Schild hängt nach dem Annehmen noch da');
await anna.click('#open-contracts'); await sleep(300);
if (!(await anna.textContent('#contract-box')).includes('Dein Sonderauftrag')) fail('Der Sonderauftrag steht nicht bei den Aufträgen');
await anna.click('#port-leave'); await sleep(300);
await anna.keyboard.press('KeyM'); await sleep(500); await picture(anna, 'seekarte'); await anna.keyboard.press('Escape'); await sleep(200);

// --- Die Verfolgung: auf das rote Kreuz zu, längsseits, entern ---
const ships = () => anna.evaluate(() => { const s = window.piraten.session; const all = s.sampleShips(); return { me: all.find((x) => x.id === s.selfId), foe: all.find((x) => x.id === s.you.rescue?.shipId) }; });
{
  let held = null; let sails = 0; let shot = false; const t0 = Date.now();
  const hold = async (key) => { if (held === key) return; if (held) await anna.keyboard.up(held); if (key) await anna.keyboard.down(key); held = key; };
  while (Date.now() - t0 < 120000) {
    if (await anna.isVisible('#board-hint')) break;
    const { me, foe } = await ships(); if (!me || !foe) { await sleep(100); continue; }
    const distance = Math.hypot(foe.x - me.x, foe.y - me.y);
    if (!shot && distance < 420) { shot = true; await picture(anna, 'verfolgung'); }
    let diff = Math.atan2(foe.y - me.y, foe.x - me.x) - me.h; while (diff > Math.PI) diff -= 2 * Math.PI; while (diff < -Math.PI) diff += 2 * Math.PI;
    await hold(Math.abs(diff) < 0.1 ? null : diff > 0 ? 'ArrowRight' : 'ArrowLeft');
    const want = Math.abs(diff) > 1.2 ? 1 : 2;
    while (sails < want) { await anna.keyboard.press('ArrowUp'); sails++; }
    while (sails > want) { await anna.keyboard.press('ArrowDown'); sails--; }
    await sleep(60);
  }
  await hold(null);
  log('Eingeholt nach', Math.round((Date.now() - t0) / 1000), 's |', await anna.textContent('#board-hint-button'));
}
await hears(anna, `stimmen/${(await you(anna)).rescue.victim}/schiff_`);
const before = await you(anna);
await anna.keyboard.press('KeyH'); await anna.waitForSelector('#fence:not([hidden])', { timeout: 5000 }).catch(() => fail('Das Entern klappt nicht'));
if (!(await anna.textContent('#fence-goal')).includes(before.rescue.pirate)) fail('Beim Fechten steht nicht der Name des Entführers');
for (let i = 0; i < 14; i++) {
  const done = await anna.waitForSelector('.fence-answer:enabled, .fence-next:has-text("Zurück aufs Schiff")', { timeout: 20000 }).then((n) => n.textContent()).catch(() => 'Zurück'); if (done.includes('Zurück')) break;
  const taunt = await anna.textContent('#fence-foe-words'); const answer = await anna.evaluate((t) => window.piraten.session.fencing.sayings.find((s) => s.taunt === t)?.answer, taunt);
  await anna.click(`.fence-answer:has-text("${answer}")`); await sleep(500);
  await anna.keyboard.press('Enter'); await sleep(1300); if (await anna.isVisible('.fence-next:has-text("Weiter")')) await anna.keyboard.press('Enter');
}
await anna.click('.fence-next:has-text("Zurück aufs Schiff")', { timeout: 15000 }).catch(() => fail('Der Kampf endet nicht'));
await anna.waitForSelector('#scene:not([hidden])', { timeout: 6000 }).catch(() => fail('Nach dem Sieg kommt kein Bild')); await sleep(700);
log('Bild:', await anna.textContent('#scene-title'), '|', await anna.textContent('#scene-text'));
await picture(anna, 'befreit');
await hears(anna, `stimmen/${before.rescue.victim}/befreit_`);
const after = await you(anna);
if (after.rescue) fail('Der Sonderauftrag läuft weiter');
if (after.gold < before.gold + 200 || after.reputation.england < before.reputation.england + 15) fail(`Lohn stimmt nicht: ${before.gold} -> ${after.gold}, Ansehen ${before.reputation.england} -> ${after.reputation.england}`);
await anna.click('#scene-next');

// --- Ben auf Tortuga: Ihm fehlt nur noch die Großmutter ---
const ben = await open('Ben');
await ben.keyboard.press('KeyH'); await ben.waitForSelector('#port:not([hidden])'); await sleep(300);
log('Schilder auf Tortuga:', await ben.$$eval('.spot-label', (n) => n.map((e) => e.textContent).join(' | ')));
await ben.click('#go-harbor'); await sleep(200); await ben.click('#open-rescue'); await hears(ben, 'stimmen/haendlerin/entfuehrt_'); await sleep(300); await picture(ben, 'haendler');
await ben.click('#port-back'); await ben.click('#go-king'); await sleep(200); await ben.click('#open-rescue'); await sleep(400);
if (!(await ben.textContent('#rescue-box')).includes('Deine Großmutter ist entführt')) fail('Beim Piratenkönig geht es nicht um die Großmutter');
await picture(ben, 'koenig');
await ben.click('#rescue-box button:has-text("Ich helfe!")'); await ben.waitForSelector('#scene:not([hidden])', { timeout: 5000 }); await sleep(600);
await picture(ben, 'familie'); await ben.click('#scene-next');
// Neu laden: Der Auftrag bleibt, und das Schiff taucht wieder auf.
await ben.reload(); await ben.fill('#name', 'Ben'); await ben.click('#login-button');
await ben.waitForFunction(() => window.piraten.session.you.rescue?.victim === 'grossmutter' && window.piraten.session.sampleShips().some((x) => x.id === window.piraten.session.you.rescue.shipId), null, { timeout: 15000 }).catch(() => fail('Nach dem Neuladen fehlt der Sonderauftrag oder das Schiff'));

log('Fehler:', errors.length, JSON.stringify([...new Set(errors)].slice(0, 5)));
if (errors.length) fail('Es gab Fehler im Browser');
await browser.close(); server.kill('SIGINT');
log(process.exitCode ? 'NICHT BESTANDEN' : 'BESTANDEN');
setTimeout(() => process.exit(process.exitCode ?? 0), 300);
