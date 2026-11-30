// 知乎开放接口：每次找题都实时调用，不用缓存。
// 凭证是 Access Secret，只放在服务端（wrangler secret put ZHIHU_ACCESS_SECRET），不进源码和日志。

const BASE = "https://developer.zhihu.com";
const EPOCH = 1292780000; // 知乎新编号的起点（秒），用采集到的回答编号和发布时间校准过

export class ZhihuError extends Error {}

export const urlOf = id => `https://www.zhihu.com/question/${id}`;
export const questionIdOf = url => (/zhihu\.com\/question\/(\d+)/.exec(String(url || "")) || [])[1] || null;

// 问题编号里带着创建时间；老的短编号算不出来
export function askedFromId(id) {
  let n;
  try { n = BigInt(id); } catch (e) { return null; }
  if (n < 10n ** 15n) return null;
  const d = new Date((Number(n >> 22n) / 1000 + EPOCH) * 1000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

const clean = (s, max) => {
  const t = String(s == null ? "" : s).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max).trimEnd() + "…" : t;
};
const pick = (o, ...keys) => { for (const k of keys) if (o && o[k] != null) return o[k]; return undefined; };
const items = data => Array.isArray(data) ? data : (pick(data, "Items", "items", "Results", "List") || []);
const title = s => clean(s, 140).replace(/\s*-\s*知乎$/, "").slice(0, 120); // 搜索结果的标题带着“ - 知乎”的尾巴
const junk = c => c.length < 8 || /(私信|加我|VX|微信|公众号|http)/i.test(c);

// 搜索结果是一条条回答和文章：按问题归并，文章不是题，丢掉
export function groupByQuestion(results) {
  const map = new Map();
  for (const r of results) {
    const id = questionIdOf(pick(r, "Url", "url"));
    if (!id) continue;
    let q = map.get(id);
    if (!q) map.set(id, q = { question_id: id, title: title(pick(r, "Title", "title")), url: urlOf(id), asked: askedFromId(id), answers_seen: 0, answer_excerpts: [], reader_comments: [] });
    if (!/\/answer\//.test(pick(r, "Url", "url"))) continue;
    q.answers_seen++;
    const text = clean(pick(r, "ContentText", "Summary", "content_text"), 140);
    if (text && q.answer_excerpts.length < 3) q.answer_excerpts.push(text);
    for (const c of pick(r, "CommentInfoList", "Comments") || []) {
      const t = clean(pick(c, "Content", "content", "Text"), 120);
      if (!junk(t) && !q.reader_comments.includes(t) && q.reader_comments.length < 3) q.reader_comments.push(t);
    }
  }
  return [...map.values()].filter(q => q.title).map(q => { if (!q.asked) delete q.asked; return q; });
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

  async function call(path, params) {
    if (!secret) throw new ZhihuError("服务端还没有配置知乎凭证（ZHIHU_ACCESS_SECRET），现在不能实时找题。请告诉用户：需要先在服务端配好凭证。");
    const url = new URL(base + "/api/v1" + path);
    for (const [k, v] of Object.entries(params)) if (v != null && v !== "") url.searchParams.set(k, String(v));
    for (let attempt = 0; ; attempt++) {
      const since = Date.now() - last;
      if (last && since < gapMs) await wait(gapMs - since);
      last = Date.now();
      let res, body;
      try {
        res = await doFetch(url, { headers: { Authorization: `Bearer ${secret}`, "X-Request-Timestamp": String(Math.floor(Date.now() / 1000)), "Content-Type": "application/json", Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
        body = JSON.parse(await res.text());
      } catch (e) {
        throw new ZhihuError("连不上知乎接口，或者返回的不是预期的格式。稍后再试。");
      }
      if (body && body.Code === 0) return body.Data || {};
      const code = body && body.Code;
      if (code === 30001 && attempt < 2) { await wait(gapMs + 400); continue; } // 每秒频控，等一下重试
      if (code === 20001 || res.status === 401 || res.status === 403) throw new ZhihuError("知乎接口鉴权失败：服务端的凭证无效或已过期。");
      if (code === 30002) throw new ZhihuError("知乎接口今天的额度用完了，明天再试。");
      if (code === 30001) throw new ZhihuError("知乎接口限流了，过几秒再试。");
      throw new ZhihuError(`知乎接口返回错误 ${code ?? ""}：${clean(body && body.Message, 120)}（HTTP ${res.status}）`);
    }
  }

  return {
    configured: !!secret,
    // 知乎搜索：返回按问题归并的候选题，以及搜到了几条、其中几篇是文章（文章不是题）
    async search(query) {
      const list = items(await call("/content/zhihu_search", { Query: query, Count: 10 }));
      return { questions: groupByQuestion(list), total: list.length, articles: list.filter(r => !questionIdOf(pick(r, "Url", "url"))).length };
    },
    // 问题推荐：只有题目和链接。每天额度少，只在搜索搜不到题时补一下
    async recommend(query, count = 6) {
      const list = items(await call("/user/question_recommendations", { Query: query, Count: count }));
      return list.map(r => { const id = questionIdOf(pick(r, "Url", "url")); return id && { question_id: id, title: title(pick(r, "Title", "title")), url: urlOf(id), ...(askedFromId(id) ? { asked: askedFromId(id) } : {}), answers_seen: 0, answer_excerpts: [], reader_comments: [] }; }).filter(q => q && q.title);
    },
    // 一道题下现有回答的摘要
    async answers(questionId, limit = 20) {
      const data = await call("/content/question_answers", { QuestionUrl: urlOf(questionId), Limit: limit });
      return items(data).map(a => clean(pick(a, "Summary", "ContentText", "summary"), 160)).filter(Boolean);
    },
  };
}
