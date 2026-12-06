// 给渲染好的画面配上曲子和音效：曲子从第 from 秒开始用，放在画面第 at 秒进来，lift 秒以前压低（让键盘声在前面），
// 最后整体响度调到 -16 LUFS（网络视频常用的响度）：先量一遍，再整体加减一个固定的量，不改轻重的对比（loudnorm 一遍过会把安静的开头抬起来）。
// --fade 0 不做开头结尾的淡入淡出（剪好的配乐轨自己带了），--music-gain 是曲子的音量（默认 0.9），
// --sfx-boost 19.5:2.2 是从第 19.5 秒起把音效放大到 2.2 倍（音乐满了以后音效要更响才听得见），--target 是整体响度（默认 -16）。
// 时间戳每步都从 0 重排：adelay 之后 amix 会把开头的延迟算成起点，音轨会短一截。
// 用法：node tools/mix.mjs --video 画面.mp4 --sfx 音效.wav --music 曲子.mp3 --from 8.02 --at 3 --lift 12.3 --out 成片.mp4

import { spawnSync } from 'node:child_process';

const arg = name => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : null; };
const [video, sfx, music, out] = ['video', 'sfx', 'music', 'out'].map(arg);
const from = Number(arg('from') || 0), at = Number(arg('at') || 0), lift = Number(arg('lift') || 0), fade = arg('fade') !== '0';
if (!video || !sfx || !music || !out) { console.error('用法见文件开头'); process.exit(1); }

const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video], { encoding: 'utf8' });
const dur = Number(probe.stdout.trim());
const ms = Math.round(at * 1000);
const full = Number(arg('music-gain') || .9), quiet = full / 2;
const [boostAt, boost] = (arg('sfx-boost') || '0:1').split(':').map(Number), target = Number(arg('target') || -16);
const vol = `if(lt(t,${lift - .3}),${quiet},if(lt(t,${lift + .2}),${quiet}+(t-${lift - .3})/0.5*${full - quiet},${full}))`;
const filter = [
  `[2:a]atrim=start=${from},asetpts=PTS-STARTPTS,aformat=channel_layouts=stereo,adelay=${ms}|${ms},asetpts=N/SR/TB,volume='${vol}':eval=frame${fade ? `,afade=t=in:st=${at}:d=2.5,afade=t=out:st=${(dur - 3).toFixed(2)}:d=3` : ''}[m]`,
  `[1:a]aformat=channel_layouts=stereo,volume='if(lt(t,${boostAt}),1,if(lt(t,${boostAt + .5}),1+(t-${boostAt})/0.5*${boost - 1},${boost}))':eval=frame[s]`,
  `[m][s]amix=inputs=2:normalize=0:duration=longest,asetpts=N/SR/TB,atrim=duration=${dur.toFixed(3)}`,
].join(';');
// 先量整体响度，再加减一个固定的量，最后过一道限幅，峰值不超过 -1.5 dB
const m = spawnSync('ffmpeg', ['-hide_banner', '-i', video, '-i', sfx, '-i', music, '-filter_complex', filter + ',ebur128[a]', '-map', '[a]', '-f', 'null', '-'], { encoding: 'utf8' });
const loud = Number(/I:\s+(-?[\d.]+) LUFS(?![\s\S]*I:\s)/.exec(m.stderr)?.[1]);
if (!Number.isFinite(loud)) { console.error('量不出响度'); process.exit(1); }
const final = `${filter},volume=${(target - loud).toFixed(2)}dB,alimiter=limit=0.84:level=disabled[a]`;
const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', video, '-i', sfx, '-i', music, '-filter_complex', final,
  '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', out], { stdio: 'inherit' });
if (r.status) process.exit(r.status);
console.log(`${out}：${dur.toFixed(2)} 秒，混音前 ${loud} LUFS，调到 ${target}`);
