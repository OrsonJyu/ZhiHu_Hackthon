// 知乎开放接口：每次找题都实时调用，不用缓存。接口契约见官方 zhihu-cli 技能文档的 references/http-api.md。
// 凭证是 Access Secret，只放在服务端（wrangler secret put ZHIHU_ACCESS_SECRET），不进源码和日志。
//
// 备用 Access Secret（D041）：ZHIHU_ACCESS_SECRET_2，可以不配。
//   知乎的每日免费额度按知乎账号算：同一个账号下的几个 Secret 共用额度，北京时间零点重置（文档中心「服务价格」）。
//   所以备用的要是另一个知乎账号（比如队友的）的 Secret，同一个账号再建一个没用。
//   什么时候换：主 Secret 某类免费额度今天用完了就先用备用的（知乎免费额度用完后会扣账号余额、不拒绝，所以要先查 /quota），
//   两个的免费额度都用完才回到主的扣余额；知乎真拒绝了（30001 且查额度剩 0、30002、鉴权失败）也换另一个把这一次重发。
//   限流（每秒频控）、风控（30003）、参数错误不换：换了也一样，或者不该绕过去。
//   哪些接口能换：只有公开数据的知乎搜索、全网搜索、热榜、问题发现（推荐和回答摘要）。
//   带知乎登录 Token 的用户数据（回答、收藏、关注）只用主 Secret：按登录的人取数据，额度一天 1 万次够用，
//   换另一个账号的 Secret 配知乎登录 Token 行不行没实测过。创作能力（本人全文、评论、创作数据）只认 Secret 本人，这里没用到，以后接也不能换。

import { record as recordMetrics } from "./monitor.js";

const BASE = "https://developer.zhihu.com";
const EPOCH = 1292780000; // 知乎新编号的起点（秒），用采集到的回答编号和发布时间校准过

export class ZhihuError extends Error {}
// 这个 Secret 用不了（额度用完、鉴权失败），换下一个可能行
class Refused extends Error { constructor(kind, message) { super(message); this.kind = kind; } }

export const SECRET_NAMES = ["ZHIHU_ACCESS_SECRET", "ZHIHU_ACCESS_SECRET_2"];
// 额度组（文档中心「额度查询 API」的 API ID）：同一组共用每天的额度。能换备用 Secret 的只有公开数据这几组
const GROUP = {
  "/content/zhihu_search": "zhihu_search", "/content/global_search": "global_search", "/content/hot_list": "hot_list",
  "/content/question_answers": "question_discovery", "/user/question_recommendations": "question_discovery",
  "/user/contents": "user_data", "/user/collections": "user_data", "/user/followees": "user_data", "/user/favlists": "user_data", "/user/favlist_contents": "user_data",
};
const SWITCHABLE = new Set(["zhihu_search", "global_search", "hot_list", "question_discovery"]);
const NOT_CONFIGURED = "服务端还没有配置知乎凭证（ZHIHU_ACCESS_SECRET），现在不能实时找提问。请告诉用户：需要先在服务端配好凭证。";

// 记下哪个 Secret 的哪类额度用完了、哪个鉴权失败，到期前不再拿它去撞（省一次白调和几秒等待）。
// 额度用完记到北京时间零点，最多记一小时（知乎中途加了额度或充了值也能接上）；鉴权失败记 10 分钟。
// index.js 传一个模块级的 Map，同一个 Worker 实例里的请求共用；不同实例各记各的，重新部署（改 Secret 也算）就清空。
// 键用 Secret 的指纹，不放 Secret 本身
const DAY_MS = 864e5, BEIJING_MS = 8 * 3600e3, QUOTA_BENCH_MS = 3600e3, AUTH_BENCH_MS = 10 * 60e3;
export const nextBeijingMidnight = now => Math.floor((now + BEIJING_MS) / DAY_MS) * DAY_MS + DAY_MS - BEIJING_MS;
const fingerprint = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return (h >>> 0).toString(36); };

