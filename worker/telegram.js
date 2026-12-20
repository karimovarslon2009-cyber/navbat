// Telegram chat orqali navbat olish: filial -> xizmat -> telefon -> chipta
import { db } from './db.js';
import { limit } from './auth.js';
import { botToken, redraw, send, tgCall } from './notify.js';
import { mustBeOpen } from './slots.js';
import { cancelTicket, createTicket, lateTicket, rateTicket, services, ticketView } from './tickets.js';
import { Fail, today } from './util.js';
import { combine, SEP } from './services.js';

// Hali tasdiqlanmagan tanlov shu belgi bilan saqlanadi
const DRAFT = '?';
const draftNames = (value) => (value?.startsWith(DRAFT) ? value.slice(1).split(SEP).filter(Boolean) : []);

// Har xizmat belgilanadigan tugma; bir nechta bo'lsa oxirida "Davom etish"
function serviceButtons(list, picked) {
  const rows = list.map((s, i) => [
    [picked.includes(s.name) && '✓ ' + s.name || s.name, `${s.minutes} daq`, s.price && `${s.price.toLocaleString('ru-RU')} so'm`].filter(Boolean).join(' · '),
    new TextEncoder().encode(`n:${s.name}`).length <= 64 ? `n:${s.name}` : `s:${i}`,
  ]);
  if (list.length > 1 && picked.length) rows.push(['Davom etish ➡️', 'd:']);
  return buttons(rows);
}

const buttons = (rows) => ({ inline_keyboard: rows.map(([text, callback_data]) => [{ text, callback_data }]) });

export async function botUpdate(env, ctx, tenant, update) {
  const d = db(env, tenant.id);
  const call = update.callback_query;
  const msg = call?.message || update.message;
  const from = call?.from || update.message?.from;
  if (!msg || !from || msg.chat.type !== 'private') return;
  const tgId = String(from.id);
  const say = (text, markup) => send(env, tenant, tgId, text, markup);
  const save = (row) => d.update('tg_users', { ...row, seen_at: Date.now() }, 'tg_id = ?', [tgId]);

  await d.insert('tg_users', { tg_id: tgId, name: (from.first_name || 'Mijoz').slice(0, 60), seen_at: Date.now() }, { ignore: true });
  // Telefoni ruscha bo'lgan mijozga birinchi marta ruscha; keyin /uz yoki /ru bilan o'zi tanlaydi
  if (from.language_code?.startsWith('ru')) await d.insert('tg_lang', { tg_id: tgId, lang: 'ru' }, { ignore: true });
  if (call) ctx.waitUntil(botToken(env, tenant).then((t) => tgCall(t, 'answerCallbackQuery', { callback_query_id: call.id })));

  try {
    const data = call?.data || '';
    const [kind, value] = [data.slice(0, 1), data.slice(2)];
    const text = (!call && msg.text) || '';
    const start = /^\/start(?:\s+(\S+))?/.exec(text);

    if (start?.[1]?.startsWith('staff_')) {
      const ok = await d.update('staff', { tg_id: tgId, link_code: null }, 'link_code = ?', [start[1].slice(6)]);
      return await say(ok ? 'Ulandi. Ish xabarlari endi shu yerga keladi.' : 'Havola eskirgan. Paneldan yangisini oling.');
    }
    if (/^\/(uz|ru)\b/.test(text)) {
      const lang = text.slice(1, 3);
      if (!(await d.update('tg_lang', { lang }, 'tg_id = ?', [tgId]))) await d.insert('tg_lang', { tg_id: tgId, lang }, { ignore: true });
      return await say(lang === 'ru' ? 'Til: ruscha.' : "Til: o'zbekcha. Ruschaga: /ru");
    }
    if (text.startsWith('/holat')) {
      const mine = await d.all('tickets', 'tg_id = ? AND day >= ? AND status IN (?, ?)', [tgId, today(), 'waiting', 'called'], 'ORDER BY day, slot');
      if (!mine.length) return await say('Faol navbatingiz yo\'q. Olish uchun /start yuboring.');
      for (const t of mine) await say(await describe(d, t), t.status === 'waiting' ? buttons([['Bekor qilish', `x:${t.id}`]]) : undefined);
      return;
    }
    if (kind === 'r') {
      const [ticketId, stars] = value.split(':');
      const t = await d.get('tickets', 'id = ? AND tg_id = ?', [ticketId, tgId]);
      if (!t) throw new Fail(404, 'Navbat topilmadi.');
      await rateTicket(d, t, stars);
      return await say(`Rahmat! Bahoyingiz: ${stars} ⭐`);
    }
    if (kind === 'l') {
      const t = await d.get('tickets', 'id = ? AND tg_id = ?', [value, tgId]);
      if (!t) throw new Fail(404, 'Navbat topilmadi.');
      await lateTicket(env, ctx, tenant, t);
      return await say('Xo\'p. Navbat keyingi odamga o\'tdi, siz navbat boshida turibsiz: kelishingiz bilan sizni chaqirishadi.');
    }
    if (kind === 'x') {
      const t = await d.get('tickets', 'id = ? AND tg_id = ?', [value, tgId]);
      if (!t) throw new Fail(404, 'Navbat topilmadi.');
      await cancelTicket(env, ctx, tenant, t);
      return await say('Navbat bekor qilindi.');
    }

    if (start) await save({ branch_id: start[1] || null, service: null });
    if (kind === 'b') await save({ branch_id: value, service: null });
    // Tugmada xizmat nomi yuboriladi: ro'yxat o'zgarsa ham mijoz boshqa xizmatga tushib qolmaydi (nextStep qayta tekshiradi)
    if (kind === 'n' || kind === 's') {
      const list = await services(d, await chosenBranch(d, tgId));
      const name = kind === 'n' ? value : list[Number(value)]?.name;
      const picked = draftNames((await d.get('tg_users', 'tg_id = ?', [tgId]))?.service);
      if (list.some((s) => s.name === name)) {
        // Bitta xizmat bo'lsa darrov davom etadi, ko'p bo'lsa bosilgani belgilanadi yoki olib tashlanadi
        const next = picked.includes(name) ? picked.filter((x) => x !== name) : [...picked, name];
        await save({ service: list.length > 1 ? DRAFT + next.join(SEP) : name });
        // Yangi xabar yubormay, o'sha tugmalarning o'zi yangilanadi
        if (list.length > 1 && call?.message?.message_id) return await redraw(env, tenant, tgId, call.message.message_id, serviceButtons(list, next));
      }
    }
    if (kind === 'd') {
      const picked = draftNames((await d.get('tg_users', 'tg_id = ?', [tgId]))?.service);
      if (picked.length) await save({ service: picked.join(SEP) });
    }
    if (!call && msg.contact) {
      if (msg.contact.user_id !== from.id) throw new Fail(400, 'O\'z raqamingizni pastdagi tugma orqali yuboring.');
      await save({ phone: msg.contact.phone_number.replace(/\D/g, '') });
    }
    await nextStep(env, ctx, tenant, d, tgId, say);
  } catch (e) {
    if (!(e instanceof Fail)) throw e;
    await say(e.message);
  }
}

