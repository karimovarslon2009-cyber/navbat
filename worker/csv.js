// CSV jadvallar: egasi yuklab oladi va har hafta Telegramga zaxira nusxa sifatida boradi
const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // Excel buni formula deb bajarmasin
  return `"${s.replaceAll('"', '""')}"`;
};

const QUERIES = {
  receipts: `SELECT r.day AS sana, b.name AS doktor, r.amount AS summa, r.method AS usul FROM receipts r
    LEFT JOIN branches b ON b.tenant_id = r.tenant_id AND b.id = r.branch_id ORDER BY r.created_at DESC LIMIT 50000`,
  tickets: `SELECT t.day AS sana, t.slot AS vaqt, b.name AS doktor, t.number AS raqam, t.name AS ism, t.phone AS telefon, t.service AS xizmat, t.status AS holat
    FROM tickets t LEFT JOIN branches b ON b.tenant_id = t.tenant_id AND b.id = t.branch_id ORDER BY t.created_at DESC LIMIT 50000`,
  notes: `SELECT date(n.created_at / 1000 + 18000, 'unixepoch') AS sana, b.name AS doktor, n.phone AS telefon, n.text AS izoh
    FROM notes n LEFT JOIN branches b ON b.tenant_id = n.tenant_id AND b.id = n.branch_id ORDER BY n.created_at DESC LIMIT 50000`,
};

export async function csvText(d, kind) {
  const rows = await d.select(QUERIES[kind] || QUERIES.tickets);
  const head = Object.keys(rows[0] || { sana: '' });
  return '﻿' + [head, ...rows.map((r) => head.map((k) => r[k]))].map((r) => r.map(csvCell).join(';')).join('\r\n');
}
