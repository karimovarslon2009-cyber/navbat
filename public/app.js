// Barcha ekranlar: mijoz, jonli ekran, operator, egasi, super admin
import qrcode from 'qrcode-generator';
import { calledRu, translatePage } from './ru.js';
import { combine, SEP } from '../worker/services.js';

const app = document.getElementById('app');
// Til: faqat mijoz sahifasi va jonli ekran ruscha bo'ladi, doktor va ega oynalari doim o'zbekcha
const isRu = () => localStorage.getItem('lang') === '"ru"' && !/^#(operator|egasi|doktorlar)/.test(location.hash);
translatePage(document.body, isRu);
const tgData = new URLSearchParams(location.hash.slice(1)).get('tgWebAppData') || '';
const store = {
  get: (k) => JSON.parse(localStorage.getItem(k) || 'null'),
  set: (k, v) => (v ? localStorage.setItem(k, JSON.stringify(v)) : localStorage.removeItem(k)),
};
let info;
// Xizmatlar har filialda alohida; filialda yo'q bo'lsa klinikaning umumiy ro'yxati
const svcOf = (b) => b?.services || info?.services || [];
// Tish doktorlari ko'p qiladigan ishlar va odatdagi vaqti: doktor shu ro'yxatdan tanlaydi
const DENTAL = [["Ko'rik", 10], ['Plomba', 40], ['Tish olish', 30], ['Aql tishini olish', 60], ['Kanal davolash', 60], ['Tish tozalash', 30], ['Tish oqartirish', 60],
  ['Milk davolash', 30], ['Bolalar tishini davolash', 30], ["Karonka qo'yish", 45], ['Protez', 60], ["Breket qo'yish", 60], ["Implant qo'yish", 90], ['Rentgen', 10]].map(([name, minutes]) => ({ name, minutes }));
// Xizmat: "Tish olish, 45 daq, 150 000 so'm" (narx yozilmagan bo'lsa chiqmaydi)
const svcOne = (s, unit = 'daq') => [s.name, `${s.minutes} ${unit}`, s.price && money(s.price)].filter(Boolean).join(', ');
const svcText = (list) => list.map((s) => svcOne(s)).join(' · ');
const priceOf = (list, name) => combine(list, name)?.price || 0;

// ---------- Yordamchilar ----------
// Matn har doim matn sifatida qo'yiladi: mijoz yozgan ism sahifa kodini buza olmaydi
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter((x) => x != null && x !== false));
  return el;
}

async function api(path, data, { method, headers } = {}) {
  let res;
  try {
    res = await fetch('/api/' + path, {
      method: method || (data ? 'POST' : 'GET'),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${store.get('token') || ''}`, ...headers },
      body: data && JSON.stringify(data),
    });
  } catch {
    throw new Error('Internet aloqasi yo\'q. Ulanishni tekshirib, qayta urinib ko\'ring.');
  }
  if (path.startsWith('export') && res.ok) return res.blob();
  const out = await res.json();
  if (!res.ok) throw Object.assign(new Error(out.error), { status: res.status });
  return out;
}

const money = (n) => `${Number(n).toLocaleString('ru-RU')} so'm`;
const cardText = (card) => (card || '').replace(/(\d{4})(?=\d)/g, '$1 ');
const dayNow = () => new Date().toLocaleDateString('sv-SE'); // 2026-12-08
// n oy keyin shu kuni: muddat hali tugamagan bo'lsa undan, tugagan bo'lsa bugundan hisoblanadi
// unit: 'd' kun, 'w' hafta, 'm' oy
const addMonths = (until, n = 1, unit = 'm') => {
  const d = new Date(`${until && until > dayNow() ? until : dayNow()}T12:00:00`);
  if (unit === 'm') d.setMonth(d.getMonth() + n);
  else d.setDate(d.getDate() + n * (unit === 'w' ? 7 : 1));
  return d.toLocaleDateString('sv-SE');
};

// Tugma bosilganda kutish holati va xato matni
function button(label, onClick, cls = 'btn ghost') {
  const btn = h('button', { type: 'button', class: cls, onclick: async () => {
    btn.disabled = true;
    try {
      await onClick();
    } catch (e) {
      if (!expired(e)) toast(e.message);
    }
    btn.disabled = false;
  } }, label);
  return btn;
}

function toast(text) {
  document.querySelector('.toast')?.remove();
  const el = h('p', { class: 'toast show', role: 'status' }, text);
  (document.querySelector('dialog[open]') || document.body).append(el);
  setTimeout(() => el.remove(), 5000);
}

function field(f) {
  if (f instanceof Node) return f;
  const id = 'f_' + f.name;
  const common = { id, name: f.name, placeholder: f.placeholder, required: f.required !== false, 'aria-describedby': f.hint && id + '_h' };
  let input;
  if (f.type === 'select') input = h('select', common, f.options.map((o) => h('option', { value: o.value, selected: o.value === f.value }, o.label)));
  else if (f.type === 'multi') {
    // Bir nechta xizmatni belgilash
    const chosen = String(f.value || '').split(SEP);
    return h('div', { class: 'field' }, h('span', {}, f.label), h('div', { class: 'chip-row', role: 'group', 'aria-label': f.label, ...(f.onchange && { onchange: (e) => f.onchange(new FormData(e.target.form).getAll(f.name).join(SEP)) }) },
      f.options.map((o) => h('label', { class: 'chip' }, h('input', { type: 'checkbox', name: f.name, value: o.value, checked: chosen.includes(o.value) }), o.label))));
  } else if (f.type === 'lines') input = h('textarea', { ...common, rows: 4 }, (f.value || []).join('\n'));
  else {
    input = h('input', {
      ...common, type: f.type || 'text', value: f.value, inputmode: f.inputmode, autocomplete: f.autocomplete || 'off',
      maxlength: f.max, placeholder: f.placeholder,
    });
  }
  return h('label', { class: 'field', for: id }, h('span', {}, f.label), input, f.hint && h('small', { id: id + '_h' }, f.hint));
}

// Xizmatlarni tanlash: keraklisi bosiladi, vaqti va narxi shu yerning o'zida chiqadi
function servicePicker(current, need) {
  const rows = [];
  const total = h('p', { class: 'sv-total', role: 'status' });
  const recount = () => { const n = rows.filter((r) => r.on.checked).length; total.textContent = n ? `${n} ta xizmat tanlandi` : 'Hali xizmat tanlanmadi'; };
  const list = h('div', { class: 'svc-grid', role: 'group', 'aria-label': 'Xizmatlar' });
  const add = (s, checked) => {
    const times = [...new Set([5, 10, 15, 20, 30, 40, 45, 60, 90, 120, 150, 180, s.minutes])].sort((a, b) => a - b);
    const on = h('input', { type: 'checkbox', checked, onchange: () => { more.hidden = !on.checked; recount(); } });
    const minutes = h('select', {}, times.map((n) => h('option', { value: n, selected: n === s.minutes }, `${n} daqiqa`)));
    const spaced = (v) => v.replace(/\D/g, '').slice(0, 9).replace(/\B(?=(\d{3})+$)/g, ' ');
    const price = h('input', { inputmode: 'numeric', autocomplete: 'off', placeholder: 'ixtiyoriy', value: spaced(String(s.price || '')), oninput: () => { price.value = spaced(price.value); } });
    const more = h('div', { class: 'sv-more', hidden: !checked },
      h('label', { class: 'field' }, h('span', {}, 'Qancha vaqt ketadi'), minutes), h('label', { class: 'field' }, h('span', {}, "Narxi, so'm"), price));
    const el = h('div', { class: 'sv-item' }, h('label', { class: 'svc-card' }, on, h('span', { class: 'svc-body' }, h('b', {}, s.name)), h('span', { class: 'svc-box', 'aria-hidden': 'true' })), more);
    const row = { name: s.name, on, minutes, price, el };
    rows.push(row);
    list.append(el);
    return row;
  };
  for (const s of current) add(s, true);
  for (const s of DENTAL) if (!current.some((c) => c.name === s.name)) add(s, false);
  const own = h('input', { placeholder: "Ro'yxatda yo'q xizmat nomi", 'aria-label': "Ro'yxatda yo'q xizmat nomi", maxlength: 50, autocomplete: 'off', onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); addOwn(); } } });
  const addOwn = () => {
    const name = own.value.trim();
    if (!name) return own.focus();
    const row = rows.find((r) => r.name.toLowerCase() === name.toLowerCase()) || add({ name, minutes: 30 }, false);
    if (!row.on.checked) row.on.click();
    own.value = '';
    row.el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  recount();
  const el = h('div', { class: 'sv' }, total, list, h('div', { class: 'sv-own field' }, own, h('button', { type: 'button', class: 'btn ghost', onclick: addOwn }, "Qo'shish")));
  el.read = () => {
    // Nomi yozilib "Qo'shish" bosilmay qolgan bo'lsa ham yo'qolmasin
    if (own.value.trim()) addOwn();
    const services = rows.filter((r) => r.on.checked).map((r) => {
      const price = Number(r.price.value.replace(/\D/g, ''));
      if (price && price < 1000) {
        r.price.focus();
        throw new Error(`${r.name}: narxni to'liq yozing, masalan 150 000.`);
      }
      return { name: r.name, minutes: Number(r.minutes.value), price };
    });
    if (need && !services.length) throw new Error('Kamida bitta xizmatni tanlang.');
    return { services };
  };
  return el;
}
const SVC_SUB = "Qiladigan ishlaringizni bosing. Vaqti tayyor turadi, narxini xohlasangiz yozasiz.";
// Telefonda butun ekranni egallaydigan oyna
const askWide = (...args) => { const el = ask(...args); el.classList.add('sheet'); return el; };

function form(fields, label, onSubmit, extra) {
  const error = h('p', { class: 'form-error', role: 'alert' });
  const btn = h('button', { class: 'btn primary' }, label);
  return h('form', { oninput: () => { error.textContent = ''; }, onsubmit: async (e) => {
    e.preventDefault();
    error.textContent = '';
    btn.disabled = true;
    const data = Object.fromEntries(new FormData(e.target));
    for (const f of fields) {
      if (f.type === 'lines') data[f.name] = data[f.name].split('\n').map((s) => s.trim()).filter(Boolean);
      if (f.type === 'multi') data[f.name] = new FormData(e.target).getAll(f.name).join(SEP);
    }
    try {
      for (const f of fields) if (f.read) Object.assign(data, f.read());
      await onSubmit(data);
    } catch (err) {
      if (!expired(err)) error.textContent = err.message;
    }
    btn.disabled = false;
  } }, fields.map(field), error, h('div', { class: 'modal-actions' }, extra, btn));
}

function dialog(title, ...body) {
  const el = h('dialog', { class: 'modal', 'aria-label': title, onclose: () => { document.body.append(...el.querySelectorAll('.toast')); el.remove(); } }, h('h3', {}, title), ...body);
  document.body.append(el);
  el.showModal();
  return el;
}

const closer = (get, label = 'Yopish') => h('button', { type: 'button', class: 'btn ghost', onclick: () => get().close() }, label);

function ask(title, fields, label, onSubmit, text) {
  const el = dialog(title, text && h('p', { class: 'modal-sub' }, text), form(fields, label, async (data) => {
    await onSubmit(data);
    el.close();
  }, closer(() => el)));
  return el;
}

// Faqat ochiq ekran yangilanadi; sahifa yashirin bo'lsa so'rov ketmaydi
let timer;
function every(seconds, job) {
  clearInterval(timer);
  timer = setInterval(() => !document.hidden && job().catch(expired), seconds * 1000);
}

function expired(e) {
  if (e.status !== 401 || !store.get('token')) return false;
  store.set('token', null);
  document.querySelectorAll('dialog').forEach((d) => d.close());
  start();
  return true;
}

async function logout() {
  await api('logout', {}).catch(() => {});
  store.set('token', null);
  start();
}

// ---------- Umumiy ko'rinish ----------
const TABS = [['', 'Mijoz'], ['ekran', 'Ekran'], ['operator', 'Operator'], ['egasi', 'Egasi']];

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  store.set('theme', theme);
}

function show(view, ...body) {
  document.documentElement.lang = isRu() ? 'ru' : 'uz';
  clearInterval(timer);
  const name = info?.name || 'Navbat';
  app.replaceChildren(
    h('header', { class: 'topbar' }, h('div', { class: 'topbar-inner' },
      h('a', { class: 'brand', href: '#' }, h('span', { class: 'brand-mark', 'aria-hidden': 'true' }, name[0].toUpperCase()), h('span', { class: 'brand-text' }, name)),
      info?.mode === 'clinic' && h('nav', { class: 'tabs', 'aria-label': 'Bo\'limlar' },
        TABS.map(([hash, label]) => h('a', { class: 'tab', href: '#' + hash, 'aria-current': hash === view && 'page' }, label))),
      h('div', { class: 'top-actions' }, ['', 'ekran'].includes(view) && h('button', {
        class: 'icon-btn lang-btn', type: 'button', 'data-no-tr': '', 'aria-label': isRu() ? 'Tilni o\'zgartirish' : 'Сменить язык',
        onclick: () => { store.set('lang', isRu() ? 'uz' : 'ru'); location.reload(); },
      }, isRu() ? 'UZ' : 'RU'), h('button', {
        class: 'icon-btn', type: 'button', 'aria-label': 'Yorug\' yoki qorong\'i ko\'rinish',
        onclick: () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'),
      }, h('span', { class: 'theme-icon' }))))),
    h('main', { class: view === 'ekran' ? 'view-screen' : 'wrap' }, ...body),
    h('footer', { class: 'foot' }, h('div', { class: 'wrap foot-inner' }, h('span', {}, name), h('span', {}, 'Navbat bilan ishlaydi'))),
  );
}

const head = (num, title) => h('div', { class: 'section-head' }, num && h('span', { class: 'step-num' }, num), h('h2', {}, title));
const label = (text) => h('span', { class: 'lbl' }, text);
const people = (n) => (n ? `${n} kishi kutmoqda` : 'navbat bo\'sh');
const queueText = (b, n) => (b.closed || b.over ? 'boshqa kunga yozilish mumkin' : people(n));
const mapUrl = (address) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
const hours = (b) => (b.closed ? 'Bugun dam olish kuni' : `🕘 ${b.open_from}–${b.open_to}${b.over ? ', bugungi qabul tugadi' : ''}`);
// Filial bitta bo'lsa (operatorda doim shunday) tanlash yo'q, faqat nomi turadi
const branchSelect = (branches, value, onchange) => h('label', { class: 'select' }, h('span', {}, 'Doktor'),
  branches.length === 1 ? h('strong', {}, branches[0].name) : h('select', { onchange: (e) => onchange(e.target.value) }, branches.map((b) => h('option', { value: b.id, selected: b.id === value }, b.name))));
const wantedBranch = () => new URLSearchParams(location.search).get('filial') || new URLSearchParams(tgData).get('start_param') || store.get('branch');

// Tugma ko'rinishidagi tanlov. Ichida oddiy radio turadi: klaviatura va forma bilan o'zi ishlaydi.
const choice = (cls, name, value, checked, onchange, ...text) => h('label', { class: cls }, h('input', { type: 'radio', name, value, checked, required: true, ...(onchange && { onchange }) }), ...text);
const dayTab = (d, name, value, checked, onchange) => choice('day-tab', name, value, checked, onchange, h('b', {}, d.name), h('span', {}, d.closed ? 'dam olish' : d.date));

// ---------- Mijoz ----------
const myTickets = () => store.get('tickets') || [];
const forget = (saved) => store.set('tickets', myTickets().filter((t) => t.id !== saved.id));

// "Hozir kelaman" yoki bo'sh kun va vaqt. O'chirilgan fieldset qiymatlari formaga qo'shilmaydi.
function timePicker(list, later = false) {
  const tabs = h('div', { class: 'day-tabs', role: 'radiogroup', 'aria-label': 'Kun' });
  const slots = h('div', { class: 'slot-grid', role: 'radiogroup', 'aria-label': 'Kelish vaqti' });
  const hint = h('p', { class: 'tk-hint', role: 'status' });
  const closed = later || list[0].closed || list[0].over; // bugun qabul yo'q yoki keyingi qabul: faqat kun va vaqt
  const box = h('fieldset', { hidden: !closed, disabled: !closed }, tabs, slots, hint);
  const about = h('p', { class: 'svc-hint when-hint', role: 'status' });
  const tell = (later) => { about.textContent = later ? 'Kun va soatni tanlang, o\'sha vaqtda kelasiz. Joyingiz band qilinadi.' : 'Navbatga hozir turasiz. Kelib, raqamingiz chaqirilganda kirasiz.'; };
  tell(false);
  const mode = (later) => () => { box.hidden = !later; box.disabled = !later; tell(later); };
  let day;
  const pick = (d) => {
    const chosen = slots.querySelector(':checked')?.value;
    day = d.day;
    slots.replaceChildren(...d.free.map((s) => choice('slot', 'slot', s, s === chosen, null, h('b', {}, s))));
    hint.textContent = `${d.date}: ${d.free.length ? `${d.free.length} ta bo'sh vaqt bor.` : `${d.closed ? 'dam olish kuni' : 'bo\'sh vaqt qolmadi'}. Boshqa kunni tanlang.`}`;
  };
  const fill = (days) => {
    const now = days.find((d) => d.day === day) || days.find((d) => d.free.length) || days[0];
    tabs.replaceChildren(...days.map((d) => dayTab(d, 'day', d.day, d === now, () => pick(d))));
    pick(now);
  };
  fill(list);
  return { fill, el: h('div', {}, !later && closed && h('p', { class: 'tk-note' }, list[0].closed ? 'Bugun dam olish kuni. Boshqa kunni tanlang.' : 'Bugungi qabul tugadi. Boshqa kunni tanlang.'), !closed && h('p', { class: 'when-title' }, 'Qachon kelasiz?'), !closed && h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Qachon kelasiz' },
    choice('', 'when', 'now', true, mode(false), 'Hozir kelaman'), choice('', 'when', 'slot', false, mode(true), 'Vaqtni tanlayman')), !closed && about, box) };
}

