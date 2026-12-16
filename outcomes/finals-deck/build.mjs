// 生成决赛离线演示：一个不出网、双击就能打开的 HTML。
//   cd outcomes/finals-deck && npm install && npm run build
// 做法：外面一层是讲解页和一张“桌面”（左边模拟的 ChatGPT 窗口，右边直接是网页，不画浏览器的地址栏）；右边放的是 main 上的真网页
// prototype/index.html，连同它的服务端（worker 的接口处理和会话存储）打包成浏览器里跑的一份，知乎开放接口换成预设内容。
// 网页改版以后重新运行一次就跟上。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const require = createRequire(import.meta.url);
const esbuild = require(process.env.ESBUILD || "esbuild");
const read = f => fs.readFileSync(path.join(here, "src", f), "utf8");
const bundle = entry => esbuild.buildSync({ entryPoints: [path.join(here, "src", entry)], bundle: true, format: "iife", platform: "browser", target: "es2022", write: false, minify: false, charset: "utf8" }).outputFiles[0].text;
const inline = js => js.replace(/<\/script/gi, "<\\/script");

/* ---------- 里面：真网页 ---------- */
const real = fs.readFileSync(path.join(root, "prototype/index.html"), "utf8");
let page = real;
// 对真网页只做这几处替换，每处都必须正好命中一次；网页改了以后对不上会直接报错
const patch = (from, to, why) => {
  const n = page.split(from).length - 1;
  if (n !== 1) throw new Error(`替换没有正好命中一次（${n} 次）：${why}`);
  page = page.replace(from, () => to);
};
patch('const API0 = /^https?:$/.test(location.protocol) ? "" : "https://zhihu.tanghao.space";', 'const API0 = "";', "接口走本页里的服务端");
patch('(API || location.origin) + "/mcp/"', '"https://zhihu.tanghao.space" + "/mcp/"', "连接器地址显示成正式站的");
patch('location.href = "/auth/zhihu/login?return_to=" + encodeURIComponent(location.pathname); return;', 'window.ZX.login(); await loadMe(); return;', "知乎登录：直接算登录成功");
patch("<html lang=\"zh-CN\"", "<html lang=\"zh-CN\" data-theme=\"light\"", "固定浅色");
patch("const h = new Date().getHours(), hi = ", "const h = 21, hi = ", "问候固定成“晚上好”：故事是周日晚上，决赛在白天");
// 图片胶囊：线上的附件有 image 这一类，但只是一句提示，不带图。演示里把它做成和表格、链接、原话一样能点开、能放入的胶囊，图用 data.js 里预设的
patch('  : a.kind === "quote" && a.text ? String(a.text) : "";', '  : a.kind === "quote" && a.text ? String(a.text) : a.kind === "image" && ZX.D.IMAGES[a.what] ? `（图：${a.what}）` : "";', "图片胶囊：放进正文时的字");
patch('const CAP_ICON = { table: "table", link: "link", quote: "quote" };', 'const CAP_ICON = { table: "table", link: "link", quote: "quote", image: "image" };\nUI.image = svg(\'<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M4.500 17l4.500-4 3.500 3 2.500-2 4.500 3.500"/>\');\nconst imgTag = (a, cls) => `<img class="${cls}" src="${esc(ZX.D.IMAGES[a.what])}" alt="${esc(a.what)}">`;', "图片胶囊：图标");
patch('const matBody = a => a.kind === "table" ? tableHtml(a.rows) : ', 'const matBody = a => a.kind === "table" ? tableHtml(a.rows) : a.kind === "image" ? `<figure class="mfig">${imgTag(a, "")}<figcaption>${esc(a.what)}</figcaption></figure>` : ', "图片胶囊：放进正文以后");
patch('`<div class="pre">${open.kind === "table" ? tableHtml(open.rows) : ', '`<div class="pre">${open.kind === "table" ? tableHtml(open.rows) : open.kind === "image" ? imgTag(open, "pimg") : ', "图片胶囊：点开的预览");

const inner_head = `<script>${inline(bundle("engine.js"))}</script><style id="demo-css">${read("inner.css")}</style>`;
const at = page.indexOf("<script>");
page = page.slice(0, at) + inner_head + page.slice(at);
const end = page.lastIndexOf("</body>");
page = page.slice(0, end) + `<script>${inline(read("director.js"))}</script>` + page.slice(end);

