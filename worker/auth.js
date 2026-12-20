// Kirish: PIN, sessiya va urinishlar hisobi. Hammasi klinika ichida (d) saqlanadi.
import { db } from './db.js';
import { body, clientIp, Fail, id, pinHash, sha256 } from './util.js';

export async function limit(d, key, max, seconds, message = 'Urinishlar juda ko\'p. Birozdan keyin qayta urinib ko\'ring.') {
  if ((await d.bump(key, seconds)) > max) throw new Fail(429, message);
}

// Bazada tokenning o'zi emas, xeshi turadi
export async function newSession(d, staffId, role) {
  const token = id() + id();
  await d.insert('sessions', { id: await sha256(token), staff_id: staffId, role, expires_at: Date.now() + 14 * 3600000 });
  return token;
}

export async function session(req, d) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  const row = token && (await d.get('sessions', 'id = ? AND expires_at > ?', [await sha256(token), Date.now()]));
  if (!row) throw new Fail(401, 'Qaytadan kiring.');
  return row;
}

// Begona odam birinchi bo'lib sinaydigan PINlar: 11111111, 12341234, 11223344, 12345678, 87654321
const easy = (s) => new Set(s).size < 3 || /^(\d+)\1+$/.test(s) || /^(?:(\d)\1)+$/.test(s)
  || '012345678901234567890'.includes(s) || '098765432109876543210'.includes(s);

export function pin(value) {
  const s = String(value ?? '');
  if (!/^\d{8,12}$/.test(s)) throw new Fail(400, 'PIN 8 tadan 12 tagacha raqam bo\'lsin.');
  if (easy(s)) throw new Fail(400, 'Bu PIN juda oson. Raqamlarni aralashtirib yozing.');
  return s;
}

export async function addStaff(env, tenantId, row, code) {
  const staffId = id();
  const added = await db(env, tenantId).insert('staff', { id: staffId, ...row, pin_hash: await pinHash(env, tenantId, pin(code)) }, { ignore: true });
  if (!added) throw new Fail(409, 'Bu PIN band. Boshqasini tanlang.');
  return staffId;
}

export async function login(req, env, tenant, d) {
  const from = clientIp(req);
  await limit(d, `pin:${from}`, 20, 900);
  // Umumiy chegara faqat notanish manzillarga: begona odam xodimlarni kirishdan to'sib qo'ya olmaydi
  const known = await d.get('counters', 'key = ? AND expires_at > ?', [`tanish:${from}`, Date.now()]);
  if (!known) await limit(d, 'pin', 60, 3600);
  const staff = await d.get('staff', 'pin_hash = ?', [await pinHash(env, tenant.id, String((await body(req)).pin ?? ''))]);
  if (!staff) throw new Fail(401, 'PIN noto\'g\'ri.');
  await d.bump(`tanish:${from}`, 30 * 86400);
  return { token: await newSession(d, staff.id, staff.role) };
}
