// Cloudflare Worker 入口：/mcp、/api、知乎登录（/auth/zhihu）和演示视频（/video/，按段读取）走这里，其余路径由静态资源（index.html）直接响应。
import { DurableObject } from "cloudflare:workers";
import { handle, SHARED_CACHE } from "./app.js";
import { handleZhihuLogin, currentZhihuLogin } from "./zhihu-login.js";
import { SessionStore, Invalid } from "./store.js";
import { zhihuClient } from "./zhihu.js";
import { notionClient } from "./notion.js";
import { githubClient } from "./github.js";
import { feishuClient } from "./feishu.js";
import { flomoClient } from "./flomo.js";
import { gdriveClient } from "./gdrive.js";
import { enqueueAgent, reserveAgentRun, sessionAlarm } from "./agent-session.js";
import { modelServices, runAgent } from "./agent.js";
import { guessModel } from "./guess-model.js";
import { serveVideo } from "./video.js";

// 哪个知乎 Access Secret 今天额度用完了、鉴权失败了：同一个 Worker 实例里的请求共用这份记录，用完的不再去撞，直接用备用的（见 worker/zhihu.js 开头）
const zhihuBench = new Map();
const zhihu = env => zhihuClient(env, { bench: zhihuBench });

const OPS = new Set(["hello", "start", "snapshot", "putCard", "putMatches", "setPick", "setSources", "task", "putDetails", "reset", "noteSeen", "noteAnswers", "setVoices", "beginAuth", "claimAuth", "finishAuth", "dropAuth", "beginGoogle", "claimGoogle", "finishGoogle", "dropGoogle", "dropAgent", "allowAgent", "chooseAgent", "putFile", "dropFile", "clearFiles", "readFile", "access", "notePages", "pages", "note", "noteAnswered", "cached", "cache", "spend", "driveAccess", "saveDriveAccess", "noteListed", "listed"]);

// 一个令牌一个对象，数据 24 小时后由闹钟清掉
export class Session extends DurableObject {
  async call(op, ...args) {
    const store = new SessionStore(this.ctx.storage);
    if (!OPS.has(op)) throw new Error("unknown op");
    try { return await store[op](...args); }
    catch (e) { if (e instanceof Invalid) return { invalid: e.message }; throw e; }
  }
  async startAgent(input) {
    if (!modelServices(this.env).length) return { status: 503, error: "知新尚未配置模型服务。" };
    const quota = this.env.SESSIONS.getByName("agent-daily-quota");
    return this.ctx.blockConcurrencyWhile(async () => {
      try { return await enqueueAgent(this.ctx.storage, input, () => quota.reserveRun()); }
      catch (e) { return { status: 503, error: "知新暂时无法开始，请稍后再试。" }; }
    });
  }

  async saveZhihuAuthorization(token, expiresAt, uid) {
    return new SessionStore(this.ctx.storage).saveZhihuAuthorization(token, expiresAt, uid);
  }

  async reserveRun() { return reserveAgentRun(this.ctx.storage); }

  async alarm() {
    await sessionAlarm(this.ctx.storage, context => runAgent(this.env, {
      ...context, shared: this.env.SESSIONS.get(this.env.SESSIONS.idFromName(SHARED_CACHE)), notion: notionClient(this.env), github: githubClient(this.env), feishu: feishuClient(this.env), flomo: flomoClient(), gdrive: gdriveClient(this.env), zhihu: zhihu(this.env),
    }).catch(e => {
      // 网页只看到“出错了”。这里留一行给 `wrangler tail` 排查：只记状态码、错误类型和模型服务报错的前 200 字，不记素材
      console.error("agent run failed", e?.status ?? "", e?.code ?? e?.name ?? "", String(e?.error?.message ?? e?.message ?? "").slice(0, 200));
      throw e;
    }));
  }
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
    // 演示视频按段读取（Safari 播放和拖进度条要用），见 worker/video.js
    const video = await serveVideo(request, env.ASSETS).catch(() => env.ASSETS.fetch(request));
    if (video) return video;
    const sessions = token => env.SESSIONS.get(env.SESSIONS.idFromName(token));
    // 插件面板里放的就是网页：从静态资源里取 index.html
    const page = async () => {
      const r = await env.ASSETS.fetch(new Request(new URL("/", request.url)));
      if (!r.ok) throw new Error("no page");
      return r.text();
    };
    const logins = name => env.ZHIHU_LOGINS.get(env.ZHIHU_LOGINS.idFromName(name));
    try { return (await handleZhihuLogin(request, env, logins)) || await handle(request, sessions, zhihu(env), page, notionClient(env), () => currentZhihuLogin(request, logins), guessModel(env), gdriveClient(env), githubClient(env), feishuClient(env), flomoClient(new URL(request.url).origin)); }
    catch (e) { return new Response(JSON.stringify({ error: "internal error" }), { status: 500, headers: { "Content-Type": "application/json" } }); }
  },
};
