// Umumiy yordamchilar: xatolar, vaqt, shifrlash
export class Fail extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Manzilning klinika nomidan keyingi qismi: ".navbat.uz" yoki "-navbat-bot.hisob.workers.dev"
export const hostTail = (env) => env.HOST_TAIL || `.${env.BASE_DOMAIN}`;

export const id = () => crypto.randomUUID().replaceAll('-', '');
const DAY = 86400000;
// Toshkent vaqti (UTC+5) bo'yicha sana; shift: necha kun keyin/oldin
export const today = (shift = 0) => new Date(Date.now() + 5 * 3600000 + shift * DAY).toISOString().slice(0, 10);
// Toshkentdagi soat, masalan 14:05; shift: necha daqiqa keyin
export const clock = (shift = 0) => new Date(Date.now() + 5 * 3600000 + shift * 60000).toISOString().slice(11, 16);
export const hour = () => new Date(Date.now() + 5 * 3600000).getUTCHours();

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (buf) => b64(buf).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');

export const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));

async function hmacRaw(key, text) {
  const raw = typeof key === 'string' ? enc.encode(key) : key;
  const k = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(text));
}

function secret(env) {
  if (!env.APP_SECRET || env.APP_SECRET.length < 32) throw new Error('APP_SECRET sozlanmagan');
  return env.APP_SECRET;
}

export const pinHash = async (env, tenantId, pin) => hex(await hmacRaw(secret(env), `pin|${tenantId}|${pin}`));

// Uzunligi bir xil xeshlar solishtiriladi: javob vaqti parolni oshkor qilmaydi
export async function same(a, b) {
  const [x, y] = await Promise.all([sha256(String(a)), sha256(String(b))]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

async function aesKey(env) {
  const raw = await hmacRaw(secret(env), 'bot-token');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

// Klinika ID si shifrga bog'lanadi: token boshqa klinika qatoriga ko'chirilsa ochilmaydi
export async function encrypt(env, tenantId, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(tenantId) }, await aesKey(env), enc.encode(text));
  return `${b64(iv)}.${b64(data)}`;
}

export async function decrypt(env, tenantId, text) {
  const [iv, data] = text.split('.').map(unb64);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(tenantId) }, await aesKey(env), data);
  return new TextDecoder().decode(plain);
}

// Telegram mini-ilovadan kelgan foydalanuvchi haqiqiyligini shu klinika boti tokeni bilan tekshiradi
export async function miniAppUser(token, initData) {
  const data = new URLSearchParams(initData);
  const hash = data.get('hash') || '';
  data.delete('hash');
  const text = [...data].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const good = hex(await hmacRaw(await hmacRaw('WebAppData', token), text));
  if (!(await same(good, hash)) || Date.now() / 1000 - Number(data.get('auth_date')) > 86400) return null;
  return JSON.parse(data.get('user') || 'null');
}

// Brauzer bildirishnomasi kaliti (VAPID)
export function vapidPublic(env) {
  if (!env.VAPID_JWK) return null;
  const { x, y } = JSON.parse(env.VAPID_JWK);
  const raw = (s) => unb64(s.replaceAll('-', '+').replaceAll('_', '/'));
  return b64url(new Uint8Array([4, ...raw(x), ...raw(y)]));
}

export async function vapidHeader(env, endpoint) {
  const jwk = JSON.parse(env.VAPID_JWK);
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const part = (o) => b64url(enc.encode(JSON.stringify(o)));
  const body = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({
    aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: `https://${env.BASE_DOMAIN}`,
  })}`;
  const sign = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(body));
  return `vapid t=${body}.${b64url(sign)}, k=${vapidPublic(env)}`;
}

// So'rov tanasi: faqat JSON obyekt
export async function body(req) {
  const raw = await req.text();
  if (raw.length > 100000) throw new Fail(413, 'So\'rov juda katta.');
  let data = null;
  try {
    data = JSON.parse(raw);
  } catch {
    // pastda bitta xato bilan qaytadi
  }
  if (!data || typeof data !== 'object') throw new Fail(400, 'So\'rov noto\'g\'ri.');
  return data;
}

// IPv6 da bitta foydalanuvchi butun /64 blokka ega, shuning uchun faqat boshi olinadi
export function clientIp(req) {
  const s = req.headers.get('cf-connecting-ip') || 'local';
  return s.includes(':') ? s.split(':').slice(0, 4).join(':') : s;
}
