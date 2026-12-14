/* 讲解层和时间线：讲解页、Demo 段落按 SCRIPT 的顺序走。
   键盘：→ / 空格 / PageDown 下一步（Demo 里是替你点下一个按钮；AI 正在跑时再按是快进），← / PageUp 上一步，
   Tab 在讲解和 Demo 之间切换，G 目录（数字键直接跳），N 逐字稿，F 全屏，T 计时归零。翻页笔发的是 PageDown / PageUp。 */
(() => {
  /* 讲解层放在自己的一层里（shadow DOM），样式和真网页互不影响；颜色、字体用的还是网页的那套变量 */
  const host = document.createElement("div"); host.id = "dk-host"; document.body.appendChild(host);
  const root = host.attachShadow({ mode: "open" }); root.appendChild(document.getElementById("dk-tpl").content.cloneNode(true));
  const TL = SCRIPT, $ = s => root.querySelector(s);
  const dk = $("#dk"), stage = $(".dk-stage"), bar = $("#dk-bar"), notes = $("#dk-notes"), toc = $("#dk-toc");
  const sec = id => dk.querySelector(`.dk-s[data-id="${id}"]`);
  root.querySelectorAll(".dk-ic[data-icon]").forEach(e => { e.innerHTML = ICON[e.dataset.icon] || ""; });
  root.querySelectorAll("img[data-img]").forEach(e => { e.src = (window.DK_IMG || {})[e.dataset.img] || ""; });
  const fit = () => stage.style.setProperty("--k", Math.min(innerWidth / 1600, innerHeight / 900));
  addEventListener("resize", fit); fit();

  let at = 0, step = 0, peek = false, cue = "", t0 = 0;
  const item = () => TL[at];
  const inDemo = () => peek || item().kind === "demo";
  function paint() {
    const it = item(), demo = inDemo();
    dk.classList.toggle("away", demo);
    dk.dataset.at = it.kind === "slide" ? it.id : "";
    dk.querySelectorAll(".dk-s").forEach(s => s.classList.toggle("on", !demo && it.kind === "slide" && s.dataset.id === it.id));
    if (it.kind === "slide") sec(it.id).dataset.step = step;
    bar.querySelector(".where b").textContent = it.kind === "demo" ? `${it.ch}　${it.name}` : it.name;
    bar.querySelector(".where em").textContent = demo ? (cue || it.title || "") : "";
    bar.classList.toggle("cue", demo && !!(cue || it.title));
    bar.querySelector('[data-dk="swap"]').textContent = demo ? "讲解" : "Demo";
    notes.querySelector("p").textContent = it.say || "";
    toc.querySelectorAll("button").forEach((b, i) => b.classList.toggle("cur", i === at));
    if (!demo) Demo.show(false);
    try { history.replaceState(null, "", "#go=" + at); } catch (e) {}
  }
  const chapEl = $("#dk-chap"); let chapT = 0;
  const chapOff = () => { clearTimeout(chapT); chapEl.classList.remove("on"); };
  /* 往前走进 Demo 的一章：章名闪一下（约两秒，或者再按一下）就让开 */
  const chap = it => { chapEl.querySelector("i").textContent = it.ch; chapEl.querySelector("em").textContent = it.name; chapEl.querySelector("b").textContent = it.title || ""; chapEl.classList.add("on"); clearTimeout(chapT); chapT = setTimeout(chapOff, 1900); };
  const go = (n, s = 0) => { at = Math.max(0, Math.min(TL.length - 1, n)); step = s; peek = false; cue = ""; chapOff(); paint(); };
  const fwd = () => { go(at + 1); if (item().kind === "demo") chap(item()); };
  const cueOf = id => { for (const it of TL) if (it.cues && it.cues[id]) return it.cues[id]; return ""; };
  let moving = false;
  async function next() {
    if (moving) return; moving = true;
    try {
      if (!t0) t0 = Date.now();
      chapOff();
      const it = item();
      if (inDemo()) {
        const ch = peek ? 0 : it.ch;
        const before = Demo.steps.find(s => (!ch || s.ch === ch) && !Demo.isDone(s));
        if (before && !Demo.busy()) { cue = cueOf(before.id) || cue; paint(); } /* 先换提词，再替你点 */
        const more = await Demo.next(ch);
        if (!more && !peek && at < TL.length - 1) fwd();
      } else if (step < (it.steps || 0)) { step++; paint(); }
      else if (at < TL.length - 1) fwd();
    } finally { moving = false; }
  }
  function prev() {
    const it = item();
    if (peek) { peek = false; paint(); return; }
    if (it.kind === "slide" && step > 0) { step--; paint(); return; }
    if (at > 0) { const p = TL[at - 1]; go(at - 1, p.kind === "slide" ? (p.steps || 0) : 0); }
  }
  /* 讲解和 Demo 之间自由切换：讲解页上按一下，直接看到 Demo 现在的样子；再按回来 */
  function swap() {
    if (item().kind === "demo") { let n = at; while (n > 0 && TL[n].kind !== "slide") n--; go(n, TL[n].steps || 0); }
    else { peek = !peek; paint(); }
  }
  /* 跳到某一段：Demo 要先备好前面的状态，所以重新打开一次 */
  function jump(n) { location.hash = "#go=" + n; location.reload(); }

  toc.innerHTML = TL.map((it, i) => `<button type="button" data-n="${i}"><kbd>${i < 9 ? i + 1 : ""}</kbd>${it.kind === "demo" ? "Demo · " : ""}${it.name}</button>`).join("");
  toc.addEventListener("click", ev => { const b = ev.target.closest("[data-n]"); if (b) jump(+b.dataset.n); });
  bar.addEventListener("click", ev => {
    const b = ev.target.closest("[data-dk]"); if (!b) { if (ev.target.closest(".where")) toc.hidden = !toc.hidden; return; }
    ({ prev, next, swap, time: () => { t0 = Date.now(); tick(); } })[b.dataset.dk]();
  });
  const tick = () => {
    const c = bar.querySelector(".clock"), s = t0 ? Math.floor((Date.now() - t0) / 1000) : 0;
    c.textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
    c.classList.toggle("warn", s >= 270 && s < 300); c.classList.toggle("over", s >= 300);
  };
  setInterval(tick, 500);

  addEventListener("keydown", ev => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const typing = /^(TEXTAREA|INPUT)$/.test(ev.target.tagName) && !ev.target.readOnly;
    const k = ev.key;
    if (k === "Tab") { ev.preventDefault(); ev.stopPropagation(); swap(); return; }
    if (k === "PageDown") { ev.preventDefault(); ev.stopPropagation(); next(); return; }
    if (k === "PageUp") { ev.preventDefault(); ev.stopPropagation(); prev(); return; }
    if (typing) { if (k === "Escape") ev.target.blur(); return; } /* 在回答页里写字时，其余按键都归写字；Esc 退出写字 */
    if (k === "ArrowRight" || k === " " || k === "Enter") { ev.preventDefault(); ev.stopPropagation(); next(); }
    else if (k === "ArrowLeft") { ev.preventDefault(); ev.stopPropagation(); prev(); }
    else if (k === "n" || k === "N") notes.hidden = !notes.hidden;
    else if (k === "g" || k === "G") toc.hidden = !toc.hidden;
    else if (k === "t" || k === "T") { t0 = Date.now(); tick(); }
    else if (k === "f" || k === "F") { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); }
    else if (/^[1-9]$/.test(k) && +k <= TL.length) jump(+k - 1);
    else return;
    ev.stopPropagation();
  }, true);

  /* 打开时：带着 #go=N 就从那一段开始，Demo 备到那一段该有的状态 */
  (async () => {
    const m = /[#&]go=(\d+)/.exec(location.hash), n = m ? Math.min(TL.length - 1, +m[1]) : 0;
    let ch = 0;
    for (let i = 0; i <= n; i++) if (TL[i].kind === "demo") ch = TL[i].ch;
    if (n > 0 && TL[n].kind === "slide" && TL.slice(0, n).some(it => it.kind === "demo")) ch = Demo.chapters; /* 讲解页在 Demo 之后：Demo 备到最后一章开头 */
    if (ch >= 2) await Demo.seed(ch);
    go(n);
  })();
  window.Deck = { go, next, prev, swap, jump };
})();
