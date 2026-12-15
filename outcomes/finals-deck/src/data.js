// 决赛离线演示的预设内容：一位做产品经理的“陈墨”这半年的五件事。
// 人物、公司、事情、知乎提问、回答数和赞同数全部是虚构的，不含真实用户数据，也没有用评委素材包里的内容。
// 换成自己的内容时只改这个文件：改完运行 npm run build。交给知新的每一条都由真的服务端规则核对，不合规则的会被去掉或在页面上报出来。
export const ME = { name: "陈墨", avatar: "", key: "demo-chenmo" };

// 模拟的 ChatGPT 窗口里显示的字。用时取自一次真实运行（找提问 2 分 58 秒、取细节 38 秒），补细节那次是估的
export const GPT = {
  title: "匹配知乎提问", model: "GPT-6.3 Astra", effort: "Medium", placeholder: "Work with ChatGPT",
  took: { topics: "2m 58s", details: "38s", supplement: "26s" },
  // 每一轮它一步步在做什么（后面的小字是这一步调用的知新工具，脚本里自动补上）
  steps: {
    topics: ["回看最近半年和你的对话", "看你在知新接了哪些资料", "读「工作日志-2026下半年.docx」", "读 Notion「注册流程改版复盘」", "挑出 5 件你亲手做、有结果的事，交给知新", "到知乎搜有人在问的提问", "读这些提问下已有的回答，看哪些角度没人讲", "配好 7 个提问，交给知新"],
    details: ["取回答任务：哪个提问、对应哪条经历、已有回答讲过什么", "回到 7 月那段对话、工作日志和 Notion 复盘里找细节", "交回 4 个部分 12 条细节，带表格、图片、链接和一句原话"],
    supplement: ["取任务：你在回答页上留了评论，想补这 12 个用户是怎么找到的", "回原对话和工作日志里找这件事", "找到 2 条，交回知新"],
  },
  // 每一轮做完以后它说的话（可以用 <b>）
  out: {
    topics: { ps: ["已把 3 份文件、Notion 和最近半年的对话一起看过，整理出 <b>5 条经历</b>，配了 <b>7 个知乎提问</b>。", "最推荐注册流程改版、第一次装修和记账小程序这几个方向。"], link: "打开知新，查看匹配结果并选择想回答的提问" },
    details: { ps: ["已在知新整理好这个提问的回答素材，都来自你当时的记录："], list: ["每一步走掉多少人的那张表", "电话问 12 个退出用户得到的结论", "改版前后的注册页", "砍掉又加回来的“学习目标”"], after: "我只给细节和素材，<b>正文由你自己写</b>。", link: "回到知新，继续写回答" },
    supplement: { ps: ["找到 2 条，已经补到你留评论的位置，用不用由你定。"], link: "回到知新，继续写回答" },
  },
};

