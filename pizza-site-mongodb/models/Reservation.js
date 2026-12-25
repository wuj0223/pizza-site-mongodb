'use strict';
/**
 * 內用訂位（Collection：reservations）
 * 只收下面白名單裡的欄位；其他欄位（例如 builderConfig、customPizzaNote）一律不會寫入。
 * 這張表和外帶訂單（models/TakeoutOrder.js）完全分開，3D 工坊的配方不會進到這裡。
 */
const { str, clamp, todayTaipei, parseDate, normPhone, PHONE_RE } = require('../lib/util');

const COLLECTION = 'reservations';
const SEATS = ['bar', 'window', 'table', 'long'];
const LUNCH = ['11:30', '12:00', '12:30', '13:00', '13:30', '14:00'];
const DINNER = ['17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30', '21:00'];

const collection = (db) => db.collection(COLLECTION);
async function ensureIndexes(col) {
  await col.createIndex({ code: 1 }, { unique: true });
  await col.createIndex({ date: 1, time: 1 });
}

/** 驗證並整理一筆訂位；回傳 { doc } 或 { error }（欄位都是明確挑出來的，所以多餘欄位不會進資料庫） */
function validate(d, now = new Date()) {
  if (!d || typeof d !== 'object') return { error: 'bad_request' };
  const code = str(d.code, 6);
  if (!/^[A-Z2-9]{6}$/.test(code)) return { error: 'bad_code' };
  const date = str(d.date, 10);
  const pd = parseDate(date);
  if (!pd) return { error: 'bad_date' };
  if (pd.dow === 1) return { error: 'closed_monday' };
  if (date < todayTaipei(now)) return { error: 'past_date' };
  const slot = d.slot === 'dinner' ? 'dinner' : d.slot === 'lunch' ? 'lunch' : '';
  const time = str(d.time, 5);
  if (!slot || !(slot === 'dinner' ? DINNER : LUNCH).includes(time)) return { error: 'bad_time' };
  const party = Number(d.party);
  if (!Number.isInteger(party) || party < 1 || party > 20) return { error: 'bad_party' };
  const phone = normPhone(d.phone);
  if (!PHONE_RE.test(phone)) return { error: 'bad_phone' };
  const name = str(d.name, 30);
  if (!name) return { error: 'bad_name' };
  const seating = SEATS.includes(d.seating) ? d.seating : '';
  if (!seating) return { error: 'bad_seating' };
  return {
    doc: {
      code, date, time, slot, kind: party > 6 ? 'group' : 'regular', party, seating,
      childSeats: clamp(d.childSeats, 0, 4), utensils: clamp(d.utensils, 0, 40), birthday: d.birthday === true,
      notes: str(d.notes, 300), name, phone, status: 'confirmed', createdAt: new Date(),
    },
  };
}

module.exports = { COLLECTION, SEATS, LUNCH, DINNER, collection, ensureIndexes, validate };
