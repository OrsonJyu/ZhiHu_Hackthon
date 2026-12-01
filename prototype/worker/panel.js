// 插件的对话旁面板（试验版）：ChatGPT 桌面应用里装了「经验选题」插件后，面板开在对话旁边。
// 面板是一段放在 iframe 里的 HTML（MCP Apps 标准），和宿主用 postMessage 上的 JSON-RPC 说话：
//   ui/initialize 握手 → ui/message 把一句话直接发进当前对话 → tools/call 经宿主调本连接器的工具。
// 格式依据（2026-12-01 逐字读过）：
//   MCP Apps：https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/draft/apps.mdx
//   OpenAI 的扩展（面板入口、发消息的去向）：https://github.com/openai/mcp-extensions/blob/main/docs/spec.md
// 这一版只为验证三件事：面板能不能开在对话旁、点一下能不能直接发出去、发出去后 ChatGPT 能不能把经验写回来。

export const PANEL_URI = "ui://zhihu-topics/panel";
export const PANEL_MIME = "text/html;profile=mcp-app";
export const PANEL_TOOL = "open_topic_panel";
export const PANEL_STATE_TOOL = "get_panel_state";
// ChatGPT 一调用这个工具（开始找题），宿主就把面板显示出来：作者不用自己去找入口
export const PANEL_BOUND = "start_topic_search";

const empty = { type: "object", properties: {}, additionalProperties: false };

// 只在插件用的地址（/mcp/<令牌>/panel）下出现，网页和别的连接器看不到这两个工具
export const PANEL_TOOLS = [
  {
    name: PANEL_TOOL,
    title: "经验选题",
    description: "打开「经验选题」面板。只在用户要求打开面板时调用；找题请用 start_topic_search。",
    inputSchema: empty,
    annotations: { readOnlyHint: true, openWorldHint: false },
    _meta: { ui: { resourceUri: PANEL_URI }, "openai/ui": { entrypoints: [{ type: "thread" }] } },
  },
  {
    name: PANEL_STATE_TOOL,
    title: "读面板状态",
    description: "面板自己用：读现在收到了几条经验、几道题。",
    inputSchema: empty,
    annotations: { readOnlyHint: true, openWorldHint: false },
    _meta: { ui: { resourceUri: PANEL_URI, visibility: ["app"] } },
  },
];

/* 插件地址下的工具表：原来的工具照旧，开始找题那个带上面板，再加面板自己的两个 */
export const withPanel = tools => [...tools.map(t => (t.name === PANEL_BOUND ? { ...t, _meta: { ...t._meta, ui: { resourceUri: PANEL_URI } } } : t)), ...PANEL_TOOLS];

export const panelResource = origin => ({
  uri: PANEL_URI,
  name: "topic_panel",
  title: "经验选题",
  mimeType: PANEL_MIME,
  _meta: { ui: { csp: { connectDomains: [origin] }, prefersBorder: false } },
});

/* 面板要显示的状态：只给标题和数量，正文留在网页上看 */
export function panelState(snap) {
  const list = (snap.card && snap.card.experiences) || [];
  return {
    connected: !!snap.connected,
    started: !!snap.started,
    experiences: list.map(e => ({ title: e.title, phase: e.phase })),
    questions: (snap.matches || []).map(m => ({ title: m.title })),
  };
}

const SAY = "用经验选题看看我最近的经验，能在知乎答什么题";

export function panelHtml(token, origin) {
  const boot = JSON.stringify({ token, origin, say: SAY, tool: PANEL_STATE_TOOL, bound: PANEL_BOUND }).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>经验选题</title>
<style>
:root {
  --paper: #faf9f6; --surface: #ffffff; --ink: #1a1917; --ink-2: #55524c; --mute: #7f7b73;
  --line: #e6e3dc; --btn: #1a1917; --on-btn: #faf9f6; --live: #3fa66b; --bad: #c2452d;
}
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) {
  --paper: #141413; --surface: #1c1c1a; --ink: #eceae4; --ink-2: #b5b1a8; --mute: #8b8880;
  --line: #2f2e2b; --btn: #eceae4; --on-btn: #141413; --live: #5cc98a; --bad: #e8775f; color-scheme: dark;
} }
:root[data-theme="dark"] {
  --paper: #141413; --surface: #1c1c1a; --ink: #eceae4; --ink-2: #b5b1a8; --mute: #8b8880;
  --line: #2f2e2b; --btn: #eceae4; --on-btn: #141413; --live: #5cc98a; --bad: #e8775f; color-scheme: dark;
}
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; display: flex; flex-direction: column; background: var(--paper); color: var(--ink);
  font: 15px/1.7 -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
