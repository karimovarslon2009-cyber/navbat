// Navbat uchun alohida Cloudflare hisobiga kirish. Kirish ma'lumoti alohida papkada turadi,
// shuning uchun kompyuterdagi boshqa loyihalarning ulanishiga tegilmaydi.
import { execFileSync, spawn } from 'node:child_process';
import { join } from 'node:path';

const env = { ...process.env, XDG_CONFIG_HOME: join(process.env.APPDATA, 'navbat-cf') };
const p = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'login', '--browser=false',
  '--scopes', 'account:read', 'user:read', 'workers:write', 'workers_scripts:write', 'd1:write'], { env });

let out = '';
let copied = false;
function read(chunk) {
  out += chunk;
  const url = /https:\/\/dash\.cloudflare\.com\/oauth2\/auth\S+(?=\s)/.exec(out)?.[0];
  if (!url || copied) return;
  copied = true;
  if (process.env.SINOV) {
    console.log('manzil olindi');
    p.kill();
    return;
  }
  execFileSync('clip', { input: url });
  console.log(`
Kirish manzili nusxalandi.

  1. Yangi hisobingiz ochiq turgan YASHIRIN oynaga o'ting.
  2. Manzil qatorini bosing, Ctrl+V, keyin Enter.
  3. "Allow" tugmasini bosing.

2 daqiqa kutaman...`);
}
p.stdout.on('data', read);
p.stderr.on('data', read);
p.on('close', () => {
  if (process.env.SINOV) return;
  console.log(/Successfully logged in/i.test(out)
    ? '\nTAYYOR. Yangi hisobga kirildi. Endi oynani yopishingiz mumkin.'
    : '\nKirilmadi. Bu oynani yopib, kirish.bat ni qaytadan bosing.');
});
