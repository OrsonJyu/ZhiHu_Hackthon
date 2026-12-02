// Cloudflare Worker 入口：/mcp 和 /api 走这里，其余路径由静态资源（index.html）直接响应。
import { DurableObject } from "cloudflare:workers";
import { handle } from "./app.js";
import { SessionStore, Invalid } from "./store.js";
import { zhihuClient } from "./zhihu.js";

const OPS = new Set(["hello", "start", "snapshot", "putCard", "putMatches", "setPick", "task", "putDetails", "reset", "noteSeen", "noteAnswers", "setVoices", "choose", "choice", "waiting"]);

// 一个令牌一个对象，数据 24 小时后由闹钟清掉
export class Session extends DurableObject {
  async call(op, ...args) {
    const store = new SessionStore(this.ctx.storage);
    if (!OPS.has(op)) throw new Error("unknown op");
    try { return await store[op](...args); }
    catch (e) { if (e instanceof Invalid) return { invalid: e.message }; throw e; }
  }
  async alarm() { await this.ctx.storage.deleteAll(); }
}

export default {
  async fetch(request, env) {
    const sessions = token => env.SESSIONS.get(env.SESSIONS.idFromName(token));
    // 插件面板里放的就是网页：从静态资源里取 index.html
    const page = async () => {
      const r = await env.ASSETS.fetch(new Request(new URL("/", request.url)));
      if (!r.ok) throw new Error("no page");
      return r.text();
    };
    try { return await handle(request, sessions, zhihuClient(env), page); }
    catch (e) { return new Response(JSON.stringify({ error: "internal error" }), { status: 500, headers: { "Content-Type": "application/json" } }); }
  },
};