main { flex: 1; width: 100%; max-width: 640px; margin: 0 auto; padding: 28px 16px 24px; }
h1 { margin: 0 0 20px; font-size: 16px; font-weight: 600; letter-spacing: .02em; }
.card { background: var(--surface); border: 1px solid var(--line); border-radius: 16px; padding: 24px 22px 18px; }
.to { font-size: 13px; color: var(--mute); }
blockquote { margin: 8px 0 22px; font-size: clamp(18px, 5vw, 24px); line-height: 1.5; font-weight: 600; text-wrap: balance; }
button { font: inherit; cursor: pointer; }
.btn { height: 42px; padding: 0 24px; border-radius: 999px; border: 1px solid var(--btn); background: var(--btn); color: var(--on-btn); font-size: 14.5px; font-weight: 500; }
.btn:hover { opacity: .86; }
.btn:disabled { opacity: .3; cursor: not-allowed; }
a.btn { display: inline-flex; align-items: center; text-decoration: none; margin-top: 18px; }
.wait { display: flex; align-items: center; gap: 9px; margin-top: 20px; padding-top: 14px; border-top: 1px solid var(--line); font-size: 13.5px; color: var(--mute); min-height: 36px; }
.wait:empty { display: none; }
.wait::before { content: ""; flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--mute); }
.wait.live::before { background: var(--live); animation: pulse 1.4s ease-in-out infinite; }
.wait.ok::before { background: var(--live); }
.wait.bad { color: var(--bad); }
.wait.bad::before { background: var(--bad); }
@keyframes pulse { 50% { opacity: .25; } }
@media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
ol { list-style: none; margin: 18px 0 0; padding: 0; display: grid; gap: 8px; }
ol li { background: var(--surface); border: 1px solid var(--line); border-radius: 12px; padding: 12px 16px; font-size: 14.5px; line-height: 1.55; }
h2 { margin: 26px 0 0; font-size: 13px; font-weight: 500; color: var(--mute); }
footer { width: 100%; max-width: 640px; margin: 0 auto; padding: 0 16px 18px; display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 12px; color: var(--mute); }
footer span::before { content: "· "; }
footer .y::before { content: "✓ "; color: var(--live); }
footer .n::before { content: "✗ "; color: var(--bad); }
</style>
</head>
<body>
<main>
  <h1>经验选题</h1>
  <section class="card">
    <div class="to">对 ChatGPT 说</div>
    <blockquote id="say"></blockquote>
    <button class="btn" id="send" disabled>发送</button>
    <div class="wait" id="wait"></div>
  </section>
  <div id="got"></div>
</main>
<footer id="checks"></footer>
<script>
const BOOT = ${boot};
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
$("say").textContent = "“" + BOOT.say + "”";

/* 试验用的核对项：每一项是这条路通不通，截图给开发的人看 */
const CHECKS = [["host", "连上宿主"], ["send", "点了就发"], ["tool", "经宿主读状态"], ["direct", "直连服务器"], ["data", "收到经验"]];
const checks = {};
function check(key, ok, note) {
  checks[key] = { ok, note };
  $("checks").innerHTML = CHECKS.map(([k, label]) => {
    const c = checks[k];
    return "<span class='" + (c ? (c.ok ? "y" : "n") : "") + "'>" + label + (c && c.note ? "（" + esc(c.note) + "）" : "") + "</span>";
  }).join("");
}
check();

/* ---------- 和宿主说话：postMessage 上的 JSON-RPC ---------- */
let seq = 0;
const pending = new Map();
const post = msg => window.parent.postMessage(msg, "*");
function request(method, params, ms) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    post({ jsonrpc: "2.0", id, method, params: params || {} });
    setTimeout(() => { if (pending.delete(id)) reject(new Error("没有回应")); }, ms || 15000);
  });
}
function theme(ctx) { if (ctx && (ctx.theme === "dark" || ctx.theme === "light")) document.documentElement.dataset.theme = ctx.theme; }
window.addEventListener("message", ev => {
  if (ev.source !== window.parent) return;
  const msg = ev.data;
  if (!msg || msg.jsonrpc !== "2.0") return;
  if (msg.method) {
    if (msg.method === "ui/notifications/host-context-changed") theme(msg.params);
    /* 面板是被 ChatGPT 调工具带出来的：它已经在干活了，直接进入等结果 */
    if (msg.method === "ui/notifications/tool-input" || msg.method === "ui/notifications/tool-result") working();
    /* 宿主来问的：一律答应，免得它等 */
    if (msg.id !== undefined && msg.id !== null) post({ jsonrpc: "2.0", id: msg.id, result: {} });
    return;
  }
  const p = pending.get(msg.id);
  if (!p) return;
  pending.delete(msg.id);
  if (msg.error) p.reject(new Error(msg.error.message || "宿主拒绝了")); else p.resolve(msg.result || {});
});

