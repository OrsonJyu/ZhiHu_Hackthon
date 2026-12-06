// 按剪辑表从一首曲子里剪出配乐轨：每一段从曲子的 from 秒取到 to 秒，放在画面的 at 秒，gain 是增减的分贝，in / out 是淡入淡出的秒数。
// 输出和画面一样长的 48kHz 立体声 WAV。剪辑表是 JSON：{ "duration": 43.5, "segments": [{ "from": 9.44, "to": 18.87, "at": 10.09, "gain": 6, "in": 0.012, "out": 0.03 }] }
// 用法：node tools/score.mjs <曲子.wav> <剪辑表.json> <输出.wav>

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const [src, sheet, out] = process.argv.slice(2);
if (!src || !sheet || !out) { console.error('用法：node tools/score.mjs <曲子.wav> <剪辑表.json> <输出.wav>'); process.exit(1); }
const { duration, segments } = JSON.parse(readFileSync(sheet, 'utf8'));

// 时间戳每步都从 0 重排：adelay 之后 amix 会把开头的延迟算成起点
const parts = segments.map((s, i) => {
  const len = s.to - s.from, ms = Math.round(s.at * 1000);
  return `[0:a]atrim=start=${s.from}:end=${s.to},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,afade=t=in:st=0:d=${s.in ?? .01},afade=t=out:st=${(len - (s.out ?? .02)).toFixed(4)}:d=${s.out ?? .02},volume=${s.gain ?? 0}dB,adelay=${ms}|${ms},asetpts=N/SR/TB[s${i}]`;
});
const filter = [...parts, `${segments.map((_, i) => `[s${i}]`).join('')}amix=inputs=${segments.length}:normalize=0:duration=longest,asetpts=N/SR/TB,apad,atrim=duration=${duration}[a]`].join(';');
const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', src, '-filter_complex', filter, '-map', '[a]', '-c:a', 'pcm_s16le', out], { stdio: 'inherit' });
if (r.status) process.exit(r.status);
console.log(`${out}：${segments.length} 段，${duration} 秒`);
