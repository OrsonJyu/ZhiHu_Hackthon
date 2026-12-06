// 知新网页还原到 Figma 的截图配置（web-to-figma skill 用，见 prototype/README.md 的“同步到 Figma”）。
// 页面用仓库里的 prototype/index.html；接口全部返回虚构的示例数据，不用任何真实账号。
import fs from "node:fs";

const PAGE = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const HOST = "zhihu.tanghao.space";
const NOW = Date.now();

const ME = { configured: true, user: { name: "林知远", avatar: "" } };

const GUESS = { personal: true, questions: [
  { kind: "answered", why: "和你回答过的「远程团队怎么开周会」相近", title: "小团队的周会越开越长，怎样改才能真正省时间？", url: "https://www.zhihu.com/question/600000000101", summary: "十来个人的团队，周会从半小时拖到一个半小时，大家轮流念进度，想知道别人是怎么改的。" },
  { kind: "collected", why: "和你的收藏夹「旅行」相近", title: "带父母自驾，一天开多久比较合适？", url: "https://www.zhihu.com/question/600000000102", summary: "第一次带六十多岁的父母自驾，怕他们累，又想多看几个地方。" },
  { kind: "answered", why: "和你回答过的「产品经理怎么写周报」相近", title: "写周报到底有没有用？", url: "https://www.zhihu.com/question/600000000103", summary: "公司要求每周写周报，但好像没人看，想知道周报怎么写才有价值。" },
  { kind: "collected", why: "和你收藏的「用户访谈怎么做」相近", title: "用户反馈太多太杂，怎么快速找出最该做的需求？", url: "https://www.zhihu.com/question/600000000104", summary: "" },
  { kind: "answered", why: "和你回答过的「异步协作工具」相近", title: "异步沟通适合什么样的团队？", url: "https://www.zhihu.com/question/600000000105", summary: "看到很多远程团队推崇异步沟通，但我们是坐在一起办公的小团队，适合吗？" },
  { kind: "hot", why: "", title: "如何看待越来越多公司取消固定周会？", url: "https://www.zhihu.com/question/600000000106", summary: "" },
] };

const CARD = { tool: "ChatGPT", apps_read: [], apps_missing: [], experiences: [
  { id: "x1", title: "把周会改成异步周报，会议从一小时缩到二十分钟", phase: "done", worth: "十来人的小团队也能做到，不用换新工具",
    points: ["先停掉口头轮流汇报，改成会前在共享文档里写三行", "周会只讨论文档里标了“需要讨论”的事"],
    sources: [{ ref: "和 ChatGPT 的对话：周会改版", date: "2026-11-12" }, { ref: "和 ChatGPT 的对话：周报模板", date: "2026-11-20" }] },
  { id: "x2", title: "给父母规划了一次 7 天云南自驾", phase: "done", worth: "老人体力有限，路线和节奏要倒着排",
    points: ["每天开车不超过 3 小时，下午必须到酒店休息", "出发前查好沿途的医院和药店"],
    sources: [{ ref: "和 ChatGPT 的对话：云南自驾路线", date: "2026-10-03" }] },
  { id: "x3", title: "用 AI 把 200 条用户反馈归成 5 类需求", phase: "half", worth: "先自己定分类标准，再让 AI 归类，结果才靠得住",
    points: ["随机抽 30 条自己先分，定出 5 个类别", "AI 归类后再抽查，错得多的类别重写说明"],
    sources: [{ ref: "和 ChatGPT 的对话：反馈归类", date: "2026-11-26" }] },
] };

