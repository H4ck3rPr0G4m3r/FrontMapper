import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';

async function clickMap(page: Page, x: number, y: number) {
  const box = (await page.locator('canvas[data-overlay]').boundingBox())!;
  const s = await page.evaluate(([mx, my]) => (window as any).__fm.mapToScreen(mx, my), [x + 0.5, y + 0.5]);
  await page.mouse.click(box.x + s.x, box.y + s.y);
}

test('Export refuses invalid info, then downloads the map zip', async ({ page }) => {
  await page.goto('/?fixture=render&editor=1');
  await page.waitForFunction(() => (window as any).__fm?.ready, null, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('menuitem', { name: /Generator files/ }).click();
  await expect(page.getByRole('alert')).toContainText('Fix the map info first');
  await expect(page.getByRole('tab', { name: 'Info' })).toHaveAttribute('aria-selected', 'true'); // opens where it is fixed
  await page.getByRole('button', { name: 'Dismiss' }).click();

  await page.getByLabel('Map name').fill('Test Sea');
  await page.getByRole('group', { name: 'Categories' }).getByRole('button', { name: 'Fictional' }).click();
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Generator files/ }).click()]);
  expect(dl.suggestedFilename()).toBe('testsea.zip');
  const files = unzipSync(new Uint8Array(readFileSync(await dl.path())));
  expect(Object.keys(files).sort()).toEqual(['CREDITS.md.snippet', 'frontmapper.json', 'preview.png', 'testsea/image.png', 'testsea/info.json']);
});

test('Play on OpenFront needs a name, then downloads scenario.json and shows the next steps', async ({ page }) => {
  await page.goto('/?fixture=render&editor=1');
  await page.waitForFunction(() => (window as any).__fm?.ready, null, { timeout: 20_000 });
  await page.getByRole('tab', { name: 'Info' }).click();
  await page.getByLabel('Map name').fill('');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const play = page.getByRole('menuitem', { name: /Play on OpenFront/ });
  await expect(play).toBeDisabled();
  await expect(play).toContainText('Give the map a name');
  await page.keyboard.press('Escape');
  await expect(play).toBeHidden();

  await page.getByLabel('Map name').fill('Test Sea');
  await page.getByRole('tab', { name: 'Nations' }).click();
  await page.keyboard.press('n');
  await clickMap(page, 650, 250); // land
  await clickMap(page, 300, 300); // water
  await expect(page.getByRole('textbox', { name: 'Nation name' })).toHaveCount(2);
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Play on OpenFront/ }).click()]);
  expect(dl.suggestedFilename()).toBe('testsea.scenario.json');
  const doc = JSON.parse(readFileSync(await dl.path(), 'utf8'));
  expect(doc).toMatchObject({ format: 2, meta: { name: 'Test Sea' }, nations: [], structures: [] });
  expect(atob(doc.terrain.tiles).length).toBe(doc.terrain.width * doc.terrain.height);
  expect(doc.mapNations.map((n: { spawn: number | null }) => n.spawn)).toEqual([250 * doc.terrain.width + 650, null]);

  const steps = page.getByRole('status', { name: 'Next steps in OpenFront' });
  await expect(steps).toContainText('Import a scenario file');
  await expect(steps).toContainText('1 nation has no spawn point');
  await expect(steps.getByRole('link', { name: 'Open the editor' })).toHaveAttribute('href', 'https://openfront.io/?scenario-editor=1#modal=scenario-editor');
  await steps.getByRole('button', { name: 'Close' }).click();
  await expect(steps).toBeHidden();
});

test('Save downloads a .frontmap project', async ({ page }) => {
  await page.goto('/?fixture=render&editor=1');
  await page.waitForFunction(() => (window as any).__fm?.ready, null, { timeout: 20_000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/\.frontmap$/);
});
