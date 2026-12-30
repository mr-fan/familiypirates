// Die Rätsel am Schatzort im Browser: heiß oder kalt, Labyrinth und Schloss, als Schatz und als Hilferuf.
// Gespielt wird mit Maus und Tasten wie ein Mensch. Je Rätsel ein eigener Server mit eigenem Spielstand.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = process.env.TEST_PORT ?? '3100';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };
rmSync(`${OUT}/raetsel`, { recursive: true, force: true }); mkdirSync(`${OUT}/raetsel`, { recursive: true });
setTimeout(() => { console.error('Zeit abgelaufen'); process.exit(2); }, 280000).unref();
const browser = await chromium.launch();
const errors = [];
const DIRS = [{ dx: 0, dy: -1, bit: 1, key: 'ArrowUp' }, { dx: 1, dy: 0, bit: 2, key: 'ArrowRight' }, { dx: 0, dy: 1, bit: 4, key: 'ArrowDown' }, { dx: -1, dy: 0, bit: 8, key: 'ArrowLeft' }];

const picture = (page, name) => page.screenshot({ path: `${OUT}/raetsel-${name}.png` });
const state = (page) => page.evaluate(() => window.piraten.puzzle.state);
const heard = (page) => page.evaluate(() => Object.keys(window.piraten.sound.state.counts));
const hears = (page, start) => page.waitForFunction((s) => Object.keys(window.piraten.sound.state.counts).some((name) => name.startsWith(s)), start, { timeout: 9000 }).catch(() => fail(`Nicht zu hören: ${start}`));

/** Startet einen Server, auf dem Anna mit der ganzen Karte am Schatzort liegt, und meldet sie an. */
async function begin({ place, at, kind = 'treasure', settings = {}, female = true, big = false }) {
  const save = `${OUT}/raetsel/${place}.json`;
  writeFileSync(save, JSON.stringify({ version: 1, region: { west: -89, north: 27 }, nextId: 2, settings: { level: 'mittel', ...settings }, players: [
    { id: 1, name: 'Anna', token: 'c'.repeat(32), look: 0, shipType: 'schaluppe', x: at[0], y: at[1], heading: 0, gold: 100, cargo: {}, hp: 100, female, exam: ['sea', 'buy', 'sell', 'build', 'pirate'] },
  ], island: { level: 0, have: { gold: 0, goods: {} }, contributions: {} },
  quests: { nextHuntId: 5, hunt: { id: 4, kind, landmarkId: place, roll: 0.5, pieces: [0, 1, 2].map(() => ({ where: 'player', x: 0, y: 0, portId: '', holderId: 1, contributors: [1] })) } } }));
  const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: ROOT, env: { ...process.env, PORT, SAVE_FILE: save }, stdio: ['ignore', 'ignore', 'pipe'] });
  server.stderr.on('data', (d) => log('   server!', d.toString().trim()));
  for (let i = 0; i < 40; i++) { if (await fetch(`http://localhost:${PORT}`).then((r) => r.ok, () => false)) break; await sleep(200); }
  const page = await (await browser.newContext({ viewport: big ? { width: 1920, height: 1080 } : { width: 1366, height: 768 }, deviceScaleFactor: Number(process.env.BILDSCHAERFE) || 1 })).newPage();
  page.on('pageerror', (e) => errors.push(`${place}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${place}: ${m.text().slice(0, 200)}`); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  await page.goto(`http://localhost:${PORT}`); await page.fill('#name', 'Anna'); await page.click('#login-button');
  await page.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.session.sampleShips().length > 0 && window.piraten.game()?.scene.isActive('sea') === true);
  await page.waitForSelector('#dig-hint:not([hidden])', { timeout: 5000 }).catch(() => fail(`${place}: kein Hinweis am Schatzort`));
  log(`--- ${place}:`, await page.textContent('#dig-hint-button'));
  await page.keyboard.press('KeyH');
  await page.waitForSelector('#puzzle:not([hidden])', { timeout: 5000 }).catch(() => fail(`${place}: Das Rätsel geht nicht auf`));
  await sleep(700);
  return { page, end: async () => { await page.context().close(); const done = new Promise((r) => server.once('exit', r)); server.kill('SIGINT'); await done; } };
}

