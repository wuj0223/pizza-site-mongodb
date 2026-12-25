/* ==========================================================
   外帶購物車的存取（localStorage）。3D 工坊的橋接腳本與「線上訂餐」頁的外帶面板共用這一份，
   只有這兩處會讀寫它；內用訂位面板（reserve.js）完全不碰。

   存的格式（key：pizza-takeout-cart）
     { v: 2,
       classic: { margherita: 2, pepperoni: 1 },                       // 經典口味：代號 → 數量
       custom:  [ { id, crust, toppings:[…], qty, note }, … ] }         // 3D 工坊客製：每一筆各自有數量與備註
   只存「代號」；名稱與價格一律由 catalog.json（前端）與伺服器（送出時）決定。
   ========================================================== */
(function () {
  'use strict';
  var KEY = 'pizza-takeout-cart', OLD_KEY = 'pizza-takeout-recipe';
  var MAX_CUSTOM = 10, MAX_QTY = 20, MAX_TOTAL = 30, NOTE_MAX = 100;

  function empty() { return { v: 2, classic: {}, custom: [] }; }
  function qty(n, min) { n = Math.floor(Number(n)); if (!(n >= min)) return min; return Math.min(n, MAX_QTY); }
  function uid() { return Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4); }
  function idList(a) { return (Array.isArray(a) ? a : []).filter(function (x) { return typeof x === 'string' && /^[a-z]{2,20}$/.test(x); }).slice(0, 20); }

  /** 把任何來源的資料整理成合法格式（壞資料直接丟掉，不會讓頁面壞掉） */
  function clean(c) {
    var out = empty();
    if (!c || typeof c !== 'object') return out;
    if (c.classic && typeof c.classic === 'object') {
      Object.keys(c.classic).forEach(function (k) {
        if (/^[a-z]{2,20}$/.test(k) && qty(c.classic[k], 0) > 0) out.classic[k] = qty(c.classic[k], 0);
      });
    }
    (Array.isArray(c.custom) ? c.custom : []).slice(0, MAX_CUSTOM).forEach(function (r) {
      if (!r || typeof r.crust !== 'string' || !/^[a-z]{2,20}$/.test(r.crust)) return;
      out.custom.push({
        id: typeof r.id === 'string' && /^[a-z0-9]{4,20}$/.test(r.id) ? r.id : uid(),
        crust: r.crust, toppings: idList(r.toppings), qty: qty(r.qty, 1),
        note: typeof r.note === 'string' ? Array.from(r.note).slice(0, NOTE_MAX).join('') : ''
      });
    });
    return out;
  }
  function load() {
    var c = null;
    try { c = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { /* 沒有就算了 */ }
    if (!c) { // 舊版只存一筆配方（pizza-takeout-recipe），升級成一筆客製披薩
      var old = null;
      try { old = JSON.parse(localStorage.getItem(OLD_KEY) || 'null'); } catch (e) { /* 忽略 */ }
      if (old && old.crust) c = { custom: [{ crust: old.crust, toppings: old.toppings, qty: 1 }] };
    }
    return clean(c);
  }
  function save(c) {
    try { localStorage.setItem(KEY, JSON.stringify(c)); try { localStorage.removeItem(OLD_KEY); } catch (e) { /* 忽略 */ } return true; }
    catch (e) { return false; }
  }
  function clear() { try { localStorage.removeItem(KEY); localStorage.removeItem(OLD_KEY); } catch (e) { /* 忽略 */ } }

  function same(a, b) {
    if (a.crust !== b.crust || a.toppings.length !== b.toppings.length) return false;
    return a.toppings.every(function (t) { return b.toppings.indexOf(t) >= 0; });
  }
  function total(c) {
    var n = 0;
    Object.keys(c.classic).forEach(function (k) { n += c.classic[k]; });
    c.custom.forEach(function (r) { n += r.qty; });
    return n;
  }
  /** 新增一筆客製；配方跟既有的一樣就把那一筆數量 +1。回傳 { cart, status:'added'|'merged'|'full' } */
  function addCustom(c, r) {
    var rec = { crust: r.crust, toppings: idList(r.toppings) };
    for (var i = 0; i < c.custom.length; i++) {
      if (same(c.custom[i], rec)) {
        if (c.custom[i].qty >= MAX_QTY || total(c) >= MAX_TOTAL) return { cart: c, status: 'full' };
        c.custom[i].qty += 1; return { cart: c, status: 'merged', id: c.custom[i].id };
      }
    }
    if (c.custom.length >= MAX_CUSTOM || total(c) >= MAX_TOTAL) return { cart: c, status: 'full' };
    var item = { id: uid(), crust: rec.crust, toppings: rec.toppings, qty: 1, note: '' };
    c.custom.push(item);
    return { cart: c, status: 'added', id: item.id };
  }
  /** 重新調整某一筆：換成新配方，保留數量與備註；找不到那一筆就當成新增 */
  function replaceCustom(c, id, r) {
    for (var i = 0; i < c.custom.length; i++) {
      if (c.custom[i].id === id) { c.custom[i].crust = r.crust; c.custom[i].toppings = idList(r.toppings); return { cart: c, status: 'replaced', id: id }; }
    }
    return addCustom(c, r);
  }

  window.PizzaCart = {
    MAX_CUSTOM: MAX_CUSTOM, MAX_QTY: MAX_QTY, MAX_TOTAL: MAX_TOTAL, NOTE_MAX: NOTE_MAX,
    empty: empty, clean: clean, load: load, save: save, clear: clear, total: total, addCustom: addCustom, replaceCustom: replaceCustom
  };
})();
