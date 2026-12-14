// 生成决赛离线演示：一个不出网、双击就能打开的 HTML。
//   cd outcomes/finals-deck && npm install && npm run build
// 做法：拿 main 上的真网页 prototype/index.html 原样放进来，把它的服务端（worker 的接口处理和会话存储）打包成浏览器里跑的一份，
// 知乎开放接口和作者自己的 AI 换成预设内容；再在上面盖一层讲解页。网页改版以后重新运行一次就跟上。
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

let page = fs.readFileSync(path.join(root, "prototype/index.html"), "utf8");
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
patch("<title>", "<title>知新 · 决赛演示｜", "标题");

const dataUri = f => "data:image/jpeg;base64," + fs.readFileSync(path.join(here, "src", f)).toString("base64");
const imgs = { arch: dataUri("img/arch.jpg"), stages: dataUri("img/stages.jpg") };
const head = `<script>${inline(bundle("engine.js"))}</script><style id="demo-css">${read("demo.css")}</style>`;
const tail = `<template id="dk-tpl"><style>${read("deck.css")}</style>${read("deck.html")}</template>`
  + `<script>window.DK_IMG = ${JSON.stringify(imgs)};</script>`
  + ["script.js", "director.js", "deck.js"].map(f => `<script>${inline(read(f))}</script>`).join("");
const at = page.indexOf("<script>");
page = page.slice(0, at) + head + page.slice(at);
const end = page.lastIndexOf("</body>");
page = page.slice(0, end) + tail + page.slice(end);

const out = path.resolve(here, process.env.OUT || "知新-决赛演示.html");
fs.writeFileSync(out, page);

// 逐字稿：从 src/script.js 的时间线导出
await import(path.join(here, "src/script.js"));
const main = globalThis.SCRIPT.filter(it => !it.backup), total = main.reduce((n, it) => n + it.secs, 0);
const mmss = n => Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
let clock = 0;
const md = ["# 知新 · 决赛逐字稿", "", `5 分钟 Demo 实操。按段的目标时长加起来 ${mmss(total)}，全文 ${main.reduce((n, it) => n + it.say.length, 0)} 字。由 \`src/script.js\` 生成，改稿改那里。`, "",
  ...main.flatMap(it => { const from = clock; clock += it.secs; const keys = it.kind === "demo" ? ["", "按键（每按一下 → 走一步）：" + Object.values(it.cues || {}).map((c, i) => `${i + 1}. ${c}`).join("　")] : (it.steps ? ["", `按键：这一页分 ${it.steps + 1} 次出现。`] : []);
    return [`## ${it.kind === "demo" ? "Demo " + it.ch + " · " + it.name + "：" + it.title : it.name}（${mmss(from)}–${mmss(clock)}）`, "", it.say, ...keys, ""]; }),
  "## 问答备用页", "", ...globalThis.SCRIPT.filter(it => it.backup).map(it => `- ${it.name.replace("备用 · ", "")}：${it.say.replace("问答备用：", "")}`), ""].join("\n");
if (!process.env.OUT) fs.writeFileSync(path.join(here, "逐字稿.md"), md);
// 不出网的检查：除了知乎提问的链接和说明文字，页面里不该有要加载的外部地址
const loads = [...page.matchAll(/(?:src|href)=["'](https?:\/\/[^"']+)["']/g)].map(m => m[1]).filter(u => !/zhihu\.com\/question|zhihu\.tanghao\.space/.test(u));
console.log(`写好 ${path.relative(root, out)}：${(page.length / 1024).toFixed(0)} KB` + (loads.length ? `；注意有外部地址：${[...new Set(loads)].slice(0, 5).join(" ")}` : "；没有要加载的外部资源"));
