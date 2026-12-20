// Kirish nuqtasi: manzil -> klinika, so'ng API yo'llari
import html from '../dist/index.html';
import csp from '../dist/csp.json';
import { db, platform } from './db.js';
import { adminApi } from './admin.js';
import { fee, ownerApi, serviceLines } from './owner.js';
import { combine } from './services.js';
import { limit, login, session } from './auth.js';
import { chatApi, unread } from './chat.js';
import { askRating, botToken, cron, tellNear, tellVisit } from './notify.js';
import { days, freeDays, isClosed, isOver, line, when } from './slots.js';
import { botUpdate } from './telegram.js';
import { board, callNext, cancelTicket, createTicket, lateTicket, phone, pickService, rateTicket, services, text, ticketView } from './tickets.js';
import { body, clientIp, clock, Fail, hostTail, id, miniAppUser, same, today, vapidPublic } from './util.js';

const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/;
const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#4f46e5"/><path d="M18 46V18h7l14 17V18h7v28h-7L25 29v17z" fill="#fff"/></svg>';
const SW = `self.addEventListener('push', (e) => e.waitUntil(self.registration.showNotification('Navbatingiz yaqin', { body: 'Holatni ko\\'rish uchun oching.', icon: '/icon.svg', tag: 'navbat' })));
self.addEventListener('notificationclick', (e) => { e.notification.close(); e.waitUntil(self.clients.openWindow('/')); });`;

const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });

const page = () => new Response(html, {
  headers: {
    'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
    'strict-transport-security': 'max-age=31536000',
    'content-security-policy': `default-src 'none'; script-src ${csp.script}; style-src ${csp.style}; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self' https://web.telegram.org https://*.telegram.org`,
  },
});

// ---------- Mijoz ----------
async function customerApi(req, env, ctx, tenant, d, path) {
  const route = `${req.method} ${path}`;
  if (route === 'GET /api/info') {
    const branches = await d.select(`SELECT id, name, address, open_from, open_to, days_off, (SELECT COUNT(*) FROM tickets t WHERE t.tenant_id = branches.tenant_id
      AND t.branch_id = branches.id AND t.day = ? AND t.status = 'waiting' AND t.slot <= ?) AS waiting FROM branches WHERE active = 1 ORDER BY name`, [today(), clock()]);
    return { mode: 'clinic', name: tenant.name, branches: await Promise.all(branches.map(async (b) => ({ ...b, closed: isClosed(b), over: isOver(b), services: await services(d, b.id) }))), services: await services(d), bot: tenant.tg_bot_username, vapid: vapidPublic(env), promo: JSON.parse((await d.setting('promo')) || '{}') };
  }
  if (route === 'GET /api/screen') return board(d, new URL(req.url).searchParams.get('branch') || '');
  if (route === 'GET /api/slots') {
    const q = new URL(req.url).searchParams;
    const branch = await d.get('branches', 'id = ? AND active = 1', [q.get('branch') || '']);
    if (!branch) throw new Fail(404, 'Doktor topilmadi. Ro\'yxatdan qayta tanlang.');
    const service = combine(await services(d, branch.id), q.get('service'));
    return { days: await freeDays(d, branch, service?.minutes) };
  }
  if (route === 'POST /api/tickets') {
    await limit(d, `chipta:${clientIp(req)}`, 60, 3600);
    const b = await body(req);
    // Bitta odam hamma bo'sh vaqtni soxta yozuvlar bilan band qilib qo'ymasin
    if (b.day) await limit(d, `yozuv:${clientIp(req)}`, 15, 86400, 'Bu internetdan bugun juda ko\'p yozilindi. Klinikaga qo\'ng\'iroq qiling.');
    const token = b.init ? await botToken(env, tenant) : null;
    const user = token ? await miniAppUser(token, String(b.init)) : null;
    const ticket = await createTicket(env, ctx, tenant, b, user ? String(user.id) : null);
    return { id: ticket.id, key: ticket.key };
  }

  const [, ticketId, action] = /^\/api\/tickets\/(\w+)(?:\/(cancel|push|late|rate))?$/.exec(path) || [];
  if (!ticketId) return null;
  const ticket = await d.get('tickets', 'id = ? AND key = ?', [ticketId, req.headers.get('x-key') || '']);
  if (!ticket) throw new Fail(404, 'Navbat topilmadi.');
  if (req.method === 'GET' && !action) return ticketView(d, ticket);
  if (req.method === 'POST' && action === 'cancel') {
    await cancelTicket(env, ctx, tenant, ticket);
    return { ok: true };
  }
  if (req.method === 'POST' && action === 'rate') {
    await rateTicket(d, ticket, (await body(req)).stars);
    return { ok: true };
  }
  if (req.method === 'POST' && action === 'late') {
    await lateTicket(env, ctx, tenant, ticket);
    return { ok: true };
  }
  if (req.method === 'POST' && action === 'push') {
    // Faqat ma'lum brauzer xizmatlari: server begona manzilga so'rov yubormaydi
    const endpoint = String((await body(req)).endpoint ?? '');
    const url = URL.canParse(endpoint) ? new URL(endpoint) : null;
    if (url?.protocol !== 'https:' || !PUSH_HOSTS.test(url.hostname) || endpoint.length > 1000) throw new Fail(400, 'Bu brauzerda bildirishnoma ishlamaydi.');
    await d.del('push_subs', 'ticket_id = ?', [ticket.id]);
    await d.insert('push_subs', { ticket_id: ticket.id, endpoint, created_at: Date.now() });
    return { ok: true };
  }
  return null;
}

