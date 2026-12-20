// Klinika egasi bo'limi: hisobot, eksport, filial, xodim, bot
import { platform } from './db.js';
import { csvText } from './csv.js';
import { addStaff, pin } from './auth.js';
import { connectBot } from './notify.js';
import { isClosed, when, workHours } from './slots.js';
import { services, text } from './tickets.js';
import { body, decrypt, encrypt, Fail, id, pinHash, today } from './util.js';

export const lines = (value) => [...new Set((Array.isArray(value) ? value : []).map((s) => text(s, 60, 'Nom')))].slice(0, 50);

// Saytdan { name, minutes, price } keladi; "Plomba qo'yish 40 120000" ko'rinishidagi matn ham o'qiladi. Daqiqa yozilmasa 20.
export function serviceLines(value) {
  const rows = (Array.isArray(value) ? value : []).slice(0, 50);
  const list = [...rows.filter((s) => typeof s === 'object' && s), ...lines(rows.filter((s) => typeof s === 'string'))].map((s) => {
    const [, name, n, p] = typeof s === 'object' ? [s, text(s.name, 50, 'Xizmat nomi'), s.minutes, String(s.price || '')] : /^(.+?)[\s,:–-]+(\d{1,3})(?:\s*daq\w*\.?)?(?:[\s,:–-]+(\d[\d\s]{2,12}?)\s*(?:so.?m)?)?$/i.exec(s) || [s, s, 20, ''];
    const minutes = Number(n);
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 180) throw new Fail(400, `${name}: davomiyligi 5 tadan 180 daqiqagacha bo'lsin.`);
    const price = p ? Number(p.replace(/\s/g, '')) : 0;
    if (!Number.isInteger(price) || price < 0) throw new Fail(400, `${name}: narxni raqam bilan yozing.`);
    if (price > 1e9) throw new Fail(400, `${name}: narx juda katta.`);
    // " + " bir nechta xizmatni ajratadi, nom ichida bo'sh joysiz yoziladi
    const clean = name.replace(/\s+\+\s+/g, '+');
    return price ? { name: clean, minutes, price } : { name: clean, minutes };
  });
  return [...new Map(list.map((s) => [s.name, s])).values()];
}

// "Chilonzor" -> br_chilonzor: QR va Telegram havolalari tushunarli bo'ladi
export async function addBranch(d, name, address = '') {
  const base = 'br_' + (name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24) || id().slice(0, 6));
  for (const branchId of [base, `${base}_${id().slice(0, 5)}`]) {
    if (await d.insert('branches', { id: branchId, name, address }, { ignore: true })) return branchId;
  }
  throw new Fail(409, 'Doktor qo\'shilmadi. Qayta urinib ko\'ring.');
}

// Operatorlar egasiga to'laydigan oylik haq: karta, summa va har filial qachongacha to'lagani
export async function fee(d) {
  const f = JSON.parse((await d.setting('fee')) || '{}');
  return { card: f.card || '', holder: f.holder || '', amount: f.amount || 0, until: f.until || {} };
}

async function exportCsv(d, kind) {
  return new Response(await csvText(d, kind), { headers: { 'content-type': 'text/csv; charset=utf-8', 'cache-control': 'no-store' } });
}

// Hisobot: oxirgi 7 yoki 30 kun, har doktor bo'yicha. Kutish: jonli navbatda olingandan chaqirilguncha (daqiqa)
async function report(d, days) {
  const n = [7, 30].includes(days) ? days : 7;
  const from = today(1 - n);
  const rows = await d.select(`SELECT t.branch_id, COUNT(*) AS total, COALESCE(SUM(t.status = 'done'), 0) AS done,
    COALESCE(SUM(t.status = 'no_show'), 0) AS missed, COALESCE(SUM(r.amount), 0) AS sum,
    ROUND(AVG(CASE WHEN t.slot = '' AND t.called_at > 0 THEN (t.called_at - t.created_at) / 60000.0 END)) AS wait
    FROM tickets t LEFT JOIN receipts r ON r.tenant_id = t.tenant_id AND r.ticket_id = t.id
    WHERE t.day >= ? AND t.day <= ? GROUP BY t.branch_id`, [from, today()]);
  const stars = await d.select('SELECT branch_id, ROUND(AVG(stars), 1) AS avg, COUNT(*) AS n FROM ratings WHERE created_at >= ? GROUP BY branch_id', [Date.now() - n * 86400000]);
  const branches = await d.select('SELECT id, name FROM branches ORDER BY name');
  return {
    days: n, from, to: today(),
    rows: branches.map((b) => ({ name: b.name, ...(rows.find((r) => r.branch_id === b.id) || { total: 0, done: 0, missed: 0, sum: 0, wait: null }), branch_id: undefined, rating: stars.find((r) => r.branch_id === b.id) || null })),
  };
}

