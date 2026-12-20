// Ikki klinika bilan izolyatsiya testi. "npm run deploy" dan oldin o'zi ishga tushadi.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createHmac, generateKeyPairSync } from 'node:crypto';
import { convertV4MiniflareOptions, Miniflare, Response } from 'miniflare';
import { db } from '../worker/db.js';

// Sinov soati doim Toshkentda ertalab 10:10 dan boshlanadi: ish vaqti qoidalari kechasi ham bir xil tekshiriladi
const RealDate = Date;
const local = new RealDate(RealDate.now() + 5 * 3600000);
const SHIFT = RealDate.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 5, 10) - RealDate.now();
const CLOCK = `{ const R = Date; globalThis.Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + ${SHIFT}); } static now() { return R.now() + ${SHIFT}; } }; }`;
(0, eval)(CLOCK);

const TOKEN = { a: `111:${'A'.repeat(35)}`, b: `222:${'B'.repeat(35)}` };
const sent = []; // Telegram va brauzer xizmatiga ketgan so'rovlar
let mf;
let DB;
const S = {}; // sinov davomida yig'ilgan tokenlar

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });

async function call(host, path, { data, token, headers, method } = {}) {
  const res = await mf.dispatchFetch(`http://${host}.navbat.test/api/${path}`, {
    method: method || (data ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }), ...headers },
    body: data && JSON.stringify(data),
  });
  const text = await res.text();
  return { status: res.status, text, body: text.startsWith('{') ? JSON.parse(text) : null };
}

const ok = async (...args) => {
  const r = await call(...args);
  assert.equal(r.status, 200, r.text);
  return r.body;
};

// Fonda ketadigan xabarlar yetib kelishini kutadi
async function until(check) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await new Promise((r) => setTimeout(r, 30));
  }
  assert.fail('kutilgan xabar kelmadi: ' + JSON.stringify(sent));
}

before(async () => {
  mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: `${CLOCK}\n${readFileSync('dist/worker.js', 'utf8')}`, compatibilityDate: '2026-06-01', d1Databases: ['DB'],
    bindings: {
      BASE_DOMAIN: 'navbat.test', APP_SECRET: 's'.repeat(40), SUPER_PASSWORD: 'super-parol-123', VAPID_JWK: JSON.stringify(privateKey.export({ format: 'jwk' })),
    },
    async outboundService(req) {
      const url = new URL(req.url);
      if (url.hostname !== 'api.telegram.org') {
        sent.push({ push: req.url, auth: req.headers.get('authorization') });
        return new Response(null, { status: 201 });
      }
      const [, bot, method] = /^\/bot(\d+):\w+\/(\w+)$/.exec(url.pathname);
      sent.push({ bot, method, ...(await req.json()) });
      return Response.json({ ok: true, result: { id: Number(bot), username: `bot_${bot}` } });
    },
  }));
  DB = await mf.getD1Database('DB');
  const sql = readdirSync('migrations').filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(`migrations/${f}`, 'utf8')).join(';\n').replace(/--.*$/gm, '');
  // Ikki marta: migratsiya qayta ishga tushsa ham buzilmasligi kerak
  for (let i = 0; i < 2; i++) for (const s of sql.split(';').filter((x) => x.trim())) await DB.prepare(s).run();

  S.super = (await ok('admin', 'login', { data: { password: 'super-parol-123' } })).token;
  for (const x of ['a', 'b']) {
    await ok('admin', 'tenants', { token: S.super, data: {
      name: `Klinika ${x.toUpperCase()}`, slug: x, branches: ['Chilonzor', `Filial ${x}`], services: ['Terapevt'], pin: x === 'a' ? '50281746' : '61394857', bot_token: TOKEN[x],
    } });
    S[x] = (await ok(x, 'login', { data: { pin: x === 'a' ? '50281746' : '61394857' } })).token;
    S['t' + x] = await ok(x, 'tickets', { data: { branch_id: 'br_chilonzor', service: 'Terapevt', name: `Mijoz ${x}`, phone: '901234567' } });
  }
});

after(() => mf?.dispose());

