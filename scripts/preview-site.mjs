#!/usr/bin/env node
// The previews of the prototype on Cloudflare Pages: docs/engineering/PREVIEWS.md. Used by .github/workflows/preview.yml.
//   which                                says which commit goes online and where, if any
//   prepare <proposed> <main> <to>       checks the prototype of a proposed change as data, and writes the copy that may go online
//   upload <site> <wrangler>             uploads that copy (needs the key)
// Nothing of a proposed change is run, here or in the workflow.
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const PROJECT = 'global-salawat-preview';
const PROTOTYPE = 'design/prototype';
const MOST_FILES = 20;
const MOST_BYTES = 2_000_000;
// Lower case, one dot. So never _worker.js, _headers, _redirects, _routes.json or a hidden file.
const NAME = /^[a-z0-9][a-z0-9-]*\.(html|css|js|jpg)$/;
const COMMIT = /^[0-9a-f]{40}$/;

/** What a page of the preview may ask for: only its own files. It can't stop a script from opening another page. */
export const POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'";

/**
 * The commit to put online and the name in its address, or null for none. What a pull request is comes from GitHub: get(path)
 * reads its API for this repository. Its text and files are not asked.
 */
export async function which({ name, event, repo, sha, get }) {
  if (name !== 'workflow_run') return { sha, alias: 'prototype', pr: '' };
  const run = event.workflow_run;
  if (run.path !== '.github/workflows/ci.yml' || run.event !== 'pull_request' || run.conclusion !== 'success') return null;
  if (run.head_repository?.full_name !== repo || !COMMIT.test(run.head_sha)) return null;
  // GitHub gives the newest commit of each pull request, so the run of an older one finds none.
  const pulls = (await get(`commits/${run.head_sha}/pulls?per_page=100`)).filter((p) => p.state === 'open' && p.base.ref === 'main'
    && p.head.sha === run.head_sha && p.head.repo?.full_name === repo);
  if (pulls.length !== 1 || pulls[0].user.login === 'dependabot[bot]') return null;
  const pr = pulls[0].number;
  for (let page = 1; ; page += 1) {
    const files = await get(`pulls/${pr}/files?per_page=100&page=${page}`);
    if (files.some((f) => [f.filename, f.previous_filename].some((n) => n?.startsWith(`${PROTOTYPE}/`)))) return { sha: run.head_sha, alias: `pr-${pr}`, pr };
    if (files.length < 100) return null;
  }
}

/** Checks the prototype in a checkout of a proposed change, and writes what may go online to a new folder. Throws the reason if not. */
export function prepare(proposed, main, to) {
  for (const dir of ['design', PROTOTYPE]) {
    if (!lstatSync(join(proposed, dir), { throwIfNoEntry: false })?.isDirectory()) throw new Error(`${dir} is not a plain folder`);
  }
  const names = readdirSync(join(proposed, PROTOTYPE));
  if (names.length > MOST_FILES) throw new Error(`more than ${MOST_FILES} files`);
  let bytes = 0;
  const files = names.map((name) => {
    if (!NAME.test(name)) throw new Error(`${JSON.stringify(name)} is not a file that a preview may have`);
    const path = join(proposed, PROTOTYPE, name);
    const about = lstatSync(path);
    if (!about.isFile()) throw new Error(`${name} is not a plain file`);
    bytes += about.size;
    if (bytes > MOST_BYTES) throw new Error('more than 2 MB');
    const content = readFileSync(path);
    // The images show Salawat. A new or changed one goes online only once the Owner has merged it (AGENTS.md, rule 6).
    const known = join(main, PROTOTYPE, name);
    if (name.endsWith('.jpg') && !(existsSync(known) && readFileSync(known).equals(content))) throw new Error(`${name} is not the image on main`);
    return [name, content];
  });
  if (!names.includes('index.html')) throw new Error('no index.html');
  mkdirSync(to);
  for (const [name, content] of files) writeFileSync(join(to, name), content);
  writeFileSync(join(to, '_headers'), `/*\n  Content-Security-Policy: ${POLICY}\n`);
}

/** Uploads the copy as a preview, never as production, and gives its address. */
export function upload({ site, alias, sha, wrangler, env }) {
  for (const name of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']) {
    if (!env[name]) throw new Error(`${name} is not set in the GitHub environment "preview": see docs/engineering/PREVIEWS.md`);
  }
  if (!/^(pr-[1-9]\d*|prototype)$/.test(alias)) throw new Error('not an address for a preview');
  if (!COMMIT.test(sha)) throw new Error('not a commit');
  // The tool also looks for Functions and settings in the folder it is started in, so that folder is empty.
  const empty = mkdtempSync(join(tmpdir(), 'upload-'));
  const start = (...args) => execFileSync(wrangler, args, { cwd: empty, env: { ...env, WRANGLER_SEND_METRICS: 'false' }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const list = start('pages', 'project', 'list', '--json');
    const there = JSON.parse(list.slice(list.search(/^\[/m))).some((p) => p['Project Name'] === PROJECT);
    if (!there) start('pages', 'project', 'create', PROJECT, '--production-branch=never-deployed');
    const said = start('pages', 'deploy', site, `--project-name=${PROJECT}`, `--branch=${alias}`, `--commit-hash=${sha}`, '--commit-message=Preview', '--commit-dirty=false');
    const address = new RegExp(`alias URL: (https://${alias}\\.${PROJECT}[a-z0-9-]*\\.pages\\.dev)$`, 'm').exec(said)?.[1];
    if (!address) throw new Error(`Cloudflare gave no address: ${said}`);
    return address;
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
}

async function main([command, ...args], env = process.env) {
  const tell = (values) => appendFileSync(env.GITHUB_OUTPUT, Object.entries(values).map(([k, v]) => `${k}=${v}\n`).join(''));
  if (command === 'which') {
    const get = async (path) => {
      const response = await fetch(`${env.GITHUB_API_URL}/repos/${env.GITHUB_REPOSITORY}/${path}`, { headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json' } });
      if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${path}`);
      return response.json();
    };
    const found = await which({ name: env.GITHUB_EVENT_NAME, event: JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')), repo: env.GITHUB_REPOSITORY, sha: env.GITHUB_SHA, get });
    console.log(found ? `${found.alias}: ${found.sha}` : 'No preview for this run.');
    if (found) tell(found);
  } else if (command === 'prepare') {
    prepare(...args);
  } else if (command === 'upload') {
    const address = upload({ site: resolve(args[0]), wrangler: resolve(args[1]), alias: env.ALIAS, sha: env.SHA, env });
    console.log(address);
    tell({ address });
  } else throw new Error('which, prepare or upload');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((error) => { console.error(`Preview: ${error.message}`); process.exitCode = 1; });
}
