'use strict';
/**
 * 外帶取餐 API（只碰 takeout_orders 這張表，不碰 reservations）。一張單可以有多個品項、各自數量。
 *   POST /api/takeout-orders   建立訂單 → { ok, code, order }
 *   GET  /api/takeout-orders?code=TK-XXXX&phone=09xxxxxxxx   用取餐碼 + 電話查自己的訂單
 *
 * GET 一定要「取餐碼 + 電話」兩個都對才回傳，不開放只用電話或整表列表，
 * 避免任何人拿到網址就能撈走別人的姓名、電話與備註。要看全部訂單請用 MongoDB Compass / mongosh。
 */
const T = require('../models/TakeoutOrder');
const { readJson, limited, send, normPhone, PHONE_RE } = require('../lib/util');

module.exports = function takeoutRoutes(col) {
  return async function handle(req, res, url) {
    if (req.method !== 'POST' && req.method !== 'GET') {
      return send(res, 405, { ok: false, error: 'method_not_allowed' }, { Allow: 'GET, POST' });
    }
    if (limited(req.socket.remoteAddress || '')) return send(res, 429, { ok: false, error: 'too_many_requests' });

    if (req.method === 'GET') {
      const code = T.normCode(url.searchParams.get('code'));
      const phone = normPhone(url.searchParams.get('phone'));
      if (!code || !PHONE_RE.test(phone)) return send(res, 400, { ok: false, error: 'bad_request' }, { 'Cache-Control': 'no-store' });
      const o = await col.findOne({ code, customerPhone: phone });
      return o
        ? send(res, 200, { ok: true, order: T.publicView(o) }, { 'Cache-Control': 'no-store' })
        : send(res, 404, { ok: false, error: 'not_found' }, { 'Cache-Control': 'no-store' });
    }

    let body;
    try { body = await readJson(req); } catch (e) { return send(res, 400, { ok: false, error: e.message }); }
    const r = T.validate(body);
    if (r.error) return send(res, 400, { ok: false, error: r.error });

    for (let attempt = 0; attempt < 8; attempt++) {
      const doc = Object.assign({ code: T.newCode() }, r.doc);
      try {
        await col.insertOne(doc);
        return send(res, 201, { ok: true, code: doc.code, order: T.publicView(doc) });
      } catch (e) {
        if (!e || e.code !== 11000) throw e;
        const onRequestId = e.keyPattern ? Object.prototype.hasOwnProperty.call(e.keyPattern, 'requestId') : /requestId/.test(e.message || '');
        if (onRequestId) { // 同一次送出重送：回傳第一次建立的那一筆
          const first = await col.findOne({ requestId: r.doc.requestId });
          if (first) return send(res, 200, { ok: true, duplicate: true, code: first.code, order: T.publicView(first) });
        }
        // 否則是取餐碼剛好重複：換一組再試
      }
    }
    return send(res, 503, { ok: false, error: 'try_again' });
  };
};