const Q = (n, title, asked, seen, votes, last, comments = [], excerpts = []) => {
  const id = "19000000000000000" + String(n).padStart(2, "0");
  return { question_id: id, title, url: `https://www.zhihu.com/question/${id}`, asked, answers_seen: seen, top_votes: votes, last_answer: last, answer_excerpts: excerpts, reader_comments: comments };
};
export const QS = {
  signup: Q(1, "新用户注册流程，步骤是不是越少越好？", "2026-04-11", 12, 2400, "2026-11",
    ["砍掉的信息，后面运营要用怎么办？", "我们砍到只剩一步，留下来的人反而少了。"],
    ["步骤越少越好，能一步就不要两步。", "接入一键登录，省掉验证码。", "多做 A/B 测试，让数据说话。"]),
  phone: Q(2, "让用户填手机号，放在哪一步流失最少？", "2026-02-20", 8, 730, "2026-10",
    ["一上来就要手机号，我自己都会关掉。"], ["越晚越好。", "给个优惠券换手机号。"]),
  weekly: Q(3, "每周写周报要花半天，怎么省时间又不敷衍？", "2026-06-03", 8, 1900, "2026-11",
    ["数据导完、表拼完，已经没力气写结论了。"], ["做一个固定模板。", "让 AI 帮你润色。"]),
  interview: Q(4, "面试产品实习生，怎么看出对方是真有想法还是背的套路？", "2026-05-17", 10, 3600, "2026-12",
    ["每个人都能把某个 App 分析得头头是道。"], ["追问细节。", "让他现场画原型。"]),
  budget: Q(5, "第一次装修，预算怎么控制才不会超？", "2026-03-02", 9, 4100, "2026-11",
    ["身边的朋友没有一个不超的。"], ["多比几家报价。", "预算要留两成机动。"]),
  wiring: Q(6, "老房翻新，水电要不要全部重做？", "2026-01-15", 5, 950, "2026-09", [], ["看房龄，超过二十年建议全换。"]),
  indie: Q(7, "业余做独立产品，第一批付费用户是怎么来的？", "2026-07-08", 8, 3300, "2026-12",
    ["功能越加越多，就是没人付钱。"], ["去社区发帖。", "先做免费版积累用户。"]),
};
const TOTALS = { signup: 64, phone: 19, weekly: 47, interview: 52, budget: 120, wiring: 26, indie: 73 };
// 主例子：Demo 里去回答的是哪个提问
export const MAIN = "signup";
// 知乎搜索：哪些搜索词搜到哪些提问
const SEARCH = [
  [/注册|转化/, ["signup", "phone"]],
  [/手机号/, ["phone", "signup"]],
  [/周报/, ["weekly"]],
  [/面试/, ["interview"]],
  [/装修|预算|老房|水电/, ["budget", "wiring"]],
  [/独立产品|付费用户|小程序/, ["indie"]],
];

export function fakeZhihu() {
  const by = id => Object.entries(QS).find(([, q]) => q.question_id === id);
  return {
    configured: true,
    async search(query) {
      const hit = (...ks) => ({ total: ks.length, articles: 0, questions: ks.map(k => QS[k]) });
      for (const [re, ks] of SEARCH) if (re.test(query)) return hit(...ks);
      return { total: 0, articles: 0, questions: [] };
    },
    async recommend() { return []; },
    async answers(id) { const e = by(id); return { total: e ? TOTALS[e[0]] : null, answers: e ? e[1].answer_excerpts : [], ...(e ? { last: e[1].last_answer } : {}) }; },
    async recent() { return []; },
    async hot() { return []; },
    async userData() { return []; },
  };
}
export const QUERIES = ["新用户 注册流程 步骤 转化率", "手机号 放在哪一步", "周报 省时间", "面试 产品实习生 套路", "第一次装修 预算 不超", "独立产品 第一批付费用户"];
export const LOOKED = ["signup", "phone", "weekly", "interview", "budget", "indie"].map(k => QS[k].question_id);

