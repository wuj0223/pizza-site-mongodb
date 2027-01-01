'use strict';
/**
 * 外帶取餐訂單（Collection：takeout_orders）
 * 和內用訂位（models/Reservation.js、Collection：reservations）是兩張完全獨立的表。
 * 3D 工坊的配方（builderConfig）與備註只會進到這張表。
 *
 * 一張外帶訂單是「購物車」：items 陣列裡有多個品項，每個品項各自有數量（qty）。
 *   - 經典口味：{ pizza: 'margherita', qty: 2 }
 *   - 3D 客製：  { pizza: 'custom', qty: 1, builderConfig: { crust, toppings }, note: '餅皮烤焦一點' }（可以有很多筆，各自一組配方）
 * 整單另外有一個 customPizzaNote（整單備註，例如「切 8 片」）。
 *
 * 價格與名稱以 public/catalog.json 為準：前端只傳「餅皮代號 + 配料代號」，
 * 名稱、單價、預估總價都由伺服器自己算，所以不能用改封包的方式竄改價格。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { str, todayTaipei, minutesNowTaipei, parseDate, addDays, normPhone, PHONE_RE } = require('../lib/util');
const { LUNCH, DINNER } = require('./Reservation');

const COLLECTION = 'takeout_orders';
const CATALOG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'catalog.json'), 'utf8'));

const CUSTOM = { id: 'custom', name: '客製化披薩（3D 工坊）' };
// 經典口味：預設用 catalog.json，伺服器啟動後會用資料庫的 menu_items 換掉（見 setMenu）
let MENU_LIST = CATALOG.menu.map((m) => ({ id: m.id, name: m.name, price: m.price }));
let MENU_BY_ID = new Map(MENU_LIST.map((m) => [m.id, m]));
let MENU_BY_NAME = new Map(MENU_LIST.map((m) => [m.name, m]));
/** 用資料庫裡的菜單（menu_items）更新經典口味的名稱與價格；訂單的計價因此永遠和菜單頁一致 */
function setMenu(items) {
  const list = (Array.isArray(items) ? items : [])
    .filter((m) => m && typeof m.id === 'string' && typeof m.name === 'string' && Number.isFinite(m.price) && m.price >= 0)
    .map((m) => ({ id: m.id, name: m.name, price: m.price }));
  MENU_LIST = list;
  MENU_BY_ID = new Map(list.map((m) => [m.id, m]));
  MENU_BY_NAME = new Map(list.map((m) => [m.name, m]));
}
const CRUST_BY_ID = new Map(CATALOG.crusts.map((c) => [c.id, c]));
const TOPPING_BY_ID = new Map(CATALOG.toppings.map((t) => [t.id, t]));

const PICKUP_TIMES = LUNCH.concat(DINNER); // 取餐時間 = 營業時段（每 30 分鐘一格）
const MAX_DAYS = 14;                        // 最多預約未來 14 天
const LEAD_MINUTES = 30;                    // 當天取餐至少要提前 30 分鐘
const NOTE_MAX = 240;                        // 整單備註
const LINE_NOTE_MAX = 100;                  // 每一筆客製披薩自己的備註
const MAX_LINE_QTY = 20;                    // 每個品項最多 20 個
const MAX_TOTAL_QTY = 30;                   // 一張單最多 30 個披薩
const MAX_CUSTOM_LINES = 10;                // 最多 10 筆不同配方的客製披薩
const MAX_LINES = 20;                       // items 陣列長度上限

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 去掉容易看錯的 I L O 0 1
const CODE_RE = /^TK-[A-HJKMNP-Z2-9]{4}$/;
const REQUEST_ID_RE = /^[A-Za-z0-9_-]{16,40}$/;

const collection = (db) => db.collection(COLLECTION);
async function ensureIndexes(col) {
  await col.createIndex({ code: 1 }, { unique: true });
  // 同一次送出（網路逾時後重送）用同一個 requestId，伺服器就不會重複建單
  await col.createIndex({ requestId: 1 }, { unique: true, partialFilterExpression: { requestId: { $type: 'string' } } });
  await col.createIndex({ pickupDate: 1, pickupTime: 1 });
  await col.createIndex({ customerPhone: 1 });
}

function newCode() {
  let s = 'TK-';
  for (let i = 0; i < 4; i++) s += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
  return s;
}
/** 查詢用：接受 "tk-ab12"、"AB12" 等寫法，統一成 TK-XXXX；不合格回傳 '' */
function normCode(v) {
  let s = str(v, 10).toUpperCase();
  if (/^[A-HJKMNP-Z2-9]{4}$/.test(s)) s = 'TK-' + s;
  return CODE_RE.test(s) ? s : '';
}

