// Entern und Fechten im Browser: Ben verliert gegen den Admiral der Schatzgaleone und fällt ins Wasser,
// danach entert Anna dieselbe Galeone, gewinnt mit den richtigen Reimen und hat neue Sprüche im Spruchbuch.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = process.env.TEST_PORT ?? '3100';
const DATA = `${OUT}/data12`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };
const { region } = JSON.parse(readFileSync(`${DATA}/world.json`, 'utf8'));
const { route } = JSON.parse(readFileSync(`${DATA}/events.json`, 'utf8')).fleet;
rmSync(`${OUT}/fechten`, { recursive: true, force: true }); mkdirSync(`${OUT}/fechten`, { recursive: true });
const SAVE = `${OUT}/fechten/spielstand.json`;
// Die Galeone ankert gut zwei Felder vor dem ersten Punkt ihres Wegs. Anna und Ben warten dort zu beiden Seiten.
const [[x0, y0], [x1, y1]] = route;
const way = Math.hypot(x1 - x0, y1 - y0); const [dx, dy] = [(x1 - x0) / way, (y1 - y0) / way];
const beside = (side) => ({ x: (x1 - dx * 2.3 - dy * side) * 64, y: (y1 - dy * 2.3 + dx * side) * 64 });
const captain = (id, name, extra) => ({ id, name, token: String(id).repeat(32), look: id - 1, shipType: 'brigg', heading: 0, gold: 500, cargo: {}, hp: 150, exam: ['sea', 'buy', 'sell', 'build', 'pirate'], ...extra });
writeFileSync(SAVE, JSON.stringify({ version: 1, region, nextId: 3, players: [
  captain(1, 'Anna', { ...beside(1), female: true, sayings: ['fisch', 'topf', 'schnecke', 'bart'] }),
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
const you = (page) => page.evaluate(() => window.piraten.session.you);
const anna = await open('Anna'); const ben = await open('Ben');

/** Wartet auf die nächste Frage und beantwortet sie richtig oder falsch. Gibt den Spott zurück, am Ende null. */
async function reply(page, right) {
  await page.waitForFunction(() => document.querySelector('.fence-answer:enabled') || document.querySelector('.fence-next')?.textContent.includes('Zurück aufs Schiff'), null, { timeout: 15000 });
  if (!(await page.isVisible('.fence-answer'))) return null;
  const { taunt, index } = await page.evaluate((want) => {
    const said = document.querySelector('#fence-foe-words').textContent;
    const answer = window.piraten.session.fencing.sayings.find((one) => one.taunt === said)?.answer;
    const texts = [...document.querySelectorAll('.fence-answer span')].map((node) => node.textContent);
    return { taunt: said, index: texts.findIndex((text) => (text === answer) === want) };
  }, right);
  await page.keyboard.press(`Digit${index + 1}`);
  return taunt;
}

// Die Schatzflotte läuft aus. Das Bild dazu geht mit der Eingabetaste zu.
await ben.waitForSelector('#scene:not([hidden])', { timeout: 30000 }).catch(() => fail('Die Schatzflotte kommt nicht'));
await ben.keyboard.press('Enter'); await anna.waitForSelector('#scene:not([hidden])'); await anna.keyboard.press('Enter');
await ben.waitForSelector('#board-hint:not([hidden])', { timeout: 30000 }).catch(() => fail('Kein Hinweis zum Entern'));
log('Hinweis:', await ben.textContent('#board-hint'));
await ben.screenshot({ path: `${OUT}/fechten-hinweis.png` });
// Ein offenes Fenster geht zu, sobald der Kampf beginnt.
await ben.keyboard.press('KeyL'); await ben.keyboard.press('KeyH');
await ben.waitForSelector('#fence:not([hidden])', { timeout: 5000 }).catch(() => fail('Der Kampf beginnt nicht'));
if (await ben.isVisible('#logbook')) fail('Das Logbuch ist noch offen');
if ((await ben.getAttribute('#fence-me', 'data-figure')) !== 'kapitaen') fail('Ben ist nicht als Kapitän zu sehen');
await sleep(600); await ben.screenshot({ path: `${OUT}/fechten-frage.png` });
const at = await ben.evaluate(() => { const s = window.piraten.session; return s.sampleShips().find((one) => one.id === s.selfId); });
// Solange gefochten wird, entert niemand anders, und die Pfeiltasten bewegen das Schiff nicht.
if (await anna.isVisible('#board-hint')) fail('Anna könnte dasselbe Schiff entern');
await ben.keyboard.down('ArrowUp'); await sleep(300); await ben.keyboard.up('ArrowUp');
await reply(ben, false); await ben.waitForSelector('#fence-me[data-pose="hit"]', { timeout: 10000 }).catch(() => fail('Ben wird nicht getroffen'));
await ben.screenshot({ path: `${OUT}/fechten-getroffen.png` });
await ben.waitForSelector('.fence-next');
const result = await ben.textContent('#fence-foot'); log('Nach dem Fehler:', result);
if (!result.includes('nicht gereimt') || !result.includes('–')) fail('Der richtige Reim ist nicht zu lesen');
await sleep(400); await ben.screenshot({ path: `${OUT}/fechten-falsch.png` });
for (let i = 0; i < 2; i++) { await ben.keyboard.press('Enter'); await reply(ben, false); await ben.waitForSelector('.fence-next, .me-falls', { timeout: 8000 }); }
await ben.waitForSelector('.me-falls', { timeout: 8000 }).catch(() => fail('Ben fällt nicht ins Wasser'));
// Mitten im Sturz anhalten: Ein Bild dauert ohne Grafikkarte länger als der Sturz.
const stopFall = (at) => ben.evaluate((ms) => document.getAnimations().filter((one) => one.animationName?.startsWith('fence-')).forEach((one) => { one.pause(); one.currentTime = ms; }), at);
await stopFall(520); await ben.screenshot({ path: `${OUT}/fechten-sturz.png` });
await stopFall(1050); await ben.screenshot({ path: `${OUT}/fechten-platsch.png` });
await ben.waitForSelector('.fence-next:has-text("Zurück aufs Schiff")'); await ben.screenshot({ path: `${OUT}/fechten-verloren.png` });
// Alle reden: der Admiral seine Sprüche und sein Lachen, Ben als Kapitän seine Antworten. Die Musik bleibt dabei leise.
const voices = async (page) => Object.keys(await page.evaluate(() => window.piraten.sound.state.counts)).filter((name) => name.startsWith('stimmen/'));
const heard = await voices(ben); log('Gehört:', heard.join(' '));
if (heard.filter((name) => name.startsWith('stimmen/admiral/spruch_')).length !== 3 || !heard.some((name) => name.startsWith('stimmen/admiral/lacht_'))) fail('Der Admiral ist nicht zu hören');
// Gezählt wird, wie oft er redet: Dieselbe Antwort kann zufällig zweimal zur Wahl stehen.
const answered = await ben.evaluate(() => Object.entries(window.piraten.sound.state.counts).filter(([name]) => name.startsWith('stimmen/kapitaen/antwort_')).reduce((sum, [, count]) => sum + count, 0));
if (answered !== 3) fail(`Ben ist ${answered}-mal zu hören statt dreimal`);
log('Verloren:', await ben.textContent('#fence-foot'));
if ((await you(ben)).gold !== 500) fail('Ben hat Gold verloren');
const after = await ben.evaluate(() => { const s = window.piraten.session; return s.sampleShips().find((one) => one.id === s.selfId); });
if (Math.hypot(after.x - at.x, after.y - at.y) > 2) fail('Bens Schiff hat sich beim Fechten bewegt');
await ben.keyboard.press('Enter');
if (await ben.isVisible('#fence')) fail('Das Fenster geht nicht zu');
// Danach gehört die Tastatur wieder dem Schiff.
await sleep(300); await ben.keyboard.press('ArrowUp'); await sleep(300);
if (!(await ben.evaluate(() => window.piraten.session.sails))) fail('Nach dem Kampf lassen sich keine Segel setzen');

// Anna gewinnt. Solange sie ficht, wartet ein Szenenbild.
await anna.waitForSelector('#board-hint:not([hidden])', { timeout: 20000 }).catch(() => fail('Anna bekommt keinen Hinweis'));
await anna.click('#board-hint-button'); await anna.waitForSelector('#fence:not([hidden])');
if ((await anna.getAttribute('#fence-me', 'data-figure')) !== 'kapitaenin') fail('Anna ist nicht als Kapitänin zu sehen');
await anna.evaluate(() => window.piraten.session.onScene({ type: 'scene', picture: 'wettrennen', title: 'Probe', text: 'Ein Bild zwischendurch.' }));
if (await anna.isVisible('#scene')) fail('Ein Szenenbild verdeckt den Kampf');
const taunts = [];
for (let i = 0; i < 12; i++) {
  const taunt = await reply(anna, true);
  if (taunt === null) break;
  taunts.push(taunt);
  if (i === 0) { await anna.waitForSelector('#fence-me[data-pose="attack"]', { timeout: 10000 }); await sleep(150); await anna.screenshot({ path: `${OUT}/fechten-angriff.png` }); await anna.waitForSelector('.fence-next'); await anna.screenshot({ path: `${OUT}/fechten-treffer.png` }); }
  await sleep(500);
}
log('Sprüche:', JSON.stringify(taunts));
if (new Set(taunts).size !== taunts.length) fail('Ein Spruch kam doppelt');
await anna.screenshot({ path: `${OUT}/fechten-gewonnen.png` });
const end = await anna.textContent('#fence-foot'); log('Gewonnen:', end);
if (!end.includes('Gewonnen!') || !/\d+ Gold/.test(end)) fail('Die Beute steht nicht da');
const sung = await voices(anna);
if (!sung.some((name) => name.startsWith('stimmen/kapitaenin/antwort_')) || !sung.some((name) => name.startsWith('stimmen/admiral/getroffen_')) || sung.some((name) => name.startsWith('stimmen/kapitaen/'))) fail(`Anna klingt falsch: ${sung.join(' ')}`);
const now = await you(anna);
if (now.gold <= 500 || now.duels !== 1 || now.sayings.length <= 4) fail(`Beute oder Spruchbuch stimmen nicht: ${JSON.stringify([now.gold, now.duels, now.sayings])}`);
await anna.keyboard.press('Enter');
await anna.waitForSelector('#scene:not([hidden])', { timeout: 3000 }).catch(() => fail('Das wartende Szenenbild kommt nicht')); await anna.keyboard.press('Escape');

// Spruchbuch im Logbuch.
await sleep(300); await anna.keyboard.press('KeyL'); await anna.click('#logbook [data-journal="sayings"]'); await sleep(200);
const book = await anna.textContent('#sayings');
if (!book.includes(`Du kennst ${now.sayings.length} von`) || !book.includes('einen Fechtkampf gewonnen')) fail('Das Spruchbuch zählt falsch');
if ((await anna.$$('.saying')).length !== now.sayings.length) fail('Im Spruchbuch fehlen Sprüche');
await anna.screenshot({ path: `${OUT}/fechten-spruchbuch.png` });
await anna.keyboard.press('Escape');

// Alle Gegner einmal ansehen (nur die Anzeige, ohne Server).
for (const [figure, foe, taunt, answers] of [
  ['blackbeard', 'Blackbeard', 'In meinem Bart qualmt es wie im Vulkan!', ['Das liegt am Geruch, den erkennt man gleich!', 'Dann spring in die Wellen, du rauchender Kahn!', 'Da hat wohl noch dein Frühstück drin gesteckt!']],
  ['pirat', 'Rotbart', 'Deine Mannschaft schläft ja noch im Stehen!', ['Um zu siegen, muss sie dich gar nicht sehen!', 'Und meiner zeigt dir den Weg vom Brett!', 'Und bei dir steuert eine dicke Ratte!']],
  ['kaufmann', 'Kaufmann', 'Dein Hut sieht aus wie ein alter Topf!', ['Kein Wunder, er lag auf deinem Tisch!', 'Und du hast Grips wie eine leere Dose!', 'Dafür sitzt er auf einem klugen Kopf!']],
]) {
  await anna.evaluate((duel) => window.piraten.session.onDuel(duel), { state: 'running', text: '', foe, figure, voice: figure === 'pirat' ? 'rotbart' : figure, ship: 'Probe', lead: figure === 'pirat' ? 2 : 0, steps: 4, back: 3, round: 1, taunt, answers, last: null });
  await anna.waitForFunction(() => window.piraten.sound.state.voice.includes('/spruch_'), null, { timeout: 3000 }).catch(() => fail(`${foe} schweigt`));
  await sleep(900); await anna.screenshot({ path: `${OUT}/fechten-${figure}.png` });
  await anna.evaluate(() => window.piraten.fence.close());
  if (await anna.evaluate(() => window.piraten.sound.state.voice)) fail('Nach dem Schließen redet noch jemand');
}
// Regler auf null: Dann ist nichts zu hören, und eine laufende Antwort lässt sich mit der Eingabetaste abkürzen.
const probe = { state: 'running', text: '', foe: 'Rotbart', figure: 'pirat', voice: 'rotbart', ship: 'Probe', lead: 0, steps: 4, back: 3, round: 1, taunt: 'Meine Oma ficht ja besser als du!', answers: ['Dann hol sie her, ich schau euch zu!', 'Drum hört er dir auch gar nicht zu!', 'Und du bist heute noch pitschnass!'], last: null };
const next = { ...probe, round: 2, last: { taunt: probe.taunt, chosen: probe.answers[0], answer: probe.answers[0], right: true, known: false, learned: true } };
await anna.evaluate((duel) => window.piraten.session.onDuel(duel), probe); await sleep(700);
await anna.evaluate((duel) => window.piraten.session.onDuel(duel), next); await sleep(100);
if ((await anna.getAttribute('#fence-me', 'data-pose')) !== 'stand') fail('Es wird gefochten, bevor Anna ausgeredet hat');
await anna.keyboard.press('Enter'); await sleep(50);
if ((await anna.getAttribute('#fence-me', 'data-pose')) !== 'attack') fail('Die Antwort lässt sich nicht abkürzen');
await anna.evaluate(() => { window.piraten.fence.close(); window.piraten.sound.setVolume('voices', 0); });
const count = (await voices(anna)).length;
await anna.evaluate((duel) => window.piraten.session.onDuel(duel), { ...probe, taunt: 'Vor mir versteckt sich sogar der Hai!' }); await sleep(600);
if ((await voices(anna)).length !== count) fail('Mit dem Regler auf null redet trotzdem jemand');
await anna.evaluate(() => window.piraten.fence.close());
log('Fehler:', errors.length, JSON.stringify(errors.slice(0, 5)));
if (errors.length) fail('Es gab Fehler im Browser');
await browser.close(); server.kill('SIGINT');
log(process.exitCode ? 'NICHT BESTANDEN' : 'BESTANDEN');
setTimeout(() => process.exit(process.exitCode ?? 0), 300);