const src = (ref, date, kind) => ({ ref, date, kind });
export const CARD = {
  tool: "ChatGPT",
  themes: [{ name: "新用户增长", doing: "负责一个背单词 App 的新用户流程，把注册从 7 步改到 3 步" }, { name: "日常工作", doing: "每周的数据周报；半年面了 34 个产品实习生" }, { name: "工作之外", doing: "第一次装修；和朋友业余做了一个共同记账的小程序" }],
  author: { domain: "产品经理", role: "用户增长" },
  apps_read: ["Notion"],
  experiences: [
    { title: "把 App 的注册从 7 步砍到 3 步，完成率从 41% 做到 68%", theme: "新用户增长", confidence: "有结果",
      points: ["你负责一个背单词 App 的新用户流程，注册要走 7 步，每 100 个下载的人只有 41 个走完", "你没有先改界面，而是看每一步走掉多少人，又打电话问了 12 个中途退出的用户，把 4 步挪到学完第一课以后再问", "完成率从 41% 到 68%；砍掉的“学习目标”后来又加了回来，因为没有它第一课推荐不准"],
      situation: "背单词 App 的注册要走 7 步，每 100 个下载的人只有 41 个走完", change: "从想把界面做漂亮，改成先看每一步走掉多少人",
      practice: "看每一步的流失，电话问 12 个退出的用户，把 4 步挪到学完第一课以后", outcome: "注册完成率从 41% 到 68%",
      sources: [src("和 ChatGPT 的对话：7 步注册，每一步走掉多少人", "2026-07-14", "ChatGPT 对话"), src("文件：工作日志-2026下半年.docx", "2026-07-08", "文件"), src("Notion：注册流程改版复盘", "2026-09-25", "Notion")] },
    { title: "把每周一的数据周报从半天缩到 20 分钟", theme: "日常工作", confidence: "有结果",
      points: ["你每周一要花半天从三个后台导数据、拼表、写结论，写完已经没力气想下一步", "你把导数据和拼表交给 AI 写的脚本，自己只写两句话：这周和上周哪里不一样，为什么", "周报从 4 小时缩到 20 分钟，老板的回复从“收到”变成了追着问原因"],
      situation: "每周一花半天导数据、拼表、写周报", practice: "导数据和拼表交给脚本，自己只写这周和上周哪里不一样、为什么", outcome: "周报从 4 小时到 20 分钟，老板开始追着问原因",
      sources: [src("和 ChatGPT 的对话：三个后台的数据怎么自动拼成一张表", "2026-10-12", "ChatGPT 对话"), src("文件：工作日志-2026下半年.docx", "2026-10-30", "文件")] },
    { title: "面了 34 个产品实习生以后，把“聊聊你喜欢的产品”换成一道现场题", theme: "日常工作", confidence: "有结果",
      points: ["你半年里面了 34 个产品实习生，发现人人都能把一个 App 分析得头头是道，入职后却不一定会干活", "你把“聊聊你喜欢的产品”换成一道 30 分钟的现场题：给一条真实的用户差评，问对方会先去查什么", "用新题招进来的 2 个实习生，后来都转正了"],
      situation: "半年面了 34 个产品实习生，人人都会分析 App，入职后不一定会干活", practice: "换成一道 30 分钟的现场题：给一条真实的用户差评，问会先去查什么", outcome: "用新题招进来的 2 个实习生都转正了",
      sources: [src("和 ChatGPT 的对话：面试题怎么改才能看出真本事", "2026-08-19", "ChatGPT 对话"), src("文件：工作日志-2026下半年.docx", "2026-11-20", "文件")] },
    { title: "第一次装修 62 平的老房子，18 万预算只超了 3%", theme: "工作之外", confidence: "有结果",
      points: ["你和爱人第一次装修，62 平的老房子，预算 18 万，身边装过的朋友都超了三成以上", "你把每笔钱分成“拆了就改不了的”和“以后能换的”：水电、防水、窗户不省，柜子和灯先买便宜的", "最后花了 18.6 万，住了三个月没有返工"],
      situation: "第一次装修 62 平的老房子，预算 18 万，朋友都超了三成以上", practice: "把钱分成“拆了就改不了的”和“以后能换的”，前一类不省", outcome: "花了 18.6 万，只超 3%，住了三个月没有返工",
      sources: [src("和 ChatGPT 的对话：62 平老房 18 万预算怎么分", "2026-06-21", "ChatGPT 对话"), src("文件：装修预算和复盘.pdf", "2026-09-06", "文件")] },
    { title: "和朋友业余做的记账小程序，8 个月有了 312 个付费用户", theme: "工作之外", confidence: "有结果",
      points: ["你和朋友业余做了一个两个人共同记账的小程序，前 3 个月只有 40 个用户，几乎没人付费", "你们没有接着加功能，而是给这 40 个人挨个发消息，问最近一次打开是为了什么，发现大家只用“月底对账”，就把它放到了首页", "之后 5 个月靠用户互相推荐涨到 2100 人，312 人付费"],
      situation: "业余做的共同记账小程序，前 3 个月只有 40 个用户，几乎没人付费", practice: "不加功能，挨个问 40 个用户最近一次打开是为了什么，把“月底对账”放到首页", outcome: "8 个月 2100 个用户，312 人付费",
      sources: [src("和 ChatGPT 的对话：没人付费，下一步该做什么", "2026-07-02", "ChatGPT 对话"), src("文件：小程序用户访谈记录.md", "2026-07-19", "文件")] },
  ],
};

