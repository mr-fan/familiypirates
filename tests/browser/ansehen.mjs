// Gutes Ansehen im Browser: bessere Preise, Neuigkeiten vom Gouverneur, mehrere Gerüchte zugleich.
// Anna ist in England geachtet und liegt in Port Royal, Ben ist in Santiago ein Fremder.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = process.env.TEST_PORT ?? '3100';
const DATA = `${OUT}/data11`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };
const ports = JSON.parse(readFileSync(`${DATA}/ports.json`, 'utf8'));
const { region } = JSON.parse(readFileSync(`${DATA}/world.json`, 'utf8'));
rmSync(`${OUT}/ansehen`, { recursive: true, force: true }); mkdirSync(`${OUT}/ansehen`, { recursive: true });
const SAVE = `${OUT}/ansehen/spielstand.json`;
const at = (id) => ({ x: ports[id].dock[0] * 64, y: ports[id].dock[1] * 64 });
const captain = (id, name, extra) => ({ id, name, token: String(id).repeat(32), look: id - 1, shipType: 'brigg', heading: 0, gold: 2000, cargo: {}, hp: 100, exam: ['sea', 'buy', 'sell', 'build', 'pirate'], ...extra });
writeFileSync(SAVE, JSON.stringify({ version: 1, region, nextId: 3, players: [
  captain(1, 'Anna', { ...at('port_royal'), reputation: { england: 36, spanien: 0, frankreich: 0, holland: 12 }, visited: Object.keys(ports) }),
  captain(2, 'Ben', { ...at('santiago_de_cuba'), visited: Object.keys(ports) }),
], island: { level: 0, have: { gold: 0, goods: {} }, contributions: {} } }));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: ROOT, env: { ...process.env, PORT, SAVE_FILE: SAVE, SPIELLEITER: '4711', DATA_DIR: DATA }, stdio: ['ignore', 'pipe', 'pipe'] });
server.stderr.on('data', (d) => log('   server!', d.toString().trim()));
setTimeout(() => { console.error('Zeit abgelaufen'); server.kill('SIGINT'); process.exit(2); }, 120000).unref();
await sleep(2500);
const browser = await chromium.launch();
const errors = [];
const open = async (name) => {
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: Number(process.env.BILDSCHAERFE) || 1 })).newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text().slice(0, 200)}`); });
  await page.goto(`http://localhost:${PORT}`); await page.fill('#name', name); await page.click('#login-button');
  await page.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.session.sampleShips().length > 0 && window.piraten.game()?.scene.isActive('sea') === true);
  return page;
};
const you = (page) => page.evaluate(() => window.piraten.session.you);
const anna = await open('Anna'); const ben = await open('Ben');
await anna.waitForFunction(() => window.piraten.session.quests.market.length === 4, null, { timeout: 20000 }).catch(() => fail('Es gibt keine vier Angebote'));
const market = await anna.evaluate(() => window.piraten.session.quests.market);
log('Angebote:', JSON.stringify(market));
if (new Set(market.map((one) => one.portId)).size !== 4) fail('Ein Hafen hat mehr als ein Angebot');

// Handelsposten: Was auf dem Knopf steht, wird auch bezahlt. Anna kauft billiger als ein Fremder.
await anna.keyboard.press('KeyH'); await anna.waitForSelector('#port:not([hidden])');
await anna.click('#go-harbor'); await anna.click('#open-trade'); await sleep(400);
if (!(await anna.textContent('#port')).includes('Du bist hier geachtet')) fail('Im Handelsposten steht nicht, dass Anna geachtet ist');
const offer = market.find((one) => one.portId === 'port_royal');
const badge = await anna.evaluate((kind) => getComputedStyle(document.querySelector(`tr.${kind} td.good`), '::after').content, offer.kind).catch(() => '');
log('Angebot in Port Royal:', offer.kind, offer.goodId, badge);
if (!badge.includes(offer.kind === 'wanted' ? 'gesucht!' : 'billig!')) fail('Das Angebot ist im Handelsposten nicht zu sehen');
if ((offer.kind === 'wanted') !== (await anna.isVisible('button:has-text("Ausverkauft")'))) fail('„Ausverkauft“ steht falsch');
await anna.screenshot({ path: `${OUT}/ansehen-handel.png` });
const good = Object.keys(ports.port_royal.prices).find((id) => id !== offer.goodId && id === 'kanonen') ?? 'holz';
const price = await anna.evaluate((id) => { const s = window.piraten.session; const port = s.ports.find((one) => one.id === 'port_royal'); return { mine: s.priceAt(port, id), base: port.prices[id] }; }, good);
const before = (await you(anna)).gold;
await anna.click(`#port tr:not(.wanted):not(.cheap) button:has-text("Kaufen für ${price.mine.buy}")`);
await anna.waitForFunction((gold) => window.piraten.session.you.gold !== gold, before, { timeout: 5000 }).catch(() => fail('Der Kauf klappt nicht'));
const paid = before - (await you(anna)).gold;
log(good, JSON.stringify(price), 'bezahlt', paid);
if (paid !== price.mine.buy || paid > price.base.buy) fail('Angezeigter und bezahlter Preis passen nicht zusammen');

