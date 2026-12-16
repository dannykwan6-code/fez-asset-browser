/**
 * Records a short demo video (import-less tour + autotest) via Playwright
 * video capture, then converts webm → mp4 with ffmpeg.
 * Usage: npm run build && node scripts/record-demo.mjs
 */
import { chromium } from 'playwright-core';
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const BASE = 'http://127.0.0.1:4178';
const EXECUTABLE =
  process.env.CHROMIUM_PATH ??
  join(homedir(), '.cache/ms-playwright/chromium-1254/chrome-linux64/chrome');
const ROOT = new URL('..', import.meta.url).pathname;
const RAW = join(ROOT, 'videos', 'raw');
mkdirSync(RAW, { recursive: true });

const server = spawn('npx', ['vite', 'preview', '--port', '4178', '--host', '127.0.0.1'], {
  cwd: ROOT, stdio: 'ignore',
});
process.on('exit', () => { try { server.kill('SIGTERM'); } catch {} });
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(BASE)).ok) break; } catch {}
  await new Promise((r) => setTimeout(r, 500));
}

const browser = await chromium.launch({
  executablePath: EXECUTABLE,
  args: ['--use-angle=swiftshader', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--no-sandbox'],
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 860 },
  recordVideo: { dir: RAW, size: { width: 1440, height: 860 } },
});
const page = await context.newPage();
const pause = (ms) => page.waitForTimeout(ms);

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__assetBrowser);
await pause(2200); // seeded candidates awaiting files

await page.evaluate(() => window.__assetBrowser.selectEntry('sample-sword'));
await pause(1600);
// Orbit drag on the viewport.
await page.mouse.move(720, 430);
await page.mouse.down();
await page.mouse.move(980, 380, { steps: 24 });
await page.mouse.up();
await pause(1200);

await page.evaluate(() => {
  window.__assetBrowser.setTab('texture');
  window.__assetBrowser.selectEntry('sample-tex-rune');
});
await pause(2000);

await page.evaluate(async () => {
  window.__assetBrowser.setTab('all');
  window.__assetBrowser.selectEntry('sample-sword');
  await window.__assetBrowser.setCompareMode(true);
});
await pause(2600);
await page.evaluate(async () => window.__assetBrowser.setCompareMode(false));

await page.evaluate(() => {
  window.__assetBrowser.setSearch('gswd');
  window.__assetBrowser.selectEntry('m009-m_gswd08');
});
await pause(2200);

await page.goto(`${BASE}/?autotest=1`, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__AUTOTEST_DONE__, null, { timeout: 60000 });
await pause(3500); // autotest results panel

await context.close();
await browser.close();
try { server.kill('SIGTERM'); } catch {}

const webm = readdirSync(RAW).filter((f) => f.endsWith('.webm')).sort().pop();
if (!webm) throw new Error('no video recorded');
const webmPath = join(RAW, webm);
const mp4Path = join(ROOT, 'videos', 'fez-asset-browser-demo.mp4');
execFileSync('ffmpeg', ['-y', '-i', webmPath, '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
  '-movflags', '+faststart', mp4Path], { stdio: 'inherit' });
const probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration,size',
  '-of', 'default=noprint_wrappers=1', mp4Path], { encoding: 'utf8' });
console.log(`demo video: ${mp4Path}\n${probe}`);
