// 决赛离线演示的预设内容。人物“林舟”和 outcomes/judge-sample 里的评委体验素材是同一个人：
// 公司、同事、事情、知乎提问、回答数和赞数都是虚构的，不含真实用户数据。
export const ME = { name: "林舟", avatar: "", key: "demo-linzhou" };

const Q = (n, title, asked, seen, votes, last, comments = [], excerpts = []) => {
  const id = "19000000000000000" + String(n).padStart(2, "0");
  return { question_id: id, title, url: `https://www.zhihu.com/question/${id}`, asked, answers_seen: seen, top_votes: votes, last_answer: last, answer_excerpts: excerpts, reader_comments: comments };
};
export const QS = {
  rag: Q(1, "用 RAG 做知识库问答，Demo 效果很好，为什么一上线就不行？", "2026-03-18", 12, 1860, "2026-11",
    ["老板看演示很满意，客服用了一周就不用了。", "到底该先换模型，还是先洗数据？"],
    ["先检查切块大小和召回数量，再考虑加一层重排模型。", "换一个更强的模型，大部分问题会自己消失。", "检索参数要按业务调，没有通用的值。"]),
  evals: Q(2, "大模型应用到底该怎么评测？没有标准答案的问题怎么打分？", "2026-05-02", 8, 920, "2026-10",
    ["每次改完都是自己试几下，心里没底。"], ["可以让另一个模型来打分。", "先定义清楚什么叫“答对”。"]),
  wrong: Q(3, "AI 客服答错了让公司赔了钱，该怎么防？", "2026-08-21", 6, 640, "2026-11",
    ["出了事才发现没人核对 AI 写的话。"], ["加人工审核。", "在提示词里写清楚不许乱承诺。"]),
  intern: Q(4, "带实习生，需求讲了好几遍对方还是做错，问题出在哪？", "2026-07-30", 7, 2100, "2026-12",
    ["我以为我讲清楚了。"], ["多沟通，多检查。"]),
  offer: Q(5, "毕业四年，手上有个做得不错的项目，拿到涨薪 35% 的 offer 该不该走？", "2026-09-12", 10, 5300, "2026-12",
    ["钱和方向到底哪个重要？"], ["趁年轻多跳几次。", "看你要的是什么。"]),
  japan: Q(6, "第一次带六十多岁的父母出国，去日本怎么安排才不累？", "2026-06-25", 9, 3400, "2026-11",
    ["我妈膝盖不好，最怕换酒店拖箱子。"], ["行程别排太满。", "订离车站近的酒店。"]),
  kansai: Q(7, "带老人去日本，东京和关西选哪个？", "2026-04-08", 5, 780, "2026-10", [], ["关西节奏慢一些。"]),
};
const TOTALS = { rag: 46, evals: 23, wrong: 14, intern: 61, offer: 132, japan: 57, kansai: 18 };

export function fakeZhihu() {
  const by = id => Object.entries(QS).find(([, q]) => q.question_id === id);
  return {
    configured: true,
    async search(query) {
      const hit = (...ks) => ({ total: ks.length, articles: 0, questions: ks.map(k => QS[k]) });
      if (/RAG|知识库|客服助手|问答/i.test(query)) return hit("rag", "evals");
      if (/评测|打分/.test(query)) return hit("evals", "rag");
      if (/答错|退款|赔/.test(query)) return hit("wrong");
      if (/实习生|需求|验收/.test(query)) return hit("intern");
      if (/offer|跳槽|转组/i.test(query)) return hit("offer");
      if (/父母|爸妈|日本|关西|老人/.test(query)) return hit("japan", "kansai");
      return { total: 0, articles: 0, questions: [] };
    },
    async recommend() { return []; },
    async answers(id) { const e = by(id); return { total: e ? TOTALS[e[0]] : null, answers: e ? e[1].answer_excerpts : [], ...(e ? { last: e[1].last_answer } : {}) }; },
    async recent() { return []; },
    async hot() { return []; },
    async userData() { return []; },
  };
}
export const QUERIES = ["RAG 知识库问答 上线效果差", "大模型应用 评测 怎么打分", "AI 客服 答错 退款 赔钱", "带实习生 需求 讲不清 验收", "拿到 offer 跳槽 还是 转组", "带父母 日本 关西 怎么安排"];
export const LOOKED = ["rag", "evals", "wrong", "intern", "offer", "japan"].map(k => QS[k].question_id);

