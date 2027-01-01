'use strict';
/**
 * 菜單（Collection：menu_items）
 * 菜單頁（Vue）從 GET /api/menu 讀這張表；外帶訂單的經典口味名稱與價格也以這張表為準。
 * 第一次啟動、集合是空的時候，會用 data/menu-seed.json 自動建好七款；之後要改菜單就直接改資料庫
 * （Atlas 的 Browse Collections 或 Compass），伺服器不會再把你的修改蓋回去。
 *
 * 欄位：id（唯一代號）、order（排序）、name、nameEn、price、cats（分類：classic／meat／veg）、
 *       badge（徽章文字，可留空）、desc（說明）、available（false 就下架）
 */
const fs = require('fs');
const path = require('path');

const COLLECTION = 'menu_items';
const SEED = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'menu-seed.json'), 'utf8'));

const collection = (db) => db.collection(COLLECTION);

async function ensureIndexes(col) {
  await col.createIndex({ id: 1 }, { unique: true });
  await col.createIndex({ order: 1 });
}

/** 集合是空的才建立預設菜單；回傳是否有建立 */
async function seedIfEmpty(col) {
  if ((await col.estimatedDocumentCount()) > 0) return false;
  try {
    await col.insertMany(SEED.map((d) => Object.assign({}, d, { available: true })), { ordered: false });
  } catch (e) {
    if (!e || e.code !== 11000) throw e; // 兩台伺服器同時啟動、已被另一台建好：忽略
  }
  return true;
}

/** 整理成前端要用的固定格式（資料庫裡被改壞的欄位用預設值補上，缺 id 或名稱的整筆丟掉） */
function shape(d) {
  if (!d || typeof d.id !== 'string' || !d.id || typeof d.name !== 'string' || !d.name) return null;
  const price = Number(d.price);
  return {
    id: d.id, name: d.name, nameEn: typeof d.nameEn === 'string' ? d.nameEn : '',
    price: Number.isFinite(price) && price >= 0 ? price : 0,
    cats: Array.isArray(d.cats) ? d.cats.filter((c) => typeof c === 'string') : [],
    badge: typeof d.badge === 'string' ? d.badge : '',
    desc: typeof d.desc === 'string' ? d.desc : '',
    order: Number(d.order) || 0,
  };
}

/** 上架中的菜單，依 order 排序 */
async function listPublic(col) {
  const rows = await col.find({ available: { $ne: false } }, { projection: { _id: 0 } }).sort({ order: 1 }).toArray();
  return rows.map(shape).filter(Boolean);
}

/** 資料庫連不上時的備用菜單（就是預設的七款） */
const seed = () => SEED.map(shape);

module.exports = { COLLECTION, collection, ensureIndexes, seedIfEmpty, listPublic, seed, shape };