/* ---------- 外面：讲解页和桌面 ---------- */
// 颜色、字体用网页自己的那套变量
const vars = (/:root \{[\s\S]*?\n\}/.exec(real) || [])[0];
if (!vars) throw new Error("没在网页里找到 :root 的那组变量");
const dataUri = f => "data:image/jpeg;base64," + fs.readFileSync(path.join(here, "src", f)).toString("base64");
const imgs = { arch: dataUri("img/arch.jpg"), stages: dataUri("img/stages.jpg") };
const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>知新 · 决赛演示</title>
<style>
${vars}
${read("stage.css")}
${read("deck.css")}
</style>
</head>
<body>
${read("stage.html")}
${read("deck.html")}
<script>window.DK_IMG = ${JSON.stringify(imgs)}; window.PAGE_SRC = ${inline(JSON.stringify(page))};</script>
${["script.js", "stage.js", "deck.js"].map(f => `<script>${inline(read(f))}</script>`).join("\n")}
</body>
</html>
`;
const out = path.resolve(here, process.env.OUT || "知新-决赛演示.html");
fs.writeFileSync(out, html);

/* ---------- 逐字稿：从 src/script.js 的时间线导出 ---------- */
// 主讲人远程讲，队友在现场按 →：所以写成一拍一拍的表，左边是说到哪句，右边是说完按 → 以后画面上出现什么
await import(path.join(here, "src/script.js"));
const TL = globalThis.SCRIPT, main = TL.filter(it => !it.backup), total = main.reduce((n, it) => n + it.secs, 0);
const mmss = n => Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
const count = s => s.replace(/[\s，。、；：？！“”‘’（）「」《》·—…,.;:?!()%\-@\/]/g, "").length;
const RATE = 3.5; // 每秒念几个字
// 核对：每段演示的提词，名字和顺序要和 director.js 里那一段的步骤一样，不然稿子和画面会错开
const stepIds = {};
for (const m of read("director.js").matchAll(/\{ ch: (\d+), id: "([^"]+)"/g)) (stepIds[m[1]] ||= []).push(m[2]);
for (const it of main.filter(it => it.kind === "demo")) {
  const want = (stepIds[it.ch] || []).join("、"), got = Object.keys(it.cues).join("、");
  if (want !== got) throw new Error(`script.js 里「${it.name}」的提词和 director.js 第 ${it.ch} 段的步骤对不上。\n  director.js：${want}\n  script.js：${got}\n改成一样的名字和顺序。`);
}
// 时长：每段的目标秒数要念得完（按 RATE），合计不超过 5 分钟
const short = main.filter(it => count(it.say) / RATE > it.secs + 0.5).map(it => `「${it.name}」${count(it.say)} 字要念 ${Math.ceil(count(it.say) / RATE)} 秒，目标只有 ${it.secs} 秒`);
if (short.length) throw new Error("讲稿念不完，删字或加秒数（script.js）：\n  " + short.join("\n  "));
// 文风：稿子是台上讲的话，不用提示性的冒号和破折号，不用“不是……而是……”先立一个靶子再推翻。
// 只有 KEEP 这一句是主讲人定下不改的原话，除外
const KEEP = "他们不是没东西可写，是不知道自己有东西可写。";
const stiff = main.flatMap(it => (it.kind === "slide" ? it.beats.map(b => b[0]) : [...Object.values(it.cues).map(c => c[0]), it.after || ""]).map(t => [it, t.replace(KEEP, "")]))
  .filter(([, t]) => /[：:—–]/.test(t) || /(不是|并非|不在于)[^。？！]*[，,]\s*(而是|是|而在于)/.test(t)).map(([it, t]) => `「${it.name}」${t}`);
if (stiff.length) throw new Error("讲稿里有冒号、破折号，或“不是……是……”的句式。改成直接说的句子（script.js）：\n  " + stiff.join("\n  "));
if (total > 300) throw new Error(`讲稿目标时长合计 ${mmss(total)}，超过 5 分钟。压 script.js 里各段的 secs 和字数。`);
// 一拍一拍排出来。两段演示挨着时，前一段最后说的话并到后一段第一拍前面（那一下 → 直接走后一段的第一步）
const rows = [];
let carry = "";
main.forEach((it, i) => {
  const to = main[i + 1], leave = it.leave || (!to ? "讲完了，停在这页别再按。问答要翻备用页时再按 →" : to.kind === "demo" ? `切到产品画面（${to.name}）` : `下一页「${to.name}」`);
  if (it.kind === "slide") it.beats.forEach((b, n) => rows.push({ it, say: b[0], key: n < it.steps ? b[1] : leave }));
  else {
    Object.values(it.cues).forEach((c, n) => rows.push({ it, say: (n ? "" : carry) + c[0], key: c[1] }));
    carry = "";
    if (to && to.kind === "demo") carry = it.after || ""; else rows.push({ it, say: it.after || "（不用说话）", key: leave });
  }
});
rows.forEach((r, n) => { r.n = n + 1; });
let clock = 0;
const chars = main.reduce((n, it) => n + count(it.say), 0);
const md = ["# 知新 · 决赛逐字稿", "",
  `5 分钟 Demo 实操。按段的目标时长合计 **${mmss(total)}**，全文 ${chars} 字（不算标点；按每秒 ${RATE} 字念完要 ${mmss(Math.round(chars / RATE))}，其余是演示里等画面的时间）。从头到尾按 **${rows.length} 下 →**。`,
  "", "## 怎么配合", "",
  "- 主讲人远程讲，队友在现场按 →（翻页笔的下一页也行）。下面每一行是一拍：**主讲人说完左边这句，队友按一下 →**，画面上出现右边写的东西。",
  "- 每按一下画面都会动。按了没动，多半是上一步的动画还没走完，等一秒再按，不要连按。",
  "- 标着“约 N 秒自己跑完”的三处（加连接器、取细节、补细节），左边的 ChatGPT 在跑：等它跑完（出现 Worked for …）再按下一下。跑的时候再按一下是快进，可以不按。",
  "- 第 3 段演示把那句话交给 ChatGPT 以后，不用等它：下一下 → 切到讲解页讲“里面怎么做的”，再下一下 → 切回来，结果刚好出来。",
  "- 按错了：← 能退回上一页讲解页，演示里已经点过的不会撤回；按 `G` 从目录跳到某一段，会从那一段该有的状态重新开始。",
  "- 讲稿的三个亮点：从创作者出发 → 从你的经历出发 → 帮你写。每个亮点先一句大字结论，再一个陈墨的画面，最后一句“所以”。",
  "", "这份稿由 `src/script.js` 生成，改稿改那里，再运行 `npm run build`。", "",
  "## 按段的时长", "", "| 段 | 从 | 到 | 目标秒数 | 字数 | 念完要 | 按几下 |", "| --- | --- | --- | --- | --- | --- | --- |",
  ...main.map((it, i) => { const from = clock; clock += it.secs; it.from = from;
    return `| ${i + 1}. ${it.kind === "demo" ? "演示 · " : ""}${it.name} | ${mmss(from)} | ${mmss(clock)} | ${it.secs} | ${count(it.say)} | ${Math.ceil(count(it.say) / RATE)} 秒 | ${rows.filter(r => r.it === it).length} |`; }),
  `| 合计 | | ${mmss(total)} | ${total} | ${chars} | ${Math.ceil(chars / RATE)} 秒 | ${rows.length} |`, "",
  "## 逐字稿", "",
  ...main.flatMap((it, i) => [
    `### ${i + 1}. ${it.kind === "demo" ? "演示 · " : ""}${it.name}（${mmss(it.from)}–${mmss(it.from + it.secs)}，${it.secs} 秒）`, "",
    "| 第几下 | 主讲人说到这句 | 说完按 →，画面上 |", "| --- | --- | --- |",
    ...rows.filter(r => r.it === it).map(r => `| ${r.n} | ${r.say} | ${r.key} |`), ""]),
  "## 问答备用页", "", `讲完以后继续按 → 就是这 ${TL.length - main.length} 页，也可以按 G 从目录里直接点。`, "",
  ...TL.filter(it => it.backup).map(it => `- ${it.name.replace("备用 · ", "")}：${it.say}`), ""].join("\n");
if (!process.env.OUT) fs.writeFileSync(path.join(here, "逐字稿.md"), md);
// 纯文字版：只有主讲人要念的话，一段一段，不带按键和画面说明
const speech = main.map(it => rows.filter(r => r.it === it && r.say !== "（不用说话）").map(r => r.say).join("")).filter(Boolean).join("\n\n") + "\n";
if (!process.env.OUT) fs.writeFileSync(path.join(here, "逐字稿-主讲人.txt"), speech);
// 不出网的检查：除了知乎提问的链接和演示数据里的网址，页面里不该有要加载的外部地址
const loads = [...html.matchAll(/(?:src|href)=\\?["'](https?:\/\/[^"'\\]+)/g)].map(m => m[1]).filter(u => !/zhihu\.com\/question|zhihu\.tanghao\.space/.test(u));
console.log(`写好 ${path.relative(root, out)}：${(html.length / 1024).toFixed(0)} KB；讲稿 ${mmss(total)}、${chars} 字、按 ${rows.length} 下` + (loads.length ? `；注意有外部地址：${[...new Set(loads)].slice(0, 5).join(" ")}` : "；没有要加载的外部资源"));
