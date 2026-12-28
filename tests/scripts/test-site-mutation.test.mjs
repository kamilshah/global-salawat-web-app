// Removes one protection of scripts/private-site.mjs or its workflow at a time, in a throwaway copy, and checks that the named test fails.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const COPIED = ['package.json', 'scripts/private-site.mjs', '.github/workflows/test-site.yml', 'src/site/wrangler.jsonc', 'tests/scripts/test-site.test.mjs'];
const [STOPS, RESTORE, TIME, PLAIN, FAILURE, SHOWN, FIRST, START, KEY] = ['with any other database', 'a restore first closes', 'a restore needs a time', 'without the key', 'a site that lets somebody in', 'neither the address', 'the first time it makes', 'the workflow starts only by hand', 'the key is given to one step'];
const WORKER = 'with any Worker in the account but its own';
const [SCRIPT, WORKFLOW] = ['scripts/private-site.mjs', '.github/workflows/test-site.yml'];
const REMOVALS = [
  [SCRIPT, 'another database', 'if (there.length !== own.filter(Boolean).length) throw', 'if (false) throw', STOPS],
  [SCRIPT, 'another Worker', '.some((w) => w.name !== NAME)) throw', '.some(() => false)) throw', WORKER],
  [SCRIPT, 'half of its databases', 'if (there.length === 1) throw', 'if (false) throw', STOPS],
  [SCRIPT, 'in the EU', "jurisdiction !== 'eu') throw", 'jurisdiction === 0) throw', STOPS],
  [SCRIPT, 'made in the EU', "{ name, jurisdiction: 'eu' }", '{ name }', FIRST],
  [SCRIPT, 'closed for a restore', "what === 'open' ? 'yes' : 'no'", "what !== 'closed' ? 'yes' : 'no'", RESTORE],
  [SCRIPT, 'only the main database', '/d1/database/${ids[0]}/time_travel', '/d1/database/${ids[1]}/time_travel', RESTORE],
  [SCRIPT, 'prepared after a restore', '      prepare(); // what', '      // what', RESTORE],
  [SCRIPT, 'the time', "if (what === 'restore' && !(back <= now && back > now - KEPT)) throw", 'if (false) throw', TIME],
  [SCRIPT, 'something to restore', "if (what === 'restore' && !there.length) throw", 'if (false) throw', TIME],
  [SCRIPT, 'a long code', 'if (!CODE.test(env.SITE_CODE)) throw', 'if (false) throw', PLAIN],
  [SCRIPT, 'looked at without the code', 'if (status !== 401) return', 'if (false) return', FAILURE],
  [SCRIPT, 'no preview addresses', '.previews_enabled) throw', '.previews_enabled === 0) throw', FAILURE],
  [SCRIPT, 'hidden in what the tool says', 'throw new Error(hide(`Cloudflare’s tool stopped at "${args[0]}": ${error.stdout ?? \'\'}\\n${error.stderr ?? error.message}`));', 'throw new Error(`${error.stdout}${error.stderr}`);', SHOWN],
  [SCRIPT, 'nothing left behind', '    rmSync(config, { force: true });\n', '', FIRST],
  [WORKFLOW, 'only main', "    if: github.ref == 'refs/heads/main'\n", '', START],
  [WORKFLOW, 'its own environment', '    environment: test-site\n', '', START],
  [WORKFLOW, 'no rights', 'permissions: {}', 'permissions: write-all', START],
  [WORKFLOW, 'no values in a command', 'run: node scripts/private-site.mjs', 'run: node scripts/private-site.mjs ${{ inputs.time }}', KEY],
];

function failingTests(t, target, edit) {
  const dir = mkdtempSync(join(tmpdir(), 'online-mutant-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of COPIED) cpSync(join(ROOT, path), join(dir, path), { recursive: true });
  if (target) writeFileSync(join(dir, target), edit(readFileSync(join(dir, target), 'utf8')));
  const { NODE_TEST_CONTEXT, ...env } = process.env;
  return new Promise((resolve) => {
    execFile(process.execPath, ['--test', '--test-reporter=tap', 'tests/scripts/test-site.test.mjs'], { cwd: dir, env, timeout: 60_000 }, (_error, stdout) => {
      resolve([...stdout.matchAll(/^\s*not ok \d+ - (.*)$/gm)].map((m) => m[1]));
    });
  });
}

test('each protection of putting the site online has a test that fails without it', { concurrency: 4 }, async (t) => {
  await Promise.all(REMOVALS.map(([target, name, text, replacement, expected]) => t.test(name, async (t) => {
    const failed = await failingTests(t, target, (source) => {
      assert.equal(source.split(text).length, 2, `expected exactly one: ${text}`);
      return source.replace(text, () => replacement);
    });
    assert.ok(failed.some((title) => title.startsWith(expected)), `"${expected}" still passes; failed: ${failed.join('; ') || 'none'}`);
  })));
});

test('the unchanged copy passes', async (t) => assert.deepEqual(await failingTests(t), []));
