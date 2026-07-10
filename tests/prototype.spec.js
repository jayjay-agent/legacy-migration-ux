import { expect, test as base } from '@playwright/test';

const TARGET_NAME = 'Shop assistant';
const TARGET_PATH = '/agents/agent-shop-assistant/configure';
const MIGRATION_STATUS_KEY =
  'agent-studio-variant-a:agent-shop-assistant:migration-status';
const UPGRADE_TITLE = 'Upgrade this agent to the new Algolia Search tool';
const ROLLBACK_TITLE = 'Use the legacy search tool for this agent?';

const test = base.extend({
  runtimeAudit: [
    async ({ page, context, baseURL }, use) => {
      const consoleErrors = [];
      const pageErrors = [];
      const prohibitedRequests = [];
      const sockets = [];
      const baseOrigin = new URL(baseURL).origin;

      page.on('console', (message) => {
        if (message.type() === 'error') consoleErrors.push(message.text());
      });
      page.on('pageerror', (error) => pageErrors.push(error.message));
      page.on('websocket', (socket) => sockets.push(socket.url()));
      context.on('request', (request) => {
        const url = new URL(request.url());
        const dynamicType = ['fetch', 'xhr', 'eventsource'].includes(request.resourceType());
        const dynamicPath = /(?:^|\/)(?:api|functions?)(?:\/|$)|\/_vercel\//i.test(url.pathname);
        const unsafeMethod = !['GET', 'HEAD'].includes(request.method());
        if (url.origin !== baseOrigin || dynamicType || dynamicPath || unsafeMethod) {
          prohibitedRequests.push(`${request.method()} ${request.resourceType()} ${request.url()}`);
        }
      });

      await use();

      expect(consoleErrors, `Console errors:\n${consoleErrors.join('\n')}`).toEqual([]);
      expect(pageErrors, `Uncaught page errors:\n${pageErrors.join('\n')}`).toEqual([]);
      expect(prohibitedRequests, `Prohibited runtime requests:\n${prohibitedRequests.join('\n')}`).toEqual([]);
      expect(sockets, `WebSocket connections:\n${sockets.join('\n')}`).toEqual([]);
    },
    { auto: true },
  ],
});

async function openTargetFromList(page) {
  await page.goto('/');
  await page.getByRole('link', { name: new RegExp(TARGET_NAME, 'i') }).click();
  await expectTargetConfiguration(page);
}

async function expectTargetConfiguration(page) {
  await expect(page).toHaveURL(new RegExp(`${TARGET_PATH.replaceAll('/', '\\/')}$`));
  await expect(page.getByRole('heading', { name: TARGET_NAME, level: 1 })).toBeVisible();
}

async function expectLegacy(page) {
  const alert = page.getByRole('status');
  await expect(alert).toContainText(UPGRADE_TITLE);
  await expect(alert.getByRole('button', { name: 'Upgrade agent' })).toBeVisible();
  await expect(page.getByText('Legacy search', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Algolia Search actions' })).toBeHidden();
}

async function openUpgradeDialog(page) {
  const trigger = page.getByRole('button', { name: 'Upgrade agent' });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: UPGRADE_TITLE });
  await expect(dialog).toBeVisible();
  return { dialog, trigger };
}

async function confirmUpgrade(page) {
  const { dialog } = await openUpgradeDialog(page);
  await dialog.getByRole('button', { name: 'Upgrade agent' }).click();
  await expect(page.getByText('New search tool', { exact: true })).toBeVisible();
  await expect(page.getByText('AI Search Settings are available when you edit this tool.')).toBeVisible();
  await expect(page.getByRole('status')).toBeHidden();
}

async function openRollbackDialog(page) {
  const disclosure = page.getByRole('button', { name: 'Algolia Search actions' });
  await disclosure.click();
  await expect(disclosure).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: 'Use legacy search tool' }).click();
  const dialog = page.getByRole('dialog', { name: ROLLBACK_TITLE });
  await expect(dialog).toBeVisible();
  return { dialog, disclosure };
}

async function expectNoHorizontalOverflow(page) {
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth === document.documentElement.clientWidth,
      ),
    )
    .toBe(true);
}

test('root renders the fabricated agents list and target navigation works', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Agents', level: 1 })).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Search by agent name or ID' })).toBeVisible();
  const targetLink = page.getByRole('link', { name: new RegExp(TARGET_NAME, 'i') });
  await expect(targetLink).toBeVisible();
  await targetLink.click();
  await expectTargetConfiguration(page);
});

test('list search shows a matching agent and an intentional empty state', async ({ page }) => {
  await page.goto('/');
  const search = page.getByRole('searchbox', { name: 'Search by agent name or ID' });
  await search.fill('Shop');
  await expect(page.getByRole('link', { name: new RegExp(TARGET_NAME, 'i') })).toBeVisible();
  await search.fill('no fabricated agent has this name');
  await expect(page.getByText('No matching agents', { exact: true })).toBeVisible();
  await expect(page.getByText('Try adjusting your search.', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: new RegExp(TARGET_NAME, 'i') })).toHaveCount(0);
});

