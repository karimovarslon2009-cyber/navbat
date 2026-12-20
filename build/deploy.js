// Internetga chiqarish: bitta sayt — https://navbat-bot.<hisob>.workers.dev
// Sayt bazadagi klinika bilan tenants.domain orqali bog'langan. Alohida boshqaruv paneli chiqarilmaydi.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const NAME = 'navbat-bot';
const ACCOUNT = /BASE_DOMAIN = "([^"]+)"/.exec(readFileSync('wrangler.toml', 'utf8'))[1];
const TAIL = `.${ACCOUNT}`;

// Boshqaruv paneli paroli bu saytga berilmaydi; panel manzili hech qayerga chiqarilmagan
const dir = mkdtempSync(join(tmpdir(), 'navbat-'));
const secrets = join(dir, 'secrets.env');
writeFileSync(secrets, readFileSync('.prod.vars', 'utf8').split('\n').filter((l) => !l.startsWith('SUPER_PASSWORD=')).join('\n'));

try {
  const r = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'deploy', '--name', NAME, '--env', '',
    '--secrets-file', secrets, '--var', `HOST_TAIL:${TAIL}`, '--var', `ADMIN_HOST:admin-${NAME}${TAIL}`],
  { encoding: 'utf8', env: { ...process.env, CI: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  if (r.status !== 0) {
    console.error(r.stdout, r.stderr);
    process.exitCode = 1;
  } else {
    console.log(`${NAME}: ${/https:\/\/\S+workers\.dev/.exec(r.stdout)?.[0] || 'chiqarildi'}`);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