test('env.DB faqat ma\'lumot qatlamida ishlatiladi', () => {
  for (const f of readdirSync('worker')) {
    if (f !== 'db.js') assert.ok(!/env\.DB|\.prepare\(/.test(readFileSync(`worker/${f}`, 'utf8')), f);
  }
});

test('qatlam tenant_id siz yoki chetlab o\'tuvchi so\'rovni rad etadi', async () => {
  const env = { DB };
  assert.throws(() => db(env, ''));
  assert.throws(() => db(env, undefined));
  const d = db(env, 't_first');
  await assert.rejects(d.select('SELECT t.id FROM tickets t JOIN branches b ON b.id = t.branch_id'), /tenant_id/);
  await assert.rejects(d.select('SELECT * FROM main.tickets'));
  await assert.rejects(d.select('SELECT * FROM tenants'));
  await assert.rejects(d.all('tickets', '1 = 1) OR (1 = 1'));
  await assert.rejects(d.update('tickets', { tenant_id: 'x' }, 'id = ?', ['1']));
  await assert.rejects(d.del('tickets', ''));
  assert.equal((await d.all('tickets', '1 = 1 OR 1 = 1')).length, 1);
  assert.equal((await d.select('SELECT * FROM tickets WHERE 1 = 1 OR tenant_id <> 0')).length, 1);
});

test('A sessiyasi B manzilida 401; super admin va klinika sessiyalari aralashmaydi', async () => {
  for (const path of ['me', 'queue?branch=br_chilonzor', 'owner', 'export?kind=tickets']) {
    assert.equal((await call('b', path, { token: S.a })).status, 401, path);
    assert.equal((await call('b', path, { token: S.super })).status, 401, path);
  }
  assert.equal((await call('admin', 'tenants', { token: S.a })).status, 401);
  assert.equal((await call('b', 'login', { data: { pin: '50281746' } })).status, 401);
});

test('A chiptasini B ko\'ra olmaydi, bekor qila olmaydi va yopa olmaydi', async () => {
  const headers = { 'x-key': S.ta.key };
  assert.equal((await call('b', `tickets/${S.ta.id}`, { headers })).status, 404);
  assert.equal((await call('b', `tickets/${S.ta.id}/cancel`, { headers, data: {} })).status, 404);
  assert.equal((await call('b', `queue/${S.ta.id}`, { token: S.b, data: { status: 'done' } })).status, 404);
  assert.equal((await ok('a', `tickets/${S.ta.id}`, { headers })).status, 'waiting');
});

test('filial, xodim, navbat va eksport faqat o\'z klinikasidan', async () => {
  for (const [x, other] of [['a', 'b'], ['b', 'a']]) {
    for (const path of ['info', 'screen?branch=br_chilonzor', 'me', 'owner', 'queue?branch=br_chilonzor', 'export?kind=tickets']) {
      const { status, text } = await call(x, path, { token: S[x] });
      assert.equal(status, 200, path);
      assert.ok(!text.includes(`Mijoz ${other}`) && !text.includes(`Filial ${other}`) && !text.includes(`Klinika ${other.toUpperCase()}`), path);
    }
  }
});

test('jonli ekranda faqat raqam va xizmat chiqadi', async () => {
  const { text } = await call('a', 'screen?branch=br_chilonzor');
  assert.match(text, /"number":1/);
  assert.ok(!/Mijoz|998901234567/.test(text));
});

test('tenant_id yuborib boshqa klinikaga yozib bo\'lmaydi', async () => {
  const { text } = await call('b', 'tickets', { data: { tenant_id: 't_first', branch_id: 'br_chilonzor', service: 'Terapevt', name: 'Soxta', phone: '909999999' } });
  assert.ok(text.includes('key'));
  assert.ok(!(await call('a', 'queue?branch=br_chilonzor', { token: S.a })).text.includes('Soxta'));
});

test('operator faqat o\'z filialini ko\'radi va egasi bo\'limiga kira olmaydi', async () => {
  await ok('a', 'staff', { token: S.a, data: { name: 'Operator', role: 'operator', branch_id: 'br_filial_a', pin: '72405968' } });
  S.op = (await ok('a', 'login', { data: { pin: '72405968' } })).token;
  assert.equal((await ok('a', 'queue?branch=br_chilonzor', { token: S.op })).tickets.length, 0);
  assert.equal((await call('a', 'owner', { token: S.op })).status, 403);
  assert.equal((await call('a', 'export?kind=tickets', { token: S.op })).status, 403);
  assert.deepEqual((await ok('a', 'me', { token: S.op })).branches.map((b) => b.id), ['br_filial_a']);

  // Boshqa filial mijozini chaqira, yakunlay, o'chira yoki o'zgartira olmaydi
  const other = async () => (await ok('a', 'queue?branch=br_chilonzor', { token: S.a })).tickets;
  const before = await other();
  assert.ok(before.length > 0);
  const { id } = before[0];
  for (const data of [{ branch: 'br_chilonzor' }, { branch: 'br_chilonzor', ticket: id }]) assert.equal((await call('a', 'next', { token: S.op, data })).status, 404);
  for (const data of [{ status: 'done' }, { status: 'no_show' }, { status: 'cancelled' }, { service: 'Terapevt' }]) {
    assert.equal((await call('a', 'queue/' + id, { token: S.op, data })).status, 404);
  }
  assert.deepEqual(await other(), before);
});

test('oylik to\'lov kartasini faqat ega qo\'yadi; operator faqat o\'z filiali muddatini ko\'radi', async () => {
  assert.equal((await ok('a', 'me', { token: S.op })).fee, null);
  await ok('a', 'fee', { token: S.a, data: { card: '8600 1234 5678 9012', holder: 'Egasi Ismi', amount: '300 000' } });
  await ok('a', 'fee/br_chilonzor', { token: S.a, data: { paid_until: '2030-01-01' } });
  assert.deepEqual((await ok('a', 'me', { token: S.op })).fee, { card: '8600123456789012', holder: 'Egasi Ismi', amount: 300000, paid_until: null });
  await ok('a', 'fee/br_filial_a', { token: S.a, data: { paid_until: '2031-02-03' } });
  assert.equal((await ok('a', 'me', { token: S.op })).fee.paid_until, '2031-02-03');
  assert.equal((await call('a', 'fee', { token: S.a, data: { card: '1234' } })).status, 400);
  // Operator kartani ham, muddatini ham o'zgartira olmaydi; B klinikasi A kartasini ko'rmaydi
  assert.equal((await call('a', 'fee', { token: S.op, data: { card: '' } })).status, 403);
  assert.equal((await call('a', 'fee/br_filial_a', { token: S.op, data: { paid_until: '2099-01-01' } })).status, 403);
  assert.equal((await ok('b', 'owner', { token: S.b })).fee.card, '');
});

test('operator PINini faqat o\'z egasi ko\'radi; bazada ochiq yozilmaydi', async () => {
  const o = await ok('a', 'owner', { token: S.a });
  const op = o.staff.find((s) => s.name === 'Operator');
  const owner = o.staff.find((s) => s.role === 'owner');
  assert.equal((await ok('a', `staff/${op.id}/pin`, { token: S.a })).pin, '72405968');
  assert.ok(!JSON.stringify(o).includes('72405968')); // umumiy ro'yxatda chiqmaydi
  assert.equal((await call('a', `staff/${op.id}/pin`, { token: S.op })).status, 403);
  assert.equal((await call('b', `staff/${op.id}/pin`, { token: S.b })).status, 404);
  assert.equal((await call('a', `staff/${owner.id}/pin`, { token: S.a })).status, 404);
  const { results } = await DB.prepare('SELECT value FROM settings WHERE key LIKE ?').bind('pin:%').all();
  assert.ok(results.length > 0 && results.every((r) => !r.value.includes('72405968')));
  // Ega yangi PIN bersa, yangisi ko'rinadi va u bilan kirish mumkin
  await ok('a', `staff/${op.id}/pin`, { token: S.a, data: { pin: '61830492' } });
  assert.equal((await ok('a', `staff/${op.id}/pin`, { token: S.a })).pin, '61830492');
  S.op = (await ok('a', 'login', { data: { pin: '61830492' } })).token;
  assert.equal((await ok('a', 'me', { token: S.op })).role, 'operator');
});

test('xizmatlar har filialda alohida: operator faqat o\'z filialinikini yozadi', async () => {
  const before = await ok('a', 'info');
  const chilonzor = before.branches.find((b) => b.id === 'br_chilonzor').services;
  // Operator boshqa filial nomini yuborsa ham faqat o'z filialiga yoziladi
  await ok('a', 'services', { token: S.op, data: { branch: 'br_chilonzor', services: ['Terapevt 20', 'Plomba 40'] } });
  const info = await ok('a', 'info');
  const svc = (id) => info.branches.find((b) => b.id === id).services.map((s) => `${s.name} ${s.minutes}`);
  assert.deepEqual(svc('br_filial_a'), ['Terapevt 20', 'Plomba 40']);
  assert.deepEqual(info.branches.find((b) => b.id === 'br_chilonzor').services, chilonzor);
  assert.ok(!JSON.stringify(await ok('b', 'info')).includes('Plomba'));
  assert.equal((await call('a', 'services', { data: { services: ['X 10'] } })).status, 401);
  assert.equal((await call('b', 'services', { token: S.b, data: { branch: 'br_filial_a', services: ['X 10'] } })).status, 404);

  // Mijoz o'sha filial xizmatini oladi, boshqa filialnikini ololmaydi
  const take = (branch_id, service) => call('a', 'tickets', { headers: { 'cf-connecting-ip': '10.9.9.9' }, data: { branch_id, service, name: 'Xizmat', phone: '901112233' } });
  const r = await take('br_filial_a', 'Plomba');
  assert.equal(r.status, 200);
  assert.equal((await ok('a', 'queue?branch=br_filial_a', { token: S.op })).tickets.find((t) => t.service === 'Plomba').minutes, 40);
  assert.equal((await take('br_chilonzor', 'Plomba')).status, 400);

  // Ega yangi filial ochganda xizmatini birga yozadi va istalgan filialnikini o'zgartiradi
  const { id } = await ok('a', 'branches', { token: S.a, data: { name: 'Sinov filial', services: ['Ortodont 30'] } });
  const owner = await ok('a', 'owner', { token: S.a });
  assert.deepEqual(owner.branches.find((b) => b.id === id).services.map((s) => s.name), ['Ortodont']);
  await ok('a', 'services', { token: S.a, data: { branch: id, services: ['Ortodont 45'] } });
  assert.equal((await ok('a', 'owner', { token: S.a })).branches.find((b) => b.id === id).services[0].minutes, 45);
  await ok('a', `branches/${id}`, { token: S.a, data: { active: false } });
});

test('bot tokeni bazada shifrlangan va hech bir javobda chiqmaydi', async () => {
  const { results } = await DB.prepare('SELECT * FROM tenants').all();
  assert.ok(!JSON.stringify(results).includes('AAAAAAAAAA'));
  for (const [host, path, token] of [['a', 'info'], ['a', 'owner', S.a], ['admin', 'tenants', S.super]]) {
    const { text } = await call(host, path, { token });
    assert.ok(!text.includes('AAAAAAAAAA') && !text.includes('tg_bot_token') && !text.includes(results[0].tg_bot_token), path);
  }
  assert.equal((await call('b', 'bot', { token: S.b, data: { token: TOKEN.a } })).status, 409);
});

const hook = (x) => new URL(sent.find((m) => m.method === 'setWebhook' && m.url.includes(`/api/tg/${x}?`)).url);

test('A boti faqat A navbatini beradi; begona webhook kaliti o\'tmaydi', async () => {
  const url = hook('a');
  // Har botning mini-ilova tugmasi faqat o'z klinikasini ochadi
  for (const [x, bot] of [['a', '111'], ['b', '222']]) {
    assert.deepEqual(sent.filter((m) => m.method === 'setChatMenuButton' && m.bot === bot).map((m) => m.menu_button.web_app.url), [`https://${x}.navbat.test`]);
  }
  assert.equal((await call('b', 'tg/b' + url.search, { data: { message: {} } })).status, 403);
  assert.equal((await call('b', 'tg/a' + url.search, { data: { message: {} } })).status, 403);
  sent.length = 0;
  S.hookA = url;
});

test('bot orqali to\'liq yo\'l: filial, xizmat, telefon, chipta', async () => {
  const path = S.hookA.pathname.slice(5) + S.hookA.search;
  const from = { id: 7, first_name: 'Vali' };
  const chat = { type: 'private' };
  const press = (data) => ok('a', path, { data: { callback_query: { id: '1', from, data, message: { chat } } } });
  const write = (m) => ok('a', path, { data: { message: { chat, from, ...m } } });
  await write({ text: '/start' });
  await press('b:br_chilonzor');
  await press('s:0');
  await write({ contact: { user_id: 8, phone_number: '+998901112233' } });
  assert.match(sent.filter((m) => m.method === 'sendMessage').at(-1).text, /O'z raqamingizni/);
  await write({ contact: { user_id: 7, phone_number: '+998901112233' } });
  const texts = sent.filter((m) => m.method === 'sendMessage');
  assert.ok(texts.every((m) => m.bot === '111' && m.text.startsWith('Klinika A')));
  assert.match(texts.at(-1).text, /Navbat raqami: 2/);
});

test("botda filial tanlansa faqat o'sha filial xizmatlari chiqadi", async () => {
  const path = S.hookA.pathname.slice(5) + S.hookA.search;
  const from = { id: 9, first_name: 'Sardor' };
  const chat = { type: 'private' };
  const press = (data) => ok('a', path, { data: { callback_query: { id: '1', from, data, message: { chat } } } });
  const write = (m) => ok('a', path, { data: { message: { chat, from, ...m } } });
  const menu = () => sent.filter((m) => m.method === 'sendMessage').at(-1).reply_markup.inline_keyboard.map(([b]) => b);
  sent.length = 0;
  await write({ text: '/start' });
  await press('b:br_filial_a');
  assert.deepEqual(menu().map((b) => b.text), ['Terapevt · 20 daq', 'Plomba · 40 daq']);
  await press('b:br_chilonzor');
  assert.ok(!menu().some((b) => b.text.startsWith('Plomba')));
  // Boshqa filial xizmati nomini qo'lda yuborsa qabul qilinmaydi, yana tanlash so'raladi
  await press('n:Plomba');
  assert.equal(sent.filter((m) => m.method === 'sendMessage').at(-1).text.includes('Xizmatni tanlang'), true);
  await press('b:br_filial_a');
  await press(menu().find((b) => b.text.startsWith('Plomba')).callback_data);
  assert.ok(menu().some((b) => b.text === '✓ Plomba · 40 daq'));
  await press('d:');
  await write({ contact: { user_id: 9, phone_number: '+998903334455' } });
  assert.match(sent.filter((m) => m.method === 'sendMessage').at(-1).text, /Navbat raqami.*\nDoktor: Filial a\nXizmat: Plomba, 40 daqiqa/s);
  const t = (await ok('a', 'queue?branch=br_filial_a', { token: S.op })).tickets.find((x) => x.phone === '998903334455');
  assert.deepEqual([t.service, t.minutes], ['Plomba', 40]);

  // Chaqirilganda: ism, raqam, doktor ismi va "Kechikaman" tugmasi; bosilsa navbat boshida qoladi
  sent.length = 0;
  await ok('a', 'next', { token: S.op, data: { ticket: t.id } });
  await until(() => sent.some((m) => m.text?.includes('navbatingiz keldi')));
  const msg = sent.find((m) => m.text?.includes('navbatingiz keldi'));
  assert.match(msg.text, new RegExp(`Sardor, navbatingiz keldi! ${t.number}-navbat\. Filial a yoniga kiring\.`));
  assert.equal(msg.reply_markup.inline_keyboard[0][0].callback_data, `l:${t.id}`);
  assert.equal((await call('a', path, { data: { callback_query: { id: '1', from: { id: 10 }, data: `l:${t.id}`, message: { chat } } } })).status, 200);
  assert.equal((await ok('a', 'queue?branch=br_filial_a', { token: S.op })).tickets.find((x) => x.id === t.id).status, 'called'); // begona odam bosa olmaydi
  await press(`l:${t.id}`);
  const after = (await ok('a', 'queue?branch=br_filial_a', { token: S.op })).tickets.find((x) => x.id === t.id);
  assert.deepEqual([after.status, after.late], ['waiting', true]);
  await ok('a', `queue/${t.id}`, { token: S.op, data: { status: 'cancelled' } });
});

test('botda ruscha: telefoni ruscha mijozga ruscha, /uz bilan o\'zbekchaga; xodimga doim o\'zbekcha', async () => {
  const path = S.hookA.pathname.slice(5) + S.hookA.search;
  const from = { id: 31, first_name: 'Ivan', language_code: 'ru' };
  const chat = { type: 'private' };
  const press = (data) => ok('a', path, { data: { callback_query: { id: '1', from, data, message: { chat } } } });
  const write = (m) => ok('a', path, { data: { message: { chat, from, ...m } } });
  const last = () => sent.filter((m) => m.method === 'sendMessage' && m.chat_id === '31').at(-1);
  sent.length = 0;
  await write({ text: '/start' });
  assert.match(last().text, /Выберите стоматолога:/);
  await press('b:br_filial_a');
  assert.match(last().text, /Отметьте услуги/);
  assert.deepEqual(last().reply_markup.inline_keyboard.map(([b]) => b.text), ['Terapevt · 20 мин', 'Пломба · 40 мин']);
  await press('n:Plomba');
  assert.equal(last().reply_markup.inline_keyboard.at(-1)[0].text, 'Продолжить ➡️');
  await press('d:');
  await write({ contact: { user_id: 31, phone_number: '+998903339911' } });
  assert.match(last().text, /Номер талона: \d+\nВрач: Filial a\nУслуга: Пломба, 40 мин/);
  assert.equal(last().reply_markup.inline_keyboard[0][0].text, 'Отменить');
  // Ega bo'lsa ham telefon ruscha: xodim xabari o'zbekcha qoladi
  const t = (await ok('a', 'queue?branch=br_filial_a', { token: S.op })).tickets.find((x) => x.phone === '998903339911');
  sent.length = 0;
  await ok('a', 'next', { token: S.op, data: { ticket: t.id } });
  await until(() => sent.some((m) => m.chat_id === '31' && m.text?.includes('ваша очередь')));
  assert.match(sent.find((m) => m.chat_id === '31').text, /Ivan, ваша очередь! Талон \d+\. Проходите к врачу: Filial a\./);
  await write({ text: '/uz' });
  await press(`x:${t.id}`);
  assert.match(last().text, /Bu navbatni endi bekor qilib bo'lmaydi\./); // /uz dan keyin javob o'zbekcha
});

test('chaqiruv, eslatma va push faqat o\'z klinikasi ichida', async () => {
  const push = (x) => ok(x, `tickets/${S['t' + x].id}/push`, { headers: { 'x-key': S['t' + x].key }, data: { endpoint: `https://fcm.googleapis.com/fcm/send/${x}` } });
  await push('a');
  await push('b');
  assert.equal((await call('a', `tickets/${S.ta.id}/push`, { headers: { 'x-key': S.ta.key }, data: { endpoint: 'https://127.0.0.1/x' } })).status, 400);
  sent.length = 0;
  await ok('a', 'next', { token: S.a, data: { branch: 'br_chilonzor' } });
  await until(() => sent.some((m) => m.text?.includes('vaqtingiz yaqin')));
  assert.ok(sent.every((m) => m.bot === '111' || m.push.endsWith('/a')));
  assert.match(sent.find((m) => m.push).auth, /^vapid t=.+, k=.+/);
});

test('mini-ilova foydalanuvchisi faqat o\'z klinikasi tokeni bilan tasdiqlanadi', async () => {
  const data = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: 55 }) });
  const text = [...data].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  data.set('hash', createHmac('sha256', createHmac('sha256', 'WebAppData').update(TOKEN.a).digest()).update(text).digest('hex'));
  for (const [x, want] of [['a', '55'], ['b', null]]) {
    const t = await ok(x, 'tickets', { data: { branch_id: `br_filial_${x}`, service: 'Terapevt', name: 'Mini', phone: '905555555', init: data.toString() } });
    assert.equal((await DB.prepare('SELECT tg_id FROM tickets WHERE id = ?').bind(t.id).first()).tg_id, want);
  }
});

