// Ega va operator yozishmasi. Suhbatni faqat ikki ishtirokchisi ko'radi: boshqa operator ham, boshqa ega ham o'qiy olmaydi.
import { send } from './notify.js';
import { text } from './tickets.js';
import { body, Fail, id } from './util.js';

export const unread = async (d, me) => (await d.select('SELECT COUNT(*) AS n FROM chats WHERE to_id = ? AND seen = 0', [me.id]))[0].n;

export async function chatApi(req, env, ctx, tenant, d, path, me) {
  if (path === '/api/chats' && req.method === 'GET') {
    const fresh = await d.select('SELECT from_id, COUNT(*) AS n FROM chats WHERE to_id = ? AND seen = 0 GROUP BY from_id', [me.id]);
    const people = await d.all('staff', 'role <> ?', [me.role], 'ORDER BY name');
    return { people: people.map((p) => ({ id: p.id, name: p.name, unread: fresh.find((f) => f.from_id === p.id)?.n || 0 })) };
  }
  const [, peerId] = /^\/api\/chats\/(\w+)$/.exec(path) || [];
  if (!peerId) return null;
  // Suhbat har doim "men va u": so'rovda boshqa ikki odamning suhbatini so'rab bo'lmaydi
  const peer = await d.get('staff', 'id = ? AND role <> ?', [peerId, me.role]);
  if (!peer) throw new Fail(404, 'Xodim topilmadi.');

  if (req.method === 'POST') {
    const message = text((await body(req)).text, 1000, 'Xabar');
    await d.insert('chats', { id: id(), from_id: me.id, to_id: peer.id, text: message, created_at: Date.now() });
    // Telegramga matn ketmaydi: telefon ekranida begona odam o'qib qolmasin
    if (peer.tg_id) ctx.waitUntil(send(env, tenant, peer.tg_id, `${me.name} sizga xabar yozdi. O'qish uchun tizimga kiring.`));
  }
  await d.update('chats', { seen: 1 }, 'to_id = ? AND from_id = ? AND seen = 0', [me.id, peer.id]);
  const rows = await d.all('chats', '(to_id = ? AND from_id = ?) OR (to_id = ? AND from_id = ?)', [me.id, peer.id, peer.id, me.id], 'ORDER BY created_at DESC LIMIT 100');
  return { messages: rows.reverse().map((m) => ({ id: m.id, text: m.text, mine: m.from_id === me.id, at: m.created_at })) };
}