const m = (x, k, reader, fit, why_you, about, seen, first, more = {}) => ({ experience_id: x, question_id: QS[k].question_id, reader, fit, why_you, about, answers_seen: seen, answers_firsthand: first, ...more });
export const MATCHES = [
  m("x1", "signup", "同行", "直接回答", "你真的把注册从 7 步砍到了 3 步，每一步走掉多少人、哪一步砍了又加回来，都有记录。", "提问者在做新用户注册流程，听说步骤越少越好，又担心砍掉的信息后面要用，想听真做过的人怎么说。", 12, 2,
    { related_question_ids: [QS.phone.question_id], covered: ["步骤越少越好", "接入一键登录", "多做 A/B 测试"], avoid: "不用再讲“步骤越少越好”，前排回答都讲过了。", angle: "你看了每一步走掉多少人，砍掉的 4 步里有 1 步又加了回来，哪一步不能砍别人没讲" }),
  m("x1", "phone", "同行", "回答一部分", "你把填手机号从第一步挪到了学完第一课以后，愿意填的人反而更多。", "做注册流程的人，知道要手机号会劝退用户，但不知道放在哪里合适。", 8, 1),
  m("x2", "weekly", "同行", "直接回答", "你把周报从半天缩到了 20 分钟，省下来的时间用在写“为什么”上。", "每周被周报占掉半天的上班族，想省时间，又怕被说敷衍。", 8, 2),
  m("x3", "interview", "同行", "直接回答", "你面了 34 个人以后换了面试题，用新题招进来的 2 个人都转正了。", "刚开始面试实习生的人，发现候选人都很会说，分不清谁是真有想法。", 10, 3),
  m("x4", "budget", "新人", "直接回答", "你第一次装修，18 万的预算最后只超了 3%，哪些钱省了、哪些没省都有账。", "准备第一次装修的人，听说人人都超预算，想知道怎么才能不超。", 9, 3),
  m("x4", "wiring", "新人", "回答一部分", "你的老房子水电全部重做了，这笔钱是你列为“不能省”的第一项。", "准备翻新老房的人，在水电全换还是局部改之间拿不定主意。", 5, 1),
  m("x5", "indie", "同行", "直接回答", "你们的小程序前 3 个月没人付费，靠挨个问用户找到了大家真正在用的那个功能。", "业余做产品的人，功能加了不少，就是没人付钱，想知道第一批付费用户从哪来。", 8, 3),
];

// 取细节：每部分 3 到 5 条，按讲给别人听的顺序
export const F = {
  a1: "我们是一个背单词 App，新用户下载后要填完 7 步，才能开始第一课",
  a2: "每 100 个下载的人，只有 41 个走完注册",
  a3: "老板的第一反应是把页面做漂亮一点，设计同事已经出了三版新界面",
  b1: "我把 7 步各自走掉多少人拉出来看：最多的是“填手机号”和“选学习目标”，两步加起来走掉 38 个",
  b2: "又打电话问了 12 个中途退出的用户，9 个人说的是同一句话：我还不知道好不好用，为什么要先填这么多",
  b3: "所以问题不是步骤难，是问得太早",
  c1: "只留 3 步：选年级、选学习目标、开始第一课；手机号、昵称、每日时长、提醒都挪到学完第一课以后",
  c2: "学完第一课再要手机号，理由也换了：从“请先注册”变成“留个手机号，换手机进度也不丢”",
  c3: "一开始我连“学习目标”也砍了，只留 2 步，结果第一课推荐不准，学完的人反而少了，两周后又加了回来",
  d1: "注册完成率从 41% 涨到 68%",
  d2: "学完第一课再问手机号，81% 的人愿意填，比放在第一步时还高",
  d3: "第二天还回来的人从 33% 涨到 39%，多进来的这些人不是凑数的",
};
// 跟在细节后面的四种素材：原话、表格、图片、链接。表格和原话的内容是出处里原有的；
// 图片这一种线上还没有，是这份演示里先做出来的样子（图在下面的 IMAGES 里，按名字对上）
export const QUOTE = "界面改了三版，完成率 41%、42%、41%。问题不在好不好看。";
export const IMAGE_NAME = "注册页改版前后";
export const DETAIL = {
  why_you: MATCHES[0].why_you, covered: MATCHES[0].covered, avoid: MATCHES[0].avoid, angle: MATCHES[0].angle,
  angles: [
    { heading: "注册要走 7 步，100 个人只剩 41 个", experience_id: "x1", details: [F.a1, F.a2, F.a3], ask: "当时为什么没有先上新界面？",
      attachments: [{ what: "当时写下的一句话", kind: "quote", detail: 3, where: "文件：工作日志-2026下半年.docx · 07-08", shows: "为什么不是界面的问题", text: QUOTE }] },
    { heading: "先不改界面，看每一步走掉多少人", experience_id: "x1", details: [F.b1, F.b2, F.b3], ask: "这 12 个用户是怎么找到的？",
      attachments: [{ what: "每一步走掉多少人", kind: "table", detail: 1, where: "Notion：注册流程改版复盘 · 流失", shows: "100 个下载的人在哪一步走掉",
        rows: [["步骤", "走到这一步", "走掉"], ["填手机号", "100 人", "22 人"], ["验证码、昵称、年级", "78 人", "12 人"], ["选学习目标", "66 人", "16 人"], ["每日时长、开通提醒", "50 人", "9 人"]] }] },
    { heading: "把 4 步挪到第一课之后", experience_id: "x1", details: [F.c1, F.c2, F.c3], ask: "砍掉“学习目标”那次，是怎么发现不对的？",
      attachments: [{ what: IMAGE_NAME, kind: "image", detail: 1, where: "Notion：注册流程改版复盘 · 改版前后", shows: "7 步和 3 步的注册页各长什么样" }] },
    { heading: "结果", experience_id: "x1", details: [F.d1, F.d2, F.d3], ask: "上线后有没有哪个数字变差了？",
      attachments: [{ what: "上线后写的复盘", kind: "link", detail: 1, url: "https://jidanci.example.com/blog/signup-3-steps", where: "Notion：注册流程改版复盘", shows: "改版的完整过程和数据" }] },
  ],
};
// 按评论补回来的细节（一条评论一份）
export const ASK_TEXT = "这 12 个用户是怎么找到的，电话里怎么问的";
export const ADDS = ids => ({ angles: [
  { request: ids[0], heading: DETAIL.angles[1].heading, details: ["从后台找出最近一周填了手机号、却没走完注册的 60 个人，挨个打过去，接通并愿意聊的有 12 个", "不问“你为什么不注册”，只问“你当时下载是想干什么，后来怎么解决的”"] },
] });