test('bir vaqtda kelgan so\'rovlar takror raqam bermaydi', async () => {
  const all = await Promise.all(Array.from({ length: 12 }, (_, i) => call('a', 'tickets', {
    data: { branch_id: 'br_filial_a', service: 'Terapevt', name: 'Poyga', phone: `9077777${String(i % 6).padStart(2, '0')}` },
  })));
  assert.equal(all.filter((r) => r.status === 200).length, 6);
  assert.equal(all.filter((r) => r.status === 409).length, 6);
});

// Har yozuv boshqa odamdan kelgandek: manzillar takrorlanmaydi
let people = 0;
const book = (x, data, ip = `10.0.${people >> 8}.${people++ & 255}`) => call(x, 'tickets', { headers: { 'cf-connecting-ip': ip }, data: { branch_id: 'br_chilonzor', service: 'Terapevt', name: 'Yozilgan', ...data } });
const slotsOf = async (x, branch = 'br_chilonzor') => (await ok(x, 'slots?branch=' + branch)).days;

test('vaqtga yozilish: bitta vaqtga bitta odam, klinikalar bir-biriga ta\'sir qilmaydi', async () => {
  const [first, next] = await slotsOf('a');
  assert.equal(next.name, 'Ertaga');
  assert.deepEqual([next.free[0], next.free.at(-1), next.free.length], ['09:00', '17:30', 18]);

  const race = await Promise.all(Array.from({ length: 6 }, (_, i) => book('a', { day: next.day, slot: '10:00', phone: `90666660${i}` })));
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409, 409, 409, 409, 409]);
  assert.ok(!(await slotsOf('a'))[1].free.includes('10:00'));
  assert.ok((await slotsOf('b'))[1].free.includes('10:00'));

  // Band, jadvalda yo'q, o'tgan yoki juda uzoq vaqt qabul qilinmaydi
  for (const bad of [{ slot: '10:00' }, { slot: '10:07' }, { slot: '18:00' }, { day: '2020-01-01', slot: '11:00' }, { day: '2099-01-01', slot: '11:00' }]) {
    assert.equal((await book('a', { day: next.day, phone: '906666700', ...bad })).status, 409, JSON.stringify(bad));
  }
  assert.equal((await book('a', { day: next.day, phone: '906666700' })).status, 400);

  const seen = (x) => call(x, `queue?branch=br_chilonzor&day=${next.day}`, { token: S[x] });
  assert.match((await seen('a')).text, /"slot":"10:00","due":false/);
  assert.equal((await seen('b')).body.tickets.length, 0);
  assert.ok(!(await call('a', `queue?branch=br_chilonzor&day=${first.day}`, { token: S.a })).text.includes('Yozilgan'));

  const won = race.find((r) => r.status === 200).body;
  const view = await ok('a', `tickets/${won.id}`, { headers: { 'x-key': won.key } });
  assert.match(view.when, /^\d+-[a-z]+, 10:00$/);
  assert.equal(view.ahead, null);
  assert.equal((await call('b', `queue/${won.id}`, { token: S.b, data: { status: 'cancelled' } })).status, 404);
  await ok('a', `queue/${won.id}`, { token: S.a, data: { status: 'cancelled' } });
  assert.ok((await slotsOf('a'))[1].free.includes('10:00'));
});

