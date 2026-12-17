/* 桌面那一层：两个窗口上的小图标，和整块跟着屏幕宽度等比缩放 */
(() => {
  const P = {
    sidebar: '<rect x="3.5" y="4.5" width="17" height="15" rx="3.5"/><path d="M9.5 4.500v15"/>',
    left: '<path d="M14.5 6l-6 6 6 6"/>', right: '<path d="M9.5 6l6 6-6 6"/>',
    compose: '<path d="M12 5H7.500A2.5 2.5 0 0 0 5 7.500v9A2.5 2.5 0 0 0 7.5 19h9a2.5 2.5 0 0 0 2.5-2.500V12"/><path d="M17.5 4.500l2 2-7.5 7.5-2.8.8.8-2.800z"/>',
    chev: '<path d="M6 9.500l6 5.5 6-5.5"/>', chevr: '<path d="M9.5 6l6 6-6 6"/>',
    share: '<path d="M12 15V4.500M8 8l4-4 4 4M5 13v4.500A1.5 1.5 0 0 0 6.5 19h11a1.5 1.5 0 0 0 1.5-1.500V13"/>',
    list: '<circle cx="5.5" cy="7" r="1.6"/><circle cx="5.5" cy="17" r="1.6"/><path d="M10 7h9.500M10 17h9.5"/>',
    panel: '<rect x="3.5" y="4.5" width="17" height="15" rx="3.5"/><path d="M14.5 4.500v15"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M6.5 6.500l11 11M17.5 6.500l-11 11"/>',
    mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.500a6.5 6.5 0 0 0 13 0M12 18v2.5"/>',
    wave: '<path d="M7 9.500v5M10.3 6.500v11M13.7 8.500v7M17 10.500v3"/>', up: '<path d="M12 18.500V6M6.5 11.500L12 6l5.5 5.5"/>',
    reload: '<path d="M19 12a7 7 0 1 1-2.1-5"/><path d="M19.5 4.500v4h-4"/>',
    tune: '<path d="M5 8.500h8M17 8.500h2M5 15.500h2M11 15.500h8"/><circle cx="15" cy="8.5" r="2"/><circle cx="9" cy="15.5" r="2"/>',
    star: '<path d="M12 4.500l2.3 4.7 5.2.800-3.8 3.6.900 5.2-4.6-2.5-4.6 2.5.900-5.2-3.8-3.6 5.2-.800z"/>',
    puzzle: '<path d="M9 5.500h2.200a1.8 1.8 0 1 1 3.6 0H17a1.5 1.5 0 0 1 1.5 1.500v2.700a1.8 1.8 0 1 0 0 3.600V17a1.5 1.5 0 0 1-1.5 1.500h-2.700a1.8 1.8 0 1 0-3.6 0H7A1.5 1.5 0 0 1 5.5 17v-2.700a1.8 1.8 0 1 0 0-3.600V7A1.5 1.5 0 0 1 7 5.500z"/>',
    dots: '<circle cx="12" cy="6" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="18" r="1.2"/>',
    copy: '<rect x="9" y="9" width="10.5" height="10.5" rx="2.5"/><path d="M15 9V7a2.5 2.5 0 0 0-2.5-2.500H7A2.5 2.5 0 0 0 4.5 7v5.500A2.5 2.5 0 0 0 7 15h2"/>',
    thumb: '<path d="M8.5 11l3.3-6a2 2 0 0 1 2.2 2.300l-.500 3.200h4a1.8 1.8 0 0 1 1.8 2.100l-.900 4.900a2 2 0 0 1-2 1.500H8.500zM8.5 11H5v8h3.5"/>',
    sound: '<path d="M5 10v4h3l4.5 3.500v-11L8 10zM16 9a4 4 0 0 1 0 6M18.5 6.500a7.5 7.5 0 0 1 0 11"/>',
    more: '<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>',
  };
  window.STAGE_ICON = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${P[n] || ""}</svg>`;
  document.querySelectorAll(".desk [data-i]").forEach(e => { e.innerHTML = STAGE_ICON(e.dataset.i); });
  const desk = document.getElementById("desk");
  const fit = () => desk.style.setProperty("--z", innerWidth / 1600); /* 桌面按 1600 宽来排（见 stage.css） */
  addEventListener("resize", fit); fit();
})();
