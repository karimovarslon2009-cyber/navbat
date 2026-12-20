// Vaqtga yozilish: filial ish vaqtidan bo'sh vaqtlar va chaqirish tartibi
import { clock, Fail, today } from './util.js';

export const BOOK_DAYS = 7; // bugundan boshlab necha kunga yozilsa bo'ladi
const WEEK = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];

const dateName = (day) => `${Number(day.slice(8))}-${MONTHS[Number(day.slice(5, 7)) - 1]}`;
const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const time = (m) => [Math.floor(m / 60), m % 60].map((n) => String(n).padStart(2, '0')).join(':');

export const days = () => Array.from({ length: BOOK_DAYS }, (_, i) => {
  const day = today(i);
  return { day, date: dateName(day), name: ['Bugun', 'Ertaga'][i] || WEEK[new Date(day).getUTCDay()] };
});

// Mijozga ko'rinadigan kelish vaqti: "15:00" yoki "5-dekabr, 15:00". Jonli navbatda bo'sh.
export const when = (t) => (t.slot && t.day !== today() ? `${dateName(t.day)}, ${t.slot}` : t.slot);

export const isClosed = (branch, day = today()) => branch.days_off.includes(new Date(day).getUTCDay());

// Bugungi ish vaqti tugagan: jonli navbat berilmaydi, boshqa kunga yozilsa bo'ladi
export const isOver = (branch) => clock() >= branch.open_to;

export function mustBeOpen(branch) {
  if (isClosed(branch)) throw new Fail(409, 'Bugun dam olish kuni. Saytda boshqa kunga yozilishingiz mumkin.');
  if (isOver(branch)) throw new Fail(409, 'Bugungi qabul tugadi. Saytda boshqa kunga yozilishingiz mumkin.');
}

export function workHours(b) {
  const row = {
    open_from: String(b.open_from), open_to: String(b.open_to), slot_minutes: Number(b.slot_minutes),
    days_off: [...new Set(String(b.days_off ?? '').match(/[0-6]/g))].sort().join(''),
  };
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!time.test(row.open_from) || !time.test(row.open_to)) throw new Fail(400, 'Vaqtni 09:00 ko\'rinishida yozing.');
  if (!Number.isInteger(row.slot_minutes) || row.slot_minutes < 5 || row.slot_minutes > 120) throw new Fail(400, 'Bir mijozga 5 tadan 120 tagacha daqiqa ajrating.');
  if (minutes(row.open_to) - minutes(row.open_from) < row.slot_minutes) throw new Fail(400, 'Ish tugashi boshlanishidan keyin bo\'lsin.');
  return row;
}

// Yaqin kunlar va har birida shu uzunlikdagi xizmat sig'adigan bo'sh vaqtlar
// Bitta aniq kun va vaqt bo'shmi (doktor bir necha qabulni oldindan yozganda, 7 kundan uzoqqa ham)
export async function slotFree(d, branch, day, slot, length = 0) {
  if (isClosed(branch, day)) return false;
  const step = branch.slot_minutes;
  const m = minutes(slot);
  const need = Math.max(step, length);
  if (m < minutes(branch.open_from) || m + need > minutes(branch.open_to)) return false;
  const busy = await d.all('tickets', 'branch_id = ? AND day = ? AND slot <> ? AND status IN (?, ?)', [branch.id, day, '', 'waiting', 'called']);
  return !busy.some((t) => m < minutes(t.slot) + Math.max(step, t.minutes) && minutes(t.slot) < m + need);
}

export async function freeDays(d, branch, length = 0) {
  const busy = await d.all('tickets', 'branch_id = ? AND day >= ? AND slot <> ? AND status IN (?, ?)', [branch.id, today(), '', 'waiting', 'called']);
  const step = branch.slot_minutes;
  const need = Math.max(step, length);
  const all = [];
  for (let m = minutes(branch.open_from); m + need <= minutes(branch.open_to); m += step) all.push(m);
  return days().map((x, i) => {
    const taken = busy.filter((t) => t.day === x.day).map((t) => [minutes(t.slot), minutes(t.slot) + Math.max(step, t.minutes)]);
    const closed = isClosed(branch, x.day);
    return { ...x, closed, over: !i && isOver(branch), free: closed ? [] : all.filter((m) => (i || time(m) > clock()) && !taken.some(([from, to]) => m < to && from < m + need)).map(time) };
  });
}

// Kutayotganlar chaqirish tartibida: vaqti kelgan yozilganlar, jonli navbat, oxirida vaqti kelmaganlar (due = 0).
// Jonli navbatda o'rin = kelgan vaqt + 2 x xizmat davomiyligi: qisqa ish oldinroq o'tadi, lekin uzoq ishga kelgan odamdan
// 2 soat keyin kelgan kishi hech qachon oldinga o'ta olmaydi (davomiylik 60 daqiqagacha hisoblanadi).
// Chaqirilib "Kechikaman" degan mijoz (called_at bor) oxirga tushmaydi: navbat boshida turadi, kelishi bilan chaqiriladi.
export const line = (d, branchId, day = today()) => d.select(`SELECT *, slot <= ? AS due FROM tickets
  WHERE branch_id = ? AND day = ? AND status = 'waiting' ORDER BY due DESC, called_at IS NULL, slot = '', slot, created_at + MIN(minutes, 60) * 120000, number`, [day === today() ? clock() : '', branchId, day]);