// 复制去知乎之前“写完整”那一步：剩下的灰字点成正文，每一节末尾接上陈墨自己的一段话（按小标题对上，回答的是那一节灰色的提示）
export const FINISH = {
  [DETAIL.angles[0].heading]: "界面已经改了三版，完成率一直在 41% 上下，再改一版多半也一样。所以我先去弄清楚，人到底是在哪一步走的。",
  [DETAIL.angles[1].heading]: "电话里我只听，不解释产品。听到第 9 个人说同一句话的时候，我就知道该改哪儿了。",
  [DETAIL.angles[2].heading]: "上线第一周，学完第一课的人反而少了。翻推荐记录才发现，不知道学习目标，高中生第一课收到的是考研词。",
  [DETAIL.angles[3].heading]: "变差的只有一个。以前注册必须填手机号，现在只有 81% 的人愿意留。可多进来的人比少的这些多得多，这笔账划算。",
};

// Demo 自动走的时候点哪几处（按文字找）：生活的经历、工作的经历、点成正文的那条细节、删掉的那条细节、表格胶囊、图片胶囊
export const PICK = { life: "62 平", work: "7 步砍到 3 步", take: F.a2, drop: F.a1, table: "每一步走掉多少人", image: IMAGE_NAME };
// 作者自己插进正文的一行（演示“插入一行”，写完再拖到上一段前面）。它把 F.a1 的意思用自己的话说了，所以接着删掉 F.a1
export const ADD_TEXT = "先交代背景：我们是个背单词 App，注册原来要走 7 步。";

