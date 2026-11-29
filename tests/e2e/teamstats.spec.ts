import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

// The receiving side TeamStats will use, served as a stand-in for their map creator.
const receiver = readFileSync(new URL('../../docs/teamstats/receiver.js', import.meta.url), 'utf8');
const FAKE_PAGE = `<!doctype html><title>TeamStats map creator (test)</title><p id="out">waiting</p>
<script>${receiver}
listenForFrontMapper({
  allowedOrigins: [location.search.includes('from=frontmapper') ? ${JSON.stringify('http://localhost:5179')} : ''],
  onMap: (map) => {
    const png = new Uint8Array(map.imagePng).slice(0, 8);
    window.__got = { name: map.name, folder: map.folder, pngSig: Array.from(png), nations: map.info.nations.length,
      previewBytes: map.previewPng.byteLength, credits: map.credits.length, width: map.manifest.width };
    document.getElementById('out').textContent = 'got ' + map.name;
  },
});
</script>`;

async function openEditorWithValidInfo(page: Page) {
  await page.goto('/?fixture=render&editor=1');
  await page.waitForFunction(() => (window as any).__fm?.ready, null, { timeout: 20_000 });
  await page.getByRole('tab', { name: 'Info' }).click();
  await page.getByLabel('Map name').fill('Test Sea');
  await page.getByRole('group', { name: 'Categories' }).getByRole('button', { name: 'Fictional' }).click();
}

test('Play on TeamStats opens their page and hands it the map', async ({ page, context }) => {
  await context.route('https://teamstats.pro/**', (r) => r.fulfill({ contentType: 'text/html', body: FAKE_PAGE }));
  await openEditorWithValidInfo(page);

  const [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Play on TeamStats' }).click()]);
  expect(tab.url()).toBe('https://teamstats.pro/map-creator.html?from=frontmapper');
  await expect(tab.locator('#out')).toHaveText('got Test Sea');
  const got = await tab.evaluate(() => (window as any).__got);
  expect(got.folder).toBe('testsea');
  expect(got.pngSig).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(got.previewBytes).toBeGreaterThan(0);
  expect(got.credits).toBeGreaterThan(0);
  expect(got.width).toBeGreaterThan(0);

  await expect(page.getByRole('status')).toContainText('Map sent to TeamStats');
  await expect(page.getByRole('button', { name: 'Play on TeamStats' })).toBeEnabled();
});

test('Play on TeamStats refuses invalid map info without opening a tab', async ({ page, context }) => {
  await page.goto('/?fixture=render&editor=1');
  await page.waitForFunction(() => (window as any).__fm?.ready, null, { timeout: 20_000 });
  let opened = false;
  context.on('page', () => (opened = true));
  await page.getByRole('button', { name: 'Play on TeamStats' }).click();
  await expect(page.getByRole('alert')).toContainText('Fix the map info first');
  expect(opened).toBe(false);
});

test('Play on TeamStats reports a closed tab', async ({ page, context }) => {
  // A page that never answers, like TeamStats before it supports FrontMapper.
  await context.route('https://teamstats.pro/**', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><p>no receiver</p>' }));
  await openEditorWithValidInfo(page);
  const [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Play on TeamStats' }).click()]);
  await tab.waitForLoadState();
  await tab.close();
  await expect(page.getByRole('alert')).toContainText('The TeamStats tab was closed');
});

test('Play on TeamStats ignores messages from other origins', async ({ page, context }) => {
  // An impostor on another origin that says "ready" must not receive the map.
  await context.route('https://teamstats.pro/**', (r) => r.fulfill({ status: 302, headers: { location: 'https://evil.example/' } }));
  await context.route('https://evil.example/**', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><script>
        window.addEventListener('message', (e) => { window.__leak = e.data; });
        window.opener.postMessage({ type: 'frontmapper:ready', version: 1 }, '*');
      </script>`,
    }),
  );
  await openEditorWithValidInfo(page);
  const [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Play on TeamStats' }).click()]);
  await tab.waitForLoadState();
  await expect(page.getByRole('button', { name: 'Play on TeamStats' })).toBeDisabled(); // still waiting for TeamStats
  await page.waitForTimeout(1500);
  expect(await tab.evaluate(() => (window as any).__leak ?? null)).toBeNull();
  await tab.close();
  await expect(page.getByRole('alert')).toContainText('The TeamStats tab was closed');
});
