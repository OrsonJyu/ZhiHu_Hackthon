// 按剪辑表把实机录屏剪成一段：每个镜头取原片的一段，可以加速、放大到页面的一块、把一块打码、加一行步骤说明。
// 剪辑表是 JSON（demo-edl.json），坐标都按原片的像素写（3456×2234）；用了缩小一半的代理片时这里自动折算。
// 镜头的画面先裁成 16:9 的一大块（base 是这一大块的上沿），再在里面放大：view 是最后看到的那一块，from_view 是开头看到的那一块（停 0.35 秒，再用 0.9 秒推过去）。
// 剪辑表里写了 xfade（秒）的话，相邻镜头之间叠化这么久，跳着剪的地方不生硬。
// 用法：node tools/demo-cut.mjs <demo-edl.json> <输出.mp4> [只剪第几个镜头，如 3 或 3-6]

import { chromium } from 'playwright-core';
import { spawnSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';

const [edlFile, out, only] = process.argv.slice(2);
if (!edlFile || !out) { console.error('用法：node tools/demo-cut.mjs <demo-edl.json> <输出.mp4> [镜头序号]'); process.exit(1); }
const edl = JSON.parse(readFileSync(edlFile, 'utf8'));
const [OW, OH] = edl.size, FPS = 30, ZIN = .9, ZWAIT = .35, XF = edl.xfade || 0;
const work = join(dirname(resolve(out)), 'demo-cut'); mkdirSync(work, { recursive: true });
const [lo, hi = lo] = only ? only.split('-').map(Number) : [1, edl.shots.length];

// 说明文字画成透明底的图：黑色的药丸，和知新网页上的按钮一个样子；快进的标记是浅色的小药丸
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1600, height: 300 }, deviceScaleFactor: 1 });
await page.setContent(`<style>body{margin:0;background:transparent;font-family:-apple-system,"PingFang SC",sans-serif;-webkit-font-smoothing:antialiased}
  #l{display:inline-flex;align-items:center;gap:14px;margin:24px;padding:14px 26px 14px 16px;border-radius:999px;background:#1a1917;color:#faf9f6;font-size:27px;font-weight:600;white-space:nowrap;box-shadow:0 14px 34px -12px rgba(0,0,0,.45)}
  #l i{flex:none;display:grid;place-items:center;width:36px;height:36px;border-radius:50%;background:#ffe56b;color:#1a1917;font-style:normal;font-size:21px;font-weight:700}
  #l.fast{padding:9px 18px;background:rgba(255,255,255,.92);color:#55524c;font-size:21px;box-shadow:inset 0 0 0 1px #e6e3dc,0 8px 20px -10px rgba(0,0,0,.3)}</style><div id="l"></div>`);
async function label(file, text, n, fast) {
  await page.evaluate(([text, n, fast]) => { const l = document.getElementById('l'); l.className = fast ? 'fast' : ''; l.innerHTML = (n ? `<i>${n}</i>` : '') + `<span></span>`; l.lastChild.textContent = text; }, [text, n, fast]);
  const box = await page.locator('#l').boundingBox(), clip = { x: box.x - 24, y: box.y - 24, width: box.width + 48, height: box.height + 48 };
  await page.screenshot({ path: file, clip, omitBackground: true });
  return [Math.round(clip.width), Math.round(clip.height)];
}

