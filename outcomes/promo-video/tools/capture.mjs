// 从本地演示服务（tools/demo-server.mjs，先启动它）截界面素材到 shots/：两倍清晰度、透明底、带上卡片阴影。
// 用法：node tools/capture.mjs [演示服务地址]

import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';

const BASE = process.argv[2] || 'http://127.0.0.1:8787/#s=promodemo00000000001';
const OUT = new URL('../shots/', import.meta.url).pathname;
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 1800 }, deviceScaleFactor: 2 });
await page.goto(BASE);
await page.waitForTimeout(3000);
// 去掉光晕和底色，素材放到视频里自己的背景上
const bare = () => page.addStyleTag({ content: '.cloud{display:none!important} html,body{background:transparent!important} .wire{display:none!important}' });
await bare();

async function shot(name, locator, pad = 36, crop = null) {
  const box = await locator.boundingBox();
  if (!box) throw new Error(`没找到：${name}`);
  const h = crop ? Math.min(box.height, crop) : box.height;
  await page.screenshot({ path: OUT + name + '.png', omitBackground: true,
    clip: { x: box.x - pad, y: box.y - pad, width: box.width + pad * 2, height: h + pad * 2 } });
  console.log(name);
}

await shot('hub', page.locator('section.hub'), 24);
await shot('slot-ai', page.locator('button.slot').nth(0));
await shot('slot-apps', page.locator('button.slot').nth(1));
await shot('slot-upload', page.locator('button.slot').nth(2));
for (let i = 0; i < 3; i++) await shot(`exp-${i + 1}`, page.locator('button.item.note').nth(i));
await shot('q-1', page.locator('article.q.card').nth(0));
await shot('q-2', page.locator('article.q.card').nth(1));
await shot('q-1-head', page.locator('article.q.card').nth(0).locator('div.ask'));

// 常用应用的面板
await page.locator('button.slot').nth(1).click();
await page.waitForTimeout(900);
await shot('apps-panel', page.locator('button.slot').nth(1).locator('xpath=following::*[contains(., "GitHub")][1]').filter({ hasText: 'Google Drive' }).first(), 36);
await page.mouse.click(1380, 1700); await page.waitForTimeout(600);

// 我的 AI：只截三个 AI 那一排，不截连接器地址
await page.locator('button.slot').nth(0).click();
await page.waitForTimeout(900);
await shot('ai-row', page.getByRole('button', { name: /WorkBuddy/ }).locator('xpath=..'), 24);
await page.mouse.click(1380, 1700); await page.waitForTimeout(600);

// 写回答
await page.getByRole('button', { name: '接着写' }).click();
await page.waitForTimeout(1500);
await bare();
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForTimeout(300);
const cards = page.locator('section.area .card');
await shot('write-ask', cards.nth(0));
await shot('write-detail', cards.nth(1), 36, 640);
await browser.close();
