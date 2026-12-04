// 连接器（MCP，Streamable HTTP，无状态 JSON 响应）和网页用的接口。
// sessions(token) 返回一个带 call(方法名, ...参数) 的对象：线上是 Durable Object，测试里是内存实现。
// zhihu 是知乎接口的客户端（search、answers），线上实时调用，测试里换成假的。
// page() 取网页（index.html）的内容：插件的对话旁面板里放的就是这份网页。
import { INSTRUCTIONS, GUIDE, PICK_RULES, WRITE_RULES, TOOLS, sourcesNote } from "./guide.js";
import { APPS, buildVoices } from "./store.js";
import { NOTION_CALLBACK, NOTION_COOKIE, NOTION_STATE_MS } from "./notion.js";
import { ZhihuError } from "./zhihu.js";
import { PANEL_URI, PANEL_MIME, PANEL_TOOL, PANEL_STATE_TOOL, withPanel, panelResource, panelPage, panelFallback } from "./panel.js";

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const TOKEN = /^[a-z0-9]{16,40}$/;
const MAX_BODY = 100 * 1024;
const SERVER = { name: "zhihu-topics", title: "知新", version: "0.1.0" };

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id",
  "Access-Control-Max-Age": "86400",
};
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...CORS, ...headers } });

export function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return [...bytes].map(b => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
}

async function readJson(request) {
  const text = await request.text();
  if (text.length > MAX_BODY) return { error: "too large" };
  try { return { value: JSON.parse(text) }; } catch (e) { return { error: "parse" }; }
}

export async function handle(request, sessions, zhihu, page, notion) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

  let m;
  // /mcp/<令牌>/panel 是插件用的地址：同一套工具，多一个对话旁面板
  if ((m = /^\/mcp\/([^/]+)\/panel$/.exec(path))) return mcp(request, url, sessions, zhihu, m[1], page || true);
  if ((m = /^\/mcp(?:\/([^/]+))?$/.exec(path))) return mcp(request, url, sessions, zhihu, m[1]);
  if (path === NOTION_CALLBACK) return notionCallback(request, sessions, url, notion);
  if (path === "/api/hot") return hot(request, zhihu, url);
  if ((m = /^\/api\/s\/([^/]+)(?:\/(pick|reset|find|sources|agent|notion))?$/.exec(path))) return api(request, sessions, m[1], m[2], zhihu, url, notion);
  return json({ error: "not found" }, 404);
}