async function takeTicket(branch, service) {
  const load = async () => (await api(`slots?branch=${encodeURIComponent(branch.id)}&service=${encodeURIComponent(service)}`)).days;
  const time = timePicker(await load());
  // Ikkinchi marta yozmasin. Xodim kirgan qurilmada eslab qolinmaydi: u har xil odamni yozadi
  const me = (!store.get('token') && store.get('me')) || {};
  const el = ask('Navbat olish', [
    { name: 'name', label: 'Ismingiz', value: me.name, max: 60, autocomplete: 'name' },
    { name: 'phone', type: 'tel', label: 'Telefon raqamingiz', value: me.phone, placeholder: '90 123 45 67', autocomplete: 'tel' }, time.el,
  ], 'Navbat olish', async (data) => {
    const wrong = (name, text) => { el.querySelector(`[name=${name}]`).focus(); throw new Error(text); };
    if (!data.name.trim()) wrong('name', 'Ismingizni yozing.');
    if (data.phone.replace(/\D/g, '').length < 9) wrong('phone', 'Telefon raqamini to\'liq yozing, masalan 90 123 45 67.');
    if (data.day && !data.slot) throw new Error('Kelish vaqtini tanlang.');
    try {
      const saved = await api('tickets', { ...data, branch_id: branch.id, service, init: tgData });
      store.set('tickets', [saved, ...myTickets()]);
      if (!store.get('token')) store.set('me', { name: data.name.trim(), phone: data.phone.trim() });
    } catch (e) {
      if (e.status === 409) time.fill(await load()); // vaqt band bo'lib qolgan bo'lsa ro'yxat yangilanadi
      throw e;
    }
    await customerTickets();
    scrollTo(0, 0);
  }, [branch.name, combine(svcOf(branch), service) && svcOne(combine(svcOf(branch), service), 'daqiqa')].filter(Boolean).join(' · '));
  el.querySelector('form').noValidate = true; // xatolar brauzer tilida emas, o'zimizning matn bilan chiqadi
}

// "Biz haqimizda": nima qilamiz, har doktorning ish vaqti, manzili, narxlari va ko'p beriladigan savollar
const DAYS = [['1', 'Dushanba'], ['2', 'Seshanba'], ['3', 'Chorshanba'], ['4', 'Payshanba'], ['5', 'Juma'], ['6', 'Shanba'], ['0', 'Yakshanba']];
const FAQ = [
  ['Navbatim kelganini qanday bilaman?', 'Navbat olgan sahifangiz ochiq tursin: navbatingiz kelganda qo\'ng\'iroq chalinadi va yozuv chiqadi.'],
  ['Kechiksam nima bo\'ladi?', 'Chaqirilganda «Kechikaman» tugmasini bosing. Navbatingiz yo\'qolmaydi: kelishingiz bilan sizni birinchi chaqirishadi.'],
  ['Kela olmasam-chi?', 'Chiptangizdagi «Bekor qilish» tugmasini bosing. Joyingiz boshqa mijozga o\'tadi.'],
  ['Narx o\'zgarishi mumkinmi?', 'Ha. Aniq narxni doktor tishingizni ko\'rgandan keyin aytadi.'],
];
function aboutUs(choose) {
  const line = (icon, text) => h('span', { class: 'ab-line' }, h('i', { 'aria-hidden': 'true' }, icon), text);
  return h('section', { class: 'about' }, head(null, 'Biz haqimizda'),
    h('div', { class: 'about-card' }, h('p', { class: 'about-lead' }, info.name),
      h('p', { class: 'about-text' }, 'Tish doktoriga navbatni uyingizdan turib olasiz. Klinikada uzoq kutib o\'tirmaysiz: oldingizda necha kishi borligi telefoningizda ko\'rinadi.'),
      info.bot && h('a', { class: 'btn outline', href: `https://t.me/${info.bot}`, target: '_blank', rel: 'noreferrer' }, 'Telegram orqali navbat olish')),
    h('h3', { class: 'ab-title' }, 'Doktorlarimiz'),
    h('div', { class: 'ab-docs' }, info.branches.map((b) => {
      const list = svcOf(b);
      return h('article', { class: 'about-card' }, h('b', { class: 'ab-name' }, b.name),
        line('🕘', h('span', {}, `Ish vaqti: ${b.open_from}–${b.open_to}`)),
        line('📅', h('span', {}, b.days_off ? `Dam olish: ${DAYS.filter(([n]) => b.days_off.includes(n)).map(([, d]) => d).join(', ')}` : 'Har kuni ishlaydi')),
        b.address && line('📍', h('a', { class: 'map-link', href: mapUrl(b.address), target: '_blank', rel: 'noreferrer' }, b.address)),
        list.length > 0 && h('details', { class: 'ab-more' }, h('summary', {}, `Xizmatlar va narxlar (${list.length} ta)`),
          h('ul', { class: 'ab-prices' }, list.map((x) => h('li', {}, h('span', {}, x.name), h('b', {}, x.price ? money(x.price) : 'narxi kelishiladi'))))),
        h('button', { type: 'button', class: 'btn primary', onclick: () => choose(b) }, 'Shu doktorga navbat olish'));
    })),
    h('h3', { class: 'ab-title' }, 'Ko\'p beriladigan savollar'),
    h('div', { class: 'about-card ab-faq' }, FAQ.map(([q, a]) => h('details', { class: 'ab-more' }, h('summary', {}, q), h('p', {}, a)))));
}

