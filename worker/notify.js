// Telegram va brauzer bildirishnomalari. Har xabar faqat o'z klinikasining boti orqali ketadi.
import { db, platform } from './db.js';
import { BOOK_DAYS, isClosed, line, when } from './slots.js';
import { csvText } from './csv.js';
import { tr } from '../public/ru.js';
import { clock, decrypt, encrypt, Fail, hostTail, hour, id, today, vapidHeader } from './util.js';

// fetch xatosida token bo'lgan manzil bor, shuning uchun u shu yerda yutiladi va logga tushmaydi
export async function tgCall(token, method, body = {}) {
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    const data = await res.json();
    return { ok: data.ok === true, status: res.status, result: data.result };
  } catch {
    return { ok: false, status: 0 };
  }
}

// Fayl yuborish (zaxira nusxa). Token faqat manzilda, hech qayerga yozilmaydi
async function sendFile(token, chat, name, text, caption) {
  const form = new FormData();
  form.append('chat_id', String(chat));
  form.append('caption', caption);
  form.append('document', new Blob([text], { type: 'text/csv' }), name);
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, { method: 'POST', body: form });
    return res.ok;
  } catch {
    return false;
  }
}

export const botToken = async (env, tenant) => (tenant.tg_bot_token ? decrypt(env, tenant.id, tenant.tg_bot_token) : null);

// false: vaqtinchalik xato, keyinroq qayta urinish mumkin
// Mijoz tili. Xodim (ega yoki operator) bo'lsa doim o'zbekcha: ish xabarlari tushunarli bo'lsin
async function chatIsRu(env, tenant, chat) {
  const d = db(env, tenant.id);
  if ((await d.get('tg_lang', 'tg_id = ?', [String(chat)]))?.lang !== 'ru') return false;
  return !(await d.get('staff', 'tg_id = ?', [String(chat)]));
}

export async function send(env, tenant, chat, text, reply_markup) {
  const token = await botToken(env, tenant);
  if (!token) return true;
  if (await chatIsRu(env, tenant, chat)) {
    text = tr(text);
    for (const row of [...(reply_markup?.inline_keyboard || []), ...(reply_markup?.keyboard || [])]) for (const b of row) b.text = tr(b.text);
  }
  const res = await tgCall(token, 'sendMessage', { chat_id: chat, text: `${tenant.name}\n\n${text}`, reply_markup });
  return res.ok || (res.status >= 400 && res.status < 429);
}

// Yuborilgan xabar tugmalarini almashtiradi
export async function redraw(env, tenant, chat, message_id, reply_markup) {
  if (await chatIsRu(env, tenant, chat)) for (const row of reply_markup.inline_keyboard) for (const b of row) b.text = tr(b.text);
  await tgCall(await botToken(env, tenant), 'editMessageReplyMarkup', { chat_id: chat, message_id, reply_markup });
}

// Bitta eslatma bir marta ketadi; bajarilmasa belgi o'chiriladi va keyin qayta uriniladi
async function once(d, kind, ref, job) {
  if (!(await d.insert('messages', { kind, ref, created_at: Date.now() }, { ignore: true }))) return;
  let ok = false;
  try {
    ok = (await job()) !== false;
  } finally {
    if (!ok) await d.del('messages', 'kind = ? AND ref = ?', [kind, ref]);
  }
}

async function push(env, d, ticketId) {
  const sub = env.VAPID_JWK && (await d.get('push_subs', 'ticket_id = ?', [ticketId]));
  if (!sub) return;
  try {
    const res = await fetch(sub.endpoint, {
      method: 'POST', headers: { authorization: await vapidHeader(env, sub.endpoint), ttl: '600', urgency: 'high' },
    });
    if (res.status === 404 || res.status === 410) await d.del('push_subs', 'ticket_id = ?', [ticketId]);
  } catch {
    console.error('brauzer bildirishnomasi yuborilmadi');
  }
}

async function tellCustomer(env, tenant, d, ticket, kind, text, ref = ticket.id, markup) {
  await once(d, kind, ref, async () => {
    await push(env, d, ticket.id);
    return ticket.tg_id ? send(env, tenant, ticket.tg_id, text, markup) : true;
  });
}

