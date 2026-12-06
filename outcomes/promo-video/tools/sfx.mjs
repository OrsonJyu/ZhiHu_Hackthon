// 按页面里的 window.SFX（音效时间表）合成音效轨，写成 48kHz 单声道 WAV。声音全部用代码合成，没有外部素材。
// 用法：node tools/sfx.mjs <页面.html 或 http 地址> <输出.wav> [主音的频率，默认 329.63（E）]
//       有音高的音效（划线、点要点、钟声）都按主音算，换了曲子把主音改成曲子的调。

import { chromium } from 'playwright-core';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const [pageFile, out, tonic_] = process.argv.slice(2);
const TONIC = Number(tonic_ || 329.63);
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
await page.goto(/^https?:/.test(pageFile) ? pageFile + '?render' : 'file://' + resolve(pageFile) + '?render');
await page.evaluate(() => window.READY);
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
  // 标志：主音和五度的钟声
  chime: t0 => add(t0, 3, t => {
    const env = Math.exp(-t * 1.6) * Math.min(1, t * 400);
    return .12 * env * (Math.sin(2 * Math.PI * TONIC * 2 * t) + .6 * Math.sin(2 * Math.PI * TONIC * 3 * t) + .35 * Math.sin(2 * Math.PI * TONIC * 4 * t) * Math.exp(-t * 2));
  }),
  // 白色推进来：往上冲的气声，冲到头突然收住
  push: t0 => whoosh(t0, .35, .3),
  // 卡住：一下闷响
  stall: t0 => add(t0, .25, t => .3 * Math.sin(2 * Math.PI * (75 - 60 * t) * t) * Math.exp(-t * 22)),
  // 再推过去：更长更响，直接撞上
  push2: t0 => whoosh(t0, .45, .42),
  // 撞到底：往下掉的低音，加一下短的气声
  hit: t0 => { const lp = lowpass(.25); let ph = 0;
    add(t0, 1.1, t => { ph += 2 * Math.PI * (48 + 70 * Math.exp(-t * 18)) / SR; return .5 * Math.sin(ph) * Math.exp(-t * 4.5) * Math.min(1, t * 900) + .3 * lp(noise()) * Math.exp(-t * 30); }); },
  // 划线：笔扫过去的气声，加一个轻的音。三次一次比一次高；mark 是问，mark2 是答
  mark: (t0, i) => { swipe(t0, .3); bell(t0 + .04, TONIC * 2 * PENTA[i % 3], .07, 5); },
  mark2: (t0, i) => { swipe(t0, .36); bell(t0 + .04, TONIC * 2 * PENTA[i % 3 + 2] , .09, 4); },
  // 点一条要点：一下“啵”，音一下比一下高
  pick: (t0, i) => { add(t0, .04, t => .16 * Math.sin(2 * Math.PI * 500 * t) * Math.exp(-t * 150)); bell(t0, TONIC * 2 * PENTA[i % 5], .1, 7); },
  // 零件落下：很轻的一下“嗒”
  tok: t0 => add(t0, .06, t => .07 * Math.sin(2 * Math.PI * 420 * t) * Math.exp(-t * 90)),
};
// 大调五声音阶，从主音往上
const PENTA = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3];
function bell(t0, f, amp, decay) { add(t0, 1.4, t => amp * Math.min(1, t * 600) * Math.exp(-t * decay) * (Math.sin(2 * Math.PI * f * t) + .3 * Math.sin(2 * Math.PI * f * 2 * t) * Math.exp(-t * 6))); }
function swipe(t0, len) { const lp = lowpass(.5), lp2 = lowpass(.08); add(t0, len, t => { const n = noise(); return .05 * (lp(n) - lp2(n)) * Math.sin(Math.PI * t / len) ** 2; }); }
// 气声越来越响、越来越亮，到头就断
function whoosh(t0, len, amp) { let y = 0; add(t0, len, t => { const k = t / len; y += (.03 + .5 * k * k) * (noise() - y); return amp * y * k * k * Math.min(1, (len - t) * 250); }); }
const nth = {};
for (const e of events) { const i = nth[e.kind] = (nth[e.kind] ?? -1) + 1; (SOUNDS[e.kind] || (() => { throw new Error('没有这种音效：' + e.kind); }))(e.t, i); }

// 写 16 位 PCM 的 WAV
const pcm = Buffer.alloc(buf.length * 2);
buf.forEach((v, i) => pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), i * 2));
const head = Buffer.alloc(44);
head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVE', 8); head.write('fmt ', 12);
head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(SR, 24); head.writeUInt32LE(SR * 2, 28);
head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(pcm.length, 40);
await writeFile(out, Buffer.concat([head, pcm]));
console.log(`${out}：${events.length} 个音效，${duration.toFixed(2)} 秒`);