// Taverne: alle vier Gerüchte auf einmal.
await anna.click('#port-back'); await anna.click('#go-tavern'); await anna.click('#open-rumours'); await sleep(400);
const rumours = await anna.$$eval('#rumour-list li', (n) => n.map((e) => e.textContent));
log('Gerüchte:', JSON.stringify(rumours));
if (rumours.filter((text) => text.includes('sucht dringend')).length !== 2 || rumours.filter((text) => text.includes('besonders billig')).length !== 2) fail('In der Taverne fehlen Gerüchte');
await anna.screenshot({ path: `${OUT}/ansehen-geruechte.png` });

// Gouverneur: Das Schild sagt, dass es etwas Neues gibt. Danach bleibt die Neuigkeit stehen.
await anna.click('#port-back'); await anna.click('#go-governor'); await sleep(300);
if (!(await anna.textContent('#open-audience')).includes('Neuigkeiten!')) fail('Auf dem Schild steht nichts von Neuigkeiten');
await anna.screenshot({ path: `${OUT}/ansehen-schild.png` });
await anna.click('#open-audience'); await sleep(200);
await anna.click('[data-offer="news"] button');
await anna.waitForSelector('.news-text', { timeout: 5000 }).catch(() => fail('Der Gouverneur erzählt nichts'));
log('Neuigkeit:', await anna.textContent('.news-text'));
if (!(await anna.textContent('.news-text')).includes('Schatzflotte')) fail('Die Schatzflotte kommt in der Neuigkeit nicht vor');
if (await anna.isEnabled('[data-offer="news"] button')) fail('Der Gouverneur würde gleich noch einmal erzählen');
await sleep(300); await anna.screenshot({ path: `${OUT}/ansehen-gouverneur.png` });
await anna.click('#port-leave');

// Ben ist fremd: feste Preise und keine Neuigkeiten.
await ben.keyboard.press('KeyH'); await ben.waitForSelector('#port:not([hidden])');
await ben.click('#go-governor'); await sleep(200);
if ((await ben.textContent('#open-audience')).includes('Neuigkeiten!')) fail('Ben bekommt Neuigkeiten angeboten');
await ben.click('#open-audience'); await sleep(300);
const told = await ben.textContent('.news');
log('Ben liest:', told);
if (!told.includes('noch 30 Ansehen')) fail('Ben erfährt nicht, was ihm fehlt');
await ben.screenshot({ path: `${OUT}/ansehen-fremder.png` });
await ben.click('#port-leave');

// Preisbuch in der Seekarte: Angebote und eigene Preise.
await anna.evaluate(() => document.querySelector('#chart-button')?.click()); await sleep(500);
if (await anna.isVisible('#chart-prices').then((shown) => !shown)) await anna.click('button:has-text("Preisbuch")').catch(() => fail('Das Preisbuch geht nicht auf'));
await sleep(300);
const marks = await anna.$$eval('#chart-prices small.wanted, #chart-prices small.cheap', (n) => n.map((e) => e.textContent));
log('Im Preisbuch:', JSON.stringify(marks));
if (marks.length !== 4) fail('Im Preisbuch fehlen Angebote');
await anna.evaluate(() => document.querySelector('#chart-prices').scrollIntoView({ block: 'start' })); await sleep(200);
await anna.screenshot({ path: `${OUT}/ansehen-preisbuch.png` });
log('Fehler:', errors.length, JSON.stringify(errors.slice(0, 5)));
if (errors.length) fail('Es gab Fehler im Browser');
await browser.close(); server.kill('SIGINT');
log(process.exitCode ? 'NICHT BESTANDEN' : 'BESTANDEN');
setTimeout(() => process.exit(process.exitCode ?? 0), 300);
