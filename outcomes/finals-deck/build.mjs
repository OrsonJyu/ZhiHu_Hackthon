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
await import(path.join(here, "src/script.js"));
const TL = globalThis.SCRIPT, main = TL.filter(it => !it.backup), total = main.reduce((n, it) => n + it.secs, 0);
const mmss = n => Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
const count = s => s.replace(/[\s，。、；：？！“”‘’（）「」《》·—…,.;:?!()%\-]/g, "").length;
let clock = 0;
const md = ["# 知新 · 决赛逐字稿", "",
  `5 分钟 Demo 实操。按段的目标时长加起来 ${mmss(total)}，全文约 ${main.reduce((n, it) => n + count(it.say), 0)} 字（不算标点）。`,
  "", "讲解页和产品演示已经按顺序排好，从头到尾只按 →（或翻页笔的下一页）。标着“演示”的段落里，每按一下，页面替你点下一个按钮；AI 正在跑的时候再按一下是快进。", "",
  "这份稿由 `src/script.js` 生成，改稿改那里，再运行 `npm run build`。", "",
  ...main.flatMap(it => {
    const from = clock; clock += it.secs;
    const keys = it.kind === "demo" ? ["", "按键：进入这一段先看到页面，之后每按一下 → 走一步。", "", ...Object.values(it.cues || {}).map((c, i) => `${i + 1}. ${c}`)]
      : it.steps ? ["", `按键：这一页分 ${it.steps + 1} 次出现。`] : [];
    return [`## ${it.kind === "demo" ? "演示 · " + it.name : it.name}（${mmss(from)}–${mmss(clock)}）`, "", it.say, ...keys, ""];
  }),
  "## 问答备用页", "", "讲完以后继续按 → 就是这三页，也可以按 G 从目录里直接点。", "",
  ...TL.filter(it => it.backup).map(it => `- ${it.name}：${it.say}`), ""].join("\n");
if (!process.env.OUT) fs.writeFileSync(path.join(here, "逐字稿.md"), md);
// 不出网的检查：除了知乎提问的链接和演示数据里的网址，页面里不该有要加载的外部地址
const loads = [...html.matchAll(/(?:src|href)=\\?["'](https?:\/\/[^"'\\]+)/g)].map(m => m[1]).filter(u => !/zhihu\.com\/question|zhihu\.tanghao\.space/.test(u));
console.log(`写好 ${path.relative(root, out)}：${(html.length / 1024).toFixed(0)} KB；讲稿 ${mmss(total)}` + (loads.length ? `；注意有外部地址：${[...new Set(loads)].slice(0, 5).join(" ")}` : "；没有要加载的外部资源"));