// ---------- Operator (egasi ham navbat bilan ishlay oladi) ----------
async function staffApi(req, env, ctx, tenant, d, path) {
  const s = await session(req, d);
  const me = await d.get('staff', 'id = ?', [s.staff_id]);
  if (!me) throw new Fail(401, 'Qaytadan kiring.');
  const route = `${req.method} ${path}`;
  const isOwner = me.role === 'owner';
  // Operator faqat o'z filiali bilan ishlaydi
  const branchOf = (wanted) => (isOwner ? String(wanted ?? '') : me.branch_id);

  if (route === 'GET /api/me') {
    const branches = await d.all('branches', isOwner ? 'active = 1' : 'id = ?', isOwner ? [] : [me.branch_id], 'ORDER BY name');
    // Operator egasiga to'laydigan oylik haq: faqat o'z filialining muddati ko'rinadi
    const f = isOwner ? null : await fee(d);
    const pay = f && (f.card || f.amount) ? { card: f.card, holder: f.holder, amount: f.amount, paid_until: f.until[me.branch_id] || null } : null;
    return { name: me.name, role: me.role, clinic: tenant.name, branches: await Promise.all(branches.map(async (b) => ({ id: b.id, name: b.name, services: await services(d, b.id) }))), fee: pay };
  }
  if (route === 'POST /api/logout') return { ok: await d.del('sessions', 'id = ?', [s.id]) };
  // Filial xizmatlari: operator faqat o'z filialinikini, ega istalgan filialnikini yozadi
  if (route === 'POST /api/services') {
    const b = await body(req);
    const branch = await d.get('branches', 'id = ?', [branchOf(b.branch)]);
    if (!branch) throw new Fail(404, 'Doktor topilmadi.');
    const list = serviceLines(b.services);
    await d.setting(`services:${branch.id}`, JSON.stringify(list));
    return { services: list };
  }
  // Bemor kartasi: shu doktordagi oldingi tashriflar va doktor izohlari (operator faqat o'z doktorinikini ko'radi)
  if (route === 'GET /api/card' || route === 'POST /api/card') {
    const b = req.method === 'POST' ? await body(req) : Object.fromEntries(new URL(req.url).searchParams);
    const branch = await d.get('branches', 'id = ?', [branchOf(b.branch)]);
    if (!branch) throw new Fail(404, 'Doktor topilmadi.');
    const tel = phone(b.phone);
    if (req.method === 'POST') {
      await d.insert('notes', { id: id(), branch_id: branch.id, phone: tel, text: text(b.text, 500, 'Izoh'), staff_id: me.id, created_at: Date.now() });
    }
    const visits = await d.select(`SELECT t.day, t.slot, t.service, t.status, r.amount FROM tickets t
      LEFT JOIN receipts r ON r.tenant_id = t.tenant_id AND r.ticket_id = t.id
      WHERE t.branch_id = ? AND t.phone = ? ORDER BY t.day DESC, t.created_at DESC LIMIT 50`, [branch.id, tel]);
    const notes = await d.all('notes', 'branch_id = ? AND phone = ?', [branch.id, tel], 'ORDER BY created_at DESC LIMIT 100');
    const debts = await d.all('debts', 'branch_id = ? AND phone = ? AND paid_at IS NULL', [branch.id, tel], 'ORDER BY created_at');
    return { visits, notes: notes.map((n) => ({ text: n.text, at: n.created_at })), debts: debts.map((x) => ({ id: x.id, amount: x.amount, at: x.created_at })) };
  }
  if (route === 'GET /api/queue') {
    const q = new URL(req.url).searchParams;
    const branch = branchOf(q.get('branch'));
    const day = q.get('day') || today();
    const rows = [...await d.all('tickets', 'branch_id = ? AND day = ? AND status = ?', [branch, day, 'called'], 'ORDER BY called_at'), ...await line(d, branch, day)];
    const owed = {};
    for (const x of await d.all('debts', 'branch_id = ? AND paid_at IS NULL', [branch])) owed[x.phone] = (owed[x.phone] || 0) + x.amount;
    return {
      days: days(),
      unread: await unread(d, me),
      tickets: rows.map((t) => ({
        id: t.id, number: t.number, name: t.name, phone: t.phone, service: t.service, minutes: t.minutes, status: t.status, slot: t.slot, due: Boolean(t.due), mine: t.staff_id === me.id, late: t.status === 'waiting' && Boolean(t.called_at), debt: owed[t.phone] || 0,
      })),
    };
  }
  if (route === 'POST /api/next') {
    const b = await body(req);
    const branch = branchOf(b.branch);
    // ticket: operator navbatdagi istalgan odamni o'zi tanlab chaqiradi
    const t = await callNext(env, ctx, tenant, branch, me.id, b.ticket ? (x) => x.id === b.ticket : undefined);
    if (!t) throw new Fail(404, b.ticket ? 'Bu navbat endi kutmayapti.' : 'Hozir kutayotgan mijoz yo\'q.');
    return { number: t.number };
  }

  // Qarz to'landi: qarz yopiladi va bugungi kassaga chek bo'lib tushadi
  const [, debtId] = /^\/api\/debts\/(\w+)$/.exec(path) || [];
  if (debtId && req.method === 'POST') {
    const b = await body(req);
    const x = await d.get('debts', 'id = ? AND paid_at IS NULL', [debtId]);
    if (!x || (!isOwner && x.branch_id !== me.branch_id)) throw new Fail(404, 'Qarz topilmadi yoki allaqachon to\'langan.');
    if (!(await d.update('debts', { paid_at: Date.now() }, 'id = ? AND paid_at IS NULL', [x.id]))) throw new Fail(409, 'Qarz allaqachon to\'langan.');
    await d.insert('receipts', { id: id(), ticket_id: `qarz-${x.id}`, branch_id: x.branch_id, day: today(), amount: x.amount, method: b.method === 'karta' ? 'karta' : 'naqd', staff_id: me.id, created_at: Date.now() }, { ignore: true });
    return { ok: true };
  }

  const [, ticketId] = /^\/api\/queue\/(\w+)$/.exec(path) || [];
  if (ticketId && req.method === 'POST') {
    const b = await body(req);
    const t = await d.get('tickets', 'id = ?', [ticketId]);
    if (!t || (!isOwner && t.branch_id !== me.branch_id)) throw new Fail(404, 'Navbat topilmadi.');
    // Keyingi qabul: doktor shu mijozni boshqa kun va vaqtga o'zi yozadi
    // times/every: bir necha qabul birdan (masalan 3 marta, har 7 kunda). Band yoki dam olish kuniga to'g'ri kelgani o'tkazib yuboriladi
    if (b.visit) {
      if (!b.day || !b.slot) throw new Fail(400, 'Kun va vaqtni tanlang.');
      const times = Math.min(Math.max(Number(b.times) || 1, 1), 10);
      const every = Math.min(Math.max(Number(b.every) || 7, 1), 30);
      const made = [];
      const missed = [];
      for (let i = 0; i < times; i++) {
        const day = new Date(Date.parse(b.day) + i * every * 86400000).toISOString().slice(0, 10);
        try {
          made.push(await createTicket(env, ctx, tenant, { branch_id: t.branch_id, service: b.service ?? t.service, name: t.name, phone: t.phone, day, slot: b.slot, far: i > 0 }, t.tg_id));
        } catch (e) {
          if (!i || !(e instanceof Fail)) throw e;
          missed.push(when({ day, slot: b.slot }));
        }
      }
      ctx.waitUntil(tellVisit(env, tenant, made));
      return { when: made.map(when).join('; '), missed };
    }
    // Mijoz boshqa ishga kelgan bo'lsa operator to'g'rilaydi, navbatdagi o'rni ham shunga qarab o'zgaradi
    if (b.service !== undefined) {
      const { name, minutes } = await pickService(d, b.service, t.branch_id);
      if (!(await d.update('tickets', { service: name, minutes }, 'id = ? AND status IN (?, ?)', [t.id, 'waiting', 'called']))) throw new Fail(409, 'Bu navbat allaqachon yopilgan.');
      ctx.waitUntil(tellNear(env, tenant, t.branch_id));
      return { ok: true };
    }
    if (b.status === 'cancelled') {
      await cancelTicket(env, ctx, tenant, t);
      return { ok: true };
    }
    if (!['done', 'no_show'].includes(b.status)) throw new Fail(400, 'Holat noto\'g\'ri.');
    const amount = b.status === 'done' && b.amount ? Number(b.amount) : 0;
    if (!Number.isSafeInteger(amount) || amount < 0 || amount > 1e10) throw new Fail(400, 'Summani faqat raqam bilan yozing.');
    const debt = b.status === 'done' && b.debt ? Number(b.debt) : 0;
    if (!Number.isSafeInteger(debt) || debt < 0 || debt > 1e10) throw new Fail(400, 'Qarzni faqat raqam bilan yozing.');
    if (!(await d.update('tickets', { status: b.status, done_at: Date.now() }, 'id = ? AND status = ?', [t.id, 'called']))) throw new Fail(409, 'Bu navbat allaqachon yopilgan.');
    if (debt) await d.insert('debts', { id: id(), branch_id: t.branch_id, phone: t.phone, name: t.name, tg_id: t.tg_id, amount: debt, staff_id: me.id, created_at: Date.now() });
    if (b.status === 'done') ctx.waitUntil(askRating(env, tenant, t));
    if (amount) {
      await d.insert('receipts', {
        id: id(), ticket_id: t.id, branch_id: t.branch_id, day: today(), amount,
        method: b.method === 'karta' ? 'karta' : 'naqd', staff_id: me.id, created_at: Date.now(),
      }, { ignore: true });
    }
    return { ok: true };
  }
  const chat = await chatApi(req, env, ctx, tenant, d, path, me);
  if (chat) return chat;
  if (!isOwner) throw new Fail(403, 'Bu bo\'lim faqat klinika egasi uchun.');
  return ownerApi(req, env, tenant, d, path, me);
}

