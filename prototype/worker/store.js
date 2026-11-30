// 一次配对（一个令牌）对应的数据：经验卡、配好的题、选中的题、写作细节。
// 只依赖 get / put / deleteAll / getAlarm / setAlarm 这几个存储方法，测试时用内存实现代替。
import { byId, askedFromId, urlOf, voices } from "./search.js";

export const TTL_MS = 24 * 60 * 60 * 1000;

const PHASES = { "有结果": "done", "做到一半": "half", "还在摸索": "open", done: "done", half: "half", open: "open" };
const READERS = { "同行": "peer", "服务对象": "client", "客户": "client", "新人": "newbie", "想入行的人": "newbie", peer: "peer", client: "client", newbie: "newbie" };

const str = (v, max) => {
  if (v == null) return "";
  const s = String(v).replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
};
const int = (v, max) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : null; };

export class Invalid extends Error {}

export function cleanCard(input) {
  const list = input && Array.isArray(input.experiences) ? input.experiences : null;
  if (!list || !list.length) throw new Invalid("experiences 不能为空：至少要有一条经验。");
  if (list.length > 12) throw new Invalid("一次最多 12 条经验，请挑最值得写的。");
  const experiences = list.map((e, i) => {
    const title = str(e && e.title, 80);
    if (!title) throw new Invalid(`第 ${i + 1} 条经验缺少 title。`);
    const phase = PHASES[str(e.confidence, 10)] || "open";
    const sources = (Array.isArray(e.sources) ? e.sources : []).slice(0, 5)
      .map(s => ({ ref: str(s && s.ref, 80), date: str(s && s.date, 20) })).filter(s => s.ref || s.date);
    return {
      id: "x" + (i + 1), title, phase,
      situation: str(e.situation, 400), change: str(e.change, 400), practice: str(e.practice, 400),
      rejected: str(e.rejected, 400), outcome: str(e.outcome, 400), sources,
    };
  });
  const author = input.author && typeof input.author === "object" ? { domain: str(input.author.domain, 60), role: str(input.author.role, 60) } : null;
  return { experiences, author, tool: str(input.tool, 40) };
}

export function cleanMatches(input, card) {
  const list = input && Array.isArray(input.matches) ? input.matches : null;
  if (!list || !list.length) throw new Invalid("matches 不能为空。没有对得上的题时，直接告诉用户，不用提交。");
  const ids = new Set(card.experiences.map(e => e.id));
  const seen = new Set();
  const out = [];
  for (const [i, m] of list.slice(0, 12).entries()) {
    const where = `第 ${i + 1} 道题`;
    const exp = str(m && m.experience_id, 8);
    if (!ids.has(exp)) throw new Invalid(`${where}的 experience_id 不对，可用的是：${[...ids].join("、")}。`);
    let qid = str(m.question_id, 30), title, cached = null;
    if (qid) cached = byId(qid);
    if (cached) title = cached.title;
    else {
      const u = /^https:\/\/www\.zhihu\.com\/question\/(\d+)/.exec(str(m.url, 200));
      title = str(m.title, 120);
      if (!u || !title) throw new Invalid(`${where}不在缓存里：要么用 find_zhihu_questions 返回的 question_id，要么同时给出知乎问题的 url（https://www.zhihu.com/question/…）和 title。`);
      qid = u[1];
    }
    if (seen.has(qid)) continue;
    seen.add(qid);
    const why = str(m.why_you, 140);
    if (!why) throw new Invalid(`${where}缺少 why_you：用一句话写用户的哪段经历对得上。`);
    const total = int(m.answers_seen, 60), first = int(m.answers_firsthand, 60);
    out.push({
      id: qid, experience: exp, title, url: urlOf(qid),
      asked: (cached && cached.asked) || askedFromId(qid),
      reader: READERS[str(m.reader, 10)] || "peer",
      why, gap: str(m.gap, 80),
      ...(total && first != null && first <= total ? { dots: { n: total, k: first } } : {}),
      related: (Array.isArray(m.related_question_ids) ? m.related_question_ids : []).slice(0, 3)
        .map(r => byId(str(r, 30))).filter(Boolean).filter(r => r.id !== qid).map(r => ({ title: r.title, url: urlOf(r.id) })),
    });
  }
  return out;
}