async function describe(d, ticket) {
  const v = await ticketView(d, ticket);
  return [
    `Navbat raqami: ${v.number}`, `Doktor: ${v.branch}`, v.service && `Xizmat: ${[v.service, `${v.minutes} daqiqa`, v.price && `${v.price.toLocaleString('ru-RU')} so'm`].filter(Boolean).join(', ')}`, v.when && `Kelish vaqti: ${v.when}`,
    v.status === 'called' ? 'Sizni chaqirishyapti.' : v.ahead !== null && `Oldingizda: ${v.ahead} kishi`,
    v.status === 'waiting' && v.ahead > 0 && `Taxminan ${v.wait} daqiqadan keyin chaqirishadi`,
  ].filter(Boolean).join('\n');
}

// Filial bitta bo'lsa tanlash so'ralmaydi
async function chosenBranch(d, tgId) {
  const branches = await d.all('branches', 'active = 1', [], 'ORDER BY name');
  return branches.length === 1 ? branches[0].id : (await d.get('tg_users', 'tg_id = ?', [tgId]))?.branch_id;
}

async function nextStep(env, ctx, tenant, d, tgId, say) {
  const user = await d.get('tg_users', 'tg_id = ?', [tgId]);
  const branches = await d.all('branches', 'active = 1', [], 'ORDER BY name');
  const branch = branches.length === 1 ? branches[0] : branches.find((b) => b.id === user.branch_id);
  if (!branch) return say('Tish doktorini tanlang:' + '\n\nTil / Язык: /uz · /ru', buttons(branches.map((b) => [b.name, `b:${b.id}`])));
  mustBeOpen(branch);
  const list = await services(d, branch.id);
  if (list.length && !combine(list, user.service)) {
    const title = list.length > 1 ? 'Xizmatlarni belgilang, bir nechtasi mumkin. Keyin "Davom etish"ni bosing:' : 'Xizmatni tanlang:';
    return say(title + '\n\nTil / Язык: /uz · /ru', serviceButtons(list, draftNames(user.service)));
  }
  if (!user.phone) {
    return say('Telefon raqamingizni yuboring:', {
      keyboard: [[{ text: 'Raqamni yuborish', request_contact: true }]], resize_keyboard: true, one_time_keyboard: true,
    });
  }
  await limit(d, `chipta:tg${tgId}`, 10, 3600);
  const ticket = await createTicket(env, ctx, tenant, { branch_id: branch.id, service: user.service, name: user.name, phone: user.phone }, tgId);
  await d.update('tg_users', { branch_id: null, service: null }, 'tg_id = ?', [tgId]);
  return say(`${await describe(d, ticket)}\n\nVaqtingiz yaqinlashganda xabar beramiz. Holatni ko'rish: /holat`, buttons([['Bekor qilish', `x:${ticket.id}`]]));
}