test('ish vaqtini faqat egasi o\'zgartiradi va bo\'sh vaqtlar shunga qarab chiqadi', async () => {
  const set = (token, data) => call('a', 'branches/br_tartib', { token, data: { open_from: '10:00', open_to: '11:00', slot_minutes: '30', ...data } });
  assert.equal((await ok('a', 'branches', { token: S.a, data: { name: 'Tartib' } })).id, 'br_tartib');
  assert.equal((await set(S.op)).status, 403);
  assert.equal((await set(S.a)).status, 200);
  for (const bad of [{ open_to: '09:00' }, { open_to: '25:00' }, { slot_minutes: '0' }, { slot_minutes: 'x' }]) assert.equal((await set(S.a, bad)).status, 400);
  const [, next] = await slotsOf('a', 'br_tartib');
  assert.deepEqual(next.free, ['10:00', '10:30']);
  const old = (await book('a', { branch_id: 'br_tartib', day: next.day, slot: '10:30', phone: '902222222' })).body;
  await set(S.a, { slot_minutes: '60' });
  assert.deepEqual((await slotsOf('a', 'br_tartib'))[1].free, []); // 10:00-11:00 eski yozuv ustiga tushadi
  await set(S.a);
  await ok('a', `tickets/${old.id}/cancel`, { headers: { 'x-key': old.key }, data: {} });

  // Doktor ismi va manzilini faqat ega o'zgartiradi; ish vaqti o'zgarmaydi
  const rename = (x, token, data) => call(x, 'branches/br_tartib', { token, data });
  assert.equal((await rename('a', S.op, { name: 'Doktor Begona' })).status, 403);
  assert.equal((await rename('b', S.b, { name: 'Doktor Begona' })).status, 404);
  assert.equal((await rename('a', S.a, { name: '' })).status, 400);
  assert.equal((await rename('a', S.a, { name: 'Doktor Aliyev Vali', address: 'Chilonzor 5' })).status, 200);
  const b = (await ok('a', 'owner', { token: S.a })).branches.find((x) => x.id === 'br_tartib');
  assert.deepEqual([b.name, b.address, b.open_from, b.open_to], ['Doktor Aliyev Vali', 'Chilonzor 5', '10:00', '11:00']);
  assert.ok(!JSON.stringify(await ok('a', 'owner', { token: S.a })).includes('Doktor Begona'));
});

