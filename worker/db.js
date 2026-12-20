// Yagona ma'lumot qatlami. env.DB faqat shu faylda ishlatiladi (buni test tekshiradi).
const TABLES = ['branches', 'staff', 'tickets', 'settings', 'sessions', 'push_subs',
  'payments', 'receipts', 'tg_users', 'messages', 'chats', 'counters', 'ratings', 'notes', 'tg_lang', 'debts'];

function ident(name) {
  if (!/^[a-z_]+$/.test(name)) throw new Error('db: ustun nomi noto\'g\'ri');
  return name;
}

function table(name) {
  if (!TABLES.includes(name)) throw new Error('db: noma\'lum jadval');
  return name;
}

// Shart qavs ichiga olinadi; undan chiqib ketadigan yozuv rad etiladi
function where(cond) {
  let depth = 0;
  for (const c of cond) {
    if (c === '(') depth++;
    if (c === ')' && --depth < 0) throw new Error('db: qavslar noto\'g\'ri');
  }
  if (depth || /;|--|\/\*|\bselect\b/i.test(cond)) throw new Error('db: shart ruxsat etilmagan');
  return cond ? ` AND (${cond})` : '';
}

function ending(tail) {
  if (tail && !/^(ORDER BY [a-z_, ]+?( DESC)?)?( ?LIMIT \d+)?$/.test(tail)) throw new Error('db: tartib noto\'g\'ri');
  return tail ? ' ' + tail : '';
}

export function db(env, tenantId) {
  if (typeof tenantId !== 'string' || !tenantId) throw new Error('db: klinika aniqlanmagan');
  const run = (sql, params) => env.DB.prepare(sql).bind(tenantId, ...params);

  const api = {
    async all(name, cond = '', params = [], tail = '') {
      const sql = `SELECT * FROM ${table(name)} WHERE tenant_id = ?${where(cond)}${ending(tail)}`;
      return (await run(sql, params).all()).results;
    },

    async get(name, cond, params = []) {
      return (await api.all(name, cond, params, 'LIMIT 1'))[0] || null;
    },

    // ignore: takror yozuv xato emas, shunchaki 0 qaytadi
    async insert(name, row, { ignore = false } = {}) {
      if ('tenant_id' in row) throw new Error('db: tenant_id qo\'lda berilmaydi');
      const keys = Object.keys(row).map(ident);
      const sql = `INSERT ${ignore ? 'OR IGNORE ' : ''}INTO ${table(name)} (tenant_id, ${keys.join(', ')})
        VALUES (?${', ?'.repeat(keys.length)})`;
      return (await run(sql, Object.values(row)).run()).meta.changes;
    },

    async update(name, row, cond, params = []) {
      if ('tenant_id' in row) throw new Error('db: tenant_id o\'zgartirilmaydi');
      if (!cond) throw new Error('db: UPDATE uchun shart kerak');
      const set = Object.keys(row).map((k, i) => `${ident(k)} = ?${i + 2}`).join(', ');
      const sql = `UPDATE ${table(name)} SET ${set} WHERE tenant_id = ?1${where(cond)}`;
      return (await run(sql, [...Object.values(row), ...params]).run()).meta.changes;
    },

    async del(name, cond, params = []) {
      if (!cond) throw new Error('db: DELETE uchun shart kerak');
      const sql = `DELETE FROM ${table(name)} WHERE tenant_id = ?${where(cond)}`;
      return (await run(sql, params).run()).meta.changes;
    },

    // Murakkab o'qish. Jadvallar o'rniga faqat shu klinika qatorlari ko'rinadi (WITH),
    // JOIN/UNION da tenant_id ham yozilmagan bo'lsa so'rov umuman bajarilmaydi.
    async select(sql, params = []) {
      if (!/^\s*select\b/i.test(sql) || /;|--|\/\*|\bmain\b|\btemp\b|\bsqlite_|\btenants\b|["`[]/i.test(sql)) {
        throw new Error('db: so\'rov ruxsat etilmagan');
      }
      if (/\b(join|union|except|intersect)\b|\(\s*select\b|,\s*[a-z_]+\s+where/i.test(sql) && !/\btenant_id\b/.test(sql)) {
        throw new Error('db: murakkab so\'rovda tenant_id yozilmagan');
      }
      const used = TABLES.filter((t) => new RegExp(`\\b${t}\\b`, 'i').test(sql));
      if (!used.length) throw new Error('db: jadval topilmadi');
      const scope = used.map((t) => `${t} AS NOT MATERIALIZED (SELECT * FROM main.${t} WHERE tenant_id = ?1)`);
      return (await run(`WITH ${scope.join(', ')} ${sql}`, params).all()).results;
    },

    async setting(key, value) {
      if (value === undefined) return (await api.get('settings', 'key = ?', [key]))?.value ?? null;
      await run(`INSERT INTO settings (tenant_id, key, value) VALUES (?, ?, ?)
        ON CONFLICT (tenant_id, key) DO UPDATE SET value = excluded.value`, [key, value]).run();
      return value;
    },

    // Hisoblagichni bittaga oshiradi; muddati o'tgan bo'lsa 1 dan boshlaydi
    async bump(key, seconds) {
      const now = Date.now();
      const row = await run(`INSERT INTO counters (tenant_id, key, n, expires_at) VALUES (?1, ?2, 1, ?3)
        ON CONFLICT (tenant_id, key) DO UPDATE SET
          n = CASE WHEN expires_at < ?4 THEN 1 ELSE n + 1 END,
          expires_at = CASE WHEN expires_at < ?4 THEN ?3 ELSE expires_at END
        RETURNING n`, [key, now + seconds * 1000, now]).first();
      return row.n;
    },
  };
  return api;
}

// Klinikalar ro'yxati (tenants). Klinika ichidagi ma'lumotga bu yerdan yozib bo'lmaydi.
export function platform(env) {
  const q = (sql, ...params) => env.DB.prepare(sql).bind(...params);
  return {
    byHost: (domain, slug) => q('SELECT * FROM tenants WHERE domain = ? OR slug = ?', domain, slug).first(),
    byId: (id) => q('SELECT * FROM tenants WHERE id = ?', id).first(),
    count: async () => (await q('SELECT COUNT(*) AS n FROM tenants').first()).n,
    byBot: (botId) => q('SELECT * FROM tenants WHERE tg_bot_id = ?', botId).first(),
    async list(day) {
      return (await q(`SELECT t.id, t.slug, t.name, t.plan, t.status, t.paid_until, t.tg_bot_username, t.cron_at,
        (SELECT COUNT(*) FROM branches b WHERE b.tenant_id = t.id) AS branches,
        (SELECT COUNT(*) FROM tickets k WHERE k.tenant_id = t.id AND k.day = ?) AS today
        FROM tenants t ORDER BY t.created_at`, day).all()).results;
    },
    insert(row) {
      const keys = Object.keys(row).map(ident);
      return q(`INSERT INTO tenants (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, ...Object.values(row)).run();
    },
    update(id, row) {
      const set = Object.keys(row).map((k) => `${ident(k)} = ?`).join(', ');
      return q(`UPDATE tenants SET ${set} WHERE id = ?`, ...Object.values(row), id).run();
    },
    // Fon vazifasi uchun eng uzoq kutgan klinikalar
    async due(limit) {
      return (await q(`SELECT * FROM tenants WHERE status = 'active' ORDER BY cron_at LIMIT ?`, limit).all()).results;
    },
  };
}
