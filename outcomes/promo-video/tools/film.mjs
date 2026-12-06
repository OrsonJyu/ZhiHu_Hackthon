// 把四段接成整片：开场（已经配好声音）→ 转场 → 实机演示（剪好的录屏叠进版面里的窗口）→ 内置的知新、接下来和结尾。
// 录屏叠在 tail.html 的 window.VIDEO_RECT 那一块，四角切圆，开头结尾各淡 0.4 秒；版面用转场的最后一帧。
// 后三段的声音在这里混：配乐轨（score.mjs 按 score-tail.json 剪的，时间从转场开头算）加两段音效，
// 音量关系和开场一样（曲子 0.35，有曲子的地方音效 2 倍），再加开场混音时加的那个固定分贝数（--gain，mix.mjs 会打印），响度才接得上。
// 用法：node tools/film.mjs --opener 开场.mp4 --bridge 转场.mp4 --demo 录屏.mp4 --outro 结尾.mp4 --music 配乐.wav --sfx-bridge 音效.wav --sfx-outro 音效.wav --gain 4.1 --out 成片.mp4

import { spawnSync } from 'node:child_process';
import { join, dirname, resolve } from 'node:path';

const arg = name => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : null; };
const [opener, bridge, demo, outro, music, sfxB, sfxO, out] = ['opener', 'bridge', 'demo', 'outro', 'music', 'sfx-bridge', 'sfx-outro', 'out'].map(arg);
const gain = Number(arg('gain'));
if (!opener || !bridge || !demo || !outro || !music || !sfxB || !sfxO || !out || !Number.isFinite(gain)) { console.error('用法见文件开头'); process.exit(1); }
const run = (...a) => { const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', ...a], { stdio: 'inherit' }); if (r.status) process.exit(r.status); };
const len = f => Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout.trim());

const RECT = { x: 192, y: 160, w: 1536, h: 864, radius: 28 }, FADE = .4;
const work = dirname(resolve(out)), still = join(work, 'film-layout.png'), mask = join(work, 'film-mask.png');
const [lo, lb, ld, lt] = [opener, bridge, demo, outro].map(len), tail = lb + ld + lt;

// 版面：转场的最后一帧。圆角遮罩：先画两倍大再缩小，边缘才不起锯齿
run('-sseof', '-0.1', '-i', bridge, '-frames:v', '1', '-update', '1', still);
const { w, h, radius: r } = RECT;
run('-f', 'lavfi', '-i', `color=black:s=${w * 2}x${h * 2},format=gray,geq=lum='255*lte(hypot(max(abs(X-${w - .5})-${w - 2 * r},0),max(abs(Y-${h - .5})-${h - 2 * r},0)),${2 * r})',scale=${w}:${h}:flags=lanczos`, '-frames:v', '1', '-update', '1', mask);

const same = 'fps=30,format=yuv420p,setsar=1';
const filter = [
  `[3:v]fps=30,scale=${w}:${h},format=yuv420p[dv]`, `[4:v]format=gray[mk]`,
  `[dv][mk]alphamerge,fade=in:st=0:d=${FADE}:alpha=1,fade=out:st=${(ld - FADE).toFixed(3)}:d=${FADE}:alpha=1[dw]`,
  `[2:v][dw]overlay=${RECT.x}:${RECT.y}:shortest=1,${same}[dm]`,
  `[0:v]${same}[v0]`, `[1:v]${same}[v1]`, `[5:v]${same}[v5]`, `[v0][v1][dm][v5]concat=n=4:v=1:a=0[v]`,
  `[6:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=0.35[m]`,
  `[7:a]aformat=sample_rates=48000:channel_layouts=stereo[sb]`,
  `[8:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=2,adelay=${Math.round((lb + ld) * 1000)}:all=1,asetpts=N/SR/TB[so]`,
  `[m][sb][so]amix=inputs=3:normalize=0:duration=longest,asetpts=N/SR/TB,apad,atrim=duration=${tail.toFixed(3)},volume=${gain}dB,alimiter=limit=0.84:level=disabled[ta]`,
  `[0:a]aformat=sample_rates=48000:channel_layouts=stereo,apad,atrim=duration=${lo.toFixed(3)}[oa]`, `[oa][ta]concat=n=2:v=0:a=1[a]`,
].join(';');
run('-i', opener, '-i', bridge, '-loop', '1', '-t', ld.toFixed(3), '-i', still, '-i', demo, '-loop', '1', '-t', ld.toFixed(3), '-i', mask, '-i', outro, '-i', music, '-i', sfxB, '-i', sfxO,
  '-filter_complex', filter, '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', '30',
  '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', out);
console.log(`${out}：${(lo + tail).toFixed(1)} 秒（开场 ${lo.toFixed(1)}，转场 ${lb.toFixed(1)}，实机演示 ${ld.toFixed(1)}，结尾 ${lt.toFixed(1)}）`);