function customerHome() {
  if (!info.branches.length) return show('', h('p', { class: 'empty-state' }, 'Hozircha qabul qilayotgan doktor yo\'q. Klinikaga qo\'ng\'iroq qiling.'));
  let branch = info.branches.find((b) => b.id === wantedBranch()) || info.branches[0];
  // Belgilangan xizmatlar; bittadan ortiq bo'lishi mumkin. Filialda bitta xizmat bo'lsa o'zi belgilanadi
  const picked = new Set();
  const service = () => svcOf(branch).filter((s) => picked.has(s.name)).map((s) => s.name).join(SEP);
  const svcBox = h('div', { class: 'svc-step' });
  const goHead = h('div', { class: 'go-head' });
  const num = h('div', { class: 'mock-num' });
  const next = h('div', { class: 'mock-rows' });
  const heroBranch = h('span', { class: 'mock-branch' });
  const chosen = h('div', { class: 'take-info' });
  const counts = Object.fromEntries(info.branches.map((b) => [b.id, h('span', {}, queueText(b, b.waiting))]));

  async function draw() {
    const wanted = branch;
    const s = await api('screen?branch=' + encodeURIComponent(wanted.id));
    if (wanted !== branch) return; // javob kelguncha boshqa filial tanlandi
    counts[branch.id].textContent = queueText(branch, s.waiting);
    heroBranch.textContent = branch.name;
    num.textContent = s.serving?.number ?? 'Kutilmoqda';
    num.classList.toggle('is-empty', !s.serving);
    next.replaceChildren(...(s.next.length ? s.next.slice(0, 3).map((t, i) => h('div', { class: 'mock-row' }, h('span', {}, i ? t.service : 'Keyingi'), h('b', {}, t.number)))
      : [h('div', { class: 'mock-row' }, h('span', {}, 'Keyingi'), h('b', {}, 'navbat bo\'sh'))]));
    const all = combine(svcOf(branch), service());
    const row = (name, value) => value && h('div', {}, h('dt', {}, name), h('dd', {}, value));
    chosen.replaceChildren(label('Siz tanladingiz'), h('dl', { class: 'pick' }, ...[
      row('Doktor', branch.name),
      svcOf(branch).length > 0 && row('Xizmat', service() || 'Hali tanlanmagan'),
      row('Vaqt', all && `${all.minutes} daqiqa`),
      row('Narx', all?.price > 0 && money(all.price)),
      !branch.closed && !branch.over && row('Kutayotgan', s.waiting ? `${s.waiting} kishi` : 'hech kim yo\'q'),
    ].filter(Boolean)),
      h('span', { class: 'take-meta' }, hours(branch), branch.address && ' · ', branch.address && h('a', { class: 'map-link', href: mapUrl(branch.address), target: '_blank', rel: 'noreferrer' }, '📍 Xaritada ochish')));
  }
  const redraw = () => draw().catch((e) => toast(e.message));
  // Filial almashsa, o'sha filial xizmatlari chiqadi
  function drawServices(full) {
    const list = svcOf(branch);
    const all = full === true || list.length <= 8;
    goHead.replaceChildren(head(list.length ? 3 : 2, 'Tekshiring va navbat oling'));
    for (const name of picked) if (!list.some((s) => s.name === name)) picked.delete(name);
    if (list.length === 1) picked.add(list[0].name);
    svcBox.replaceChildren(...(list.length ? [head(2, 'Nima qildirasiz?'), h('p', { class: 'svc-hint' }, 'Keraklisini bosing, bir nechta bo\'lsa ham bo\'ladi'), h('div', { class: 'svc-grid', role: 'group', 'aria-label': 'Xizmat' },
      list.filter((s, i) => all || i < 6 || picked.has(s.name)).map((s) => h('label', { class: 'svc-card' },
        h('input', { type: 'checkbox', name: 'service', value: s.name, checked: picked.has(s.name), onchange: (e) => { picked[e.target.checked ? 'add' : 'delete'](s.name); redraw(); } }),
        h('span', { class: 'svc-body' }, h('b', {}, s.name), h('span', { class: 'svc-time' }, `${s.minutes} daqiqa`)),
        s.price > 0 && h('span', { class: 'svc-price' }, money(s.price)),
        h('span', { class: 'svc-box', 'aria-hidden': 'true' })))),
      !all && h('button', { type: 'button', class: 'btn outline svc-all', onclick: () => drawServices(true) }, `Hamma xizmatlar (${list.length} ta)`)].filter(Boolean) : []));
  }
  const radio = (name, value, checked, pick) => h('input', { type: 'radio', name, value, checked, onchange: () => { pick(); redraw(); } });

  show('',
    h('section', { class: 'hero' },
      h('div', { class: 'hero-copy' },
        h('span', { class: 'eyebrow' }, h('i', { class: 'dot' }), '🦷 Tish doktoriga onlayn navbat'),
        h('h1', {}, 'Navbatda kutishni ', h('span', { class: 'grad' }, 'to\'xtating'), '.'),
        h('p', {}, 'Tish doktoringizni va ishni tanlang: hozir keling yoki o\'zingizga qulay kun va vaqtni band qiling. Chaqirilganda "navbatingiz keldi" degan ogohlantirish chiqadi.'),
        h('div', { class: 'hero-badges' }, h('span', {}, `${info.branches.length} ta tish doktori`), h('span', {}, 'Jonli ekran'), info.bot && h('span', {}, 'Telegram bot')),
        myTickets().length > 0 && button('Navbatlarimni ko\'rish', start, 'btn outline')),
      h('div', { class: 'hero-art' }, h('div', { class: 'mock-card' },
        h('div', { class: 'mock-top' }, h('span', { class: 'mock-live' }), 'Navbat ekrani', heroBranch),
        h('div', { class: 'mock-label' }, 'Hozir xizmatda'), num, next))),
    head(1, 'Qaysi doktorga kelasiz?'), h('p', { class: 'svc-hint' }, 'Doktor ustiga bosing'),
    h('div', { class: 'branch-grid', role: 'radiogroup', 'aria-label': 'Doktor' }, info.branches.map((b) => h('label', { class: 'branch-card' },
      radio('branch', b.id, b === branch, () => { branch = b; drawServices(); }),
      h('span', { class: 'bc-top' }, h('span', { class: 'bc-name' }, b.name), h('span', { class: 'bc-check', 'aria-hidden': 'true' }, '✓')),
      b.address && h('span', { class: 'bc-addr' }, b.address), h('span', { class: 'bc-addr' }, [hours(b), b.address && '📍 Xarita bor'].filter(Boolean).join(' · ')), h('span', { class: 'bc-meta' }, h('i', { class: 'dot' }), counts[b.id])))),
    svcBox,
    goHead,
    h('div', { class: 'take-card' }, chosen, button('Navbat olish', () => {
      if (svcOf(branch).length && !picked.size) {
        svcBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return toast('Avval xizmatni tanlang.');
      }
      return takeTicket(branch, service());
    }, 'btn primary xl')),
    h('p', { class: 'take-hint' }, 'Tugmani bossangiz ism, telefon va qachon kelishingiz so\'raladi.'),
    head(null, 'Navbat olgandan keyin'),
    h('div', { class: 'steps' }, [
      ['Raqamingizni olasiz', 'Chipta raqamingiz shu sahifada chiqadi.'], ['Kutib turasiz', 'Oldingizda necha kishi qolgani ko\'rinib turadi.'],
      ['Chaqirilganda kirasiz', '"Navbatingiz keldi" degan ogohlantirish chiqadi.'],
    ].map(([t, p], i) => h('div', { class: 'step' }, h('span', { class: 'step-i' }, i + 1), h('div', {}, h('strong', {}, t), h('p', {}, p))))),
    aboutUs((b) => {
      const input = document.querySelector(`.branch-card input[value="${b.id}"]`);
      if (!input.checked) input.click();
      (svcOf(b).length ? svcBox : goHead).scrollIntoView({ behavior: 'smooth', block: 'start' });
    }),
  );
  drawServices();
  redraw();
  every(10, draw);
}

// Chipta holati: yozuvi va rangi
const STATUS = {
  waiting: ['Kutmoqda', 'waiting'], called: ['Chaqirildi', 'serving'], done: ['Yakunlandi', 'done'],
  no_show: ['Kelmadi', 'skipped'], cancelled: ['Bekor qilindi', 'skipped'], expired: ['Muddati o\'tgan', 'skipped'],
};

// Chaqiruvni ovoz bilan aytadi (ikki marta, oddiy balandlikda). Telefonda o'zbekcha ovoz bo'lsa o'sha, bo'lmasa turkcha, aks holda odatiy ovoz.
// Yoqimli "din-don" qo'ng'iroq (fayl kerak emas), oddiy balandlikda, ikki marta
function chime() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  const ctx = new Ctx();
  [[880, 0], [660, 0.45], [880, 1.3], [660, 1.75]].forEach(([freq, at]) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime + at);
    gain.gain.exponentialRampToValueAtTime(0.35, ctx.currentTime + at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.8);
    osc.connect(gain).connect(ctx.destination);
    osc.start(ctx.currentTime + at);
    osc.stop(ctx.currentTime + at + 0.85);
  });
  setTimeout(() => ctx.close(), 3000);
}

// Chaqiruv: avval qo'ng'iroq, so'ng telefonda haqiqiy o'zbekcha ovoz bo'lsa ism va doktor aytiladi.
// O'zbekcha ovoz bo'lmasa gapirmaydi: begona talaffuzdagi ovoz chalkashtiradi.
function speak(text) {
  chime();
  const synth = window.speechSynthesis;
  if (!synth) return;
  const voice = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith(isRu() ? 'ru' : 'uz'));
  if (!voice) return;
  synth.cancel();
  // Qo'ng'iroq tugagach gapiradi
  setTimeout(() => {
    for (let i = 0; i < 2; i++) {
      const u = new SpeechSynthesisUtterance(text);
      u.voice = voice;
      u.lang = voice.lang;
      u.rate = 0.9;
      u.volume = 1;
      synth.speak(u);
    }
  }, 2700);
}
const calledText = (t) => isRu() ? calledRu(t) : `${t.name}, navbatingiz keldi! ${t.number}-navbat. ${t.doctor ? `${t.doctor} yoniga kiring.` : 'Kiring.'}`;

const ticketApi = (saved, path = '', data) => api(`tickets/${saved.id}${path}`, data, { headers: { 'x-key': saved.key } });

// "Kechikaman": navbat keyingi odamga o'tadi, mijoz esa navbat boshida qoladi
const lateAsk = (saved, redraw) => ask('Kechikyapsizmi?', [], 'Kechikaman', async () => {
  await ticketApi(saved, '/late', {});
  window.speechSynthesis?.cancel();
  await redraw();
  toast("Navbat keyingi odamga o'tdi. Kelishingiz bilan sizni birinchi chaqirishadi.");
}, "Navbat keyingi odamga o'tadi. Siz oxirga tushmaysiz: navbat boshida turasiz va kelishingiz bilan chaqirilasiz.");