const idOf = (v) => (typeof v === 'string' ? v : v && typeof v === 'object' && typeof v.id === 'string' ? v.id : '');

/**
 * 3D 工坊配方 → 伺服器端快照。只認 { crust, toppings } 兩個欄位，
 * 其他欄位一律丟掉；名稱與價格全部查 catalog.json，不採用前端傳來的。
 */
function buildConfig(cfg) {
  if (cfg === undefined || cfg === null) return { config: null };
  if (typeof cfg !== 'object' || Array.isArray(cfg)) return { error: 'bad_config' };
  const crust = CRUST_BY_ID.get(idOf(cfg.crust));
  if (!crust) return { error: 'bad_config' };
  const raw = cfg.toppings === undefined ? [] : cfg.toppings;
  if (!Array.isArray(raw) || raw.length > 20) return { error: 'bad_config' };
  const picked = new Set();
  for (const v of raw) {
    const id = idOf(v);
    if (!TOPPING_BY_ID.has(id)) return { error: 'bad_config' };
    picked.add(id);
  }
  const toppings = CATALOG.toppings.filter((t) => picked.has(t.id)).map((t) => ({ id: t.id, name: t.name, price: t.price }));
  const toppingsTotal = toppings.reduce((n, t) => n + t.price, 0);
  const estPrice = crust.price + toppingsTotal;
  const summary = crust.name + (toppings.length ? '｜' + toppings.map((t) => t.name).join('、') : '') + '（預估 NT$ ' + estPrice + '）';
  return {
    config: {
      source: '3d-builder',
      crust: { id: crust.id, name: crust.name, price: crust.price },
      toppings, toppingsTotal, estPrice, summary,
    },
  };
}

const chars = (v) => Array.from(v).length;

/**
 * 把前端送來的品項整理成「經典口味合併後 + 每筆客製各一列」。回傳 { lines } 或 { error }。
 * 舊版前端（單一披薩：pizzaItem + builderConfig）也收，等同 qty 1 的單一品項。
 */
function buildItems(d, orderNote) {
  let raw = d.items;
  let legacyNote = false;
  if (raw === undefined && d.pizzaItem !== undefined) {
    const one = { pizza: d.pizzaItem, qty: 1, builderConfig: d.builderConfig };
    const name = str(d.pizzaItem, 40);
    if ((name === CUSTOM.id || name === CUSTOM.name) && (d.builderConfig === undefined || d.builderConfig === null) && orderNote) {
      one.note = orderNote; legacyNote = true; // 舊版「只有備註的客製披薩」：把備註當成這一筆的備註
    }
    raw = [one];
  }
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_LINES) return { error: 'bad_items' };

  const classic = new Map();
  const customs = [];
  for (const it of raw) {
    if (!it || typeof it !== 'object' || Array.isArray(it)) return { error: 'bad_items' };
    const qty = it.qty === undefined ? 1 : it.qty;
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_LINE_QTY) return { error: 'bad_qty' };
    const name = str(it.pizza, 40);
    if (name === CUSTOM.id || name === CUSTOM.name) {
      if (customs.length >= MAX_CUSTOM_LINES) return { error: 'too_many_items' };
      const r = buildConfig(it.builderConfig);
      if (r.error) return { error: r.error };
      const note = typeof it.note === 'string' ? it.note.trim() : '';
      if (chars(note) > (legacyNote ? NOTE_MAX : LINE_NOTE_MAX)) return { error: 'note_too_long' };
      if (!r.config && !note) return { error: 'custom_needs_detail' };
      customs.push({ qty, builderConfig: r.config, note });
    } else {
      const m = MENU_BY_ID.get(name) || MENU_BY_NAME.get(name);
      if (!m) return { error: 'bad_pizza' };
      const sum = (classic.get(m.id) || 0) + qty;           // 同一款重複出現就合併
      if (sum > MAX_LINE_QTY) return { error: 'bad_qty' };
      classic.set(m.id, sum);                               // 經典口味不收配方與備註，傳來的一律忽略
    }
  }

  const lines = [];
  for (const m of MENU_LIST) {
    if (classic.has(m.id)) lines.push({ pizzaId: m.id, pizzaItem: m.name, qty: classic.get(m.id), unitPrice: m.price, builderConfig: null, note: '' });
  }
  customs.forEach((c, i) => lines.push({
    pizzaId: CUSTOM.id, pizzaItem: '客製化披薩 #' + (i + 1), qty: c.qty,
    unitPrice: c.builderConfig ? c.builderConfig.estPrice : null, builderConfig: c.builderConfig, note: c.note,
  }));
  lines.forEach((l) => { l.lineTotal = l.unitPrice === null ? null : l.unitPrice * l.qty; });
  const totalQty = lines.reduce((n, l) => n + l.qty, 0);
  if (totalQty > MAX_TOTAL_QTY) return { error: 'too_many_pizzas' };
  return { lines, totalQty, movedNote: legacyNote };
}