// 图片胶囊用的图：一张示意图（改版前 7 步、改版后 3 步的注册页）。换成真的截图时填图片的 data: 地址
const phone = (x, title, sub, body) => `<g transform="translate(${x} 0)"><text x="150" y="34" text-anchor="middle" font-size="19" font-weight="600" fill="#1a1917">${title}</text><text x="150" y="60" text-anchor="middle" font-size="14" fill="#7f7b73">${sub}</text><rect x="35" y="80" width="230" height="400" rx="30" fill="#fff" stroke="#dedbd3" stroke-width="2"/><rect x="115" y="94" width="70" height="7" rx="3.5" fill="#e6e3dc"/>${body}</g>`;
const field = (y, label) => `<text x="62" y="${y}" font-size="13" fill="#7f7b73">${label}</text><rect x="60" y="${y + 9}" width="180" height="32" rx="9" fill="#f5f4f2"/>`;
const chip = (x, y, w, label, on) => `<rect x="${x}" y="${y}" width="${w}" height="34" rx="17" fill="${on ? "#1a1917" : "#f5f4f2"}"/><text x="${x + w / 2}" y="${y + 22}" text-anchor="middle" font-size="13.500" fill="${on ? "#fff" : "#55524c"}">${label}</text>`;
const dots = (n, on) => Array.from({ length: n }, (_, i) => `<circle cx="${150 - (n - 1) * 8 + i * 16}" cy="130" r="3.500" fill="${i < on ? "#1a1917" : "#dedbd3"}"/>`).join("");
const before = dots(7, 1) + `<text x="60" y="172" font-size="17" font-weight="600" fill="#1a1917">先注册账号</text>` + field(206, "手机号") + field(268, "验证码") + field(330, "昵称") + `<rect x="60" y="420" width="180" height="38" rx="19" fill="#dedbd3"/><text x="150" y="444" text-anchor="middle" font-size="14" fill="#fff">下一步（1/7）</text>`;
const after = dots(3, 1) + `<text x="60" y="172" font-size="17" font-weight="600" fill="#1a1917">你在读几年级？</text>` + chip(60, 198, 84, "初中", false) + chip(152, 198, 84, "高中", true) + chip(60, 242, 84, "大学", false) + chip(152, 242, 84, "工作了", false) + `<rect x="60" y="420" width="180" height="38" rx="19" fill="#1a1917"/><text x="150" y="444" text-anchor="middle" font-size="14" fill="#fff">开始第一课</text><text x="150" y="398" text-anchor="middle" font-size="12.500" fill="#7f7b73">手机号等学完第一课再留</text>`;
const beforeAfter = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 500" font-family="-apple-system, 'PingFang SC', 'Noto Sans SC', sans-serif"><rect width="640" height="500" fill="#faf9f6"/>${phone(10, "改版前", "7 步 · 41% 走完", before)}${phone(330, "改版后", "3 步 · 68% 走完", after)}<path d="M302 280h36m-9-8l9 8-9 8" fill="none" stroke="#7f7b73" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
export const IMAGES = { [IMAGE_NAME]: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(beforeAfter) };

export const GUESS = { personal: true, questions: [
  { kind: "answered", why: "和你回答过的「产品经理要不要懂数据」相近", title: "产品经理怎么判断一个需求该不该做？", url: "https://www.zhihu.com/question/1900000000000000011", summary: "需求池里排了几十个，每个都有人催，不知道按什么排。" },
  { kind: "collected", why: "和你的收藏夹「装修」相近", title: "装修时哪些钱绝对不能省？", url: "https://www.zhihu.com/question/1900000000000000012", summary: "" },
  { kind: "answered", why: "和你回答过的「新人怎么写周报」相近", title: "工作汇报怎么写，老板才愿意看？", url: "https://www.zhihu.com/question/1900000000000000013", summary: "每次汇报都写得很长，老板只回一句收到。" },
  { kind: "hot", why: "", title: "如何看待越来越多 App 一打开就要求登录？", url: "https://www.zhihu.com/question/1900000000000000014", summary: "" },
] };

// 网页上显示的字数来自正文长度；正文在演示里不会被读出来，只占位
const long = (s, n) => s.repeat(Math.ceil(n / s.length)).slice(0, n);
export const FILES = [
  { name: "工作日志-2026下半年.docx", text: long("07-08 界面改了三版，完成率 41%、42%、41%。07-14 开始看每一步走掉多少人。", 7200) },
  { name: "装修预算和复盘.pdf", text: long("水电、防水、窗户不省；柜子和灯先买便宜的。总预算 18 万，实际 18.6 万。", 3800) },
  { name: "小程序用户访谈记录.md", text: long("07-19 问完第 40 个用户。大家打开几乎都是为了月底对账。", 5200) },
];
