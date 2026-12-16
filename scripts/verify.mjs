/**
 * Headless verification for MUSE-06:
 *  - loads the production build (vite preview, port 4178)
 *  - screenshots: candidate awaiting file / sample model+pairing /
 *    texture browser / comparison / search+inspector / autotest panel
 *  - REAL reload persistence: favorite + tag via UI, page.reload(), assert
 *  - runs ?autotest=1 and asserts every check passes
 *  - fails on any console/page error
 * Usage: npm run build && node scripts/verify.mjs
 */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const BASE = 'http://127.0.0.1:4178';
const EXECUTABLE =
  process.env.CHROMIUM_PATH ??
  join(homedir(), '.cache/ms-playwright/chromium-1254/chrome-linux64/chrome');
const OUT = new URL('../screenshots/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const server = spawn('npx', ['vite', 'preview', '--port', '4178', '--host', '127.0.0.1'], {
  cwd: new URL('..', import.meta.url).pathname,
  stdio: 'ignore',
});
const cleanup = () => { try { server.kill('SIGTERM'); } catch {} };
process.on('exit', cleanup);

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(BASE);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('preview server did not start');
}

const errors = [];
const results = [];
const check = (name, pass, detail = '') => {
  results.push({ name, pass, detail });
  console.log(`${pass ? '✓' : '✗'} ${name} ${detail}`);
};

await waitForServer();
const browser = await chromium.launch({
  executablePath: EXECUTABLE,
  args: [
    '--use-angle=swiftshader',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--no-sandbox',
  ],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(`console: ${msg.text()}`); });
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__assetBrowser, null, { timeout: 15000 });
await page.waitForTimeout(800);

const entryCount = await page.evaluate(() => window.__assetBrowser.getEntries().length);
check('seed catalog loaded', entryCount === 9, `entries=${entryCount}`);
await page.screenshot({ path: join(OUT, '01-main-candidate-awaiting-file.png') });

// Sample sword with paired texture (CANDIDATE pairing).
await page.evaluate(() => window.__assetBrowser.selectEntry('sample-sword'));
await page.waitForTimeout(900);
await page.screenshot({ path: join(OUT, '02-sample-weapon-paired-texture.png') });

// Texture browser.
await page.evaluate(() => {
  window.__assetBrowser.setTab('texture');
  window.__assetBrowser.selectEntry('sample-tex-rune');
});
await page.waitForTimeout(900);
await page.screenshot({ path: join(OUT, '03-texture-browser.png') });

// Comparison mode: sword vs character.
await page.evaluate(async () => {
  window.__assetBrowser.setTab('all');
  window.__assetBrowser.selectEntry('sample-sword');
  await window.__assetBrowser.setCompareMode(true);
});
await page.waitForTimeout(1200);
await page.screenshot({ path: join(OUT, '04-comparison-mode.png') });
await page.evaluate(async () => window.__assetBrowser.setCompareMode(false));

// Search + candidate inspector (original vs derivative SHA labels).
await page.evaluate(() => {
  window.__assetBrowser.setSearch('gswd');
  window.__assetBrowser.selectEntry('m009-m_gswd08');
});
await page.waitForTimeout(700);
const inspectorText = await page.textContent('#inspector-panel');
check('inspector labels original vs derivative SHA separately',
  inspectorText.includes('原始 SHA-256') && inspectorText.includes('轉換檔 SHA-256'));
check('candidate identity shown CANDIDATE', inspectorText.includes('CANDIDATE'));
await page.screenshot({ path: join(OUT, '05-search-candidate-inspector.png') });

// REAL reload persistence through the UI: favorite + tag, reload, assert.
await page.click('#btn-favorite');
await page.fill('#tag-input', 'reload-test-tag');
await page.click('#btn-add-tag');
await page.waitForTimeout(300);
await page.reload({ waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__assetBrowser, null, { timeout: 15000 });
const afterReload = await page.evaluate(() =>
  window.__assetBrowser.getEntries().find((e) => e.id === 'm009-m_gswd08'));
check('favorite + tag survive REAL page reload',
  afterReload.favorite === true && afterReload.tags.includes('reload-test-tag'),
  `fav=${afterReload.favorite} tags=${afterReload.tags.join(',')}`);

// Autotest (import GLB/PNG/DDS, pairing, versions, export/import, pak refusal…).
await page.goto(`${BASE}/?autotest=1`, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__AUTOTEST_DONE__, null, { timeout: 60000 });
const autotest = await page.evaluate(() => window.__AUTOTEST__);
for (const r of autotest) check(`autotest: ${r.name}`, r.pass, r.detail);
await page.waitForTimeout(600);
await page.screenshot({ path: join(OUT, '06-autotest-results.png') });

check('zero console/page errors', errors.length === 0, errors.join(' | '));

writeFileSync(join(OUT, '..', 'verify-results.json'), JSON.stringify({ results, errors }, null, 2));
await browser.close();
cleanup();
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} browser checks passed`);
process.exit(failed.length ? 1 : 0);
