'use strict';
/**
 * 披薩工坊：靜態網站 + 訂位 API（MongoDB）
 * 只用到 Node 內建模組和官方 mongodb 套件。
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

const PORT = Number(process.env.PORT) || 3000;
const MONGODB_URI = process.env.MONGODB_URI;
const DB_NAME = process.env.DB_NAME || 'pizza';
const PUBLIC_DIR = path.join(__dirname, 'public');

const SEATS = ['bar', 'window', 'table', 'long'];
const LUNCH = ['11:30', '12:00', '12:30', '13:00', '13:30', '14:00'];
const DINNER = ['17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30', '21:00'];
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8',
};

function todayTaipei() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' }); // YYYY-MM-DD
}
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** 驗證並整理一筆訂位；回傳 { doc } 或 { error } */
function validateReservation(d) {
  if (!d || typeof d !== 'object') return { error: 'bad_request' };
  const code = str(d.code, 6);
  if (!/^[A-Z2-9]{6}$/.test(code)) return { error: 'bad_code' };
  const date = str(d.date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: 'bad_date' };
  const [y, m, day] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, day));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== day) return { error: 'bad_date' };
  if (dt.getUTCDay() === 1) return { error: 'closed_monday' };
  if (date < todayTaipei()) return { error: 'past_date' };
  const slot = d.slot === 'dinner' ? 'dinner' : d.slot === 'lunch' ? 'lunch' : '';
  const time = str(d.time, 5);
  if (!slot || !(slot === 'dinner' ? DINNER : LUNCH).includes(time)) return { error: 'bad_time' };
  const party = Number(d.party);
  if (!Number.isInteger(party) || party < 1 || party > 20) return { error: 'bad_party' };
  const phone = str(d.phone, 20).replace(/[\s-]/g, '');
  if (!/^09\d{8}$/.test(phone)) return { error: 'bad_phone' };
  const name = str(d.name, 30);
  if (!name) return { error: 'bad_name' };
  const seating = SEATS.includes(d.seating) ? d.seating : '';
  if (!seating) return { error: 'bad_seating' };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.trunc(Number(v)) || 0));
  return {
    doc: {
      code, date, time, slot, kind: party > 6 ? 'group' : 'regular', party, seating,
      childSeats: clamp(d.childSeats, 0, 4), utensils: clamp(d.utensils, 0, 40), birthday: d.birthday === true,
      notes: str(d.notes, 300), name, phone, status: 'confirmed', createdAt: new Date(),
    },
  };
}

// 簡單的每個 IP 每分鐘 30 次限制
const hits = new Map();
function limited(ip) {
  const now = Date.now(), arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
  arr.push(now); hits.set(ip, arr);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < 60000)) hits.delete(k);
  return arr.length > 30;
}

function send(res, status, body, headers) {
  const isObj = body !== null && typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(status, Object.assign({ 'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' }, headers));
  res.end(isObj ? JSON.stringify(body) : body);
}
function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > 20000) { reject(new Error('too_large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(new Error('bad_json')); } });
    req.on('error', reject);
  });
}

async function main() {
  if (!MONGODB_URI) { console.error('請先設定 MONGODB_URI（見 README.md）'); process.exit(1); }
  const client = new MongoClient(MONGODB_URI);
  await client.connect();
  const col = client.db(DB_NAME).collection('reservations');
  await col.createIndex({ code: 1 }, { unique: true });
  await col.createIndex({ date: 1, time: 1 });

  async function api(req, res, pathname) {
    if (req.method !== 'POST' && !(req.method === 'GET' && pathname === '/api/health')) return send(res, 405, { ok: false, error: 'method_not_allowed' });
    // 健康檢查：只回傳狀態，不查資料庫（供前端喚醒 Render 免費方案用）
    if (pathname === '/api/health') return send(res, 200, { ok: true, status: 'awake' }, { 'Cache-Control': 'no-store' });
    if (limited(req.socket.remoteAddress || '')) return send(res, 429, { ok: false, error: 'too_many_requests' });
    let body;
    try { body = await readJson(req); } catch (e) { return send(res, 400, { ok: false, error: e.message }); }
    if (pathname === '/api/reservations') {
      const r = validateReservation(body);
      if (r.error) return send(res, 400, { ok: false, error: r.error });
      try { await col.insertOne(r.doc); } catch (e) {
        if (e && e.code === 11000) return send(res, 200, { ok: true, duplicate: true }); // 同代號重送
        throw e;
      }
      return send(res, 200, { ok: true });
    }
    if (pathname === '/api/reservations/lookup') {
      // 用「訂位代號 + 手機號碼」查詢自己的訂位；兩者都要相符才回傳，且不回傳手機號碼與資料庫內部欄位
      const code = str(body && body.code, 6).toUpperCase(), phone = str(body && body.phone, 20).replace(/[\s-]/g, '');
      if (!/^[A-Z2-9]{6}$/.test(code) || !/^09\d{8}$/.test(phone)) return send(res, 400, { ok: false, error: 'bad_request' });
      const r = await col.findOne({ code, phone }, { projection: { _id: 0, phone: 0, createdAt: 0, cancelledAt: 0 } });
      return r ? send(res, 200, { ok: true, reservation: r }) : send(res, 404, { ok: false, error: 'not_found' });
    }
    if (pathname === '/api/reservations/cancel') {
      const code = str(body && body.code, 6).toUpperCase(), phone = str(body && body.phone, 20).replace(/[\s-]/g, '');
      if (!code || !phone) return send(res, 400, { ok: false, error: 'bad_request' });
      const r = await col.updateOne({ code, phone }, { $set: { status: 'cancelled', cancelledAt: new Date() } });
      return send(res, r.matchedCount ? 200 : 404, r.matchedCount ? { ok: true } : { ok: false, error: 'not_found' });
    }
    return send(res, 404, { ok: false, error: 'not_found' });
  }

  function serveStatic(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method Not Allowed');
    let rel; try { rel = decodeURIComponent(pathname); } catch (e) { return send(res, 400, 'Bad Request'); }
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.normalize(path.join(PUBLIC_DIR, rel));
    if (!file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 403, 'Forbidden');
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) return send(res, 404, 'Not Found');
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=300' });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(file).pipe(res);
    });
  }

  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://x').pathname;
    const run = pathname.startsWith('/api/') ? api(req, res, pathname) : Promise.resolve(serveStatic(req, res, pathname));
    run.catch((e) => { console.error(e); if (!res.headersSent) send(res, 500, { ok: false, error: 'server_error' }); else res.end(); });
  });
  server.listen(PORT, () => console.log('披薩工坊已啟動： http://localhost:' + PORT));
  const stop = () => { server.close(() => client.close().then(() => process.exit(0))); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
main().catch((e) => { console.error('無法啟動：', e.message); process.exit(1); });