async function overview(tenant, d, me) {
  const [stats] = await d.select(`SELECT COUNT(*) AS total, COALESCE(SUM(status = 'done'), 0) AS done,
    COALESCE(SUM(status = 'no_show'), 0) AS missed FROM tickets WHERE day = ?`, [today()]);
  const [money] = await d.select('SELECT COALESCE(SUM(amount), 0) AS sum FROM receipts WHERE day = ?', [today()]);
  const staff = await d.all('staff', '', [], 'ORDER BY name');
  // Har doktorning o'rtacha bahosi (mijozlar qo'ygan yulduzlar)
  const stars = await d.select('SELECT branch_id, ROUND(AVG(stars), 1) AS avg, COUNT(*) AS n FROM ratings GROUP BY branch_id');
  return {
    name: tenant.name, bot: tenant.tg_bot_username, paid_until: tenant.paid_until,
    stats: { ...stats, sum: money.sum }, services: await services(d),
    branches: await Promise.all((await d.select('SELECT id, name, address, active, open_from, open_to, slot_minutes, days_off FROM branches ORDER BY name'))
      .map(async (b) => ({ ...b, services: await services(d, b.id), rating: stars.find((r) => r.branch_id === b.id) || null }))),
    staff: staff.map((s) => ({ id: s.id, name: s.name, role: s.role, branch_id: s.branch_id, linked: Boolean(s.tg_id), me: s.id === me.id })),
    payments: await d.select('SELECT amount, paid_until FROM payments ORDER BY created_at DESC LIMIT 12'),
    fee: await fee(d),
  };
}

