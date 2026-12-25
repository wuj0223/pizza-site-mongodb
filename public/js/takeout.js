/* ==========================================================
   「線上訂餐」頁的外帶取餐面板：取餐時間、披薩購物車（經典口味 + 多筆 3D 客製，各自可選數量）、
   送出、取餐憑證卡、查詢。
   - 購物車存在 localStorage（見 cart-store.js）；3D 配方由 takeout-bridge.js 從工坊帶回來，只有這個面板會讀。
   - 名稱與價格讀 catalog.json；送出時只傳「代號 + 數量」，價格由伺服器重算。
   - 內用訂位面板（reserve.js）與這支檔案互不相干，元素 id 一律以 t 開頭以避免撞名。
   ========================================================== */
(function () {
'use strict';
var $ = function (id) { return document.getElementById(id); };
function mk(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function row(dl, k, v) { dl.appendChild(mk('dt', '', k)); dl.appendChild(mk('dd', '', v)); }

var Cart = window.PizzaCart;
var LUNCH = ['11:30', '12:00', '12:30', '13:00', '13:30', '14:00'];
var DINNER = ['17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30', '21:00'];
var ALL_TIMES = LUNCH.concat(DINNER);
var MAX_DAYS = 14, LEAD = 30, NOTE_MAX = 240;
var WD = ['日', '一', '二', '三', '四', '五', '六'];

var BASE = ((window.PIZZA_CONFIG && window.PIZZA_CONFIG.endpoint) || '').replace(/\/reservations\/?$/, '');
var TAKEOUT = BASE + '/takeout-orders';
var CAT = null;                       // catalog.json
var S = { date: '', time: '', cart: Cart.empty() };
var busy = false, pend = null, lkBusy = false, syncs = [];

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

/* ---------- 菜單資料與購物車 ---------- */
function byId(list, id) { return list.filter(function (x) { return x.id === id; })[0]; }
function money(n) { return 'NT$ ' + n; }
function unitPrice(c) {
  var n = byId(CAT.crusts, c.crust).price;
  c.toppings.forEach(function (id) { n += byId(CAT.toppings, id).price; });
  return n;
}
function recipeText(c) {
  var names = CAT.toppings.filter(function (t) { return c.toppings.indexOf(t.id) >= 0; }).map(function (t) { return t.name; });
  return byId(CAT.crusts, c.crust).name + (names.length ? '｜' + names.join('、') : '');
}
/** 購物車裡不在菜單上的項目（例如菜單改版）直接丟掉，免得送出時被伺服器退件 */
function fitCatalog(cart) {
  Object.keys(cart.classic).forEach(function (id) { if (!byId(CAT.menu, id)) delete cart.classic[id]; });
  cart.custom = cart.custom.filter(function (c) { return byId(CAT.crusts, c.crust); }).map(function (c) {
    c.toppings = c.toppings.filter(function (id) { return byId(CAT.toppings, id); });
    return c;
  });
  return cart;
}
function persist() { Cart.save(S.cart); }
/** 沒有 localStorage 時，3D 橋接腳本會把單一配方放在網址：?crust=..&toppings=.. */
function recipeFromUrl() {
  try {
    var q = new URLSearchParams(location.search);
    if (q.get('crust')) return { crust: q.get('crust'), toppings: (q.get('toppings') || '').split(',').filter(Boolean) };
  } catch (e) { /* 舊瀏覽器 */ }
  return null;
}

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
  var box = $('tTimes'); box.textContent = '';
  [['午間 11:30–14:30', LUNCH], ['晚間 17:30–21:30', DINNER]].forEach(function (g) {
    var wrap = mk('div', 'tg'); wrap.appendChild(mk('h3', '', g[0]));
    var grid = mk('div', 'times'); grid.setAttribute('role', 'group'); grid.setAttribute('aria-label', g[0]);
    g[1].forEach(function (t) {
      var b = mk('button', 'chip', t); b.type = 'button';
      b.setAttribute('aria-pressed', String(S.time === t));
      b.disabled = !S.date || timeOff(t);
      b.onclick = function () { S.time = t; showErr('tTimeErr', false); renderTimes(); renderSum(); };
      grid.appendChild(b);
    });
    wrap.appendChild(grid); box.appendChild(wrap);
  });
}
function onDate() {
  var v = $('tDate').value, p = dateProblem(v);
  S.date = p ? '' : v;
  if (S.time && (!S.date || timeOff(S.time))) S.time = '';
  showErr('tDateErr', p || false);
  $('tDate').setAttribute('aria-invalid', p ? 'true' : 'false');
  renderTimes(); renderSum();
}

/* ---------- 數量加減鈕（原地更新，不會讓鍵盤焦點跑掉） ---------- */
function stepper(label, min, get, set) {
  var wrap = mk('div', 'stepper small');
  var minus = mk('button', 'step', '−'), plus = mk('button', 'step', '+'), out = mk('output', 'sval');
  minus.type = plus.type = 'button';
  minus.setAttribute('aria-label', label + ' 減少'); plus.setAttribute('aria-label', label + ' 增加');
  wrap.appendChild(minus); wrap.appendChild(out); wrap.appendChild(plus);
  function sync() {
    var n = get(); out.textContent = n;
    minus.disabled = n <= min;
    plus.disabled = n >= Cart.MAX_QTY || Cart.total(S.cart) >= Cart.MAX_TOTAL;
  }
  minus.onclick = function () { set(get() - 1); changed(); };
  plus.onclick = function () { set(get() + 1); changed(); };
  syncs.push(sync); sync();
  return wrap;
}
function changed() { showErr('tPizzaErr', false); persist(); syncs.forEach(function (f) { f(); }); renderSum(); }

/* ---------- 披薩：經典口味 + 3D 客製 ---------- */
function renderClassics() {
  var box = $('tClassics'); box.textContent = '';
  CAT.menu.forEach(function (m) {
    var card = mk('div', 'pz'), t = mk('div', 't');
    t.appendChild(mk('b', '', m.name)); t.appendChild(mk('span', 'p', money(m.price)));
    card.appendChild(t);
    function get() { return S.cart.classic[m.id] || 0; }
    function set(n) { if (n > 0) S.cart.classic[m.id] = n; else delete S.cart.classic[m.id]; }
    card.appendChild(stepper(m.name, 0, get, set));
    syncs.push(function () { card.className = 'pz' + (get() > 0 ? ' on' : ''); });
    box.appendChild(card);
  });
}
function renderCustoms() {
  var box = $('tCustoms'); box.textContent = '';
  var list = S.cart.custom;
  $('tCustomEmpty').hidden = list.length > 0; $('tClear').hidden = list.length === 0;
  $('tToBuilder').textContent = list.length ? '＋ 再去 3D 工坊配一個' : '前往 3D 工坊客製';
  $('tToBuilder').href = 'builder.html?from=takeout';
  list.forEach(function (c, i) {
    var card = mk('article', 'cz'), head = mk('div', 'cz-h');
    head.appendChild(mk('b', '', '客製披薩 #' + (i + 1)));
    head.appendChild(mk('span', 'p', money(unitPrice(c)) + ' / 個'));
    card.appendChild(head);
    card.appendChild(mk('p', 'cz-d', recipeText(c)));
    var lab = mk('label', 'sr', '客製披薩 #' + (i + 1) + ' 備註'); lab.htmlFor = 'tCz' + c.id; card.appendChild(lab);
    var note = mk('input'); note.type = 'text'; note.id = 'tCz' + c.id; note.maxLength = Cart.NOTE_MAX;
    note.placeholder = '這一個的備註（選填），例如：餅皮烤焦一點'; note.value = c.note;
    note.oninput = function () { c.note = note.value; persist(); };
    card.appendChild(note);
    var foot = mk('div', 'cz-f');
    foot.appendChild(stepper('客製披薩 #' + (i + 1), 1, function () { return c.qty; }, function (n) { c.qty = n; }));
    var sum = mk('span', 'sum'); syncs.push(function () { sum.textContent = '小計 ' + money(unitPrice(c) * c.qty); }); foot.appendChild(sum);
    var edit = mk('a', 'btn ghost', '調整配方'); edit.href = 'builder.html?from=takeout&edit=' + encodeURIComponent(c.id); foot.appendChild(edit);
    var del = mk('button', 'btn ghost', '移除'); del.type = 'button';
    del.setAttribute('aria-label', '移除客製披薩 #' + (i + 1));
    del.onclick = function () {
      S.cart.custom = S.cart.custom.filter(function (x) { return x !== c; });
      persist(); syncs = syncs.slice(0, baseSyncs); renderCustoms(); showErr('tPizzaErr', false); $('tToBuilder').focus();
    };
    foot.appendChild(del);
    card.appendChild(foot); box.appendChild(card);
  });
  syncs.forEach(function (f) { f(); }); renderSum();
}
var baseSyncs = 0;   // 經典口味的更新函式數量；重畫客製清單時只保留這些

/* ---------- 摘要 ---------- */
function lines() {
  var out = [];
  CAT.menu.forEach(function (m) { var q = S.cart.classic[m.id]; if (q) out.push({ name: m.name, note: '', qty: q, total: m.price * q }); });
  S.cart.custom.forEach(function (c, i) {
    out.push({ name: '客製披薩 #' + (i + 1), note: recipeText(c) + (c.note ? '｜' + c.note : ''), qty: c.qty, total: unitPrice(c) * c.qty });
  });
  return out;
}
function fillItems(ul, items, count, sum) {
  ul.textContent = '';
  if (!items.length) { ul.appendChild(mk('li', 'empty', '尚未選擇披薩')); return; }
  items.forEach(function (it) {
    var li = mk('li'), l = mk('span');
    l.appendChild(document.createTextNode(it.name + ' ×' + it.qty));
    if (it.note) l.appendChild(mk('span', 'n', it.note));
    li.appendChild(l); li.appendChild(mk('span', '', it.total != null ? money(it.total) : '—'));
    ul.appendChild(li);
  });
  var t = mk('li', 'total'); t.appendChild(mk('span', '', '預估金額（共 ' + count + ' 個）'));
  t.appendChild(mk('span', '', sum != null ? money(sum) : '—')); ul.appendChild(t);
}
function renderSum() {
  var dl = $('tSum'); dl.textContent = '';
  function r(k, v, empty) { dl.appendChild(mk('dt', '', k)); dl.appendChild(mk('dd', v ? '' : 'empty', v || empty)); }
  r('取餐時間', S.date ? dlabel(S.date) + (S.time ? ' ' + S.time : '') : '', '尚未選擇');
  r('取餐人', $('tName').value.trim(), '尚未填寫');
  var ls = lines(), sum = 0, n = 0;
  ls.forEach(function (l) { sum += l.total; n += l.qty; });
  fillItems($('tItems'), ls, n, sum);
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
  bad_phone: '請填寫 09 開頭的 10 碼手機號碼。', bad_name: '請填寫姓名。', bad_pizza: '有披薩無法辨識，請重新整理頁面再試。',
  bad_items: '請至少選一個披薩。', bad_qty: '數量有誤，請重新整理頁面再試。', too_many_pizzas: '一張單最多 30 個披薩，更多請來電。',
  too_many_items: '客製披薩最多 10 種，請減少後再送出。',
  bad_config: '有 3D 配方無法辨識，請移除該筆後重新帶入。', custom_needs_detail: '客製披薩請先帶入 3D 配方。',
  note_too_long: '備註太長，請縮短後再送出。', too_many_requests: '操作太頻繁，請稍等一分鐘再試。',
  timeout: '伺服器回應逾時（可能正在喚醒），請稍後再試。重送不會重複下單。'
};
$('tForm').addEventListener('submit', function (e) {
  e.preventDefault(); if (busy) return;
  if (!BASE) { $('dbwarn').hidden = false; return; }
  var name = $('tName').value.trim(), phone = $('tPhone').value.replace(/[\s-]/g, '');
  var note = $('tNote').value.trim(), firstBad = null;
  var dp = dateProblem($('tDate').value);
  if (dp || !S.date) { showErr('tDateErr', dp || '請選擇取餐日期。'); firstBad = firstBad || $('tDate'); }
  if (!S.time) { showErr('tTimeErr', undefined); firstBad = firstBad || $('tTimes').querySelector('.chip:not(:disabled)') || $('tTimes'); }
  if (!lines().length) { showErr('tPizzaErr', '請至少選一個披薩：經典口味按 ＋ 加數量，或去 3D 工坊配一個。'); firstBad = firstBad || $('tClassics').querySelector('.step:last-child'); }
  if (!name) { showErr('tNameErr', undefined); $('tName').setAttribute('aria-invalid', 'true'); firstBad = firstBad || $('tName'); }
  if (!/^09\d{8}$/.test(phone)) { showErr('tPhoneErr', undefined); $('tPhone').setAttribute('aria-invalid', 'true'); firstBad = firstBad || $('tPhone'); }
  if (firstBad) { $('tFormErr').hidden = true; firstBad.focus(); return; }

  var items = [];
  CAT.menu.forEach(function (m) { if (S.cart.classic[m.id]) items.push({ pizza: m.id, qty: S.cart.classic[m.id] }); });
  S.cart.custom.forEach(function (c) {
    items.push({ pizza: 'custom', qty: c.qty, note: c.note.trim(), builderConfig: { crust: c.crust, toppings: c.toppings } });
  });
  var payload = { pickupDate: S.date, pickupTime: S.time, customerName: name, customerPhone: phone, items: items, customPizzaNote: note };
  var fp = JSON.stringify(payload);
  payload.requestId = (pend && pend.fp === fp) ? pend.id : rid(); pend = { fp: fp, id: payload.requestId }; // 重送同一張單用同一個 requestId
  busy = true; var btn = $('tSubmit'); btn.disabled = true; btn.textContent = '送出中…';
  var slow = setTimeout(function () { btn.textContent = '正在喚醒伺服器並送出…'; }, 4000);
  function end() { clearTimeout(slow); busy = false; btn.disabled = false; btn.textContent = '送出外帶訂單'; }
  post(payload).then(function (j) {
    end(); pend = null;
    if (!j.order || typeof j.order.pickupDate !== 'string' || !Array.isArray(j.order.items)) throw new Error('fail');
    Cart.clear(); S.cart = Cart.empty();
    showDone(j.order);
  }).catch(function (err) {
    end();
    var fe = $('tFormErr'); fe.hidden = false;
    fe.textContent = MSG[err && err.message] || '送出失敗，請稍後再試，或來電 (02) 2345-6789。';
  });
});
function orderItems(o) {
  return o.items.map(function (it) {
    var n = [];
    if (it.builderConfig && it.builderConfig.summary) n.push(it.builderConfig.summary.replace(/（預估 NT\$ \d+）$/, ''));
    if (it.note) n.push(it.note);
    return { name: it.pizzaItem, note: n.join('｜'), qty: it.qty, total: typeof it.lineTotal === 'number' ? it.lineTotal : null };
  });
}
function fillOrder(dl, ul, o) {
  dl.textContent = '';
  row(dl, '取餐時間', dlabel(o.pickupDate) + ' ' + o.pickupTime);
  row(dl, '取餐人', o.customerName + '　' + o.customerPhone);
  if (o.customPizzaNote) row(dl, '整單備註', o.customPizzaNote);
  fillItems(ul, orderItems(o), o.totalQty, typeof o.estTotal === 'number' ? o.estTotal : null);
}
function showDone(o) {
  $('tForm').hidden = true; $('tLookup').hidden = true; var d = $('tDone'); d.hidden = false;
  $('tDoneCode').textContent = o.code;
  fillOrder($('tDoneList'), $('tDoneItems'), o);
  d.focus(); d.scrollIntoView({ block: 'start' });
}
$('tAgain').onclick = function () {
  $('tDone').hidden = true; $('tForm').hidden = false; $('tLookup').hidden = false;
  S.time = ''; S.cart = fitCatalog(Cart.load()); $('tNote').value = ''; updateCount();
  renderAll(); window.scrollTo({ top: 0 });
};

/* ---------- 憑證卡：複製、列印 ---------- */
$('tCopy').onclick = function () {
  var btn = this, code = $('tDoneCode').textContent, label = btn.textContent;
  function ok() { btn.textContent = '已複製！'; $('tCopyMsg').textContent = '已複製取餐碼 ' + code; setTimeout(function () { btn.textContent = label; $('tCopyMsg').textContent = ''; }, 2000); }
  function legacy() {
    var ta = document.createElement('textarea'); ta.value = code; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(ta); ta.select(); var done = false;
    try { done = document.execCommand('copy'); } catch (e) { /* 忽略 */ }
    document.body.removeChild(ta);
    if (done) ok(); else { btn.textContent = '請手動複製取餐碼'; setTimeout(function () { btn.textContent = label; }, 2500); }
  }
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(ok, legacy); else legacy();
};
$('tPrint').onclick = function () { window.print(); };

/* ---------- 查詢外帶訂單（取餐碼 + 電話） ---------- */
function lkMsg(t) { var m = $('tLkMsg'); m.textContent = t || ''; m.hidden = !t; }
$('tLkCode').addEventListener('input', function () { this.value = this.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''); });
$('tLookupForm').addEventListener('submit', function (e) {
  e.preventDefault(); if (lkBusy) return;
  if (!BASE) { $('dbwarn').hidden = false; return; }
  var code = $('tLkCode').value.trim().toUpperCase(), ph = $('tLkPhone').value.replace(/[\s-]/g, '');
  if (!/^(TK-)?[A-HJKMNP-Z2-9]{4}$/.test(code)) { lkMsg('請輸入取餐碼，例如 TK-K7M2。'); $('tLkCode').focus(); return; }
  if (!/^09\d{8}$/.test(ph)) { lkMsg('請輸入下單時留的 09 開頭 10 碼手機號碼。'); $('tLkPhone').focus(); return; }
  lkMsg(''); $('tLkResult').hidden = true; lkBusy = true;
  var btn = $('tLkBtn'); btn.disabled = true; btn.textContent = '查詢中…';
  var slow = setTimeout(function () { btn.textContent = '正在喚醒伺服器並查詢…'; }, 4000);
  function end() { clearTimeout(slow); lkBusy = false; btn.disabled = false; btn.textContent = '查詢訂單'; }
  var ac = window.AbortController ? new AbortController() : null, kill = setTimeout(function () { if (ac) ac.abort(); }, 75000);
  fetch(TAKEOUT + '?code=' + encodeURIComponent(code) + '&phone=' + encodeURIComponent(ph), { cache: 'no-store', signal: ac ? ac.signal : undefined })
    .then(function (r) { return r.json().then(function (j) { return { s: r.status, j: j }; }); })
    .then(function (x) {
      clearTimeout(kill); end();
      if (!x.j || !x.j.ok) { lkMsg(x.s === 404 ? '找不到這筆訂單，請確認取餐碼與電話是否正確。' : x.s === 429 ? MSG.too_many_requests : '查詢失敗，請稍後再試，或來電 (02) 2345-6789。'); return; }
      var o = x.j.order, box = $('tLkResult'); box.textContent = ''; box.hidden = false;
      var head = mk('div', 'lkhead'); head.appendChild(mk('b', '', o.code)); head.appendChild(mk('span', 'pill warm', o.status === 'pending' ? '已收到訂單' : o.status)); box.appendChild(head);
      var dl = mk('dl'), ul = mk('ul', 'items'); fillOrder(dl, ul, o); box.appendChild(dl); box.appendChild(ul);
    }, function (err) {
      clearTimeout(kill); end();
      lkMsg(err && err.name === 'AbortError' ? MSG.timeout : '查詢失敗，請稍後再試，或來電 (02) 2345-6789。');
    });
});

/* ---------- 其他事件 ---------- */
function updateCount() {
  var n = Array.from($('tNote').value).length, c = $('tNoteCount'); c.textContent = n; c.className = n >= NOTE_MAX ? 'full' : '';
}
$('tNote').addEventListener('input', updateCount);
$('tName').addEventListener('input', function () { showErr('tNameErr', false); this.removeAttribute('aria-invalid'); renderSum(); });
$('tPhone').addEventListener('input', function () { showErr('tPhoneErr', false); this.removeAttribute('aria-invalid'); });
$('tDate').addEventListener('input', onDate);
$('tDate').addEventListener('change', onDate);
$('tClear').onclick = function () {
  S.cart.custom = []; persist(); syncs = syncs.slice(0, baseSyncs); renderCustoms(); showErr('tPizzaErr', false); $('tToBuilder').focus();
};

function renderAll() {
  syncs = []; renderTimes(); renderClassics(); baseSyncs = syncs.length; renderCustoms();
}

/* ---------- 啟動 ---------- */
function init(cat) {
  CAT = cat;
  S.cart = fitCatalog(Cart.load());
  var fromBuilder = false, u = recipeFromUrl();
  try { fromBuilder = new URLSearchParams(location.search).get('recipe') === '1'; } catch (e) { /* 舊瀏覽器 */ }
  if (u && byId(CAT.crusts, u.crust)) { // 沒有 localStorage 時從網址帶回來的單一配方
    u.toppings = u.toppings.filter(function (id) { return byId(CAT.toppings, id); });
    Cart.addCustom(S.cart, u); fromBuilder = true;
  }
  if (fromBuilder) {
    // 網址上的 ?recipe=1 之類參數用完就清掉，重新整理時不會重複帶入
    try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) { /* 忽略 */ }
  }
  var t = tpeToday(), d = firstOpenDate(), di = $('tDate');
  di.min = t; di.max = addDays(t, MAX_DAYS); di.value = d;
  if (d !== t) $('tDateHint').textContent = '今天公休或已過最後取餐時間，已先帶入下一個營業日。可預約今天起 14 天內，週一公休。';
  onDate(); renderAll(); updateCount();
  if (fromBuilder) setTimeout(function () { var el = $('tCustoms'); if (el.offsetParent) el.scrollIntoView({ block: 'center' }); }, 60);
}
if (!BASE) { $('dbwarn').hidden = false; }
fetch('catalog.json').then(function (r) { if (!r.ok) throw new Error('catalog'); return r.json(); })
  .then(init, function () { $('dbwarn').textContent = '菜單資料載入失敗，請重新整理頁面，或來電 (02) 2345-6789。'; $('dbwarn').hidden = false; });
})();
