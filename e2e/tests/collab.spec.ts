import { Browser, BrowserContext, expect, Page, test } from '@playwright/test';

const run = Date.now();
const password = 'correct-horse-battery';

async function newUser(browser: Browser, name: string) {
  const context = await browser.newContext({ recordVideo: { dir: 'test-results/videos', size: { width: 1280, height: 760 } } });
  const page = await context.newPage();
  const email = `${name.toLowerCase()}-${run}@e2e.dev`;
  await page.goto('/register');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(page.getByTestId('user-name')).toHaveText(name);
  return { context, page, email, name };
}

const editor = (p: Page) => p.getByTestId('editor');

test('two people collaborate live; viewer is read-only; versions restore', async ({ browser }) => {
  const bob = await newUser(browser, 'Bob');
  const carol = await newUser(browser, 'Carol');
  const alice = await newUser(browser, 'Alice');
  const contexts: BrowserContext[] = [alice.context, bob.context, carol.context];

  try {
    // ── Alice creates a workspace and invites Bob (editor) and Carol (viewer)
    const a = alice.page;
    await a.getByTestId('new-workspace-name').fill('Acme');
    await a.getByTestId('create-workspace').click();
    await a.getByTestId('workspace-link').first().click();
    await expect(a.getByRole('heading', { name: 'Documents' })).toBeVisible();

    for (const [who, role] of [[bob, 'editor'], [carol, 'viewer']] as const) {
      await a.getByTestId('invite-email').fill(who.email);
      await a.getByTestId('invite-role').selectOption(role);
      await a.getByTestId('invite-submit').click();
      await expect(a.getByRole('status')).toHaveText('Member added');
    }

    await a.getByTestId('new-doc-title').fill('Launch plan');
    await a.getByTestId('create-doc').click();
    await expect(a.getByTestId('status')).toHaveText('connected');

    // ── Bob and Carol open the same document
    for (const who of [bob, carol]) {
      await who.page.goto('/');
      await who.page.getByTestId('workspace-link').first().click();
      await who.page.getByTestId('doc-link').first().click();
      await expect(who.page.getByTestId('status')).toHaveText('connected');
    }
    const b = bob.page;
    const c = carol.page;

    // ── presence: everyone sees the others
    await expect(a.getByTestId('peer')).toHaveCount(2);
    await expect(b.getByTestId('peer')).toHaveCount(2);

    // ── live typing both ways
    await editor(a).click();
    await editor(a).pressSequentially('Ship the beta on Friday.', { delay: 25 });
    await expect(editor(b)).toHaveValue('Ship the beta on Friday.');
    await expect(editor(c)).toHaveValue('Ship the beta on Friday.');

    await editor(b).click();
    await b.keyboard.press('Control+End');
    await editor(b).pressSequentially(' Bob: docs are ready.', { delay: 25 });
    await expect(editor(a)).toHaveValue('Ship the beta on Friday. Bob: docs are ready.');

    // ── read-only member cannot edit, and sees it in the UI
    await expect(editor(c)).toHaveAttribute('readonly', '');
    await expect(c.getByTestId('version-label')).toHaveCount(0);

    // ── version history: save, change, restore
    await a.getByTestId('version-label').fill('Before the rewrite');
    await a.getByTestId('save-version').click();
    await expect(a.getByTestId('versions')).toContainText('Before the rewrite');

    await editor(a).click();
    await a.keyboard.press('Control+A');
    await a.keyboard.type('Totally different text.');
    await expect(editor(b)).toHaveValue('Totally different text.');

    a.once('dialog', (d) => d.accept());
    await a.getByTestId('versions').getByRole('listitem').filter({ hasText: 'Before the rewrite' }).getByRole('button', { name: 'Restore' }).click();
    await expect(editor(a)).toHaveValue('Ship the beta on Friday. Bob: docs are ready.');
    await expect(editor(b)).toHaveValue('Ship the beta on Friday. Bob: docs are ready.');
    await expect(editor(c)).toHaveValue('Ship the beta on Friday. Bob: docs are ready.');

    // ── persistence: a reload brings the text back from the server
    await b.reload();
    await expect(editor(b)).toHaveValue('Ship the beta on Friday. Bob: docs are ready.');
  } finally {
    await Promise.all(contexts.map((ctx) => ctx.close())); // flushes videos
  }
});

test('unauthenticated visitors are sent to sign-in', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
});
