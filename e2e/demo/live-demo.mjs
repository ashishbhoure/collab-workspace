// Visible, slowed-down walkthrough: two browser windows side by side collaborate live.
//   docker compose up -d --build   (stack running)   then:   node e2e/demo/live-demo.mjs
import { chromium } from '@playwright/test';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:3000';
const run = Date.now();
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (m) => console.log(`\n▶ ${m}`);

async function openWindow(x, label) {
  const browser = await chromium.launch({
    headless: false,
    slowMo: 350,
    args: [`--window-position=${x},20`, '--window-size=840,820'],
  });
  const context = await browser.newContext({ viewport: null });
  const page = await context.newPage();
  console.log(`  opened window: ${label}`);
  return { browser, page };
}

async function register(page, name) {
  await page.goto(`${BASE}/register`);
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(`${name.toLowerCase()}-${run}@demo.dev`);
  await page.getByLabel('Password').fill('demo-password-123');
  await page.getByRole('button', { name: 'Sign up' }).click();
  await page.getByTestId('user-name').waitFor();
}

say('Opening two browser windows: Alice (left) and Bob (right)');
const alice = await openWindow(0, 'Alice');
const bob = await openWindow(860, 'Bob');
const a = alice.page;
const b = bob.page;

say('Both people register an account (passwords are hashed with bcrypt; the server returns a JWT)');
await register(b, 'Bob');
await register(a, 'Alice');

say('Alice creates a workspace and invites Bob by email as an editor (role stored in Postgres)');
await a.getByTestId('new-workspace-name').fill('Product Team');
await a.getByTestId('create-workspace').click();
await a.getByTestId('workspace-link').first().click();
await a.getByTestId('invite-email').fill(`bob-${run}@demo.dev`);
await a.getByTestId('invite-role').selectOption('editor');
await a.getByTestId('invite-submit').click();
await a.getByRole('status').waitFor();

say('Alice creates a document: her browser opens a WebSocket to /collab/<workspace>/<document>');
await a.getByTestId('new-doc-title').fill('Launch plan');
await a.getByTestId('create-doc').click();
await a.getByTestId('status').filter({ hasText: 'connected' }).waitFor();

say('Bob opens the same workspace and document (he sees it because he is a member)');
await b.goto(`${BASE}/`);
await b.getByTestId('workspace-link').first().click();
await b.getByTestId('doc-link').first().click();
await b.getByTestId('status').filter({ hasText: 'connected' }).waitFor();
await pause(1200);
console.log('  note the coloured presence chips: each window now shows the other person');

say('Alice types. Every keystroke becomes a small CRDT update sent over the socket; Bob sees it live');
await a.getByTestId('editor').click();
await a.getByTestId('editor').pressSequentially('Launch plan: ship the beta on Friday.', { delay: 90 });
await pause(1500);

say('Bob types at the same time at the end of the line: concurrent edits merge, nothing is overwritten');
await b.getByTestId('editor').click();
await b.keyboard.press('Control+End');
await b.getByTestId('editor').pressSequentially(' (Bob) Docs are ready.', { delay: 90 });
await pause(1500);

say('Alice saves a version, then rewrites the text completely');
await a.getByTestId('version-label').fill('First draft');
await a.getByTestId('save-version').click();
await pause(800);
await a.getByTestId('editor').click();
await a.keyboard.press('Control+A');
await a.keyboard.type('Oops, I replaced everything.', { delay: 60 });
await pause(1500);

say('Alice restores "First draft": the old text comes back in BOTH windows without a reload');
a.once('dialog', (d) => d.accept());
await a.getByTestId('versions').getByRole('listitem').filter({ hasText: 'First draft' }).getByRole('button', { name: 'Restore' }).click();
await pause(3000);

say('Done. Both windows stay open for 40 seconds so you can click around and type yourself.');
console.log('  (try typing in one window and watch the other; close the windows to finish early)');
await Promise.race([pause(40_000), new Promise((r) => alice.browser.on('disconnected', r))]);
await Promise.allSettled([alice.browser.close(), bob.browser.close()]);
console.log('\nDemo finished.');