test('dam olish kuni: jonli navbat ham, vaqt ham berilmaydi; avval yozilganlar egasiga chiqadi', async () => {
  const branch_id = 'br_tartib';
  const set = (days_off) => ok('a', 'branches/' + branch_id, { token: S.a, data: { open_from: '10:00', open_to: '11:00', slot_minutes: 30, days_off } });
  const info = async () => (await ok('a', 'info')).branches.find((b) => b.id === branch_id).closed;
  const [first, next] = await slotsOf('a', branch_id);
  const week = (d) => String(new Date(d.day).getUTCDay());
  const old = (await book('a', { branch_id, day: next.day, slot: '10:30', phone: '901111111' })).body;
  assert.equal(await info(), false);

  const { booked } = await set(week(first) + week(next) + 'x9');
  assert.deepEqual(booked.map((t) => t.phone), ['998901111111']);
  assert.equal(await info(), true);
  const days = await slotsOf('a', branch_id);
  assert.deepEqual(days.map((d) => d.closed), [true, true, false, false, false, false, false]);
  assert.deepEqual([days[1].free, days[2].free], [[], ['10:00', '10:30']]);
  assert.equal((await book('a', { branch_id, phone: '901111112' })).status, 409);
  assert.equal((await book('a', { branch_id, day: next.day, slot: '10:00', phone: '901111112' })).status, 409);
  assert.equal((await book('a', { phone: '901111113' })).status, 200); // boshqa filial ochiq

  assert.deepEqual((await set('')).booked, []);
  await ok('a', `tickets/${old.id}/cancel`, { headers: { 'x-key': old.key }, data: {} });
});

test('xizmatlar ro\'yxatdan tanlanadi: nom, vaqt va narx alohida keladi', async () => {
  const save = (services) => call('a', 'services', { token: S.a, data: { branch: 'br_tanlov', services } });
  await ok('a', 'branches', { token: S.a, data: { name: 'Tanlov', services: [{ name: "Ko'rik", minutes: 10, price: 0 }] } });
  const list = [{ name: 'Implant 2 40', minutes: 90, price: 1500000 }, { name: 'Plomba', minutes: 40 }];
  assert.deepEqual((await save(list)).body.services, list);
  for (const bad of [{ name: '', minutes: 10 }, { name: 'X', minutes: 'abc' }, { name: 'X', minutes: 999 }, { name: 'X', minutes: 10, price: 'ko\'p' }, { name: 'X', minutes: 10, price: -5 }]) assert.equal((await save([bad])).status, 400);
});

test('ish vaqti tugagach jonli navbat berilmaydi, boshqa kunga yozilsa bo\'ladi', async () => {
  assert.equal((await ok('a', 'branches', { token: S.a, data: { name: 'Kech' } })).id, 'br_kech');
  const row = async () => (await ok('a', 'info')).branches.find((b) => b.id === 'br_kech');
  const take = (phone, more) => book('a', { branch_id: 'br_kech', phone, ...more });
  assert.equal((await row()).over, false);
  assert.equal((await take('905551101')).status, 200);
  await DB.prepare("UPDATE branches SET open_from = '08:00', open_to = '10:00' WHERE id = 'br_kech'").run();
  assert.equal((await row()).over, true);
  const late = await take('905551102');
  assert.deepEqual([late.status, late.body.error.startsWith('Bugungi qabul tugadi')], [409, true]);
  const [today, next] = await slotsOf('a', 'br_kech');
  assert.deepEqual([today.over, today.free.length, next.over], [true, 0, false]);
  assert.equal((await take('905551102', { day: next.day, slot: next.free[0] })).status, 200);
});

test('chaqirish tartibi: vaqti kelgan yozilgan, jonli navbat; vaqti kelmagan faqat tanlab chaqiriladi', async () => {
  const branch_id = 'br_tartib';
  const [today, next] = await slotsOf('a', branch_id);
  const walk = [];
  for (const phone of ['904444401', '904444402']) walk.push((await book('a', { branch_id, phone })).body);
  // Ertangi ikki yozuv bugunga ko'chiriladi: biri vaqti kelgan, biri hali kelmagan
  const booked = [];
  for (const [slot, now, n] of [['10:00', '00:00', 101], ['10:30', '24:00', 102]]) {
    const t = (await book('a', { branch_id, day: next.day, slot, phone: `904444${n}` })).body;
    await DB.prepare('UPDATE tickets SET day = ?, slot = ?, number = ? WHERE id = ?').bind(today.day, now, n, t.id).run();
    booked.push(t);
  }
  const screen = await ok('a', 'screen?branch=' + branch_id);
  assert.deepEqual([screen.next.map((t) => t.number), screen.waiting], [[101, 1, 2], 3]);
  const ahead = async (t) => (await ok('a', `tickets/${t.id}`, { headers: { 'x-key': t.key } })).ahead;
  assert.deepEqual([await ahead(booked[0]), await ahead(walk[0]), await ahead(walk[1]), await ahead(booked[1])], [0, 1, 2, null]);

  const next1 = (data) => call('a', 'next', { token: S.a, data: { branch: branch_id, ...data } });
  // Doktor jonli navbatdagi odamni ham navbatsiz chaqira oladi
  assert.equal((await next1({ ticket: walk[1].id })).body.number, 2);
  for (const n of [101, 1]) assert.equal((await next1()).body.number, n);
  assert.equal((await next1()).status, 404);
  assert.equal((await call('b', 'next', { token: S.b, data: { branch: branch_id, ticket: booked[1].id } })).status, 404);
  assert.equal((await next1({ ticket: booked[1].id })).body.number, 102);
});

test("kechikaman: navbat keyingisiga o'tadi, kechikkan oxirga emas navbat boshiga turadi", async () => {
  const branch_id = 'br_tartib';
  const tk = [];
  for (const phone of ['904445501', '904445502', '904445503']) tk.push((await book('a', { branch_id, phone })).body);
  const view = (t) => ok('a', `tickets/${t.id}`, { headers: { 'x-key': t.key } });
  const late = (x, t) => call(x, `tickets/${t.id}/late`, { headers: { 'x-key': t.key }, data: {} });
  const next1 = () => ok('a', 'next', { token: S.a, data: { branch: branch_id } });
  const num = async (t) => (await view(t)).number;
  assert.equal((await next1()).number, await num(tk[0]));
  const w = await view(tk[2]);
  assert.deepEqual([w.minutes, w.ahead, w.wait], [w.minutes, 1, (await view(tk[1])).minutes]);
  const v = await view(tk[0]);
  assert.equal(v.status, 'called');
  assert.ok(v.doctor.length > 0);
  // Chaqirilmagan mijoz va boshqa klinika manzili kechikaman deya olmaydi
  assert.equal((await late('a', tk[1])).status, 409);
  assert.equal((await late('b', tk[0])).status, 404);
  assert.equal((await late('a', tk[0])).status, 200);
  // Navbat keyingisiga avtomatik o'tdi; kechikkan navbat boshida turibdi
  assert.equal((await view(tk[1])).status, 'called');
  const me = await view(tk[0]);
  assert.deepEqual([me.status, me.late, me.ahead, me.doctor], ['waiting', true, 0, '']);
  assert.equal((await ok('a', 'queue?branch=' + branch_id, { token: S.a })).tickets.find((t) => t.id === tk[0].id).late, true);
  assert.equal((await ok('a', 'screen?branch=' + branch_id)).next[0].number, me.number);
  // Doktor keyingi marta bossa, avval kechikkan chaqiriladi; u yana kechiksa, navbat yana keyingisiga o'tadi
  assert.equal((await next1()).number, me.number);
  assert.equal((await late('a', tk[0])).status, 200);
  assert.equal((await view(tk[2])).status, 'called');
  assert.equal((await view(tk[0])).ahead, 0);
});

