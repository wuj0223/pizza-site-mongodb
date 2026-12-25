/* ==========================================================
   3D 工坊 → 外帶訂單 的橋接腳本
   - builder.html / builder.css / builder.js 都沒有改；這支檔案（與 cart-store.js）由 server.js 在送出 builder.html 時附加。
   - 做兩件事：
     1. 把工坊右下角的「帶入訂位備註」鈕改成「帶入外帶訂單」：讀取目前選的餅皮與配料，
        加進外帶購物車（localStorage，可以連續帶入多個），再跳到「線上訂餐」頁的外帶面板。
        配方只會交給外帶面板，不會交給內用訂位。
     2. 從外帶面板用 ?from=takeout 進來時，頂端顯示提示條；加上 &edit=<購物車那一筆的 id> 時，把那一筆還原回工坊讓你調整。
   - 配方只存「餅皮代號 + 配料代號」；名稱與價格由外帶面板／伺服器依 catalog.json 計算。
   ========================================================== */
(function () {
  'use strict';
  var Cart = window.PizzaCart;
  var btn = document.getElementById('toReserve');
  if (!btn || !Cart) return;
  var TARGET = 'reserve.html#takeout';

  var q = null;
  try { q = new URLSearchParams(location.search); } catch (e) { /* 舊瀏覽器：視為沒有參數 */ }
  var fromTakeout = !!q && q.get('from') === 'takeout';
  var editId = fromTakeout ? (q.get('edit') || '') : '';

  /* ---- 名稱 → 代號：讀 catalog.json（與外帶面板、伺服器同一份） ---- */
  var catPromise = null;
  function catalog() {
    if (!catPromise) catPromise = fetch('catalog.json').then(function (r) { if (!r.ok) throw new Error('catalog'); return r.json(); });
    return catPromise;
  }

  /* ---- 從工坊畫面上讀出目前的配方 ---- */
  function pressedNames(sel) {
    var out = [];
    [].forEach.call(document.querySelectorAll(sel), function (b) { out.push(b.textContent.trim()); });
    return out;
  }
  function readRecipe(cat) {
    var crustName = (document.querySelector('#crusts .chip[aria-pressed="true"] b') || {}).textContent;
    if (!crustName) return null;
    var crust = cat.crusts.filter(function (c) { return c.name === crustName.trim(); })[0];
    if (!crust) return null;
    var names = pressedNames('#base .chip[aria-pressed="true"] b, #meats .chip[aria-pressed="true"] b, #veg .chip[aria-pressed="true"] b');
    var toppings = cat.toppings.filter(function (t) { return names.indexOf(t.name) >= 0; }).map(function (t) { return t.id; });
    return { crust: crust.id, toppings: toppings };
  }
  function flash(text, ms) {
    var old = btn.textContent;
    btn.textContent = text;
    setTimeout(function () { btn.textContent = old; btn.disabled = false; }, ms);
  }

  /* ---- 1. 「帶入外帶訂單」 ---- */
  btn.textContent = editId ? '更新這一筆並回外帶訂單' : '帶入外帶訂單';
  btn.title = '先選好餅皮，再把這份披薩加進外帶訂單（可以重複帶入多個）';
  btn.onclick = function () {
    btn.disabled = true;
    catalog().then(function (cat) {
      var r = readRecipe(cat);
      if (!r) { btn.disabled = false; return; }
      var cart = Cart.load();
      var res = editId ? Cart.replaceCustom(cart, editId, r) : Cart.addCustom(cart, r);
      if (res.status === 'full') { flash('外帶訂單已滿（最多 ' + Cart.MAX_CUSTOM + ' 種客製、共 ' + Cart.MAX_TOTAL + ' 個）', 3500); return; }
      if (!Cart.save(cart)) { // 存不了就改用網址帶這一個
        location.href = 'reserve.html?crust=' + encodeURIComponent(r.crust) + '&toppings=' + encodeURIComponent(r.toppings.join(',')) + '#takeout';
        return;
      }
      location.href = 'reserve.html?recipe=1#takeout';
    }, function () { flash('帶入失敗，請重試', 2500); });
  };

  /* ---- 2. 從外帶面板進來：提示條 ---- */
  if (fromTakeout) {
    var st = document.createElement('style');
    st.textContent = '.tk-banner{margin:0 0 20px;padding:12px 16px;border:1px solid rgba(255,138,61,.45);border-radius:10px;background:rgba(255,138,61,.12)}' +
      '.tk-banner a{color:var(--ember);white-space:nowrap}';
    document.head.appendChild(st);
    var head = document.querySelector('.builder .head');
    var cart0 = Cart.load();
    var p = document.createElement('p');
    p.className = 'tk-banner';
    p.setAttribute('role', 'status');
    var idx = -1;
    cart0.custom.forEach(function (c, i) { if (c.id === editId) idx = i; });
    p.appendChild(document.createTextNode(editId && idx >= 0
      ? '你正在調整外帶訂單裡的「客製披薩 #' + (idx + 1) + '」。改好後按右下角的按鈕，這一筆會被更新（數量與備註不變）。 '
      : '你正在為外帶訂單客製披薩' + (cart0.custom.length ? '（目前已帶入 ' + cart0.custom.length + ' 種）' : '') + '。配好後按右下角的「帶入外帶訂單」，可以連續配多個。 '));
    var back = document.createElement('a');
    back.href = TARGET;
    back.textContent = '不帶入，返回外帶訂單';
    p.appendChild(back);
    if (head && head.parentNode) head.parentNode.insertBefore(p, head); else document.body.insertBefore(p, document.body.firstChild);
  }

  /* ---- 3. 調整配方：把外帶購物車裡那一筆還原回工坊 ---- */
  if (editId && typeof window.pizzaPreset === 'function') {
    var saved = Cart.load().custom.filter(function (c) { return c.id === editId; })[0];
    if (saved) {
      catalog().then(function (cat) {
        var crust = cat.crusts.filter(function (c) { return c.id === saved.crust; })[0];
        if (!crust) return;
        var ids = saved.toppings.filter(function (id) { return cat.toppings.some(function (t) { return t.id === id; }); });
        window.pizzaPreset(ids); // 工坊內建：先放上餅皮，再套用配料
        if (crust.id !== cat.crusts[0].id) { // 工坊預設放第一種餅皮；要薄脆就再點一下薄脆鈕
          [].forEach.call(document.querySelectorAll('#crusts .chip'), function (b) {
            var n = b.querySelector('b');
            if (n && n.textContent.trim() === crust.name && b.getAttribute('aria-pressed') !== 'true') b.click();
          });
        }
      }, function () { /* 還原失敗不影響使用 */ });
    }
  }
})();