// 接口返回的链接带着溯源参数（utm_medium、utm_source），拼问题链接时原样带上
export const urlOf = (id, trace) => `https://www.zhihu.com/question/${id}${trace ? "?" + trace : ""}`;
export function traceOf(url) {
  try {
    const from = new URL(url).searchParams, keep = new URLSearchParams();
    for (const k of ["utm_medium", "utm_source"]) if (from.get(k)) keep.set(k, from.get(k));
    return keep.toString();
  } catch (e) { return ""; }
}
export const questionIdOf = url => (/zhihu\.com\/question\/(\d+)/.exec(String(url || "")) || [])[1] || null;

// 问题和回答的编号里带着创建时间（毫秒）；老的短编号算不出来
function stampOf(id) {
  let n;
  try { n = BigInt(id); } catch (e) { return null; }
  if (n < 10n ** 15n) return null;
  return (Number(n >> 22n) / 1000 + EPOCH) * 1000;
}
const monthOf = ms => { const d = new Date(ms); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };
export function askedFromId(id) {
  const ms = stampOf(id);
  return ms == null ? null : monthOf(ms);
}
// 一条回答是什么时候写的：接口给了 CreateTime 就用它（秒、毫秒或日期字符串都认），没有就从回答编号里算。算出来不像话的不要
export function answeredAt(r) {
  const raw = pick(r, "CreateTime", "create_time", "CreatedTime");
  let ms = null;
  if (raw != null && raw !== "") {
    const n = Number(raw);
    ms = Number.isFinite(n) ? (n < 1e11 ? n * 1000 : n) : Date.parse(String(raw));
  }
  if (!Number.isFinite(ms) || ms == null) ms = stampOf((/\/answer\/(\d+)/.exec(String(pick(r, "Url", "url") || "")) || [])[1] || pick(r, "ContentToken") || "");
  return Number.isFinite(ms) && ms > Date.UTC(2011, 0, 1) && ms < Date.now() + 864e5 ? ms : null;
}

const clean = (s, max) => {
  const t = String(s == null ? "" : s).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max).trimEnd() + "…" : t;
};
const pick = (o, ...keys) => { for (const k of keys) if (o && o[k] != null) return o[k]; return undefined; };
const items = data => Array.isArray(data) ? data : (pick(data, "Items", "items", "Results", "List") || []);
const title = s => clean(s, 140).replace(/\s*-\s*知乎$/, "").slice(0, 120); // 搜索结果的标题带着“ - 知乎”的尾巴
const junk = c => c.length < 8 || /(私信|加我|VX|微信|公众号|http)/i.test(c);
const DAY = 864e5;
const secondsAgo = days => Math.floor((Date.now() - days * DAY) / 1000);
const hostOf = url => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return ""; } };
const count = v => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.floor(n) : undefined; };
const monthOfSeconds = v => { const n = Number(v); return Number.isFinite(n) && n > 1e9 ? monthOf(n < 1e11 ? n * 1000 : n) : undefined; };

// 知乎搜索的筛选（接口的 SortBy，一次只能按一个字段筛）。不传就是按相关度
//   old：只看一年多没改过的回答。搜到的提问，现有回答可能已经过时，作者的新做法正好补上
//   talked：只看评论 3 条以上的回答。读者在评论里追问，说明有人在等。
//     12-06 在线上实测：门槛 10 条配完整问句太狠（一句 0 个、一句 1 个结果），所以降到 3 条，并只配短主题词
//   fresh：只看最近 90 天写的或改过的回答，找近期还有人在答的提问
//   liked：只看 100 个以上赞同的回答，找有人看的提问
//   fresh、liked 的写法和已经验证过的 old、talked 同一个格式，但还没在真实接口上跑过；知乎不认时调用方退回不筛选
export const LENSES = {
  old: { sortBy: () => `EditTime:none:(,${secondsAgo(365)})`, from: "知乎搜索（只看一年多没改过的回答）" },
  talked: { sortBy: () => "CommentCount:none:(3,)", from: "知乎搜索（只看评论 3 条以上的回答）" },
  fresh: { sortBy: () => `EditTime:none:(${secondsAgo(90)},)`, from: "知乎搜索（只看最近 90 天写的或改过的回答）" },
  liked: { sortBy: () => "VoteUpCount:none:(100,)", from: "知乎搜索（只看 100 个以上赞同的回答）" },
};

