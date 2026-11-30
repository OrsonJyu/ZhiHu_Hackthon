// 在缓存的知乎问题里找题。数据由 scripts/build-corpus.py 生成，来自知乎开放接口的只读采集。
import corpus from "./corpus.json" with { type: "json" };

const EPOCH = 1292780000; // 知乎新编号的起点（秒）

export const collected = corpus.collected;

export function tokens(text) {
  const out = new Set();
  const s = String(text || "").toLowerCase();
  for (const w of s.match(/[a-z0-9][a-z0-9+#.]*/g) || []) if (w.length > 1) out.add(w);
  for (const run of s.match(/[一-鿿]+/g) || []) {
    for (let i = 0; i + 1 < run.length; i++) out.add(run.slice(i, i + 2));
  }
  return out;
}

let index = null;
function build() {
  const df = new Map();
  const docs = corpus.questions.map(q => {
    const w = new Map();
    const add = (text, weight) => { for (const t of tokens(text)) if ((w.get(t) || 0) < weight) w.set(t, weight); };
    add(q.title, 3);
    add((q.tags || []).join(" "), 2);
    add((q.answers || []).join(" ") + " " + (q.comments || []).join(" "), 1);
    for (const t of w.keys()) df.set(t, (df.get(t) || 0) + 1);
    return { q, w };
  });
  const n = docs.length;
  const idf = t => Math.log(1 + n / (df.get(t) || n));
  index = { docs, idf, byId: new Map(corpus.questions.map(q => [q.id, q])) };
}

export function byId(id) {
  if (!index) build();
  return index.byId.get(String(id)) || null;
}

export function askedFromId(id) {
  let n;
  try { n = BigInt(id); } catch (e) { return null; }
  if (n < 10n ** 15n) return null;
  const d = new Date((Number(n >> 22n) / 1000 + EPOCH) * 1000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export const urlOf = id => `https://www.zhihu.com/question/${id}`;

export function publicView(q) {
  return {
    question_id: q.id,
    title: q.title,
    url: urlOf(q.id),
    ...(q.asked ? { asked: q.asked } : {}),
    ...(q.seen ? { answers_seen: q.seen } : {}),
    ...(q.answers ? { answer_excerpts: q.answers } : {}),
    ...(q.comments ? { reader_comments: q.comments } : {}),
  };
}

export function search(query, limit = 5) {
  if (!index) build();
  const qt = [...tokens(query)];
  if (!qt.length) return [];
  const scored = [];
  for (const { q, w } of index.docs) {
    let score = 0, hits = 0, titleHits = 0;
    for (const t of qt) {
      const weight = w.get(t);
      if (!weight) continue;
      hits++;
      if (weight === 3) titleHits++;
      score += index.idf(t) * weight;
    }
    // 至少对上两个词，或者对上查询的三分之一，免得一个常见词就带出一堆不相干的题
    if (hits < Math.min(2, qt.length) || hits / qt.length < 0.3) continue;
    if (!titleHits && hits < 3) continue;
    scored.push([score / Math.sqrt(qt.length), q]);
  }
  scored.sort((a, b) => b[0] - a[0]);
  return scored.slice(0, limit).map(([, q]) => publicView(q));
}

// 读者原话：这道题下的评论和回答的第一句，写作时放在作者的经历旁边
export function voices(id) {
  const q = byId(id);
  if (!q) return [];
  const out = [];
  for (const c of q.comments || []) out.push({ text: c, from: "这道题下的评论" });
  for (const a of q.answers || []) {
    const first = (a.match(/^[^。！？!?]{10,80}[。！？!?]/) || [])[0];
    if (first) out.push({ text: first, from: "这道题下的一条回答" });
  }
  return out.slice(0, 6).map((v, i) => ({ index: i + 1, ...v }));
}
