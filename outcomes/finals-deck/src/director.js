/* 离线演示的“导演”，跑在右边那块真网页这一侧。网页还是 main 上那份，点什么都是它自己的逻辑；这里只做三件事：
   1. 该出网的地方接住：codex:// 和外部链接不跳走，应用授权直接算成功，上传文件用预设的三份。
   2. 驱动左边那个模拟的 ChatGPT 窗口：作者把那句话交给它以后，按真实运行时的顺序调用知新连接器的工具，交回 data.js 里预设的内容，
      交上来的每一条都由真的服务端规则核对后才显示在网页上。
   3. 一键走下一步（Demo.next）：按预设路线替演示的人点下一个按钮，手动点也一样能走。 */
(() => {
  const P = window.parent, pd = P.document, D = ZX.D, QID = D.QS[D.MAIN].question_id;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const h = (tag, cls, html, doc = document) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const g = (tag, cls, html) => h(tag, cls, html, pd); /* ChatGPT 窗口里的元素建在外面那一层 */
  const I = name => P.STAGE_ICON(name);
  const pause = ms => new Promise(r => setTimeout(r, ms));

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

  /* ---------- 左边的 ChatGPT 窗口 ---------- */
  const desk = pd.getElementById("desk"), thread = pd.getElementById("gpt-thread"), box = pd.getElementById("gpt-box");
  pd.querySelector(".gpt-title").textContent = D.GPT.title;
  pd.querySelector(".gpt-logo").innerHTML = ICON.chatgpt;
  pd.querySelector(".gpt-in .ph").textContent = D.GPT.placeholder;
  pd.querySelector(".gpt-row .model").innerHTML = `${esc(D.GPT.model)}<s>${esc(D.GPT.effort)}</s>`;
  const show = on => desk.classList.toggle("gpt-on", on);
  const down = () => thread.scrollTo({ top: thread.scrollHeight, behavior: rush ? "auto" : "smooth" });
  const push = el => { thread.appendChild(el); down(); return el; };
  const note = text => push(g("p", "g-sys", esc(text)));
  const mine = text => push(g("div", "g-me", esc(text)));
  async function say(text) { /* 那句话先出现在输入框里，再发出去 */
    if (!desk.classList.contains("gpt-on")) { show(true); await sleep(650); }
    box.classList.add("on");
    const tx = box.querySelector(".tx"); tx.textContent = "";
    for (const ch of text) { tx.textContent += ch; if (!rush) await sleep(12); }
    await sleep(420);
    tx.textContent = ""; box.classList.remove("on");
    mine(text);
  }
  const answer = o => g("div", "g-ai", o.ps.map(p => `<p>${p}</p>`).join("") + (o.list ? `<ul>${o.list.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : "") + (o.after ? `<p>${o.after}</p>` : "")
    + `<a href="#" data-g="site">${esc(o.link)}</a><div class="g-acts">${["copy", "thumb", "sound", "share", "more"].map(n => `<span data-i="${n}">${I(n)}</span>`).join("")}</div>`);
  const worked = took => `<b><span>Worked for ${esc(took)}</span><i data-i="chevr">${I("chevr")}</i></b>`;
  /* 一轮工作：做的时候一步一行（小字是这一步调用的知新工具）；做完收成一行“Worked for …”，点一下能再展开 */
  async function work(steps, took, out) {
    const blk = push(g("div", "g-work run", `<b><span>Working…</span></b><div class="g-steps"></div>`)), list = blk.querySelector(".g-steps");
    for (const s of steps) {
      const row = g("div", "g-step run", `<i></i><span>${esc(s.text)}</span>${s.tool ? `<code>知新 · ${s.tool}</code>` : ""}`);
      list.appendChild(row); down();
      await sleep(s.ms || 900);
      if (s.run) await s.run();
      row.classList.remove("run"); row.classList.add("ok");
      await refresh();
    }
    await sleep(350);
    blk.classList.remove("run"); blk.querySelector("b").outerHTML = worked(took);
    push(answer(out));
  }
  thread.addEventListener("click", ev => {
    if (ev.target.closest("[data-g]")) ev.preventDefault();
    const w = ev.target.closest(".g-work"); if (w && ev.target.closest("b")) w.classList.toggle("open");
  });
  const T = (name, args) => ZX.tool(S.token, name, args || {});
  let busy = null; /* 正在跑的那一轮；同时只跑一轮 */
  const run = (name, fn) => { if (busy) return busy; busy = (async () => { try { await fn(); } catch (e) { console.error("demo", name, e); note("这一步没走通：" + e.message); } finally { busy = null; rush = false; } })(); return busy; };
  const stepsOf = (round, tools) => D.GPT.steps[round].map((text, n) => ({ text, ...(tools[n] || {}) }));

  const ROUNDS = {
    /* 在 ChatGPT 的 Plugins 页里加上连接器 */
    link: () => run("link", async () => {
      show(true); await sleep(800);
      /* 设置里“添加自定义连接器”的那一张：填好、添加，然后收起 */
      const sheet = g("div", "g-sheet", `<div class="g-plug"><b>添加自定义连接器</b><label>名称<span>知新</span></label><label>MCP 服务器地址<span class="mono">https://zhihu.tanghao.space/mcp/${esc(String(S.token).slice(0, 6))}…</span></label><label>认证<span>No authentication</span></label><span class="add">添加</span></div>`), card = sheet.firstChild;
      pd.querySelector(".gpt-w").appendChild(sheet);
      await sleep(1400);
      await ZX.connectAI(S.token);
      card.classList.add("ok"); card.querySelector(".add").textContent = "已添加";
      await refresh();
      await sleep(1100);
      sheet.classList.add("out"); setTimeout(() => sheet.remove(), 400);
    }),
    /* 整理经历、配提问 */
    topics: text => run("topics", async () => {
      await say(text);
      /* 没走“放进三份文件”那一步就开始了（比如连上 ChatGPT 后先点了弹出的「放入输入框」，或「猜你想答」里的「去回答」）：先放进去，下面要读 */
      if (!(R().files || []).length) { filed = false; await addFiles(); }
      await work(stepsOf("topics", [
        { tool: "start_topic_search", ms: 1300, run: () => T("start_topic_search") },
        { tool: "list_connected_sources", ms: 800, run: () => T("list_connected_sources") },
        { tool: "read_connected_source", ms: 800, run: () => T("read_connected_source", { kind: "file", id: R().files.find(f => f.name === D.FILES[0].name).id }) },
        { tool: "read_connected_source", ms: 700 },
        { tool: "submit_experience_card", ms: 1500, run: () => T("submit_experience_card", D.CARD) },
        { tool: "find_zhihu_questions", ms: 1300, run: () => T("find_zhihu_questions", { queries: D.QUERIES }) },
        { tool: "get_question_answers", ms: 1500, run: async () => { for (const id of D.LOOKED) await T("get_question_answers", { question_id: id }); } },
        { tool: "submit_topic_matches", ms: 900, run: () => T("submit_topic_matches", { matches: D.MATCHES }) },
      ]), D.GPT.took.topics, D.GPT.out.topics);
    }),
    /* 回到当时的对话取细节 */
    details: text => run("details", async () => {
      await say(text);
      await work(stepsOf("details", [
        { tool: "get_writing_task", ms: 900, run: () => T("get_writing_task") },
        { ms: 1500 },
        { tool: "submit_writing_details", ms: 1000, run: () => T("submit_writing_details", D.DETAIL) },
      ]), D.GPT.took.details, D.GPT.out.details);
    }),
    /* 按回答页上的评论补细节 */
    supplement: text => run("supplement", async () => {
      await say(text);
      const ids = async () => (((await ZX.storage(S.token).get("asks")) || {})[QID] || []).filter(a => a.status === "pending" || a.status === "running").map(a => a.id);
      for (let i = 0; i < 20 && !(await ids()).length; i++) await pause(100); /* 等网页把评论存上来 */
      let got = [];
      await work(stepsOf("supplement", [
        { tool: "get_writing_task", ms: 900, run: async () => { got = await ids(); await T("get_writing_task"); } },
        { ms: 1300 },
        { tool: "submit_writing_details", ms: 900, run: () => T("submit_writing_details", D.ADDS(got)) },
      ]), D.GPT.took.supplement, D.GPT.out.supplement);
    }),
  };

  /* 作者在网页上把话交给 AI 的几个按钮：点了就让左边的 ChatGPT 开始那一轮 */
  document.addEventListener("click", ev => {
    const el = ev.target.closest && ev.target.closest("[data-do]");
    if (!el) return;
    const act = el.dataset.do, text = el.dataset.text || "";
    if (act === "copy" && el.closest("#panel") && S.panel === "agent" && !R().connected) ROUNDS.link();
    else if ((act === "opened" || act === "copy") && el.dataset.then === "notesin") ROUNDS.topics(text || ASK);
    else if (act === "recall" || ((act === "opened" || act === "copy") && el.dataset.then === "deepin")) ROUNDS.details(text || `用知新继续回答知乎上“${D.QS[D.MAIN].title}”这个提问`);
    else if (act === "fillcopy") { const q = answering(); ROUNDS.supplement(q ? fillSay(q, Math.max(1, pendingOf(q).length)) : "用知新按评论补细节"); }
  });

  /* ---------- 一键走下一步 ---------- */
  const ring = h("div", "zxring"); document.body.appendChild(ring);
  async function tap(target) {
    /* 网页隔几秒会重画一次，所以点之前再找一遍，免得点在已经被换掉的按钮上 */
    const find = () => typeof target === "function" ? target() : typeof target === "string" ? $(target) : target;
    let el = find();
    if (!el) return false;
    const r0 = el.getBoundingClientRect();
    if (r0.top < 70 || r0.bottom > innerHeight - 90) { el.scrollIntoView({ block: "center", behavior: "smooth" }); await pause(520); }
    const r = el.getBoundingClientRect();
    ring.style.left = r.left + r.width / 2 + "px"; ring.style.top = r.top + r.height / 2 + "px";
    ring.classList.remove("go"); void ring.offsetWidth; ring.classList.add("go");
    await pause(300);
    if (!el.isConnected) el = find();
    if (!el) return false;
    el.click();
    return true;
  }
  const byText = (sel, text) => $$(sel).find(e => (e.textContent || "").includes(text));
  const waitFor = async (fn, ms = 4000) => { for (let t = 0; t < ms; t += 100) { const v = fn(); if (v) return v; await pause(100); } return null; };
  const doc = () => { const q = answering(); return (q && docOf(q)) || []; };
  const items = () => doc().flatMap(s => s.items);
  const took = text => items().some(i => i.t === "p" && (i.x || "").includes(text.slice(0, 12)));
  const put = kind => items().some(i => i.t === "m" && i.a && i.a.kind === kind);
  const secOf = n => (doc()[n] || {}).k;
  const ready = () => !!(R().details || {})[QID];
  /* 在第二节末尾留一条评论：@ → 选 AI → 一个字一个字写出来 → 回车 */
  async function comment() {
    const k = secOf(1); if (!k) return false;
    const line = $(`[data-w="${CSS.escape(k)}"]`);
    if (line) { line.scrollIntoView({ block: "center", behavior: "smooth" }); await pause(500); }
    startAt({ k, after: "$end" }); await pause(650);
    atPick(); await pause(350);
    for (const ch of D.ASK_TEXT) { const cin = $("#cin"); if (!cin) break; cin.value += ch; cin.dispatchEvent(new Event("input", { bubbles: true })); await pause(34); }
    await pause(450);
    atDone();
    return true;
  }
  const hasAsk = () => items().some(i => i.t === "c" || i.t === "box");
  const peekPut = async name => { if (!(await tap(() => byText(".docb .cap", name)))) return false; await pause(1300); return tap('[data-do="capin"]'); };
  const STEPS = [
    /* 一、落地页和登录 */
    { ch: 1, id: "login", done: () => S.view !== "welcome", run: () => tap(".hero button") },
    /* 二、连接 */
    { ch: 2, id: "ai-panel", done: () => !!R().connected || S.panel === "agent", run: () => tap('.slot[data-id="agent"]') },
    { ch: 2, id: "ai-link", done: () => !!R().connected, run: () => tap('#panel [data-do="copy"]') },
    { ch: 2, id: "app-panel", done: () => !!R().notion_connected || S.panel === "app", run: () => tap('.slot[data-id="app"]') },
    { ch: 2, id: "notion", done: () => !!R().notion_connected, run: () => tap('#panel [data-do="notion"]') },
    { ch: 2, id: "file-panel", done: () => (R().files || []).length > 0 || S.panel === "file", run: () => tap('.slot[data-id="file"]') },
    { ch: 2, id: "files", done: () => (R().files || []).length > 0, run: () => tap('#panel [data-do="choose"]') },
    /* 三、经历和提问 */
    { ch: 3, id: "go", done: () => !!R().started || S.panel === "go", run: () => tap('[data-do="find"]') },
    { ch: 3, id: "ask", done: () => !!R().started, run: () => tap('#panel [data-do="opened"]') },
    { ch: 3, id: "life", once: true, wait: () => !!R().matches, run: () => tap(() => byText('[data-do="select"]', D.PICK.life)) },
    { ch: 3, id: "work", once: true, wait: () => !!R().matches, run: async () => { const ok = await tap(() => byText('[data-do="select"]', D.PICK.work)); window.scrollTo({ top: 0, behavior: "smooth" }); return ok; } },
    /* 四、回答 */
    { ch: 4, id: "pick", done: () => !!S.ans, wait: () => !!R().matches, run: async () => (await tap(`[data-do="pick"][data-id="${QID}"]`)) || tap('[data-do="pick"]') },
    { ch: 4, id: "recall", done: () => ready() || !!(R().task && R().task.id === QID), wait: () => !!S.ans, run: () => tap('[data-do="recall"]') },
    { ch: 4, id: "take", done: () => took(D.PICK.take), wait: ready, run: () => tap(() => byText(".docb .fact", D.PICK.take.slice(0, 14))) },
    { ch: 4, id: "cap", once: true, wait: ready, run: () => tap(() => byText(".docb .cap", D.PICK.table)) },
    { ch: 4, id: "capin", done: () => put("table"), wait: () => !!$('[data-do="capin"]'), run: () => tap('[data-do="capin"]') },
    { ch: 4, id: "comment", done: hasAsk, wait: ready, run: comment },
    { ch: 4, id: "fill", once: true, wait: hasAsk, run: async () => { const pop = '.dpop [data-do="fillcopy"]'; if (!$(pop) && !(await tap('[data-do="fill"]'))) return false; if (!(await waitFor(() => $(pop), 2500))) return false; await pause(600); return tap(pop); } },
    { ch: 4, id: "use", once: true, wait: () => !!$(".docb .adp"), run: () => tap(".docb .adp") },
    /* 往下还有两种素材：图片和链接，各是点开看一眼、再放入 */
    { ch: 4, id: "image", done: () => put("image"), wait: ready, run: () => peekPut(D.PICK.image) },
    { ch: 4, id: "link", done: () => put("link"), wait: ready, run: () => peekPut(D.PICK.link) },
    { ch: 4, id: "tozhihu", once: true, run: () => tap('.dock [data-do="tozhihu"]') },
  ];
  const ran = new Set(), skipped = new Set();
  const isDone = s => skipped.has(s.id) || (s.once ? ran.has(s.id) : s.done());
  let stepping = false;
  /* 走下一步。返回 false 表示这一章的步骤都走完了 */
  async function next(ch) {
    if (stepping) return true;
    if (busy) { rush = true; return true; } /* AI 还在跑：再按一下是快进 */
    const s = STEPS.find(s => (!ch || s.ch === ch) && !isDone(s));
    if (!s) return false;
    if (s.wait && !s.wait()) { skipped.add(s.id); return next(ch); } /* 前面的条件不在（比如手动走了别的路），跳过这一步 */
    stepping = true;
    try {
      const ok = await s.run(); if (s.once || !ok) ran.add(s.id); await pause(380);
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
    if (ch >= 3) {
      await ZX.connectAI(t);
      await grant("notion");
      for (const f of D.FILES) await ZX.post(`/api/s/${t}/files`, { name: f.name, text: f.text });
      filed = true;
      show(true);
    }
    if (ch >= 4) {
      await T("start_topic_search"); await T("list_connected_sources");
      await T("read_connected_source", { kind: "file", id: "f1" });
      await T("submit_experience_card", D.CARD);
      await T("find_zhihu_questions", { queries: D.QUERIES });
      for (const id of D.LOOKED) await T("get_question_answers", { question_id: id });
      await T("submit_topic_matches", { matches: D.MATCHES });
      mine(ASK);
      push(g("div", "g-work", worked(D.GPT.took.topics)));
      push(answer(D.GPT.out.topics));
      ["life", "work"].forEach(id => ran.add(id));
    }
    Object.assign(S, { view: "home", tab: ch >= 4 ? "mine" : null });
    save();
    await loadMe(); await refresh();
  }

  /* 光标在网页里时，按键也交给外面的时间线 */
  addEventListener("keydown", ev => { if (P.Deck && P.Deck.key) P.Deck.key(ev); }, true);

  P.DK_ICON = ICON;
  P.Demo = { next, seed, isDone, chapters: 4, busy: () => !!busy || stepping, fast: () => { rush = true; }, steps: STEPS };
  if (P.onDemoReady) P.onDemoReady();
})();
