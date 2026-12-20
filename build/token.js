// Yangi Cloudflare hisobining API tokenini shu kompyuterga saqlaydi (loyiha papkasiga emas).
// Token ekranda ko'rinmaydi va hech qayerga chiqarilmaydi.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const dir = join(process.env.APPDATA, 'navbat-cf');
const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
let hide = false;
rl._writeToOutput = (s) => rl.output.write(hide ? s.replace(/[^\r\n]/g, '*') : s);
rl.question('Cloudflare tokenini shu yerga qo\'ying (sichqonchaning o\'ng tugmasi), keyin Enter: ', async (answer) => {
  hide = false;
  rl.close();
  const token = answer.trim();
  const r = await fetch('https://api.cloudflare.com/client/v4/user/tokens/verify', { headers: { authorization: `Bearer ${token}` } }).then((x) => x.json()).catch(() => null);
  if (!r?.success) return console.log('\nToken ishlamadi. Uni qaytadan nusxalab, token.bat ni yana bosing.');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'token'), token);
  console.log('\nTAYYOR. Token saqlandi. Endi oynani yopishingiz mumkin.');
});
hide = true;