// “有没有人看”：知乎不给提问的关注数和浏览量，用拿得到的几个数代替，由服务端算好交给 AI，免得它自己估。
// asked、last_answer 是月份（YYYY-MM），所以“90 天内”按差不超过 3 个月算
const monthsAgo = (month, now = Date.now()) => {
  const m = /^(\d{4})-(\d{2})$/.exec(month || "");
  if (!m) return null;
  const d = new Date(now);
  return (d.getUTCFullYear() - Number(m[1])) * 12 + (d.getUTCMonth() + 1 - Number(m[2]));
};
export function attentionOf(q, { hot = false, now = Date.now() } = {}) {
  const asked = monthsAgo(q.asked, now), last = monthsAgo(q.last_answer, now), votes = q.top_votes || 0;
  const signs = [
    asked != null && asked <= 3 ? "90 天内的新提问" : "",
    last != null && last <= 3 ? "近 90 天有新回答" : "",
    votes >= 100 ? `最高赞同 ${votes}` : "",
    hot ? "在热榜上" : "",
  ].filter(Boolean);
  if (signs.length) return signs.join("，");
  // 知乎推荐来的提问只有标题，没有回答的数据
  if (!q.answers_seen && !q.answers_listed && !votes) return "还没有数据";
  return votes >= 10 ? `有人看过（最高赞同 ${votes}），近期不活跃` : "没什么人看";
}

