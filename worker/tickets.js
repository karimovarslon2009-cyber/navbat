// Navbat olish qoidalari: sayt ham, Telegram bot ham shu yerdan o'tadi
import { db } from './db.js';
import { Fail, id, today } from './util.js';
import { combine } from './services.js';
import { tellCalled, tellNear, tellOperators } from './notify.js';
import { BOOK_DAYS, freeDays, line, mustBeOpen, slotFree, when } from './slots.js';

// Xizmatlar: [{ name, minutes }]. Har filial o'z ro'yxatini yuritadi; yozilmagan bo'lsa klinikaning umumiy ro'yxati.
export const services = async (d, branchId) => JSON.parse((branchId && (await d.setting(`services:${branchId}`))) || (await d.setting('services')) || '[]');

export async function pickService(d, name, branchId) {
  const list = await services(d, branchId);
  const service = list.length ? combine(list, name) : { name: '', minutes: 20 };
  if (!service) throw new Fail(400, 'Xizmatni tanlang.');
  return service;
}

export function text(value, max, label, required = true) {
  const s = typeof value === 'string' ? value.trim() : '';
  if (required && !s) throw new Fail(400, `${label} yozilmagan.`);
  if (s.length > max) throw new Fail(400, `${label} ${max} belgidan oshmasin.`);
  return s;
}

export function phone(value) {
  let s = String(value ?? '').replace(/\D/g, '');
  if (s.length === 9) s = '998' + s;
  if (!/^\d{10,15}$/.test(s)) throw new Fail(400, 'Telefon raqamini to\'liq yozing, masalan 90 123 45 67.');
  return s;
}

export async function createTicket(env, ctx, tenant, input, tgId = null) {
  const d = db(env, tenant.id);
  const branch = await d.get('branches', 'id = ? AND active = 1', [String(input.branch_id ?? '')]);
  if (!branch) throw new Fail(404, 'Doktor topilmadi. Ro\'yxatdan qayta tanlang.');
  const service = await pickService(d, input.service, branch.id);
  // Kun yuborilgan bo'lsa mijoz aniq vaqtga yoziladi, aks holda hozir keladi
  const day = input.day ? String(input.day) : today();
  const slot = input.day ? String(input.slot ?? '') : '';
  if (input.day && !slot) throw new Fail(400, 'Kelish vaqtini tanlang.');
  if (!input.day) mustBeOpen(branch);
  const row = { branch_id: branch.id, service: service.name, minutes: service.minutes, name: text(input.name, 60, 'Ism'), phone: phone(input.phone), day, slot };

  const taken = 'Bu vaqt endi bo\'sh emas. Boshqasini tanlang.';
  const checkPhone = async () => {
    if (await d.get('tickets', 'branch_id = ? AND day = ? AND phone = ? AND status IN (?, ?)',
      [row.branch_id, row.day, row.phone, 'waiting', 'called'])) throw new Fail(409, 'Bu raqamga shu doktorga shu kunga navbat olingan.');
  };
  // far: doktor yozgan takroriy qabul, 4 oygacha oldinga
  const ahead = (Date.parse(day) - Date.parse(today())) / 86400000;
  if (input.far && !(ahead > 0 && ahead <= 120)) throw new Fail(400, 'Kun noto\'g\'ri.');
  if (slot && !(input.far ? await slotFree(d, branch, day, slot, service.minutes) : (await freeDays(d, branch, service.minutes)).some((x) => x.day === day && x.free.includes(slot)))) throw new Fail(409, taken);
  await checkPhone();
  const ticket = {
    ...row, id: id(), key: id(), tg_id: tgId, status: 'waiting', created_at: Date.now(),
    number: await d.bump(`navbat:${row.branch_id}:${row.day}`, (Math.max(ahead, 0) + BOOK_DAYS + 2) * 86400),
  };
  // Ikki so'rov bir vaqtda kelsa bazadagi indeks ikkinchisini to'xtatadi
  if (!(await d.insert('tickets', ticket, { ignore: true }))) {
    await checkPhone();
    throw new Fail(409, taken);
  }
  if (!input.far) ctx.waitUntil(tellOperators(env, tenant, ticket));
  return ticket;
}

// Hozir xizmatdagi (eng oxirgi chaqirilgan) chipta
const serving = async (d, branchId, day) =>
  (await d.all('tickets', 'branch_id = ? AND day = ? AND status = ?', [branchId, day, 'called'], 'ORDER BY called_at DESC LIMIT 1'))[0];

// Jonli ekran hammaga ochiq: faqat raqam va xizmat, ism va telefon yo'q
export async function board(d, branchId) {
  const open = (t) => ({ number: t.number, service: t.service, slot: t.slot });
  const now = await serving(d, branchId, today());
  const next = (await line(d, branchId)).filter((t) => t.due);
  return { serving: now ? open(now) : null, next: next.slice(0, 8).map(open), waiting: next.length };
}