/** Nach dem Rätsel: das Ende im Fenster, dann das große Bild und das Gold. */
async function finish(page, name, title, text) {
  await page.waitForFunction(() => window.piraten.puzzle.state?.state === 'solved', null, { timeout: 5000 }).catch(() => fail(`${name}: nicht gelöst`));
  if (await page.isVisible('#scene')) fail(`${name}: Das große Bild wartet nicht, bis das Rätsel zu Ende ist`);
  await sleep(1300); await picture(page, `${name}-geschafft`);
  await page.waitForSelector('#scene:not([hidden])', { timeout: 6000 }).catch(() => fail(`${name}: Das große Bild kommt nicht`));
  const scene = `${await page.textContent('#scene-title')} | ${await page.textContent('#scene-text')}`;
  log('Bild:', scene);
  if (!scene.includes(title) || !scene.includes(text)) fail(`${name}: Im Bild steht nicht „${title}“ und „${text}“`);
  if (await page.isVisible('#puzzle')) fail(`${name}: Das Rätsel bleibt offen`);
  if ((await page.evaluate(() => window.piraten.session.you.gold)) <= 100) fail(`${name}: Es gibt kein Gold`);
  await page.click('#scene-next'); await sleep(200);
}

/** Der Weg zu einem Feld im Labyrinth, als Richtungen. */
function route(info, goal) {
  const from = new Map([[info.at, null]]); const queue = [info.at];
  for (let here = queue.shift(); here !== undefined; here = queue.shift()) {
    DIRS.forEach((d, dir) => { const next = here + d.dx + d.dy * info.cols; if ((parseInt(info.cells[here], 16) & d.bit) && !from.has(next)) { from.set(next, { cell: here, dir }); queue.push(next); } });
  }
  const way = []; for (let cell = goal; from.get(cell); cell = from.get(cell).cell) way.unshift(from.get(cell).dir);
  return way;
}
/** Läuft wie ein Spieler: Taste halten, bis abgebogen werden muss. */
async function walk(page, goal) {
  const info = await state(page); const way = route(info, goal); let at = info.at;
  for (let i = 0; i < way.length;) {
    const dir = way[i]; let n = 0; while (way[i + n] === dir) n++;
    for (let k = 0; k < n; k++) at += DIRS[dir].dx + DIRS[dir].dy * info.cols;
    // Kurz vor dem Abbiegen loslassen, sonst läuft die Figur ein Feld zu weit.
    for (let k = 0; k < n; k++) { const before = (await state(page)).turn; await page.keyboard.press(DIRS[dir].key); await page.waitForFunction((t) => (window.piraten.puzzle.state?.turn ?? 1e9) > t, before, { timeout: 2000 }).catch(() => fail('Ein Schritt kommt nicht an')); }
    i += n;
  }
  return at;
}

