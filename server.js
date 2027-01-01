'use strict';
/**
 * 披薩工坊：Express 伺服器（靜態網站 + 菜單 API + 內用訂位 API + 外帶取餐 API）＋ MongoDB
 *
 *   models/Reservation.js   內用訂位（Collection: reservations）
 *   models/TakeoutOrder.js  外帶取餐（Collection: takeout_orders），兩張表互不相通
 *   models/MenuItem.js      菜單（Collection: menu_items），菜單頁與外帶計價都讀這張表
 *   routes/reservations.js  /api/reservations
 *   routes/takeout.js       /api/takeout-orders（購物車式訂單：多個品項、各自數量）
 *   routes/menu.js          /api/menu
 *   lib/util.js             共用小工具
 */
const fs = require('fs');
const path = require('path');
const express = require('express');
const { MongoClient } = require('mongodb');

// 讀取 .env（不需要額外套件）
try {
  fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/).forEach((line) => {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  });
} catch (e) { /* 沒有 .env 就用環境變數 */ }

const { asyncH } = require('./lib/util');
const Reservation = require('./models/Reservation');
const TakeoutOrder = require('./models/TakeoutOrder');
const MenuItem = require('./models/MenuItem');
const reservationRoutes = require('./routes/reservations');
const takeoutRoutes = require('./routes/takeout');
const menuRoutes = require('./routes/menu');

const PORT = Number(process.env.PORT) || 3000;
const MONGODB_URI = process.env.MONGODB_URI;
const DB_NAME = process.env.DB_NAME || 'pizza';
const PUBLIC_DIR = path.join(__dirname, 'public');
const MENU_TTL = 30 * 1000; // 菜單在記憶體裡快取 30 秒：改了資料庫，最慢 30 秒後菜單頁與外帶計價都會跟上

async function main() {
  if (!MONGODB_URI) { console.error('請先設定 MONGODB_URI（見 README.md）'); process.exit(1); }
  const client = new MongoClient(MONGODB_URI);
  await client.connect();
  const db = client.db(DB_NAME);
  const resCol = Reservation.collection(db);     // reservations：內用訂位
  const takeCol = TakeoutOrder.collection(db);   // takeout_orders：外帶取餐
  const menuCol = MenuItem.collection(db);       // menu_items：菜單
  await Reservation.ensureIndexes(resCol);
  await TakeoutOrder.ensureIndexes(takeCol);
  await MenuItem.ensureIndexes(menuCol);
  if (await MenuItem.seedIfEmpty(menuCol)) console.log('menu_items 是空的，已建立預設菜單（七款）');

  /** 目前的菜單（30 秒快取）。資料庫讀不到時退回預設七款，網站不會因此壞掉 */
  let menuCache = null;
  async function getMenu() {
    if (menuCache && Date.now() - menuCache.at < MENU_TTL) return menuCache;
    let items, source = 'db';
    try { items = await MenuItem.listPublic(menuCol); } catch (e) {
      console.error('讀取菜單失敗，改用預設菜單：', e.message);
      items = MenuItem.seed(); source = 'fallback';
    }
    TakeoutOrder.setMenu(items); // 外帶訂單的經典口味計價跟著菜單走
    menuCache = { at: Date.now(), items, source };
    return menuCache;
  }
  await getMenu();

  const catalogFile = path.join(PUBLIC_DIR, 'catalog.json');
  const baseCatalog = JSON.parse(fs.readFileSync(catalogFile, 'utf8'));

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // Render 在前面有一層代理；這樣 req.ip 才是真正的使用者 IP（速率限制用）
  app.use((req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); next(); });

  // ---- API ----
  app.get('/api/health', (req, res) => {
    // 健康檢查：只回傳狀態，不查資料庫（供前端喚醒 Render 免費方案用）
    res.set('Cache-Control', 'no-store').json({ ok: true, status: 'awake' });
  });
  app.use('/api', express.json({ limit: '20kb' }));
  app.use('/api/menu', menuRoutes(getMenu));
  app.use('/api/reservations', reservationRoutes(resCol));
  app.use('/api/takeout-orders', takeoutRoutes(takeCol, getMenu));
  app.use('/api', (req, res) => res.status(404).json({ ok: false, error: 'not_found' }));

  // ---- 網頁 ----
  // catalog.json：餅皮與配料用檔案裡的，經典口味的名稱與價格換成資料庫的菜單（外帶頁、3D 工坊橋接都讀這一份）
  app.get('/catalog.json', asyncH(async (req, res) => {
    const m = await getMenu();
    const menu = m.items.map((d) => ({ id: d.id, name: d.name, price: d.price }));
    res.set('Cache-Control', 'public, max-age=30').json(Object.assign({}, baseCatalog, { menu }));
  }));

  // 外帶取餐已併入「線上訂餐」頁的切換面板；舊網址 takeout.html 導過去（保留 ?recipe=1 之類的參數）
  app.get('/takeout.html', (req, res) => {
    const i = req.originalUrl.indexOf('?');
    res.set('Cache-Control', 'no-store').redirect(302, '/reserve.html' + (i >= 0 ? req.originalUrl.slice(i) : '') + '#takeout');
  });

  /**
   * builder.html（3D 工坊）的版面不改：伺服器在送出時，於 </body> 前多附 js/cart-store.js 與 js/takeout-bridge.js 兩行。
   * 橋接腳本只做一件事：把工坊上的「帶入訂位備註」鈕改成「帶入外帶訂單」，把配方加進外帶購物車（可帶多個）。
   */
  const BRIDGE_TAG = '<script defer src="js/cart-store.js"></script><script defer src="js/takeout-bridge.js"></script>';
  app.get('/builder.html', (req, res, next) => {
    fs.readFile(path.join(PUBLIC_DIR, 'builder.html'), 'utf8', (err, html) => {
      if (err) return next();
      if (!html.includes('takeout-bridge.js')) html = html.replace('</body>', BRIDGE_TAG + '</body>');
      res.set('Cache-Control', 'public, max-age=300').type('html').send(html);
    });
  });

  app.use(express.static(PUBLIC_DIR, { maxAge: '5m' }));
  app.use((req, res) => res.status(404).type('text').send('Not Found'));

  // ---- 錯誤處理 ----
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err && err.type === 'entity.parse.failed') return res.status(400).json({ ok: false, error: 'bad_json' });
    if (err && err.type === 'entity.too.large') return res.status(400).json({ ok: false, error: 'too_large' });
    console.error(err);
    if (req.path.startsWith('/api/')) return res.status(500).json({ ok: false, error: 'server_error' });
    res.status(500).type('text').send('Server Error');
  });

  const server = app.listen(PORT, () => console.log('披薩工坊已啟動： http://localhost:' + PORT));
  const stop = () => { server.close(() => client.close().then(() => process.exit(0))); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
main().catch((e) => { console.error('無法啟動：', e.message); process.exit(1); });
