// Switches which database the backend and Prisma use:  node scripts/db-mode.mjs local|supabase   (or npm run db:local / db:supabase)
// It rewrites DATABASE_URL and DIRECT_URL in backend/.env from the saved profiles in the same file:
//   LOCAL_DATABASE_URL          your own Postgres
//   SUPABASE_DATABASE_URL       Supabase pooled address (port 6543), used by the running app
//   SUPABASE_DIRECT_URL         Supabase direct address (port 5432), used by migrations
// Restart the backend afterwards. Nothing is printed that contains a password.
import { readFileSync, writeFileSync } from 'node:fs';

const mode = process.argv[2];
if (!['local', 'supabase'].includes(mode)) { console.error('Usage: node scripts/db-mode.mjs local|supabase'); process.exit(1); }
const file = new URL('../.env', import.meta.url);
let text = readFileSync(file, 'utf8');
const get = (k) => text.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim();
const set = (k, v) => { text = new RegExp(`^${k}=`, 'm').test(text) ? text.replace(new RegExp(`^${k}=.*$`, 'm'), `${k}=${v}`) : `${text.trimEnd()}\n${k}=${v}\n`; };

const pick = mode === 'local'
  ? { url: get('LOCAL_DATABASE_URL'), direct: get('LOCAL_DATABASE_URL') }
  : { url: get('SUPABASE_DATABASE_URL'), direct: get('SUPABASE_DIRECT_URL') };
if (!pick.url || !pick.direct) { console.error(`The ${mode} profile is missing from backend/.env (see .env.example).`); process.exit(1); }
set('DB_MODE', mode); set('DATABASE_URL', pick.url); set('DIRECT_URL', pick.direct);
writeFileSync(file, text);
const host = (u) => u.replace(/"/g, '').replace(/^[a-z]+:\/\/[^@]*@/, '').replace(/[/?].*$/, '');
console.log(`Database mode: ${mode}\n  app:        ${host(pick.url)}\n  migrations: ${host(pick.direct)}\nRestart the backend.`);
