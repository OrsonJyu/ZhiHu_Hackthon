// 一次配对（一个令牌）对应的数据：经验卡、这次找到过的题、配好的题、选中的题、写作细节。
// 只依赖 get / put / deleteAll / getAlarm / setAlarm 这几个存储方法，测试时用内存实现代替。
import { askedFromId, urlOf } from "./zhihu.js";

export const TTL_MS = 24 * 60 * 60 * 1000;
// 在网页上授权接入一个应用（Notion、GitHub、飞书文档、flomo）：从点“连接”到授权回来，最多等这么久
export const AUTH_STATE_MS = 10 * 60 * 1000;
export const APPS = { flomo: "flomo", notion: "Notion", feishu: "飞书文档", gdrive: "Google Drive", github: "GitHub" };
// 作者自己的 AI：一次只连一个（D037）。每个 AI 有自己的连接器地址，服务端靠地址认是谁来的；/mcp/<令牌> 这个旧地址算 ChatGPT（Codex 和它是一家）
export const AIS = { chatgpt: "ChatGPT", workbuddy: "WorkBuddy", doubao: "豆包工作" }, DEFAULT_AI = "chatgpt";
// 上传的文件：只收 .md、.txt、.pdf、.docx 和 .pptx（后三种由网页读出文字再发来），一份最多留这么多字，一次配对最多几份。正文一份一个键，免得超过单个键的大小上限
export const FILE_CHARS = 30000, MAX_FILES = 10;
const FILE_NAME = /\.(md|markdown|txt|pdf|docx|pptx)$/i;
// 重置时留下的：接好的来源和登录，和经历、题无关
// 绑在这次配对上的知乎登录（OAuth Token）：没过期才算数
const zhihuToken = auth => auth && typeof auth.token === "string" && auth.expiresAt > Date.now() ? auth.token : null;
const KEEP = ["sources", "notionAccessToken", "notionPages", "githubAccessToken", "feishuAccessToken", "flomoAccessToken", "googleRefreshToken", "zhihuAuthorization", "files"];
// 只加不换：新一轮的经历和提问加在已有的前面，最多留这么多（超了先去掉最早的、没配上提问的）
export const MAX_EXPERIENCES = 24, MAX_MATCHES = 24;
// 出处的来源类型：决定回去取细节时用哪种办法
const SOURCE_KINDS = ["ChatGPT 对话", "Codex 会话", "Claude 对话", "WorkBuddy 任务", "豆包工作任务", "本机文件", "腾讯文档", "ima 笔记", "Notion", "Google Drive", "GitHub", "飞书文档", "flomo", "上传文件", "知乎回答", "其他"];
// 知乎“问题发现”的额度全站每天只有 100 次（问题推荐和回答摘要共用）：一轮整理里新取的推荐主题词、读回答的提问各有上限，取过的不再算。
// 按轮算，不按整次配对算：经历只加不换以后作者会接着整理第二轮、第三轮，按配对算的话后面几轮一个回答都读不了
export const SPEND_MAX = { rec: 4, ans: 6 };
// 这次配对里记多少个见过的提问。一轮找几次（问句、主题词、推荐、热榜）就能见到一百多个，记少了前面搜到的会被挤掉
export const MAX_SEEN = 200;
// 知新服务端的一轮记成“任务编号/第几家模型”：同一家里再交是接着加，换了一家从头跑时把上一家交的换掉
const family = round => String(round || "").split("/")[0];
const replaced = (o, round) => !!round && !!o.round && o.round !== round && family(o.round) === family(round);
// 侧重面的来源：提问本身问的、读者在评论里追问过的、作者的经历能补上的
const FACET_FROM = { "提问问的": "asked", "读者追问过": "reader", "你的经历能补的": "yours", asked: "asked", reader: "reader", yours: "yours" };
const CACHE_MS = 24 * 60 * 60 * 1000;
const LISTED_KINDS = ["gdrive", "github", "feishu"];

const PHASE_KEEP = { done: 2, half: 1, open: 0 };
const PHASES = { "有结果": "done", "做到一半": "half", "还在摸索": "open", done: "done", half: "half", open: "open" };
const READERS = { "同行": "peer", "服务对象": "client", "客户": "client", "新人": "newbie", "想入行的人": "newbie", peer: "peer", client: "client", newbie: "newbie" };

const str = (v, max) => {
  if (v == null) return "";
  const s = String(v).replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
};
// 细节是作者点一下就放进自己回答的话，要用“我”。模型偶尔照着经历的写法写成“你”（规则里写了也会漏），
// 这里兜底：引号外面的“你们”“你”换成“我们”“我”；引号里是别人说的话，不动。
// 不是在称呼作者的“你”也不动：“迷你”是一个词；“你我”“你追我赶”“你一言我一语”是“你、我”对着说的。
const QUOTES = { "“": "”", "「": "」", "『": "』", "‘": "’" };
export const mine = text => {
  const all = [...String(text || "")];
  let out = "", close = [];
  all.forEach((ch, i) => {
    if (close.length && ch === close[close.length - 1]) close.pop();
    else if (QUOTES[ch]) close.push(QUOTES[ch]);
    else if (ch === '"') close.push('"');
    // 往后看三个字，碰到标点、引号就停：“你说“我来””里的“你”照旧要换
    const other = all[i - 1] === "迷" || /^[\u4e00-\u9fff]*/.exec(all.slice(i + 1, i + 4).join(""))[0].includes("我");
    out += !close.length && ch === "你" && !other ? "我" : ch;
  });
  return out;
};
// 几句短话组成的列表：去掉空的和重复的
const lines = (v, max, len) => [...new Set((Array.isArray(v) ? v : []).map(x => str(x, len)).filter(Boolean))].slice(0, max);
// 这个提问下已有的回答：讲了哪几个方面、作者不必再写什么、作者的经历不一样在哪。都是 AI 看过回答摘要后写的短话
const existing = m => {
  const covered = lines(m && m.covered, 4, 30), avoid = str(m && m.avoid, 90), angle = str(m && m.angle, 90);
  return { ...(covered.length ? { covered } : {}), ...(avoid ? { avoid } : {}), ...(angle ? { angle } : {}) };
};
const FITS = { "直接回答": "full", "回答一部分": "part", full: "full", part: "part" };
const THREAD = /^[0-9a-f]{8}(?:-?[0-9a-f]{4}){3}-?[0-9a-f]{12}$/i;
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
    // 出处：除了标题和日期，还可以带来源类型、能直接定位的编号、两三个作者当时用过的原词，取细节时靠它们回得去
    const sources = (Array.isArray(e.sources) ? e.sources : []).slice(0, 5).map(s => {
      const kind = str(s && s.kind, 20), id = str(s && s.id, 200), clues = lines(s && s.clues, 3, 20);
      return { ref: str(s && s.ref, 80), date: str(s && s.date, 20), ...(SOURCE_KINDS.includes(kind) ? { kind } : {}), ...(id ? { id } : {}), ...(clues.length ? { clues } : {}) };
    }).filter(s => s.ref || s.date);
    const theme = str(e.theme, 24), want = str(e.id, 8);
    const replaces = [...new Set((Array.isArray(e.replaces) ? e.replaces : []).map(x => str(x, 8)).filter(x => /^x\d+$/.test(x)))].slice(0, 8);
    return {
      id: "x" + (i + 1), title, phase,
      // 列表里给作者看的：1 到 3 个要点（为什么值得讲、别人能拿走什么）。worth 是上一版的写法，旧卡里还有。下面几项是经过，配提问和取细节时用
      worth: str(e.worth, 90), points: lines(e.points, 3, 60),
      situation: str(e.situation, 400), change: str(e.change, 400), practice: str(e.practice, 400),
      rejected: str(e.rejected, 400), outcome: str(e.outcome, 400), sources,
      ...(theme ? { theme } : {}),
      // want：AI 说“这是在改写网页上已有的那一条”。只在合并时用，不存
      ...(/^x\d+$/.test(want) ? { want } : {}),
      // replaces：AI 说“这条取代了网页上已有的这几条”（讲的是同一件事，或者把几条碎的合成了一条）。只在合并时用，不存
      ...(replaces.length ? { replaces } : {}),
    };
  });
  // 盘点出的主题清单：只用来核对盘点得全不全（哪些主题没有交经历），不显示在网页上
  const seenTheme = new Set();
  const themes = (Array.isArray(input.themes) ? input.themes : []).map(t => ({ name: str(t && t.name, 24), doing: str(t && t.doing, 80) }))
    .filter(t => t.name && !seenTheme.has(t.name) && seenTheme.add(t.name)).slice(0, 12);
  const author = input.author && typeof input.author === "object" ? { domain: str(input.author.domain, 60), role: str(input.author.role, 60) } : null;
  const appNames = v => (Array.isArray(v) ? v : []).filter(x => typeof x === "string").map(x => str(x, 20)).filter(Boolean).slice(0, 6);
  const thread = str(input.thread_id, 40);
  return { experiences, ...(themes.length ? { themes } : {}), author, tool: str(input.tool, 40), ...(Object.hasOwn(AIS, input.ai) ? { ai: input.ai } : {}), apps_read: appNames(input.apps_read), apps_missing: appNames(input.apps_missing), ...(THREAD.test(thread) ? { thread } : {}) };
}

