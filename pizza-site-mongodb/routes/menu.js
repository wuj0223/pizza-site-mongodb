'use strict';
/**
 * 菜單 API（讀 menu_items；資料庫連不上時回傳預設七款，source 會是 "fallback"）
 *   GET /api/menu   → { ok, source: "db" | "fallback", items: [{ id, name, nameEn, price, cats, badge, desc, order }] }
 * 菜單頁（public/menu.html，用 Vue 渲染）就是呼叫這一支。
 */
const express = require('express');
const { asyncH } = require('../lib/util');

module.exports = function menuRoutes(getMenu) {
  const router = express.Router();

  router.get('/', asyncH(async (req, res) => {
    const m = await getMenu();
    res.set('Cache-Control', 'no-cache').json({ ok: true, source: m.source, items: m.items });
  }));

  router.all('/', (req, res) => res.set('Allow', 'GET').status(405).json({ ok: false, error: 'method_not_allowed' }));

  return router;
};