export async function ownerApi(req, env, tenant, d, path, me) {
  const route = `${req.method} ${path}`;
  if (route === 'GET /api/owner') return overview(tenant, d, me);
  if (route === 'GET /api/export') return exportCsv(d, new URL(req.url).searchParams.get('kind'));
  if (route === 'GET /api/report') return report(d, Number(new URL(req.url).searchParams.get('days')));

  const [, staffId, action] = /^\/api\/staff\/(\w+)(?:\/(pin|link))?$/.exec(path) || [];
  if (req.method === 'DELETE' && staffId && !action) {
    if (staffId === me.id) throw new Fail(400, 'O\'zingizni o\'chira olmaysiz.');
    await d.del('sessions', 'staff_id = ?', [staffId]);
    await d.del('chats', 'from_id = ? OR to_id = ?', [staffId, staffId]);
    await d.del('settings', 'key = ?', [`pin:${staffId}`]);
    return { ok: await d.del('staff', 'id = ?', [staffId]) };
  }
  // Operator PINi egasiga ko'rinadi: u shifrlangan holda saqlanadi va faqat so'ralganda ochiladi
  if (req.method === 'GET' && action === 'pin') {
    if (!(await d.get('staff', 'id = ? AND role = ?', [staffId, 'operator']))) throw new Fail(404, 'Operator topilmadi.');
    const saved = await d.setting(`pin:${staffId}`);
    return { pin: saved ? await decrypt(env, tenant.id, saved) : null };
  }
  if (req.method !== 'POST') return null;
  const b = await body(req);

  if (action === 'pin') {
    const code = pin(b.pin);
    const hash = await pinHash(env, tenant.id, code);
    if (await d.get('staff', 'pin_hash = ? AND id <> ?', [hash, staffId])) throw new Fail(409, 'Bu PIN band. Boshqasini tanlang.');
    if (!(await d.update('staff', { pin_hash: hash }, 'id = ?', [staffId]))) throw new Fail(404, 'Xodim topilmadi.');
    await d.del('sessions', 'staff_id = ?', [staffId]); // eski PIN bilan kirganlar chiqariladi
    // Egasining o'z PINi hech qayerda ochiq saqlanmaydi
    if ((await d.get('staff', 'id = ?', [staffId])).role === 'operator') await d.setting(`pin:${staffId}`, await encrypt(env, tenant.id, code));
    else await d.del('settings', 'key = ?', [`pin:${staffId}`]);
    return { ok: true };
  }
  if (action === 'link') {
    if (!tenant.tg_bot_username) throw new Fail(400, 'Avval Telegram botni ulang.');
    const code = id();
    if (!(await d.update('staff', { link_code: code }, 'id = ?', [staffId]))) throw new Fail(404, 'Xodim topilmadi.');
    return { url: `https://t.me/${tenant.tg_bot_username}?start=staff_${code}` };
  }
  if (path === '/api/staff') {
    const role = b.role === 'owner' ? 'owner' : 'operator';
    const branch = role === 'operator' ? await d.get('branches', 'id = ?', [String(b.branch_id ?? '')]) : null;
    if (role === 'operator' && !branch) throw new Fail(400, 'Operator uchun doktorni tanlang.');
    const staffId = await addStaff(env, tenant.id, { name: text(b.name, 60, 'Ism'), role, branch_id: branch?.id ?? null }, b.pin);
    if (role === 'operator') await d.setting(`pin:${staffId}`, await encrypt(env, tenant.id, pin(b.pin)));
    return { ok: true };
  }

  if (path === '/api/branches') {
    const list = b.services === undefined ? null : serviceLines(b.services);
    const branchId = await addBranch(d, text(b.name, 60, 'Doktor ism-sharifi'), text(b.address, 120, 'Manzil', false));
    if (list) await d.setting(`services:${branchId}`, JSON.stringify(list));
    return { id: branchId };
  }
  const [, branchId] = /^\/api\/branches\/(\w+)$/.exec(path) || [];
  if (branchId) {
    // Uch xil o'zgarish: ism va manzil, ish vaqti yoki ochiq/yopiq
    const named = b.name === undefined ? null : { name: text(b.name, 60, 'Doktor ism-sharifi'), address: text(b.address, 120, 'Manzil', false) };
    const hours = named || b.open_from === undefined ? null : workHours(b);
    const row = named || hours || { active: b.active ? 1 : 0 };
    if (!(await d.update('branches', row, 'id = ?', [branchId]))) throw new Fail(404, 'Doktor topilmadi.');
    // Dam olish kuniga avval yozilgan mijozlar: egasi ularni ogohlantirishi kerak
    const booked = hours ? await d.all('tickets', 'branch_id = ? AND day >= ? AND slot <> ? AND status = ?', [branchId, today(), '', 'waiting'], 'ORDER BY day, slot') : [];
    return { booked: booked.filter((t) => isClosed(hours, t.day)).map((t) => ({ name: t.name, phone: t.phone, when: when(t) })) };
  }
  if (path === '/api/settings') {
    const name = text(b.name, 60, 'Klinika nomi');
    if (b.services !== undefined) await d.setting('services', JSON.stringify(serviceLines(b.services)));
    await platform(env).update(tenant.id, { name });
    return { ok: true };
  }
  // Doktorlar uchun reklama sahifasi: oylik narx va bog'lanish (telefon yoki @telegram). Hammaga ko'rinadi.
  if (path === '/api/promo') {
    const price = Number(String(b.price ?? '').replace(/\s/g, '') || 0);
    if (!Number.isSafeInteger(price) || price < 0 || price > 1e9) throw new Fail(400, 'Narxni faqat raqam bilan yozing.');
    const contact = text(b.contact, 40, 'Bog\'lanish');
    if (!/^(@[A-Za-z0-9_]{4,32}|\+?[\d\s()-]{9,20})$/.test(contact)) throw new Fail(400, 'Telefon raqam (masalan +998 90 123 45 67) yoki Telegram nomini (@ismingiz) yozing.');
    await d.setting('promo', JSON.stringify({ price, contact }));
    return { ok: true };
  }
  if (path === '/api/fee') {
    const card = String(b.card ?? '').replace(/\D/g, '');
    if (card && card.length !== 16) throw new Fail(400, 'Karta raqami 16 ta raqam bo\'lsin.');
    const amount = Number(String(b.amount ?? '').replace(/\D/g, '') || 0);
    if (amount > 1e9) throw new Fail(400, 'Summa juda katta.');
    await d.setting('fee', JSON.stringify({ ...(await fee(d)), card, holder: text(b.holder, 60, 'Karta egasi', false), amount }));
    return { ok: true };
  }
  const [, feeBranch] = /^\/api\/fee\/(\w+)$/.exec(path) || [];
  if (feeBranch) {
    if (!(await d.get('branches', 'id = ?', [feeBranch]))) throw new Fail(404, 'Doktor topilmadi.');
    const until = String(b.paid_until ?? '');
    if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) throw new Fail(400, 'Sanani tanlang.');
    const f = await fee(d);
    if (until) f.until[feeBranch] = until;
    else delete f.until[feeBranch];
    await d.setting('fee', JSON.stringify(f));
    return { ok: true };
  }
  if (path === '/api/bot') return connectBot(env, tenant, String(b.token ?? '').trim());
  return null;
}