const Q1 = "600000000201";
const MATCHES = [
  { id: Q1, experience: "x1", title: "团队周会总是开成流水账，有什么好的改进方法？", url: `https://www.zhihu.com/question/${Q1}`, asked: "2024-03-12", reader: "peer", fit: "full",
    why: "你亲手把一小时的周会砍到二十分钟，而且没换工具", about: "提问者的团队 12 个人，周会上大家轮流念进度，想知道怎么改得更有效。",
    dots: { n: 12, k: 3 }, total: 86, votes: 2300, last: "2026-10",
    related: [{ title: "周会怎么开才不浪费时间？", url: "https://www.zhihu.com/question/600000000202" }, { title: "小团队需要每周开例会吗？", url: "https://www.zhihu.com/question/600000000203" }],
    voices: [{ text: "我们也试过写周报，结果没人看，周会上照样再念一遍。", from: "这道题下的评论" }, { text: "关键是会上到底讨论什么，而不是换个形式。", from: "这道题下的评论" }],
    covered: ["站会和周会的区别", "用什么工具记录", "会议主持人的作用"], avoid: "不用再比较工具，前排回答都讲过了",
    angle: "你是先停掉口头汇报再改流程，有改前改后的时长对比" },
  { id: "600000000204", experience: "x1", title: "异步沟通真的比开会效率高吗？", url: "https://www.zhihu.com/question/600000000204", asked: "2025-06-02", reader: "newbie", fit: "part",
    why: "你有从开会改到写文档的完整经过，不过只在一个团队试过", about: "提问者刚当上小组长，想知道少开会、多写文档是不是真的更快。",
    dots: { n: 10, k: 2 }, total: 41, votes: 860, last: "2026-09", related: [], voices: [], covered: ["异步工具推荐"], avoid: "", angle: "" },
  { id: "600000000205", experience: "x2", title: "带父母去云南自驾，路线怎么安排比较轻松？", url: "https://www.zhihu.com/question/600000000205", asked: "2023-09-18", reader: "client", fit: "full",
    why: "你按父母的体力倒排了每天的路程，还提前查了沿途医院", about: "提问者打算国庆带父母自驾云南 6 到 8 天，担心老人吃不消。",
    dots: { n: 14, k: 4 }, total: 132, votes: 5100, last: "2026-11",
    related: [{ title: "带老人旅行有哪些容易忽略的细节？", url: "https://www.zhihu.com/question/600000000207" }], voices: [], covered: [], avoid: "", angle: "" },
  { id: "600000000206", experience: "x3", title: "产品经理怎么高效整理大量用户反馈？", url: "https://www.zhihu.com/question/600000000206", asked: "2025-02-27", reader: "peer", fit: "part",
    why: "你在让 AI 归类前，先自己定了分类标准", about: "", dots: { n: 9, k: 2 }, total: 57, votes: 1200, last: "2026-08", related: [], voices: [], covered: [], avoid: "", angle: "" },
];

const DETAILS = { [Q1]: { at: NOW - 60000, angles: [
  { heading: "为什么先停掉口头汇报", highlight: "念进度占了周会一大半时间", details: ["改之前 12 个人轮流讲，每人四五分钟", "真正要讨论的事常常排到最后，没时间了"], ask: "当时是谁先提出要改的？" },
  { heading: "会前三行周报怎么写", highlight: "只写结果、卡点、需要谁帮忙", details: ["周日晚上写在共享文档里，周一上午大家扫一遍", "标了“需要讨论”的才上会"], ask: "有人不写怎么办？" },
  { heading: "改完以后的变化", highlight: "周会从一小时缩到二十分钟", details: ["连续 6 周平均 22 分钟", "新人说更容易知道每个人在做什么"], ask: "有没有什么变差了？" },
] } };

const FILES = [{ id: "f1", name: "2026 Q3 周会复盘.md", chars: 3200 }, { id: "f2", name: "云南自驾行程单.txt", chars: 1800 }, { id: "f3", name: "用户反馈整理-11月.md", chars: 12600 }];

// 每个令牌对应一种快照；令牌由 initScript 按屏写进 localStorage
// 有经历的几屏接了 Notion 和 flomo，“常用应用”那一格显示接上以后只摆图标的样子
const FULL = { v: 12, connected: true, client: "ChatGPT", started: NOW - 900000, card_at: NOW - 600000, candidates: 9, card: CARD, matches: MATCHES, details: {}, pick: null, files: [], sources: [], notion_connected: true, flomo_connected: true };
const SNAP = {
  w2fempty0000000000000: { v: 1, connected: false, card: null, matches: null, details: {}, files: [], sources: [] },
  w2ffiles0000000000000: { v: 2, connected: false, card: null, matches: null, details: {}, files: FILES, sources: [] },
  w2ffull00000000000000: FULL,
  w2fdetail000000000000: { ...FULL, pick: { id: Q1, at: NOW - 120000 }, details: DETAILS },
  w2fnodetail0000000000: { ...FULL, pick: { id: Q1, at: NOW - 120000 } },
};

