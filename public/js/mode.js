/* ==========================================================
   「線上訂餐」頁的內用訂位／外帶取餐切換：頁首的切換鈕、淡入淡出、網址 #takeout / #dinein。
   兩個面板各自的程式（reserve.js、takeout.js）互不相干；這支只負責顯示哪一個。
   ========================================================== */
(function () {
'use strict';
var $ = function (id) { return document.getElementById(id); };
var FADE_MS = 220;
var MODES = {
  dine: { tab: $('tabDine'), panel: $('panelDine'), hash: '#dinein', eyebrow: 'Reservations', lead: '依營業時間開放預約：午間 11:30–14:30、晚間 17:30–21:30，週一公休。' },
  take: { tab: $('tabTake'), panel: $('panelTake'), hash: '#takeout', eyebrow: 'Takeout', lead: '現點現擀、現烤出爐。選好取餐時間與披薩，到店報取餐碼即可。經典口味與 3D 工坊客製披薩都能選數量、一次訂多個。' }
};
var eyebrow = $('hdEyebrow'), lead = $('hdLead');
var cur = null, timer = null, finish = null;
var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

function wanted() {
  if (location.hash === '#takeout') return 'take';
  if (location.hash === '#dinein') return 'dine';
  try { // 3D 工坊帶配方回來（?recipe=1 或 ?crust=）一定是要看外帶
    var q = new URLSearchParams(location.search);
    if (q.get('recipe') === '1' || q.get('crust')) return 'take';
  } catch (e) { /* 舊瀏覽器 */ }
  return 'dine';
}
function setTabs(mode) {
  Object.keys(MODES).forEach(function (k) {
    var on = k === mode;
    MODES[k].tab.setAttribute('aria-selected', String(on));
    MODES[k].tab.tabIndex = on ? 0 : -1;
  });
}
function setHead(mode) { eyebrow.textContent = MODES[mode].eyebrow; lead.textContent = MODES[mode].lead; }

function show(mode, opts) {
  opts = opts || {};
  if (finish) { clearTimeout(timer); finish(); }           // 上一次淡入淡出還沒結束：直接收尾，再開始新的
  if (mode === cur) return;
  var from = cur ? MODES[cur] : null, to = MODES[mode];
  cur = mode; setTabs(mode);
  if (opts.url !== false) { try { history.replaceState(null, '', location.pathname + location.search + to.hash); } catch (e) { /* 忽略 */ } }
  if (opts.focus) to.tab.focus();
  if (!from || reduce || opts.instant) {
    Object.keys(MODES).forEach(function (k) { MODES[k].panel.hidden = k !== mode; });
    setHead(mode); return;
  }
  var fading = [from.panel, eyebrow, lead];
  fading.forEach(function (el) { el.classList.add('is-out'); });
  finish = function () {
    finish = null;
    from.panel.hidden = true; from.panel.classList.remove('is-out');
    to.panel.classList.add('is-out'); to.panel.hidden = false;
    setHead(mode);
    void to.panel.offsetWidth;                              // 先讓瀏覽器畫出透明的樣子，下一步才有淡入
    to.panel.classList.remove('is-out'); eyebrow.classList.remove('is-out'); lead.classList.remove('is-out');
  };
  timer = setTimeout(finish, FADE_MS);
}

Object.keys(MODES).forEach(function (k) {
  MODES[k].tab.addEventListener('click', function () { show(k); });
  MODES[k].tab.addEventListener('keydown', function (e) {       // 左右鍵在兩個分頁間切換
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault(); show(k === 'dine' ? 'take' : 'dine', { focus: true });
  });
});
window.addEventListener('hashchange', function () { show(wanted(), { url: false }); });
show(wanted(), { url: false, instant: true });
})();
