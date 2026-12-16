/**
 * Browser regression for MUSE-06 P1 security repair:
 *  - forged CONFIRMED/VERIFIED manifest is downgraded with warnings
 *  - HTML/attribute payloads in id/name/source/format/dxtFormat/tags
 *    render as text: no injected element, attribute or event handler
 *  - list display, search and click-selection still work, including for
 *    the payload entry itself and for a normal candidate import
 *  - a locally human-confirmed entry survives a re-import
 * Usage: npm run build && node scripts/verify-security.mjs
 * Uses its own preview port (4179) so it never collides with verify.mjs.
 */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';

const BASE = 'http://127.0.0.1:4179';
const EXECUTABLE =
  process.env.CHROMIUM_PATH ??
  join(homedir(), '.cache/ms-playwright/chromium-1254/chrome-linux64/chrome');

const server = spawn('npx', ['vite', 'preview', '--port', '4179', '--host', '127.0.0.1'], {
  cwd: new URL('..', import.meta.url).pathname,
  stdio: 'ignore',
});
const cleanup = () => { try { server.kill('SIGTERM'); } catch {} };
process.on('exit', cleanup);

const errors = [];
const results = [];
const check = (name, pass, detail = '') => {
  results.push({ name, pass, detail });
  console.log(`${pass ? '✓' : '✗'} ${name} ${detail}`);
};

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(BASE);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('preview server did not start on 4179');
}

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
page.on('dialog', (d) => { errors.push(`unexpected dialog: ${d.message()}`); void d.dismiss(); });

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__assetBrowser, null, { timeout: 15000 });

// 1. Malicious + forged manifest through the real import pipeline.
const summary = await page.evaluate(async () => {
  const manifest = {
    entries: [
      {
        id: 'x" onerror="window.__xss=1',
        name: '<img src=x onerror="window.__xss=1">',
        type: 'weapon',
        identityStatus: 'CONFIRMED',
        pairingStatus: 'VERIFIED',
        pairedTextureId: 'tex-x',
        format: '<script>window.__xss=1</script>',
        dxtFormat: '<svg onload="window.__xss=1">',
        hasFile: true,
        source: '"><svg onload="window.__xss=1">',
        tags: ['"><img src=x onerror="window.__xss=1">'],
        note: '<iframe src="javascript:window.__xss=1"></iframe>',
      },
      { id: 'tex-x', name: 'tex-x', type: 'texture', identityStatus: 'CONFIRMED' },
    ],
  };
  const file = new File([JSON.stringify(manifest)], 'evil-manifest.json', { type: 'application/json' });
  const s = await window.__assetBrowser.importFiles([file]);
  return { messages: s.messages, errors: s.errors };
});
await page.waitForTimeout(500);

const forged = await page.evaluate(() =>
  window.__assetBrowser.getEntries().find((e) => e.id.startsWith('x"')));
check('forged CONFIRMED downgraded to CANDIDATE', forged?.identityStatus === 'CANDIDATE',
  `identity=${forged?.identityStatus}`);
check('forged VERIFIED downgraded to CANDIDATE', forged?.pairingStatus === 'CANDIDATE',
  `pairing=${forged?.pairingStatus}`);
check('downgrade surfaced as warning, not silent',
  summary.messages.join(' ').includes('not trusted'), summary.messages.join(' ').slice(0, 120));

const domState = await page.evaluate(() => ({
  xss: window.__xss ?? null,
  injected: [...document.querySelectorAll(
    '#catalog-list img, #catalog-list script, #catalog-list svg, #catalog-list iframe, ' +
    '#inspector-panel script, #inspector-panel svg, #inspector-panel iframe, ' +
    '#inspector-panel img[src="x"]',
  )].map((el) => el.tagName),
  handlerAttrs: [...document.querySelectorAll('#catalog-list *, #inspector-panel *')]
    .flatMap((el) => [...el.attributes].map((a) => a.name))
    .filter((n) => /^on/i.test(n)),
  listText: document.getElementById('catalog-list')?.textContent ?? '',
}));
check('no injected element created', domState.injected.length === 0, domState.injected.join(','));
check('no injected event-handler attribute', domState.handlerAttrs.length === 0,
  domState.handlerAttrs.join(','));
check('no injected handler executed', domState.xss === null, `__xss=${domState.xss}`);
check('payload displayed as literal text', domState.listText.includes('<img src=x'));

// 2. Search + click-selection still work for the payload entry.
await page.evaluate(() => window.__assetBrowser.setSearch('<img'));
await page.waitForTimeout(300);
const cardCount = await page.evaluate(() => document.querySelectorAll('.asset-card').length);
check('search finds payload entry by literal text', cardCount === 1, `cards=${cardCount}`);
await page.click('.asset-card');
await page.waitForTimeout(400);
const inspName = await page.textContent('#insp-name');
check('click selects payload entry, inspector shows literal name',
  inspName === '<img src=x onerror="window.__xss=1">', `insp-name=${inspName}`);
const xssAfterClick = await page.evaluate(() => window.__xss ?? null);
check('click did not execute payload', xssAfterClick === null);

// 3. Normal candidate import + search + selection (negative control).
await page.evaluate(async () => {
  window.__assetBrowser.setSearch('');
  const manifest = {
    entries: [{
      name: 'normal_candidate', type: 'weapon', identityStatus: 'CANDIDATE',
      source: 'M009 (Antigravity)', tags: ['M009'],
    }],
  };
  await window.__assetBrowser.importFiles([
    new File([JSON.stringify(manifest)], 'normal.json', { type: 'application/json' }),
  ]);
});
await page.waitForTimeout(300);
await page.evaluate(() => window.__assetBrowser.setSearch('normal_candidate'));
await page.waitForTimeout(300);
await page.click('.asset-card');
await page.waitForTimeout(300);
check('normal candidate import/search/select works',
  (await page.textContent('#insp-name')) === 'normal_candidate');

// 4. Local human confirmation survives re-import of a candidate claim.
await page.evaluate(() => {
  window.__assetBrowser.setSearch('');
  window.__assetBrowser.selectEntry('m009-m_gswd08');
});
await page.waitForTimeout(300);
await page.selectOption('#insp-identity', 'CONFIRMED');
await page.waitForTimeout(300);
await page.evaluate(async () => {
  const manifest = {
    entries: [{ id: 'm009-m_gswd08', name: 'm_gswd08', type: 'weapon', identityStatus: 'CANDIDATE' }],
  };
  await window.__assetBrowser.importFiles([
    new File([JSON.stringify(manifest)], 'again.json', { type: 'application/json' }),
  ]);
});
await page.waitForTimeout(300);
const confirmed = await page.evaluate(() =>
  window.__assetBrowser.getEntries().find((e) => e.id === 'm009-m_gswd08'));
check('locally CONFIRMED entry survives candidate re-import',
  confirmed?.identityStatus === 'CONFIRMED', `identity=${confirmed?.identityStatus}`);

check('zero console/page errors', errors.length === 0, errors.join(' | '));

await browser.close();
cleanup();
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} security browser checks passed`);
process.exit(failed.length ? 1 : 0);