test('qisqa ish oldinroq chaqiriladi, lekin uzoq ishga ertaroq kelgan odam orqada qolib ketmaydi', async () => {
  const settings = (services) => call('a', 'settings', { token: S.a, data: { name: 'Klinika A', services } });
  assert.equal((await settings(['Uzoq 500'])).status, 400);
  assert.equal((await settings(['Terapevt', 'Korik - 10 daqiqa', 'Implant 60'])).status, 200);
  assert.deepEqual((await ok('a', 'info')).services, [{ name: 'Terapevt', minutes: 20 }, { name: 'Korik', minutes: 10 }, { name: 'Implant', minutes: 60 }]);

  const branch_id = (await ok('a', 'branches', { token: S.a, data: { name: 'Tezkor' } })).id;
  const order = async () => (await ok('a', 'screen?branch=' + branch_id)).next.map((t) => t.number);
  const come = async (service, phone) => (await book('a', { branch_id, service, phone })).body.id;
  const long = await come('Implant', '908888801');
  await come('Terapevt', '908888802');
  await come('Korik', '908888803');
  assert.deepEqual(await order(), [3, 2, 1]);
  // Implantga kelgan odam 2 soat oldin kelgan bo'lsa, yangi kelganlar undan o'ta olmaydi
  await DB.prepare('UPDATE tickets SET created_at = created_at - 7200000 WHERE id = ?').bind(long).run();
  assert.deepEqual(await order(), [1, 3, 2]);

  // Operator xizmatni to'g'rilasa o'rin ham o'zgaradi; begona klinika, boshqa filial operatori va noma'lum xizmat o'tmaydi
  const last = (await ok('a', 'queue?branch=' + branch_id, { token: S.a })).tickets.find((t) => t.number === 3).id;
  const change = (x, token, service) => call(x, 'queue/' + last, { token, data: { service } });
  assert.equal((await change('b', S.b, 'Terapevt')).status, 404);
  assert.equal((await change('a', S.op, 'Implant')).status, 404);
  assert.equal((await change('a', S.a, 'Yo\'q xizmat')).status, 400);
  assert.equal((await change('a', S.a, 'Implant')).status, 200);
  assert.deepEqual(await order(), [1, 2, 3]);
  await ok('a', 'next', { token: S.a, data: { branch: branch_id, ticket: last } });
  assert.equal((await change('a', S.a, 'Terapevt')).status, 200); // chaqirilganidan keyin ham
  await ok('a', 'queue/' + last, { token: S.a, data: { status: 'done' } });
  assert.equal((await change('a', S.a, 'Implant')).status, 409);

  // 60 daqiqalik ish ikkita 30 daqiqalik vaqtni band qiladi
  const free = async (service) => (await ok('a', `slots?branch=${branch_id}&service=${encodeURIComponent(service)}`)).days[1];
  const day = (await free('Implant')).day;
  assert.equal((await book('a', { branch_id, service: 'Implant', day, slot: '17:30', phone: '908888804' })).status, 409);
  assert.equal((await book('a', { branch_id, service: 'Implant', day, slot: '10:00', phone: '908888804' })).status, 200);
  assert.deepEqual((await free('Terapevt')).free.slice(0, 4), ['09:00', '09:30', '11:00', '11:30']);
  assert.deepEqual((await free('Implant')).free.slice(0, 3), ['09:00', '11:00', '11:30']);
});

test("bir nechta xizmat: vaqt va narx qo'shiladi, noma'lum nom o'tmaydi", async () => {
  const { id } = await ok('a', 'branches', { token: S.a, data: { name: 'Kop', services: ['Plomba 40 120000', 'Tozalash 30 80000', "Ko'rik 10"] } });
  const take = (service, phone, extra) => book('a', { branch_id: id, service, phone, ...extra });
  assert.equal((await take('Plomba + Yoq', '907000001')).status, 400);
  assert.equal((await take('', '907000001')).status, 400);
  const t = (await take('Tozalash + Plomba + Plomba', '907000002')).body;
  const view = await ok('a', `tickets/${t.id}`, { headers: { 'x-key': t.key } });
  const row = (await ok('a', `queue?branch=${id}`, { token: S.a })).tickets.find((x) => x.id === t.id);
  assert.deepEqual([row.service, row.minutes], ['Plomba + Tozalash', 70]);
  assert.equal(view.price, 200000);
  // Uzun tanlov uchun ish oxiridagi vaqtlar chiqmaydi
  const free = async (service) => (await ok('a', `slots?branch=${id}&service=${encodeURIComponent(service)}`)).days[1].free;
  assert.ok((await free('Plomba + Tozalash')).length < (await free("Ko'rik")).length);
});

test('oson PIN qabul qilinmaydi', async () => {
  for (const pin of ['1234567', '12345678', '87654321', '11111111', '12341234', '11223344', '10101010']) {
    assert.equal((await call('a', 'staff', { token: S.a, data: { name: 'Oson', role: 'owner', pin } })).status, 400, pin);
  }
});

test('bitta odam hamma bo\'sh vaqtni soxta yozuvlar bilan band qila olmaydi', async () => {
  const free = (await slotsOf('b', 'br_filial_b')).flatMap((x) => x.free.map((slot) => ({ day: x.day, slot }))).slice(0, 17);
  const results = [];
  for (const [i, x] of free.slice(0, 16).entries()) results.push((await book('b', { branch_id: 'br_filial_b', ...x, phone: String(907000000 + i) }, '9.9.9.9')).status);
  assert.deepEqual(results, [...Array(15).fill(200), 429]);
  assert.equal((await book('b', { branch_id: 'br_filial_b', ...free[16], phone: '907000099' })).status, 200); // boshqa odam yozila oladi
});

