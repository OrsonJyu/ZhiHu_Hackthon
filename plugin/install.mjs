#!/usr/bin/env node
// 把「知新」插件装到本机的个人插件源，不经过公开目录，也不用审核。
// 用法：node plugin/install.mjs            安装或更新
//      node plugin/install.mjs --remove   卸掉
// 做三件事：
//   1. 把 plugin/zhihu-topics 复制到 ~/.codex/plugins/zhihu-topics；
//   2. 给这台机器生成一个配对令牌，写进复制出来的 mcp.json（令牌只留在本机，不进 Git；重装时沿用旧的）；
//   3. 在 ~/.agents/plugins/marketplace.json 里登记这个插件（已有别的插件时只加一项，不动别的）。
//   4. 应用里已经装过的话，把它缓存里的那一份（~/.codex/plugins/cache/<来源>/zhihu-topics/<版本>/）也换成新的：
//      应用启动时读的是缓存里的拷贝，不换的话改动要卸了重装才生效。
// 之后重启 ChatGPT 桌面应用，在 Plugins 里选「本机插件」这个来源，点安装。
// 注意 mcp.json 里的服务器条目只写 type 和 url：12-01 实测，桌面应用（26.1120）的加载器遇到别的字段
// （比如文档里写的 extensions.com.openai.auth）会报 unknown field，把整个连接器丢掉，插件看着装上了却没有工具。
// 试过把连接器改成本机启动的转发脚本（type stdio），想让 Work 对话也用上：应用认，Codex 对话能用，
// 但 Work 对话不替本机安装的插件启动本机程序，所以改回远程地址。经过记在 prototype/README.md。
// 格式依据：https://developers.openai.com/plugins/build/plugins（Install a local plugin manually，2026-12-01 读）
import { randomBytes } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const NAME = "zhihu-topics";
const home = process.env.JXT_HOME || homedir(); // JXT_HOME 只给测试用
const source = join(dirname(fileURLToPath(import.meta.url)), NAME);
const target = join(home, ".codex", "plugins", NAME);
const marketFile = join(home, ".agents", "plugins", "marketplace.json");
const readJson = file => JSON.parse(readFileSync(file, "utf8"));
const writeJson = (file, data) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(data, null, 2) + "\n"); };

let market = { name: "local", interface: { displayName: "本机插件" }, plugins: [] };
if (existsSync(marketFile)) {
  try { market = readJson(marketFile); } catch (e) { console.error(`${marketFile} 不是合法的 JSON，没有改动任何东西。请先修好它。`); process.exit(1); }
  if (!Array.isArray(market.plugins)) market.plugins = [];
}
const others = market.plugins.filter(p => p && p.name !== NAME);

if (process.argv.includes("--remove")) {
  rmSync(target, { recursive: true, force: true }); // 应用里装好的那一份请在 Plugins 里卸载
  if (existsSync(marketFile)) writeJson(marketFile, { ...market, plugins: others });
  console.log("已卸掉。重启 ChatGPT 桌面应用后生效。");
  process.exit(0);
}

// 重装时沿用旧令牌：令牌换了，网页和面板上已有的数据就对不上了
let token = "";
try { token = (/\/mcp\/([a-z0-9]{16,40})\/panel/.exec(JSON.stringify(readJson(join(target, "mcp.json")).mcpServers[NAME])) || [])[1] || ""; } catch (e) {} // 在整个条目里找：试验期间有一版把地址写在 args 里
if (!token) token = [...randomBytes(20)].map(b => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");

const place = dir => {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dirname(dir), { recursive: true });
  cpSync(source, dir, { recursive: true });
  const mcp = readJson(join(dir, "mcp.json"));
  mcp.mcpServers[NAME].url = mcp.mcpServers[NAME].url.replace("TOKEN", token);
  writeJson(join(dir, "mcp.json"), mcp);
};
place(target);

// 应用里已装的拷贝
const cache = join(home, ".codex", "plugins", "cache");
const dirs = (dir) => { try { return readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => join(dir, d.name)); } catch (e) { return []; } };
const installed = dirs(cache).flatMap(market => dirs(join(market, NAME)));
installed.forEach(place);

writeJson(marketFile, { ...market, plugins: [...others, {
  name: NAME,
  source: { source: "local", path: `./.codex/plugins/${NAME}` },
  policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" },
  category: "Productivity",
}] });

console.log(`已放好：${target}
已登记：${marketFile}（来源名：${(market.interface && market.interface.displayName) || market.name}）
${installed.length ? `已更新应用里装好的那一份：${installed.length} 处\n` : ""}
接下来：
1. 完全退出并重新打开 ChatGPT 桌面应用。
2. ${installed.length ? "插件已经装过，不用再点安装。" : "打开 Plugins，选上面这个来源，找到「知新」，点安装。"}
3. 新开一个对话，说一句“用知新看看我最近的经验，能在知乎答什么题”。`);
