// Maxfiy kalitlarni bir marta yaratadi. Fayl bor bo'lsa tegmaydi.
import { existsSync, writeFileSync } from 'node:fs';
import { randomBytes, generateKeyPairSync } from 'node:crypto';

function secrets(extra = '') {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const { kty, crv, x, y, d } = privateKey.export({ format: 'jwk' });
  return `APP_SECRET=${randomBytes(32).toString('hex')}
SUPER_PASSWORD=${randomBytes(9).toString('hex')}
VAPID_JWK='${JSON.stringify({ kty, crv, x, y, d })}'
${extra}`;
}

// .dev.vars — shu kompyuterda sinash uchun, .prod.vars — internetga chiqarish uchun
if (!existsSync('.dev.vars')) writeFileSync('.dev.vars', secrets('BASE_DOMAIN=localhost\n'));
if (!existsSync('.prod.vars')) writeFileSync('.prod.vars', secrets());