test('ega va operator yozishmasini faqat o\'sha ikki kishi o\'qiydi', async () => {
  const secret = 'Pulni bugun to\'la';
  for (const [key, role, pin] of [['op2', 'operator', '83516079'], ['own2', 'owner', '94627180']]) {
    await ok('a', 'staff', { token: S.a, data: { name: key, role, branch_id: 'br_filial_a', pin } });
    S[key] = (await ok('a', 'login', { data: { pin } })).token;
  }
  const peer = async (token, name) => (await ok('a', 'chats', { token })).people.find((p) => p.name === name);
  const op = await peer(S.a, 'Operator');
  const owner = await peer(S.op, 'Egasi');
  await DB.prepare('UPDATE staff SET tg_id = ? WHERE id = ?').bind('555', op.id).run();
  sent.length = 0;
  await ok('a', 'chats/' + op.id, { token: S.a, data: { text: secret } });
  await until(() => sent.some((m) => m.chat_id === '555'));
  assert.ok(!JSON.stringify(sent).includes('Pulni')); // Telegramga matn ketmaydi

  // Olgan odam: bitta yangi xabar, o'qigach belgi o'chadi, javob egaga boradi
  assert.equal((await peer(S.op, 'Egasi')).unread, 1);
  assert.equal((await ok('a', 'queue', { token: S.op })).unread, 1);
  assert.deepEqual((await ok('a', 'chats/' + owner.id, { token: S.op })).messages.map((m) => [m.text, m.mine]), [[secret, false]]);
  assert.equal((await peer(S.op, 'Egasi')).unread, 0);
  await ok('a', 'chats/' + owner.id, { token: S.op, data: { text: 'Pulni to\'ladim' } });
  assert.equal((await ok('a', 'chats/' + op.id, { token: S.a })).messages.length, 2);

  // Boshqa operator, boshqa ega, boshqa klinika, super admin va mijoz
  assert.deepEqual((await ok('a', 'chats/' + owner.id, { token: S.op2 })).messages, []);
  assert.equal((await call('a', 'chats/' + op.id, { token: S.op2 })).status, 404);
  assert.deepEqual((await ok('a', 'chats/' + op.id, { token: S.own2 })).messages, []);
  assert.equal((await call('a', 'chats/' + owner.id, { token: S.own2 })).status, 404);
  assert.equal((await call('b', 'chats/' + op.id, { token: S.b })).status, 404);
  for (const token of [S.b, S.super, undefined]) assert.equal((await call('a', 'chats/' + op.id, { token })).status, 401);
  for (const token of [S.a, S.op, S.op2, S.own2]) {
    for (const path of ['info', 'me', 'owner', 'chats', 'queue?branch=br_filial_a', 'export?kind=tickets', 'export?kind=receipts']) {
      assert.ok(!(await call('a', path, { token })).text.includes('Pulni'), path);
    }
  }
  // Xodim o'chirilsa yozishmasi ham o'chadi
  await ok('a', 'staff/' + op.id, { token: S.a, method: 'DELETE' });
  assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM chats').first()).n, 0);
});

test('yozilgan mijozga vaqtidan oldin bitta eslatma boradi', async (t) => {
  const clock = new Date(Date.now() + 5 * 3600000 + 5 * 60000).toISOString();
  const [today, next] = await slotsOf('a', 'br_tartib');
  if (clock.slice(0, 10) !== today.day) return t.skip('yarim tunga yaqin');
  const b = (await book('a', { branch_id: 'br_tartib', day: next.day, slot: '10:00', phone: '903333333' })).body;
  await DB.prepare('UPDATE tickets SET day = ?, slot = ?, number = 500, tg_id = ? WHERE id = ?').bind(today.day, clock.slice(11, 16), '77', b.id).run();
  sent.length = 0;
  const worker = await mf.getWorker();
  for (let i = 0; i < 2; i++) await worker.scheduled({ cron: '* * * * *' });
  const mine = sent.filter((m) => m.chat_id === '77');
  assert.equal(mine.length, 1);
  assert.equal(mine[0].bot, '111');
  assert.match(mine[0].text, new RegExp(`soat ${clock.slice(11, 16)} ga yozilgansiz`));
});

test('to\'lov eslatmasi o\'z botidan ketadi; A boti ishlamasa ham B davom etadi', async () => {
  await DB.prepare('UPDATE staff SET tg_id = ? WHERE role = ?').bind('900', 'owner').run();
  await DB.prepare('UPDATE tenants SET paid_until = ?').bind('2020-01-01').run();
  await DB.prepare('UPDATE tenants SET tg_bot_token = ? WHERE slug = ?').bind('buzilgan.token', 'a').run();
  sent.length = 0;
  const worker = await mf.getWorker();
  await worker.scheduled({ cron: '* * * * *' });
  await worker.scheduled({ cron: '* * * * *' });
  const hour = new Date(Date.now() + 5 * 3600000).getUTCHours();
  const reminders = sent.filter((m) => m.text?.includes('muddati'));
  assert.ok(sent.every((m) => m.bot === '222' && m.text.startsWith('Klinika B')));
  if (hour >= 9) assert.equal(reminders.length, 1); // ikki ishga tushishda bitta eslatma
  const { results } = await DB.prepare('SELECT cron_at FROM tenants').all();
  assert.ok(results.every((t) => t.cron_at > 0));
});

