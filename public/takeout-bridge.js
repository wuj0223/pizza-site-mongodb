/* ==========================================================
   3D 工坊 → 外帶取餐頁 的橋接腳本
   - builder.html / builder.css / builder.js 都沒有改；這支檔案由 server.js 在送出 builder.html 時附加。
   - 只做兩件事：
     1. 把工坊右下角的「帶入訂位備註」鈕改成「帶入外帶訂單」：讀取目前選的餅皮與配料，
        存成配方快照（localStorage），再跳到 takeout.html。配方只會交給外帶頁，不會交給內用訂位頁。
     2. 從外帶頁用 ?from=takeout 進來時，頂端顯示提示條；加上 &edit=1 時，把上次帶入的配方還原回工坊。
   - 配方只存「餅皮代號 + 配料代號」；名稱與價格由外帶頁／伺服器依 catalog.json 計算。
   ========================================================== */
(function () {
  'use strict';
  var KEY = 'pizza-takeout-recipe';
  var btn = document.getElementById('toReserve');
  if (!btn) return;

  var q = null;
  try { q = new URLSearchParams(location.search); } catch (e) { /* 舊瀏覽器：視為沒有參數 */ }
  var fromTakeout = !!q && q.get('from') === 'takeout';
  var edit = fromTakeout && q.get('edit') === '1';

  /* ---- 名稱 → 代號：讀 catalog.json（與外帶頁、伺服器同一份） ---- */
  var catPromise = null;
  function catalog() {
    if (!catPromise) {
      catPromise = fetch('catalog.json').then(function (r) { if (!r.ok) throw new Error('catalog'); return r.json(); });
    }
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
    return { v: 1, crust: crust.id, toppings: toppings, t: Date.now() };
  }

  /* ---- 1. 「帶入外帶訂單」 ---- */
  btn.textContent = '帶入外帶訂單';
  btn.title = '先選好餅皮，再把這份披薩帶到外帶取餐頁';
  btn.onclick = function () {
    btn.disabled = true;
    catalog().then(function (cat) {
      var r = readRecipe(cat);
      if (!r) { btn.disabled = false; return; }
      try { localStorage.setItem(KEY, JSON.stringify(r)); } catch (e) { /* 存不了就改用網址帶 */
        location.href = 'takeout.html?crust=' + encodeURIComponent(r.crust) + '&toppings=' + encodeURIComponent(r.toppings.join(','));
        return;
      }
      location.href = 'takeout.html?recipe=1';
    }, function () {
      btn.disabled = false;
      btn.textContent = '帶入失敗，請重試';
      setTimeout(function () { btn.textContent = '帶入外帶訂單'; }, 2500);
    });
  };

  /* ---- 2. 從外帶頁進來：提示條 ---- */
  if (fromTakeout) {
    var st = document.createElement('style');
    st.textContent = '.tk-banner{margin:0 0 20px;padding:12px 16px;border:1px solid rgba(255,138,61,.45);border-radius:10px;background:rgba(255,138,61,.12)}' +
      '.tk-banner a{color:var(--ember);white-space:nowrap}';
    document.head.appendChild(st);
    var head = document.querySelector('.builder .head');
    var p = document.createElement('p');
    p.className = 'tk-banner';
    p.setAttribute('role', 'status');
    p.appendChild(document.createTextNode('你正在為「外帶取餐」客製披薩。配好後按右下角的「帶入外帶訂單」，配方會帶回外帶頁。 '));
    var back = document.createElement('a');
    back.href = 'takeout.html';
    back.textContent = '不帶入，返回外帶頁';
    p.appendChild(back);
    if (head && head.parentNode) head.parentNode.insertBefore(p, head); else document.body.insertBefore(p, document.body.firstChild);
  }

  /* ---- 3. 重新調整：把上次帶入的配方還原回工坊 ---- */
  if (edit && typeof window.pizzaPreset === 'function') {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { /* 沒有就算了 */ }
    if (saved && Array.isArray(saved.toppings)) {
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