function ticketCard(saved, t, redraw) {
  const [text, cls] = STATUS[t.status];
  const waiting = t.status === 'waiting';
  const here = waiting && t.ahead !== null; // navbatda turibdi; aks holda kelish vaqti hali kelmagan
  return h('section', { class: `ticket${t.status === 'called' ? ' is-serving' : ''}` },
    h('div', { class: 'tk-head' }, h('span', { class: 'tk-branch' }, t.branch), h('span', { class: `tk-status ${cls}` }, waiting && !here ? 'Yozilgan' : text)),
    h('div', { class: 'tk-label' }, 'Chipta raqami'), h('div', { class: 'tk-num' }, t.number), h('div', { class: 'tk-service' }, t.service && svcOne({ name: t.service, minutes: t.minutes, price: t.price }, 'daqiqa')),
    t.status === 'called' && h('div', { class: 'tk-almost' }, t.doctor ? `${t.doctor} yoniga kiring` : 'Kiring, sizni chaqirishyapti'),
    waiting && t.late && h('div', { class: 'tk-almost' }, 'Siz kechikyapsiz. Kelishingiz bilan sizni birinchi chaqirishadi.'),
    here && !t.ahead && !t.late && h('div', { class: 'tk-almost' }, 'Siz keyingisisiz, tayyor turing'),
    here && t.ahead > 0 && !t.late && h('div', { class: 'tk-note' }, `Taxminan ${t.wait} daqiqadan keyin chaqirishadi`),
    h('div', { class: 'tk-grid' }, t.when ? h('div', {}, label('Kelish vaqti'), h('strong', {}, t.when)) : h('div', {}, label('Hozir xizmatda'), h('strong', {}, t.serving ?? '—')),
      here && h('div', {}, label('Oldingizda'), h('strong', {}, `${t.ahead} kishi`)), h('div', {}, label('Ism'), h('strong', { 'data-no-tr': '' }, t.name))),
    t.address && h('div', { class: 'tk-note' }, h('a', { class: 'map-link', href: mapUrl(t.address), target: '_blank', rel: 'noreferrer' }, `📍 ${t.address}`)),
    h('div', { class: 'tk-actions' },
      waiting && canPush() && button('Yaqinlashganda xabar berish', async () => {
        await ticketApi(saved, '/push', await subscribe());
        toast('Yoqildi. Vaqtingiz yaqinlashganda xabar keladi.');
      }, 'btn primary'),
      t.status === 'called' && button('Kechikaman', () => lateAsk(saved, redraw), 'btn primary'),
      t.status === 'called' && button('🔊 Qayta eshitish', () => speak(calledText(t))),
      waiting && button('Bekor qilish', () => ask('Navbat bekor qilinsinmi?', [], 'Bekor qilish', async () => {
        await ticketApi(saved, '/cancel', {});
        await redraw();
      }, 'Joyingiz boshqa mijozga o\'tadi.')),
      !waiting && t.status !== 'called' && button('Yopish', () => { forget(saved); return redraw(); })),
    t.status === 'done' && t.next_visit && h('div', { class: 'tk-almost' }, `Keyingi qabulingiz: ${t.next_visit.when}`),
    t.status === 'done' && (t.rated ? h('p', { class: 'tk-hint' }, `Bahoyingiz: ${t.rated} ⭐. Rahmat!`)
      : h('div', { class: 'rate-box' }, h('p', { class: 'tk-hint' }, `${t.branch} qanday xizmat qildi?`),
        h('div', { class: 'rate-row' }, [1, 2, 3, 4, 5].map((n) => button(`${n} ⭐`, async () => { await ticketApi(saved, '/rate', { stars: n }); await redraw(); toast('Rahmat!'); }, 'btn outline'))))),
    waiting && h('p', { class: 'tk-hint' }, t.when ? 'Shu vaqtda keling, sizni jonli navbatdan oldin chaqirishadi.' : 'Sahifa ochiq tursin, navbat o\'zi yangilanadi. Qisqa ish bilan kelganlar va vaqtga yozilganlar biroz oldinroq chaqirilishi mumkin.'));
}

async function customerTickets() {
  const box = h('div', { class: 'panels', 'aria-live': 'polite' });
  const before = {};
  let last;

  async function draw() {
    const list = [];
    for (const saved of myTickets()) {
      try {
        list.push([saved, await ticketApi(saved)]);
      } catch (e) {
        if (e.status !== 404) throw e;
        forget(saved);
      }
    }
    if (!list.length) return customerHome();
    const key = JSON.stringify(list);
    if (key === last) return;
    last = key;
    box.replaceChildren(...list.map(([saved, t]) => ticketCard(saved, t, draw)));
    for (const [, t] of list) {
      if (t.next_visit && !myTickets().some((x) => x.id === t.next_visit.id)) store.set('tickets', [...myTickets(), { id: t.next_visit.id, key: t.next_visit.key }]);
    }
    for (const [saved, t] of list) {
      if (before[saved.id] === 'waiting' && t.status === 'called') {
        navigator.vibrate?.([300, 150, 300]);
        speak(calledText(t));
        const el = dialog('Navbatingiz keldi', h('div', { class: 'alert-num' }, t.number), h('p', { class: 'alert-sub' }, `${t.name}, ${t.doctor ? `${t.doctor} yoniga kiring.` : 'kiring, sizni chaqirishyapti.'}`),
          h('div', { class: 'modal-actions' }, button('Kechikaman', () => { el.close(); lateAsk(saved, draw); }), closer(() => el, 'Tushunarli')));
        el.classList.add('alert-card');
      }
      before[saved.id] = t.status;
    }
  }
  await draw();
  if (!myTickets().length) return; // hammasi eskirgan, bosh sahifa ochildi
  show('', box, h('div', { class: 'tk-actions' }, button('Yangi navbat olish', customerHome, 'btn outline')));
  every(10, draw);
}

const canPush = () => info.vapid && !tgData && 'PushManager' in window && Notification.permission !== 'denied';

async function subscribe() {
  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Brauzer sozlamasidan bildirishnomaga ruxsat bering.');
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: info.vapid });
  return { endpoint: sub.endpoint };
}

// ---------- Doktorlar uchun reklama sahifasi (#doktorlar) ----------
const contactUrl = (c) => (c.startsWith('@') ? `https://t.me/${c.slice(1)}` : `tel:${c.replace(/[^\d+]/g, '')}`);
const FEATURES = [
  ['📲', 'Onlayn navbat', 'Bemor saytdan yoki QR koddan navbat oladi, xohlasa aniq kun va soatga yoziladi. Qabulxonada tirbandlik yo\'q.'],
  ['🤖', 'Telegram bot', 'Navbat olish, holatni ko\'rish va bekor qilish botda. O\'zbek va rus tilida.'],
  ['🔔', 'Chaqiruv ovozi', 'Navbati kelganda bemor telefoniga qo\'ng\'iroq va xabar boradi. Kechiksa, «Kechikaman» tugmasi bor.'],
  ['⏱', 'Ish vaqti va narx', 'Har xizmatga daqiqa va narx yoziladi. Bemor qancha kutishini va qancha to\'lashini oldindan biladi.'],
  ['🗂', 'Bemor kartasi', 'Har bemorning oldingi tashriflari va doktor izohlari. Keyingi qabulga bir bosishda yoziladi.'],
  ['⭐', 'Bemor bahosi', 'Qabuldan keyin bemor 1–5 yulduz baho beradi. Xizmat sifati ko\'rinib turadi.'],
  ['📊', 'Hisobot', '7 va 30 kunlik hisobot: bemorlar soni, tushum, kutish vaqti. Har hafta zaxira nusxa Telegramga.'],
  ['📺', 'Zal uchun ekran', 'Televizorda hozir kim qabulda va keyingi navbat ko\'rinadi, yangi raqam chaqirilganda qo\'ng\'iroq chalinadi.'],
];

function promoView() {
  const p = info.promo || {};
  const cta = p.contact && h('a', { class: 'btn primary xl', href: contactUrl(p.contact), target: '_blank', rel: 'noreferrer' }, 'Ulanish uchun yozing');
  show('doktorlar',
    h('section', { class: 'hero promo-hero' },
      h('div', { class: 'hero-copy' },
        h('span', { class: 'eyebrow' }, h('i', { class: 'dot' }), '🦷 Tish doktorlari uchun'),
        h('h1', {}, 'Bemorlaringiz navbatda ', h('span', { class: 'grad' }, 'kutib qolmasin'), '.'),
        h('p', {}, 'Onlayn navbat, Telegram bot, chaqiruv ovozi, bemor kartasi va hisobot — bitta tizimda. O\'rnatish shart emas: telefon yoki kompyuterdan ishlaydi.'),
        h('div', { class: 'promo-cta' }, cta, h('a', { class: 'btn outline', href: '#' }, 'Namunani ko\'rish'))),
      h('div', { class: 'promo-price' }, p.price ? [h('span', { class: 'lbl' }, 'Narxi'), h('strong', {}, money(p.price)), h('small', {}, 'oyiga, bitta doktor uchun')]
        : [h('span', { class: 'lbl' }, 'Narxi'), h('strong', {}, 'Kelishiladi')])),
    head(null, 'Tizim nima qiladi'),
    h('div', { class: 'promo-grid' }, FEATURES.map(([icon, t, d]) => h('div', { class: 'promo-card' }, h('span', { class: 'promo-ico', 'aria-hidden': 'true' }, icon), h('strong', {}, t), h('p', {}, d)))),
    head(null, 'Qanday ulanadi'),
    h('div', { class: 'steps' }, [
      ['Yozasiz', 'Pastdagi tugma orqali bog\'lanasiz.'], ['Ulab beramiz', 'Ismingiz, xizmatlar va narxlarni kiritamiz, sizga PIN beramiz.'],
      ['QR kodni ilasiz', 'Qabulxonaga QR kod qo\'yasiz — bemorlar o\'zi navbat oladi.'],
    ].map(([t, d], i) => h('div', { class: 'step' }, h('span', { class: 'step-i' }, i + 1), h('div', {}, h('strong', {}, t), h('p', {}, d))))),
    cta && h('div', { class: 'promo-end' }, h('p', {}, p.contact.startsWith('@') ? `Telegram: ${p.contact}` : `Telefon: ${p.contact}`), cta.cloneNode(true)),
  );
}