test('oylik to\'lov vaqti o\'tsa operatorga soatiga bitta xabar boradi, to\'langach to\'xtaydi', async (t) => {
  const now = new Date(Date.now() + 5 * 3600000).toISOString().slice(11, 16);
  if (now >= '23:58') return t.skip('yarim tunga yaqin');
  const branch = (await ok('b', 'owner', { token: S.b })).branches[0].id;
  await DB.prepare('UPDATE branches SET open_from = ?, open_to = ?, days_off = ? WHERE id = ?').bind('00:00', '23:59', '', branch).run();
  await ok('b', 'staff', { token: S.b, data: { name: 'B operatori', role: 'operator', branch_id: branch, pin: '83620475' } });
  await DB.prepare('UPDATE staff SET tg_id = ? WHERE name = ?').bind('555', 'B operatori').run();
  await ok('b', 'fee', { token: S.b, data: { card: '9860 1111 2222 3333', holder: 'B egasi', amount: '250000' } });
  await ok('b', 'fee/' + branch, { token: S.b, data: { paid_until: '2020-01-01' } });
  sent.length = 0;
  const worker = await mf.getWorker();
  for (let i = 0; i < 3; i++) await worker.scheduled({ cron: '* * * * *' });
  const mine = sent.filter((m) => m.chat_id === '555');
  assert.equal(mine.length, 1); // bir soatda bitta
  assert.equal(mine[0].bot, '222');
  assert.match(mine[0].text, /Oylik to'lov vaqti keldi[\s\S]*9860 1111 2222 3333/);
  // To'langach xabar to'xtaydi, sayt esa ishlayveradi
  await DB.prepare('DELETE FROM messages WHERE kind = ?').bind('oylik').run();
  await ok('b', 'fee/' + branch, { token: S.b, data: { paid_until: '2099-01-01' } });
  sent.length = 0;
  await worker.scheduled({ cron: '* * * * *' });
  assert.equal(sent.filter((m) => m.chat_id === '555').length, 0);
  assert.equal((await call('b', 'info')).status, 200);
});

test('narx, baho, keyingi qabul, bemor kartasi va hisobot faqat o\'z joyida ishlaydi', async () => {
  assert.equal((await ok('a', 'branches', { token: S.a, data: { name: 'Narx', services: ['Plomba 40 120000', "Ko'rik 10"] } })).id, 'br_narx');
  const branch_id = 'br_narx';
  const phone = '904446601';
  const t = (await book('a', { branch_id, service: 'Plomba', phone })).body;
  const view = () => ok('a', `tickets/${t.id}`, { headers: { 'x-key': t.key } });
  assert.deepEqual([(await view()).minutes, (await view()).price], [40, 120000]);
  // Baho faqat qabuldan keyin
  const rate = (x, stars) => call(x, `tickets/${t.id}/rate`, { headers: { 'x-key': t.key }, data: { stars } });
  assert.equal((await rate('a', 5)).status, 409);
  await ok('a', 'next', { token: S.a, data: { branch: branch_id } });
  await ok('a', `queue/${t.id}`, { token: S.a, data: { status: 'done', amount: '120000' } });
  assert.equal((await rate('b', 5)).status, 404);
  assert.equal((await rate('a', 6)).status, 400);
  assert.equal((await rate('a', 5)).status, 200);
  assert.equal((await rate('a', 4)).status, 409);
  assert.equal((await view()).rated, 5);

  // Keyingi qabul: boshqa doktor operatori yoza olmaydi, ega yozadi, mijoz chiptasida ko'rinadi
  await ok('a', 'staff', { token: S.a, data: { name: 'Chilonzor doktori', role: 'operator', branch_id: 'br_chilonzor', pin: '73915284' } });
  const op = (await ok('a', 'login', { data: { pin: '73915284' } })).token;
  const [, next] = await slotsOf('a', branch_id);
  const visit = { visit: 1, service: "Ko'rik", day: next.day, slot: next.free[0] };
  assert.equal((await call('a', `queue/${t.id}`, { token: op, data: visit })).status, 404);
  assert.equal((await call('b', `queue/${t.id}`, { token: S.b, data: visit })).status, 404);
  assert.ok((await ok('a', `queue/${t.id}`, { token: S.a, data: visit })).when.includes(next.free[0]));
  assert.ok((await view()).next_visit.when.includes(next.free[0]));

  // Bemor kartasi: tashriflar va izoh; boshqa doktor operatori va boshqa klinika ko'rmaydi
  const card = `card?branch=${branch_id}&phone=${phone}`;
  await ok('a', 'card', { token: S.a, data: { branch: branch_id, phone, text: '36-tishga plomba' } });
  const c = await ok('a', card, { token: S.a });
  assert.deepEqual([c.visits.length, c.notes[0].text, c.visits.some((v) => v.amount === 120000)], [2, '36-tishga plomba', true]);
  assert.deepEqual(await ok('a', card, { token: op }), { visits: [], notes: [], debts: [] }); // operator faqat o'z doktorinikini ko'radi
  assert.equal((await call('b', card, { token: S.b })).status, 404);
  assert.equal((await call('a', 'card', { token: S.a, data: { branch: branch_id, phone, text: '' } })).status, 400);

  // Hisobot va baho faqat egaga
  const r = (await ok('a', 'report?days=30', { token: S.a })).rows.find((x) => x.name === 'Narx');
  assert.deepEqual([r.done, r.sum, r.rating.avg], [1, 120000, 5]);
  assert.equal((await call('a', 'report?days=7', { token: op })).status, 403);
  assert.ok(!(await ok('b', 'report?days=7', { token: S.b })).rows.some((x) => x.name === 'Narx'));
  assert.equal((await ok('a', 'owner', { token: S.a })).branches.find((b) => b.id === branch_id).rating.avg, 5);
});


test('takroriy qabul va qarz: bir necha kunga yoziladi, qarz eslatiladi, faqat o\'z klinikasida yopiladi', async () => {
  const phone = '904446603';
  const t = (await book('b', { phone })).body;
  await DB.prepare('UPDATE tickets SET tg_id = ? WHERE id = ?').bind('778', t.id).run();
  await ok('b', 'next', { token: S.b, data: { branch: 'br_chilonzor', ticket: t.id } });
  assert.equal((await call('b', `queue/${t.id}`, { token: S.b, data: { status: 'done', debt: 'ellik' } })).status, 400);
  await ok('b', `queue/${t.id}`, { token: S.b, data: { status: 'done', amount: '100000', debt: '50000' } });

  // 3 marta, har 7 kunda, bir xil soatga
  const [, next] = (await ok('b', 'slots?branch=br_chilonzor&service=Terapevt')).days;
  const r = await ok('b', `queue/${t.id}`, { token: S.b, data: { visit: 1, day: next.day, slot: next.free[0], times: 3, every: 7 } });
  assert.deepEqual([r.when.split('; ').length, r.missed.length], [3, 0]);
  const { results: far } = await DB.prepare('SELECT day, slot FROM tickets WHERE phone LIKE ? AND status = ? ORDER BY day').bind('%' + phone, 'waiting').all();
  assert.deepEqual(far.map((x) => (Date.parse(x.day) - Date.parse(next.day)) / 86400000), [0, 7, 14]);
  assert.ok(far.every((x) => x.slot === next.free[0]));
  // Shu vaqtlar endi band: ikkinchi marta yozilsa birinchisi rad etiladi
  assert.equal((await call('b', `queue/${t.id}`, { token: S.b, data: { visit: 1, day: next.day, slot: next.free[0], times: 2 } })).status, 409);
  await until(() => sent.some((m) => m.chat_id === '778' && m.text.includes('Keyingi qabullaringiz (3 ta)')));

  // Qarz: navbatda va kartada ko'rinadi, boshqa klinika yopa olmaydi
  const card = `card?branch=br_chilonzor&phone=${phone}`;
  const [debt] = (await ok('b', card, { token: S.b })).debts;
  assert.equal(debt.amount, 50000);
  assert.equal((await ok('b', `queue?branch=br_chilonzor&day=${next.day}`, { token: S.b })).tickets.find((x) => x.phone.endsWith(phone)).debt, 50000);
  assert.equal((await call('a', `debts/${debt.id}`, { token: S.a, data: {} })).status, 404);

  // 3 kundan keyin Telegramda eslatma, bir kunda bitta
  await DB.prepare('UPDATE debts SET created_at = ? WHERE phone LIKE ?').bind(Date.now() - 3 * 86400000 - 60000, '%' + phone).run();
  sent.length = 0;
  const worker = await mf.getWorker();
  for (let i = 0; i < 4; i++) await worker.scheduled({ cron: '* * * * *' });
  const told = sent.filter((m) => m.chat_id === '778' && m.text.includes('qarzingiz qolgan'));
  assert.equal(told.length, 1);
  assert.match(told[0].text, /Chilonzorda 50\s000 so'm qarzingiz qolgan/);

  // To'langach yopiladi va kassaga tushadi, ikkinchi marta yopilmaydi
  await ok('b', `debts/${debt.id}`, { token: S.b, data: { method: 'karta' } });
  assert.equal((await call('b', `debts/${debt.id}`, { token: S.b, data: {} })).status, 404);
  assert.deepEqual((await ok('b', card, { token: S.b })).debts, []);
  const { results: paid } = await DB.prepare('SELECT amount, method FROM receipts WHERE ticket_id = ?').bind(`qarz-${debt.id}`).all();
  assert.deepEqual(paid, [{ amount: 50000, method: 'karta' }]);
});

test('reklama sahifasi: faqat ega yozadi, hammaga ko\'rinadi, boshqa klinikaga o\'tmaydi', async () => {
  assert.equal((await call('a', 'promo', { token: S.a, data: { price: '300 000', contact: 'abc' } })).status, 400);
  await ok('a', 'promo', { token: S.a, data: { price: '300 000', contact: '@navbat_uz' } });
  assert.deepEqual((await ok('a', 'info')).promo, { price: 300000, contact: '@navbat_uz' });
  assert.deepEqual((await ok('b', 'info')).promo, {});
  await ok('a', 'staff', { token: S.a, data: { name: 'Reklama operatori', role: 'operator', branch_id: 'br_chilonzor', pin: '61938274' } });
  const op = (await ok('a', 'login', { data: { pin: '61938274' } })).token;
  assert.equal((await call('a', 'promo', { token: op, data: { price: '1', contact: '@boshqa_odam' } })).status, 403);
});

test('bloklangan klinika yopiladi, qo\'shnisi ishlayveradi', async () => {
  await ok('admin', 'tenants/t_first/status', { token: S.super, data: { status: 'blocked' } });
  assert.equal((await call('a', 'me', { token: S.a })).status, 403);
  assert.equal((await ok('a', 'info')).mode, 'blocked');
  assert.equal((await call('b', 'me', { token: S.b })).status, 200);
  assert.equal((await ok('yoq', 'info')).mode, 'landing');
});

test('PIN terish urinishlari cheklanadi', async () => {
  let last;
  for (let i = 0; i < 25; i++) last = await call('b', 'login', { data: { pin: '000000' } });
  assert.equal(last.status, 429);
});