// Chaqiruv matni: mijoz ismi, raqami va qaysi doktor yoniga kirishi
export const calledText = (ticket, doctor) => `${ticket.name}, navbatingiz keldi! ${ticket.number}-navbat. ${doctor ? `${doctor} yoniga kiring.` : 'Kiring.'}`;

// Har chaqiruv o'z xabarini oladi: mijoz kechikib qayta chaqirilsa ham yana xabar boradi
export async function tellCalled(env, tenant, ticket) {
  const d = db(env, tenant.id);
  const doctor = (await d.get('branches', 'id = ?', [ticket.branch_id]))?.name;
  await tellCustomer(env, tenant, d, ticket, 'called', calledText(ticket, doctor), `${ticket.id}:${ticket.called_at}`,
    { inline_keyboard: [[{ text: 'Kechikaman', callback_data: `l:${ticket.id}` }]] });
}

// Ish tugagach mijozdan baho so'raladi (1-5 yulduz)
export async function askRating(env, tenant, ticket) {
  if (!ticket.tg_id) return;
  const doctor = (await db(env, tenant.id).get('branches', 'id = ?', [ticket.branch_id]))?.name || 'Doktor';
  await send(env, tenant, ticket.tg_id, `${doctor} qanday xizmat qildi? Baho bering:`,
    { inline_keyboard: [[1, 2, 3, 4, 5].map((n) => ({ text: `${n} ⭐`, callback_data: `r:${ticket.id}:${n}` }))] });
}

// Keyingi qabul(lar) yozilganda mijozga bitta xabar
export async function tellVisit(env, tenant, list) {
  const [ticket] = list;
  if (!ticket?.tg_id) return;
  const doctor = (await db(env, tenant.id).get('branches', 'id = ?', [ticket.branch_id]))?.name || '';
  const job = `${doctor}${ticket.service ? `, ${ticket.service}` : ''}`;
  await send(env, tenant, ticket.tg_id, list.length > 1
    ? `Keyingi qabullaringiz (${list.length} ta):\n${list.map(when).join('\n')}\n${job}. Har biridan oldin eslatamiz.`
    : `Keyingi qabulingiz: ${when(ticket)}. ${job}. Vaqtidan oldin eslatamiz.`,
  { inline_keyboard: [[{ text: 'Bekor qilish', callback_data: `x:${ticket.id}` }]] });
}

const sum = (n) => `${Number(n).toLocaleString('ru-RU')} so'm`;

// Ertangi qabul (kechqurun) va qarz (har 3 kunda) eslatmalari
async function visitReminders(env, tenant, d) {
  const doctors = Object.fromEntries((await d.all('branches')).map((b) => [b.id, b.name]));
  const owed = {};
  for (const x of await d.all('debts', 'paid_at IS NULL')) owed[`${x.branch_id}:${x.phone}`] = (owed[`${x.branch_id}:${x.phone}`] || 0) + x.amount;
  if (hour() >= 18) {
    for (const t of await d.all('tickets', 'day = ? AND status = ? AND slot <> ?', [today(1), 'waiting', ''])) {
      const debt = owed[`${t.branch_id}:${t.phone}`];
      await tellCustomer(env, tenant, d, t, 'ertaga', `Eslatma: ertaga soat ${t.slot} da ${doctors[t.branch_id] || 'doktor'} qabuliga yozilgansiz.${debt ? ` Qarzingiz: ${sum(debt)}.` : ''}`, t.id,
        { inline_keyboard: [[{ text: 'Bekor qilish', callback_data: `x:${t.id}` }]] });
    }
  }
  if (hour() >= 10 && hour() < 20) {
    for (const x of await d.all('debts', 'paid_at IS NULL AND tg_id IS NOT NULL')) {
      const age = Math.floor((Date.now() - x.created_at) / 86400000);
      if (age < 1 || age % 3) continue;
      await once(d, 'qarz', `${x.id}:${today()}`, () => send(env, tenant, x.tg_id, `Eslatma: ${doctors[x.branch_id] || 'doktor'}da ${sum(x.amount)} qarzingiz qolgan.`));
    }
  }
}

