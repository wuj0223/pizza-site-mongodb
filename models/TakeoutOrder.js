'use strict';
/**
 * 外帶取餐訂單（Collection：takeout_orders）
 * 和內用訂位（models/Reservation.js、Collection：reservations）是兩張完全獨立的表。
 * 3D 工坊的配方（builderConfig）與客製化備註（customPizzaNote）只會進到這張表。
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
const MENU_BY_ID = new Map(CATALOG.menu.map((m) => [m.id, m]));
const MENU_BY_NAME = new Map(CATALOG.menu.map((m) => [m.name, m]));
const CRUST_BY_ID = new Map(CATALOG.crusts.map((c) => [c.id, c]));
const TOPPING_BY_ID = new Map(CATALOG.toppings.map((t) => [t.id, t]));

const PICKUP_TIMES = LUNCH.concat(DINNER); // 取餐時間 = 營業時段（每 30 分鐘一格）
const MAX_DAYS = 14;                        // 最多預約未來 14 天
const LEAD_MINUTES = 30;                    // 當天取餐至少要提前 30 分鐘
const NOTE_MAX = 240;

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

  // 披薩：可以傳菜單代號（margherita…）、菜單名稱，或 custom
  const rawItem = str(d.pizzaItem, 40);
  let item = null;
  if (rawItem === CUSTOM.id || rawItem === CUSTOM.name) item = CUSTOM;
  else item = MENU_BY_ID.get(rawItem) || MENU_BY_NAME.get(rawItem) || null;
  if (!item) return { error: 'bad_pizza' };
  const isCustom = item === CUSTOM;

  // 客製化備註：最多 240 字（以字元計，不是位元組）
  const noteRaw = typeof d.customPizzaNote === 'string' ? d.customPizzaNote.trim() : '';
  if (Array.from(noteRaw).length > NOTE_MAX) return { error: 'note_too_long' };

  // 3D 配方只會跟「客製化披薩」一起收；選經典口味時傳來的配方直接忽略
  let builderConfig = null;
  if (isCustom) {
    const r = buildConfig(d.builderConfig);
    if (r.error) return { error: r.error };
    builderConfig = r.config;
    if (!builderConfig && !noteRaw) return { error: 'custom_needs_detail' };
  }

  let requestId;
  if (typeof d.requestId === 'string' && REQUEST_ID_RE.test(d.requestId)) requestId = d.requestId;

  const doc = {
    pickupDate, pickupTime, customerName, customerPhone,
    pizzaItem: item.name, pizzaId: item.id,
    builderConfig,
    customPizzaNote: noteRaw,
    estTotal: isCustom ? (builderConfig ? builderConfig.estPrice : null) : item.price,
    status: 'pending',
    createdAt: new Date(),
  };
  if (requestId) doc.requestId = requestId;
  return { doc };
}

/** 回給前端的版本：拿掉資料庫內部欄位 */
function publicView(o) {
  if (!o) return o;
  const { _id, requestId, ...rest } = o; // eslint-disable-line no-unused-vars
  return rest;
}

module.exports = {
  COLLECTION, CATALOG, CUSTOM, PICKUP_TIMES, MAX_DAYS, LEAD_MINUTES, NOTE_MAX,
  collection, ensureIndexes, newCode, normCode, buildConfig, validate, publicView,
};
