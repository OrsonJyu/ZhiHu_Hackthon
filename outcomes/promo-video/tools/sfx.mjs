// 按页面里的 window.SFX（音效时间表）合成音效轨，写成 48kHz 单声道 WAV。声音全部用代码合成，没有外部素材。
// 用法：node tools/sfx.mjs <页面.html> <输出.wav>

import { chromium } from 'playwright-core';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const [pageFile, out] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
await page.goto('file://' + resolve(pageFile) + '?render');
const { events, duration } = await page.evaluate(() => ({ events: window.SFX, duration: window.DURATION }));
await browser.close();

const SR = 48000;
const buf = new Float32Array(Math.ceil((duration + 3) * SR));
// 固定的伪随机，每次合成一样
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const noise = () => rnd() * 2 - 1;

function add(t0, len, fn) {
  const s0 = Math.round(t0 * SR), n = Math.round(len * SR);
  for (let i = 0; i < n && s0 + i < buf.length; i++) if (s0 + i >= 0) buf[s0 + i] += fn(i / SR, i);
}
// 一阶低通，给噪声去掉刺耳的高频
const lowpass = (a) => { let y = 0; return x => (y += a * (x - y)); };

const SOUNDS = {
  // 键盘：短促的噪声加一点低频的“嗒”，每下轻重略有不同
  key: t0 => { const amp = .16 + .08 * rnd(), lp = lowpass(.35), f = 180 + 60 * rnd();
    add(t0, .05, t => amp * (lp(noise()) * Math.exp(-t * 160) + .6 * Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 90))); },
  // 全选：很轻的一声高音
  select: t0 => add(t0, .06, t => .06 * Math.sin(2 * Math.PI * 1760 * t) * Math.exp(-t * 60)),
  // 删掉：往下扫的气声
  delete: t0 => { const lp = lowpass(.2); add(t0, .22, t => .14 * lp(noise()) * Math.sin(Math.PI * t / .22) ** 2); },
  // 发送：往上滑的“啵”加一点气声
  send: t0 => { const lp = lowpass(.15); let ph = 0;
    add(t0, .16, t => { ph += 2 * Math.PI * (320 + 2200 * t) / SR; return .22 * Math.sin(ph) * Math.exp(-t * 28) + .05 * lp(noise()) * Math.exp(-t * 20); }); },
  // 数字滚动：细小的滴答
  tick: t0 => add(t0, .02, t => .05 * Math.sin(2 * Math.PI * 2600 * t) * Math.exp(-t * 250)),
  // 按下按钮
  click: t0 => { const lp = lowpass(.4); add(t0, .05, t => .22 * (lp(noise()) * Math.exp(-t * 220) + .5 * Math.sin(2 * Math.PI * 900 * t) * Math.exp(-t * 120))); },
  // 标志：E 和 B 的钟声（曲子以 E 为主）
  chime: t0 => add(t0, 3, t => {
    const env = Math.exp(-t * 1.6) * Math.min(1, t * 400);
    return .12 * env * (Math.sin(2 * Math.PI * 659.25 * t) + .6 * Math.sin(2 * Math.PI * 987.77 * t) + .35 * Math.sin(2 * Math.PI * 1318.5 * t) * Math.exp(-t * 2));
  }),
};
for (const e of events) (SOUNDS[e.kind] || (() => { throw new Error('没有这种音效：' + e.kind); }))(e.t);

// 写 16 位 PCM 的 WAV
const pcm = Buffer.alloc(buf.length * 2);
buf.forEach((v, i) => pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), i * 2));
const head = Buffer.alloc(44);
head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVE', 8); head.write('fmt ', 12);
head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(SR, 24); head.writeUInt32LE(SR * 2, 28);
head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(pcm.length, 40);
await writeFile(out, Buffer.concat([head, pcm]));
console.log(`${out}：${events.length} 个音效，${duration.toFixed(2)} 秒`);
