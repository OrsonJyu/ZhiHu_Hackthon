// 给渲染好的画面配上曲子和音效：曲子从第 from 秒开始用，放在画面第 at 秒进来，lift 秒以前压低（让键盘声在前面），结尾三秒淡出，
// 最后统一响度到 -16 LUFS（网络视频常用的响度）。时间戳每步都从 0 重排：adelay 之后 amix 会把开头的延迟算成起点，音轨会短一截。
// 用法：node tools/mix.mjs --video 画面.mp4 --sfx 音效.wav --music 曲子.mp3 --from 8.02 --at 3 --lift 12.3 --out 成片.mp4

import { spawnSync } from 'node:child_process';

const arg = name => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : null; };
const [video, sfx, music, out] = ['video', 'sfx', 'music', 'out'].map(arg);
const from = Number(arg('from') || 0), at = Number(arg('at') || 0), lift = Number(arg('lift') || 0);
if (!video || !sfx || !music || !out) { console.error('用法见文件开头'); process.exit(1); }

const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video], { encoding: 'utf8' });
const dur = Number(probe.stdout.trim());
const ms = Math.round(at * 1000);
const quiet = .45, full = .9;
const vol = `if(lt(t,${lift - .3}),${quiet},if(lt(t,${lift + .2}),${quiet}+(t-${lift - .3})/0.5*${full - quiet},${full}))`;
const filter = [
  `[2:a]atrim=start=${from},asetpts=PTS-STARTPTS,aformat=channel_layouts=stereo,adelay=${ms}|${ms},asetpts=N/SR/TB,volume='${vol}':eval=frame,afade=t=in:st=${at}:d=2.5,afade=t=out:st=${(dur - 3).toFixed(2)}:d=3[m]`,
  `[1:a]aformat=channel_layouts=stereo[s]`,
  `[m][s]amix=inputs=2:normalize=0:duration=longest,asetpts=N/SR/TB,atrim=duration=${dur.toFixed(3)},loudnorm=I=-16:TP=-1.5:LRA=11[a]`,
].join(';');
const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', video, '-i', sfx, '-i', music, '-filter_complex', filter,
  '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', out], { stdio: 'inherit' });
if (r.status) process.exit(r.status);
console.log(`${out}：${dur.toFixed(2)} 秒`);
