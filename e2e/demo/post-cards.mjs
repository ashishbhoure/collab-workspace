// Renders designed post images (1600x900) from the raw screenshots in promo/images.
//   node e2e/demo/post-cards.mjs
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const IN = resolve('../promo/images');
const OUT = resolve('../promo/post');
mkdirSync(OUT, { recursive: true });
const b64 = (f) => 'data:image/png;base64,' + readFileSync(`${IN}/${f}`).toString('base64');

const cards = [
  { file: 'post-1-live.png', img: '02-live-editing-presence.png', kicker: 'Live editing', title: 'Type together.<br/>Edits merge, never overwrite.', note: 'Yjs CRDT over WebSockets, presence for everyone in the doc' },
  { file: 'post-2-versions.png', img: '05-version-history.png', kicker: 'Version history', title: 'Save a version.<br/>Restore it later.', note: 'A restore is a normal edit, so every open screen updates live' },
  { file: 'post-3-roles.png', img: '04-viewer-read-only.png', kicker: 'Roles', title: 'Viewers read.<br/>Editors write.', note: 'Enforced on the server, not just hidden in the UI' },
];

const html = (c) => `<html><body style="margin:0;width:1600px;height:900px;background:radial-gradient(900px 600px at 75% 45%,#1b1f3d,#0c0e1a 70%);font-family:Inter,Segoe UI,sans-serif;color:#f4f5fb;position:relative;overflow:hidden">
<div style="position:absolute;left:90px;top:150px;width:560px">
  <div style="font-size:24px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:#8b85ff">${c.kicker}</div>
  <div style="margin-top:22px;font-size:62px;font-weight:900;letter-spacing:-.035em;line-height:1.05">${c.title}</div>
  <div style="margin-top:34px;font-size:27px;line-height:1.4;color:#aab0c8">${c.note}</div>
</div>
<div style="position:absolute;left:700px;top:180px;width:820px;height:536px;border-radius:20px;overflow:hidden;background:#fff;box-shadow:0 40px 100px rgba(0,0,0,.55),0 0 0 1px rgba(255,255,255,.08)">
  <div style="height:38px;background:#e9ebf2;display:flex;align-items:center;gap:9px;padding-left:16px"><i style="width:12px;height:12px;border-radius:50%;background:#c5c9d8"></i><i style="width:12px;height:12px;border-radius:50%;background:#c5c9d8"></i><i style="width:12px;height:12px;border-radius:50%;background:#c5c9d8"></i></div>
  <div style="position:relative;height:498px;overflow:hidden"><img src="${b64(c.img)}" style="position:absolute;left:-78px;top:-51px;width:976px;height:549px"/></div>
</div>
<div style="position:absolute;left:90px;bottom:60px;font-size:26px;color:#aab0c8;font-weight:500">Next.js · NestJS · Yjs · PostgreSQL · Redis · Terraform</div>
<div style="position:absolute;right:90px;bottom:60px;font-size:26px;color:#aab0c8;font-weight:500">github.com/ashishbhoure/collab-workspace</div>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
for (const c of cards) {
  await page.setContent(html(c));
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/${c.file}` });
}
await browser.close();
console.log('cards in', OUT);
