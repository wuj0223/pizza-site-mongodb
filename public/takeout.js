/* ==========================================================
   外帶取餐頁：取餐時間、披薩（經典口味或 3D 工坊配方）、送出、取餐憑證卡、查詢
   - 3D 配方由 takeout-bridge.js 存在 localStorage（pizza-takeout-recipe），只有這一頁會讀它。
   - 名稱與價格讀 catalog.json；送出時只傳餅皮與配料「代號」，價格由伺服器重算。
   ========================================================== */
(function () {
'use strict';
var $ = function (id) { return document.getElementById(id); };
function mk(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function row(dl, k, v) { dl.appendChild(mk('dt', '', k)); dl.appendChild(mk('dd', '', v)); }

var RECIPE_KEY = 'pizza-takeout-recipe';
var LUNCH = ['11:30', '12:00', '12:30', '13:00', '13:30', '14:00'];
var DINNER = ['17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30', '21:00'];
var ALL_TIMES = LUNCH.concat(DINNER);
var MAX_DAYS = 14, LEAD = 30, NOTE_MAX = 240;
var WD = ['日', '一', '二', '三', '四', '五', '六'];
var CUSTOM_NAME = '客製化披薩（3D 工坊）';

var BASE = ((window.PIZZA_CONFIG && window.PIZZA_CONFIG.endpoint) || '').replace(/\/reservations\/?$/, '');
var TAKEOUT = BASE + '/takeout-orders', HEALTH = BASE + '/health';
var CAT = null;                                   // catalog.json
var S = { date: '', time: '', pizza: '', recipe: null };
var busy = false, pend = null, lkBusy = false;

/* ---------- 台北時間（和伺服器用同一個時區判斷） ---------- */
function tpeToday() { return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' }); }
function tpeMinutes() {
  var p = new Date().toLocaleTimeString('sv-SE', { timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit' }).split(':');
  return +p[0] * 60 + +p[1];
}
function addDays(s, n) { var p = s.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n)).toISOString().slice(0, 10); }
function dow(s) { var p = s.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay(); }
function mins(t) { var p = t.split(':'); return +p[0] * 60 + +p[1]; }
function dlabel(s) { return s.replace(/-/g, '/') + '（' + WD[dow(s)] + '）'; }
function timeOff(t) { return S.date === tpeToday() && mins(t) < tpeMinutes() + LEAD; }
function firstOpenDate() {
  var t = tpeToday(), now = tpeMinutes();
  for (var i = 0; i <= MAX_DAYS; i++) {
    var d = addDays(t, i);
    if (dow(d) === 1) continue;
    if (i === 0 && !ALL_TIMES.some(function (x) { return mins(x) >= now + LEAD; })) continue;
    return d;
  }
  return t;
}

/* ---------- 3D 配方 ---------- */
function byId(list, id) { return list.filter(function (x) { return x.id === id; })[0]; }
function cleanRecipe(r) {
  if (!r || typeof r !== 'object' || !byId(CAT.crusts, r.crust)) return null;
  var tops = (Array.isArray(r.toppings) ? r.toppings : []).filter(function (id) { return byId(CAT.toppings, id); });
  return { crust: r.crust, toppings: CAT.toppings.filter(function (t) { return tops.indexOf(t.id) >= 0; }).map(function (t) { return t.id; }) };
}
function loadRecipe() {
  var r = null;
  try { r = JSON.parse(localStorage.getItem(RECIPE_KEY) || 'null'); } catch (e) { /* 沒有就算了 */ }
  if (!r) { // 瀏覽器不給用 localStorage 時，橋接腳本會改用網址帶
    try {
      var q = new URLSearchParams(location.search);
      if (q.get('crust')) { r = { crust: q.get('crust'), toppings: (q.get('toppings') || '').split(',').filter(Boolean) }; }
    } catch (e) { /* 舊瀏覽器 */ }
  }
  return cleanRecipe(r);
}
function recipePrice(r) {
  var n = byId(CAT.crusts, r.crust).price;
  r.toppings.forEach(function (id) { n += byId(CAT.toppings, id).price; });
  return n;
}
function dropRecipe() { try { localStorage.removeItem(RECIPE_KEY); } catch (e) { /* 忽略 */ } }

/* ---------- 取餐時間 ---------- */
function showErr(id, msg) { var e = $(id); if (msg !== undefined) e.textContent = msg; e.hidden = msg === false; }
function dateProblem(v) {
  var t = tpeToday();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return '請選擇取餐日期。';
  if (v < t) return '日期已過，請重新選擇。';
  if (v > addDays(t, MAX_DAYS)) return '最多只能預約今天起 ' + MAX_DAYS + ' 天內。';
  if (dow(v) === 1) return '週一公休，請改選其他日期。';
  return '';
}
function renderTimes() {
  var box = $('timeGroups'); box.textContent = '';
  [['午間 11:30–14:30', LUNCH], ['晚間 17:30–21:30', DINNER]].forEach(function (g) {
    var wrap = mk('div', 'tg'); wrap.appendChild(mk('h3', '', g[0]));
    var grid = mk('div', 'times'); grid.setAttribute('role', 'group'); grid.setAttribute('aria-label', g[0]);
    g[1].forEach(function (t) {
      var b = mk('button', 'chip', t); b.type = 'button';
      b.setAttribute('aria-pressed', String(S.time === t));
      b.disabled = !S.date || timeOff(t);
      b.onclick = function () { S.time = t; showErr('timeErr', false); renderTimes(); renderSum(); };
      grid.appendChild(b);
    });
    wrap.appendChild(grid); box.appendChild(wrap);
  });
}
function onDate() {
  var v = $('pickupDate').value, p = dateProblem(v);
  S.date = p ? '' : v;
  if (S.time && (!S.date || timeOff(S.time))) S.time = '';
  showErr('dateErr', p || false);
  $('pickupDate').setAttribute('aria-invalid', p ? 'true' : 'false');
  renderTimes(); renderSum();
}

/* ---------- 披薩 ---------- */
function chip(name, sub, pressed, onclick, cls) {
  var b = mk('button', 'chip' + (cls ? ' ' + cls : '')); b.type = 'button'; b.setAttribute('aria-pressed', String(pressed));
  var t = mk('span', 't'); t.appendChild(mk('b', '', name)); t.appendChild(mk('span', 'p', sub)); b.appendChild(t);
  b.appendChild(mk('span', 'tick', '已選')); b.onclick = onclick; return b;
}
function pick(id) { S.pizza = id; showErr('pizzaErr', false); renderPizza(); renderRecipe(); renderSum(); }
function renderPizza() {
  var box = $('pizzas'); box.textContent = '';
  CAT.menu.forEach(function (m) { box.appendChild(chip(m.name, 'NT$ ' + m.price, S.pizza === m.id, function () { pick(m.id); })); });
  var sub = S.recipe ? '已帶入 3D 配方・預估 NT$ ' + recipePrice(S.recipe) : '帶入 3D 配方，或在備註寫下想要的口味';
  box.appendChild(chip(CUSTOM_NAME, sub, S.pizza === 'custom', function () { pick('custom'); }, 'custom'));
}
function renderRecipe() {
  var r = S.recipe, dl = $('recipeList'); dl.textContent = '';
  $('recipeEmpty').hidden = !!r; dl.hidden = !r; $('clearRecipe').hidden = !r;
  $('toBuilder').textContent = r ? '重新調整 3D 配方' : '前往 3D 工坊客製';
  $('toBuilder').href = 'builder.html?from=takeout' + (r ? '&edit=1' : '');
  var note = $('recipeNote');
  if (!r) { note.hidden = true; return; }
  row(dl, '餅皮', byId(CAT.crusts, r.crust).name);
  var names = r.toppings.map(function (id) { return byId(CAT.toppings, id).name; });
  row(dl, '起司', r.toppings.indexOf('cheese') >= 0 ? '有' : '無');
  row(dl, '配料', names.filter(function (n) { return n !== '起司'; }).join('、') || '無');
  row(dl, '預估', 'NT$ ' + recipePrice(r));
  note.hidden = S.pizza === 'custom';
  note.textContent = '目前選的是經典口味，3D 配方不會一起送出。要用客製配方，請選上方的「' + CUSTOM_NAME + '」。';
}
function pizzaName() {
  if (!S.pizza) return '';
  return S.pizza === 'custom' ? CUSTOM_NAME : byId(CAT.menu, S.pizza).name;
}
function estimate() {
  if (!S.pizza) return null;
  if (S.pizza === 'custom') return S.recipe ? recipePrice(S.recipe) : null;
  return byId(CAT.menu, S.pizza).price;
}

/* ---------- 摘要 ---------- */
function renderSum() {
  var dl = $('sumList'); dl.textContent = '';
  function r(k, v, empty) { dl.appendChild(mk('dt', '', k)); dl.appendChild(mk('dd', v ? '' : 'empty', v || empty)); }
  r('取餐時間', S.date ? dlabel(S.date) + (S.time ? ' ' + S.time : '') : '', '尚未選擇');
  r('披薩', pizzaName(), '尚未選擇');
  var est = estimate();
  r('預估金額', est != null ? 'NT$ ' + est : '', S.pizza === 'custom' ? '帶入 3D 配方後計算' : '—');
  r('取餐人', $('customerName').value.trim(), '尚未填寫');
}

/* ---------- 送出 ---------- */
function rid() {
  var a = new Uint8Array(12);
  if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(a); else for (var i = 0; i < 12; i++) a[i] = Math.floor(Math.random() * 256);
  return Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
}
function post(payload) {
  var ac = window.AbortController ? new AbortController() : null, t = setTimeout(function () { if (ac) ac.abort(); }, 75000);
  return fetch(TAKEOUT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: ac ? ac.signal : undefined })
    .then(function (r) { return r.json(); })
    .then(function (j) { if (!j || !j.ok) throw new Error((j && j.error) || 'fail'); return j; })
    .then(function (j) { clearTimeout(t); return j; }, function (e) { clearTimeout(t); if (e && e.name === 'AbortError') throw new Error('timeout'); throw e; });
}
var MSG = {
  closed_monday: '週一公休，請改選其他日期。', past_date: '日期已過，請重新選擇。', too_far: '最多只能預約今天起 14 天內。',
  lead_time: '今天的取餐時間要提前 30 分鐘以上，請改選較晚的時間。', bad_time: '取餐時間不在營業時段內，請重新選擇。',
  bad_phone: '請填寫 09 開頭的 10 碼手機號碼。', bad_name: '請填寫姓名。', bad_pizza: '請重新選擇披薩。',
  bad_config: '3D 配方無法辨識，請清除後重新帶入。', custom_needs_detail: '客製化披薩請先帶入 3D 配方，或在備註寫下想要的口味。',
  note_too_long: '客製化備註最多 240 字。', too_many_requests: '操作太頻繁，請稍等一分鐘再試。',
  timeout: '伺服器回應逾時（可能正在喚醒），請稍後再試。重送不會重複下單。'
};
$('form').addEventListener('submit', function (e) {
  e.preventDefault(); if (busy) return;
  if (!BASE) { $('dbwarn').hidden = false; return; }
  var name = $('customerName').value.trim(), phone = $('customerPhone').value.replace(/[\s-]/g, '');
  var note = $('customPizzaNote').value.trim(), firstBad = null;
  function bad(id, el) { showErr(id, undefined); if (!firstBad) firstBad = el; }
  var dp = dateProblem($('pickupDate').value);
  if (dp || !S.date) { showErr('dateErr', dp || '請選擇取餐日期。'); firstBad = firstBad || $('pickupDate'); }
  if (!S.time) { bad('timeErr', $('timeGroups').querySelector('.chip:not(:disabled)') || $('timeGroups')); }
  if (!S.pizza) { showErr('pizzaErr', '請選擇一款披薩，或選「客製化披薩」。'); firstBad = firstBad || $('pizzas').firstChild; }
  else if (S.pizza === 'custom' && !S.recipe && !note) { showErr('pizzaErr', MSG.custom_needs_detail); firstBad = firstBad || $('customPizzaNote'); }
  if (!name) { showErr('nameErr', undefined); $('customerName').setAttribute('aria-invalid', 'true'); firstBad = firstBad || $('customerName'); }
  if (!/^09\d{8}$/.test(phone)) { showErr('phoneErr', undefined); $('customerPhone').setAttribute('aria-invalid', 'true'); firstBad = firstBad || $('customerPhone'); }
  if (firstBad) { $('formErr').hidden = true; firstBad.focus(); return; }

  var payload = { pickupDate: S.date, pickupTime: S.time, customerName: name, customerPhone: phone, pizzaItem: S.pizza, customPizzaNote: note };
  if (S.pizza === 'custom' && S.recipe) payload.builderConfig = { crust: S.recipe.crust, toppings: S.recipe.toppings };
  var fp = JSON.stringify(payload);
  payload.requestId = (pend && pend.fp === fp) ? pend.id : rid(); pend = { fp: fp, id: payload.requestId }; // 重送同一張單用同一個 requestId
  busy = true; var btn = $('submit'); btn.disabled = true; btn.textContent = '送出中…';
  var slow = setTimeout(function () { btn.textContent = '正在喚醒伺服器並送出…'; }, 4000);
  function end() { clearTimeout(slow); busy = false; btn.disabled = false; btn.textContent = '送出外帶訂單'; }
  post(payload).then(function (j) {
    end(); pend = null;
    if (!j.order || typeof j.order.pickupDate !== 'string') throw new Error('fail');
    if (S.pizza === 'custom') { dropRecipe(); }
    showDone(j.order);
  }).catch(function (err) {
    end();
    var fe = $('formErr'); fe.hidden = false;
    fe.textContent = MSG[err && err.message] || '送出失敗，請稍後再試，或來電 (02) 2345-6789。';
  });
});
function showDone(o) {
  $('form').hidden = true; $('lookup').hidden = true; var d = $('done'); d.hidden = false;
  $('doneCode').textContent = o.code;
  var dl = $('doneList'); dl.textContent = '';
  fillOrder(dl, o);
  d.focus(); d.scrollIntoView({ block: 'start' });
}
function fillOrder(dl, o) {
  row(dl, '取餐時間', dlabel(o.pickupDate) + ' ' + o.pickupTime);
  row(dl, '取餐人', o.customerName + '　' + o.customerPhone);
  row(dl, '披薩', o.pizzaItem);
  if (o.builderConfig && o.builderConfig.summary) row(dl, '3D 客製配方', o.builderConfig.summary);
  if (o.customPizzaNote) row(dl, '客製化備註', o.customPizzaNote);
  if (typeof o.estTotal === 'number') row(dl, '預估金額', 'NT$ ' + o.estTotal);
}
$('again').onclick = function () {
  $('done').hidden = true; $('form').hidden = false; $('lookup').hidden = false;
  S.time = ''; S.recipe = loadRecipe(); S.pizza = S.recipe ? 'custom' : ''; $('customPizzaNote').value = ''; updateCount();
  renderAll(); window.scrollTo({ top: 0 });
};

/* ---------- 憑證卡：複製、列印 ---------- */
$('copyCode').onclick = function () {
  var btn = this, code = $('doneCode').textContent, label = btn.textContent;
  function ok() { btn.textContent = '已複製！'; $('copyMsg').textContent = '已複製取餐碼 ' + code; setTimeout(function () { btn.textContent = label; $('copyMsg').textContent = ''; }, 2000); }
  function legacy() {
    var ta = document.createElement('textarea'); ta.value = code; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(ta); ta.select(); var done = false;
    try { done = document.execCommand('copy'); } catch (e) { /* 忽略 */ }
    document.body.removeChild(ta);
    if (done) ok(); else { btn.textContent = '請手動複製取餐碼'; setTimeout(function () { btn.textContent = label; }, 2500); }
  }
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(ok, legacy); else legacy();
};
$('printBtn').onclick = function () { window.print(); };

/* ---------- 查詢外帶訂單（取餐碼 + 電話） ---------- */
function lkMsg(t) { var m = $('lkMsg'); m.textContent = t || ''; m.hidden = !t; }
$('lkCode').addEventListener('input', function () { this.value = this.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''); });
$('lookupForm').addEventListener('submit', function (e) {
  e.preventDefault(); if (lkBusy) return;
  if (!BASE) { $('dbwarn').hidden = false; return; }
  var code = $('lkCode').value.trim().toUpperCase(), ph = $('lkPhone').value.replace(/[\s-]/g, '');
  if (!/^(TK-)?[A-HJKMNP-Z2-9]{4}$/.test(code)) { lkMsg('請輸入取餐碼，例如 TK-K7M2。'); $('lkCode').focus(); return; }
  if (!/^09\d{8}$/.test(ph)) { lkMsg('請輸入下單時留的 09 開頭 10 碼手機號碼。'); $('lkPhone').focus(); return; }
  lkMsg(''); $('lkResult').hidden = true; lkBusy = true;
  var btn = $('lkBtn'); btn.disabled = true; btn.textContent = '查詢中…';
  var slow = setTimeout(function () { btn.textContent = '正在喚醒伺服器並查詢…'; }, 4000);
  function end() { clearTimeout(slow); lkBusy = false; btn.disabled = false; btn.textContent = '查詢訂單'; }
  var ac = window.AbortController ? new AbortController() : null, kill = setTimeout(function () { if (ac) ac.abort(); }, 75000);
  fetch(TAKEOUT + '?code=' + encodeURIComponent(code) + '&phone=' + encodeURIComponent(ph), { cache: 'no-store', signal: ac ? ac.signal : undefined })
    .then(function (r) { return r.json().then(function (j) { return { s: r.status, j: j }; }); })
    .then(function (x) {
      clearTimeout(kill); end();
      if (!x.j || !x.j.ok) { lkMsg(x.s === 404 ? '找不到這筆訂單，請確認取餐碼與電話是否正確。' : x.s === 429 ? MSG.too_many_requests : '查詢失敗，請稍後再試，或來電 (02) 2345-6789。'); return; }
      var o = x.j.order, box = $('lkResult'); box.textContent = ''; box.hidden = false;
      var head = mk('div', 'lkhead'); head.appendChild(mk('b', '', o.code)); head.appendChild(mk('span', 'pill', o.status === 'pending' ? '已收到訂單' : o.status)); box.appendChild(head);
      var dl = mk('dl'); fillOrder(dl, o); box.appendChild(dl);
    }, function (err) {
      clearTimeout(kill); end();
      lkMsg(err && err.name === 'AbortError' ? MSG.timeout : '查詢失敗，請稍後再試，或來電 (02) 2345-6789。');
    });
});

/* ---------- 其他事件 ---------- */
function updateCount() {
  var n = $('customPizzaNote').value.length, c = $('noteCount'); c.textContent = n; c.className = n >= NOTE_MAX ? 'full' : '';
}
$('customPizzaNote').addEventListener('input', function () { updateCount(); showErr('pizzaErr', false); });
$('customerName').addEventListener('input', function () { showErr('nameErr', false); this.removeAttribute('aria-invalid'); renderSum(); });
$('customerPhone').addEventListener('input', function () { showErr('phoneErr', false); this.removeAttribute('aria-invalid'); });
$('pickupDate').addEventListener('input', onDate);
$('pickupDate').addEventListener('change', onDate);
$('clearRecipe').onclick = function () { dropRecipe(); S.recipe = null; renderPizza(); renderRecipe(); renderSum(); $('toBuilder').focus(); };

function renderAll() { renderTimes(); renderPizza(); renderRecipe(); renderSum(); }

/* ---------- 啟動 ---------- */
function init(cat) {
  CAT = cat;
  S.recipe = loadRecipe();
  if (S.recipe) {
    S.pizza = 'custom';
    // 網址上的 ?recipe=1 之類參數用完就清掉，重新整理時不會重複帶入
    try { if (location.search) history.replaceState(null, '', location.pathname + location.hash); } catch (e) { /* 忽略 */ }
  }
  var t = tpeToday(), d = firstOpenDate(), di = $('pickupDate');
  di.min = t; di.max = addDays(t, MAX_DAYS); di.value = d;
  if (d !== t) $('dateHint').textContent = '今天公休或已過最後取餐時間，已先帶入下一個營業日。可預約今天起 14 天內，週一公休。';
  onDate(); renderAll(); updateCount();
}
if (!BASE) { $('dbwarn').hidden = false; }
fetch('catalog.json').then(function (r) { if (!r.ok) throw new Error('catalog'); return r.json(); })
  .then(init, function () { $('dbwarn').textContent = '菜單資料載入失敗，請重新整理頁面，或來電 (02) 2345-6789。'; $('dbwarn').hidden = false; });

/* ---------- 喚醒提示：進頁面時先叫一次 /api/health ---------- */
(function () {
  if (!BASE) return;
  var w = $('wake'), fin = false;
  var show = setTimeout(function () { if (!fin) { w.className = 'notice'; w.textContent = '伺服器正在喚醒中，首次連線可能需要幾秒鐘，請稍候…'; w.hidden = false; } }, 3500);
  var ac = window.AbortController ? new AbortController() : null, kill = setTimeout(function () { if (ac) ac.abort(); }, 90000);
  fetch(HEALTH, { cache: 'no-store', signal: ac ? ac.signal : undefined })
    .then(function (r) { return r.json(); })
    .then(function (j) { if (!j || !j.ok) throw new Error('bad'); fin = true; clearTimeout(show); clearTimeout(kill); w.hidden = true; },
      function () { fin = true; clearTimeout(show); clearTimeout(kill); w.className = 'warn'; w.textContent = '目前連不上伺服器，請稍後再試，或來電 (02) 2345-6789。'; w.hidden = false; });
})();
})();