/* ---------- 状态：经宿主调工具，或者直接问服务器，哪条通用哪条 ---------- */
let via = null;
async function viaTool() {
  const r = await request("tools/call", { name: BOOT.tool, arguments: {} });
  if (r.isError) throw new Error("工具报错");
  if (r.structuredContent) return r.structuredContent;
  return JSON.parse((r.content || []).map(c => c.text || "").join(""));
}
async function viaDirect() {
  const r = await fetch(BOOT.origin + "/api/s/" + BOOT.token, { headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const s = await r.json();
  const list = (s.card && s.card.experiences) || [];
  return { connected: !!s.connected, started: !!s.started, experiences: list.map(e => ({ title: e.title })), questions: (s.matches || []).map(m => ({ title: m.title })) };
}
async function probe() {
  const t = viaTool().then(s => (check("tool", true), s), e => (check("tool", false, e.message), null));
  const d = viaDirect().then(s => (check("direct", true), s), e => (check("direct", false, e.message), null));
  const [a, b] = await Promise.all([t, d]);
  via = b ? viaDirect : a ? viaTool : null;
  if (byModel) poll(); else show(b || a);
}

let waiting = false, timer = null, tries = 0, byModel = false, base = null, fresh = false;
const PAGE = BOOT.origin + "/#s=" + BOOT.token;
/* 去网页：请宿主打开链接，它不管就按普通链接开 */
document.addEventListener("click", ev => {
  const a = ev.target.closest("#open");
  if (!a) return;
  ev.preventDefault();
  request("ui/open-link", { url: PAGE }, 4000).catch(() => window.open(PAGE, "_blank", "noopener"));
});
function working() {
  if (byModel) return;
  byModel = true; waiting = true; tries = 0;
  $("send").disabled = true;
  wait("live", "ChatGPT 在整理经验");
  $("got").innerHTML = ""; /* 这一轮会换掉旧的，先不显示上一轮的 */
  poll();
}
function wait(cls, text) { const w = $("wait"); w.className = "wait " + cls; w.textContent = text; }
function show(s) {
  if (!s) return;
  const ex = s.experiences || [], qs = s.questions || [];
  /* 被 ChatGPT 带出来时，服务器上可能还留着上一轮的经验和题：内容没变之前都算旧的，不显示 */
  if (byModel && !fresh) {
    const sig = JSON.stringify([ex.map(e => e.title), qs.map(q => q.title)]);
    if (base === null) base = sig;
    if (sig === base) return;
    fresh = true;
  }
  if (ex.length) check("data", true, ex.length + " 条");
  $("got").innerHTML = (ex.length ? "<h2>收到 " + ex.length + " 条经验</h2><ol>" + ex.map(e => "<li>" + esc(e.title) + "</li>").join("") + "</ol>" : "")
    + (qs.length ? "<h2>配好 " + qs.length + " 道题</h2><ol>" + qs.map(q => "<li>" + esc(q.title) + "</li>").join("") + "</ol>" : "");
  if (qs.length) $("got").insertAdjacentHTML("beforeend", "<a class='btn' id='open' target='_blank' rel='noopener' href='" + esc(PAGE) + "'>去网页选一道</a>");
  if (!waiting) return;
  if (qs.length) { waiting = false; wait("ok", "题已经配好"); $("send").disabled = false; }
  else if (ex.length) wait("live", "经验到了，ChatGPT 在找题");
  else if (s.started) wait("live", "ChatGPT 在整理经验");
}
function poll() {
  clearTimeout(timer);
  if (!waiting || !via) return;
  if (++tries > 200) { waiting = false; wait("bad", "等了十分钟还没有动静"); return; }
  via().then(show, () => {}).then(() => { timer = setTimeout(poll, 3000); });
}

/* ---------- 点一下，直接发进当前对话 ---------- */
async function send() {
  $("send").disabled = true;
  const text = { type: "text", text: BOOT.say };
  const meta = { "openai/message": { target: "active", send: true } };
  /* 三种写法依次试：OpenAI 扩展写的是内容数组；MCP Apps 草案写的是单个内容；最后是旧的 window.openai */
  const ways = [
    ["数组", () => request("ui/message", { role: "user", content: [text], _meta: meta })],
    ["单个", () => request("ui/message", { role: "user", content: text, _meta: meta })],
    ["旧接口", () => { if (!(window.openai && window.openai.sendFollowUpMessage)) throw new Error("没有旧接口"); return window.openai.sendFollowUpMessage({ prompt: BOOT.say }); }],
  ];
  const errors = [];
  for (const [name, go] of ways) {
    try { await go(); check("send", true, name); waiting = true; tries = 0; wait("live", via ? "正在等 ChatGPT" : "已经发出，面板读不到状态"); poll(); return; }
    catch (e) { errors.push(name + "：" + e.message); if (e.message === "没有回应") break; /* 可能已经发出去了，不再换写法重发 */ }
  }
  check("send", false, errors.join("；"));
  wait("bad", "没发出去");
  $("send").disabled = false;
}
$("send").addEventListener("click", send);

(async () => {
  try {
    const r = await request("ui/initialize", { protocolVersion: "2026-01-26", appInfo: { name: "zhihu-topics-panel", version: "0.1.0" }, appCapabilities: {} }, 8000);
    post({ jsonrpc: "2.0", method: "ui/notifications/initialized", params: {} });
    theme(r.hostContext);
    const info = r.hostContext && r.hostContext.toolInfo;
    if (info && info.tool && info.tool.name === BOOT.bound) working();
    check("host", true, (r.hostInfo && r.hostInfo.name) || "");
  } catch (e) {
    check("host", false, e.message);
  }
  if (!byModel) $("send").disabled = false;
  probe();
})();
</script>
</body>
</html>`;
}
