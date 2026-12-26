// Etappe 6 im Browser: Überfall auf eine Burg (Trümmer) und Blackbeard versenken (Siegerbild).
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = process.env.TEST_PORT ?? '3100';
const SAVE = `${OUT}/save-raid.json`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
// Annas Burg an der Bluefields Bay (Becken um 1088, 2112). Sie wartet draußen auf See.
writeFileSync(SAVE, JSON.stringify({ version: 1, nextId: 2, players: [
  { id: 1, name: 'Anna', token: 'e'.repeat(32), look: 0, shipType: 'fregatte', x: 900, y: 2600, heading: 0, gold: 500, cargo: {}, hp: 220, bayId: 1,
    buildings: { haupthaus: 2, lager: 2, mauer: 1, steg: 1 }, storage: { holz: 20, tuch: 10 } },
], island: { level: 1, have: { gold: 0, goods: {} }, contributions: {} } }));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: ROOT, env: { ...process.env, PORT, SAVE_FILE: SAVE, DATA_DIR: `${OUT}/data7` }, stdio: ['ignore', 'ignore', 'pipe'] });
server.stderr.on('data', (d) => log('   server!', d.toString().trim()));
setTimeout(() => { console.error('Zeit abgelaufen'); server.kill('SIGINT'); process.exit(2); }, 280000).unref();
await sleep(2500);
const browser = await chromium.launch();
const errors = [];
const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
page.on('pageerror', (e) => errors.push(e.message));
page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
await page.goto(`http://localhost:${PORT}`); await page.fill('#name', 'Anna'); await page.click('#login-button');
await page.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.session.sampleShips().length > 0 && window.piraten.game()?.scene.isActive('sea') === true);
const boss = () => page.evaluate(() => window.piraten.session.boss);
const you = () => page.evaluate(() => window.piraten.session.you);
const me = () => page.evaluate(() => { const s = window.piraten.session; return s.sampleShips().find((x) => x.id === s.selfId); });
const bossShip = () => page.evaluate(() => { const s = window.piraten.session; return s.sampleShips().find((x) => x.id === s.boss.shipId) ?? null; });
const closeScene = async () => { while (await page.isVisible('#scene')) { log('Szene:', await page.textContent('#scene-title'), '| Bildklassen:', await page.getAttribute('#scene-card', 'class')); await page.keyboard.press('Enter'); await sleep(200); } };
// Die Orte in diesem Durchlauf stehen in den Koordinaten der ersten, kleinen Karte, so wie im alten Spielstand oben.
// Der Server rückt den Spielstand beim Laden an seinen Platz auf der großen Karte, diese Verschiebung tut dasselbe für die Ziele.
const MAP_SHIFT = { x: 72 * 64, y: 40 * 64 };
const lookAt = async (oldX, oldY, name, zoom = 1) => {
  const x = oldX + MAP_SHIFT.x; const y = oldY + MAP_SHIFT.y;
  await page.evaluate(([x, y, zoom]) => { const sc = window.piraten.game().scene.getScene('sea'); sc.scene.pause(); sc.cameras.main.setZoom(zoom); sc.cameras.main.centerOn(x, y); }, [x, y, zoom]);
  await sleep(400); await page.screenshot({ path: `${OUT}/${name}.png` });
  await page.evaluate(() => { const sc = window.piraten.game().scene.getScene('sea'); sc.cameras.main.setZoom(1); sc.scene.resume(); });
};
// Erster Überfall: Anna sieht zu, er plündert.
await page.waitForFunction(() => window.piraten.session.boss.state === 'sailing', null, { timeout: 60000 });
await sleep(600); await closeScene();
log('Ziel:', JSON.stringify((await boss()).target));
await page.waitForFunction(() => window.piraten.session.boss.state === 'raiding', null, { timeout: 120000 });
const at = await bossShip();
await lookAt(1088, 2030, 'e6-burg-beschuss', 0.8);
await page.waitForFunction(() => window.piraten.session.boss.ruinedBays.length > 0, null, { timeout: 60000 });
await sleep(800);
log('Geplündert. Lager:', JSON.stringify((await you()).storage), '| Trümmer:', (await boss()).ruinedBays, '| Bucht:', await page.evaluate(() => window.piraten.session.bays[0].ruins));
await lookAt(1088, 2030, 'e6-burg-truemmer', 1.3);
// Zweiter Überfall: Anna stellt sich ihm und versenkt ihn.
await page.waitForFunction(() => window.piraten.session.boss.state === 'sailing' && window.piraten.session.boss.level === 1, null, { timeout: 150000 });
await sleep(600); await closeScene();
// Ton: Sinkt sein Schiff, erklingt sein eigenes Geräusch statt des normalen Untergangs, und die Musik tritt zurück.
// Hier wird nur die Meldung des Servers nachgestellt, mit der echten Nummer seines Schiffs.
const tone = await page.evaluate(() => {
  const s = window.piraten.session; const id = s.boss.shipId;
  window.piraten.game().scene.getScene('sea').showFx({ type: 'fx', kind: 'sunk', x: 0, y: 0, id });
  const st = window.piraten.sound.state;
  return { model: s.ships.get(id)?.model, played: Object.keys(st.counts).filter((f) => f.startsWith('piratenkoenig_besiegt_')), ducked: st.ducked };
});
log('Ton beim Untergang von Blackbeard:', JSON.stringify(tone));
if (tone.model !== 'piratenkoenig' || tone.played.length !== 1 || !tone.ducked) { console.error('FEHLER: Blackbeards Untergang hat nicht sein eigenes Geräusch'); process.exitCode = 1; }
let held = null; let sails = 0; const t0 = Date.now();
const hold = async (key) => { if (held === key) return; if (held) await page.keyboard.up(held); if (key) await page.keyboard.down(key); held = key; };
while (Date.now() - t0 < 120000) {
  const b = await boss(); if (b.shipId === 0 || b.state === 'leaving' && !(await bossShip())) break;
  const s = await me(); const target = await bossShip(); if (!s || !target) break;
  const dist = Math.hypot(target.x - s.x, target.y - s.y);
  // Auf ihn zu, in Reichweite quer legen und feuern.
  let want = Math.atan2(target.y - s.y, target.x - s.x); if (dist < 330) want += Math.PI / 2;
  let diff = want - s.h; while (diff > Math.PI) diff -= 2 * Math.PI; while (diff < -Math.PI) diff += 2 * Math.PI;
  await hold(Math.abs(diff) < 0.1 ? null : diff > 0 ? 'ArrowRight' : 'ArrowLeft');
  const wantSails = dist < 330 ? 1 : 2;
  while (sails < wantSails) { await page.keyboard.press('ArrowUp'); sails++; }
  while (sails > wantSails) { await page.keyboard.press('ArrowDown'); sails--; }
  if (dist < 420) await page.keyboard.press('Space');
  if (await page.isVisible('#scene')) break;
  await sleep(80);
}
await hold(null);
await page.waitForSelector('#scene:not([hidden])', { timeout: 20000 }).catch(() => log('keine Szene'));
await sleep(700);
await page.screenshot({ path: `${OUT}/e6-sieg-im-spiel.png` });
await closeScene();
const y = await you(); const b = await boss();
log('Nach dem Kampf:', b.state, '| Stufe', b.level, '| Gold', y.gold, '| Ansehen', JSON.stringify(y.reputation), '| Lager', JSON.stringify(y.storage));
log('Rangliste:', JSON.stringify(await page.evaluate(() => window.piraten.session.ranking.map((r) => [r.name, r.fame, r.boss]))));
log('Fehler:', errors.length, errors.slice(0, 4));
await browser.close(); server.kill('SIGINT');
process.exit(errors.length || process.exitCode ? 1 : 0);
