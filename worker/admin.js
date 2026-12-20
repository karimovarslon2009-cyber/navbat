// Super admin paneli (admin.<domen>): klinikalar ro'yxati, yaratish, bloklash, to'lov
import { db, platform } from './db.js';
import { addStaff, limit, newSession, pin, session } from './auth.js';
import { checkBot, clinicHost, connectBot, tellOwners } from './notify.js';
import { addBranch, lines, serviceLines } from './owner.js';
import { text } from './tickets.js';
import { body, clientIp, Fail, hostTail, id, same, today } from './util.js';

const PLATFORM = '_platform'; // super admin sessiyalari hech bir klinikaga tegishli emas
const RESERVED = ['admin', 'www', 'api', 'mail'];
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?$/;

export async function adminApi(req, env, ctx, path) {
  const d = db(env, PLATFORM);
  const p = platform(env);
  const route = `${req.method} ${path}`;
  if (route === 'GET /api/info') return { mode: 'admin', tail: hostTail(env) };
  if (route === 'POST /api/login') {
    await limit(d, `kirish:${clientIp(req)}`, 10, 900);
    if (!env.SUPER_PASSWORD || env.SUPER_PASSWORD.length < 12) throw new Error('SUPER_PASSWORD sozlanmagan');
    if (!(await same((await body(req)).password, env.SUPER_PASSWORD))) throw new Fail(401, 'Parol noto\'g\'ri.');
    return { token: await newSession(d, 'super', 'super') };
  }

  const s = await session(req, d);
  if (s.role !== 'super') throw new Fail(403, 'Ruxsat yo\'q.');
  if (route === 'POST /api/logout') return { ok: await d.del('sessions', 'id = ?', [s.id]) };
  if (route === 'GET /api/tenants') return { tenants: (await p.list(today())).map((t) => ({ ...t, host: clinicHost(env, t) })) };
  if (route === 'POST /api/tenants') return createTenant(env, await body(req));

  const [, tenantId, action] = /^\/api\/tenants\/(\w+)\/(status|payment)$/.exec(path) || [];
  const tenant = tenantId && req.method === 'POST' && (await p.byId(tenantId));
  if (!tenant) throw new Fail(404, 'Topilmadi.');
  const b = await body(req);
  if (action === 'status') {
    if (!['active', 'blocked'].includes(b.status)) throw new Fail(400, 'Holat noto\'g\'ri.');
    await p.update(tenant.id, { status: b.status });
    return { ok: true };
  }
  const amount = Number(b.amount);
  if (!Number.isSafeInteger(amount) || amount <= 0 || !/^\d{4}-\d\d-\d\d$/.test(b.paid_until)) throw new Fail(400, 'Summa va muddatni to\'g\'ri yozing.');
  const paymentId = id();
  await db(env, tenant.id).insert('payments', { id: paymentId, amount, paid_until: b.paid_until, created_at: Date.now() });
  await p.update(tenant.id, { paid_until: b.paid_until });
  ctx.waitUntil(tellOwners(env, tenant, 'tolandi', paymentId, `To'lov qabul qilindi: ${amount} so'm. Xizmat muddati: ${b.paid_until}.`));
  return { ok: true };
}

async function createTenant(env, b) {
  const p = platform(env);
  const slug = String(b.slug ?? '').trim().toLowerCase();
  if (!SLUG.test(slug) || RESERVED.includes(slug)) throw new Fail(400, 'Manzil faqat lotin harfi, raqam va chiziqchadan iborat bo\'lsin.');
  if (await p.byHost('', slug)) throw new Fail(409, 'Bu manzil band. Boshqasini tanlang.');
  const name = text(b.name, 60, 'Klinika nomi');
  const branches = lines(b.branches);
  const serviceList = serviceLines(b.services);
  if (!branches.length) throw new Fail(400, 'Kamida bitta doktor yozing.');
  const code = pin(b.pin);
  const token = String(b.bot_token ?? '').trim();
  if (token) await checkBot(env, token);

  // Klinika qatori ichidagilardan keyin yoziladi: yarim tayyor klinika hech kimga ko'rinmaydi
  const tenant = { id: (await p.count()) ? `t_${id()}` : 't_first', slug, name, created_at: Date.now() };
  const t = db(env, tenant.id);
  await addStaff(env, tenant.id, { name: 'Egasi', role: 'owner' }, code);
  for (const branch of branches) await addBranch(t, branch);
  await t.setting('services', JSON.stringify(serviceList));
  await p.insert(tenant);
  const hook = token ? (await connectBot(env, tenant, token)).hook : null;
  return { host: clinicHost(env, tenant), hook };
}