// ---------- Jonli ekran (zaldagi televizor uchun) ----------
async function screenView() {
  if (!info.branches.length) return customerHome();
  let branch = info.branches.find((b) => b.id === wantedBranch()) || info.branches[0];
  const body = h('div', { class: 'scr-main' });
  const clock = h('strong');
  const bigClock = h('div', { class: 'scr-num scr-time' });
  const tick = setInterval(() => {
    if (!clock.isConnected) return clearInterval(tick);
    bigClock.textContent = new Date().toLocaleTimeString('ru-RU');
  }, 1000);
  bigClock.textContent = new Date().toLocaleTimeString('ru-RU');
  // Brauzer ovozni sahifa bir marta bosilgandan keyingina chaladi
  const soundHint = h('div', { class: 'scr-sound' }, '🔔 Qo\'ng\'iroq ovozi uchun ekranni bir marta bosing');
  document.addEventListener('pointerdown', () => soundHint.remove(), { once: true });
  let last;
  let shown; // oxirgi chaqirilgan raqam: o'zgarsa qo'ng'iroq chalinadi
  async function draw() {
    const s = await api('screen?branch=' + encodeURIComponent(branch.id));
    const now = s.serving ? `${branch.id}:${s.serving.number}` : null;
    if (now && shown && now !== shown && shown.startsWith(branch.id + ':')) chime();
    if (now || !shown?.startsWith(branch.id + ':')) shown = now || `${branch.id}:`;
    clock.textContent = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    const key = JSON.stringify([branch.id, s]);
    if (key === last) return;
    last = key;
    body.replaceChildren(
      h('div', { class: `scr-now${s.serving ? ' has' : ''}`, 'aria-live': 'polite' }, h('div', { class: 'scr-eyebrow' }, 'Hozir xizmatda'),
        s.serving ? h('div', { class: 'scr-num' }, s.serving.number) : [bigClock, h('p', { class: 'scr-idle-text' }, s.waiting ? 'Hozircha hech kim chaqirilmagan' : 'Navbat hozircha bo\'sh — birinchi mijozni kutmoqdamiz')],
        s.serving && h('div', { class: 'scr-svc' }, s.serving.service)),
      h('div', { class: 'scr-next' }, h('div', { class: 'scr-next-head' }, h('h3', {}, 'Keyingi navbat'), h('span', {}, `${s.waiting} kishi`)),
        s.next.length ? h('ul', { class: 'scr-list' }, s.next.map((t, i) => h('li', {}, h('span', { class: 'scr-rank' }, i + 1), h('span', { class: 'scr-tk' }, t.number), h('span', { class: 'scr-tsvc' }, [t.slot, t.service].filter(Boolean).join(', ')))))
          : h('p', { class: 'scr-empty' }, 'Hozircha navbat bo\'sh')),
    );
  }
  show('ekran', h('div', { class: 'screen-shell' },
    h('div', { class: 'screen-top' }, h('div', { class: 'scr-brand' }, h('span', { class: 'brand-mark', 'aria-hidden': 'true' }, info.name[0].toUpperCase()), h('span', { class: 'scr-brand-name' }, info.name)),
      h('div', { class: 'scr-branch' }, branchSelect(info.branches, branch.id, (id) => {
        branch = info.branches.find((b) => b.id === id);
        draw().catch((e) => toast(e.message));
      })), h('div', { class: 'scr-clock' }, clock)),
    body, h('div', { class: 'scr-foot' }, 'Raqamingiz ekranda chiqqanda xonaga kiring', soundHint)));
  await draw();
  every(5, draw);
}

// ---------- Ega va operator yozishmasi ----------
async function openChat(person, onclose) {
  const list = h('div', { class: 'chat-list', role: 'log', 'aria-label': 'Xabarlar' }, h('p', { class: 'chat-empty' }, 'Hali xabar yo\'q.'));
  const shown = new Set();
  async function draw(data) {
    const { messages } = await api('chats/' + person.id, data);
    const fresh = messages.filter((m) => !shown.has(m.id));
    if (!fresh.length) return;
    if (!shown.size) list.replaceChildren();
    for (const m of fresh) {
      shown.add(m.id);
      const time = new Date(m.at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      list.append(h('div', { class: `chat-msg${m.mine ? ' is-mine' : ''}` }, h('span', { class: 'chat-who' }, `${m.mine ? 'Siz' : person.name}, ${time}`), h('p', {}, m.text)));
    }
    list.scrollTop = list.scrollHeight;
  }
  await draw();
  const el = dialog(person.name, h('p', { class: 'modal-sub' }, 'Bu yozishmani faqat ikkingiz ko\'rasiz.'), list,
    form([{ name: 'text', label: 'Xabar', max: 1000 }], 'Yuborish', async (data) => {
      await draw(data);
      el.querySelector('form').reset();
    }, closer(() => el)));
  list.scrollTop = list.scrollHeight;
  const poll = setInterval(() => !document.hidden && draw().catch(expired), 4000);
  el.addEventListener('close', () => { clearInterval(poll); onclose(); });
}

// Tugma va o'qilmagan xabarlar soni. Matn ekranda turmaydi: yonidagi mijoz o'qib qolmasin.
function chatButton(refresh) {
  const dot = h('span');
  const el = button('Xabarlar', async () => {
    const { people } = await api('chats');
    if (!people.length) return toast('Yozishadigan odam yo\'q. Avval xodim qo\'shing.');
    if (people.length === 1) return openChat(people[0], refresh);
    const menu = dialog('Xabarlar', h('p', { class: 'modal-sub' }, 'Kimga yozasiz?'),
      h('div', { class: 'panels' }, people.map((p) => button([p.name, unreadDot(p.unread)], async () => { await openChat(p, refresh); menu.close(); }, 'btn outline'))),
      h('div', { class: 'modal-actions' }, closer(() => menu)));
  });
  el.append(dot);
  return { el, set: (n) => dot.replaceChildren(...[unreadDot(n)].filter(Boolean)) };
}
const unreadDot = (n) => n > 0 && h('span', { class: 'chat-dot', 'aria-label': `${n} ta yangi xabar` }, n);

// ---------- Operator ----------
// Egasi qo'ygan oylik to'lov: karta, summa va shu filial qachongacha to'lagani
function feeCard(fee) {
  if (!fee) return null;
  const paid = fee.paid_until && fee.paid_until >= dayNow();
  const state = paid ? `${fee.paid_until} gacha to'langan` : fee.paid_until ? `To'lov muddati ${fee.paid_until} da tugagan. Shu kartaga to'lang.` : 'Oylik to\'lovni shu kartaga o\'tkazing.';
  return h('section', { class: `fee-card${paid ? '' : ' due'}` },
    h('div', { class: 'fee-main' }, label('Oylik to\'lov'), fee.amount > 0 && h('strong', {}, money(fee.amount)), h('span', { class: 'fee-state' }, state)),
    fee.card && h('div', { class: 'fee-pay' }, h('span', { class: 'fee-num' }, cardText(fee.card)), fee.holder && h('span', { class: 'fee-holder' }, fee.holder),
      button('Nusxalash', async () => {
        await navigator.clipboard.writeText(fee.card);
        toast('Karta raqami nusxalandi.');
      }, 'mini')));
}

async function operatorView(me) {
  if (!me.branches.length) return show('operator', h('p', { class: 'empty-state' }, 'Ochiq doktor yo\'q. Uni "Egasi" bo\'limida qo\'shing.'));
  let branch = me.branches.some((b) => b.id === store.get('branch')) ? store.get('branch') : me.branches[0].id;
  const kpis = h('div', { class: 'op-kpis' });
  const grid = h('div', { class: 'op-grid' });
  const chat = chatButton(() => redraw());
  const tabs = h('div', { class: 'day-tabs', role: 'radiogroup', 'aria-label': 'Kun' });
  let day = ''; // bo'sh: bugun
  let dates;
  let last;

  const close = async (t, data) => { await api(`queue/${t.id}`, data); await draw(); };
  const finish = (t) => ask(`${t.number}-navbat yakunlansinmi?`, [
    { name: 'amount', label: 'To\'lov summasi, so\'m', value: priceOf(branchServices(), t.service) || '', inputmode: 'numeric', required: false, hint: 'Xizmat narxi o\'zi yozildi, kerak bo\'lsa o\'zgartiring. To\'lov bo\'lmasa bo\'sh qoldiring.' },
    { name: 'method', type: 'select', label: 'To\'lov usuli', options: [{ value: 'naqd', label: 'Naqd' }, { value: 'karta', label: 'Karta' }] },
    { name: 'debt', label: 'Qarz qoldimi? So\'m', value: '', inputmode: 'numeric', required: false, hint: 'To\'lamay qolgan summa. Mijoz Telegramda bo\'lsa, har 3 kunda eslatib turiladi.' },
  ], 'Yakunlash', (data) => close(t, { ...data, amount: data.amount.replace(/\s/g, ''), debt: data.debt.replace(/\s/g, ''), status: 'done' }));
  const next = async (data) => { await api('next', { branch, ...data }); await draw(); };
  const remove = (t) => ask(`${t.name}, ${t.slot}: yozuv o'chirilsinmi?`, [], 'O\'chirish', () => close(t, { status: 'cancelled' }), 'Vaqt boshqalar uchun bo\'shaydi. Mijozga xabar bormaydi, o\'zingiz qo\'ng\'iroq qiling.');
  const job = (t) => [t.service, `${t.minutes} daqiqa`].filter(Boolean).join(', ');
  // Keyingi qabul: doktor mijozni boshqa kun va vaqtga yozadi, mijozga xabar va eslatma boradi
  const visit = async (t) => {
    const list = branchServices();
    const load = async (service) => (await api(`slots?branch=${encodeURIComponent(branch)}&service=${encodeURIComponent(service)}`)).days;
    const time = timePicker(await load(t.service), true);
    // Tanlov o'zgarsa bo'sh vaqtlar umumiy davomiylikka qarab qayta chiqadi
    const reload = (value) => load(value).then(time.fill).catch((e) => toast(e.message));
    ask(`${t.name}: keyingi qabul`, [
      list.length > 0 && { name: 'service', type: 'multi', label: 'Xizmat', value: t.service, onchange: reload, options: list.map((x) => ({ value: x.name, label: svcOne(x, 'daqiqa') })) },
      time.el,
      { name: 'times', type: 'select', label: 'Necha marta', value: '1', options: [1, 2, 3, 4, 5, 6, 8, 10].map((n) => ({ value: String(n), label: n === 1 ? 'Bir marta' : `${n} marta` })) },
      { name: 'every', type: 'select', label: 'Qanchada bir', value: '7', options: [1, 2, 3, 5, 7, 10, 14, 30].map((n) => ({ value: String(n), label: n === 7 ? 'Har hafta' : n === 30 ? 'Har oy' : `Har ${n} kunda` })) },
    ].filter(Boolean), 'Yozish', async (data) => {
      const r = await api(`queue/${t.id}`, { ...data, visit: 1 });
      toast(`${t.name} yozildi: ${r.when}${r.missed.length ? `. Band yoki dam olish kuni, yozilmadi: ${r.missed.join('; ')}` : ''}`);
    }, 'Bir necha marta kelishi kerak bo\'lsa (plomba, davolash), "Necha marta" ni tanlang: hammasi bir xil soatga yoziladi. Mijozga Telegramda xabar, har qabuldan bir kun oldin va 15 daqiqa oldin eslatma boradi.');
  };
  // Bemor kartasi: shu doktordagi oldingi tashriflar va doktor izohlari
  const STATUS_TEXT = { done: 'keldi', no_show: 'kelmadi', cancelled: 'bekor qilindi', waiting: 'yozilgan', called: 'qabulda', expired: 'kelmadi' };
  const card = async (t) => {
    const load = () => api(`card?branch=${encodeURIComponent(branch)}&phone=${t.phone}`);
    const body = h('div', {});
    const pay = (x) => ask(`${money(x.amount)} qarz to'landimi?`, [
      { name: 'method', type: 'select', label: 'To\'lov usuli', options: [{ value: 'naqd', label: 'Naqd' }, { value: 'karta', label: 'Karta' }] },
    ], 'To\'landi', async (data) => {
      await api(`debts/${x.id}`, data);
      fill(await load());
      last = '';
      redraw();
      toast('Qarz yopildi, bugungi kassaga qo\'shildi.');
    });
    const fill = ({ visits, notes, debts }) => body.replaceChildren(...[
      debts.length > 0 && h('h4', { class: 'card-h' }, `Qarz: ${money(debts.reduce((s, x) => s + x.amount, 0))}`),
      debts.length > 0 && h('ul', { class: 'card-list' }, debts.map((x) => h('li', {}, h('small', {}, new Date(x.at).toLocaleDateString('ru-RU')), ' ', money(x.amount), ' ', button('To\'landi', () => pay(x), 'mini')))),
      h('h4', { class: 'card-h' }, 'Izohlar'),
      notes.length ? h('ul', { class: 'card-list' }, notes.map((n) => h('li', {}, h('small', {}, new Date(n.at).toLocaleDateString('ru-RU')), ' ', n.text))) : h('p', { class: 'modal-sub' }, 'Hali izoh yo\'q.'),
      h('h4', { class: 'card-h' }, `Tashriflar (${visits.length})`),
      h('ul', { class: 'card-list' }, visits.map((v) => h('li', {}, h('small', {}, [v.day, v.slot].filter(Boolean).join(' ')), ' ', [v.service, STATUS_TEXT[v.status] || v.status, v.amount && money(v.amount)].filter(Boolean).join(', '))))].filter(Boolean));
    fill(await load());
    const note = h('textarea', { rows: 2, maxlength: 500, placeholder: 'Masalan: 36-tishga plomba qo\'yildi, 2 haftadan keyin ko\'rik' });
    const el = dialog(`${t.name}, +${t.phone}`, body,
      h('label', { class: 'field' }, h('span', {}, 'Yangi izoh'), note),
      h('div', { class: 'modal-actions' }, closer(() => el), button('Saqlash', async () => {
        if (!note.value.trim()) return;
        fill(await api('card', { branch, phone: t.phone, text: note.value }));
        note.value = '';
        toast('Izoh saqlandi.');
      }, 'btn primary')));
  };
  const change = async (t) => {
    const services = branchServices();
    ask(`${t.name}: xizmatni almashtirish`, [
      { name: 'service', type: 'multi', label: 'Xizmat', value: t.service, options: services.map((s) => ({ value: s.name, label: `${s.name}, ${s.minutes} daqiqa` })) },
    ], 'Saqlash', (data) => close(t, data), t.status === 'waiting' && !t.slot && 'Navbatdagi o\'rni yangi xizmatga qarab o\'zgaradi.');
  };
  const myBranch = () => me.branches.find((b) => b.id === branch);
  const branchServices = () => svcOf(myBranch());
  const changeButton = (t, cls) => branchServices().length > 0 && button('Xizmat', () => change(t), cls);
  // Operator o'z filiali xizmatlarini o'zi yozadi
  const editServices = () => askWide('Xizmatlar', [servicePicker(branchServices())], 'Saqlash', async (data) => {
    myBranch().services = (await api('services', { branch, ...data })).services;
    info = await api('info');
    last = '';
    await draw();
    toast('Xizmatlar saqlandi.');
  }, SVC_SUB);
  const tel = (t) => h('a', { href: `tel:+${t.phone}` }, `+${t.phone}`);

  async function draw() {
    const wanted = `branch=${encodeURIComponent(branch)}&day=${day}`;
    const { days, tickets, unread } = await api('queue?' + wanted);
    chat.set(unread);
    if (wanted !== `branch=${encodeURIComponent(branch)}&day=${day}`) return; // javob kelguncha boshqa kun tanlandi
    if (dates !== days[0].day) { // yarim tunda kunlar ro'yxati yangilanadi
      dates = days[0].day;
      if (day <= dates) day = '';
      tabs.replaceChildren(...days.map((d, i) => dayTab(d, 'day', d.day, i ? d.day === day : !day, () => { day = i ? d.day : ''; redraw(); })));
    }
    const key = JSON.stringify([wanted, tickets]);
    if (key === last) return;
    last = key;
    const called = tickets.filter((t) => t.status === 'called').sort((a, b) => b.mine - a.mine);
    const waiting = tickets.filter((t) => t.status === 'waiting');
    const due = waiting.filter((t) => t.due);
    kpis.replaceChildren(...(day ? [['Yozilgan', waiting.length]] : [['Kutmoqda', due.length], ['Keyinroq', waiting.length - due.length], ['Xizmatda', called.length]]).map(([l, v]) => h('div', { class: 'op-kpi' }, label(l), h('strong', {}, v))));
    grid.replaceChildren(...[
      !day && h('section', { class: 'panel now-panel' }, h('div', { class: 'panel-head' }, h('h3', {}, 'Hozir xizmatda'), called.length > 0 && h('span', { class: 'badge live' }, 'jonli')),
        called.length ? called.map((t) => h('div', { class: 'now-item' }, h('div', { class: 'now-num' }, t.number), h('div', { class: 'now-svc' }, job(t)),
          h('div', { class: 'now-meta' }, t.name, ', ', tel(t), t.debt > 0 && h('span', { class: 'badge danger' }, `qarz ${money(t.debt)}`)), !t.mine && h('div', { class: 'now-meta' }, 'Boshqa xodim chaqirgan'),
          h('div', { class: 'now-actions' }, button('Yakunlash', () => finish(t), 'btn success'), button('Kelmadi', () => close(t, { status: 'no_show' }), 'btn outline'), changeButton(t, 'btn outline'), button('Keyingi qabul', () => visit(t), 'btn outline'), button('Karta', () => card(t), 'btn outline'))))
          : h('div', { class: 'now-empty' }, h('div', { class: 'now-num muted' }, '—'), h('p', {}, 'Hozircha hech kim chaqirilmagan')),
        button('Keyingisini chaqirish', next, 'btn primary block lg')),
      h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', {}, 'Navbat'), h('span', { class: 'count-pill' }, waiting.length)),
        waiting.length ? h('ol', { class: 'q-list' }, waiting.map((t, i) => h('li', { class: 'q-item' }, h('span', { class: 'q-pos' }, i + 1),
          h('div', { class: 'q-main' }, h('strong', {}, `${t.number}. ${t.name} `, t.slot && h('em', { class: 'q-slot' }, t.slot), t.late && h('span', { class: 'badge danger' }, 'kechikmoqda'), t.debt > 0 && h('span', { class: 'badge danger' }, `qarz ${money(t.debt)}`)), h('span', {}, job(t))), h('span', { class: 'q-wait' }, tel(t)),
          h('span', { class: 'q-acts' }, button('Karta', () => card(t), 'mini'), changeButton(t, 'mini'), !day && i > 0 && button('Chaqirish', () => next({ ticket: t.id }), 'mini'), t.slot && button('O\'chirish', () => remove(t), 'mini danger')))))
          : h('p', { class: 'empty-state' }, day ? 'Bu kunga hali hech kim yozilmagan.' : 'Hozir hech kim kutmayapti.')),
    ].filter(Boolean));
  }
  const redraw = () => draw().catch((e) => expired(e) || toast(e.message));
  const noServices = !branchServices().length && h('section', { class: 'fee-card due' }, h('div', { class: 'fee-main' }, label('Xizmatlar yozilmagan'),
    h('span', { class: 'fee-state' }, "Qiladigan ishlaringizni ro'yxatdan tanlang. Shunda mijoz xizmatni tanlaydi va vaqt shunga qarab ajratiladi.")), button('Xizmatlarni tanlash', editServices, 'btn primary'));
  show('operator', feeCard(me.fee), noServices, h('div', { class: 'op-bar' }, branchSelect(me.branches, branch, (id) => {
    branch = id;
    store.set('branch', id);
    redraw();
  }), kpis, h('div', { class: 'admin-actions' }, button('Xizmatlar', editServices), chat.el, button('Chiqish', logout))), tabs, grid);
  await draw();
  every(5, draw);
}

