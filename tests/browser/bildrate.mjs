import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = process.argv[2]; const PORT = process.env.TEST_PORT ?? '3100'; const URL = `http://localhost:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/src/main.ts'], { cwd: ROOT, env: { ...process.env, PORT, SAVE_FILE: `${process.argv[3]}/save-fps.json` }, stdio: 'ignore' });
await sleep(2500);
const browser = await chromium.launch();
for (const size of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
  const ctx = await browser.newContext({ viewport: size });
  const page = await ctx.newPage();
  await page.goto(URL); await page.fill('#name', 'Mess' + size.width); await page.click('#login-button');
  await page.waitForFunction(() => window.piraten.session.phase === 'playing' && window.piraten.session.sampleShips().length > 0 && window.piraten.game()?.scene.isActive('sea') === true);
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); await page.keyboard.down('ArrowLeft');
  await sleep(1500);
  const r = await page.evaluate(() => new Promise((resolve) => { let n = 0; const t0 = performance.now(); function f() { n++; if (performance.now() - t0 < 4000) requestAnimationFrame(f); else resolve(n / 4); } requestAnimationFrame(f); }));
  console.log(`${size.width}x${size.height}: ${r.toFixed(1)} Bilder/s`);
  await ctx.close();
}
await browser.close();
const done = new Promise((r) => server.once('exit', r)); server.kill('SIGINT'); await done;
