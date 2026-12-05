// 猜你想答的两种找法。app.js 的 guess() 先读作者的知乎数据，再调这里。
//   model：模型先从作者的数据里归纳主题和读者问法 → 拿问法搜知乎 → 模型给搜到的提问打相关度、写理由 → 代码排序。
//   keywords：不用模型，直接拿回答和收藏的标题去搜（没配模型、模型出错、模型一个都没挑出来时用）。
// 排序：相关性（模型打 1 到 5 分，3 分及以上优先，2 分只补位，1 分不要）> 有人在看（在热榜上、最高赞同、最近半年有人答）
//   > 还有位置（搜到的回答少、最近一年没人答）。
// 关注数、浏览量开放接口不给；回答总数要用每天 100 次的“问题发现”额度，这里不查。
import { GUESS_THEME_RULES, GUESS_RANK_RULES } from "./guide.js";
import { ZhihuError } from "./zhihu.js";

export const GUESS_SIZE = 20;
const MAX_THEMES = 5, MAX_QUERIES = 8, MAX_CANDIDATES = 50, PER_SEED = 4, SEEDS = 5;
// 默认收藏夹的名字说明不了什么（线上空账号实测会搜出“收藏夹在哪”）
export const DEFAULT_FAVLIST = /^(默认收藏夹|默认收藏|我的收藏|默认|收藏|收藏夹)$/;
const TYPE = { article: "文章", pin: "想法", question: "提过的问题", zvideo: "视频" };

const obj = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const THEME_SCHEMA = obj({ themes: { type: "array", items: obj({ name: { type: "string" }, weight: { type: "integer" }, basis: { type: "string" }, queries: { type: "array", items: { type: "string" } } }) } });
const RANK_SCHEMA = obj({ picks: { type: "array", items: obj({ id: { type: "string" }, theme: { type: "string" }, relevance: { type: "integer" }, why: { type: "string" } }) } });

const clip = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
const within = (month, days) => !!month && Date.parse(month + "-01T00:00:00Z") > Date.now() - days * 864e5;

// 给模型看的作者数据：一条一行，标出来源，按分量排（回答、作品、收藏夹、收藏），同一个标题只留一次
export function profileItems(data) {
  const out = [], seen = new Set();
  const add = (src, title, extra = {}) => {
    const t = clip(title, 60);
    if (!t || seen.has(t)) return;
    seen.add(t);
    out.push({ src, title: t, ...extra });
  };
  for (const r of [...data.top, ...data.contents]) add("回答", r.title, { ...(r.likes !== undefined ? { likes: r.likes } : {}), ...(r.summary ? { summary: clip(r.summary, 60) } : {}) });
  for (const r of data.works) add(TYPE[r.type] || "作品", r.title, r.summary ? { summary: clip(r.summary, 60) } : {});
  for (const f of data.favlists) {
    const named = !DEFAULT_FAVLIST.test(f.title), recent = f.recent || [];
    for (const t of recent) add(named ? `收藏夹「${f.title}」` : "收藏", t);
    if (named && !recent.length) add("收藏夹名", f.title);
  }
  for (const r of data.collections) add("收藏", r.title);
  return out;
}