// Mijozga ko'rinadigan holat: boshqa odamlarning ma'lumoti yo'q
export async function ticketView(d, ticket) {
  const branch = await d.get('branches', 'id = ?', [ticket.branch_id]);
  // Kelish vaqti hali kelmagan bo'lsa oldindagilar soni yo'q (null)
  const queue = (await line(d, ticket.branch_id, ticket.day)).filter((t) => t.due);
  const place = queue.findIndex((t) => t.id === ticket.id);
  // Taxminiy kutish: oldindagilar xizmatlari davomiyligi yig'indisi (daqiqa)
  const wait = place < 0 ? null : queue.slice(0, place).reduce((sum, t) => sum + t.minutes, 0);
  const now = await serving(d, ticket.branch_id, ticket.day);
  const { id: ticketId, number, status, service, name } = ticket;
  // Chaqirilganda qaysi doktor yoniga kirishi; kechikayotgan bo'lsa late
  const doctor = status === 'called' ? branch?.name || '' : '';
  // Ish tugagach: qo'yilgan baho va doktor yozib qo'ygan keyingi qabul (shu odamning o'zi uchun)
  const done = status === 'done';
  const rated = done ? (await d.get('ratings', 'ticket_id = ?', [ticketId]))?.stars ?? null : null;
  const visit = done ? await d.get('tickets', 'branch_id = ? AND phone = ? AND status = ? AND slot <> ? AND day >= ? AND id <> ?',
    [ticket.branch_id, ticket.phone, 'waiting', '', today(), ticketId]) : null;
  return {
    id: ticketId, number, status, service, minutes: ticket.minutes, price: combine(await services(d, ticket.branch_id), service)?.price || 0,
    wait, name, doctor, late: status === 'waiting' && Boolean(ticket.called_at), when: when(ticket), ahead: place < 0 ? null : place,
    serving: now?.number ?? null, branch: branch?.name || '', address: branch?.address || '',
    rated, next_visit: visit ? { id: visit.id, key: visit.key, when: when(visit) } : null,
  };
}

// Mijoz bahosi: faqat yakunlangan navbatga, bir marta
export async function rateTicket(d, ticket, stars) {
  const n = Number(stars);
  if (!Number.isInteger(n) || n < 1 || n > 5) throw new Fail(400, 'Bahoni 1 dan 5 gacha tanlang.');
  if (ticket.status !== 'done') throw new Fail(409, 'Baho faqat qabuldan keyin qo\'yiladi.');
  if (!(await d.insert('ratings', { ticket_id: ticket.id, branch_id: ticket.branch_id, stars: n, created_at: Date.now() }, { ignore: true }))) {
    throw new Fail(409, 'Baho allaqachon qo\'yilgan. Rahmat!');
  }
}

export async function cancelTicket(env, ctx, tenant, ticket) {
  const n = await db(env, tenant.id).update('tickets', { status: 'cancelled', done_at: Date.now() }, 'id = ? AND status = ?', [ticket.id, 'waiting']);
  if (!n) throw new Fail(409, 'Bu navbatni endi bekor qilib bo\'lmaydi.');
  ctx.waitUntil(tellNear(env, tenant, ticket.branch_id));
}

// Navbatdagi mijozni chaqiradi. pick bo'lmasa navbat tartibidagi birinchi (vaqti kelgan) odam
export async function callNext(env, ctx, tenant, branchId, staffId, pick = (t) => t.due) {
  const d = db(env, tenant.id);
  for (let i = 0; i < 5; i++) {
    const t = (await line(d, branchId)).find(pick);
    if (!t) return null;
    const calledAt = Date.now();
    // Ikki operator bir vaqtda bossa, chiptani faqat bittasi oladi
    if (await d.update('tickets', { status: 'called', staff_id: staffId, called_at: calledAt }, 'id = ? AND status = ?', [t.id, 'waiting'])) {
      ctx.waitUntil(tellCalled(env, tenant, { ...t, staff_id: staffId, called_at: calledAt }).then(() => tellNear(env, tenant, branchId)));
      return t;
    }
  }
  throw new Fail(409, 'Boshqa operator bilan bir vaqtda bosildi. Qayta bosing.');
}

// "Kechikaman": navbat keyingi odamga o'tadi, kechikkan mijoz esa oxirga emas, navbat boshiga turadi
export async function lateTicket(env, ctx, tenant, ticket) {
  const d = db(env, tenant.id);
  if (!(await d.update('tickets', { status: 'waiting' }, 'id = ? AND status = ?', [ticket.id, 'called']))) throw new Fail(409, 'Navbatingiz hozir chaqirilmagan.');
  // Doktor bo'sh turmasin: kechikmagan keyingi odam chaqiriladi
  return callNext(env, ctx, tenant, ticket.branch_id, ticket.staff_id, (t) => t.due && !t.called_at).catch(() => null);
}
