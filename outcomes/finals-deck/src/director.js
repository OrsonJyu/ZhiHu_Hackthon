/* 离线演示的“导演”：替作者自己的 AI（ChatGPT · Codex）和各家授权页出场。
   网页还是 main 上那份真网页，点什么都是它自己的逻辑；这里只做三件事：
   1. 该出网的地方接住：codex:// 和外部链接不跳走，应用授权直接算成功，上传文件用预设的三份。
   2. 右边一个“作者自己的 AI”窗口：作者把那句话交给它以后，按真实运行时的顺序调用知新连接器的工具，交回 data.js 里预设的内容。
   3. 一键走下一步（Demo.next）：按预设路线替演示的人点下一个按钮，手动点也一样能走。 */
(() => {
  const D = ZX.D, QID = D.QS.rag.question_id;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

  /* ---------- 时间：演示时的等待都走这里，按“快进”时一口气走完 ---------- */
  let rush = false;
  const sleep = ms => new Promise(r => { if (rush) return r(); const t0 = performance.now(); const tick = () => (rush || performance.now() - t0 >= ms) ? r() : setTimeout(tick, 40); tick(); });
  const refresh = () => poll(true);

  /* ---------- 该出网的地方 ---------- */
  document.addEventListener("click", ev => {
    const a = ev.target.closest && ev.target.closest("a[href]");
    if (a && /^(codex:|https?:|mailto:)/.test(a.getAttribute("href") || "")) ev.preventDefault(); /* 网页自己的点击逻辑照常跑，只是不跳走 */
  }, true);
  window.open = () => null;
  /* 应用授权：真实流程会跳到 Notion 等的授权页再回来，这里直接算授权成功 */
  const grant = async app => {
    const st = ZX.store(S.token);
    if (app === "gdrive") { await st.beginGoogle("demo"); await st.claimGoogle("demo"); await st.finishGoogle("demo", "demo"); }
    else { await st.beginAuth(app, "demo"); await st.claimAuth(app, "demo"); await st.finishAuth(app, "demo", "demo"); }
  };
  connectApp = async (button, app) => {
    button.disabled = true;
    await sleep(700);
    await grant(app);
    await refresh();
  };
  /* 上传文件：不弹系统的选文件窗口，直接放进预设的三份 */
  let filed = false;
  const addFiles = async () => {
    if (filed) return; filed = true;
    for (const f of D.FILES) { await ZX.post(`/api/s/${S.token}/files`, { name: f.name, text: f.text }); await refresh(); await sleep(450); }
  };
  $("#pickfile").click = addFiles;
  document.addEventListener("drop", ev => { if (ev.target.closest && ev.target.closest("#panel")) { ev.preventDefault(); ev.stopPropagation(); addFiles(); } }, true);
  ZX.onAgent = () => ({ status: 503, error: "离线演示走的是“连接自己的 AI”这条路：先点「我的 AI」。" });

  /* ---------- “作者自己的 AI”窗口 ---------- */
  const win = h("aside", "zxai", `
    <header><span class="zx-ico">${ICON.chatgpt}</span><span class="zx-ico">${ICON.codex}</span><b>ChatGPT · Codex</b><em>林舟自己的 AI</em><button type="button" data-ai="hide" aria-label="收起">${"−"}</button></header>
    <div class="zx-thread"></div>
    <footer><div class="zx-box"><span class="zx-ph">给 ChatGPT 发消息</span><span class="zx-tx"></span></div><span class="zx-send">↑</span></footer>`);
  document.body.appendChild(win);
  const thread = $(".zx-thread", win), box = $(".zx-box", win);
  const show = on => { document.documentElement.classList.toggle("zxai-on", on); };
  win.addEventListener("click", ev => { if (ev.target.closest('[data-ai="hide"]')) show(false); });
  const push = el => { thread.appendChild(el); thread.scrollTo({ top: thread.scrollHeight, behavior: rush ? "auto" : "smooth" }); return el; };
  const note = text => push(h("p", "zx-sys", text));
  async function say(text) { /* 那句话先出现在输入框里，再发出去 */
    show(true); box.classList.add("on");
    const tx = $(".zx-tx", box); tx.textContent = "";
    for (const ch of text) { tx.textContent += ch; if (!rush) await sleep(14); }
    await sleep(420);
    tx.textContent = ""; box.classList.remove("on");
    push(h("div", "zx-me", esc(text)));
  }
  /* 一轮工作：一步一行，做着的转圈、做完打勾；下面一行小字是这一步调用的连接器工具 */
  async function work(steps, done) {
    const block = push(h("div", "zx-ai"));
    for (const s of steps) {
      const row = h("div", "zx-step run", `<i></i><span>${esc(s.text)}</span>${s.tool ? `<code>知新 · ${s.tool}</code>` : ""}`);
      block.appendChild(row); thread.scrollTo({ top: thread.scrollHeight, behavior: rush ? "auto" : "smooth" });
      await sleep(s.ms || 900);
      if (s.run) await s.run();
      row.classList.remove("run"); row.classList.add("ok");
      await refresh();
    }
    if (done) { await sleep(300); block.appendChild(h("p", "zx-out", esc(done))); thread.scrollTo({ top: thread.scrollHeight, behavior: "smooth" }); }
  }
  const T = (name, args) => ZX.tool(S.token, name, args || {});
  let busy = null; /* 正在跑的那一轮；同时只跑一轮 */
  const run = (name, fn) => { if (busy) return busy; busy = (async () => { try { await fn(); } catch (e) { console.error("demo", name, e); note("这一步没走通：" + e.message); } finally { busy = null; rush = false; } })(); return busy; };

  const ROUNDS = {
    /* 在 ChatGPT 的 Plugins 页里加上连接器 */
    link: () => run("link", async () => {
      show(true);
      const card = push(h("div", "zx-plug", `<b>Plugins</b><div><span>名称</span><em>知新</em></div><div><span>地址</span><code>zhihu.tanghao.space/mcp/…</code></div><div><span>认证</span><em>No authentication</em></div>`));
      await sleep(1100);
      await ZX.connectAI(S.token);
      card.classList.add("ok"); note("已添加连接器「知新」");
      await refresh();
    }),
    /* 整理经历、配提问 */
    topics: text => run("topics", async () => {
      await say(text);
      await work([
        { text: "回看最近半年和你的对话", tool: "start_topic_search", ms: 1300, run: () => T("start_topic_search") },
        { text: "看你在知新接了哪些资料", tool: "list_connected_sources", ms: 800, run: () => T("list_connected_sources") },
        { text: "读「工作日志-2026下半年.docx」", tool: "read_connected_source", ms: 800, run: () => T("read_connected_source", { kind: "file", id: "f1" }) },
        { text: "读「带爸妈去日本-计划和复盘.pdf」", tool: "read_connected_source", ms: 700, run: () => T("read_connected_source", { kind: "file", id: "f2" }) },
        { text: "挑出 5 件你亲手做、有结果的事，交给知新", tool: "submit_experience_card", ms: 1500, run: () => T("submit_experience_card", D.CARD) },
        { text: "到知乎搜有人在问的提问", tool: "find_zhihu_questions", ms: 1300, run: () => T("find_zhihu_questions", { queries: D.QUERIES }) },
        { text: "读这些提问下已有的回答，看哪些角度没人讲", tool: "get_question_answers", ms: 1500, run: async () => { for (const id of D.LOOKED) await T("get_question_answers", { question_id: id }); } },
        { text: "配好 7 个提问，交给知新", tool: "submit_topic_matches", ms: 900, run: () => T("submit_topic_matches", { matches: D.MATCHES }) },
      ], "整理好了：5 条经历，配到 7 个知乎提问，都在知新网页上。想答哪个，点「写回答」。");
    }),
    /* 回到当时的对话取细节 */
    details: text => run("details", async () => {
      await say(text);
      await work([
        { text: "取回答任务：哪个提问、对应哪条经历、已有回答讲过什么", tool: "get_writing_task", ms: 900, run: () => T("get_writing_task") },
        { text: "回到 7 月那段对话和工作日志里找细节", ms: 1500 },
        { text: "交回 4 个部分 13 条细节，带 1 张表、1 段原话", tool: "submit_writing_details", ms: 1000, run: () => T("submit_writing_details", D.DETAIL) },
      ], "细节放到知新网页上了。我只给细节，正文你自己写。");
    }),
    /* 按回答页上的评论补细节 */
    supplement: text => run("supplement", async () => {
      await say(text);
      const ids = async () => (((await ZX.storage(S.token).get("asks")) || {})[QID] || []).filter(a => a.status === "pending" || a.status === "running").map(a => a.id);
      for (let i = 0; i < 20 && !(await ids()).length; i++) await new Promise(r => setTimeout(r, 100)); /* 等网页把评论存上来 */
      let got = [];
      await work([
        { text: "取任务：你在回答页上留了评论，想补评测题是怎么挑的", tool: "get_writing_task", ms: 900, run: async () => { got = await ids(); await T("get_writing_task"); } },
        { text: "回原对话和工作日志里找这件事", ms: 1300 },
        { text: "找到 2 条，交回知新", tool: "submit_writing_details", ms: 900, run: () => T("submit_writing_details", D.ADDS(got)) },
      ], "补充放到你留评论的位置了，用不用由你定。");
    }),
  };

  /* 作者在网页上把话交给 AI 的几个按钮：点了就让右边的 AI 开始那一轮 */
  document.addEventListener("click", ev => {
    const el = ev.target.closest && ev.target.closest("[data-do]");
    if (!el) return;
    const act = el.dataset.do, text = el.dataset.text || "";
    if (act === "copy" && el.closest("#panel") && S.panel === "agent" && !R().connected) ROUNDS.link();
    else if ((act === "opened" || act === "copy") && el.dataset.then === "notesin") ROUNDS.topics(text || ASK);
    else if (act === "recall" || ((act === "opened" || act === "copy") && el.dataset.then === "deepin")) ROUNDS.details(text || `用知新继续回答知乎上“${D.QS.rag.title}”这个提问`);
    else if (act === "fillcopy") { const q = answering(); ROUNDS.supplement(q ? fillSay(q, Math.max(1, pendingOf(q).length)) : "用知新按评论补细节"); }
  });

  /* ---------- 一键走下一步 ---------- */
  const ring = h("div", "zxring"); document.body.appendChild(ring);
  async function tap(target) {
    const el = typeof target === "string" ? $(target) : target;
    if (!el) return false;
    const r0 = el.getBoundingClientRect();
    if (r0.top < 70 || r0.bottom > innerHeight - 90) { el.scrollIntoView({ block: "center", behavior: "smooth" }); await new Promise(r => setTimeout(r, 520)); }
    const r = el.getBoundingClientRect();
    ring.style.left = r.left + r.width / 2 + "px"; ring.style.top = r.top + r.height / 2 + "px";
    ring.classList.remove("go"); void ring.offsetWidth; ring.classList.add("go");
    await new Promise(r => setTimeout(r, 300));
    el.click();
    return true;
  }
  const byText = (sel, text) => $$(sel).find(e => (e.textContent || "").includes(text));
  const doc = () => { const q = answering(); return (q && docOf(q)) || []; };
  const items = () => doc().flatMap(s => s.items);
  const took = text => items().some(i => i.t === "p" && (i.x || "").includes(text.slice(0, 12)));
  const secOf = n => (doc()[n] || {}).k;
  /* 在第二节末尾留一条评论：@ → 选 AI → 一个字一个字写出来 → 回车 */
  async function comment() {
    const k = secOf(1); if (!k) return false;
    const line = $(`[data-w="${CSS.escape(k)}"]`);
    if (line) { line.scrollIntoView({ block: "center", behavior: "smooth" }); await new Promise(r => setTimeout(r, 500)); }
    startAt({ k, after: "$end" }); await new Promise(r => setTimeout(r, 650));
    atPick(); await new Promise(r => setTimeout(r, 350));
    for (const ch of D.ASK_TEXT) { const cin = $("#cin"); if (!cin) break; cin.value += ch; cin.dispatchEvent(new Event("input", { bubbles: true })); await new Promise(r => setTimeout(r, 34)); }
    await new Promise(r => setTimeout(r, 450));
    atDone();
    return true;
  }
  const hasAsk = () => items().some(i => i.t === "c" || i.t === "box");
  const STEPS = [
    /* 一、连接 */
    { ch: 1, id: "login", done: () => S.view !== "welcome", run: () => tap(".hero button") },
    { ch: 1, id: "ai-panel", done: () => !!R().connected || S.panel === "agent", run: () => tap('.slot[data-id="agent"]') },
    { ch: 1, id: "ai-link", done: () => !!R().connected, run: () => tap('#panel [data-do="copy"]') },
    { ch: 1, id: "app-panel", done: () => !!R().notion_connected || S.panel === "app", run: () => tap('.slot[data-id="app"]') },
    { ch: 1, id: "notion", done: () => !!R().notion_connected, run: () => tap('#panel [data-do="notion"]') },
    { ch: 1, id: "file-panel", done: () => (R().files || []).length > 0 || S.panel === "file", run: () => tap('.slot[data-id="file"]') },
    { ch: 1, id: "files", done: () => (R().files || []).length > 0, run: () => tap('#panel [data-do="choose"]') },
    /* 二、经历和提问 */
    { ch: 2, id: "go", done: () => !!R().started || S.panel === "go", run: () => tap('[data-do="find"]') },
    { ch: 2, id: "ask", done: () => !!R().started, run: () => tap('#panel [data-do="opened"]') },
    { ch: 2, id: "life", once: true, wait: () => !!R().matches, run: () => tap(byText('[data-do="select"]', "关西")) },
    { ch: 2, id: "work", once: true, wait: () => !!R().matches, run: async () => { const ok = await tap(byText('[data-do="select"]', "46%")); window.scrollTo({ top: 0, behavior: "smooth" }); return ok; } },
    /* 三、回答 */
    { ch: 3, id: "pick", done: () => !!S.ans, wait: () => !!R().matches, run: async () => (await tap(`[data-do="pick"][data-id="${QID}"]`)) || tap('[data-do="pick"]') },
    { ch: 3, id: "recall", done: () => !!(R().details || {})[QID] || !!(R().task && R().task.id === QID), wait: () => !!S.ans, run: () => tap('[data-do="recall"]') },
    { ch: 3, id: "take1", done: () => took(D.F.a3), wait: () => !!(R().details || {})[QID], run: () => tap(byText(".docb .fact", D.F.a3.slice(0, 14))) },
    { ch: 3, id: "take2", done: () => took(D.F.b1), wait: () => !!(R().details || {})[QID], run: () => tap(byText(".docb .fact", D.F.b1.slice(0, 14))) },
    { ch: 3, id: "cap", once: true, wait: () => !!(R().details || {})[QID], run: () => tap(byText(".docb .cap", "每一步改动")) },
    { ch: 3, id: "capin", done: () => items().some(i => i.t === "m"), wait: () => !!$('[data-do="capin"]'), run: () => tap('[data-do="capin"]') },
    { ch: 3, id: "comment", done: hasAsk, wait: () => !!(R().details || {})[QID], run: comment },
    { ch: 3, id: "fill", once: true, wait: hasAsk, run: () => tap('[data-do="fill"]') },
    { ch: 3, id: "fillcopy", once: true, wait: () => !!$('.dpop [data-do="fillcopy"]'), run: () => tap('.dpop [data-do="fillcopy"]') },
    { ch: 3, id: "use", once: true, wait: () => !!$(".docb .adp"), run: () => tap(".docb .adp") },
    { ch: 3, id: "tozhihu", once: true, run: () => tap('.dock [data-do="tozhihu"]') },
  ];
  const ran = new Set();
  const isDone = s => s.once ? ran.has(s.id) : s.done();
  let stepping = false;
  /* 走下一步。返回 false 表示这一章的步骤都走完了 */
  async function next(ch) {
    if (stepping) return true;
    if (busy) { rush = true; return true; } /* AI 还在跑：再按一下是快进 */
    const s = STEPS.find(s => (!ch || s.ch === ch) && !isDone(s));
    if (!s) return false;
    if (s.wait && !s.wait()) { ran.add(s.id); return next(ch); } /* 前面的条件不在（比如手动走了别的路），跳过这一步 */
    stepping = true;
    try {
      const ok = await s.run(); if (s.once || !ok) ran.add(s.id); await new Promise(r => setTimeout(r, 380));
      /* 替你点完以后把光标从输入框里拿出来，不然方向键会被当成在写字 */
      const f = document.activeElement; if (f && /^(TEXTAREA|INPUT)$/.test(f.tagName)) f.blur();
    } finally { stepping = false; }
    return true;
  }

  /* ---------- 从某一章直接开始：打开时一次备好前面的状态 ---------- */
  async function seed(ch) {
    if (ch < 2) return;
    ZX.login();
    const t = S.token;
    await ZX.connectAI(t);
    await grant("notion");
    for (const f of D.FILES) await ZX.post(`/api/s/${t}/files`, { name: f.name, text: f.text });
    filed = true;
    note("已添加连接器「知新」");
    if (ch >= 3) {
      await T("start_topic_search"); await T("list_connected_sources");
      await T("read_connected_source", { kind: "file", id: "f1" });
      await T("submit_experience_card", D.CARD);
      await T("find_zhihu_questions", { queries: D.QUERIES });
      for (const id of D.LOOKED) await T("get_question_answers", { question_id: id });
      await T("submit_topic_matches", { matches: D.MATCHES });
      push(h("div", "zx-me", esc(ASK)));
      push(h("div", "zx-ai", `<p class="zx-out">整理好了：5 条经历，配到 7 个知乎提问，都在知新网页上。想答哪个，点「写回答」。</p>`));
      ["life", "work"].forEach(id => ran.add(id));
    }
    Object.assign(S, { view: "home", tab: ch >= 3 ? "mine" : null });
    save();
    await loadMe(); await refresh();
  }

  window.Demo = { next, seed, show, isDone, chapters: 3, busy: () => !!busy, fast: () => { rush = true; }, steps: STEPS };
})();