// --- 1. Heiß oder kalt: mit der Maus graben, zwischendurch Pause machen ---
{
  const { page, end } = await begin({ place: 'gekreuzte_palmen', at: [7496, 3392] });
  if (!(await page.textContent('#puzzle-goal')).includes('grab')) fail('Oben steht nicht, was zu tun ist');
  await hears(page, 'stimmen/papagei/start_dig');
  await picture(page, 'strand-start');
  const info = await state(page);
  const middle = Math.floor(info.rows / 2) * info.cols + Math.floor(info.cols / 2);
  const dig = async (cell) => { const n = (await state(page))?.holes.length ?? 99; await page.click(`.dig-cell[data-cell="${cell}"]`); await page.waitForFunction((k) => (window.piraten.puzzle.state?.holes.length ?? 99) > k, n, { timeout: 3000 }).catch(() => fail(`Loch ${cell} kommt nicht an`)); };
  await dig(middle); await sleep(900);
  log('Erstes Loch:', JSON.stringify((await state(page)).holes[0]), '|', await page.textContent('#puzzle-words'));
  await hears(page, 'stimmen/papagei/');
  if (!(await heard(page)).some((n) => n.startsWith('schaufel_'))) fail('Die Schaufel ist nicht zu hören');
  // Aufhören und wiederkommen: Das Loch ist noch da, und das Schiff lässt sich steuern.
  await page.keyboard.press('Escape'); await page.waitForSelector('#puzzle', { state: 'hidden', timeout: 3000 }).catch(() => fail('Esc macht keine Pause'));
  log('Meldung:', await page.textContent('#toasts .toast:last-child'));
  await page.keyboard.press('KeyH'); await page.waitForSelector('#puzzle:not([hidden])', { timeout: 3000 }); await sleep(300);
  if ((await page.$$('.dig-cell.dug')).length !== 1) fail('Nach der Pause fehlt das Loch');
  // Mit den Tasten geht es auch.
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Space');
  await page.waitForFunction(() => window.piraten.puzzle.state.holes.length === 2, null, { timeout: 3000 }).catch(() => fail('Mit der Leertaste lässt sich nicht graben'));
  // Weiter wie ein kluges Kind: nur dort graben, wo es nach allem, was der Papagei sagte, noch liegen kann.
  const heat = (d) => (d === 0 ? 'schatz' : d <= 1.5 ? 'heiss' : d <= 2.9 ? 'warm' : d <= 4.3 ? 'lau' : 'kalt');
  for (let i = 0; i < 40; i++) {
    const now = await state(page); if (!now || now.state !== 'running') break;
    const can = []; for (let c = 0; c < now.cols * now.rows; c++) if (now.holes.every((h) => heat(Math.hypot((c % now.cols) - (h.cell % now.cols), Math.floor(c / now.cols) - Math.floor(h.cell / now.cols))) === h.heat)) can.push(c);
    if (!can.length) { fail('Der Papagei hat gelogen'); break; }
    await dig(can[Math.floor(can.length / 2)]);
    if (i === 1) { await sleep(700); await picture(page, 'strand'); }
  }
  log('Gelöst mit', (await state(page))?.holes.length, 'Löchern');
  await finish(page, 'strand', 'Schatz gefunden!', 'hat gegraben');
  await end();
}

// --- 2. Labyrinth im Tempel, im Schonmodus also leicht: Münze holen, dann zur Truhe ---
{
  const { page, end } = await begin({ place: 'maya_tempel', at: [839, 3528], settings: { level: 'schwer', puzzles: 1.5, gentle: [1] } });
  const info = await state(page);
  if (info.level !== 'leicht') fail(`Im Schonmodus ist das Rätsel ${info.level}`);
  await page.waitForFunction(() => window.piraten.sound.state.ambience === 'hoehle_loop', null, { timeout: 6000 }).catch(() => fail('Im Labyrinth tropft es nicht'));
  await picture(page, 'tempel');
  await walk(page, info.money[0]);
  if ((await state(page)).coins < 1) fail('Die Münze zählt nicht');
  log('Münzen:', await page.textContent('#puzzle-count'));
  // Taste gedrückt halten: Die Figur läuft von selbst weiter.
  const before = await state(page); const way = route(before, before.goal);
  await page.keyboard.down(DIRS[way[0]].key); await sleep(600); await page.keyboard.up(DIRS[way[0]].key); await sleep(300);
  if ((await state(page)).turn <= before.turn) fail('Mit gehaltener Taste läuft niemand');
  await walk(page, before.goal);
  await finish(page, 'tempel', 'Schatz gefunden!', 'durchs Labyrinth');
  await end();
}

// --- 3. Hilferuf aus der Höhle, schwere Stufe: Nur die Fackel leuchtet, und jemand ruft ---
{
  const { page, end } = await begin({ place: 'hoehle', at: [9499, 3649], kind: 'family', settings: { level: 'schwer', puzzles: 1.5 }, big: true });
  const info = await state(page);
  if (!info.dark || !info.relative) fail('In der Höhle ist es hell, oder niemand wartet');
  await hears(page, `stimmen/${info.relative}/hoehle_`); await hears(page, 'stimmen/papagei/start_maze');
  await picture(page, 'hoehle');
  // Mit der Maus geht es auch: dorthin drücken, wo es weitergeht. Nur ein Feld weit, sonst liegt die Stelle am Rand schon außerhalb des Fensters.
  const box = await page.locator('.maze-walker').boundingBox(); const dir = DIRS[route(info, info.goal)[0]];
  await page.mouse.move(box.x + box.width / 2 + dir.dx * 80, box.y + box.height * 0.66 + dir.dy * 80); await page.mouse.down(); await sleep(250); await page.mouse.up(); await sleep(300);
  if ((await state(page)).turn <= info.turn) fail(`Mit der Maus läuft niemand (Feld ${info.at}, Richtung ${dir.key})`);
  await walk(page, info.goal);
  await finish(page, 'hoehle', 'gefunden!', 'schon lange auf Rettung');
  await end();
}

