// Captures real product screenshots (for posts and the promo video) from the running stack.
//   docker compose up -d --build   then:   node e2e/demo/screenshots.mjs
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:3000';
const OUT = process.env.OUT ?? '../promo/images';
mkdirSync(OUT, { recursive: true });
const run = Date.now();
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
const mk = async () =>
  (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 })).newPage();

async function register(page, name) {
  await page.goto(`${BASE}/register`);
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(`${name.toLowerCase()}-${run}@demo.dev`);
  await page.getByLabel('Password').fill('demo-password-123');
  await page.getByRole('button', { name: 'Sign up' }).click();
  await page.getByTestId('user-name').waitFor();
}

const [alice, bob, carol] = [await mk(), await mk(), await mk()];
await register(carol, 'Carol');
await register(bob, 'Bob');
await register(alice, 'Alice');

await alice.getByTestId('new-workspace-name').fill('Product Team');
await alice.getByTestId('create-workspace').click();
await alice.getByTestId('workspace-link').first().click();
for (const [who, role] of [['bob', 'editor'], ['carol', 'viewer']]) {
  await alice.getByTestId('invite-email').fill(`${who}-${run}@demo.dev`);
  await alice.getByTestId('invite-role').selectOption(role);
  await alice.getByTestId('invite-submit').click();
  await pause(600);
}
await alice.getByTestId('new-doc-title').fill('Q1 launch plan');
await alice.getByTestId('create-doc').click();
await alice.getByTestId('status').filter({ hasText: 'connected' }).waitFor();
await pause(400);
await alice.screenshot({ path: `${OUT}/01-workspace-members.png` });

// others join the same doc
for (const p of [bob, carol]) {
  await p.goto(`${BASE}/`);
  await p.getByTestId('workspace-link').first().click();
  await p.getByTestId('doc-link').first().click();
  await p.getByTestId('status').filter({ hasText: 'connected' }).waitFor();
}

const text = [
  'Q1 launch plan',
  '',
  '1. Ship the beta to 50 teams on Friday',
  '2. Docs and onboarding checklist ready by Thursday',
  '3. Load test the realtime layer before announcing',
].join('\n');
await alice.getByTestId('editor').fill(text);
await pause(1200);

// first draft saved as a version
await alice.getByTestId('version-label').fill('First draft');
await alice.getByTestId('save-version').click();
await pause(800);

// Bob edits concurrently at the end
await bob.getByTestId('editor').click();
await bob.keyboard.press('Control+End');
await bob.keyboard.type('\n4. Bob: pricing page copy is done');
await pause(1500);

await alice.screenshot({ path: `${OUT}/02-live-editing-presence.png` });
await bob.screenshot({ path: `${OUT}/03-second-editor-bob.png` });
await carol.screenshot({ path: `${OUT}/04-viewer-read-only.png` });

// a second version so history looks lived-in
await alice.getByTestId('version-label').fill('Added pricing');
await alice.getByTestId('save-version').click();
await pause(1000);
await alice.screenshot({ path: `${OUT}/05-version-history.png` });

await browser.close();
console.log('saved to', OUT);
