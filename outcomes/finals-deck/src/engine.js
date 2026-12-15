// 离线演示的“服务端”：把知新 Worker 自己的接口处理（prototype/worker/app.js 的 handle）和会话存储（store.js）原样打包进网页，
// 存储放在内存里，知乎开放接口换成 data.js 里的预设内容。网页发出的每个请求都在本页里应答，不出网。
import { handle, callTool } from "../../../prototype/worker/app.js";
import { SessionStore, Invalid } from "../../../prototype/worker/store.js";
import * as D from "./data.js";

const ORIGIN = "https://zhihu.tanghao.space";
function memoryStorage() {
  const map = new Map(); let alarm = null;
  return { map, async get(k) { return structuredClone(map.get(k)); }, async put(k, v) { map.set(k, structuredClone(v)); },
    async delete(keys) { for (const k of [].concat(keys)) map.delete(k); }, async deleteAll() { map.clear(); },
    async getAlarm() { return alarm; }, async setAlarm(t) { alarm = t; } };
}
const stores = new Map();
const storage = t => { if (!stores.has(t)) stores.set(t, memoryStorage()); return stores.get(t); };
const store = t => new SessionStore(storage(t));
const sessions = token => ({
  async call(op, ...args) {
    try { return await store(token)[op](...args); }
    catch (e) { if (e instanceof Invalid) return { invalid: e.message }; throw e; }
  },
  // 知新 Agent 真正跑要连模型服务；离线演示里由 director.js 按预设内容交回
  async startAgent(input) { return ZX.onAgent ? ZX.onAgent(token, input) : { status: 503, error: "离线演示里知新 Agent 不运行。" }; },
  async saveZhihuAuthorization() { return true; },
});
const zhihu = D.fakeZhihu();
const call = req => handle(req, sessions, zhihu, null, null, null);
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

let rid = 0;
const post = (p, body) => call(new Request(ORIGIN + p, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Origin: ORIGIN }, body: JSON.stringify(body) }));
const rpc = async (t, method, params) => (await (await post(`/mcp/${t}`, { jsonrpc: "2.0", id: ++rid, method, params })).json());
const tool = async (t, name, args = {}) => {
  const r = (await rpc(t, "tools/call", { name, arguments: args })).result;
  if (!r || r.isError) throw new Error(name + ": " + JSON.stringify(r).slice(0, 600));
  return r;
};

// 知新 Agent 调工具（讲解页“内置的知新”那一块用）：还是 app.js 的 callTool，只是不经连接器，所以不算“接了自己的 AI”；
// 交来的经历记成知新整理的、按轮记，和 worker/agent.js 里的做法一样
const agentSession = t => ({
  async call(op, ...a) {
    const st = store(t);
    try {
      if (op === "putCard") return await st.putCard({ ...a[0], tool: "知新", apps_read: ["Notion", "上传文件"], apps_missing: [] }, false, "demo/0");
      if (op === "putMatches") return await st.putMatches(a[0], "demo/0");
      if (op === "spend") return await st.spend(a[0], "demo/0");
      return await st[op](...a);
    } catch (e) { if (e instanceof Invalid) return { invalid: e.message }; throw e; }
  },
});
const agentTool = async (t, name, args = {}) => {
  const r = await callTool(name, args, { session: agentSession(t), zhihu, link: `${ORIGIN}/#s=${t}`, token: t, origin: ORIGIN, ai: "chatgpt" });
  if (!r || r.isError) throw new Error(name + ": " + JSON.stringify(r).slice(0, 600));
  return r;
};
// 知新 Agent 这一轮的状态（排队、在跑、做完），网页靠它显示“知新正在读……”
const agentState = async (t, job) => { await storage(t).put("agent", job); await store(t).bump(); };

const ZX = window.ZX = {
  D, me: null, storage, store, post, rpc, tool, agentTool, agentState, onAgent: null,
  login() { ZX.me = D.ME; },
  connectAI: t => rpc(t, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "codex", title: "ChatGPT" } }),
  snapshot: async t => (await call(new Request(`${ORIGIN}/api/s/${t}`))).json(),
};

// 网页发的请求都在这里应答
const realFetch = window.fetch ? window.fetch.bind(window) : null;
window.fetch = async (input, init = {}) => {
  const raw = typeof input === "string" ? input : input.url;
  const path = raw.startsWith(ORIGIN) ? raw.slice(ORIGIN.length) : raw.startsWith("/") ? raw : null;
  if (path === null) return json({ error: "offline" }, 503);
  const p = path.split("?")[0];
  if (p === "/api/zhihu/me") return json({ configured: true, user: ZX.me });
  if (p === "/auth/zhihu/logout") { ZX.me = null; return json({ ok: true }); }
  if (p === "/api/guess") return json(D.GUESS);
  if (p.startsWith("/api/") || p.startsWith("/mcp")) {
    const method = (init.method || "GET").toUpperCase();
    const headers = new Headers(init.headers || {}); headers.set("Origin", ORIGIN);
    return call(new Request(ORIGIN + path, { method, headers, body: method === "GET" || method === "HEAD" ? undefined : init.body }));
  }
  return json({ error: "not found" }, 404);
};
// 每次打开都从头开始：服务端的内存不留，上一次存在浏览器里的状态也不要
try { localStorage.removeItem("jxt-4:chatgpt"); } catch (e) {}