// ---------- Yo'naltirish ----------
async function route(req, env, ctx) {
  const url = new URL(req.url);
  const host = url.hostname.toLowerCase();
  const path = url.pathname;
  if (path === '/icon.svg') return new Response(ICON, { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=86400' } });
  if (path === '/sw.js') return new Response(SW, { headers: { 'content-type': 'text/javascript', 'cache-control': 'no-cache' } });
  const isApi = path.startsWith('/api/');
  if (!isApi && path !== '/manifest.webmanifest') return page();

  const tail = hostTail(env);
  if (host === (env.ADMIN_HOST || `admin${tail}`)) return isApi ? adminApi(req, env, ctx, path) : { name: 'Navbat boshqaruv', start_url: '/' };

  // Klinika faqat manzildan aniqlanadi; brauzer yuborgan tenant_id hech qayerda o'qilmaydi
  const slug = host.endsWith(tail) ? host.slice(0, -tail.length) : '';
  const tenant = await platform(env).byHost(host, slug);
  if (!tenant) {
    if (path === '/api/info') return { mode: 'landing' };
    throw new Fail(404, 'Klinika topilmadi.');
  }
  if (!isApi) {
    return {
      name: tenant.name, short_name: tenant.name.slice(0, 12), start_url: '/', display: 'standalone',
      background_color: '#f5f7fb', theme_color: '#4f46e5', icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
    };
  }
  if (tenant.status !== 'active') {
    if (path === '/api/info') return { mode: 'blocked', name: tenant.name };
    if (path.startsWith('/api/tg/')) return { ok: true };
    throw new Fail(403, 'Klinika xizmati vaqtincha to\'xtatilgan.');
  }

  const d = db(env, tenant.id);
  if (path.startsWith('/api/tg/')) {
    const key = await d.setting('tg_hook_key');
    if (req.method !== 'POST' || path !== `/api/tg/${tenant.slug}` || !key || !(await same(key, url.searchParams.get('k')))) throw new Fail(403, 'Ruxsat yo\'q.');
    // Xato bo'lsa ham 200: aks holda Telegram o'sha xabarni qayta-qayta yuboradi
    await botUpdate(env, ctx, tenant, await body(req)).catch((e) => console.error('bot xatosi', tenant.id, e.message));
    return { ok: true };
  }
  if (path === '/api/login' && req.method === 'POST') return login(req, env, tenant, d);
  return (await customerApi(req, env, ctx, tenant, d, path)) || staffApi(req, env, ctx, tenant, d, path);
}

export default {
  async fetch(req, env, ctx) {
    try {
      const out = await route(req, env, ctx);
      if (!out) throw new Fail(404, 'Topilmadi.');
      return out instanceof Response ? out : json(out);
    } catch (e) {
      if (e instanceof Fail) return json({ error: e.message }, e.status);
      console.error('server xatosi', e.message);
      return json({ error: 'Serverda xato. Birozdan keyin qayta urinib ko\'ring.' }, 500);
    }
  },
  scheduled: (event, env) => cron(env),
};
