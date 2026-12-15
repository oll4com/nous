// UI checks on the demo web build (npm run export:preview first): the app as the App Studio preview serves it, with the recorded API.
// Needs Chrome and playwright-core on the host (not app dependencies): PLAYWRIGHT_CORE and CHROME override where they are.
// Run: npm run check:ui
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const dist = join(root, 'dist-demo');
const api = join(root, 'preview-api');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.ttf': 'font/ttf' };

// The preview's rules: /api/<path> from preview-api/<METHOD>/<path>.json (the query ignored), anything else a file of the export.
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path.startsWith('/api/')) {
    try {
      const rec = JSON.parse(await readFile(join(api, req.method, `${path.slice(5)}.json`), 'utf8'));
      res.writeHead(rec.status, { 'content-type': 'application/json', ...rec.headers });
      res.end(typeof rec.body === 'string' ? rec.body : JSON.stringify(rec.body));
    } catch { res.writeHead(404); res.end('{}'); }
    return;
  }
  for (const file of [join(dist, path), join(dist, `${path}.html`), join(dist, path, 'index.html')]) {
    if (await stat(file).then((info) => info.isFile(), () => false)) {
      res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
      res.end(await readFile(file));
      return;
    }
  }
  res.writeHead(404); res.end();
});
await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 412, height: 915 } });
  // Goals (operator 31/10 00:34): every card shows one line until tapped; a tap opens the full card, another closes it.
  await page.goto(`${base}/goals`);
  const heads = page.locator('[aria-expanded]');
  await heads.first().waitFor({ timeout: 20_000 });
  const count = await heads.count();
  assert.ok(count >= 2, 'the demo has goals');
  assert.equal(await page.locator('[aria-expanded="true"]').count(), 0, 'every goal starts collapsed');
  assert.equal(await page.getByText('Criteria', { exact: true }).count(), 0, 'no full card before a tap');
  await heads.first().click();
  await page.getByText('Criteria', { exact: true }).first().waitFor({ timeout: 5_000 });
  assert.equal(await page.getByText('Criteria', { exact: true }).count(), 1, 'the tapped goal opens, the others stay one line');
  await heads.first().click();
  await page.waitForTimeout(300);
  assert.equal(await page.getByText('Criteria', { exact: true }).count(), 0, 'a second tap closes it');

  // Remembered across restarts (operator 31/10 08:53): an open goal and the last tab come back after a reload, the preview's app restart.
  await page.goto(`${base}/goals`);
  await page.locator('[aria-expanded]').first().waitFor({ timeout: 20_000 });
  await page.locator('[aria-expanded]').first().click();
  await page.waitForTimeout(800);
  await page.reload();
  await page.locator('[aria-expanded]').first().waitFor({ timeout: 20_000 });
  await page.waitForTimeout(800);
  assert.equal(await page.locator('[aria-expanded="true"]').count(), 1, 'the goal opened before the restart is open after it');
  await page.locator('[aria-expanded="true"]').first().click();
  await page.waitForTimeout(800);
  await page.goto(`${base}/quotas`);
  await page.getByText('API providers', { exact: false }).first().waitFor({ timeout: 20_000 });
  await page.waitForTimeout(800);
  await page.goto(`${base}/`);
  await page.getByLabel('Refresh quotas now').waitFor({ timeout: 20_000 });
  assert.match(await page.getByRole('tab', { selected: true }).getAttribute('aria-label'), /^Quotas\b/, 'the app starts again on the tab it was on (its label may name low quotas)');
  await page.getByRole('tab', { name: 'Conversation', exact: true }).click();
  await page.waitForTimeout(800);
  console.log('ui-check: remembered (open goal after reload, Quotas tab when the app starts again)');

  // Go to my last message (operator 31/10 00:28): each press goes one of the operator's messages further back.
  await page.goto(`${base}/`);
  await page.getByText('And check the Vault broker report.').first().waitFor({ timeout: 20_000 });
  assert.equal(await page.getByRole('tab', { selected: true }).getAttribute('aria-label'), 'Conversation', 'back on the conversation it was left on');
  await page.waitForTimeout(1_500);
  // A newer release (operator 31/10 10:38): the banner shows on opening, Later hides it, the next open shows it again.
  const banner = page.getByText(/^New version /);
  await banner.waitFor({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Later', exact: true }).click();
  await page.waitForTimeout(400);
  assert.equal(await banner.count(), 0, 'Later hides the new version');
  await page.reload();
  await banner.waitFor({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Later', exact: true }).click();
  await page.waitForTimeout(400);
  console.log('ui-check: new version banner (shows on open, Later hides it until the next open)');
  const scrollTop = () => page.evaluate(() => {
    const row = [...document.querySelectorAll('div')].find((node) => node.childElementCount === 0 && node.textContent?.startsWith('What is happening'));
    let node = row?.parentElement ?? null;
    while (node && !(node.scrollHeight > node.clientHeight + 4 && getComputedStyle(node).overflowY !== 'visible')) node = node.parentElement;
    return Math.round(node?.scrollTop ?? -1);
  });
  const arrow = page.getByLabel('Go to my last message (press again for the one before)');
  const stops = [];
  for (let press = 0; press < 3; press += 1) {
    await arrow.click();
    await page.waitForTimeout(1_200);
    stops.push(await scrollTop());
  }
  assert.equal(new Set(stops).size, 3, `3 presses = 3 different messages (${stops.join(', ')})`);
  assert.ok(stops[0] > stops[1] && stops[1] > stops[2], 'each one further back');
  const shots = process.env.UI_CHECK_SHOTS; // a folder for the Shared screenshots, outside the repo

  // Shared (operator 13/11 08:12): every share saves to Downloads; a .conf also imports into the WireGuard tunnel, which opens with it.
  await page.goto(`${base}/shared`);
  await page.getByText('Phone-WireGuard.conf').first().waitFor({ timeout: 20_000 });
  assert.equal(await page.getByRole('button', { name: 'Save to Downloads' }).count(), 4, 'Save on every share (the demo has 4)');
  assert.equal(await page.getByRole('button', { name: 'Import into WireGuard tunnel' }).count(), 1, 'Import only on the .conf');
  if (shots) await page.screenshot({ path: join(shots, 'shared.png') });
  await page.getByRole('button', { name: 'Import into WireGuard tunnel' }).click();
  // The demo phone already has a tunnel: the .conf replaces it only after Replace.
  await page.getByText('Replace the saved tunnel?').waitFor({ timeout: 5_000 });
  if (shots) await page.screenshot({ path: join(shots, 'replace-confirm.png') });
  await page.getByRole('button', { name: 'Replace', exact: true }).click();
  await page.waitForURL(/\/settings\/tunnel$/, { timeout: 10_000, waitUntil: 'commit' });
  await page.getByText('sg.example.net:51820').first().waitFor({ timeout: 10_000 });
  if (shots) await page.screenshot({ path: join(shots, 'tunnel-imported.png') });
  console.log('ui-check: shared (Save on every share, Import on the .conf opens the tunnel with its endpoint)');
  console.log(`ui-check: ok (goals: ${count} collapsed, open and close; arrow stops at ${stops.join(' > ')})`);
} finally {
  await browser.close();
  server.close();
}
