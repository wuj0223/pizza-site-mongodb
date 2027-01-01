'use strict';
/** 各路由共用的小工具（不依賴任何套件） */

const TZ = 'Asia/Taipei';

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.trunc(Number(v)) || 0));

/** 台北時間的今天（YYYY-MM-DD）。now 可傳入 Date 方便測試 */
function todayTaipei(now = new Date()) {
  return now.toLocaleDateString('sv-SE', { timeZone: TZ });
}
/** 台北時間現在是一天中的第幾分鐘 */
function minutesNowTaipei(now = new Date()) {
  const [h, m] = now.toLocaleTimeString('sv-SE', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).split(':').map(Number);
  return h * 60 + m;
}
/** 檢查 YYYY-MM-DD 是否為真實存在的日期，回傳 { y, m, d, dow } 或 null */
function parseDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return { y, m, d, dow: dt.getUTCDay() };
}
/** YYYY-MM-DD 加上若干天 */
function addDays(s, n) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
const normPhone = (v) => str(v, 20).replace(/[\s-]/g, '');
const PHONE_RE = /^09\d{8}$/;

// 每個 IP 每分鐘 30 次（訂位與外帶共用同一個額度；測試時可用環境變數 RATE_LIMIT 調高）
const RATE_LIMIT = Number(process.env.RATE_LIMIT) || 30;
const hits = new Map();
function limited(ip) {
  const now = Date.now(), arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
  arr.push(now); hits.set(ip, arr);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < 60000)) hits.delete(k);
  return arr.length > RATE_LIMIT;
}

/** Express 4 不會自動接住 async 處理函式丟出的錯誤，用這個包起來，錯誤才會交給統一的錯誤處理 */
const asyncH = (fn) => (req, res, next) => { Promise.resolve(fn(req, res, next)).catch(next); };

/** 速率限制中介層（app.set('trust proxy', 1) 之後，req.ip 是 Render 代理轉來的真實使用者 IP） */
function rateLimit(req, res, next) {
  if (limited(req.ip || (req.socket && req.socket.remoteAddress) || '')) return res.status(429).json({ ok: false, error: 'too_many_requests' });
  next();
}

module.exports = { TZ, str, clamp, todayTaipei, minutesNowTaipei, parseDate, addDays, normPhone, PHONE_RE, limited, asyncH, rateLimit };
