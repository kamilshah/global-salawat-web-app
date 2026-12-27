// Issue #13 local CPU probe. LOCAL NODE ONLY, NOT CLOUDFLARE. Synthetic inputs only. No dependencies.
// Measures CPU time (process.cpuUsage, user+system) separately from wall-clock (hrtime) per operation.
// Usage: node tests/synthetic-cpu-probe/probe.mjs [--reps=200] [--cold=20] [--json=path]
// Child mode (cold samples): node probe.mjs --child=<operation>
import { scryptSync, pbkdf2Sync, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { summarise } from './stats.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const t = a.replace(/^--/, ''); const i = t.indexOf('='); return i < 0 ? [t, true] : [t.slice(0, i), t.slice(i + 1)]; }));
const REPS = Number(args.reps ?? 200), COLD = Number(args.cold ?? 20);

// ASSUMED parameters. The sign-in library is not installed (no new dependency authorised) and its real
// parameters were not verified here. They are placeholders to size the question, not a measurement of it.
const SCRYPT = { N: 16384, r: 16, p: 1, keylen: 64, maxmem: 128 * 1024 * 1024 };
const PBKDF2_ITER = [10000, 100000]; // 100,000 is the commonly cited Workers WebCrypto ceiling: UNVERIFIED here
const salt = Buffer.from('0123456789abcdef'); // fixed synthetic salt, no real data
const password = 'synthetic-password-not-real';
const key = Buffer.alloc(32, 7);

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE entries(account TEXT, idem TEXT, n INTEGER, UNIQUE(account, idem)); CREATE TABLE totals(account TEXT PRIMARY KEY, n INTEGER NOT NULL);');
const ins = db.prepare('INSERT INTO entries(account, idem, n) VALUES (?,?,?) ON CONFLICT(account, idem) DO NOTHING');
const up = db.prepare('INSERT INTO totals(account, n) VALUES (?,?) ON CONFLICT(account) DO UPDATE SET n = n + excluded.n');
let seq = 0;

const OPS = {
  'scrypt-hash (assumed N=16384 r=16 p=1)': () => scryptSync(password, salt, SCRYPT.keylen, SCRYPT),
  'scrypt-verify (assumed params)': () => { const h = scryptSync(password, salt, SCRYPT.keylen, SCRYPT); return timingSafeEqual(h, h); },
  ...Object.fromEntries(PBKDF2_ITER.map((i) => [`pbkdf2-sha256 ${i} iterations`, () => pbkdf2Sync(password, salt, i, 32, 'sha256')])),
  'session token HMAC sign+verify': () => { const m = 'acct:1|exp:1'; const t = createHmac('sha256', key).update(m).digest(); return timingSafeEqual(t, createHmac('sha256', key).update(m).digest()); },
  'count submit: parse+validate JSON, 2 SQL statements': () => {
    const body = JSON.stringify({ idem: randomBytes(8).toString('hex'), n: 50 + (seq++ % 50) });
    const j = JSON.parse(body);
    if (!Number.isInteger(j.n) || j.n < 1 || j.n > 100000 || typeof j.idem !== 'string') throw new Error('invalid');
    ins.run('a1', j.idem, j.n); up.run('a1', j.n);
  },
};

function once(fn) {
  const c0 = process.cpuUsage(), t0 = process.hrtime.bigint();
  fn();
  const wall = Number(process.hrtime.bigint() - t0) / 1e6;
  const c = process.cpuUsage(c0);
  return { cpu: (c.user + c.system) / 1000, wall };
}

if (args.child) { // one cold sample in a fresh process
  const fn = Object.entries(OPS).find(([k]) => k === args.child)?.[1];
  if (!fn) { console.error('unknown op'); process.exit(2); }
  console.log(JSON.stringify(once(fn)));
  process.exit(0);
}

const self = fileURLToPath(import.meta.url);
const results = [];
for (const [name, fn] of Object.entries(OPS)) {
  for (let i = 0; i < 20; i++) fn(); // warm-up, discarded
  const warm = Array.from({ length: REPS }, () => once(fn));
  const cold = Array.from({ length: COLD }, () => {
    const r = spawnSync(process.execPath, ['--no-warnings', self, `--child=${name}`], { encoding: 'utf8' });
    return JSON.parse(r.stdout);
  });
  results.push({ name, warm: { cpu: summarise(warm.map((x) => x.cpu)), wall: summarise(warm.map((x) => x.wall)) },
                       cold: { cpu: summarise(cold.map((x) => x.cpu)), wall: summarise(cold.map((x) => x.wall)) } });
}
const fx = (n) => n.toFixed(2);
console.log(`node ${process.version} ${process.platform}/${process.arch}; reps=${REPS}, cold=${COLD}; LOCAL, NOT CLOUDFLARE\n`);
console.log('| Operation | Mode | n | CPU p50 | CPU p95 | CPU p99 | CPU max | Wall p50 | Wall p95 | Wall max |\n|---|---|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const r of results) for (const m of ['warm', 'cold']) {
  const c = r[m].cpu, w = r[m].wall;
  console.log(`| ${r.name} | ${m} | ${c.n} | ${fx(c.p50)} | ${fx(c.p95)} | ${fx(c.p99)} | ${fx(c.max)} | ${fx(w.p50)} | ${fx(w.p95)} | ${fx(w.max)} |`);
}
if (args.json) writeFileSync(args.json, JSON.stringify({ node: process.version, reps: REPS, cold: COLD, results }, null, 2));