test('direct configuration routes load and unknown agents have a safe return path', async ({ page }) => {
  await page.goto(TARGET_PATH);
  await expect(page.getByRole('heading', { name: TARGET_NAME, level: 1 })).toBeVisible();
  await expectLegacy(page);

  await page.goto('/agents/unknown-agent/configure');
  await expect(page.getByRole('heading', { name: 'Agent not found', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Back to agents' }).click();
  await expect(page).toHaveURL(/\/$/);
});

test('unknown assets return 404 instead of the application document', async ({ request }) => {
  for (const path of [
    '/missing-prototype-asset.js',
    '/agents/missing-prototype-asset.js',
    '/.git/config',
  ]) {
    const response = await request.get(path);
    expect(response.status()).toBe(404);
    expect(response.headers()['content-type']).not.toContain('text/html');
  }
});

test('fresh legacy state contains only Variant A', async ({ page }) => {
  await page.goto(TARGET_PATH);
  await expectLegacy(page);
  await expect(page.getByText(/B Rich card|C List summary|D Coach|Migration coach/i)).toHaveCount(0);
  await expect(page.getByText('Search migration prototype variant', { exact: true })).toHaveCount(0);
});

test('invalid stored migration status is normalized to legacy before render', async ({ page }) => {
  await page.addInitScript(
    ({ key }) => window.sessionStorage.setItem(key, 'invalid-migration-status'),
    { key: MIGRATION_STATUS_KEY },
  );
  await page.goto(TARGET_PATH);

  await expectLegacy(page);
  await expect
    .poll(() =>
      page.evaluate(
        (key) => window.sessionStorage.getItem(key),
        MIGRATION_STATUS_KEY,
      ),
    )
    .toBe('legacy');
});

test('upgrade modal presents approved description, benefits, and risk', async ({ page }) => {
  await page.goto(TARGET_PATH);
  const { dialog } = await openUpgradeDialog(page);
  await expect(dialog).toContainText("This agent is using the legacy search tool. Upgrading moves it to Algolia's MCP-powered search foundation");
  await expect(dialog.getByRole('heading', { name: 'What improves' })).toBeVisible();
  for (const benefit of [
    'Unified search foundation:',
    'Smarter index selection:',
    'Better guided shopping experiences:',
    'More search control:',
  ]) {
    await expect(dialog.getByText(new RegExp(benefit))).toBeVisible();
  }
  const risk = dialog.getByRole('alert');
  await expect(risk).toContainText('Check your integration before publishing');
  await expect(risk).toContainText('This can be a breaking change');
});

test('upgrade Cancel, Close, and Escape do not mutate and restore invoker focus', async ({ page }) => {
  await page.goto(TARGET_PATH);
  let { dialog, trigger } = await openUpgradeDialog(page);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await expectLegacy(page);

  ({ dialog, trigger } = await openUpgradeDialog(page));
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await expectLegacy(page);

  ({ dialog, trigger } = await openUpgradeDialog(page));
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await expectLegacy(page);
});

test('native modal blocks background controls from activation', async ({ page }) => {
  await page.goto(TARGET_PATH);
  const { dialog } = await openUpgradeDialog(page);
  const backgroundControl = page.getByRole('button', { name: 'Back to agents' });

  await expect(backgroundControl.click({ timeout: 500 })).rejects.toThrow();
  await expect(dialog).toBeVisible();
  await expectTargetConfiguration(page);
  await expectLegacy(page);
});

test('keyboard focus remains inside an open migration dialog', async ({ page }) => {
  await page.goto(TARGET_PATH);
  const { dialog } = await openUpgradeDialog(page);

  for (let index = 0; index < 6; index += 1) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  }

  for (let index = 0; index < 4; index += 1) {
    await page.keyboard.press('Shift+Tab');
    expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  }
});

test('confirming upgrade changes the visible and recoverable state', async ({ page }) => {
  await page.goto(TARGET_PATH);
  await confirmUpgrade(page);
  await expect(page.getByRole('button', { name: 'Algolia Search actions' })).toBeVisible();
  await expect(page.getByText('Legacy search', { exact: true })).toHaveCount(0);
});

test('upgraded state survives back, forward, reopening, and refresh in the tab', async ({ page }) => {
  await openTargetFromList(page);
  await confirmUpgrade(page);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Agents', level: 1 })).toBeVisible();
  await page.goForward();
  await expectTargetConfiguration(page);
  await expect(page.getByText('New search tool', { exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Agents', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: new RegExp(TARGET_NAME, 'i') }).click();
  await expect(page.getByText('New search tool', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('New search tool', { exact: true })).toBeVisible();
});

test('rapid repeated migration activations produce one dialog and canonical states', async ({ page }) => {
  await page.goto(TARGET_PATH);

  const upgradeTrigger = page.getByRole('button', { name: 'Upgrade agent' });
  await upgradeTrigger.evaluate((button) => {
    button.click();
    button.click();
  });
  let dialog = page.getByRole('dialog', { name: UPGRADE_TITLE });
  await expect(dialog).toHaveCount(1);
  await expect(dialog).toBeVisible();

  const upgradeConfirm = dialog.getByRole('button', { name: 'Upgrade agent' });
  await upgradeConfirm.evaluate((button) => {
    button.click();
    button.click();
  });
  await expect(page.getByText('New search tool', { exact: true })).toBeVisible();
  await expect(page.getByText('Legacy search', { exact: true })).toHaveCount(0);

  const disclosure = page.getByRole('button', { name: 'Algolia Search actions' });
  await disclosure.click();
  const rollbackTrigger = page.getByRole('button', { name: 'Use legacy search tool' });
  await rollbackTrigger.evaluate((button) => {
    button.click();
    button.click();
  });
  dialog = page.getByRole('dialog', { name: ROLLBACK_TITLE });
  await expect(dialog).toHaveCount(1);
  await expect(dialog).toBeVisible();

  const rollbackConfirm = dialog.getByRole('button', { name: 'Use legacy search tool' });
  await rollbackConfirm.evaluate((button) => {
    button.click();
    button.click();
  });
  await expectLegacy(page);
  await expect(page.getByText('New search tool', { exact: true })).toHaveCount(0);
});

test('actions disclosure supports keyboard, Escape, outside close, and focus restoration', async ({ page }) => {
  await page.goto(TARGET_PATH);
  await confirmUpgrade(page);
  const disclosure = page.getByRole('button', { name: 'Algolia Search actions' });
  await disclosure.focus();
  await page.keyboard.press('Enter');
  await expect(disclosure).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', { name: 'Use legacy search tool' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(disclosure).toHaveAttribute('aria-expanded', 'false');
  await expect(disclosure).toBeFocused();

  await disclosure.click();
  await page.getByRole('heading', { name: 'Tools' }).click();
  await expect(disclosure).toHaveAttribute('aria-expanded', 'false');
  await expect(disclosure).toBeFocused();
  await expect(page.getByText('New search tool', { exact: true })).toBeVisible();
});

test('rollback cancel, Escape, confirm, and focus behavior are deterministic', async ({ page }) => {
  await page.goto(TARGET_PATH);
  await confirmUpgrade(page);
  let { dialog, disclosure } = await openRollbackDialog(page);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(disclosure).toBeFocused();
  await expect(page.getByText('New search tool', { exact: true })).toBeVisible();

  ({ dialog, disclosure } = await openRollbackDialog(page));
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(disclosure).toBeFocused();

  ({ dialog } = await openRollbackDialog(page));
  await dialog.getByRole('button', { name: 'Use legacy search tool' }).click();
  await expectLegacy(page);
});

test('reset query clears upgraded state before render and returns to the list', async ({ page }) => {
  await page.goto(TARGET_PATH);
  await confirmUpgrade(page);
  await page.goto('/?reset=1');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Agents', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: new RegExp(TARGET_NAME, 'i') }).click();
  await expectLegacy(page);
});

test('a clean second browser context does not inherit upgraded session state', async ({ page, browser, baseURL }) => {
  await page.goto(TARGET_PATH);
  await confirmUpgrade(page);

  const cleanContext = await browser.newContext();
  try {
    const cleanPage = await cleanContext.newPage();
    await cleanPage.goto(new URL(TARGET_PATH, baseURL).href);
    await expectLegacy(cleanPage);
  } finally {
    await cleanContext.close();
  }
});

test('full upgrade and rollback flow makes no dynamic requests or console errors', async ({ page }) => {
  await openTargetFromList(page);
  await confirmUpgrade(page);
  const { dialog } = await openRollbackDialog(page);
  await dialog.getByRole('button', { name: 'Use legacy search tool' }).click();
  await expectLegacy(page);
});

test('task controls fit without horizontal overflow @responsive', async ({ page }) => {
  await page.goto(TARGET_PATH);
  await expectLegacy(page);
  await expectNoHorizontalOverflow(page);

  let { dialog } = await openUpgradeDialog(page);
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeInViewport();
  await expect(dialog.getByRole('button', { name: 'Upgrade agent' })).toBeInViewport();
  await expectNoHorizontalOverflow(page);
  await dialog.getByRole('button', { name: 'Upgrade agent' }).click();

  const disclosure = page.getByRole('button', { name: 'Algolia Search actions' });
  await expect(disclosure).toBeInViewport();
  ({ dialog } = await openRollbackDialog(page));
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeInViewport();
  await expect(dialog.getByRole('button', { name: 'Use legacy search tool' })).toBeInViewport();
  await expectNoHorizontalOverflow(page);
});