// Navbat siljigach, oldindagi uch kishiga "vaqtingiz yaqin" xabari
export async function tellNear(env, tenant, branchId) {
  const d = db(env, tenant.id);
  const next = (await line(d, branchId)).filter((t) => t.due).slice(0, 3);
  for (const [i, t] of next.entries()) {
    await tellCustomer(env, tenant, d, t, 'near', `${t.number}-navbat: vaqtingiz yaqin. Oldingizda ${i} kishi qoldi.`);
  }
}

export async function tellOperators(env, tenant, ticket) {
  const staff = await db(env, tenant.id).all('staff', 'role = ? AND branch_id = ? AND tg_id IS NOT NULL', ['operator', ticket.branch_id]);
  await Promise.all(staff.map((s) => send(env, tenant, s.tg_id, `Yangi navbat: ${ticket.number}. ${[ticket.name, ticket.service, when(ticket)].filter(Boolean).join(', ')}`)));
}

export async function tellOwners(env, tenant, kind, ref, text) {
  const d = db(env, tenant.id);
  for (const s of await d.all('staff', 'role = ? AND tg_id IS NOT NULL', ['owner'])) {
    await once(d, kind, `${ref}:${s.id}`, () => send(env, tenant, s.tg_id, text));
  }
}

export const clinicHost = (env, tenant) => tenant.domain || `${tenant.slug}${hostTail(env)}`;

// Tokenni Telegramda tekshiradi; bitta bot ikki klinikaga ulanmaydi
export async function checkBot(env, token, tenantId = null) {
  if (!/^\d+:[\w-]{30,}$/.test(token)) throw new Fail(400, 'Bot tokeni noto\'g\'ri ko\'rinishda. Uni @BotFather dan to\'liq nusxalang.');
  const me = await tgCall(token, 'getMe');
  if (!me.ok) throw new Fail(400, 'Telegram bu tokenni qabul qilmadi. @BotFather dan yangisini oling.');
  const botId = String(me.result.id);
  const owner = await platform(env).byBot(botId);
  if (owner && owner.id !== tenantId) throw new Fail(409, 'Bu bot boshqa klinikaga ulangan. Yangi bot oching.');
  return { tg_bot_id: botId, tg_bot_username: me.result.username };
}

// Tokenni shifrlab saqlaydi, webhookni yangi kalit bilan ulaydi va botga mini-ilova tugmasini qo'yadi
export async function connectBot(env, tenant, token) {
  const bot = await checkBot(env, token, tenant.id);
  const key = id();
  await db(env, tenant.id).setting('tg_hook_key', key);
  await platform(env).update(tenant.id, { ...bot, tg_bot_token: await encrypt(env, tenant.id, token) });
  const site = `https://${clinicHost(env, tenant)}`;
  const hook = await tgCall(token, 'setWebhook', {
    url: `${site}/api/tg/${tenant.slug}?k=${key}`, allowed_updates: ['message', 'callback_query'],
  });
  const menu = await tgCall(token, 'setChatMenuButton', { menu_button: { type: 'web_app', text: 'Navbat olish', web_app: { url: site } } });
  return { username: bot.tg_bot_username, hook: hook.ok && menu.ok };
}

// Egasiga oylik to'lov vaqti o'tgan filial operatorlariga: ish vaqtida soatiga bitta Telegram xabar.
// Sayt to'xtamaydi; egasi "To'landi" ni bosishi bilan xabarlar to'xtaydi.
async function feeReminders(env, tenant, d, day) {
  const f = JSON.parse((await d.setting('fee')) || '{}');
  if (!f.card && !f.amount) return;
  const now = clock();
  for (const [branchId, until] of Object.entries(f.until || {})) {
    if (until >= day) continue;
    const branch = await d.get('branches', 'id = ?', [branchId]);
    if (!branch?.active || isClosed(branch, day) || now < branch.open_from || now >= branch.open_to) continue;
    const text = [`Oylik to'lov vaqti keldi: ${until} gacha to'langan edi.`, f.amount && `Summa: ${Number(f.amount).toLocaleString('ru-RU')} so'm`,
      f.card && `Karta: ${f.card.replace(/(\d{4})(?=\d)/g, '$1 ')}${f.holder ? ` (${f.holder})` : ''}`, 'To\'lagach, egasiga xabar bering.'].filter(Boolean).join('\n');
    for (const s of await d.all('staff', 'role = ? AND branch_id = ? AND tg_id IS NOT NULL', ['operator', branchId])) {
      await once(d, 'oylik', `${s.id}:${day}:${hour()}`, () => send(env, tenant, s.tg_id, text));
    }
  }
}

