/* 时间线：讲解页和产品演示按 SCRIPT 的顺序排好，从头到尾只按“下一步”。每按一下画面都会动：
   两段演示挨着时，前一段走完的那一下直接走后一段的第一步；AI 在跑、这一段又走完了，那一下是去下一页讲解，回来时那一轮刚好收尾。
   键盘：→ / 空格 / 回车 / PageDown 下一步（演示里是替你点下一个按钮；AI 正在跑时再按是快进），← / PageUp 上一步，
   G 目录（数字键 1–9 直接跳），N 逐字稿，T 计时归零，F 全屏。翻页笔发的是 PageDown / PageUp。 */
(() => {
  const TL = SCRIPT, $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const dk = $("#dk"), stage = $(".dk-stage"), desk = $("#desk"), bar = $("#dk-bar"), notes = $("#dk-notes"), toc = $("#dk-toc"), site = $("#site"), site2 = $("#site2");
  const where = bar.querySelector(".where"), clock = bar.querySelector(".clock");
  const sec = id => dk.querySelector(`.dk-s[data-id="${id}"]`);
  $$("img[data-img]").forEach(e => { e.src = (window.DK_IMG || {})[e.dataset.img] || ""; });
  /* “亮点一”那页的 176 个点：第一排 22 个亮着，颜色沿网页那条渐变走 */
  const RAMP = [[226, 120, 45], [237, 99, 54], [236, 87, 78], [222, 88, 110], [197, 97, 147], [157, 107, 190], [94, 111, 243]];
  const ramp = t => { const x = t * (RAMP.length - 1), i = Math.min(RAMP.length - 2, Math.floor(x)), f = x - i; return "rgb(" + RAMP[i].map((c, k) => Math.round(c + (RAMP[i + 1][k] - c) * f)).join(",") + ")"; };
  $$(".dots").forEach(e => { e.innerHTML = Array.from({ length: 176 }, (_, i) => i < 22 ? `<i style="background:${ramp(i / 21)}"></i>` : "<i></i>").join(""); });
  const fit = () => stage.style.setProperty("--k", Math.min(innerWidth / 1600, innerHeight / 900));
  addEventListener("resize", fit); fit();

  let at = 0, step = 0, t0 = 0, ready = false;
  const item = () => TL[at];
  const label = it => it.kind === "demo" ? "演示 · " + it.name : it.name;
  /* 逐字稿面板里的提词：现在说哪一句，说完按 → 会出现什么 */
  const coming = it => it.kind === "demo" && ready ? Demo.steps.find(s => s.ch === it.ch && !Demo.isDone(s)) : null;
  const line = it => { if (it.kind !== "demo") return it.beats[step][0]; if (!ready) return it.say; const s = coming(it); return s ? (it.cues[s.id] || [])[0] || "" : it.after || ""; };
  const upcoming = it => {
    if (!ready) return "";
    if (it.kind !== "demo") return "说完按 →：" + (step < it.steps ? it.beats[step][1] : "下一段");
    const s = coming(it);
    if (Demo.busy()) return s ? "AI 正在跑，等它跑完再按 →（再按一下是快进）" : "说完按 →：去下一页讲，AI 在后台接着跑";
    return "说完按 →：" + (s ? (it.cues[s.id] || [])[1] || "" : "下一段");
  };
  function paint() {
    const it = item(), demo = it.kind === "demo";
    dk.classList.toggle("away", demo);
    $$(".dk-s").forEach(s => s.classList.toggle("on", !demo && s.dataset.id === it.id));
    if (!demo) sec(it.id).dataset.step = step;
    where.textContent = label(it);
    notes.querySelector("p").textContent = line(it);
    notes.querySelector("em").textContent = upcoming(it);
    toc.querySelectorAll("button").forEach((b, i) => b.classList.toggle("cur", i === at));
    try { history.replaceState(null, "", "#go=" + at); } catch (e) {}
  }
  const go = (n, s = 0) => { at = Math.max(0, Math.min(TL.length - 1, n)); step = s; paint(); };
  /* 从讲解页切进产品：桌面从下面升上来 */
  const rise = () => { desk.classList.remove("enter"); void desk.offsetWidth; desk.classList.add("enter"); };
  /* 进到某一段时要顺带做的事：回到演示，后台那一轮收尾（等它交完才接下一下按键，结果一定在）；讲到“内置的知新”，那一块里的知新开始读 */
  const arrive = async from => {
    const it = item();
    if (it.kind === "demo" && from.kind !== "demo") { rise(); if (ready) await Demo.back(); paint(); }
    if (it.id === "agent" && window.AgentDemo) AgentDemo.play();
  };
  const fwd = () => { const from = item(); go(at + 1); return arrive(from); };
  let moving = false;
  async function next() {
    if (moving) return; moving = true;
    try {
      if (!t0) t0 = Date.now();
      const it = item();
      if (it.kind === "demo") {
        if (!ready) return;
        let more = await Demo.next(it.ch);
        /* 这一段走完了、下一段还是演示：这一下直接走下一段的第一步，不留一下“按了画面不动” */
        while (!more && at < TL.length - 1 && TL[at + 1].kind === "demo") { go(at + 1); more = await Demo.next(item().ch); }
        if (!more && at < TL.length - 1) await fwd(); else paint();
      } else if (step < (it.steps || 0)) { step++; paint(); }
      else if (at < TL.length - 1) await fwd();
    } finally { moving = false; }
  }
  function prev() {
    const it = item();
    if (it.kind === "slide" && step > 0) { step--; paint(); return; }
    if (at > 0) { const p = TL[at - 1]; go(at - 1, p.kind === "slide" ? (p.steps || 0) : 0); }
  }
  /* 跳到某一段：演示要先备好前面的状态，所以重新打开一次 */
  function jump(n) { location.hash = "#go=" + n; location.reload(); }

  toc.innerHTML = TL.map((it, i) => `${it.backup && !TL[i - 1].backup ? "<hr>" : ""}<button type="button" data-n="${i}"><kbd>${i < 9 ? i + 1 : ""}</kbd>${label(it)}</button>`).join("");
  toc.addEventListener("click", ev => { const b = ev.target.closest("[data-n]"); if (b) jump(+b.dataset.n); });
  const tick = () => {
    const s = t0 ? Math.floor((Date.now() - t0) / 1000) : 0;
    clock.textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
    clock.classList.toggle("warn", s >= 270 && s < 300); clock.classList.toggle("over", s >= 300);
    if (!notes.hidden) notes.querySelector("em").textContent = upcoming(item());
  };
  const zero = () => { t0 = 0; tick(); };
  bar.addEventListener("click", ev => {
    const b = ev.target.closest("[data-dk]"); if (!b) return;
    ({ prev, next, toc: () => { toc.hidden = !toc.hidden; notes.hidden = true; }, time: zero })[b.dataset.dk]();
  });
  setInterval(tick, 500);

  /* 键盘：外面这一层和右边那块里的网页都把按键交到这里 */
  function key(ev) {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const t = ev.target, typing = t && /^(TEXTAREA|INPUT)$/.test(t.tagName || "") && !t.readOnly;
    const k = ev.key, stop = () => { ev.preventDefault(); ev.stopPropagation(); };
    if (k === "PageDown") { stop(); next(); return; }
    if (k === "PageUp") { stop(); prev(); return; }
    if (typing) { if (k === "Escape") t.blur(); return; } /* 在回答页里写字时，其余按键都归写字；Esc 退出写字 */
    if (k === "ArrowRight" || k === " " || k === "Enter") { stop(); next(); }
    else if (k === "ArrowLeft") { stop(); prev(); }
    else if (k === "n" || k === "N") { notes.hidden = !notes.hidden; toc.hidden = true; paint(); }
    else if (k === "g" || k === "G") { toc.hidden = !toc.hidden; notes.hidden = true; }
    else if (k === "Escape") { toc.hidden = true; notes.hidden = true; }
    else if (k === "t" || k === "T") zero();
    else if (k === "f" || k === "F") { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); }
    else if (/^[1-9]$/.test(k) && +k <= TL.length) jump(+k - 1);
    else return;
    ev.stopPropagation();
  }
  addEventListener("keydown", key, true);
  window.Deck = { go, next, prev, jump, key, at: () => at };

  /* 打开时：带着 #go=N 就从那一段开始，演示备到那一段该有的状态 */
  const m = /[#&]go=(\d+)/.exec(location.hash), n0 = m ? Math.min(TL.length - 1, +m[1]) : 0;
  if (TL[n0].kind === "slide") go(n0);
  window.onDemoReady = async () => {
    /* 有的图标里带着 id（遮罩、渐变），同一个图标放了好几处，每处的 id 要各不相同，不然藏起来的那一页会连带把别处的也遮掉 */
    $$("[data-icon]").forEach((e, n) => { e.innerHTML = ((window.DK_ICON || {})[e.dataset.icon] || "").replace(/\bid="([^"]+)"/g, `id="$1-${n}"`).replace(/url\(#([^)]+)\)/g, `url(#$1-${n})`).replace(/href="#([^"]+)"/g, `href="#$1-${n}"`); });
    let last = 0;
    for (let i = 0; i < n0; i++) if (TL[i].kind === "demo") last = TL[i].ch;
    const ch = TL[n0].kind === "demo" ? TL[n0].ch : last ? Math.min(Demo.chapters, last + 1) : 0;
    if (ch >= 2) await Demo.seed(ch);
    ready = true;
    go(n0, TL[n0].kind === "slide" ? step : 0);
    /* 讲解页“内置的知新”里的那一块：同一份网页再开一份（名字是 zx-agent，director.js 认这个名字），等前面这一份备好了再开 */
    if (site2) site2.srcdoc = window.PAGE_SRC;
  };
  window.onAgentReady = () => { if (item().id === "agent") AgentDemo.play(); };
  site.srcdoc = window.PAGE_SRC;
})();
