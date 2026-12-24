/* ==========================================================
   首頁開場動畫：雙門滾動拉開（GSAP 3 + ScrollTrigger）
   樣式在 home-motion.css。需要 index.html 先載入 gsap.min.js 與 ScrollTrigger.min.js。

   運作方式：
   1. #oven-scroll-spacer 是放在最上面的 100vh 空白區塊，ScrollTrigger 用它的捲動進度（scrub: 1）
      驅動時間軸：左門 xPercent -105、右門 +105、提示字與火光淡出。
   2. 時間軸跑完（進度 100%）時，#oven-doors 加上 is-done：opacity 0、visibility hidden、
      pointer-events none，不會擋到導覽列與按鈕。往回捲到最上面，門會再關起來。
   3. 「略過開場」：停止跟著捲動、移除空白區塊、回到頁面最上方，門快速打開後移除。
   4. 使用者開啟「減少動態」時，整個開場不啟用（gsap.matchMedia）。
   5. GSAP 沒載入成功時，直接放棄開場，網站照常使用。

   另外：#signature 的「窯溫切換器」（300°C / 400°C / 485°C）也在這支檔案，見 initTemp()。
   ========================================================== */
(function () {
  'use strict';
  var root = document.documentElement;

/* ---------- #signature：窯溫互動切換器（300°C → 400°C → 485°C） ----------
     切換時用 GSAP 補間 look 物件，再把數值寫成 #pizzaCarousel 上的 CSS 變數：
     --t-contrast / --t-saturate / --t-brightness（照片濾鏡）、--glow（暖橘光暈 0~1）。
     樣式在 home-motion.css。沒有 GSAP 或使用者開啟「減少動態」時，數值直接切換、不做補間。 */
  function initTemp() {
    var box = document.getElementById('oven-temp');
    var car = document.getElementById('pizzaCarousel');
    var range = document.getElementById('temp-range');
    if (!box || !car || !range) return;

    var btns = [].slice.call(box.querySelectorAll('.temp-btns .chip'));
    var valueEl = document.getElementById('temp-value');
    var timeEl = document.getElementById('temp-time');
    var fillEl = document.getElementById('temp-fill');
    var descEl = document.getElementById('temp-desc');
    var mql = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

    // 三段火候：溫度、出爐秒數、照片濾鏡與光暈強度、火力條長度、說明文案
    var LEVELS = [
      { t: 300, sec: 180, label: '300°C 溫火', contrast: 0.88, saturate: 0.70, brightness: 0.86, glow: 0.08, heat: 34,
        desc: '約 180 秒出爐。火力溫和，餅皮偏乾偏脆，底部上色慢，幾乎沒有焦斑，起司均勻融化但不起泡。' },
      { t: 400, sec: 90,  label: '400°C 柴燒', contrast: 1.05, saturate: 1.10, brightness: 1.02, glow: 0.35, heat: 67,
        desc: '約 90 秒出爐。柴燒的招牌火候，餅皮外酥內蓬鬆，邊緣浮現焦香豹斑，起司剛好融化。' },
      { t: 485, sec: 60,  label: '485°C 猛火', contrast: 1.22, saturate: 1.35, brightness: 1.10, glow: 0.80, heat: 100,
        desc: '約 60 秒出爐。逼近拿坡里傳統窯的高溫，餅皮瞬間蓬起，豹斑更深更密，邊緣焦香明顯，中心仍保持柔軟。' }
    ];
    var KEYS = ['t', 'sec', 'contrast', 'saturate', 'brightness', 'glow', 'heat'];

    var look = {};      // 畫面上目前顯示的數值（補間時逐格改變）
    var current = -1;

    function paint() {
      car.style.setProperty('--t-contrast', look.contrast.toFixed(3));
      car.style.setProperty('--t-saturate', look.saturate.toFixed(3));
      car.style.setProperty('--t-brightness', look.brightness.toFixed(3));
      car.style.setProperty('--glow', look.glow.toFixed(3));
      fillEl.style.width = look.heat.toFixed(1) + '%';
      valueEl.textContent = Math.round(look.t) + '°C';
      timeEl.textContent = '約 ' + Math.round(look.sec) + ' 秒';
    }

    function set(i, animate) {
      i = Math.max(0, Math.min(LEVELS.length - 1, i | 0));
      if (i === current) return;
      var first = current < 0;
      current = i;
      var L = LEVELS[i];

      // 控制項狀態（立即更新，不等補間）
      range.value = String(i);
      range.setAttribute('aria-valuetext', L.label);
      box.setAttribute('data-level', String(i));
      btns.forEach(function (b) { b.setAttribute('aria-pressed', String(+b.getAttribute('data-level') === i)); });
      descEl.textContent = L.desc;

      var g = window.gsap;
      if (g) { g.killTweensOf(look); g.killTweensOf(descEl); }

      var move = animate && !first && g && !(mql && mql.matches);
      if (!move) {
        KEYS.forEach(function (k) { look[k] = L[k]; });
        paint();
        return;
      }
      var to = { duration: 0.9, ease: 'power2.out', onUpdate: paint, onComplete: paint };
      KEYS.forEach(function (k) { to[k] = L[k]; });
      g.to(look, to);
      g.fromTo(descEl, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.4, ease: 'power2.out', clearProps: 'opacity,transform' });
    }

    range.addEventListener('input', function () { set(+range.value, true); });
    btns.forEach(function (b) {
      b.addEventListener('click', function () { set(+b.getAttribute('data-level'), true); });
    });

    box.hidden = false;   // 有 JavaScript 才顯示（沒有的話整張卡片保持隱藏）
    set(1, false);        // 預設 400°C 柴燒
  }

  function initDoors() {
  var doors = document.getElementById('oven-doors');
  var spacer = document.getElementById('oven-scroll-spacer');

  function off() { root.classList.remove('oven-on'); }

  // 沒有開場元素，或 index.html 的小腳本沒有啟用（例如已開啟減少動態）
  if (!doors || !spacer || !root.classList.contains('oven-on')) return;
  // CDN 載入失敗：不要讓門卡在畫面上
  if (!window.gsap || !window.ScrollTrigger) { off(); return; }

  gsap.registerPlugin(ScrollTrigger);

  var left = doors.querySelector('.oven-door--left');
  var right = doors.querySelector('.oven-door--right');
  var hint = doors.querySelector('.oven-hint');
  var glow = doors.querySelector('.oven-glow');
  var skipBtn = document.getElementById('oven-skip');

  var mm = gsap.matchMedia();
  mm.add(
    { reduce: '(prefers-reduced-motion: reduce)', ok: '(prefers-reduced-motion: no-preference)' },
    function (ctx) {
      // 減少動態：直接隱藏 #oven-doors 與 #oven-scroll-spacer（CSS 也有同樣的保險）
      if (ctx.conditions.reduce) { off(); return; }
      root.classList.add('oven-on');

      var st, tl, skipped = false;

      // 門是否已經完全打開：只看時間軸本身的進度，所以不受 scrub 平滑延遲影響
      function sync() { doors.classList.toggle('is-done', tl.progress() >= 0.999); }

      tl = gsap.timeline({ defaults: { ease: 'none' }, onUpdate: sync });
      tl.to(left,  { xPercent: -105, ease: 'power1.inOut', duration: 1 }, 0)
        .to(right, { xPercent:  105, ease: 'power1.inOut', duration: 1 }, 0)
        .to(hint,  { opacity: 0, duration: 0.18 }, 0)                     // 開門初期就淡出
        .to(glow,  { opacity: 0, ease: 'power1.in', duration: 1 }, 0);

      st = ScrollTrigger.create({
        trigger: spacer, start: 'top top', end: 'bottom top',
        scrub: 1, animation: tl, invalidateOnRefresh: true
      });

      // 重新整理或從其他頁面帶 #錨點進來時，頁面可能已經捲過開場：直接是打開的狀態，不要重播
      if (st.progress > 0) tl.progress(st.progress);
      sync();

      function refresh() { ScrollTrigger.refresh(); if (st && st.progress >= 1) { tl.progress(1); sync(); } }
      if (document.readyState === 'complete') refresh();
      else window.addEventListener('load', refresh, { once: true });

      function finish() {
        doors.classList.add('is-done');
        if (doors.parentNode) doors.parentNode.removeChild(doors);
        ScrollTrigger.refresh();
      }

      function skip() {
        if (skipped) return;
        skipped = true;
        if (st) st.kill(false, true);
        if (tl) tl.kill();
        // 先拿掉空白區塊並回到最上方，這樣門打開時露出的就是主頁，而不是一片空白
        if (spacer.parentNode) spacer.parentNode.removeChild(spacer);
        var prev = root.style.scrollBehavior;
        root.style.scrollBehavior = 'auto';
        window.scrollTo(0, 0);
        root.style.scrollBehavior = prev;
        gsap.to(hint, { opacity: 0, duration: 0.2 });
        gsap.to(glow, { opacity: 0, duration: 0.5 });
        gsap.to(left,  { xPercent: -105, duration: 0.7, ease: 'power2.inOut' });
        gsap.to(right, { xPercent:  105, duration: 0.7, ease: 'power2.inOut', onComplete: finish });
      }
      if (skipBtn) skipBtn.addEventListener('click', skip);

      return function () { if (skipBtn) skipBtn.removeEventListener('click', skip); };
    }
  );

  window.__ovenReady = true; // 通知 index.html 的小腳本：GSAP 已就緒，不要啟動逾時保險
  }

  initTemp();   // 窯溫切換器：不依賴 GSAP 與開場，沒有 GSAP 時直接切換
  initDoors();  // 開場雙門
})();