// ---------- Egasi ----------
const panel = (title, action, ...body) => h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', {}, title), action), ...body);
const kpi = (name, value, note) => h('div', { class: 'kpi-card' }, label(name), h('strong', {}, value), note && h('small', {}, note));
const table = (heads, rows) => h('div', { class: 'table-wrap' }, h('table', { class: 'tbl' },
  h('thead', {}, h('tr', {}, heads.map((t) => h('th', {}, t)))), h('tbody', {}, rows.map((cells) => h('tr', {}, cells.map((c, i) => h('td', { 'data-label': heads[i] || null }, c)))))));
const actions = (...btns) => h('div', { class: 'cell-actions' }, btns);
const two = (a, b) => h('div', {}, h('strong', {}, a), h('span', { class: 'cell-sub' }, b));
const PIN = { name: 'pin', type: 'password', label: 'PIN', inputmode: 'numeric', max: 12, autocomplete: 'new-password', hint: '8 tadan 12 tagacha raqam. 12345678 kabi osoni qabul qilinmaydi.' };

const WEEK = [['1', 'Du'], ['2', 'Se'], ['3', 'Cho'], ['4', 'Pa'], ['5', 'Ju'], ['6', 'Sha'], ['0', 'Yak']];
const daysOff = (b) => WEEK.filter(([n]) => b.days_off.includes(n)).map(([, name]) => name).join(', ');

function showQr(clinic, branch) {
  const url = `${location.origin}/?filial=${branch.id}`;
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const el = dialog('QR kod', h('div', { class: 'qr-card' }, h('div', { class: 'qr-card-brand' }, clinic), h('div', { class: 'qr-card-head' }, h('strong', {}, branch.name), h('span', {}, branch.address)),
    h('img', { class: 'qr', src: qr.createDataURL(8, 16), alt: 'Navbat olish uchun QR kod' }),
    h('ol', { class: 'qr-card-steps' }, h('li', {}, 'Kamerani QR kodga tuting'), h('li', {}, 'Ism va telefon raqamingizni yozing'), h('li', {}, 'Raqamingiz chaqirilganda kiring')),
    h('p', { class: 'qr-card-foot' }, url)),
  h('div', { class: 'modal-actions' }, closer(() => el), h('button', { type: 'button', class: 'btn primary', onclick: () => print() }, 'Chop etish')));
}

