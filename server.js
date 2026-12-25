'use strict';
/**
 * 披薩工坊：靜態網站 + 內用訂位 API + 外帶取餐 API（MongoDB）
 * 只用到 Node 內建模組和官方 mongodb 套件。
 *
 *   models/Reservation.js   內用訂位（Collection: reservations）
 *   models/TakeoutOrder.js  外帶取餐（Collection: takeout_orders），兩張表互不相通
 *   routes/takeout.js       /api/takeout-orders（購物車式訂單：多個品項、各自數量）
 *   lib/util.js             共用小工具
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { MongoClient } = require('mongodb');

// 讀取 .env（不需要額外套件）
try {
  fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/).forEach((line) => {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  });
} catch (e) { /* 沒有 .env 就用環境變數 */ }

const { str, send, readJson, limited, normPhone, PHONE_RE } = require('./lib/util');
const Reservation = require('./models/Reservation');
const TakeoutOrder = require('./models/TakeoutOrder');
const takeoutRoutes = require('./routes/takeout');

const PORT = Number(process.env.PORT) || 3000;
const MONGODB_URI = process.env.MONGODB_URI;
const DB_NAME = process.env.DB_NAME || 'pizza';
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8',
};

async function main() {
  if (!MONGODB_URI) { console.error('請先設定 MONGODB_URI（見 README.md）'); process.exit(1); }
  const client = new MongoClient(MONGODB_URI);
  await client.connect();
  const db = client.db(DB_NAME);
  const resCol = Reservation.collection(db);     // reservations：內用訂位
  const takeCol = TakeoutOrder.collection(db);   // takeout_orders：外帶取餐
  await Reservation.ensureIndexes(resCol);
  await TakeoutOrder.ensureIndexes(takeCol);
  const takeout = takeoutRoutes(takeCol);

  async function api(req, res, pathname, url) {
    // 外帶取餐：獨立路由，只碰 takeout_orders
    if (pathname === '/api/takeout-orders') return takeout(req, res, url);

    // 以下是內用訂位與健康檢查
    if (req.method !== 'POST' && !(req.method === 'GET' && pathname === '/api/health')) return send(res, 405, { ok: false, error: 'method_not_allowed' });
    // 健康檢查：只回傳狀態，不查資料庫（供前端喚醒 Render 免費方案用）
    if (pathname === '/api/health') return send(res, 200, { ok: true, status: 'awake' }, { 'Cache-Control': 'no-store' });
    if (limited(req.socket.remoteAddress || '')) return send(res, 429, { ok: false, error: 'too_many_requests' });
    let body;
    try { body = await readJson(req); } catch (e) { return send(res, 400, { ok: false, error: e.message }); }
    if (pathname === '/api/reservations') {
      // 白名單：validate 只挑出內用訂位的欄位，builderConfig、customPizzaNote 之類的多餘欄位都不會寫入
      const r = Reservation.validate(body);
      if (r.error) return send(res, 400, { ok: false, error: r.error });
      try { await resCol.insertOne(r.doc); } catch (e) {
        if (e && e.code === 11000) return send(res, 200, { ok: true, duplicate: true }); // 同代號重送
        throw e;
      }
      return send(res, 200, { ok: true });
    }
    if (pathname === '/api/reservations/lookup') {
      // 用「訂位代號 + 手機號碼」查詢自己的訂位；兩者都要相符才回傳，且不回傳手機號碼與資料庫內部欄位
      const code = str(body && body.code, 6).toUpperCase(), phone = normPhone(body && body.phone);
      if (!/^[A-Z2-9]{6}$/.test(code) || !PHONE_RE.test(phone)) return send(res, 400, { ok: false, error: 'bad_request' });
      const r = await resCol.findOne({ code, phone }, { projection: { _id: 0, phone: 0, createdAt: 0, cancelledAt: 0 } });
      return r ? send(res, 200, { ok: true, reservation: r }) : send(res, 404, { ok: false, error: 'not_found' });
    }
    if (pathname === '/api/reservations/cancel') {
      const code = str(body && body.code, 6).toUpperCase(), phone = normPhone(body && body.phone);
      if (!code || !phone) return send(res, 400, { ok: false, error: 'bad_request' });
      const r = await resCol.updateOne({ code, phone }, { $set: { status: 'cancelled', cancelledAt: new Date() } });
      return send(res, r.matchedCount ? 200 : 404, r.matchedCount ? { ok: true } : { ok: false, error: 'not_found' });
    }
    return send(res, 404, { ok: false, error: 'not_found' });
  }

  /**
   * builder.html（3D 工坊）的版面不改：伺服器在送出時，於 </body> 前多附 js/cart-store.js 與 js/takeout-bridge.js 兩行。
   * 橋接腳本只做一件事：把工坊上的「帶入訂位備註」鈕改成「帶入外帶訂單」，把配方加進外帶購物車（可帶多個）。
   */
  const BRIDGE_TAG = '<script defer src="js/cart-store.js"></script><script defer src="js/takeout-bridge.js"></script>';
  function serveBuilder(req, res, file) {
    fs.readFile(file, 'utf8', (err, html) => {
      if (err) return send(res, 404, 'Not Found');
      if (!html.includes('takeout-bridge.js')) html = html.replace('</body>', BRIDGE_TAG + '</body>');
      const buf = Buffer.from(html, 'utf8');
      res.writeHead(200, { 'Content-Type': MIME['.html'], 'Content-Length': buf.length, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=300' });
      res.end(req.method === 'HEAD' ? undefined : buf);
    });
  }

  function serveStatic(req, res, pathname, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method Not Allowed');
    // 外帶取餐已併入「線上訂餐」頁的切換面板；舊網址 takeout.html 導過去（保留 ?recipe=1 之類的參數）
    if (pathname === '/takeout.html') {
      res.writeHead(302, { Location: '/reserve.html' + url.search + '#takeout', 'Cache-Control': 'no-store' });
      return res.end();
    }
    let rel; try { rel = decodeURIComponent(pathname); } catch (e) { return send(res, 400, 'Bad Request'); }
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.normalize(path.join(PUBLIC_DIR, rel));
    if (!file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 403, 'Forbidden');
    if (file === path.join(PUBLIC_DIR, 'builder.html')) return serveBuilder(req, res, file);
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) return send(res, 404, 'Not Found');
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=300' });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(file).pipe(res);
    });
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const pathname = url.pathname;
    const run = pathname.startsWith('/api/') ? api(req, res, pathname, url) : Promise.resolve(serveStatic(req, res, pathname, url));
    run.catch((e) => { console.error(e); if (!res.headersSent) send(res, 500, { ok: false, error: 'server_error' }); else res.end(); });
  });
  server.listen(PORT, () => console.log('披薩工坊已啟動： http://localhost:' + PORT));
  const stop = () => { server.close(() => client.close().then(() => process.exit(0))); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
main().catch((e) => { console.error('無法啟動：', e.message); process.exit(1); });
