const { readFileSync, writeFileSync } = require('node:fs');
const { randomBytes } = require('node:crypto');
const secret = () => randomBytes(32).toString('hex');
const env = readFileSync('.env.example', 'utf8')
  .replace('replace-with-random-secret-of-32-bytes', secret())
  .replace('replace-with-local-password', secret().slice(0, 20))
  .replace('cinema_local_password', secret());
writeFileSync('.env', env, { flag: 'wx', mode: 0o600 });
console.log('Created .env with local credentials.');