/** Knackt das Schloss: den Dietrich mit der Maus suchen lassen und im Grünen drücken. */
async function pick(page, { miss = false } = {}) {
  const info = await state(page); const box = await page.locator('#puzzle-card').boundingBox();
  await page.mouse.move(box.x + box.width * (0.25 + ((info.angle / 80 + 1) / 2) * 0.5), box.y + box.height * 0.5, { steps: 6 });
  await page.waitForSelector('.lock-tube.now.grips', { timeout: 3000 }).catch(() => fail('Der Dietrich greift nicht'));
  // Drücken, sobald der Stift im grünen Bereich ist (oder absichtlich unten).
  await page.evaluate(([low, high, miss]) => new Promise((done) => { const look = () => { const h = parseFloat(document.querySelector('.lock-tube.now .lock-bolt').style.bottom) / 100; if (miss ? h < 0.08 : h > low + 0.04 && h < high - 0.04) { document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true })); done(); } else requestAnimationFrame(look); }; look(); }), [info.low, info.high, miss]);
  await page.waitForFunction((t) => (window.piraten.puzzle.state?.turn ?? 1e9) > t, info.turn, { timeout: 3000 }).catch(() => fail('Der Druck kommt nicht an'));
  await sleep(450);
}

// --- 4. Truhe im Wrack: ein Fehler, dann Hilfe vom Papagei, dann auf ---
{
  const { page, end } = await begin({ place: 'schiffswrack', at: [6425, 4418], female: false });
  await sleep(400); await picture(page, 'truhe-start');
  await pick(page);
  if ((await state(page)).set !== 1) fail('Der erste Stift sitzt nicht');
  await page.evaluate(() => 0); await picture(page, 'truhe');
  for (let i = 0; i < 3; i++) await pick(page, { miss: true });
  if ((await state(page)).set !== 1) fail('Nach einem Fehler fällt mehr als ein Stift');
  await page.waitForSelector('#puzzle-help:not([hidden])', { timeout: 3000 }).catch(() => fail('Der Papagei bietet keine Hilfe an'));
  await picture(page, 'truhe-hilfe');
  await page.click('#puzzle-help'); await page.waitForFunction(() => window.piraten.puzzle.state.helped, null, { timeout: 3000 }).catch(() => fail('Die Hilfe kommt nicht an'));
  await pick(page); await pick(page);
  await finish(page, 'truhe', 'Schatz gefunden!', 'Schloss geknackt');
  if (!(await heard(page)).includes('schloss_auf')) fail('Das Schloss springt nicht hörbar auf');
  await end();
}

// --- 5. Hilferuf am Strand: Niemand ist vergraben, das Schloss der Hütte klemmt ---
{
  const { page, end } = await begin({ place: 'alter_anker', at: [5739, 3261], kind: 'family', settings: { level: 'leicht', puzzles: 0.5 } });
  const info = await state(page);
  if (info.kind !== 'lock' || info.look !== 'huette') fail(`Beim Hilferuf am Strand kommt ${info.kind} ${info.look}`);
  await hears(page, `stimmen/${info.relative}/huette_`);
  await picture(page, 'huette');
  for (let i = 0; i < 3; i++) await pick(page);
  await finish(page, 'huette', 'gefunden!', 'wohnt jetzt in der Bucht');
  if (!(await heard(page)).includes('tuer_auf')) fail('Die Tür ist nicht zu hören');
  await end();
}

log('Fehler:', errors.length, JSON.stringify([...new Set(errors)].slice(0, 5)));
if (errors.length) fail('Es gab Fehler im Browser');
await browser.close();
log(process.exitCode ? 'NICHT BESTANDEN' : 'BESTANDEN');
process.exit(process.exitCode ?? 0);