/** 模型的找法。返回 { personal, themes, searchError? }；模型出错时抛 ModelError，由调用方退回关键词 */
export async function modelGuess({ data, brain, zhihu, seen, hot, soft }) {
  const items = profileItems(data);
  if (!items.length) return { personal: [], themes: [] };
  const { themes = [] } = await brain.json("zhihu_author_themes", GUESS_THEME_RULES, { items }, THEME_SCHEMA);
  const ok = (Array.isArray(themes) ? themes : []).filter(t => t && clip(t.name, 12) && Array.isArray(t.queries))
    .map(t => ({ name: clip(t.name, 12), basis: clip(t.basis, 30), weight: Math.min(3, Math.max(1, Math.round(Number(t.weight)) || 1)), queries: t.queries.map(q => clip(q, 60)).filter(Boolean) }))
    .sort((a, b) => b.weight - a.weight).slice(0, MAX_THEMES);
  if (!ok.length) return { personal: [], themes: [] };

  // 问法轮流取：每个主题先出第一句，再出第二句、第三句，一共最多 8 句
  const queries = [];
  for (let i = 0; i < 3; i++) for (const t of ok) if (t.queries[i] && queries.length < MAX_QUERIES && !queries.includes(t.queries[i])) queries.push(t.queries[i]);
  const pool = new Map();
  let searchError;
  for (const q of queries) {
    const r = await soft(() => zhihu.search(q));
    if (r instanceof ZhihuError) { searchError = r.message; continue; }
    for (const c of r.questions) if (!seen.has(c.question_id) && !pool.has(c.question_id) && pool.size < MAX_CANDIDATES) pool.set(c.question_id, c);
  }
  if (!pool.size) return { personal: [], themes: ok, searchError };

  const candidates = [...pool.values()].map(c => ({ id: c.question_id, title: c.title, answers: (c.answer_excerpts || []).slice(0, 2).map(x => clip(x, 60)) }));
  const { picks = [] } = await brain.json("zhihu_question_picks", GUESS_RANK_RULES, { themes: ok.map(({ name, basis }) => ({ name, basis })), candidates }, RANK_SCHEMA);

  const hotTitles = new Set((hot || []).map(h => h.title)), themeOf = new Map(ok.map(t => [t.name, t])), used = new Set(), scored = [];
  for (const p of Array.isArray(picks) ? picks : []) {
    const c = pool.get(String(p && p.id)), rel = Math.min(5, Math.round(Number(p && p.relevance)));
    if (!c || used.has(c.question_id) || !(rel >= 2)) continue;
    used.add(c.question_id);
    const votes = c.top_votes || 0, t = themeOf.get(clip(p.theme, 12));
    scored.push({
      c, rel, why: clip(p.why, 30) || (t && t.basis) || "", weight: t ? t.weight : 1,
      attention: (hotTitles.has(c.title) ? 3 : 0) + (votes >= 1000 ? 2 : votes >= 100 ? 1 : 0) + (within(c.last_answer, 183) ? 1 : 0),
      room: ((c.answers_seen || 0) <= 3 ? 1 : 0) + (c.last_answer && !within(c.last_answer, 365) ? 1 : 0),
    });
  }
  scored.sort((a, b) => b.rel - a.rel || b.attention - a.attention || b.room - a.room);
  return {
    // 图标沿用两种：主题有回答撑着的用“答过”，其余用“收藏过”
    personal: scored.slice(0, GUESS_SIZE).map(s => ({ title: s.c.title, url: s.c.url, kind: s.weight >= 3 ? "answered" : "collected", why: s.why })),
    themes: ok, ...(searchError ? { searchError } : {}),
  };
}

/** 关键词的找法：拿回答和收藏的标题直接去搜。返回 { personal, searchError? } */
export async function keywordGuess({ data, zhihu, seen, soft }) {
  // 搜索词：先回答，后收藏。回答按“点赞最多的、最近的”交替取；收藏按“单条收藏、收藏夹里收的”交替取。
  // 收藏夹里没内容时：自己起名的用名字去搜；默认收藏夹跳过
  const answered = [], collected = [];
  const push = (list, kind, seed, why) => { if (seed && ![...answered, ...collected].some(x => x[1] === seed)) list.push([kind, seed, why]); };
  for (let i = 0; i < Math.max(data.top.length, data.contents.length); i++) {
    if (data.top[i]) push(answered, "answered", data.top[i].title, i === 0 ? "和你最受欢迎的回答相近" : "和你赞同多的回答相近");
    if (data.contents[i]) push(answered, "answered", data.contents[i].title, "你回答过相近的提问");
  }
  const fromFolders = data.favlists.flatMap(f => {
    const plain = DEFAULT_FAVLIST.test(f.title), why = plain ? "你收藏过相近的内容" : `和你的收藏夹「${f.title}」相近`;
    return f.recent && f.recent.length ? f.recent.map(t => [t, why]) : plain ? [] : [[f.title, why]];
  });
  for (let i = 0; i < Math.max(data.collections.length, fromFolders.length); i++) {
    if (data.collections[i]) push(collected, "collected", data.collections[i].title, "你收藏过相近的内容");
    if (fromFolders[i]) push(collected, "collected", ...fromFolders[i]);
  }
  // 一共最多 5 个词：回答至少占 3 个（有的话），收藏不够时回答多占
  const nAnswered = Math.max(3, SEEDS - collected.length);
  const seeds = [...answered.slice(0, nAnswered), ...collected].slice(0, SEEDS);
  const found = [];
  let searchError;
  for (const [kind, seed, why] of seeds) {
    const r = await soft(() => zhihu.search(seed.slice(0, 40)));
    if (r instanceof ZhihuError) { searchError = r.message; found.push([]); continue; }
    const here = r.questions.filter(q => !seen.has(q.question_id)).slice(0, PER_SEED);
    here.forEach(q => seen.add(q.question_id));
    found.push(here.map(q => ({ title: q.title, url: q.url, kind, why })));
  }
  // 排序：回答找到的全在收藏找到的前面；同一类里几个词轮流出，免得前几个全是同一件事
  const rotate = lists => { const out = []; for (let i = 0; lists.some(l => l[i]); i++) lists.forEach(l => l[i] && out.push(l[i])); return out; };
  const personal = ["answered", "collected"].flatMap(kind => rotate(found.filter((l, i) => seeds[i][0] === kind)));
  return { personal, ...(searchError ? { searchError } : {}) };
}