const src = (ref, date, kind) => ({ ref, date, kind });
export const CARD = {
  tool: "ChatGPT",
  themes: [{ name: "客服助手", doing: "给售后客服做知识库问答助手，从第一版做到全员上线" }, { name: "带人和选择", doing: "带两个实习生；拿到外部 offer 后留下转组" }, { name: "带爸妈旅行", doing: "国庆带父母去关西 7 天" }],
  author: { domain: "后端开发", role: "售后技术组" },
  apps_read: ["Notion"],
  experiences: [
    { title: "给客服做知识库问答助手，能直接用的回答从 46% 做到 78%", theme: "客服助手", confidence: "有结果",
      points: ["你给 18 个客服做了一个知识库问答助手，第一版自己演示很好，抽 50 条真实提问却只有 23 条能直接用", "你没有先换模型，而是和客服一起做了 200 条评测题，再按产品线分开资料、下架旧政策、改成一问一块", "能直接用的从 46% 到 78%；换更大的模型只多 2 个点，成本是 3 倍，没换"],
      situation: "给 18 个客服做知识库问答助手，第一版演示很好，真实提问只有 46% 能直接用", change: "从靠感觉调，改成先做评测题再改",
      practice: "和客服一起做 200 条评测题；按产品线分开资料、下架旧政策、一问一块", outcome: "能直接用的从 46% 到 78%",
      sources: [src("和 ChatGPT 的对话：客服助手评测题怎么设计", "2026-07-13", "ChatGPT 对话"), src("文件：工作日志-2026下半年.docx", "2026-07-27", "文件"), src("Notion：客服助手半年复盘", "2026-11-23", "Notion")] },
    { title: "AI 答错退款规则以后，定了两条规矩", theme: "客服助手", confidence: "有结果",
      points: ["助手上线两周后，AI 的草稿告诉客户门锁“拆封 7 天无理由退”，实际装过就不能退，公司按承诺退了一把锁", "你定了两条规矩：涉及钱的问题只贴政策原文、不给结论；找到的资料对不上就显示转人工", "之后政策类问题没有再答错，转人工的比例从 18% 调到 11%"],
      situation: "AI 草稿答错退货规则，客服没核对直接发了，公司赔了一把锁", practice: "涉及钱的只贴政策原文；资料对不上就转人工；补了 30 条陷阱题", outcome: "政策类问题 0 答错，转人工从 18% 调到 11%",
      sources: [src("和 ChatGPT 的对话：退款答错以后怎么改规则", "2026-09-08", "ChatGPT 对话"), src("文件：工作日志-2026下半年.docx", "2026-09-08", "文件")] },
    { title: "带实习生：每个任务先写一页验收清单", theme: "带人和选择", confidence: "有结果",
      points: ["你带两个实习生，口头讲了十分钟需求，交上来的两份都不是你要的", "你改成每个任务先写一页验收清单：输入、输出、怎么算做完、哪些不用管，对方复述对了再动手", "实习结束时两个人都说这页清单最有用，你自己给组长交活前也开始先写一页"],
      situation: "口头讲需求，两个实习生交上来的都不对", practice: "每个任务先写一页验收清单，对方复述对了再动手", outcome: "返工少了，自己交活前也先写一页",
      sources: [src("文件：工作日志-2026下半年.docx", "2026-07-27", "文件")] },
    { title: "拿到涨薪 35% 的 offer，最后留下转组", theme: "带人和选择", confidence: "有结果",
      points: ["你拿到一家创业公司的 offer，底薪涨 35%，但手上有一个从零做起来、有数据的项目", "你列了一张五项的打分表，发现分差主要在“手上的项目能不能接着做”，于是没拿 offer 压价，直接找组长谈转去 AI 应用组", "转组成功，调薪 12%，项目跟着你走"],
      situation: "拿到涨薪 35% 的 offer，手上有个做起来的项目", practice: "列打分表看清自己要的是方向，直接找组长谈转组", outcome: "转组成功，调薪 12%，项目跟着走",
      sources: [src("和 ChatGPT 的对话：要不要接这个 offer", "2026-10-18", "ChatGPT 对话"), src("文件：随手记-2026下半年.md", "2026-11-09", "文件")] },
    { title: "带六十多岁的爸妈去关西 7 天，只住一家酒店", theme: "带爸妈旅行", confidence: "有结果",
      points: ["你第一次带 64 岁和 61 岁的爸妈出国，妈妈膝盖不好，上下楼梯慢", "你把 7 天都住在大阪同一家离车站 3 分钟的酒店，京都、奈良当天来回，每天只排一个景点，下午 3 点前回酒店", "第三天妈妈已经能自己下楼去便利店，全程没有拖着箱子换过酒店"],
      situation: "第一次带六十多岁的爸妈出国，妈妈膝盖不好", practice: "7 天只住一家离车站近的酒店，每天一个景点，下午回酒店休息", outcome: "爸妈全程不累，第三天就熟了周边",
      sources: [src("和 ChatGPT 的对话：关西 7 天怎么排", "2026-08-30", "ChatGPT 对话"), src("文件：带爸妈去日本-计划和复盘.pdf", "2026-10-12", "文件")] },
  ],
};