// 两个标题是不是同一件事：去掉标点后一样，或者相邻两个字的组合四分之三以上重合（多一个“把”字、换一个词这种）。
// 重新整理时同一件事沿用原来的编号，不重复出现。门槛定得高：宁可偶尔多出一条相近的，也不把两件事并成一件
const bare = t => String(t || "").replace(/[\s，。、：；:;,.!！?？“”"'（）()《》]/g, "");
const pairs = t => { const b = bare(t), out = new Set(); for (let i = 0; i < b.length - 1; i++) out.add(b.slice(i, i + 2)); return out; };
const overlap = (a, b) => {
  const x = pairs(a), y = pairs(b);
  if (x.size < 3 || y.size < 3) return 0;
  let both = 0;
  for (const p of x) if (y.has(p)) both++;
  return both / (x.size + y.size - both);
};
export function sameThing(a, b) {
  return bare(a) === bare(b) || overlap(a, b) >= 0.75;
}
// AI 带着已有经历的编号来“改写”：至少要和那一条沾边（有同一个出处，或者标题有一点重合）才认，不沾边的当成新经历加进去。
// 有的模型会给这次的新经历自己编 x1、x2…，照单全收的话，网页上原有的经历会被悄悄换成别的事，名下的提问也跟着错
const rewrites = (old, e) => bare(old.title) === bare(e.title) || overlap(old.title, e.title) >= 0.2
  || e.sources.some(x => x.ref && (old.sources || []).some(y => y.ref === x.ref));

// 这个提问的回答读过没有：对它调用过 get_question_answers，或者搜索结果里它带着 3 条以上的回答。
// 读过才收“现有回答缺什么”这几栏，没读过的直接不收，免得 AI 凭标题猜
export const readEnough = cached => !!cached && ((cached.answers_listed || 0) >= 1 || (cached.answers_seen || 0) >= 3);

// 读者原话：这道题下的评论，和回答的第一句。写作时放在作者的经历旁边，只能按编号选用
export function buildVoices(entry, answers) {
  const out = [];
  for (const c of (entry && entry.reader_comments) || []) out.push({ text: c, from: "这个提问下的评论" });
  for (const a of answers || (entry && entry.answer_excerpts) || []) {
    const first = (a.match(/^[^。！？!?]{10,80}[。！？!?]/) || [])[0];
    if (first && !out.some(v => v.text === first)) out.push({ text: first, from: "这个提问下的一条回答" });
  }
  return out.slice(0, 6).map((v, i) => ({ index: i + 1, ...v }));
}

// 返回 { matches, unread, answered }：unread 是没读过回答、所以没收“缺什么”那几栏的提问；answered 是作者已经答过、被去掉的提问
export function cleanMatches(input, card, seen, answeredIds = []) {
  const list = input && Array.isArray(input.matches) ? input.matches : null;
  if (!list || !list.length) throw new Invalid("matches 不能为空。没有对得上的提问时，直接告诉用户，不用提交。");
  const ids = new Set(card.experiences.map(e => e.id));
  const done = new Set(answeredIds);
  const used = new Set();
  const out = [], unread = [], answered = [];
  for (let [i, m] of list.slice(0, 12).entries()) {
    const where = `第 ${i + 1} 个提问`;
    const exp = str(m && m.experience_id, 8);
    if (!ids.has(exp)) throw new Invalid(`${where}的 experience_id 不对，可用的是：${[...ids].join("、")}。`);
    // 先按 question_id 找这次见过的提问；找不到再按链接里的编号找（用户点名的提问，AI 给的是链接）。
    // 没搜到过、但对它调用过 get_question_answers 的提问也算见过（那里没有题目，题目用 AI 给的）
    let qid = str(m.question_id, 30);
    const u = /^https:\/\/www\.zhihu\.com\/question\/(\d+)/.exec(str(m.url, 200));
    if (!(qid && seen[qid]) && u) qid = u[1];
    const cached = (qid && seen[qid]) || null;
    const title = (cached && cached.title) || str(m.title, 120);
    if (!qid || !title || (!cached && !u)) throw new Invalid(`${where}不是这次 find_zhihu_questions 找到的：要么用它返回的 question_id，要么同时给出知乎问题的 url（https://www.zhihu.com/question/…）和 title。`);
    if (used.has(qid)) continue;
    used.add(qid);
    // 作者已经答过的提问不推：答过的清单是服务端读他的知乎回答时记下的
    if (done.has(qid)) { answered.push(title); continue; }
    const why = str(m.why_you, 140);
    if (!why) throw new Invalid(`${where}缺少 why_you：用一句话写用户的哪段经历对得上。`);
    const about = str(m.about, 160), fit = FITS[str(m.fit, 10)];
    // “不猜”由代码把关：没读过这个提问的回答，“现有回答缺什么”“已有回答讲过什么”“你的不同”都不收
    const read = readEnough(cached);
    const claimed = !!(str(m.gap, 80) || lines(m.covered, 4, 30).length || str(m.avoid, 90) || str(m.angle, 90) || int(m.answers_firsthand, 60) != null);
    if (!read && claimed) unread.push(title);
    if (!read) m = { ...m, gap: "", covered: [], avoid: "", angle: "", answers_seen: null, answers_firsthand: null };
    const total = int(m.answers_seen, 60), first = int(m.answers_firsthand, 60);
    // 侧重面：这个提问的几面各配给哪条经历。最多涉及 3 条经历；说“读者追问过”要引得出这次见过的评论或回答里的原话，引不出就不记来源
    const said = cached ? [...(cached.reader_comments || []), ...(cached.answer_excerpts || [])].map(bare) : [];
    const facets = [], facetExps = new Set([exp]);
    for (const f of (Array.isArray(m.facets) ? m.facets : []).slice(0, 4)) {
      const side = str(f && f.side, 30), fexp = str(f && f.experience_id, 8);
      if (!side || !ids.has(fexp)) continue;
      if (!facetExps.has(fexp) && facetExps.size >= 3) continue;
      facetExps.add(fexp);
      const quote = str(f.quote, 120), probe = bare(quote).slice(0, 8);
      let from = FACET_FROM[str(f.from, 10)] || "";
      const quoted = from === "reader" && probe.length >= 4 && said.some(t => t.includes(probe));
      if (from === "reader" && !quoted) from = "";
      const fwhy = str(f.why, 100);
      facets.push({ side, experience: fexp, ...(fwhy ? { why: fwhy } : {}), ...(from ? { from } : {}), ...(quoted ? { quote } : {}) });
    }
    // 这个提问下读者的原话：找提问时就见过的评论和回答的第一句，写的时候放在提问旁边
    const voices = buildVoices(cached, null).slice(0, 4).map(v => ({ text: v.text, from: v.from }));
    out.push({
      id: qid, experience: exp, title, url: (cached && cached.url) || urlOf(qid),
      asked: (cached && cached.asked) || askedFromId(qid),
      reader: READERS[str(m.reader, 10)] || "peer",
      why, gap: str(m.gap, 80),
      ...(about ? { about } : {}), ...(fit ? { fit } : {}), ...(voices.length ? { voices } : {}), ...existing(m),
      ...(facets.length ? { facets } : {}),
      ...(cached && cached.answers_total ? { total: cached.answers_total } : {}),
      // 帮作者判断值不值得答：搜到的回答里最高的赞同数、最近一条回答是哪个月写的
      ...(cached && cached.top_votes ? { votes: cached.top_votes } : {}), ...(cached && cached.last_answer ? { last: cached.last_answer } : {}),
      ...(total && first != null && first <= total ? { dots: { n: total, k: first } } : {}),
      related: (Array.isArray(m.related_question_ids) ? m.related_question_ids : []).slice(0, 3)
        .map(r => seen[str(r, 30)]).filter(r => r && r.title && r.question_id !== qid).map(r => ({ title: r.title, url: r.url || urlOf(r.question_id) })),
    });
  }
  return { matches: out, unread, answered };
}

// 能放进回答的材料（网页上是跟在细节后面的胶囊）：名字（what，是概括）、出处（where）、说明了什么（shows），
// 再加上是哪一类（kind）、配的是第几条细节（detail）。
// 三类把内容带过来，内容是放入时用的完整一块，必须是出处里原有的：
// 表格带一张表（rows，最多 12 行 6 列，第一行是表头）、原文带出处那一段的原话（text，200 字以内）、网页带网址（url）。
// 表格和原文要写清出处在哪（where），作者点开预览时靠它核对；没写的不收内容。
// 图、代码、整份文档的内容不传过来，知新手上没有，只告诉作者有这么个东西、在哪。
const ATTACH_KINDS = new Set(["image", "table", "code", "link", "doc", "quote"]);
const webUrl = v => {
  const u = typeof v === "string" ? v.trim() : "";
  if (!u || u.length > 300 || !/^https?:\/\//i.test(u) || /[\s<>"]/.test(u)) return "";
  try { return new URL(u).hostname.includes(".") ? u : ""; } catch { return ""; }
};
const tableRows = v => {
  const rows = (Array.isArray(v) ? v : []).filter(Array.isArray).slice(0, 12);
  const cols = Math.min(6, rows.length ? rows[0].length : 0);
  if (rows.length < 2 || cols < 2) return null;
  return rows.map(r => Array.from({ length: cols }, (_, n) => str(r[n], 30)));
};
// 附件和它配的那条细节得说的是同一件事：有同一个数字、同一个英文词，或者两处以上相同的两个字。对不上的不挂在那条细节下面
const grams = t => { const out = new Set(), s = String(t || ""); for (const m of s.match(/\d+(?:\.\d+)?|[A-Za-z]{3,}/g) || []) out.add("#" + m.toLowerCase()); const zh = s.replace(/[^\u4e00-\u9fff]/g, " "); for (let i = 0; i + 1 < zh.length; i++) if (zh[i] !== " " && zh[i + 1] !== " ") out.add(zh.slice(i, i + 2)); return out; };
const related = (detail, text) => { const a = grams(detail), b = grams(text); let strong = 0, weak = 0; for (const g of a) if (b.has(g)) g[0] === "#" ? strong++ : weak++; return strong > 0 || weak >= 2; };
function cleanAttach(x, pos, details) {
  x = x || {};
  const kind = ATTACH_KINDS.has(x.kind) ? x.kind : "";
  const what = str(x.what, 40), where = str(x.where, 80), shows = str(x.shows, 60);
  const url = kind === "link" ? webUrl(x.url) : "";
  const rows = kind === "table" && where ? tableRows(x.rows) : null, text = kind === "quote" && where ? str(x.text, 200) : "";
  let at = Number.isInteger(x.detail) ? pos.get(x.detail - 1) : undefined;
  // 带了内容的才核对（没带内容的只是提示，照旧按 AI 说的摆）
  if (at != null && details && (rows || text) && !related(details[at], [what, shows, text, ...(rows || []).flat()].join(" "))) at = undefined;
  return { what, where, shows, ...(kind ? { kind } : {}), ...(at != null ? { at } : {}), ...(url ? { url } : {}), ...(rows ? { rows } : {}), ...(text ? { text } : {}) };
}
// pos：交来时的第几条细节落到了清理后的第几条（细节会去掉空的和重复的）。一部分最多 5 个，一条细节下面最多 3 个
const attachments = (a, pos = new Map(), details = null) => {
  const per = new Map();
  return (Array.isArray(a.attachments) ? a.attachments : []).map(x => cleanAttach(x, pos, details)).filter(x => x.what)
    .filter(x => { if (x.at == null) return true; const n = (per.get(x.at) || 0) + 1; per.set(x.at, n); return n <= 3; }).slice(0, 5);
};
const detailPos = (raw, details, len) => new Map((Array.isArray(raw) ? raw : []).map((d, n) => [n, details.indexOf(str(mine(d), len))]).filter(x => x[1] >= 0));
export const openAsk = a => a.status === "pending" || a.status === "running";

// 作者在回答页上已经写下的正文，跟评论一起存：补细节时给 AI 看整页。照页面顺序一节一项，一段最多 600 字，合起来最多 6000 字
function cleanPage(page) {
  let left = 6000;
  return (Array.isArray(page) ? page : []).slice(0, 12).map(b => ({
    heading: str(b && b.heading, 40),
    written: (Array.isArray(b && b.written) ? b.written : []).slice(0, 12).map(x => { const t = left > 0 ? str(x, Math.min(600, left)) : ""; left -= t.length; return t; }).filter(Boolean),
  })).filter(b => b.heading || b.written.length);
}

function syncAsks(old, list) {
  if (!Array.isArray(list)) throw new Invalid("请提供这个提问的评论列表。");
  // 网页有可能还没收到最新的快照。已取走的评论只认服务端记录，旧列表不能把它变回待处理。
  const kept = old.filter(a => a.status !== "pending");
  const ids = new Set();
  const next = [...kept];
  for (const a of list) {
    const id = a?.id;
    if (typeof id !== "string" || !/^[^\s\[\]]{1,64}$/u.test(id) || ids.has(id)) throw new Invalid("评论 id 不能为空、重复或超过 64 字。");
    ids.add(id);
    if (kept.some(k => k.id === id)) continue;
    if (next.length >= 8) throw new Invalid("每个提问最多 8 条评论。");
    if (!["detail", "section"].includes(a.kind)) throw new Invalid("请选择补细节或补一节。");
    if (typeof a.text !== "string" || !a.text.trim() || [...a.text].length > 200) throw new Invalid("每条评论请写 1–200 字。");
    const before = typeof a.before === "string" ? [...a.before].slice(0, 120).join("") : "";
    const at = old.find(k => k.id === id)?.at ?? Date.now();
    next.push({ id, kind: a.kind, text: a.text.trim(), section: str(a.section, 120), experience: str(a.experience, 8), before, status: "pending", at });
  }
  return next;
}

// 按评论编号分开处理。同一节可以有多条评论，不能沿用普通方面按小标题去重的规则。
function splitDetails(input, asks, by, at) {
  const base = [], adds = [];
  const open = new Map(asks.filter(openAsk).map(a => [a.id, a]));
  for (const a of Array.isArray(input?.angles) ? input.angles : []) {
    const title = String(a?.heading ?? "").trim();
    const prefix = /^\[ask:([^\]]+)\]/.exec(title);
    const id = a?.request || prefix?.[1];
    if (!id) { base.push(a); continue; }
    const comment = open.get(id);
    if (!comment || (prefix && prefix[1] !== id)) throw new Invalid("request 必须对应一条待处理的评论，不能重复或与小标题里的编号冲突。");
    open.delete(id);
    const heading = str(title.slice(prefix?.[0].length || 0), 24);
    const section = comment.kind === "section";
    if (section && !heading) throw new Invalid("补一整节时请在 heading 里写上小标题。");
    const details = lines((Array.isArray(a.details) ? a.details : []).map(mine), section ? 5 : 3, 160), ask = str(a.ask, 80);
    if (!details.length && !ask) throw new Invalid("找不到细节时，请用 ask 问作者一个具体问题。");
    adds.push({ id, ...(section ? { heading } : {}), details, attach: attachments(a, detailPos(a.details, details, 160), details), ...(ask ? { ask } : {}), by, at });
  }
  if (open.size && !adds.length) throw new Invalid("还有待处理的评论，请为每条评论带上 request。");
  return { base, adds };
}

export function cleanDetails(input, task) {
  const list = input && Array.isArray(input.angles) ? input.angles : null;
  // 回答分几部分从作者的经历出发定：只有一面值得写就只有一部分，不凑数
  if (!list || !list.length) throw new Invalid("angles 至少要有 1 个部分。");
  // 一部分可以来自这个提问挂着的经历，也可以来自同主题的其他经历（延伸过去取的“另一次”）
  const expIds = new Set([...(task.experiences || []), ...(task.related || [])].map(e => e.id));
  // 分成哪几个方面由 AI 按这个提问和这段经历定，顺序照它给的；同名的只留第一个
  const used = new Set();
  const out = [];
  for (const [i, a] of list.slice(0, 5).entries()) {
    const heading = str(a && a.heading, 24);
    if (!heading) throw new Invalid(`第 ${i + 1} 个方面缺少 heading。`);
    if (used.has(heading)) continue;
    used.add(heading);
    // 细节去掉空的、最多留 5 条；记下交来时的第几条落到了第几条，附件靠它找到自己配的那一条
    const kept = (Array.isArray(a.details) ? a.details : []).map((d, n) => [str(mine(d), 160), n]).filter(x => x[0]).slice(0, 5);
    const details = kept.map(x => x[0]), pos = new Map(kept.map((x, n) => [x[1], n]));
    const yours = str(mine(a.yours), 300) || details.join(" "), ask = str(a.ask, 80);
    if (!yours && !ask) throw new Invalid(`第 ${i + 1} 个方面要么给 details（用户自己的细节），要么给 ask（请用户补的一句话）。`);
    const v = (task.voices || []).find(x => x.index === Number(a.reader_voice));
    // 这一部分主要来自哪条经历；可以附上的东西（作者做出来的文档、表格、截图…）见 cleanAttach
    const exp = str(a.experience_id, 8);
    const attach = attachments(a, pos, details);
    out.push({ heading, yours, ...(details.length ? { details } : {}), ask, ...(v ? { voice: v.text, cite: v.from } : {}), ...(expIds.has(exp) ? { experience: exp } : {}), ...(attach.length ? { attach } : {}) });
  }
  return out;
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
  // 作者在网页上断开了自己的 AI（cut）之后不再记“已连上”，并把这一点告诉调用方，好让它拒绝工具调用
  // via：这次是从哪个 AI 的地址来的。不是网页上现在选的那个，就不记“已连上”，并告诉调用方现在连的是谁（other），好让它拒绝工具调用
  async hello(client, via = DEFAULT_AI) {
    const m = await this.meta(), ai = m.ai || DEFAULT_AI;
    if (via !== ai) return { other: ai };
    if (m.cut) return { cut: true };
    if (m.connected && (!client || m.client === client)) return;
    // known：这个 AI 在这次会话里连上过。换到别的 AI 再换回来时，地址还在它那边，不用等它再来敲一次门
    await this.bump({ connected: true, client: client || m.client, known: { ...(m.known || {}), [ai]: true } });
  }

  // 断开自己的 AI：连接器地址还在作者的 ChatGPT 里（我们删不掉），但从这一刻起经它读不到也写不进任何东西，直到作者在网页上重新连接
  async dropAgent() { await this.bump({ connected: false, client: "", cut: true }); }
  async allowAgent() { if ((await this.meta()).cut) await this.bump({ cut: false }); }
  // 选哪个 AI：一次只连一个。换一个就是断开原来的、等新的来连：原来那个 AI 的地址从这一刻起读不到也写不进；已有的经历、提问和细节都留着
  async chooseAgent(ai) {
    if (!Object.hasOwn(AIS, ai)) throw new Invalid("还不支持这个 AI。");
    const m = await this.meta();
    const was = m.ai || DEFAULT_AI;
    if (was === ai) { if (m.cut) await this.bump({ cut: false }); return; }
    const known = { ...(m.known || {}), ...(m.connected ? { [was]: true } : {}) };
    await this.bump({ ai, connected: !!known[ai], client: "", cut: false, known });
  }

  // AI 取规则时调用：记下开始时间，并把网页上现在真有什么告诉它，免得它凭上一轮的记忆以为已经提交过
  async start() {
    const [card, matches, sources, notion, files, zhihu] = await Promise.all(["card", "matches", "sources", "notionAccessToken", "files", "zhihuAuthorization"].map(k => this.s.get(k)));
    const now = Date.now(), m = await this.meta();
    // 记下上一轮，留着撤回：有的 AI（豆包工作）收到“用知新继续回答……”也先来取规则，紧接着才取写作任务，见 setVoices
    await this.s.put("undoStart", { for: now, started: m.started || null, log: (await this.s.get("log")) || [] });
    // 这张卡没记过时间（旧数据）：补成刚好早于这一轮，网页才认得出它是上一轮的
    await this.s.put("log", [{ s: "start", at: now }]); // 新一轮：步骤从头记
    await this.bump({ connected: true, started: now, ...(card && !m.cardAt ? { cardAt: now - 1 } : {}) });
    // have：网页上已有的经历（编号、标题、主题、第一条要点），告诉 AI 这次是接着加，要改写哪条就带上它的编号。
    // 带一条要点是为了让 AI 认得出“同一件事换了个标题”：服务端只按标题比，标题差得远就认不出
    const have = card ? card.experiences.map(e => {
      const point = (e.points && e.points[0]) || e.worth || "";
      return { id: e.id, title: e.title, ...(e.theme ? { theme: e.theme } : {}), ...(point ? { point } : {}) };
    }) : [];
    const [gdrive, github, feishu, flomo] = await Promise.all(["googleRefreshToken", "githubAccessToken", "feishuAccessToken", "flomoAccessToken"].map(k => this.s.get(k)));
    return { card: have.length, have, matches: matches ? matches.length : 0, sources: sources || [], notion: !!notion, gdrive: !!gdrive, github: !!github, feishu: !!feishu, flomo: !!flomo, files: (files || []).length, zhihu: !!zhihuToken(zhihu) };
  }

  // 作者的 AI（或知新）调过哪些工具：网页据此用一行小字说做到哪一步（读了几页资料、写下几条经历、搜了几次……）。只留最近 24 步
  async note(step, n) {
    const log = ((await this.s.get("log")) || []).concat({ s: String(step), at: Date.now(), ...(n && typeof n === "object" ? { n } : {}) }).slice(-24);
    await this.s.put("log", log);
    await this.bump();
  }

  async snapshot() {
    const [m, card, matches, pick, details, seen, sources, agent, notion, github, feishu, files, zhihu, log, google, flomo, asks] = await Promise.all(["meta", "card", "matches", "pick", "details", "seen", "sources", "agent", "notionAccessToken", "githubAccessToken", "feishuAccessToken", "files", "zhihuAuthorization", "log", "googleRefreshToken", "flomoAccessToken", "asks"].map(k => this.s.get(k)));
    // candidates：这次找到过几道候选题。有候选却迟迟没有 matches，说明 AI 找完了没发过来，网页据此提醒
    // started：AI 取过规则的时间。取了规则却没有经验卡，多半是它整理完在等作者确认
    // card_at：经验卡发来的时间。比 started 早，说明 AI 又开了新一轮，这张卡是上一轮的
    return { v: (m && m.v) || 0, started: (m && m.started) || null, card_at: (m && card && m.cardAt) || null, task: m && m.taskAt ? { id: m.taskFor, at: m.taskAt } : null, candidates: Object.keys(seen || {}).length, connected: !!(m && m.connected), cut: !!(m && m.cut), client: (m && m.client) || "", ai: (m && m.ai) || DEFAULT_AI, card: card ? { apps_read: [], apps_missing: [], ...card } : null, matches: matches || null, pick: pick || null, details: details || {}, asks: asks || {}, sources: sources || [], notion_connected: !!notion, google_connected: !!google, github_connected: !!github, feishu_connected: !!feishu, flomo_connected: !!flomo, files: files || [], zhihu_linked_at: zhihuToken(zhihu) ? zhihu.at || 0 : null, agent: agent ? { status: agent.status, kind: agent.kind, messages: agent.messages, at: agent.at || null, ...(agent.questionId ? { question: agent.questionId } : {}) } : null, log: log || [] };
  }

  // 授权接入一个应用：app 是 "notion"、"github"、"feishu" 或 "flomo"，令牌存在 <app>AccessToken。
  // extra 是换令牌时要用的东西（flomo 的客户端 id 和 PKCE 的 verifier），claimAuth 原样交回
  async beginAuth(app, state, extra = null) {
    await this.s.put(app + "Pending", { state, expires: Date.now() + AUTH_STATE_MS, claimed: false, ...(extra ? { extra } : {}) });
    await this.bump();
  }

  async claimAuth(app, state) {
    const pending = await this.s.get(app + "Pending");
    if (!pending || pending.state !== state || pending.claimed || pending.expires <= Date.now()) return false;
    await this.s.put(app + "Pending", { ...pending, claimed: true });
    return { extra: pending.extra || null };
  }

  // 断开一个应用：删掉令牌（Notion 还有列过的页面）。返回原来的令牌，好让调用方请对方作废它
  async dropAuth(app) {
    const token = await this.s.get(app + "AccessToken");
    await this.s.delete([app + "AccessToken", app + "Pending", ...(app === "notion" ? ["notionPages"] : ["listed:" + app])]);
    if (token) await this.bump();
    return token || null;
  }

  async finishAuth(app, state, accessToken) {
    const [pending, m] = await Promise.all([this.s.get(app + "Pending"), this.meta()]);
    if (!pending?.claimed || pending.state !== state || pending.expires <= Date.now() || m.created + TTL_MS <= Date.now()) return false;
    await this.s.put(app + "AccessToken", accessToken);
    await this.s.delete(app + "Pending");
    await this.bump();
    return true;
  }

  // Google Drive 的授权和 Notion 一样走一遍，只存刷新令牌
  async beginGoogle(state) {
    await this.s.put("googlePending", { state, expires: Date.now() + AUTH_STATE_MS, claimed: false });
    await this.bump();
  }

  async claimGoogle(state) {
    const pending = await this.s.get("googlePending");
    if (!pending || pending.state !== state || pending.claimed || pending.expires <= Date.now()) return false;
    await this.s.put("googlePending", { ...pending, claimed: true });
    return true;
  }

  async finishGoogle(state, refreshToken) {
    const [pending, m] = await Promise.all([this.s.get("googlePending"), this.meta()]);
    if (!pending?.claimed || pending.state !== state || pending.expires <= Date.now() || m.created + TTL_MS <= Date.now()) return false;
    await this.s.put("googleRefreshToken", refreshToken);
    await this.s.delete(["googlePending", "googleAccess"]);
    await this.bump();
    return true;
  }

  // 断开 Google Drive：返回原来的刷新令牌，好让调用方请 Google 作废它
  async dropGoogle() {
    const token = await this.s.get("googleRefreshToken");
    await this.s.delete(["googleRefreshToken", "googlePending", "googleAccess", "listed:gdrive"]);
    if (token) await this.bump();
    return token || null;
  }

  // 由受信任的知乎登录端绑定当前作者，公开网页路由不接收令牌。
  // 已经绑着另一个知乎账号、还没过期时不换：别人打开了作者发来的网页链接，不会把自己的知乎数据绑到作者的连接上
  async saveZhihuAuthorization(token, expiresAt, uid = "") {
    if (typeof token !== "string" || !token || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) return false;
    const m = await this.meta();
    if (m.created + TTL_MS <= Date.now()) return false;
    const old = await this.s.get("zhihuAuthorization");
    if (zhihuToken(old) && old.uid && uid && String(uid) !== old.uid) return false;
    // owner：这个会话第一次绑的知乎账号。之后只认它：登录过期了，别的账号也绑不上来
    if (m.owner && uid && String(uid) !== m.owner) return false;
    await this.s.put("zhihuAuthorization", { token, expiresAt, at: Date.now(), ...(uid ? { uid: String(uid) } : {}) });
    await this.bump(uid && !m.owner ? { owner: String(uid) } : {});
    return true;
  }

  // 作者在网页上传的文件。同名的换掉旧的。files 里只有名字和字数，正文在 file:<id>
  async putFile(input) {
    const name = String((input && input.name) || "").replace(/[\u0000-\u001f\\/]+/g, " ").trim().slice(-80);
    const text = input && typeof input.text === "string" ? input.text.replace(/\u0000/g, "").slice(0, FILE_CHARS) : "";
    if (!FILE_NAME.test(name)) throw new Invalid("只支持 .md、.txt、.pdf、.docx 和 .pptx 文件。");
    if (!text.trim()) throw new Invalid("文件是空的。");
    const list = (await this.s.get("files")) || [];
    const old = list.find(f => f.name === name);
    if (!old && list.length >= MAX_FILES) throw new Invalid(`最多放 ${MAX_FILES} 个文件，先移除一个。`);
    const id = old ? old.id : "f" + (Math.max(0, ...list.map(f => Number(f.id.slice(1)) || 0)) + 1);
    await this.s.put("file:" + id, text);
    const next = list.filter(f => f.id !== id).concat({ id, name, chars: text.length });
    await this.s.put("files", next);
    await this.bump();
    return next;
  }

  async dropFile(id) {
    const list = (await this.s.get("files")) || [];
    const next = list.filter(f => f.id !== id);
    if (next.length !== list.length) {
      await this.s.delete("file:" + id);
      await this.s.put("files", next);
      await this.bump();
    }
    return next;
  }

  async clearFiles() {
    const list = (await this.s.get("files")) || [];
    if (list.length) {
      for (const f of list) await this.s.delete("file:" + f.id);
      await this.s.put("files", []);
      await this.bump();
    }
    return [];
  }

  async readFile(id, max = FILE_CHARS) {
    const f = ((await this.s.get("files")) || []).find(x => x.id === id);
    if (!f) throw new Invalid("没有这个文件：用列表里返回的 id。");
    const text = (await this.s.get("file:" + id)) || "";
    return { name: f.name, text: text.slice(0, max), truncated: text.length > max };
  }

  // 读接入的来源时用。Notion、GitHub、飞书、Google 的令牌只在服务端的代码之间传，不进任何工具的返回，也不到网页
  async access() {
    const [notion, github, feishu, google, flomo, files, zhihu] = await Promise.all(["notionAccessToken", "githubAccessToken", "feishuAccessToken", "googleRefreshToken", "flomoAccessToken", "files", "zhihuAuthorization"].map(k => this.s.get(k)));
    return { notion: notion || null, github: github || null, feishu: feishu || null, google: google || null, flomo: flomo || null, files: files || [], zhihu: zhihuToken(zhihu) };
  }

  // Google Drive 的访问令牌一小时有效：作者自己的 AI 经连接器读 Drive 时一次调用换一个太慢，换到的存 50 分钟
  async driveAccess() {
    const hit = await this.s.get("googleAccess");
    return hit && hit.until > Date.now() ? hit.token : null;
  }
  async saveDriveAccess(token) {
    if (typeof token === "string" && token && await this.s.get("googleRefreshToken")) await this.s.put("googleAccess", { token, until: Date.now() + 50 * 60e3 });
  }

  // 记下列给作者的 AI 看过的 Google Drive 文件、GitHub 仓库、飞书文档（kind 是 gdrive、github、feishu）：之后只让它读这里面的，出处的标题也从这里取。
  // 按线索词搜到的加进来，不顶掉先前列的
  async noteListed(kind, items) {
    if (!LISTED_KINDS.includes(kind)) return;
    const now = (Array.isArray(items) ? items : []).map(x => ({ id: String(x.id), title: str(x.title, 160) })).filter(x => x.id), ids = new Set(now.map(x => x.id));
    await this.s.put("listed:" + kind, [...now, ...(await this.listed(kind)).filter(x => !ids.has(x.id))].slice(0, 60));
  }
  async listed(kind) { return (LISTED_KINDS.includes(kind) && await this.s.get("listed:" + kind)) || []; }

  // 记下列给作者的 AI 看过的 Notion 页面：之后只让它读这里面的。按线索词搜到的加进来，不顶掉最近的页面
  async notePages(pages) {
    const now = pages.map(p => ({ id: p.id, title: p.title })), ids = new Set(now.map(p => p.id));
    await this.s.put("notionPages", [...now, ...(await this.pages()).filter(p => !ids.has(p.id))].slice(0, 60));
  }
  async pages() { return (await this.s.get("notionPages")) || []; }

  // 只加不换：这次交的经历加在已有的前面，已有的留着，配好的提问、选中的提问和取过的细节也留着。
  // 同一件事（带了已有的编号，或者标题对得上）沿用原来的编号，新内容盖旧内容、没填的栏位留旧的；别的算新经历，编号接着往后排。
  // round 是知新服务端 agent 的一轮，写成“任务编号/第几家模型”：同一家里再交是接着加；换了模型服务这一轮从头跑，上一家交的、这次没再出现的去掉。
  // 返回值多带几项，不存：fresh 是这次交的经历的编号，updated 是其中改写了已有经历的，dropped 是被这次的经历取代、去掉的旧经历，
  // kept 是 AI 说取代了、但优先级高留着的旧经历，round_themes 是这次交的主题清单
  async putCard(input, connect = true, round = null) {
    const next = cleanCard(input);
    const [old, oldMatches, pick, oldDetails] = await Promise.all([this.card(), this.s.get("matches"), this.s.get("pick"), this.s.get("details")]);
    const before = old ? old.experiences : [], now = Date.now();
    let seq = Math.max((old && old.seq) || 0, ...before.map(e => Number(String(e.id).slice(1)) || 0));
    const taken = new Set(), updated = [];
    // 每条经历记下是谁整理的、在哪段对话里整理的：经历一批批加进来，回原对话取细节时各回各的
    // ai 是经哪个 AI 的地址交来的（知新自己整理的没有）：换了 AI 以后，取细节时据此知道这条是不是别的 AI 整理的
    const by = { ...(next.tool ? { tool: next.tool } : {}), ...(next.ai ? { ai: next.ai } : {}), ...(next.thread ? { thread: next.thread } : {}) };
    // 已有经历值不值得留，从高到低：作者选过或取过细节的提问用到的 > 配到提问的 > 有结果的 > 做到一半的 > 还在摸索的；同一档里留新的
    const matched = new Set((oldMatches || []).flatMap(x => [x.experience, ...(x.facets || []).map(f => f.experience)]));
    const used = new Set((oldMatches || []).filter(x => (pick && x.id === pick.id) || (oldDetails && oldDetails[x.id])).flatMap(x => [x.experience, ...(x.facets || []).map(f => f.experience)]));
    const keep = o => [used.has(o.id) ? 1 : 0, matched.has(o.id) ? 1 : 0, PHASE_KEEP[o.phase] || 0, o.at || 0];
    const less = (a, b) => { for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return a[k] < b[k]; return true; };
    const asked = new Set();
    const fresh = next.experiences.map(({ want, replaces, id, ...e }) => {
      for (const r of replaces || []) asked.add(r);
      const free = o => !taken.has(o.id);
      const hit = before.find(o => free(o) && o.id === want && rewrites(o, e)) || before.find(o => free(o) && sameThing(o.title, e.title));
      if (!hit) return { id: "x" + (++seq), ...e, ...by, at: now, ...(round ? { round } : {}) };
      taken.add(hit.id);
      updated.push(hit.id);
      const merged = { ...hit, ...e, ...by, id: hit.id, at: now };
      for (const k of ["worth", "situation", "change", "practice", "rejected", "outcome", "theme"]) if (!e[k] && hit[k]) merged[k] = hit[k];
      if (!e.points.length) merged.points = hit.points || [];
      const refs = new Set(e.sources.map(x => x.ref + "|" + x.date));
      merged.sources = [...e.sources, ...(hit.sources || []).filter(x => !refs.has(x.ref + "|" + x.date))].slice(0, 5);
      // 这一轮（同一个任务）里交的经历才记成这一轮的。改写的是以前几轮或作者自己的 AI 交的经历时，不改它是哪一轮的：
      // 不然这一家模型中途出错、换下一家从头跑时，它会被当成“上一家交的”连同名下的提问一起去掉
      if (!round) delete merged.round;
      else if (hit.round && family(hit.round) === family(round)) merged.round = round;
      return merged;
    });
    // 被这次的经历取代的旧经历（replaces）：重复的留优先级高的，和超过上限时用同一个 keep 比。
    // 作者选过或取过细节的、配到提问的（含只当侧重面用到的）旧经历比刚交来的新经历高，留着（kept）；同一档里新的赢，旧的被替换（dropped），
    // 它的出处并进取代它的那条，回头取细节还找得到。只认网页上已有、这次没被合并、又和新的那条沾边（同出处、标题有重合或同一主题）的编号：
    // AI 填错一个编号不至于删掉作者的经历（D033 只加不换）
    const dropped = [], kept = [];
    for (const o of before) {
      if (taken.has(o.id) || !asked.has(o.id)) continue;
      const heir = fresh.find((e, i) => (next.experiences[i].replaces || []).includes(o.id) && (rewrites(o, e) || (!!o.theme && o.theme === e.theme)));
      if (!heir) continue;
      if (!less(keep(o), keep(heir))) { kept.push(o.id); continue; }
      dropped.push(o.id);
      const refs = new Set(heir.sources.map(x => x.ref + "|" + x.date));
      heir.sources = [...heir.sources, ...(o.sources || []).filter(x => !refs.has(x.ref + "|" + x.date))].slice(0, 5);
    }
    let rest = before.filter(o => !taken.has(o.id) && !dropped.includes(o.id) && !replaced(o, round));
    // 超过上限：这次交的都留，以前的按上面的 keep 去，同一批里留 AI 排在前面的
    while (fresh.length + rest.length > MAX_EXPERIENCES && rest.length) {
      let i = 0;
      for (let j = 1; j < rest.length; j++) if (less(keep(rest[j]), keep(rest[i]))) i = j;
      rest.splice(i, 1);
    }
    const experiences = [...fresh, ...rest];
    const names = new Set((next.themes || []).map(t => t.name));
    const themes = [...(next.themes || []), ...((old && old.themes) || []).filter(t => !names.has(t.name))].slice(0, 24);
    const { themes: _, ...head } = next;
    const card = { ...head, experiences, ...(themes.length ? { themes } : {}), author: next.author || (old && old.author) || null, seq };
    await this.s.put("card", card);
    // 经历没了的，配给它的提问和侧重面跟着去掉
    if (oldMatches) {
      const ids = new Set(experiences.map(e => e.id));
      const kept = oldMatches.filter(x => ids.has(x.experience)).map(x => {
        if (!x.facets) return x;
        const facets = x.facets.filter(f => ids.has(f.experience)), { facets: _f, ...y } = x;
        return facets.length ? { ...y, facets } : y;
      });
      if (kept.length) await this.s.put("matches", kept); else await this.s.delete("matches");
      if (pick && !kept.some(x => x.id === pick.id)) await this.s.delete("pick");
    }
    await this.bump({ ...(connect ? { connected: true } : {}), cardAt: now });
    return { ...card, fresh: fresh.map(e => e.id), updated, dropped, kept, round_themes: next.themes || [] };
  }

  async card() { return (await this.s.get("card")) || null; }

  // 只加不换：这次配的提问加在已有的前面，同一个提问用新的盖旧的。round 同 putCard。
  // 返回 { matches（这次放上去的）, unread, answered, total（网页上现在一共几个） }
  async putMatches(input, round = null) {
    const card = await this.card();
    if (!card) throw new Invalid("还没有经验卡：先调用 submit_experience_card。");
    const [seen, done, old, pick, details] = await Promise.all(["seen", "answered", "matches", "pick", "details"].map(k => this.s.get(k)));
    const r = cleanMatches(input, card, seen || {}, done || []);
    const now = Date.now();
    // 同上：以前几轮配好的提问这一轮又交了一次，不改它是哪一轮的，换模型从头跑时留着
    const was = new Map((old || []).map(x => [x.id, x]));
    const roundOf = x => { const o = was.get(x.id); return !round ? null : o && !(o.round && family(o.round) === family(round)) ? o.round || null : round; };
    const fresh = r.matches.map(x => { const rd = roundOf(x); return { ...x, at: now, ...(rd ? { round: rd } : {}) }; });
    const ids = new Set(fresh.map(x => x.id));
    const rest = (old || []).filter(x => !ids.has(x.id) && !replaced(x, round));
    // 超过上限：从最早的去起，作者选中的、取过细节的留到最后
    const held = x => (pick && x.id === pick.id) || !!(details && details[x.id]);
    while (fresh.length + rest.length > MAX_MATCHES && rest.length) {
      let i = rest.length - 1;
      while (i >= 0 && held(rest[i])) i--;
      rest.splice(i >= 0 ? i : rest.length - 1, 1);
    }
    const all = [...fresh, ...rest];
    if (all.length) await this.s.put("matches", all); else await this.s.delete("matches");
    if (pick && !all.some(x => x.id === pick.id)) await this.s.delete("pick");
    // AI 开了新一轮、没有新经历要交、直接交了提问：网页还当那张卡是上一轮的，一直显示“正在整理”。这里把卡记成这一轮的
    const m = await this.meta();
    await this.bump(fresh.length && m.started && m.cardAt && m.started > m.cardAt ? { cardAt: now } : {});
    return { ...r, matches: fresh, total: all.length };
  }

  // 作者在知乎上已经答过的提问：读他的回答时记下，配提问时去掉。两条路（作者自己的 AI、知新）都走这里
  async noteAnswered(ids) {
    const all = [...new Set([...((await this.s.get("answered")) || []), ...(Array.isArray(ids) ? ids : []).map(String).filter(x => /^\d{5,25}$/.test(x))])].slice(-300);
    await this.s.put("answered", all);
  }

  // 知乎推荐和回答摘要每天额度少：同一个主题词、同一个提问，一天里只取一次
  async cached(key) {
    const hit = await this.s.get("cache:" + String(key).slice(0, 80));
    return hit && Date.now() - hit.at < CACHE_MS ? hit.v : null;
  }
  async cache(key, v) { await this.s.put("cache:" + String(key).slice(0, 80), { at: Date.now(), v }); }
  // 记一次新取的推荐（rec）或回答摘要（ans）；这一轮里用完了就返回 false。
  // round：知新服务端的一轮（任务编号/第几家模型）；作者自己的 AI 那条路不传，按它取规则的时间（meta.started）算一轮
  async spend(kind, round = null) {
    const key = String(round || (await this.meta()).started || "");
    const was = (await this.s.get("spent")) || {};
    const used = was.round === key ? was : { round: key };
    if (!(kind in SPEND_MAX) || (used[kind] || 0) >= SPEND_MAX[kind]) return false;
    await this.s.put("spent", { ...used, [kind]: (used[kind] || 0) + 1 });
    return true;
  }

  async setPick(questionId) {
    const matches = (await this.s.get("matches")) || [];
    const id = String(questionId || "");
    if (id && !matches.some(m => m.id === id)) throw new Invalid("这个提问不在配好的提问里。");
    if (id) await this.s.put("pick", { id, at: Date.now() }); else await this.s.delete("pick");
    await this.bump();
  }

  async setSources(list) {
    const sources = [...new Set(list.filter(id => typeof id === "string" && Object.hasOwn(APPS, id)))];
    await this.s.put("sources", sources);
    await this.bump();
  }

  async putAsks(qid, list, page) {
    const [matches, all = {}, pages = {}] = await Promise.all([this.s.get("matches"), this.s.get("asks"), this.s.get("pages")]);
    if (!matches?.some(m => m.id === qid)) throw new Invalid("这个提问不在配好的提问里。");
    all[qid] = syncAsks(all[qid] || [], list);
    await this.s.put("asks", all);
    // 网页没带 page（旧版网页）就不动已有的那份；带了就整份替换。评论都被取走以后网页带的是空的：还有没交回的评论就留着原来那份，重试时还用得上
    if (page !== undefined) { const p = cleanPage(page); if (p.length) pages[qid] = p; else if (!all[qid].some(openAsk)) delete pages[qid]; await this.s.put("pages", pages); }
    await this.bump();
    return all[qid];
  }

  async task(questionId, supplement = false) {
    const [card, matches, selected, meta] = await Promise.all([...["card", "matches", "pick"].map(k => this.s.get(k)), this.meta()]);
    if (!card) return { error: "还没有经验卡：请用户先说“用知新看看我最近的经历，能回答知乎上的哪些提问”。" };
    if (!matches || !matches.length) return { error: "还没有配好的提问：先完成 find_zhihu_questions 和 submit_topic_matches。" };
    const pick = supplement ? { id: questionId } : selected;
    if (!pick) return { error: "用户还没有在网页上选提问：请他先在「知新」网页上点“回答这个提问”。" };
    if (questionId && pick.id !== questionId) return { error: "选中的提问变了，请在网页重新选择。" };
    const m = matches.find(x => x.id === pick.id);
    if (!m) return { error: "选中的提问已经不在列表里，请用户在网页上重新选一个。" };
    const [seen, voices] = await Promise.all(["seen", "voices"].map(k => this.s.get(k)));
    const by = id => card.experiences.find(e => e.id === id);
    const main = by(m.experience);
    // experiences：这个提问用得上的几条经历（最对得上的在最前，后面是侧重面配到的）；related：同一个主题下的其他经历，取细节时可以延伸过去
    const ids = [...new Set([m.experience, ...(m.facets || []).map(f => f.experience)])].filter(by);
    const themes = new Set(ids.map(id => by(id).theme).filter(Boolean));
    const related = card.experiences.filter(e => !ids.includes(e.id) && e.theme && themes.has(e.theme)).slice(0, 4);
    return { match: m, experience: main, experiences: ids.map(by), related, seen: (seen || {})[m.id] || null, voices: (voices || {})[m.id] || null, ai: meta.ai || DEFAULT_AI };
  }

  // 只有取任务才改状态。重试时仍返回 running 的评论，避免退回普通写作任务。
  async takeTask(questionId, supplement = false) {
    const task = await this.task(questionId, supplement);
    if (task.error) return task;
    const qid = task.match.id;
    const all = (await this.s.get("asks")) || {};
    const asks = (all[qid] || []).filter(openAsk);
    if (!asks.length) return supplement ? { error: "这个提问没有待处理的评论。" } : task;
    const prior = (await this.s.get("details"))?.[qid];
    for (const a of asks) a.status = "running";
    await this.s.put("asks", all);
    await this.setVoices(qid);
    return { ...task, asks, written: (await this.s.get("pages"))?.[qid] || [], angles: prior?.angles || [], adds: prior?.adds || [] };
  }

  // 记下这次实时找到的提问，配的时候据此核对题目和链接；只留最近见到的 MAX_SEEN 个
  async noteSeen(questions) {
    const [was, matches] = await Promise.all([this.s.get("seen"), this.s.get("matches")]);
    const seen = was || {}, now = Date.now();
    for (const q of questions) {
      const old = seen[q.question_id] || {};
      // 同一个提问被见到几次：最高赞同、最近回答、搜到的回答数取几次里最大的；回答摘要和评论留多的那一份。
      // 后一次是推荐或热榜来的（只有题目）时，不把前一次搜到的回答和评论冲掉
      const top = Math.max(old.top_votes || 0, q.top_votes || 0), last = [old.last_answer, q.last_answer].filter(Boolean).sort().pop();
      const longer = k => ((old[k] || []).length > (q[k] || []).length ? old[k] : q[k]) || [];
      seen[q.question_id] = { ...old, ...q, answers_seen: Math.max(old.answers_seen || 0, q.answers_seen || 0), answer_excerpts: longer("answer_excerpts"), reader_comments: longer("reader_comments"), ...(top ? { top_votes: top } : {}), ...(last ? { last_answer: last } : {}), at: now };
    }
    // 超过上限：去掉最早见到的（按记下的时间，不按键的顺序：短编号的老提问在对象里总排在最前，按顺序去会先丢掉它们）；配好的提问留着
    const held = new Set((matches || []).map(m => m.id));
    const spare = Object.keys(seen).filter(id => !held.has(id)).sort((a, b) => (seen[a].at || 0) - (seen[b].at || 0));
    for (const id of spare.slice(0, Math.max(0, Object.keys(seen).length - MAX_SEEN))) delete seen[id];
    await this.s.put("seen", seen);
    await this.bump();
  }

  // 某道题现有回答的摘要（实时取得），只补到这次找到过的题上。more：后面还有没有更多回答（知乎不给总数）
  async noteAnswers(questionId, answers, total, last, more) {
    const seen = (await this.s.get("seen")) || {};
    // 没搜到过的提问（用户点名的、AI 直接拿编号查的）也记下读过它的回答，题目到配提问时由 AI 给
    if (!seen[questionId]) seen[questionId] = { question_id: questionId, url: urlOf(questionId), answers_seen: 0, reader_comments: [], at: Date.now() };
    const latest = [seen[questionId].last_answer, last].filter(Boolean).sort().pop();
    seen[questionId] = { ...seen[questionId], answer_excerpts: answers.slice(0, 8), answers_listed: answers.length, ...(total ? { answers_total: total } : {}), ...(more != null ? { answers_more: !!more } : {}), ...(latest ? { last_answer: latest } : {}) };
    await this.s.put("seen", seen);
  }

  // AI 取写作任务时调用：存下读者原话，并记下它开始取哪道题的细节，网页据此显示“在取细节”
  async setVoices(questionId, voices) {
    // 补充任务沿用上次的读者原话，只更新任务进度。
    if (voices) {
      const all = (await this.s.get("voices")) || {};
      all[questionId] = voices;
      await this.s.put("voices", all);
    }
    // 取了规则、没交经历也没交提问就来取写作任务：那次取规则是顺带的，不是新一轮整理。撤回到上一轮，网页才不会显示“正在整理”
    const [m, undo, log] = await Promise.all([this.meta(), this.s.get("undoStart"), this.s.get("log")]);
    const idle = m.started && undo && undo.for === m.started && undo.started && !((m.cardAt || 0) >= m.started) && !(log || []).some(x => x.at >= m.started && /^(card|find|answers|matches)$/.test(x.s));
    if (idle) {
      await this.s.put("log", [...(undo.log || []), ...(log || []).filter(x => x.at >= m.started && x.s !== "start")].slice(-24));
      await this.s.delete("undoStart");
    }
    await this.bump({ taskAt: Date.now(), taskFor: questionId, ...(idle ? { started: undo.started } : {}) });
  }

  async putDetails(input, questionId, supplement = false) {
    const task = await this.task(questionId, supplement);
    if (task.error) throw new Invalid(task.error);
    const qid = task.match.id, at = Date.now();
    const [all = {}, details = {}] = await Promise.all([this.s.get("asks"), this.s.get("details")]);
    const prior = details[qid] || { angles: [] };
    const { base, adds } = splitDetails(input, all[qid] || [], questionId ? "知新" : AIS[task.ai], at);
    if (supplement && !adds.length) throw new Invalid("补充时请为每条评论带上 request。");
    const angles = base.length || !adds.length ? cleanDetails({ angles: base }, task) : [];
    // 普通方面仍整份替换；只补评论时保留原来的小标题、细节和提问分析。
    const why = str(input?.why_you, 90);
    const next = angles.length ? { angles, ...existing(input), ...(why ? { why } : {}) } : prior;
    const combined = [...(prior.adds || []), ...adds];
    details[qid] = { ...next, ...(combined.length ? { adds: combined } : {}), at };
    const writes = [this.s.put("details", details)];
    if (adds.length) {
      all[qid] = all[qid].map(a => {
        const add = adds.find(x => x.id === a.id);
        return add ? { ...a, status: add.details.length ? "done" : "none" } : a;
      });
      writes.push(this.s.put("asks", all));
    }
    await Promise.all(writes);
    await this.bump();
    return { question: task.match, angles, adds };
  }

  // 重置只清经历和题。配对还在：作者的 AI 里存着这个地址，所以“已连上”要留着，不用重新加连接器；
  // 接好的 Notion、GitHub、飞书文档、传的文件、知乎登录也留着。留着这些私人材料时不重新计时：仍然是从第一次用起 24 小时后清掉
  async reset() {
    const [m, agent, ...kept] = await Promise.all([this.meta(), this.s.get("agent"), ...KEEP.map(k => this.s.get(k))]);
    if (["queued", "running"].includes(agent?.status)) throw new Invalid("知新还在处理，请稍后再清空。");
    const files = kept[KEEP.indexOf("files")] || [];
    const texts = await Promise.all(files.map(f => this.s.get("file:" + f.id)));
    await this.s.deleteAll();
    for (const [i, k] of KEEP.entries()) if (kept[i] != null) await this.s.put(k, kept[i]);
    for (const [i, f] of files.entries()) if (texts[i] != null) await this.s.put("file:" + f.id, texts[i]);
    const personal = kept.some((v, i) => v != null && KEEP[i] !== "sources");
    if (m.connected || m.cut || m.ai || kept.some(v => v != null)) await this.bump({ created: personal ? m.created : Date.now(), v: m.v, connected: m.connected, client: m.client, ...(m.ai ? { ai: m.ai } : {}), ...(m.known ? { known: m.known } : {}), ...(m.cut ? { cut: true } : {}), ...(m.owner ? { owner: m.owner } : {}) });
  }
}