export const USER_KINDS = ["contents", "top", "works", "collections", "followees", "favlists"];
// 用户数据每类最多取几条
export const USER_LIMIT = 10;
// 作者自己一条回答的数字：接口的 LikeCount 文档写作“点赞数”
function answerStats(row) {
  const out = { question_id: questionIdOf(pick(row, "Url", "url")) };
  const url = String(pick(row, "Url", "url") || "");
  if (/^https:\/\/(www\.)?zhihu\.com\//.test(url)) out.url = url;
  for (const [key, field] of [["likes", "LikeCount"], ["comments", "CommentCount"], ["favorites", "FavoriteCount"]]) {
    const n = count(pick(row, field));
    if (n !== undefined) out[key] = n;
  }
  const month = monthOfSeconds(pick(row, "CreatedAt", "created_at"));
  if (month) out.month = month;
  return out;
}

// 搜索结果是一条条回答和文章：按问题归并，文章不是题，丢掉。
// top_votes、last_answer 只按这次搜到的回答算（搜索排在前面的多是高赞回答，所以最高赞同大体可信；最近回答可能还有更新的没搜到）
export function groupByQuestion(results) {
  const map = new Map();
  for (const r of results) {
    const id = questionIdOf(pick(r, "Url", "url"));
    if (!id) continue;
    let q = map.get(id);
    if (!q) map.set(id, q = { question_id: id, title: title(pick(r, "Title", "title")), url: urlOf(id, traceOf(pick(r, "Url", "url"))), asked: askedFromId(id), answers_seen: 0, answer_excerpts: [], reader_comments: [] });
    if (!/\/answer\//.test(pick(r, "Url", "url"))) continue;
    q.answers_seen++;
    const votes = Number(pick(r, "VoteUpCount", "voteup_count")), at = answeredAt(r);
    if (Number.isFinite(votes) && votes > (q.top_votes || 0)) q.top_votes = Math.floor(votes);
    if (at && at > (q.last || 0)) q.last = at;
    const text = clean(pick(r, "ContentText", "Summary", "content_text"), 140);
    if (text && q.answer_excerpts.length < 3) q.answer_excerpts.push(text);
    for (const c of pick(r, "CommentInfoList", "Comments") || []) {
      const t = clean(pick(c, "Content", "content", "Text"), 120);
      if (!junk(t) && !q.reader_comments.includes(t) && q.reader_comments.length < 3) q.reader_comments.push(t);
    }
  }
  return [...map.values()].filter(q => q.title).map(q => {
    if (!q.asked) delete q.asked;
    if (q.last) q.last_answer = monthOf(q.last);
    delete q.last;
    return q;
  });
}

/**
 * @param {{ZHIHU_ACCESS_SECRET?: string, ZHIHU_ACCESS_SECRET_2?: string, ZHIHU_DEVELOPER_BASE?: string}} env
 * @param {{fetch?: typeof fetch, gapMs?: number, bench?: Map<string, {until: number, message: string}>, now?: () => number}} options
 *   gapMs：接口有每秒频控，连续调用之间留的间隔。bench：记哪个 Secret 暂时用不了（见文件开头），不传就只在这个客户端里记
 */
export function zhihuClient(env, { fetch: doFetch = fetch, gapMs = 1100, bench = new Map(), now = Date.now } = {}) {
  // 主 Secret 在前；两个填成一样的只算一个
  const secrets = [...new Set(SECRET_NAMES.map(k => String(env[k] || "").trim()).filter(Boolean))];
  const base = (env.ZHIHU_DEVELOPER_BASE || BASE).replace(/\/+$/, "");
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let last = 0;

  const keyOf = (secret, group) => fingerprint(secret) + "|" + group;
  function benched(secret, group) {
    for (const key of [keyOf(secret, "*"), keyOf(secret, group)]) {
      const b = bench.get(key);
      if (b && b.until > now()) return b;
      if (b) bench.delete(key);
    }
    return null;
  }
  function putOnBench(secret, group, refused) {
    const t = now();
    if (refused.kind === "auth") bench.set(keyOf(secret, "*"), { until: t + AUTH_BENCH_MS, message: refused.message });
    else bench.set(keyOf(secret, group), { until: Math.min(nextBeijingMidnight(t), t + QUOTA_BENCH_MS), message: refused.message });
  }

  // 先找一个没在歇着的 Secret 调；它额度用完或鉴权失败，记下来换下一个。都不行就把最后一个的原因告诉对方。
  // 配了备用的时候先用还有免费额度的（D041，用户定）：主账号免费额度用完了先换备用的，两个都用完才让主账号扣余额。
  // 知乎免费额度用完后不拒绝，而是从账号余额里扣（12-06 测试站实测：主账号“问题发现”100/100，读回答照样成功），
  // 所以光等知乎拒绝换不过去，要先查剩多少免费额度
  // 给开发者监控记一次知乎接口报错（按额度类别），见 monitor.js
  async function call(path, params, oauthToken) {
    try { return await callPool(path, params, oauthToken); }
    catch (e) { if (e instanceof ZhihuError) await recordMetrics(env, { ["zhihu_err|" + (GROUP[path] || path)]: 1 }); throw e; }
  }

  async function callPool(path, params, oauthToken) {
    if (!secrets.length) throw new ZhihuError(NOT_CONFIGURED);
    const group = GROUP[path] || path;
    const pool = !oauthToken && SWITCHABLE.has(group) ? secrets : secrets.slice(0, 1);
    const tried = new Set();
    let reason = "";
    // 第一遍只用还有免费额度的，第二遍谁都行（先主后备）
    for (const paid of pool.length > 1 ? [false, true] : [true]) {
      for (let i = 0; i < pool.length; i++) {
        const secret = pool[i];
        if (tried.has(secret)) continue;
        const resting = benched(secret, group);
        if (resting) { reason = resting.message; tried.add(secret); continue; }
        if (!paid && !(await hasFree(secret, group, i))) continue;
        tried.add(secret);
        try {
          const data = await once(secret, path, params, oauthToken);
          spentFree(secret, group);
          return data;
        } catch (e) {
          if (!(e instanceof Refused)) throw e;
          // 带登录 Token 时鉴权失败多半是登录过期了，不算在 Secret 头上
          if (oauthToken && e.kind === "auth") throw new ZhihuError(e.message);
          putOnBench(secret, group, e);
          reason = e.message;
          // 留一行给 `wrangler tail`：只说第几个、哪类额度，不记 Secret
          if (pool.length > 1) console.warn(`zhihu: secret #${i + 1} ${e.kind === "auth" ? "auth failed" : group + " quota used up"}, trying the other`);
        }
      }
    }
    throw new ZhihuError(reason);
  }

  // 这个 Secret 这类接口今天还有没有免费额度：查一次 /quota（不耗额度），记一会儿，之后每用一次减一。
  // 剩得多记 10 分钟，剩 20 次以内只记 1 分钟（别的实例也在用，快用完时多查几次，少扣几次余额）。查不到就当还有
  const FREE_LONG_MS = 10 * 60e3, FREE_SHORT_MS = 60e3;
  async function hasFree(secret, group, i) {
    const key = "free|" + keyOf(secret, group);
    let f = bench.get(key);
    if (!f || f.until <= now()) {
      let left = Infinity;
      try {
        const rows = await once(secret, "/quota", { APIIDs: group });
        const row = (Array.isArray(rows) ? rows : []).find(r => r.APIID === group);
        if (row && Number.isFinite(Number(row.RemainingQuota))) left = Number(row.RemainingQuota);
      } catch (e) { /* 查不到就当还有，让真实调用去试 */ }
      f = { left, until: now() + (left > 20 ? FREE_LONG_MS : FREE_SHORT_MS) };
      bench.set(key, f);
      if (left <= 0) console.warn(`zhihu: secret #${i + 1} free ${group} quota used up today`);
    }
    return f.left > 0;
  }
  function spentFree(secret, group) {
    const f = bench.get("free|" + keyOf(secret, group));
    if (f && f.left > 0) f.left--;
  }

  // 用一个 Secret 调一次接口。被每秒频控挡了等一下重试（最多两次）；额度用完、鉴权失败抛 Refused，由 call 决定换不换
  async function once(secret, path, params, oauthToken) {
    const url = new URL(base + "/api/v1" + path);
    for (const [k, v] of Object.entries(params)) if (v != null && v !== "") url.searchParams.set(k, String(v));
    for (let attempt = 0; ; attempt++) {
      const since = Date.now() - last;
      if (last && since < gapMs) await wait(gapMs - since);
      last = Date.now();
      let res, body;
      try {
        res = await doFetch(url, { headers: { Authorization: `Bearer ${secret}`, ...(oauthToken ? { "X-OAuth-Token": oauthToken } : {}), "X-Request-Timestamp": String(Math.floor(Date.now() / 1000)), "Content-Type": "application/json", Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
        body = JSON.parse(await res.text());
      } catch (e) {
        throw new ZhihuError("连不上知乎接口，或者返回的不是预期的格式。稍后再试。");
      }
      if (body && body.Code === 0) return body.Data || {};
      const code = body && body.Code;
      if (code === 30001 && attempt < 2) { await wait(gapMs + 400); continue; } // 每秒频控，等一下重试
      if (code === 20001 || res.status === 401 || res.status === 403) throw new Refused("auth", "知乎接口鉴权失败：服务端的凭证无效或已过期。");
      if (code === 30002) throw new Refused("quota", "知乎接口的额度用完了，明天再试。"); // 另外配置的累计次数用完
      if (code === 30001) { // 频控、并发和当日额度用完都是这个码
        const usedUp = await quotaUsedUp(secret, path);
        if (usedUp) throw new Refused("quota", usedUp);
        throw new ZhihuError("知乎接口限流了，过几秒再试。");
      }
      throw new ZhihuError(`知乎接口返回错误 ${code ?? ""}：${clean(body && body.Message, 120)}（HTTP ${res.status}）`);
    }
  }

  // 30001 分不清是限流还是额度用完：用同一个 Secret 查一下额度（查询本身不耗额度）。是用完了就返回要告诉对方的话
  async function quotaUsedUp(secret, path) {
    const id = GROUP[path];
    if (!id) return "";
    try {
      const rows = await once(secret, "/quota", { APIIDs: id });
      const row = (Array.isArray(rows) ? rows : []).find(r => r.APIID === id);
      if (row && Number(row.RemainingQuota) <= 0) return `知乎接口今天的额度用完了（${row.APIName || id}每天 ${row.TotalQuota} 次），明天再试。`;
    } catch (e) { /* 查不到就当限流 */ }
    return "";
  }

  // 收藏夹：名字比单条收藏更能说明长期关心什么。只有公开的收藏夹读得到。
  // 最多 10 个收藏夹；按顺序读里面的内容，凑够 10 条就停（收藏夹多的人不至于每个都调一次接口）
  async function favlists(oauthToken) {
    const lists = items(await call("/user/favlists", { Limit: USER_LIMIT }, oauthToken)).map(f => ({
      token: String(pick(f, "UrlToken", "url_token") ?? ""), title: clean(pick(f, "Title", "title"), 40), summary: clean(pick(f, "Description", "description"), 120),
    })).filter(f => f.title).slice(0, USER_LIMIT);
    let left = USER_LIMIT;
    for (const f of lists) {
      if (left <= 0) break;
      if (!/^\d+$/.test(f.token)) continue;
      const rows = items(await call("/user/favlist_contents", { FavlistUrlToken: f.token, Limit: USER_LIMIT }, oauthToken));
      f.recent = rows.map(r => ({ title: title(pick(r, "Title", "title")), at: Number(pick(r, "FavTime")) || 0 })).filter(r => r.title)
        .sort((a, b) => b.at - a.at).slice(0, left).map(r => r.title);
      left -= f.recent.length;
    }
    return lists.map(({ token, ...f }) => f);
  }

  return {
    configured: secrets.length > 0,
    // 每个 Secret 今天各类额度还剩多少（查询本身不耗额度）。给 /api/quota 看主、备用各用了多少；不返回 Secret 本身
    async quota(ids = [...SWITCHABLE, "user_data"]) {
      const out = [];
      for (const [i, secret] of secrets.entries()) {
        const which = i === 0 ? "main" : "backup";
        try {
          const rows = await once(secret, "/quota", { APIIDs: ids.join(",") });
          out.push({ which, quota: (Array.isArray(rows) ? rows : []).map(r => ({ id: r.APIID, name: r.APIName, total: r.TotalQuota, used: r.TotalUsed, left: r.RemainingQuota })) });
        } catch (e) {
          if (!(e instanceof Refused) && !(e instanceof ZhihuError)) throw e;
          out.push({ which, error: e.message });
        }
      }
      return out;
    },
    // 知乎搜索：返回按问题归并的候选题，以及搜到了几条、其中几篇是文章（文章不是题）
    // lens 见上面的 LENSES，不传就不筛
    async search(query, lens) {
      const list = items(await call("/content/zhihu_search", { Query: query, Count: 10, SortBy: LENSES[lens] ? LENSES[lens].sortBy() : undefined }));
      return { questions: groupByQuestion(list), total: list.length, articles: list.filter(r => !questionIdOf(pick(r, "Url", "url"))).length };
    },
    // 按主题推荐问题：只有题目和链接。主题要短（两三个词），整句话会跑题。和回答列表共用每天的“问题发现”额度
    async recommend(topic, count = 10) {
      const list = items(await call("/user/question_recommendations", { Query: topic, Count: count }));
      return list.map(r => {
        const raw = pick(r, "Url", "url"), id = questionIdOf(raw);
        return id && { question_id: id, title: title(pick(r, "Title", "title")), url: urlOf(id, traceOf(raw)), ...(askedFromId(id) ? { asked: askedFromId(id) } : {}), answers_seen: 0, answer_excerpts: [], reader_comments: [] };
      }).filter(q => q && q.title);
    },
    // 知乎热榜：标题、链接和一句摘要。每天额度少，调用方要缓存
    async hot(limit = 30) {
      const list = items(await call("/content/hot_list", { Limit: limit }));
      return list.map(r => {
        const raw = String(pick(r, "Url", "url") || ""), id = questionIdOf(raw);
        return { title: title(pick(r, "Title", "title")), url: id ? urlOf(id, traceOf(raw)) : raw, summary: clean(pick(r, "Summary", "summary"), 90) };
      }).filter(q => q.title && /^https:\/\/([a-z]+\.)?zhihu\.com\//.test(q.url));
    },
    // 登录用户的知乎数据（OAuth），每类最多 10 条，有就拿：
    //   contents 最近的回答，top 点赞最多的回答（都带点赞、评论、收藏数和月份），collections 最近收藏，followees 关注，
    //   favlists 公开的收藏夹（名字、描述，和里面最近收的标题，几个收藏夹加起来最多 10 条；每读一个收藏夹多调一次接口）
    //   works 最近写的回答以外的东西：文章、想法、提过的问题（带 type：article、pin、question、zvideo）
    async userData(oauthToken, kind) {
      if (!oauthToken || !USER_KINDS.includes(kind)) throw new ZhihuError("知乎用户数据不可用。");
      if (kind === "favlists") return favlists(oauthToken);
      const answers = kind === "contents" || kind === "top", own = answers || kind === "works";
      const params = { Limit: USER_LIMIT, ...(own ? { ContentType: answers ? "answer" : "all", SortField: kind === "top" ? "like_count" : "ts", SortOrder: "desc" } : {}) };
      const rows = items(await call("/user/" + (own ? "contents" : kind), params, oauthToken)).slice(0, USER_LIMIT);
      const type = row => String(row.ContentType || "").toLowerCase();
      return rows.filter(row => answers ? !row.ContentType || type(row) === "answer" : kind !== "works" || (type(row) && type(row) !== "answer")).map(row => ({
        title: title(pick(row, "Title", "Name", "Fullname")),
        summary: clean(pick(row, "Summary", "Excerpt", "Headline", "Description"), 320),
        ...(kind === "works" ? { type: type(row) } : {}),
        ...(answers ? answerStats(row) : {}),
      })).filter(row => row.title);
    },
    // 全网搜索最近半年的资料：只留知乎站外的（官方通知、新闻、别的站），最多 3 条。
    // 取细节时用来提醒“情况变了没有”，不当作者的经历用
    async recent(query, days = 183) {
      const list = items(await call("/content/global_search", { Query: query, Count: 10, Filter: `publish_time>=${secondsAgo(days)}` }));
      const out = [];
      for (const r of list) {
        const url = String(pick(r, "Url", "url") || ""), source = hostOf(url), name = title(pick(r, "Title", "title"));
        if (!name || !/^https?:\/\//.test(url) || !source || /(^|\.)zhihu\.com$/.test(source)) continue;
        const month = monthOfSeconds(pick(r, "EditTime", "PublishTime"));
        out.push({ title: name, source, ...(month ? { month } : {}), summary: clean(pick(r, "ContentText", "Summary"), 120), url });
        if (out.length === 3) break;
      }
      return out;
    },
    // 一道题下现有回答的摘要。12-06 实测：接口的 Paging 里只有 IsEnd 和 NextOffset，没有回答总数；
    // 所以只知道“是不是还有更多”（more）。total 留着：哪天接口给了总数就能用上
    async answers(questionId, limit = 20) {
      const data = await call("/content/question_answers", { QuestionUrl: urlOf(questionId), Limit: limit });
      const paging = data.Paging || {};
      const total = Number(pick(paging, "Totals", "Total"));
      const end = pick(paging, "IsEnd", "is_end");
      const last = Math.max(0, ...items(data).map(a => answeredAt(a) || 0));
      return { answers: items(data).map(a => clean(pick(a, "Summary", "ContentText", "summary"), 160)).filter(Boolean), total: Number.isFinite(total) && total > 0 ? total : null, more: end === false, ...(last ? { last: monthOf(last) } : {}) };
    },
  };
}