async function ownerView() {
  const o = await api('owner');
  const news = async () => chat.set((await api('chats')).people.reduce((n, p) => n + p.unread, 0));
  const chat = chatButton(() => news().catch(expired));
  const again = async () => { const y = scrollY; await ownerView(); scrollTo(0, y); };
  const branchName = (id) => o.branches.find((b) => b.id === id)?.name || '';
  const save = (kind, name) => button(name, async () => {
    const url = URL.createObjectURL(await api('export?kind=' + kind));
    h('a', { href: url, download: `${kind === 'receipts' ? 'cheklar' : 'navbatlar'}.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  });
  const addBranch = () => askWide('Yangi tish doktori', [
    { name: 'name', label: 'Doktor ism-sharifi', placeholder: 'Masalan: Doktor Aliyev Vali', max: 60, hint: 'Mijoz chaqirilganda shu ism aytiladi: "Doktor Aliyev Vali yoniga kiring".' },
    { name: 'address', label: 'Qabul manzili', max: 120, required: false },
    h('div', { class: 'sv-head' }, h('b', {}, 'Doktor qiladigan ishlar'), h('small', {}, "Keraklisini bosing. Keyin ham o'zgartirsa bo'ladi.")),
    servicePicker([], true),
  ], 'Qo\'shish', (data) => api('branches', data).then(again));
  // Filial xizmatlari: ega shu yerdan, operator o'z oynasidan o'zgartiradi
  const setServices = (b) => askWide(`${b.name}: xizmatlar`, [servicePicker(b.services || [])],
    'Saqlash', (data) => api('services', { branch: b.id, ...data }).then(again), "Doktor qiladigan ishlarni bosing. Operator ham buni o'z oynasida o'zgartira oladi.");
  // Doktor ismi va manzilini tahrirlash: chaqiruvda shu ism aytiladi
  const editBranch = (b) => ask(`${b.name}: tahrirlash`, [
    { name: 'name', label: 'Doktor ism-sharifi', value: b.name, placeholder: 'Masalan: Doktor Aliyev Vali', max: 60, hint: 'Mijoz chaqirilganda shu ism aytiladi.' },
    { name: 'address', label: 'Qabul manzili', value: b.address, max: 120, required: false },
  ], 'Saqlash', (data) => api(`branches/${b.id}`, data).then(again));
  const setHours = (b) => ask(`${b.name}: ish vaqti`, [
    { name: 'open_from', type: 'time', label: 'Boshlanishi', value: b.open_from }, { name: 'open_to', type: 'time', label: 'Tugashi', value: b.open_to },
    { name: 'slot_minutes', type: 'select', label: 'Bir mijozga ajratiladigan vaqt', value: b.slot_minutes, options: [10, 15, 20, 30, 45, 60, 90, 120].map((n) => ({ value: n, label: `${n} daqiqa` })) },
    h('div', { class: 'field', role: 'group', 'aria-label': 'Dam olish kunlari' }, h('span', {}, 'Dam olish kunlari'),
      h('div', { class: 'chip-row' }, WEEK.map(([n, name]) => h('label', { class: 'chip' }, h('input', { type: 'checkbox', name: 'off' + n, checked: b.days_off.includes(n) }), name)))),
  ], 'Saqlash', async (data) => {
    const { booked } = await api(`branches/${b.id}`, { ...data, days_off: WEEK.map(([n]) => n).filter((n) => data['off' + n]).join('') });
    await again();
    if (!booked.length) return;
    const el = dialog('Dam olish kuniga yozilganlar bor', h('p', { class: 'modal-sub' }, 'Ularga qo\'ng\'iroq qiling, keyin yozuvini operator bo\'limida o\'chiring.'),
      h('ul', { class: 'q-list' }, booked.map((t) => h('li', { class: 'q-item' }, h('div', { class: 'q-main' }, h('strong', {}, t.name), h('span', {}, t.when)), h('span', { class: 'q-wait' }, h('a', { href: `tel:+${t.phone}` }, `+${t.phone}`))))),
      h('div', { class: 'modal-actions' }, closer(() => el)));
  }, 'Mijozlar shu oraliqdagi bo\'sh vaqtlarga yoziladi. Dam olish kuni navbat berilmaydi.');
  // Operator PINi egaga yozayotganda ko'rinib turadi va saqlangach ko'rsatiladi (egasining PINi yashirin qoladi)
  const OP_PIN = { ...PIN, type: 'text', hint: `${PIN.hint} Saqlangach shu PIN ko'rsatiladi, uni operatorga ayting.` };
  // Filial qatoridan ochilsa: shu filialga operator, faqat ism va o'z PINi so'raladi
  const addStaff = (branch) => ask(branch ? `${branch.name}: yangi operator` : 'Yangi xodim', branch ? [{ name: 'name', label: 'Ismi', max: 60 }, OP_PIN] : [
    { name: 'name', label: 'Ismi', max: 60 },
    { name: 'role', type: 'select', label: 'Vazifasi', options: [{ value: 'operator', label: 'Operator' }, { value: 'owner', label: 'Egasi (hamma bo\'lim)' }] },
    { name: 'branch_id', type: 'select', label: 'Qaysi doktor operatori', required: false, options: o.branches.map((b) => ({ value: b.id, label: b.name })) }, PIN,
  ], 'Qo\'shish', async (data) => {
    await api('staff', branch ? { ...data, role: 'operator', branch_id: branch.id } : data);
    await again();
    if (branch || data.role === 'operator') pinBox(data.name, data.pin);
  },
  branch && 'Bu operator faqat shu doktor navbatini ko\'radi. PIN boshqa xodimlarnikidan farq qilishi kerak, uni operatorga o\'zingiz ayting.');
  // Operator PINi faqat bosilganda serverdan olinadi va oynada ko'rsatiladi
  const showPin = async (s) => pinBox(s.name, (await api(`staff/${s.id}/pin`)).pin);
  const changePin = (s) => ask(`${s.name}: yangi PIN`, [s.role === 'operator' ? OP_PIN : PIN], 'Saqlash', async (data) => {
    await api(`staff/${s.id}/pin`, data);
    await again();
    if (s.role === 'operator') pinBox(s.name, data.pin);
  }, 'Eski PIN ishlamay qoladi, xodim barcha qurilmalardan chiqariladi.');
  const pinBox = (name, code) => {
    const s = { name };
    const el = dialog(`${s.name}: PIN`, code
      ? h('p', { class: 'pin-show' }, code)
      : h('p', { class: 'modal-sub' }, 'Bu PIN eski usulda saqlangan, uni ko\'rib bo\'lmaydi. "PINni almashtirish" orqali yangi PIN bering, keyin u shu yerda ko\'rinadi.'),
    code && h('p', { class: 'modal-sub' }, `Shu PIN bilan "Operator" bo'limiga kirsangiz, ${s.name} oynasi ochiladi.`),
    h('div', { class: 'modal-actions' }, code && button('Nusxalash', async () => {
      await navigator.clipboard.writeText(code);
      toast('PIN nusxalandi.');
    }), closer(() => el)));
  };
  const operators = (b) => o.staff.filter((s) => s.role === 'operator' && s.branch_id === b.id).map((s) => s.name);
  // Oylik to'lov: muddat tugagan yoki hali to'lanmagan filial ajralib turadi
  const feeState = (until) => (until && until >= dayNow() ? h('span', { class: 'badge live' }, `${until} gacha`) : h('span', { class: 'badge danger' }, until ? 'muddati o\'tgan' : 'to\'lanmagan'));
  // "+1 oy": bir bosishda muddat bir oyga uzayadi. "Muddat": necha oy yoki aniq sana o'zingiz tanlaysiz.
  const paidMonth = async (b) => {
    const until = addMonths(o.fee.until[b.id]);
    await api(`fee/${b.id}`, { paid_until: until });
    await again();
    toast(`${b.name}: ${until} gacha to'langan.`);
  };
  const PERIODS = [['1d', '1 kun'], ['3d', '3 kun'], ['1w', '1 hafta'], ['2w', '2 hafta'], ['3w', '3 hafta'], ['1m', '1 oy'], ['2m', '2 oy'], ['3m', '3 oy'], ['6m', '6 oy'], ['12m', '1 yil']]
    .map(([value, label]) => ({ value, label }));
  const markPaid = (b) => ask(`${b.name}: to'lov muddati`, [
    { name: 'period', type: 'select', label: 'Qancha muddatga to\'ladi', value: '1m', options: PERIODS },
    { name: 'paid_until', type: 'date', label: 'Yoki aniq sana', required: false, hint: 'Sana tanlansa, yuqoridagi muddat hisobga olinmaydi.' },
  ], 'Saqlash', (data) => api(`fee/${b.id}`, { paid_until: data.paid_until || addMonths(o.fee.until[b.id], parseInt(data.period, 10), data.period.slice(-1)) }).then(again),
  `Hozirgi muddat: ${o.fee.until[b.id] || 'yo\'q'}. Muddat o'tsa, operatorga ish vaqtida har soatda Telegram xabar boradi.`);
  const linkStaff = async (s) => {
    const { url } = await api(`staff/${s.id}/link`, {});
    const el = dialog('Telegramga ulash', h('p', { class: 'modal-sub' }, `${s.name} bu havolani o'z telefonida ochib, Start tugmasini bossin. Havola bir marta ishlaydi.`),
      h('p', { class: 'url' }, h('a', { href: url, target: '_blank', rel: 'noreferrer' }, url)), h('div', { class: 'modal-actions' }, closer(() => el)));
  };

  // Hisobot: 7 yoki 30 kun, har doktor bo'yicha
  const showReport = async () => {
    const box = h('div', {});
    const load = async (days) => {
      const r = await api(`report?days=${days}`);
      box.replaceChildren(h('p', { class: 'modal-sub' }, `${r.from} — ${r.to}`),
        table(['Doktor', 'Mijoz', 'Keldi', 'Kelmadi', 'Tushum', 'Kutish', 'Baho'], r.rows.map((x) => [
          x.name, x.total, x.done, x.missed, money(x.sum), x.wait == null ? '—' : `${x.wait} daq`, x.rating ? `${x.rating.avg} ⭐ (${x.rating.n})` : '—'])));
    };
    const seg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Davr' },
      choice('', 'days', '7', true, () => load(7).catch((e) => toast(e.message)), '7 kun'),
      choice('', 'days', '30', false, () => load(30).catch((e) => toast(e.message)), '30 kun'));
    await load(7);
    const el = dialog('Hisobot', seg, box, h('div', { class: 'modal-actions' }, closer(() => el)));
  };
  const promoUrl = `${location.origin}/#doktorlar`;
  const editPromo = () => ask('Doktorlar uchun reklama sahifasi', [
    { name: 'price', label: 'Oylik narx, so\'m', value: info.promo?.price || '', inputmode: 'numeric', required: false, hint: 'Bo\'sh qoldirsangiz «Kelishiladi» deb chiqadi.' },
    { name: 'contact', label: 'Bog\'lanish: telefon yoki Telegram', value: info.promo?.contact || '', placeholder: '+998 90 123 45 67 yoki @ismingiz', max: 40 },
  ], 'Saqlash', async (data) => {
    await api('promo', data);
    info = await api('info');
    toast('Saqlandi. Havolani doktorlarga yuboring.');
  }, `Havola: ${promoUrl}`);
  show('egasi',
    h('div', { class: 'admin-head' }, h('div', {}, h('h2', {}, 'Boshqaruv paneli'), h('p', { class: 'sub' }, 'Barcha doktorlar bo\'yicha bugungi holat')),
      h('div', { class: 'admin-actions' }, button('Hisobot', showReport, 'btn primary'), button('Reklama sahifasi', editPromo), h('a', { class: 'btn', href: '#doktorlar', target: '_blank' }, 'Ko\'rish'), save('tickets', 'Navbatlar (CSV)'), save('receipts', 'Cheklar (CSV)'), save('notes', 'Izohlar (CSV)'), chat.el, button('Chiqish', logout))),
    h('div', { class: 'kpi-grid' }, kpi('Chiptalar', o.stats.total, 'Bugun berilgan'), kpi('Xizmat', o.stats.done, 'Yakunlangan'), kpi('Kelmadi', o.stats.missed, 'Chaqirilgan, lekin kelmagan'), kpi('Cheklar', money(o.stats.sum), 'Bugungi tushum')),
    h('div', { class: 'panels' },
      panel('Tish doktorlari', button('Doktor qo\'shish', addBranch, 'mini primary'), table(['Doktor', 'Ish vaqti', 'Holat', ''], o.branches.map((b) => [
        two([b.name, b.services.length ? '' : ' ', !b.services.length && h('span', { class: 'badge danger' }, 'xizmat yozilmagan')], [b.services.length && svcText(b.services), b.address, operators(b).length ? `Operator: ${operators(b).join(', ')}` : 'Operator yo\'q'].filter(Boolean).join(' · ')), two(`${b.open_from}–${b.open_to}`, [`har ${b.slot_minutes} daqiqa`, b.days_off && `dam: ${daysOff(b)}`].filter(Boolean).join(', ')), [h('span', { class: `badge${b.active ? ' live' : ''}` }, b.active ? 'ochiq' : 'yopiq'), b.rating && h('span', { class: 'cell-sub' }, ` ${b.rating.avg} ⭐ (${b.rating.n})`)],
        actions(button('Operator qo\'shish', () => addStaff(b), 'mini primary'), button('QR kod', () => showQr(o.name, b), 'mini'), button('Tahrirlash', () => editBranch(b), 'mini'), button('Ish vaqti', () => setHours(b), 'mini'), button(b.services?.length ? 'Xizmatlar' : 'Xizmat tanlash', () => setServices(b), b.services?.length ? 'mini' : 'mini primary'), button(b.active ? 'Yopish' : 'Ochish', () => api(`branches/${b.id}`, { active: !b.active }).then(again), 'mini'))]))),
      panel('Xodimlar', button('Xodim qo\'shish', addStaff, 'mini primary'), table(['Xodim', 'Telegram', ''], o.staff.map((s) => [
        two(s.name, s.role === 'owner' ? 'Egasi' : `Operator, ${branchName(s.branch_id)}`),
        button(s.linked ? 'Ulangan' : 'Ulash', () => linkStaff(s), 'mini'),
        actions(s.role === 'operator' && button('PINni ko\'rish', () => showPin(s), 'mini primary'), button('PINni almashtirish', () => changePin(s), 'mini'),
          !s.me && button('O\'chirish', () => ask(`${s.name} o'chirilsinmi?`, [], 'O\'chirish', () => api(`staff/${s.id}`, null, { method: 'DELETE' }).then(again), 'U endi tizimga kira olmaydi, u bilan yozishma ham o\'chadi.'), 'mini danger'))]))),
      h('div', { class: 'op-grid' },
        panel('Klinika', null, form([{ name: 'name', label: 'Nomi', value: o.name, max: 60 }],
          'Saqlash', async (data) => {
            await api('settings', data);
            info = await api('info');
            await again();
            toast('Saqlandi.');
          })),
        panel('Telegram bot', o.bot && h('span', { class: 'badge live' }, `@${o.bot}`),
          h('p', { class: 'modal-sub' }, o.bot ? 'Bot ulangan. Tokenni almashtirish uchun yangisini kiriting.' : 'Bot ulanmagan. @BotFather da bot oching va tokenini shu yerga qo\'ying.'),
          form([{ name: 'token', type: 'password', label: 'Bot tokeni', hint: 'Token shifrlab saqlanadi va qayta ko\'rsatilmaydi.' }], o.bot ? 'Tokenni yangilash' : 'Botni ulash', async (data) => {
            const r = await api('bot', data);
            await again();
            toast(r.hook ? `@${r.username} ulandi, mini-ilova tugmasi qo'yildi.` : `@${r.username} saqlandi, lekin Telegram bu manzilga ulana olmadi. Bot faqat internetdagi manzilda ishlaydi.`);
          }))),
      panel('Operatorlardan oylik to\'lov', null,
        h('p', { class: 'modal-sub' }, 'Kartangiz va oylik summani yozing. Har bir operator buni o\'z oynasida ko\'radi. Muddat o\'tsa, sayt ishlayveradi, operatorga esa ish vaqtida har soatda Telegram xabar boradi (Xodimlar ro\'yxatida "Ulash" qilingan bo\'lsa).'),
        form([
          { name: 'card', label: 'Karta raqami', value: cardText(o.fee.card), inputmode: 'numeric', max: 19, required: false, placeholder: '8600 1234 5678 9012' },
          { name: 'holder', label: 'Karta egasi', value: o.fee.holder, max: 60, required: false },
          { name: 'amount', label: 'Oylik summa (so\'m)', value: o.fee.amount || '', inputmode: 'numeric', max: 13, required: false },
        ], 'Saqlash', async (data) => {
          await api('fee', data);
          await again();
          toast('Saqlandi. Operatorlar buni o\'z oynasida ko\'radi.');
        }),
        table(['Doktor', 'To\'lov', ''], o.branches.map((b) => [two(b.name, [operators(b).join(', ') || 'Operator yo\'q', o.fee.until[b.id] && `oxirgi muddat: ${o.fee.until[b.id]}`].filter(Boolean).join(' · ')), feeState(o.fee.until[b.id]), actions(button('+1 oy', () => paidMonth(b), 'mini primary'), button('Muddat', () => markPaid(b), 'mini'))])))));
  every(15, news);
  await news();
}

// ---------- Super admin ----------
async function adminView() {
  const { tenants } = await api('tenants');
  const port = location.port ? ':' + location.port : '';
  const add = () => ask('Yangi klinika', [
    { name: 'name', label: 'Klinika nomi', max: 60 },
    { name: 'slug', label: 'Manzili', max: 30, hint: `Lotin harflarida. Masalan: shifo, sayt manzili shifo${info.tail} bo'ladi.` },
    { name: 'branches', type: 'lines', label: 'Tish doktorlari', hint: 'Har qatorga bitta doktor ism-sharifi.' },
    { name: 'services', type: 'lines', label: 'Xizmatlar', required: false, hint: 'Har qatorga bittadan, oxirida necha daqiqa ketishi. Masalan: Tish olish 30. Qisqa ishlar navbatda oldinroq chaqiriladi.' },
    { ...PIN, label: 'Klinika egasining PINi' },
    { name: 'bot_token', type: 'password', label: 'Telegram bot tokeni', required: false, hint: 'Keyin klinika egasi ham qo\'sha oladi.' },
  ], 'Yaratish', async (data) => {
    const r = await api('tenants', data);
    await adminView();
    toast(r.hook === false ? 'Klinika yaratildi, lekin Telegram bu manzilga ulana olmadi.' : `Klinika tayyor: ${r.host}`);
  });
  const pay = (t) => ask(`${t.name}: to'lov`, [
    { name: 'amount', label: 'Summa, so\'m', inputmode: 'numeric' }, { name: 'paid_until', type: 'date', label: 'Xizmat muddati' },
  ], 'Saqlash', (data) => api(`tenants/${t.id}/payment`, { ...data, amount: data.amount.replace(/\s/g, '') }).then(adminView));
  const toggle = (t) => {
    const block = t.status === 'active';
    const run = () => api(`tenants/${t.id}/status`, { status: block ? 'blocked' : 'active' }).then(adminView);
    return block ? ask(`${t.name} bloklansinmi?`, [], 'Bloklash', run, 'Mijozlar navbat ololmaydi, xodimlar kira olmaydi. Ma\'lumot saqlanadi.') : run();
  };
  const sum = (key) => tenants.reduce((n, t) => n + t[key], 0);
  show('',
    h('div', { class: 'admin-head' }, h('div', {}, h('h2', {}, 'Klinikalar'), h('p', { class: 'sub' }, 'Barcha klinikalar bo\'yicha umumiy holat')),
      h('div', { class: 'admin-actions' }, button('Klinika qo\'shish', add, 'btn primary'), button('Chiqish', logout))),
    h('div', { class: 'kpi-grid' }, kpi('Klinikalar', tenants.length), kpi('Ochiq', tenants.filter((t) => t.status === 'active').length), kpi('Doktorlar', sum('branches')), kpi('Bugungi navbat', sum('today'))),
    tenants.length ? panel('Ro\'yxat', null, table(['Klinika', 'Holat', 'Doktor', 'Bugun', 'Bot', 'To\'langan', 'Eslatmalar ishi', ''], tenants.map((t) => [
      h('div', {}, h('strong', {}, t.name), h('a', { class: 'cell-sub', href: `${location.protocol}//${t.host}${port}`, target: '_blank', rel: 'noreferrer' }, t.host)),
      h('span', { class: `badge${t.status === 'active' ? ' live' : ''}` }, t.status === 'active' ? 'ochiq' : 'bloklangan'), t.branches, t.today,
      t.tg_bot_username ? `@${t.tg_bot_username}` : 'Yo\'q', t.paid_until || 'Yo\'q', t.cron_at ? new Date(t.cron_at).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' }) : 'Hali yo\'q',
      actions(button('To\'lov', () => pay(t), 'mini'), button(t.status === 'active' ? 'Bloklash' : 'Ochish', () => toggle(t), `mini${t.status === 'active' ? ' danger' : ''}`))])))
      : h('p', { class: 'empty-state' }, 'Hali klinika yo\'q. Birinchisini qo\'shing.'));
}

// ---------- Kirish va ishga tushish ----------
function lock(view, title, text, f) {
  const forgot = () => {
    const el = dialog('PIN kodni unutdingizmi?', h('p', { class: 'modal-sub' }, view === 'egasi'
      ? 'Egasining PINini faqat Navbat bot xizmati tiklay oladi. Bizga murojaat qiling.'
      : 'Klinika egasiga ayting. U "Egasi" bo\'limida, xodimlar ro\'yxatida sizga yangi PIN beradi.'), h('div', { class: 'modal-actions' }, closer(() => el)));
  };
  show(view, h('div', { class: 'lock' }, h('div', { class: 'lock-card' }, h('div', { class: 'lock-icon', 'aria-hidden': 'true' }, '🔐'), h('h2', {}, title), h('p', { class: 'lock-sub' }, text), form([f], 'Kirish', async (data) => {
    store.set('token', (await api('login', data)).token);
    await start();
  }), button('PIN kodni unutdim', forgot, 'btn ghost block'))));
}

const message = (title, text) => show('', h('div', { class: 'lock' }, h('div', { class: 'lock-card' }, h('h2', {}, title), h('p', { class: 'lock-sub' }, text))));

async function staffView(view) {
  const pinField = { ...PIN, label: 'PIN kod', hint: '', autocomplete: 'current-password' };
  const me = store.get('token') && (await api('me'));
  if (view === 'egasi' && me?.role !== 'owner') return lock(view, 'Egasi oynasi', 'Davom etish uchun egasining PIN kodini kiriting.', pinField);
  if (!me) return lock(view, 'Operator oynasi', 'Davom etish uchun PIN kodni kiriting.', pinField);
  return view === 'egasi' ? ownerView() : operatorView(me);
}

async function start() {
  try {
    info = await api('info');
    document.title = info.name || 'Navbat';
    const view = location.hash.slice(1);
    if (info.mode === 'admin') {
      if (store.get('token')) return await adminView();
      return lock('', 'Navbat boshqaruvi', 'Super admin paroli bilan kiring.', { name: 'password', type: 'password', label: 'Parol', autocomplete: 'current-password' });
    }
    if (info.mode === 'landing') return message('Tish klinikalari uchun onlayn navbat', 'Bu manzilda klinika topilmadi. Navbat olish uchun klinikangiz bergan havola yoki QR koddan kiring.');
    if (info.mode === 'blocked') return message(info.name, 'Onlayn navbat vaqtincha ishlamayapti. Klinikaga qo\'ng\'iroq qiling.');
    if (view === 'ekran') return await screenView();
    if (view === 'doktorlar') return promoView();
    if (view === 'operator' || view === 'egasi') return await staffView(view);
    return myTickets().length ? await customerTickets() : customerHome();
  } catch (e) {
    if (!expired(e)) show('', h('div', { class: 'empty-state' }, h('p', { role: 'alert' }, e.message), button('Qayta urinish', start, 'btn primary')));
  }
}

setTheme(store.get('theme') || 'light');
addEventListener('hashchange', start);
start();
