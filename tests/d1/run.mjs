// `npm run test:d1`: the tests of the server on D1's own engine, on this machine (Node.js 22.19 or later, as wrangler asks).
// First, once: `npm ci --prefix tools/deploy --ignore-scripts`.
// Not here: the 12,000 random steps of the shared total, which take too long on this engine, and the tests that remove a protection
// from a copy. They run on local SQLite, in `npm test`.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const FILES = [
  'd1/only-d1.mjs', 'additions/additions.test.mjs', 'additions/schema.test.mjs', 'd1/worker.mjs', 'db/groups.test.mjs', 'db/about.test.mjs', 'groups/about.test.mjs', 'db/reports.test.mjs', 'groups/report.test.mjs', 'operator/operator.test.mjs', 'operator/measures.test.mjs', 'operator/hide.test.mjs', 'operator/suspend.test.mjs', 'groups/switches.test.mjs', 'groups/consent.test.mjs', 'db/public.test.mjs', 'groups/public.test.mjs', 'groups/figures.test.mjs', 'groups/joining.test.mjs', 'groups/owners.test.mjs', 'groups/counting.test.mjs', 'groups/history.test.mjs', 'db/delete-group.test.mjs', 'deletion/groups.test.mjs', 'submissions/accept.test.mjs', 'submissions/correct.test.mjs', 'submissions/read.test.mjs', 'submissions/oracle.test.mjs', 'groups/withdrawal.test.mjs',
  'signin/signin.test.mjs', 'signin/account.test.mjs', 'signin/display-name.test.mjs', 'deletion/steps.test.mjs', 'deletion/server.test.mjs',
  'total/batch.test.mjs', 'total/read.test.mjs', 'total/people.test.mjs',
].map((file) => fileURLToPath(new URL(`../${file}`, import.meta.url)));

const { status } = spawnSync(process.execPath, ['--import', new URL('./lib/instead.mjs', import.meta.url).href, '--test', ...process.argv.slice(2), ...FILES], { stdio: 'inherit', env: { GROUP_HISTORIES: '3', ...process.env } });
process.exitCode = status ?? 1;
