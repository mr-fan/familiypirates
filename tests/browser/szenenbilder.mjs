import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const OUT = process.argv[3]; const PORT = process.env.TEST_PORT ?? '3100';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: ROOT, env: { ...process.env, PORT, SAVE_FILE: `${OUT}/save-portrait.json` }, stdio: 'ignore' });
setTimeout(() => process.exit(2), 90000).unref();
await sleep(2500);
const browser = await chromium.launch();
for (const size of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
  const page = await (await browser.newContext({ viewport: size })).newPage();
  await page.goto(`http://localhost:${PORT}`); await page.fill('#name', 'Bild' + size.width); await page.click('#login-button');
  await page.waitForFunction(() => window.piraten.session.phase === 'playing');
  const show = async (picture, title, text, name) => {
    await page.evaluate(([picture, title, text]) => window.piraten.session.onScene({ type: 'scene', picture, title, text }), [picture, title, text]);
    await sleep(900);
    const box = await page.evaluate(() => { const r = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; }; return { card: r('scene-card'), image: r('scene-image'), foot: r('scene-foot') }; });
    console.log(size.width, picture, JSON.stringify(box));
    await page.screenshot({ path: `${OUT}/${name}-${size.width}.png` });
    await page.keyboard.press('Enter');
  };
  const long = 'Edward Teach, genannt Blackbeard, machte von 1716 bis 1718 die Karibik und die Küste Nordamerikas unsicher. Jetzt hat er es auf die Piratenbande abgesehen. Blackbeard ist gesichtet worden! Er segelt auf die Bucht von Anna zu. Wer hilft, ihn zu vertreiben? Auf der Seekarte ist er der schwarze Punkt, sein Ziel blinkt rot.';
  await show('blackbeard', 'Steckbrief: Blackbeard', long, 'e6-steckbrief');
  await show('kaperbrief_spanien', 'Kaperbrief von Spanien', long, 'e6-brief-spanien');
  await show('sieg', 'Überfall abgewehrt!', 'Blackbeard ist versenkt! Anna und Ben haben den Überfall abgewehrt. Aber er kommt wieder, und dann ist er stärker.', 'e6-sieg');
  await show('piratenangriff', 'Blackbeard greift an!', long, 'e6-angriff');
}
await browser.close();
server.kill('SIGINT');
process.exit(0);