async function tenantJobs(env, tenant) {
  const d = db(env, tenant.id);
  const day = today();
  await d.setting('cron_last', String(Date.now()));

  // Vaqtga yozilganlarga 15 daqiqa oldin eslatma
  for (const t of await d.all('tickets', 'day = ? AND status = ? AND slot > ? AND slot <= ?', [day, 'waiting', clock(), clock(15)])) {
    await tellCustomer(env, tenant, d, t, 'near', `${t.number}-navbat: soat ${t.slot} ga yozilgansiz. Vaqtingiz yaqin.`);
  }

  await once(d, 'tozalash', day, async () => {
    const year = Date.now() - 365 * 86400000;
    await d.update('tickets', { status: 'expired' }, 'day < ? AND status IN (?, ?)', [day, 'waiting', 'called']);
    await d.del('push_subs', 'created_at < ?', [Date.now() - (BOOK_DAYS + 1) * 86400000]);
    // Mijoz ma'lumoti 12 oy saqlanadi
    await d.del('tickets', 'created_at < ?', [year]);
    await d.del('tg_users', 'seen_at < ?', [year]);
    await d.del('messages', 'created_at < ?', [year]);
    await d.del('debts', 'paid_at < ?', [year]);
    await d.del('chats', 'created_at < ?', [year]);
    await d.del('sessions', 'expires_at < ?', [Date.now()]);
    await d.del('counters', 'expires_at < ?', [Date.now()]);
  });

  await feeReminders(env, tenant, d, day);
  await visitReminders(env, tenant, d);

  if (hour() >= 9 && tenant.paid_until && tenant.paid_until <= today(3)) {
    await tellOwners(env, tenant, 'tolov', day, `Navbat xizmati uchun to'lov muddati: ${tenant.paid_until}.`);
  }
  // Har yakshanba kechqurun egaga zaxira nusxa: navbatlar, cheklar va bemor izohlari (CSV)
  if (hour() >= 21 && new Date(Date.now() + 5 * 3600000).getUTCDay() === 0) {
    const token = await botToken(env, tenant);
    for (const s of token ? await d.all('staff', 'role = ? AND tg_id IS NOT NULL', ['owner']) : []) {
      await once(d, 'zaxira', `${day}:${s.id}`, async () => {
        for (const [kind, name] of [['tickets', 'navbatlar'], ['receipts', 'cheklar'], ['notes', 'izohlar']]) {
          if (!(await sendFile(token, s.tg_id, `${name}-${day}.csv`, await csvText(d, kind), `Haftalik zaxira nusxa: ${name}`))) return false;
        }
        return true;
      });
    }
  }
  if (hour() >= 20) {
    const [t] = await d.select(`SELECT COUNT(*) AS jami, COALESCE(SUM(status = 'done'), 0) AS qabul,
      COALESCE(SUM(status = 'no_show'), 0) AS kelmadi FROM tickets WHERE day = ?`, [day]);
    const [r] = await d.select('SELECT COALESCE(SUM(amount), 0) AS summa FROM receipts WHERE day = ?', [day]);
    await tellOwners(env, tenant, 'hisobot', day,
      `Bugungi hisobot\nNavbat olganlar: ${t.jami}\nQabul qilindi: ${t.qabul}\nKelmadi: ${t.kelmadi}\nCheklar: ${r.summa} so'm`);
  }
}

// Har daqiqada eng uzoq kutgan 5 klinika. Bittasi xato bersa qolganlari davom etadi.
export async function cron(env) {
  const p = platform(env);
  for (const tenant of await p.due(5)) {
    try {
      await p.update(tenant.id, { cron_at: Date.now() });
      await tenantJobs(env, tenant);
    } catch (e) {
      console.error('fon vazifasi xatosi', tenant.id, e.message);
    }
  }
}
