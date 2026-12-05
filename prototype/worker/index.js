// Cloudflare Worker 入口：/mcp、/api 和知乎登录（/auth/zhihu）走这里，其余路径由静态资源（index.html）直接响应。
import { DurableObject } from "cloudflare:workers";
import { handle } from "./app.js";
import { handleZhihuLogin } from "./zhihu-login.js";
import { SessionStore, Invalid } from "./store.js";
import { zhihuClient } from "./zhihu.js";

const OPS = new Set(["hello", "start", "snapshot", "putCard", "putMatches", "setPick", "task", "putDetails", "reset", "noteSeen", "noteAnswers", "setVoices"]);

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

// 知乎登录：一个会话号（或一次进行中的登录）一个对象，存 OAuth Token 和昵称头像，到期由闹钟清掉
export class ZhihuLogin extends DurableObject {
  async get() {
    const v = await this.ctx.storage.get("v");
    return v && v.expiresAt > Date.now() ? v : null;
  }
  async put(value, expiresAt) {
    await this.ctx.storage.put("v", { ...value, expiresAt });
    await this.ctx.storage.setAlarm(expiresAt);
  }
  async take() {
    const v = await this.get();
    await this.ctx.storage.deleteAll();
    return v;
  }
  async drop() { await this.ctx.storage.deleteAll(); }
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
    const logins = name => env.ZHIHU_LOGINS.get(env.ZHIHU_LOGINS.idFromName(name));
    try { return (await handleZhihuLogin(request, env, logins)) || await handle(request, sessions, zhihuClient(env), page); }
    catch (e) { return new Response(JSON.stringify({ error: "internal error" }), { status: 500, headers: { "Content-Type": "application/json" } }); }
  },
};