const m = (x, k, reader, fit, why_you, about, seen, first, more = {}) => ({ experience_id: x, question_id: QS[k].question_id, reader, fit, why_you, about, answers_seen: seen, answers_firsthand: first, ...more });
export const MATCHES = [
  m("x1", "rag", "同行", "直接回答", "你把能直接用的回答从 46% 做到 78%，每一步改动涨了多少都有记录。", "提问者用 RAG 给公司做了知识库问答，演示时效果很好，真实用户一用就答不准，想知道问题出在哪。", 12, 2,
    { related_question_ids: [QS.evals.question_id], covered: ["换更强的模型", "调切块大小和检索参数", "加一层重排模型"], avoid: "不用再讲检索参数怎么调，前排回答都讲过了。", angle: "你先做了 200 条评测题，换模型只多 2 个点、成本 3 倍，这个取舍别人没讲" }),
  m("x1", "evals", "同行", "回答一部分", "你和客服一起做过 200 条评测题，后来又补了 30 条陷阱题。", "做大模型应用的人，每次改完只能自己试几下，想要一套能反复用的评测办法。", 8, 1),
  m("x2", "wrong", "同行", "直接回答", "你真的遇到过 AI 答错退货规则、公司赔钱，之后定了两条规矩。", "提问者的公司刚上线 AI 客服，担心它乱承诺，想知道别人是怎么防的。", 6, 1),
  m("x3", "intern", "同行", "直接回答", "你试过口头讲需求失败，改成一页验收清单以后管用了。", "带新人的人反复讲需求，对方还是做错，想知道问题在自己还是在对方。", 7, 2),
  m("x4", "offer", "新人", "直接回答", "你拿到过涨薪 35% 的 offer，用打分表想清楚以后选了留下转组。", "工作四年的人拿到外面的 offer，手上的项目又舍不得，不知道怎么选。", 10, 3),
  m("x5", "japan", "新人", "直接回答", "你带膝盖不好的妈妈去了关西 7 天，只住一家酒店，全程没换过。", "第一次带六十多岁的父母出国的人，怕老人累，想知道行程怎么排。", 9, 3),
  m("x5", "kansai", "新人", "回答一部分", "你出发前用打分表比过东京和关西，最后选了关西。", "准备带老人去日本的人，在东京和关西之间拿不定主意。", 5, 1),
];