export default {
  url: `https://${HOST}/`,
  viewport: { width: 1440, height: 900 },
  mode: "page",
  context: { locale: "zh-CN", timezoneId: "Asia/Shanghai", colorScheme: "light" },
  wait: 1500,

  css: `
    header { position: relative !important; }
    body::before { display: none !important; }
    .side { position: static !important; max-height: none !important; overflow: visible !important; }
    .dock { position: relative !important; }
    #toast { display: none !important; }
  `,

  async route(route, req, s) {
    const u = new URL(req.url());
    if (u.host !== HOST) return /google-analytics|googletagmanager|clarity|hm\.baidu/.test(u.host) ? (await route.abort(), true) : false;
    const json = body => route.fulfill({ status: 200, contentType: "application/json; charset=utf-8", body: JSON.stringify(body) });
    if (u.pathname === "/") { await route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: PAGE }); return true; }
    if (u.pathname === "/api/zhihu/me") { await json(s.id === "1-1" ? { configured: true, user: null } : ME); return true; }
    if (u.pathname === "/api/guess") { await json(GUESS); return true; }
    const m = /^\/api\/s\/([^/]+)/.exec(u.pathname);
    if (m) { await json(req.method() === "GET" && !u.pathname.slice(m[0].length) ? (SNAP[m[1]] || SNAP.w2fempty0000000000000) : { ok: true }); return true; }
    if (u.pathname.startsWith("/api/") || u.pathname.startsWith("/auth/") || u.pathname.startsWith("/mcp")) { await json({ ok: true }); return true; }
    return false; // 图标等静态资源照常从线上取
  },

  // 每屏的本地状态（页面存在 localStorage 的 jxt-4:chatgpt 里），以及截图字体：换成 Figma 里也有的 Inter + Noto Sans SC
  initScript: ({ id }) => {
    const Q1 = "600000000201";
    const base = { tool: "chatgpt", remote: null, keep: {}, panel: null, tab: null, auto: false, runCard: null, sel: null, gone: [], pick: null, ans: false, drafts: {}, skip: [], waiting: false };
    const state = {
      "1-2": { view: "home", token: "w2fempty0000000000000" },
      "1-3": { view: "home", token: "w2fempty0000000000000" },
      "1-4": { view: "home", token: "w2ffull00000000000000", tab: "mine", sel: "x1" },
      "1-5": { view: "home", token: "w2fdetail000000000000", tab: "mine", sel: "x1", pick: Q1, ans: true,
        drafts: { [Q1 + "-为什么先停掉口头汇报"]: "改之前，我们 12 个人的周会是轮流念进度，每人四五分钟，一小时里真正讨论问题的时间不到十分钟。" } },
      "2-3": { view: "home", token: "w2fempty0000000000000" },
      "3-3": { view: "home", token: "w2ffiles0000000000000" },
      "2-4": { view: "home", token: "w2ffull00000000000000", tab: "mine", sel: "x1" },
      "2-5": { view: "home", token: "w2fnodetail0000000000", tab: "mine", sel: "x1", pick: Q1, ans: true },
    }[id];
    try { localStorage.clear(); if (state) localStorage.setItem("jxt-4:chatgpt", JSON.stringify(Object.assign({}, base, state))); } catch (e) {}
    document.addEventListener("DOMContentLoaded", () => {
      const st = document.createElement("style");
      st.textContent = `@import url("https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+SC:wght@400;500;700&family=Roboto+Mono&display=block");
        :root, :root[data-theme] { --sans: "Inter", "Noto Sans SC", sans-serif !important; --mono: "Roboto Mono", "Noto Sans SC", monospace !important; }
        body { font-variant-numeric: normal !important; }`;
      document.head.appendChild(st);
    });
  },

  screens: [
    { row: 1, title: "欢迎页", act: async page => { await page.waitForSelector(".hero"); } },
    { title: "首页 · 还没接来源", act: async page => { await page.waitForSelector(".rec"); } },
    { title: "我的 AI 面板", act: async (page, h) => { await page.waitForSelector(".slot"); await h.click('.slot[data-id="agent"]'); } },
    { title: "首页 · 我的经历", act: async page => { await page.waitForSelector(".q.card"); } },
    { title: "回答页 · 细节已取回", act: async page => { await page.waitForSelector(".sheet .part"); } },
    { row: 2, col: 3, title: "常用应用面板", act: async (page, h) => { await page.waitForSelector(".slot"); await h.click('.slot[data-id="app"]'); } },
    { title: "猜你想答", act: async (page, h) => { await page.waitForSelector('[data-do="tab"][data-id="guess"]'); await page.evaluate(() => document.querySelector('[data-do="tab"][data-id="guess"]').click()); await page.waitForSelector(".rec"); await h.settle(1200); } },
    { title: "回答页 · 还没取细节", act: async page => { await page.waitForSelector(".sheet"); } },
    { row: 3, col: 3, title: "上传文件面板", act: async (page, h) => { await page.waitForSelector(".slot"); await h.click('.slot[data-id="file"]'); } },
  ],
};
