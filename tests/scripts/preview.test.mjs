// The previews of the prototype: which run gets one, what may go online, how it is uploaded, and the workflow around it.
import assert from 'node:assert/strict';
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { POLICY, prepare, upload, which } from '../../scripts/preview-site.mjs';

const REPO = 'owner/app';
const SHA = 'a'.repeat(40);
const folder = (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'preview-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

// ---- Which run gets a preview
const run = (more = {}) => ({ workflow_run: { path: '.github/workflows/ci.yml', event: 'pull_request', conclusion: 'success', head_sha: SHA, head_repository: { full_name: REPO }, ...more } });
const pull = (more = {}) => ({ number: 7, state: 'open', user: { login: 'someone' }, base: { ref: 'main' }, head: { sha: SHA, repo: { full_name: REPO } }, ...more });
const github = (pulls, files = ['design/prototype/app.js']) => async (path) => {
  if (path === `commits/${SHA}/pulls?per_page=100`) return pulls;
  const page = Number(/^pulls\/7\/files\?per_page=100&page=(\d+)$/.exec(path)[1]);
  return files.slice((page - 1) * 100, page * 100).map((f) => (typeof f === 'string' ? { filename: f } : f));
};
const ask = (event, get, name = 'workflow_run') => which({ name, event, repo: REPO, sha: SHA, get });

test('a pull request that changes the prototype gets its own address, and main the steady one', async () => {
  assert.deepEqual(await ask(run(), github([pull()])), { sha: SHA, alias: 'pr-7', pr: 7 });
  for (const name of ['push', 'workflow_dispatch']) assert.deepEqual(await ask({}, null, name), { sha: SHA, alias: 'prototype', pr: '' });
});

test('the change is found on a later page of files, and also when a file is moved away', async () => {
  const many = Array.from({ length: 130 }, (_, i) => `docs/${i}.md`);
  assert.equal((await ask(run(), github([pull()], [...many, 'design/prototype/app.js']))).alias, 'pr-7');
  assert.equal((await ask(run(), github([pull()], [{ filename: 'old.js', previous_filename: 'design/prototype/app.js' }]))).alias, 'pr-7');
});

const NONE = {
  'another workflow with the same name': [run({ path: '.github/workflows/other.yml' })],
  'a run that a pull request did not start': [run({ event: 'push' })],
  'a run that failed': [run({ conclusion: 'failure' })],
  'a fork': [run({ head_repository: { full_name: 'stranger/app' } })],
  'a head in a fork': [run(), [pull({ head: { sha: SHA, repo: { full_name: 'stranger/app' } } })]],
  'a head whose repository is gone': [run(), [pull({ head: { sha: SHA, repo: null } })]],
  'a commit that is no longer the newest': [run(), [pull({ head: { sha: 'b'.repeat(40), repo: { full_name: REPO } } })]],
  'a closed pull request': [run(), [pull({ state: 'closed' })]],
  'a pull request into another branch': [run(), [pull({ base: { ref: 'other' } })]],
  Dependabot: [run(), [pull({ user: { login: 'dependabot[bot]' } })]],
  'two pull requests with one commit': [run(), [pull(), pull({ number: 8 })]],
  'no change of the prototype': [run(), [pull()], ['src/app/App.jsx', 'design/README.md', 'design/prototype-notes.md']],
  'something that is no commit': [run({ head_sha: '$(id)' })],
};
for (const [name, [event, pulls = [pull()], files]] of Object.entries(NONE)) {
  test(`no preview for ${name}`, async () => { assert.equal(await ask(event, github(pulls, files)), null); });
}

// ---- What may go online
function proposal(t) {
  const root = folder(t);
  cpSync('design/prototype', join(root, 'proposed/design/prototype'), { recursive: true });
  return { proposed: join(root, 'proposed'), dir: join(root, 'proposed/design/prototype'), to: join(root, 'site') };
}

test('the prototype of today is accepted, copied unchanged, and gets the page policy of main', (t) => {
  const { proposed, dir, to } = proposal(t);
  prepare(proposed, '.', to);
  assert.deepEqual(readdirSync(to).sort(), ['_headers', ...readdirSync('design/prototype')].sort());
  for (const f of readdirSync(dir)) assert.deepEqual(readFileSync(join(to, f)), readFileSync(join(dir, f)));
  assert.equal(readFileSync(join(to, '_headers'), 'utf8'), `/*\n  Content-Security-Policy: ${POLICY}\n`);
  for (const part of ["default-src 'none'", "script-src 'self'", "form-action 'none'", "base-uri 'none'", "frame-ancestors 'none'"]) assert.ok(POLICY.split('; ').includes(part), part);
});

const outside = (p) => { const f = join(p.proposed, 'outside.css'); writeFileSync(f, 'x'); return f; };
const REFUSED = {
  'a link': [(p) => symlinkSync(outside(p), join(p.dir, 'a.css')), /a\.css is not a plain file/],
  'a folder': [(p) => mkdirSync(join(p.dir, 'a.js')), /a\.js is not a plain file/],
  'a folder of Functions': [(p) => mkdirSync(join(p.dir, 'functions')), /functions/],
  'another type': [(p) => writeFileSync(join(p.dir, 'a.svg'), ''), /a\.svg/],
  'a Worker': [(p) => writeFileSync(join(p.dir, '_worker.js'), ''), /_worker\.js/],
  'its own headers': [(p) => writeFileSync(join(p.dir, '_headers'), ''), /_headers/],
  'its own redirects': [(p) => writeFileSync(join(p.dir, '_redirects'), ''), /_redirects/],
  'its own routes': [(p) => writeFileSync(join(p.dir, '_routes.json'), ''), /_routes\.json/],
  'a hidden file': [(p) => writeFileSync(join(p.dir, '.a.js'), ''), /\.a\.js/],
  'too many files': [(p) => { for (let i = 0; i < 14; i += 1) writeFileSync(join(p.dir, `a${i}.js`), ''); }, /more than 20 files/],
  'too much': [(p) => writeFileSync(join(p.dir, 'a.js'), Buffer.alloc(2_000_000)), /more than 2 MB/],
  'no start page': [(p) => rmSync(join(p.dir, 'index.html')), /no index\.html/],
  'a changed Salawat image': [(p) => appendFileSync(join(p.dir, 'salawat.jpg'), 'x'), /salawat\.jpg is not the image on main/],
  'an image that main does not have': [(p) => cpSync(join(p.dir, 'salawat.jpg'), join(p.dir, 'other.jpg')), /other\.jpg is not the image on main/],
  'a link in place of the prototype': [(p) => { cpSync(p.dir, join(p.proposed, 'x'), { recursive: true }); rmSync(p.dir, { recursive: true }); symlinkSync(join(p.proposed, 'x'), p.dir); }, /design\/prototype is not a plain folder/],
  'a link in place of design': [(p) => { cpSync(join(p.proposed, 'design'), join(p.proposed, 'x'), { recursive: true }); rmSync(join(p.proposed, 'design'), { recursive: true }); symlinkSync(join(p.proposed, 'x'), join(p.proposed, 'design')); }, /design is not a plain folder/],
};
for (const [name, [change, reason]] of Object.entries(REFUSED)) {
  test(`refused, with nothing written: ${name}`, (t) => {
    const p = proposal(t);
    change(p);
    assert.throws(() => prepare(p.proposed, '.', p.to), reason);
    assert.equal(existsSync(p.to), false);
  });
}

// ---- The upload, with a stand-in for Cloudflare's tool that writes down how it was started
function tool(t, projects, said = 'https://pr-7.global-salawat-preview.pages.dev') {
  const dir = folder(t);
  const wrangler = join(dir, 'wrangler');
  writeFileSync(wrangler, `#!${process.execPath}
const { appendFileSync, readdirSync } = require('node:fs');
const args = process.argv.slice(2);
appendFileSync('${dir}/log', JSON.stringify({ args, here: readdirSync('.'), key: process.env.CLOUDFLARE_API_TOKEN }) + '\\n');
if (args[2] === 'list') console.log('A notice\\n' + ${JSON.stringify(JSON.stringify(projects.map((name) => ({ 'Project Name': name }))))});
if (args[1] === 'deploy') console.log('Deployment complete! Take a peek over at https://1234abcd.global-salawat-preview.pages.dev\\nDeployment alias URL: ${said}');
`);
  chmodSync(wrangler, 0o755);
  return { wrangler, log: () => (existsSync(join(dir, 'log')) ? readFileSync(join(dir, 'log'), 'utf8').trim().split('\n').map(JSON.parse) : []) };
}
const KEYS = { CLOUDFLARE_API_TOKEN: 'made-up', CLOUDFLARE_ACCOUNT_ID: 'made-up' };
const send = (wrangler, more = {}) => upload({ site: '/a/site', alias: 'pr-7', sha: SHA, wrangler, env: { PATH: process.env.PATH, ...KEYS }, ...more });

test('the first upload makes the project, with a production branch that is never used', (t) => {
  const { wrangler, log } = tool(t, []);
  assert.equal(send(wrangler), 'https://pr-7.global-salawat-preview.pages.dev');
  assert.deepEqual(log().map((l) => l.args.slice(0, 3)), [['pages', 'project', 'list'], ['pages', 'project', 'create'], ['pages', 'deploy', '/a/site']]);
  assert.ok(log()[1].args.includes('--production-branch=never-deployed'));
  assert.ok(log()[2].args.includes('--branch=pr-7'));
  assert.ok(log().every((l) => l.here.length === 0), 'started in an empty folder');
});

test('a later upload uses the project that is there', (t) => {
  const { wrangler, log } = tool(t, ['other', 'global-salawat-preview']);
  send(wrangler);
  assert.deepEqual(log().map((l) => l.args[1]), ['project', 'deploy']);
});

test('without the key or the account it stops with a plain message, and starts nothing', (t) => {
  const { wrangler, log } = tool(t, []);
  for (const name of Object.keys(KEYS)) assert.throws(() => send(wrangler, { env: { ...KEYS, [name]: '' } }), new RegExp(`${name} is not set in the GitHub environment "preview"`));
  assert.deepEqual(log(), []);
});

test('only an address of the two kinds is used, and only a Cloudflare address comes back', (t) => {
  const { wrangler, log } = tool(t, []);
  for (const alias of ['main', 'never-deployed', 'pr-7;id', '']) assert.throws(() => send(wrangler, { alias }), /not an address for a preview/);
  assert.throws(() => send(wrangler, { sha: 'x' }), /not a commit/);
  assert.deepEqual(log(), []);
  assert.throws(() => send(tool(t, [], 'https://pr-7.example.com').wrangler), /gave no address/);
});

// ---- The workflow
const text = readFileSync('.github/workflows/preview.yml', 'utf8').replace(/^\s*#.*\n/gm, '');
const [head, ...rest] = text.split(/^(?= {2}[a-z]+:\n {4}name:)/m);
const jobs = Object.fromEntries(rest.map((j) => [/^ {2}([a-z]+):/.exec(j)[1], j]));
const steps = (job) => job.split(/^ {6}- /m).slice(1);
const keyed = steps(jobs.upload).filter((s) => s.includes('secrets.'));

test('the workflow starts only for CI, main and by hand, and has no rights of its own', () => {
  assert.deepEqual(Object.keys(jobs), ['which', 'upload', 'post']);
  assert.match(head, /^ {2}workflow_run:\n {4}workflows: \[CI\]\n {4}types: \[completed\]$/m);
  assert.match(head, /^ {2}push:\n {4}branches: \[main\]\n {4}paths: \['design\/prototype\/\*\*'\]$/m);
  assert.doesNotMatch(text, /pull_request_target|schedule:|write-all/);
  assert.match(head, /^permissions: \{\}$/m);
  assert.match(head, /head_repository\.full_name/, 'a fork can’t cancel the run of a branch with the same name');
});

test('it is off unless switched on, and runs only on main', () => {
  assert.match(jobs.which, /^ {4}if: vars\.PREVIEW_ENABLED == 'true' && github\.ref == 'refs\/heads\/main'$/m);
  assert.match(jobs.upload, /^ {4}needs: which\n {4}if: needs\.which\.outputs\.sha != '' && github\.ref == 'refs\/heads\/main'$/m);
  assert.match(jobs.post, /^ {4}needs: \[which, upload\]\n {4}if: needs\.which\.outputs\.pr != ''$/m);
});

test('the key is named in the one upload step only', () => {
  assert.equal(keyed.length, 1);
  assert.equal(text.split('secrets.').length - 1, 2);
  assert.equal(keyed[0].split('secrets.').length - 1, 2);
  assert.match(jobs.upload, /^ {4}environment: preview$/m);
  assert.doesNotMatch(jobs.which + jobs.post, /environment:/);
  assert.match(jobs.upload, /^ {4}permissions:\n {6}contents: read\n {4}\S/m);
});

test('the files of a pull request go into a folder of their own, and only the script of main reads them', () => {
  const taken = steps(jobs.upload).filter((s) => s.includes('actions/checkout'));
  assert.equal(taken.length, 2);
  assert.doesNotMatch(taken[0], /ref:|path:/, 'the first is main');
  assert.match(taken[1], /ref: \$\{\{ needs\.which\.outputs\.sha \}\}\n {10}path: proposed\n/);
  assert.ok(taken.every((s) => s.includes('persist-credentials: false')));
  const named = steps(jobs.upload).filter((s) => s.includes('proposed') && !s.includes('actions/checkout'));
  assert.deepEqual(named.map((s) => /run: (.*)/.exec(s)[1]), ['node scripts/preview-site.mjs prepare proposed . "$RUNNER_TEMP/site"']);
  assert.doesNotMatch(jobs.which + jobs.post, /ref:/);
  assert.doesNotMatch(jobs.post, /checkout/);
  assert.match(jobs.upload, /npm ci --prefix tools\/deploy --ignore-scripts/);
  assert.equal(text.split(/npm |npx /).length - 1, 1, 'nothing else is installed or run');
});

test('the job that posts the link may write to pull requests, and has no key', () => {
  assert.match(jobs.post, /^ {4}permissions:\n {6}pull-requests: write\n {4}\S/m);
  assert.doesNotMatch(jobs.post, /secrets\./);
  assert.doesNotMatch(jobs.which + jobs.upload, /: write/);
});

test('no value is put straight into a shell command', () => {
  for (const job of Object.values(jobs)) {
    for (const step of steps(job)) assert.doesNotMatch(/run: [\s\S]*/.exec(step)?.[0] ?? '', /\$\{\{/);
  }
});

test('Cloudflare’s tool has one exact version, and is not part of the app', () => {
  assert.deepEqual(JSON.parse(readFileSync('tools/deploy/package.json', 'utf8')).dependencies, { wrangler: '4.177.0' });
  const lock = Object.values(JSON.parse(readFileSync('tools/deploy/package-lock.json', 'utf8')).packages).slice(1);
  assert.ok(lock.every((p) => p.resolved.startsWith('https://registry.npmjs.org/') && p.integrity));
  assert.doesNotMatch(readFileSync('package-lock.json', 'utf8'), /wrangler/);
});
