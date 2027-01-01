'use strict';
/**
 * 內用訂位 API（只碰 reservations 這張表）
 *   POST /api/reservations          建立訂位
 *   POST /api/reservations/lookup   用「訂位代號 + 手機」查自己的訂位
 *   POST /api/reservations/cancel   用「訂位代號 + 手機」取消
 * 沒有「列出全部訂位」的路由。3D 配方（builderConfig、customPizzaNote）不會進到這裡：
 * Reservation.validate 只挑白名單欄位，多餘的欄位一律丟掉。
 */
const express = require('express');
const Reservation = require('../models/Reservation');
const { str, normPhone, PHONE_RE, asyncH, rateLimit } = require('../lib/util');

module.exports = function reservationRoutes(col) {
  const router = express.Router();

  router.post('/', rateLimit, asyncH(async (req, res) => {
    const r = Reservation.validate(req.body);
    if (r.error) return res.status(400).json({ ok: false, error: r.error });
    try {
      await col.insertOne(r.doc);
    } catch (e) {
      if (e && e.code === 11000) return res.json({ ok: true, duplicate: true }); // 同代號重送
      throw e;
    }
    res.json({ ok: true });
  }));

  router.post('/lookup', rateLimit, asyncH(async (req, res) => {
    // 兩者都要相符才回傳，而且不回傳手機號碼與資料庫內部欄位
    const body = req.body || {};
    const code = str(body.code, 6).toUpperCase(), phone = normPhone(body.phone);
    if (!/^[A-Z2-9]{6}$/.test(code) || !PHONE_RE.test(phone)) return res.status(400).json({ ok: false, error: 'bad_request' });
    const r = await col.findOne({ code, phone }, { projection: { _id: 0, phone: 0, createdAt: 0, cancelledAt: 0 } });
    return r ? res.json({ ok: true, reservation: r }) : res.status(404).json({ ok: false, error: 'not_found' });
  }));

  router.post('/cancel', rateLimit, asyncH(async (req, res) => {
    const body = req.body || {};
    const code = str(body.code, 6).toUpperCase(), phone = normPhone(body.phone);
    if (!code || !phone) return res.status(400).json({ ok: false, error: 'bad_request' });
    const r = await col.updateOne({ code, phone }, { $set: { status: 'cancelled', cancelledAt: new Date() } });
    return r.matchedCount ? res.json({ ok: true }) : res.status(404).json({ ok: false, error: 'not_found' });
  }));

  // 其他方法（例如 GET）一律 405：沒有列出全部訂位的路由
  router.all(['/', '/lookup', '/cancel'], (req, res) => res.set('Allow', 'POST').status(405).json({ ok: false, error: 'method_not_allowed' }));

  return router;
};
