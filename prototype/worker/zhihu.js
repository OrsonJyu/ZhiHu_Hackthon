// 知乎开放接口：每次找题都实时调用，不用缓存。接口契约见官方 zhihu-cli 技能文档的 references/http-api.md。
// 凭证是 Access Secret，只放在服务端（wrangler secret put ZHIHU_ACCESS_SECRET），不进源码和日志。

const BASE = "https://developer.zhihu.com";
const EPOCH = 1292780000; // 知乎新编号的起点（秒），用采集到的回答编号和发布时间校准过

export class ZhihuError extends Error {}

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
 * @param {{ZHIHU_ACCESS_SECRET?: string, ZHIHU_DEVELOPER_BASE?: string}} env
 * @param {{fetch?: typeof fetch, gapMs?: number}} options gapMs：接口有每秒频控，连续调用之间留的间隔
 */
export function zhihuClient(env, { fetch: doFetch = fetch, gapMs = 1100 } = {}) {
  const secret = (env.ZHIHU_ACCESS_SECRET || "").trim();
  const base = (env.ZHIHU_DEVELOPER_BASE || BASE).replace(/\/+$/, "");
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let last = 0;

  async function call(path, params, oauthToken) {
    if (!secret) throw new ZhihuError("服务端还没有配置知乎凭证（ZHIHU_ACCESS_SECRET），现在不能实时找提问。请告诉用户：需要先在服务端配好凭证。");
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
      if (code === 20001 || res.status === 401 || res.status === 403) throw new ZhihuError("知乎接口鉴权失败：服务端的凭证无效或已过期。");
      if (code === 30001) throw new ZhihuError(await limited(path)); // 频控、并发和当日额度用完都是这个码
      throw new ZhihuError(`知乎接口返回错误 ${code ?? ""}：${clean(body && body.Message, 120)}（HTTP ${res.status}）`);
    }
  }

  // 30001 分不清是限流还是额度用完：查一下额度（查询本身不耗额度）再告诉对方
  const GROUP = { "/content/zhihu_search": "zhihu_search", "/content/question_answers": "question_discovery", "/user/question_recommendations": "question_discovery" };
  async function limited(path) {
    const id = GROUP[path];
    if (id) {
      try {
        const rows = await call("/quota", { APIIDs: id });
        const row = (Array.isArray(rows) ? rows : []).find(r => r.APIID === id);
        if (row && Number(row.RemainingQuota) <= 0) return `知乎接口今天的额度用完了（${row.APIName || id}每天 ${row.TotalQuota} 次），明天再试。`;
      } catch (e) { /* 查不到就给通用提示 */ }
    }
    return "知乎接口限流了，过几秒再试。";
  }

  return {
    configured: !!secret,
    // 知乎搜索：返回按问题归并的候选题，以及搜到了几条、其中几篇是文章（文章不是题）
    async search(query) {
      const list = items(await call("/content/zhihu_search", { Query: query, Count: 10 }));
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
    async userData(oauthToken, kind) {
      if (!oauthToken || !["contents", "collections", "followees"].includes(kind)) throw new ZhihuError("知乎用户数据不可用。");
      const params = { Limit: 8, ...(kind === "contents" ? { ContentType: "answer", SortField: "ts" } : {}) };
      const data = await call("/user/" + kind, params, oauthToken);
      const rows = items(data).slice(0, 8);
      return rows.filter(row => kind !== "contents" || !row.ContentType || /^answer$/i.test(row.ContentType)).map(row => ({
        title: title(pick(row, "Title", "Name", "Fullname")),
        summary: clean(pick(row, "Summary", "Excerpt", "Headline", "Description"), 320),
        ...(kind === "contents" ? { question_id: questionIdOf(pick(row, "Url", "url")) } : {}),
      })).filter(row => row.title);
    },
    // 一道题下现有回答的摘要，和这道题一共有多少个回答
    async answers(questionId, limit = 20) {
      const data = await call("/content/question_answers", { QuestionUrl: urlOf(questionId), Limit: limit });
      const total = Number(pick(data.Paging || {}, "Totals", "Total"));
      const last = Math.max(0, ...items(data).map(a => answeredAt(a) || 0));
      return { answers: items(data).map(a => clean(pick(a, "Summary", "ContentText", "summary"), 160)).filter(Boolean), total: Number.isFinite(total) && total > 0 ? total : null, ...(last ? { last: monthOf(last) } : {}) };
    },
  };
}