const files = [];
for (let i = 0; i < edl.shots.length; i++) {
  const s = edl.shots[i], file = join(work, `shot${String(i + 1).padStart(2, '0')}.mp4`);
  files.push(file);
  if (i + 1 < lo || i + 1 > hi) continue;
  const speed = s.speed ?? 1, dur = (s.to - s.from) / speed;
  // 加速 8 倍以上的用缩小一半的代理片，解码快得多
  const proxy = speed >= 8 && s.proxy !== false && edl.sources[s.src + '_proxy'], k = proxy ? .5 : 1, src = proxy || edl.sources[s.src];
  const BW = 3456 * k, BH = 1944 * k, by = s.base * k, sc = v => v.map(n => Math.round(n * k));
  const to = sc(s.view), from = sc(s.from_view || s.view);
  const e = `(1-cos(PI*clip((on-${FPS * ZWAIT})/${FPS * ZIN},0,1)))/2`, mix = (a, b) => a === b ? `${a}` : `(${a}+(${b - a})*${e})`;
  const chain = [`[0:v]setpts=(PTS-STARTPTS)/${speed},fps=${FPS}[v0]`];
  let cur = 'v0';
  (s.blur || []).forEach((b, j) => { const [x, y, w, h] = sc(b);
    chain.push(`[${cur}]split[p${j}][q${j}]`, `[q${j}]crop=${w}:${h}:${x}:${y},gblur=sigma=${26 * k}[r${j}]`, `[p${j}][r${j}]overlay=${x}:${y}[b${j}]`); cur = `b${j}`; });
  chain.push(`[${cur}]crop=${BW}:${BH}:0:${by},zoompan=z='${BW}/${mix(from[2], to[2])}':x='${mix(from[0], to[0])}':y='${mix(from[1], to[1])}-${by}':d=1:s=${OW}x${OH}:fps=${FPS}[z]`);
  cur = 'z';
  const inputs = ['-ss', String(s.from), '-t', String(s.to - s.from), '-i', src];
  const marks = [];
  if (s.label) marks.push([s.label, s.n, false, s.at || 'bc']);
  if (speed >= 4) marks.push([`快进 ${speed}×`, 0, true, s.fast_at || 'tr']);
  for (const [j, [text, n, fast, at]] of marks.entries()) {
    const png = join(work, `label${i + 1}-${j}.png`), [w, h] = await label(png, text, n, fast), m = 6;
    const x = at[1] === 'l' ? m : at[1] === 'r' ? OW - w - m : Math.round((OW - w) / 2), y = at[0] === 't' ? m : OH - h - m;
    inputs.push('-loop', '1', '-t', dur.toFixed(3), '-i', png);
    chain.push(`[${j + 1}:v]format=rgba,fade=in:st=${XF + .1}:d=0.25:alpha=1,fade=out:st=${Math.max(.4, dur - .3 - XF).toFixed(2)}:d=0.25:alpha=1[m${j}]`, `[${cur}][m${j}]overlay=${x}:${y}:format=auto[o${j}]`);
    cur = `o${j}`;
  }
  const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', ...inputs, '-filter_complex', chain.join(';'), '-map', `[${cur}]`, '-t', dur.toFixed(3), '-an',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '15', '-pix_fmt', 'yuv420p', '-r', String(FPS), file], { stdio: 'inherit' });
  if (r.status) { console.error(`第 ${i + 1} 个镜头没剪成`); process.exit(1); }
  console.log(`${i + 1}. ${s.what}  ${dur.toFixed(1)} 秒`);
}
await browser.close();

if (!only) {
  const durs = files.map(f => Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout.trim()));
  let r;
  if (XF) {
    let cur = '0:v', at = 0;
    const chain = [];
    for (let i = 1; i < files.length; i++) { at += durs[i - 1] - XF; chain.push(`[${cur}][${i}:v]xfade=transition=fade:duration=${XF}:offset=${at.toFixed(3)}[x${i}]`); cur = `x${i}`; }
    r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', ...files.flatMap(f => ['-i', f]), '-filter_complex', chain.join(';'), '-map', `[${cur}]`,
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-movflags', '+faststart', out], { stdio: 'inherit' });
  } else {
    const list = join(work, 'list.txt');
    writeFileSync(list, files.map(f => `file '${f}'`).join('\n'));
    r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', out], { stdio: 'inherit' });
  }
  if (r.status) process.exit(r.status);
  console.log(`${out}：${files.length} 个镜头，${(durs.reduce((a, b) => a + b, 0) - XF * (files.length - 1)).toFixed(1)} 秒`);
}
