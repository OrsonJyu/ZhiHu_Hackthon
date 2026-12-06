// 按页面里的 window.SFX（音效时间表）把音效库里的声音摆到时间线上，写成 48kHz 单声道 WAV。
// 哪种音效用哪个文件写在 sfx-map.json（bell 那几层是代码合成的音，不是文件）；文件本身在文件库里（不进仓库），来源和授权见 SOUNDS.md。
// 用法：node tools/sfx.mjs <页面.html 或 http 地址> <sfx-map.json> <音效库文件夹> <输出.wav>

import { chromium } from 'playwright-core';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';

const [pageFile, mapFile, lib, out] = process.argv.slice(2);
if (!pageFile || !mapFile || !lib || !out) { console.error('用法：node tools/sfx.mjs <页面> <sfx-map.json> <音效库文件夹> <输出.wav>'); process.exit(1); }
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
await page.goto(/^https?:/.test(pageFile) ? pageFile + '?render' : 'file://' + resolve(pageFile) + '?render');
await page.evaluate(() => window.READY);
const { events, duration } = await page.evaluate(() => ({ events: window.SFX, duration: window.DURATION }));
await browser.close();

const SR = 48000;
const buf = new Float32Array(Math.ceil(duration * SR));
// 固定的伪随机，每次合成一样
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// 读一个声音文件（可以只取中间一段），转成单声道，最响的地方定为 1
const cache = {};
function sample(file, from = 0, to) {
  const key = `${file}|${from}|${to}`;
  if (cache[key]) return cache[key];
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', join(lib, file), '-ss', String(from), ...(to ? ['-to', String(to)] : []), '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  if (r.status || !r.stdout.length) throw new Error(`读不了 ${file}：${r.stderr}`);
  const x = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length >> 2).slice();
  const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-6), n = x.length, f = Math.round(.004 * SR);
  for (let i = 0; i < n; i++) x[i] = x[i] / peak * Math.min(1, i / f, (n - 1 - i) / f);   // 两头各 4 毫秒淡入淡出，剪出来的一段不会咔哒响
  return cache[key] = x;
}
// 摆上去：rate 是播放速度（大于 1 音高更高），shift 是相对事件时间往后挪多少秒
function place(t0, x, gain, rate = 1) {
  const s0 = Math.round(t0 * SR), n = Math.floor(x.length / rate);
  for (let i = 0; i < n; i++) { const j = s0 + i; if (j < 0 || j >= buf.length) continue;
    const k = i * rate, a = Math.floor(k), b = Math.min(a + 1, x.length - 1); buf[j] += gain * (x[a] + (x[b] - x[a]) * (k - a)); }
}

// 钢琴一样的一声（代码合成）：一个正弦加一个泛音，很快衰减。划线和点要点用它，音高按曲子的主音算
function bell(t0, f, amp, decay) { const s0 = Math.round(t0 * SR);
  for (let i = 0; i < 1.4 * SR && s0 + i < buf.length; i++) { const t = i / SR; if (s0 + i >= 0) buf[s0 + i] += amp * Math.min(1, t * 600) * Math.exp(-t * decay) * (Math.sin(2 * Math.PI * f * t) + .3 * Math.sin(2 * Math.PI * f * 2 * t) * Math.exp(-t * 6)); } }

const { kinds: map, tonic } = JSON.parse(readFileSync(mapFile, 'utf8'));
const nth = {};
for (const e of events) {
  const layers = map[e.kind];
  if (!layers) throw new Error('sfx-map.json 里没有这种音效：' + e.kind);
  const i = nth[e.kind] = (nth[e.kind] ?? -1) + 1;
  for (const l of layers) {
    if (l.bell) { bell(e.t + (l.shift ?? 0), tonic * l.bell[i % l.bell.length], l.amp, l.decay); continue; }
    // slices：同一个文件里的好几下（键盘），每次随机挑一下；rates：一次比一次高（点要点）
    const [from, to] = l.slices ? l.slices[Math.floor(rnd() * l.slices.length)] : [l.from ?? 0, l.to];
    const vary = l.vary ? 1 + l.vary * (rnd() * 2 - 1) : 1;
    place(e.t + (l.shift ?? 0), sample(l.file, from, to), l.gain * vary, (l.rates ? l.rates[i % l.rates.length] : l.rate ?? 1) * (l.vary ? 1 + l.vary * .3 * (rnd() * 2 - 1) : 1));
  }
}

// 写 16 位 PCM 的 WAV
const pcm = Buffer.alloc(buf.length * 2);
buf.forEach((v, i) => pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), i * 2));
const head = Buffer.alloc(44);
head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVE', 8); head.write('fmt ', 12);
head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(SR, 24); head.writeUInt32LE(SR * 2, 28);
head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(pcm.length, 40);
await writeFile(out, Buffer.concat([head, pcm]));
console.log(`${out}：${events.length} 个音效，${duration.toFixed(2)} 秒`);