// 取细节：每部分 3 到 5 条，按讲给别人听的顺序。表格和原话是出处里原有的
export const F = {
  a1: "两天搭完第一版：把三条产品线的说明书、售后政策和历史工单按 500 字一块切开，放进向量库",
  a2: "我自己问了十几个问题，效果看着很好，给组长演示他也很满意",
  a3: "让 4 个客服试用一周后，我从工单里抽了 50 条真实提问，能直接用的只有 23 条",
  a4: "两个产品都有“复位”，步骤完全不同，AI 经常混在一起答；旧版政策没删；一个答案被切成两半",
  b1: "我没有接着调，先和客服主管一起从近三个月的工单里挑了 200 条问题，每条写上标准答案的要点",
  b2: "要点对就算对，不要求一字不差",
  b3: "之后每改一次都把 200 条全跑一遍，看分数，不再靠感觉",
  c1: "按产品线分开放资料：先判断客户问的是哪条产品线，再去那条线的资料里找",
  c2: "旧政策全部下架，每份政策带生效日期，只取最新的",
  c3: "常见问题本来就是一问一答，改成一个问题一块，不再按 500 字切",
  c4: "试过换更大的模型，只涨了 2 个点，调用成本是原来的 3 倍，没换",
  d1: "给全部 18 个客服上线后，首次回复平均用时从 4 分 10 秒降到 1 分 50 秒",
  d2: "AI 给的草稿有 62% 被客服直接发出或小改后发出",
};
export const QUOTE = "自己演示时觉得好，是因为我问的都是我知道答案的问题。教训：不能拿自己试几下当效果。";
export const DETAIL = {
  why_you: MATCHES[0].why_you, covered: MATCHES[0].covered, avoid: MATCHES[0].avoid, angle: MATCHES[0].angle,
  angles: [
    { heading: "第一版：演示很好，真实提问只有 46% 能用", experience_id: "x1", details: [F.a1, F.a2, F.a3, F.a4], ask: "客服试用那一周是怎么反馈的？",
      attachments: [{ what: "当时写下的教训", kind: "quote", detail: 2, where: "文件：工作日志-2026下半年.docx · 06-29", shows: "为什么自己演示时觉得好", text: QUOTE }] },
    { heading: "没有接着调，先做了 200 条评测题", experience_id: "x1", details: [F.b1, F.b2, F.b3], ask: "这 200 条是怎么挑的？" },
    { heading: "真正起作用的是整理资料，不是换模型", experience_id: "x1", details: [F.c1, F.c2, F.c3, F.c4], ask: "换模型那次是怎么决定不换的？",
      attachments: [{ what: "每一步改动涨了多少", kind: "table", detail: 4, where: "Notion：客服助手半年复盘 · 分数怎么涨的", shows: "每次改动后能直接用的比例",
        rows: [["改动", "能直接用"], ["第一版", "46%"], ["按产品线分开 + 旧政策下架", "71%"], ["一问一块", "78%"], ["换更大的模型", "80%（成本 ×3，没换）"]] }] },
    { heading: "上线以后", experience_id: "x1", details: [F.d1, F.d2], ask: "上线后有没有出过问题？" },
  ],
};
// 按评论补回来的细节（一条评论一份）
export const ASK_TEXT = "这 200 条评测题是怎么挑的，花了多少工夫";
export const ADDS = ids => ({ angles: [
  { request: ids[0], heading: DETAIL.angles[1].heading, details: ["这件事最费时间：花了我两周的晚上，客服那边也出了两个人帮忙标", "上线后出过一次答错退货规则，我又补了 30 条政策类的“陷阱题”，专门考它会不会乱给结论"] },
] });

export const GUESS = { personal: true, questions: [
  { kind: "answered", why: "和你回答过的「后端怎么入门大模型应用」相近", title: "后端程序员转做大模型应用，需要补哪些东西？", url: "https://www.zhihu.com/question/1900000000000000011", summary: "写了五年业务代码，想转去做 AI 应用，不知道该先学什么。" },
  { kind: "collected", why: "和你的收藏夹「带爸妈出门」相近", title: "带父母旅行，怎样安排才不会吵架？", url: "https://www.zhihu.com/question/1900000000000000012", summary: "" },
  { kind: "answered", why: "和你回答过的「向量库怎么选」相近", title: "做知识库问答，向量库之外还有哪些坑？", url: "https://www.zhihu.com/question/1900000000000000013", summary: "向量库选好了，效果还是不稳定，想听听做过的人怎么说。" },
  { kind: "hot", why: "", title: "如何看待越来越多公司用 AI 客服代替人工？", url: "https://www.zhihu.com/question/1900000000000000014", summary: "" },
] };

// 网页上显示的字数来自正文长度；正文在演示里不会被读出来，只占位
const long = (s, n) => s.repeat(Math.ceil(n / s.length)).slice(0, n);
export const FILES = [
  { name: "工作日志-2026下半年.docx", text: long("06-29 让 4 个客服试用一周。抽 50 条真实提问，能直接用的只有 23 条。07-13 决定先做一套评测题，再接着调。", 6600) },
  { name: "带爸妈去日本-计划和复盘.pdf", text: long("7 天只住大阪一家酒店，京都、奈良当天来回。每天只排一个主要景点，下午 3 点前回酒店休息。", 4200) },
  { name: "随手记-2026下半年.md", text: long("10-18 晚上列了张打分表。11-09 转组成功，回绝了创业公司的 offer。", 6000) },
];