/* ---------- 网页用的接口 ---------- */
// 首页往上划看到的知乎热榜。热榜接口每天只有 100 次，这里存一小时：线上存在 Cloudflare 的边缘缓存里，
// 同一个知乎客户端对象再记一份（线上每个请求新建客户端，这一份主要给测试和本地用）
const HOT_TTL = 3600;
const hotMemo = new WeakMap();
async function hot(request, zhihu, url) {
  if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
  const memo = hotMemo.get(zhihu);
  if (memo && Date.now() - memo.at < HOT_TTL * 1000) return json({ questions: memo.list });
  const edge = typeof caches !== "undefined" && caches.default ? caches.default : null;
  const key = new Request(url.origin + "/api/hot");
  try {
    const hit = edge && await edge.match(key);
    if (hit) return json(await hit.json());
    const list = await zhihu.hot();
    hotMemo.set(zhihu, { at: Date.now(), list });
    if (edge && list.length) await edge.put(key, new Response(JSON.stringify({ questions: list }), { headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${HOT_TTL}` } }));
    return json({ questions: list });
  } catch (e) {
    if (e instanceof ZhihuError) return json({ error: "zhihu unavailable" }, 502);
    throw e;
  }
}

async function api(request, sessions, token, action, zhihu, url, notion) {
  if (!TOKEN.test(token)) return json({ error: "bad token" }, 400);
  const session = sessions(token);
  if (!action && request.method === "GET") return json(await session.call("snapshot"));
  // 作者没接 AI、自己写了一句最近做的事：网页拿这句话直接搜知乎。只在作者提交时搜一次，结果由网页记着
  if (action === "find") {
    if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
    const q = (url.searchParams.get("q") || "").replace(/\s+/g, " ").trim().slice(0, 80);
    if (q.length < 2) return json({ error: "bad query" }, 400);
    try {
      const found = await zhihu.search(q);
      return json({ questions: found.questions.slice(0, 6).map(x => ({ id: x.question_id, title: x.title, url: x.url, asked: x.asked || null })) });
    } catch (e) {
      if (e instanceof ZhihuError) return json({ error: "zhihu unavailable" }, 502);
      throw e;
    }
  }
  if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
  if (action === "reset") {
    const result = await session.call("reset");
    return result?.invalid ? json({ error: result.invalid }, 409) : json({ ok: true });
  }
  if (action === "agent") {
    const body = await readJson(request);
    const message = typeof body.value?.message === "string" ? body.value.message.trim() : "";
    const kind = body.value?.kind ?? "topics";
    if (!message || message.length > 2000 || !["topics", "writing"].includes(kind)) return json({ error: "请输入 1–2000 字。" }, 400);
    const result = await session.startAgent({ message, kind });
    return result.error ? json({ error: result.error }, result.status) : json({ status: "queued" }, 202);
  }
  if (action === "notion") {
    if (request.headers.get("Origin") !== url.origin) return json({ error: "请在知新网页上连接 Notion。" }, 403);
    if (!notion?.configured || notion.redirect !== url.origin + NOTION_CALLBACK) return json({ error: "这一地址尚未配置 Notion 授权。" }, 503);
    const state = crypto.randomUUID();
    await session.call("beginNotion", state);
    return json({ url: notion.authorize(state) }, 200, {
      "Set-Cookie": notionCookie(url, token + "." + state, NOTION_STATE_MS / 1000),
    });
  }
  if (action === "pick") {
    const body = await readJson(request);
    if (body.error) return json({ error: "bad request" }, 400);
    const r = await session.call("setPick", body.value && body.value.question_id);
    return r && r.invalid ? json({ error: r.invalid }, 400) : json({ ok: true });
  }
  if (action === "sources") {
    const body = await readJson(request);
    const sources = body.value?.sources;
    if (!Array.isArray(sources) || sources.some(id => typeof id !== "string")) return json({ error: "bad request" }, 400);
    await session.call("setSources", sources);
    return json({ ok: true });
  }
  return json({ error: "not found" }, 404);
}

function notionCookie(url, value, maxAge) {
  return `${NOTION_COOKIE}=${value}; Path=${NOTION_CALLBACK}; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${url.protocol === "https:" ? "; Secure" : ""}`;
}

async function notionCallback(request, sessions, url, notion) {
  if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
  const cookie = (request.headers.get("Cookie") || "").split(";").map(c => c.trim()).find(c => c.startsWith(NOTION_COOKIE + "="));
  const [token, expected] = (cookie || "").slice(NOTION_COOKIE.length + 1).split(".");
  const state = url.searchParams.get("state"), code = url.searchParams.get("code");
  if (!notion?.configured || notion.redirect !== url.origin + NOTION_CALLBACK || !TOKEN.test(token) || !expected || expected !== state) {
    return json({ error: "Notion 授权已失效，请回到知新重试。" }, 400);
  }
  const session = sessions(token);
  let connected = false;
  if (await session.call("claimNotion", state) && code && !url.searchParams.has("error")) {
    try { connected = await session.call("finishNotion", state, await notion.exchange(code)); }
    catch (e) { console.error(e.message); /* 网页只拿通用状态；日志里只有状态码和错误码 */ }
  } else console.error("Notion 授权未完成", url.searchParams.get("error") || (code ? "state" : "no code"));
  return new Response(null, { status: 303, headers: {
    Location: `/#s=${token}&agent=${connected ? "notion-ok" : "notion-error"}`,
    "Set-Cookie": notionCookie(url, "", 0), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
  } });
}

/* ---------- 连接器 ---------- */
async function mcp(request, url, sessions, zhihu, pathToken, panel = false) {
  if (pathToken && !TOKEN.test(pathToken)) return json({ error: "bad token" }, 404);
  if (request.method === "GET") return new Response(null, { status: 405, headers: { Allow: "POST, DELETE", ...CORS } }); // 不提供服务端推送
  if (request.method === "DELETE") return new Response(null, { status: 204, headers: CORS });
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST, DELETE", ...CORS } });

  const body = await readJson(request);
  const rpcError = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
  if (body.error) return json(rpcError(null, body.error === "parse" ? -32700 : -32600, body.error === "parse" ? "Parse error" : "Request too large"), 400);

  // 配对：网页给的地址里带令牌；没带的（比如固定地址装的插件）用会话编号，发卡后把网页链接还给用户
  const header = (request.headers.get("mcp-session-id") || "").toLowerCase();
  const token = pathToken || (TOKEN.test(header) ? header : newToken());
  const ctx = { session: sessions(token), zhihu, link: `${url.origin}/#s=${token}`, panel, token, origin: url.origin };

  const batch = Array.isArray(body.value);
  const messages = batch ? body.value : [body.value];
  const replies = [];
  for (const msg of messages) {
    if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") { replies.push(rpcError(msg && msg.id, -32600, "Invalid Request")); continue; }
    if (typeof msg.method !== "string") continue; // 客户端对我们的回应，没有可处理的
    const isCall = msg.id !== undefined && msg.id !== null;
    try {
      const result = await rpc(msg.method, msg.params || {}, ctx);
      if (isCall) replies.push(result === undefined ? rpcError(msg.id, -32601, `Method not found: ${msg.method}`) : { jsonrpc: "2.0", id: msg.id, result });
    } catch (e) {
      if (isCall) replies.push(rpcError(msg.id, -32603, "Internal error"));
    }
  }
  const headers = { "Mcp-Session-Id": token };
  if (!replies.length) return new Response(null, { status: 202, headers: { ...CORS, ...headers } });
  return json(batch ? replies : replies[0], 200, headers);
}

async function rpc(method, params, ctx) {
  switch (method) {
    case "initialize": {
      const client = params.clientInfo && (params.clientInfo.title || params.clientInfo.name);
      await ctx.session.call("hello", String(client || "").slice(0, 40));
      return {
        protocolVersion: VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[0],
        capabilities: ctx.panel ? { tools: { listChanged: false }, resources: {} } : { tools: { listChanged: false } },
        serverInfo: SERVER,
        instructions: INSTRUCTIONS,
      };
    }
    case "notifications/initialized": case "notifications/cancelled": return null;
    case "ping": return {};
    case "tools/list": await ctx.session.call("hello", ""); return { tools: ctx.panel ? withPanel(TOOLS) : TOOLS };
    case "tools/call": await ctx.session.call("hello", ""); return callTool(params.name, params.arguments || {}, ctx);
    case "resources/list": return { resources: ctx.panel ? [panelResource(ctx.origin)] : [] };
    case "resources/read": {
      if (!ctx.panel || params.uri !== PANEL_URI) return undefined;
      // 面板里放的是整份网页，带着这个安装自己的令牌；取不到网页时退成一个去网页的链接
      let html = null;
      try { if (typeof ctx.panel === "function") html = await ctx.panel(); } catch (e) {}
      return { contents: [{ uri: PANEL_URI, mimeType: PANEL_MIME, text: html ? panelPage(html, ctx.token, ctx.origin) : panelFallback(ctx.token, ctx.origin),
        _meta: { ui: { csp: { connectDomains: [ctx.origin] }, prefersBorder: false }, "openai/ui": { availableDisplayModes: ["inline", "fullscreen"] } } }] };
    }
    case "resources/templates/list": return { resourceTemplates: [] };
    case "prompts/list": return { prompts: [] };
    default: return undefined;
  }
}

const text = (t, isError = false) => ({ content: [{ type: "text", text: t }], isError });
const phaseName = { done: "有结果", half: "做到一半", open: "还在摸索" };
const readerName = { peer: "同行", client: "服务对象", newbie: "新人" };

export async function callTool(name, args, ctx) {
  const call = async (op, ...a) => {
    const r = await ctx.session.call(op, ...a);
    if (r && r.invalid) throw new ToolError(r.invalid);
    return r;
  };
  try {
    if (ctx.panel && name === PANEL_TOOL) return { content: [{ type: "text", text: "「知新」面板已打开。" }], structuredContent: {}, isError: false };
    if (ctx.panel && name === PANEL_STATE_TOOL) {
      // 和网页轮询的接口给的是同一份：面板连不上服务器时，经宿主走这里
      const state = await ctx.session.call("snapshot");
      return { content: [{ type: "text", text: JSON.stringify(state) }], structuredContent: state, isError: false };
    }
    switch (name) {
      case "start_topic_search": {
        const now = await call("start");
        const status = now.card
          ? `网页上现在有 ${now.card} 条经验${now.matches ? `和 ${now.matches} 道配好的题` : "，还没有配好的题"}。这次重新整理后再提交，会替换它们。`
          : "网页上现在是空的：没有经验卡，也没有题。以前的对话里提交过的都不算数，这次要重新整理、重新提交、重新搜题。";
        const names = now.sources.map(id => APPS[id]);
        const note = names.length ? `\n\n${sourcesNote(names)}` : "";
        return text(`当前状态：${status}${note}\n\n${GUIDE}`);
      }

      case "submit_experience_card": {
        const card = await call("putCard", args);
        const lines = card.experiences.map(e => `- ${e.id}：${e.title}（${phaseName[e.phase]}）`).join("\n");
        const apps = card.apps_read.length || card.apps_missing.length
          ? `\n\n已读应用：${card.apps_read.join("、") || "无"}。未接上的应用：${card.apps_missing.join("、") || "无"}。` : "";
        return text(`已收到 ${card.experiences.length} 条经验，网页会自动刷新。\n${lines}${apps}\n\n网页：${ctx.link}\n\n下一步：调用 find_zhihu_questions 找题，挑好后调用 submit_topic_matches 把题发到网页，用上面的编号填 experience_id。到 submit_topic_matches 成功才算做完，不要中途停下来在对话里列题。`);
      }

      case "find_zhihu_questions": {
        const list = (v, max, len) => (Array.isArray(v) ? v : []).map(x => String(x).trim().slice(0, len)).filter(Boolean).slice(0, max);
        const queries = list(args.queries, 8, 80), topics = list(args.topics, 3, 24);
        if (!queries.length && !topics.length) throw new ToolError("queries 和 topics 至少给一个。");
        const seen = new Set();
        const fresh = (found, max) => found.filter(q => !seen.has(q.question_id) && seen.add(q.question_id)).slice(0, max);
        const results = [];
        for (const query of queries) { // 接口有每秒频控，一条一条来
          const found = await ctx.zhihu.search(query);
          const entry = { query, from: "知乎搜索", questions: fresh(found.questions, 6) };
          // 实测：偏门的说法常常只搜到专栏文章，文章不是题
          if (found.articles) entry.articles_skipped = found.articles;
          if (!found.questions.length) entry.hint = found.articles ? "这个查询搜到的都是文章，没有问题。换成读者提问的句式再搜，或者把主题词放进 topics。" : "没有搜到内容，换个说法。";
          results.push(entry);
        }
        for (const topic of topics) {
          const entry = { topic, from: "知乎问题推荐（只有题目，没有回答摘要；可能混进不相干的题）", questions: fresh(await ctx.zhihu.recommend(topic, 10), 10) };
          results.push(entry);
        }
        const all = results.flatMap(r => r.questions);
        if (all.length) await call("noteSeen", all);
        const note = `数据：知乎开放接口，刚刚实时取得。answers_seen 只是这次搜索里出现的回答数，不是这道题的全部回答。${all.length ? "" : "没有找到题，换几种说法再试一次。"}`;
        return text(JSON.stringify({ note, results }, null, 1) + "\n\n" + PICK_RULES);
      }

      case "get_question_answers": {
        const id = String(args.question_id || "").trim();
        if (!/^\d{5,25}$/.test(id)) throw new ToolError("question_id 不对：用 find_zhihu_questions 返回的 question_id。");
        const { answers, total } = await ctx.zhihu.answers(id);
        await call("noteAnswers", id, answers, total);
        return text(JSON.stringify({ question_id: id, ...(total ? { answers_total: total } : {}), answers_listed: answers.length, answers }, null, 1) + "\n\n最多列出前 20 条回答的摘要，answers_total 是这道题的回答总数。数一数列出的摘要里讲了自己亲历做法的有几条：提交这道题时，answers_seen 填 answers_listed，answers_firsthand 填你数出来的数。\n\n看完之后记得调用 submit_topic_matches 把挑好的题发到网页，不要只在对话里列出来。");
      }

      case "submit_topic_matches": {
        const matches = await call("putMatches", args);
        return text(`已把 ${matches.length} 道题放到网页上：\n${matches.map((m, i) => `${i + 1}. ${m.title}`).join("\n")}\n\n网页：${ctx.link}\n\n告诉用户：题已经在网页上了，请他回到网页选一道想写的。不要替他写回答。`);
      }

      case "get_writing_task": {
        const task = await call("task");
        if (task.error) return text(task.error, true);
        const { match: m, experience: e } = task;
        let answers = null;
        try { answers = (await ctx.zhihu.answers(m.id)).answers; } catch (err) { if (!(err instanceof ZhihuError)) throw err; } // 取不到就只用找题时见过的
        const voices = buildVoices(task.seen, answers);
        await call("setVoices", m.id, voices);
        const out = {
          question: { title: m.title, url: m.url, asked: m.asked || undefined, reader: readerName[m.reader], gap: m.gap || undefined },
          experience: { title: e.title, situation: e.situation, change: e.change, practice: e.practice, rejected: e.rejected, outcome: e.outcome, confidence: phaseName[e.phase], sources: e.sources },
          reader_voices: voices,
        };
        return text(JSON.stringify(out, null, 1) + "\n\n" + WRITE_RULES);
      }

      case "submit_writing_details": {
        const r = await call("putDetails", args);
        return text(`已把 ${r.angles.length} 个写作角度放到网页上，对应的题是：${r.question.title}\n\n网页：${ctx.link}\n\n告诉用户：可以回到网页开始写了。正文由他自己写，不要替他写。`);
      }

      default:
        return text(`没有这个工具：${name}`, true);
    }
  } catch (e) {
    if (e instanceof ToolError || e instanceof ZhihuError) return text(e.message, true);
    throw e;
  }
}

class ToolError extends Error {}
