'use strict';
/**
 * 外帶取餐 API（只碰 takeout_orders 這張表，不碰 reservations）。一張單可以有多個品項、各自數量。
 *   POST /api/takeout-orders   建立訂單 → { ok, code, order }
 *   GET  /api/takeout-orders?code=TK-XXXX&phone=09xxxxxxxx   用取餐碼 + 電話查自己的訂單
 *
 * GET 一定要「取餐碼 + 電話」兩個都對才回傳，不開放只用電話或整表列表，
 * 避免任何人拿到網址就能撈走別人的姓名、電話與備註。要看全部訂單請用 MongoDB Compass / mongosh。
 *
 * refreshMenu：建單前先同步一次資料庫的菜單（有 30 秒快取），訂單的經典口味計價才會和菜單頁一致。
 */
const express = require('express');
const T = require('../models/TakeoutOrder');
const { normPhone, PHONE_RE, asyncH, rateLimit } = require('../lib/util');

module.exports = function takeoutRoutes(col, refreshMenu) {
  const router = express.Router();

  router.get('/', rateLimit, asyncH(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const code = T.normCode(req.query.code);
    const phone = normPhone(req.query.phone);
    if (!code || !PHONE_RE.test(phone)) return res.status(400).json({ ok: false, error: 'bad_request' });
    const o = await col.findOne({ code, customerPhone: phone });
    return o ? res.json({ ok: true, order: T.publicView(o) }) : res.status(404).json({ ok: false, error: 'not_found' });
  }));

  router.post('/', rateLimit, asyncH(async (req, res) => {
    if (refreshMenu) await refreshMenu();
    const r = T.validate(req.body);
    if (r.error) return res.status(400).json({ ok: false, error: r.error });

    for (let attempt = 0; attempt < 8; attempt++) {
      const doc = Object.assign({ code: T.newCode() }, r.doc);
      try {
        await col.insertOne(doc);
        return res.status(201).json({ ok: true, code: doc.code, order: T.publicView(doc) });
      } catch (e) {
        if (!e || e.code !== 11000) throw e;
        const onRequestId = e.keyPattern ? Object.prototype.hasOwnProperty.call(e.keyPattern, 'requestId') : /requestId/.test(e.message || '');
        if (onRequestId) { // 同一次送出重送：回傳第一次建立的那一筆
          const first = await col.findOne({ requestId: r.doc.requestId });
          if (first) return res.json({ ok: true, duplicate: true, code: first.code, order: T.publicView(first) });
        }
        // 否則是取餐碼剛好重複：換一組再試
      }
    }
    return res.status(503).json({ ok: false, error: 'try_again' });
  }));

  router.all('/', (req, res) => res.set('Allow', 'GET, POST').status(405).json({ ok: false, error: 'method_not_allowed' }));

  return router;
};
