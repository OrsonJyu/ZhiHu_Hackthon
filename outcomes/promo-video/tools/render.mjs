// 逐帧渲染一段 HTML 动画：打开页面，调 window.seek(秒) 拨到每一帧再截图，交给 ffmpeg 编成 MP4。
// 用法：node tools/render.mjs <页面.html> <输出.mp4> [帧率]
//       node tools/render.mjs <页面.html> --stills <目录> 1,3.5,9   只截这几秒的画面
//       <页面> 也可以是 http://127.0.0.1:8787/promo/v5.html 这样的地址

import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const [page_, out, arg] = process.argv.slice(2);
if (!page_ || !out) { console.error('用法：node tools/render.mjs <页面.html> <输出.mp4> [帧率]'); process.exit(1); }

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
// 页面可以是本地文件，也可以是地址（放了真实网页的动画页面要从演示服务打开）；页面有 window.READY 就等它准备好
await page.goto(/^https?:/.test(page_) ? page_ + '?render' : 'file://' + resolve(page_) + '?render');
await page.evaluate(() => document.fonts.ready);
await page.evaluate(() => window.READY);
const stage = page.locator('#stage');

if (out === '--stills') {
  const dir = arg;
  const times = process.argv[5].split(',').map(Number);
  await mkdir(dir, { recursive: true });
  for (const t of times) {
    await page.evaluate(t => window.seek(t), t);
    await stage.screenshot({ path: `${dir}/t${String(t).replace('.', '_')}.jpg`, type: 'jpeg', quality: 85 });
  }
  console.log(`截了 ${times.length} 张到 ${dir}`);
} else {
  const fps = Number(arg || 30);
  const total = Math.round(await page.evaluate(() => window.DURATION) * fps);
  const ff = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps), '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let i = 0; i < total; i++) {
    await page.evaluate(t => window.seek(t), i / fps);
    ff.stdin.write(await stage.screenshot({ type: 'png' }));
    if (i % (fps * 5) === 0) process.stdout.write(`${(i / fps).toFixed(0)}s `);
  }
  ff.stdin.end();
  await new Promise((ok, no) => ff.on('close', c => c ? no(new Error('ffmpeg 退出码 ' + c)) : ok()));
  console.log(`\n${out}：${total} 帧`);
}
await browser.close();