/**
 * 驗證並整理一筆外帶訂單（不含取餐碼，由路由產生）。回傳 { doc } 或 { error }。
 * now 可傳入 Date 方便測試。
 */
function validate(d, now = new Date()) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return { error: 'bad_request' };

  const pickupDate = str(d.pickupDate, 10);
  const pd = parseDate(pickupDate);
  if (!pd) return { error: 'bad_date' };
  const today = todayTaipei(now);
  if (pickupDate < today) return { error: 'past_date' };
  if (pickupDate > addDays(today, MAX_DAYS)) return { error: 'too_far' };
  if (pd.dow === 1) return { error: 'closed_monday' };

  const pickupTime = str(d.pickupTime, 5);
  if (!PICKUP_TIMES.includes(pickupTime)) return { error: 'bad_time' };
  if (pickupDate === today) {
    const [h, m] = pickupTime.split(':').map(Number);
    if (h * 60 + m < minutesNowTaipei(now) + LEAD_MINUTES) return { error: 'lead_time' };
  }

  const customerName = str(d.customerName, 30);
  if (!customerName) return { error: 'bad_name' };
  const customerPhone = normPhone(d.customerPhone);
  if (!PHONE_RE.test(customerPhone)) return { error: 'bad_phone' };

  // 整單備註：最多 240 字（以字元計，不是位元組）
  let orderNote = typeof d.customPizzaNote === 'string' ? d.customPizzaNote.trim() : '';
  if (chars(orderNote) > NOTE_MAX) return { error: 'note_too_long' };

  const built = buildItems(d, orderNote);
  if (built.error) return { error: built.error };
  if (built.movedNote) orderNote = ''; // 舊版「只有備註的客製披薩」：備註已搬到品項上，整單備註清空

  let requestId;
  if (typeof d.requestId === 'string' && REQUEST_ID_RE.test(d.requestId)) requestId = d.requestId;

  const priced = built.lines.every((l) => l.lineTotal !== null);
  const doc = {
    pickupDate, pickupTime, customerName, customerPhone,
    items: built.lines,
    pizzaItem: built.lines.map((l) => l.pizzaItem + ' ×' + l.qty).join('、'), // 一行摘要，方便在 Compass 裡直接看
    totalQty: built.totalQty,
    customPizzaNote: orderNote,
    estTotal: priced ? built.lines.reduce((n, l) => n + l.lineTotal, 0) : null,
    status: 'pending',
    createdAt: new Date(),
  };
  if (requestId) doc.requestId = requestId;
  return { doc };
}

/** 回給前端的版本：拿掉資料庫內部欄位；舊版（單一披薩）的訂單補成 items 格式，前端只需要處理一種 */
function publicView(o) {
  if (!o) return o;
  const { _id, requestId, ...rest } = o; // eslint-disable-line no-unused-vars
  if (!Array.isArray(rest.items)) {
    const est = typeof rest.estTotal === 'number' ? rest.estTotal : null;
    rest.items = [{
      pizzaId: rest.pizzaId || '', pizzaItem: rest.pizzaItem || '', qty: 1, unitPrice: est, lineTotal: est,
      builderConfig: rest.builderConfig || null, note: rest.customPizzaNote || '',
    }];
    rest.totalQty = 1;
    rest.customPizzaNote = '';
    delete rest.builderConfig; delete rest.pizzaId;
  }
  return rest;
}

module.exports = {
  COLLECTION, CATALOG, CUSTOM, PICKUP_TIMES, MAX_DAYS, LEAD_MINUTES, NOTE_MAX, LINE_NOTE_MAX, MAX_LINE_QTY, MAX_TOTAL_QTY, MAX_CUSTOM_LINES,
  collection, ensureIndexes, newCode, normCode, buildConfig, validate, publicView, setMenu,
};