export function cleanDetails(input, task) {
  const list = input && Array.isArray(input.angles) ? input.angles : null;
  if (!list || list.length < 2) throw new Invalid("angles 至少要有 2 个写作角度。");
  return list.slice(0, 6).map((a, i) => {
    const heading = str(a && a.heading, 40);
    if (!heading) throw new Invalid(`第 ${i + 1} 个角度缺少 heading。`);
    const yours = str(a.yours, 300), ask = str(a.ask, 80);
    if (!yours && !ask) throw new Invalid(`第 ${i + 1} 个角度要么给 yours（用户自己的细节），要么给 ask（请用户补的一句话）。`);
    const v = task.voices.find(x => x.index === Number(a.reader_voice));
    return { heading, yours, ask, ...(v ? { voice: v.text, cite: v.from } : {}) };
  });
}

export class SessionStore {
  constructor(storage) { this.s = storage; }

  async meta() { return (await this.s.get("meta")) || { created: Date.now(), v: 0, connected: false, client: "" }; }
  async bump(patch = {}) {
    const m = { ...(await this.meta()), ...patch };
    m.v++;
    await this.s.put("meta", m);
    if (this.s.getAlarm && !(await this.s.getAlarm())) await this.s.setAlarm(m.created + TTL_MS);
    return m;
  }

  // 客户端握手或列工具时调用：网页据此显示“已连上”
  async hello(client) {
    const m = await this.meta();
    if (m.connected && (!client || m.client === client)) return;
    await this.bump({ connected: true, client: client || m.client });
  }

  async snapshot() {
    const [m, card, matches, pick, details] = await Promise.all(["meta", "card", "matches", "pick", "details"].map(k => this.s.get(k)));
    return { v: (m && m.v) || 0, connected: !!(m && m.connected), client: (m && m.client) || "", card: card || null, matches: matches || null, pick: pick || null, details: details || {} };
  }

  async putCard(input) {
    const card = cleanCard(input);
    await this.s.put("card", card);
    await this.s.delete(["matches", "pick", "details"]);
    await this.bump({ connected: true });
    return card;
  }

  async card() { return (await this.s.get("card")) || null; }

  async putMatches(input) {
    const card = await this.card();
    if (!card) throw new Invalid("还没有经验卡：先调用 submit_experience_card。");
    const matches = cleanMatches(input, card);
    await this.s.put("matches", matches);
    await this.bump();
    return matches;
  }

  async setPick(questionId) {
    const matches = (await this.s.get("matches")) || [];
    const id = String(questionId || "");
    if (id && !matches.some(m => m.id === id)) throw new Invalid("这道题不在配好的题里。");
    if (id) await this.s.put("pick", { id, at: Date.now() }); else await this.s.delete("pick");
    await this.bump();
  }

  async task() {
    const [card, matches, pick] = await Promise.all(["card", "matches", "pick"].map(k => this.s.get(k)));
    if (!card) return { error: "还没有经验卡：请用户先说“看看我最近的经验，能在知乎答什么题”。" };
    if (!matches || !matches.length) return { error: "还没有配好的题：先完成 find_zhihu_questions 和 submit_topic_matches。" };
    if (!pick) return { error: "用户还没有在网页上选题：请他先在「经验选题」网页上点“写这道”。" };
    const m = matches.find(x => x.id === pick.id);
    if (!m) return { error: "选中的题已经不在列表里，请用户在网页上重新选一道。" };
    return { match: m, experience: card.experiences.find(e => e.id === m.experience), voices: voices(m.id) };
  }

  async putDetails(input) {
    const task = await this.task();
    if (task.error) throw new Invalid(task.error);
    const angles = cleanDetails(input, task);
    const details = (await this.s.get("details")) || {};
    details[task.match.id] = { angles, at: Date.now() };
    await this.s.put("details", details);
    await this.bump();
    return { question: task.match, angles };
  }

  async reset() { await this.s.deleteAll(); }
}
