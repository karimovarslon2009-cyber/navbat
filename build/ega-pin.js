// Egasi hali yo'q klinikaga birinchi PINni qo'yadi. PIN shu kompyuterda xeshlanadi,
// bazaga faqat xeshi yoziladi; PINning o'zi hech qayerga saqlanmaydi.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { pin } from '../worker/auth.js';
import { id, pinHash } from '../worker/util.js';

const SLUG = 'shifo';
const env = { APP_SECRET: /^APP_SECRET=(.*)$/m.exec(readFileSync('.prod.vars', 'utf8'))[1].trim() };

function sql(command) {
  const r = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'd1', 'execute', 'DB', '--remote', '--json', '--command', command],
    { encoding: 'utf8', env: { ...process.env, CI: '1' } });
  if (r.status !== 0) throw new Error('Bazaga ulanib bo\'lmadi. Internetni tekshirib, qayta urinib ko\'ring.');
  return JSON.parse(r.stdout.slice(r.stdout.indexOf('[')))[0];
}

// Yozilgan raqamlar ekranda yulduzcha bo'lib ko'rinadi
const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
let hide = false;
rl._writeToOutput = (s) => rl.output.write(hide ? s.replace(/[^\r\n]/g, '*') : s);
const ask = (question) => new Promise((ok) => {
  rl.question(question, (answer) => {
    hide = false;
    ok(answer.trim());
  });
  hide = true;
});

try {
  const found = sql(`SELECT t.id, (SELECT COUNT(*) FROM staff s WHERE s.tenant_id = t.id AND s.role = 'owner') AS owners FROM tenants t WHERE t.slug = '${SLUG}'`).results[0];
  if (!found) throw new Error('Klinika topilmadi.');
  if (found.owners) throw new Error('Bu klinikada ega allaqachon bor. PINni "Egasi" bo\'limida almashtiring.');
  console.log('Klinika egasi uchun PIN o\'ylab toping: 8 tadan 12 tagacha raqam, oson bo\'lmasin.\n');
  const first = pin(await ask('PIN: '));
  if ((await ask('PINni yana bir marta: ')) !== first) throw new Error('Ikki PIN bir xil emas. Qayta urinib ko\'ring.');
  const hash = await pinHash(env, found.id, first);
  sql(`INSERT INTO staff (tenant_id, id, name, role, pin_hash) VALUES ('${found.id}', '${id()}', 'Egasi', 'owner', '${hash}')`);
  console.log('\nTAYYOR. Endi https://navbat-bot.uzbecoder.workers.dev/#egasi ga shu PIN bilan kiring.');
} catch (e) {
  console.log('\n' + e.message);
}
rl.close();
