#!/usr/bin/env node
// Decides whether a CI run needs the full check (npm ci, lint, types, tests, build) or only the docs checks
// (privacy scan and docs check, which need no npm install). Used by .github/workflows/ci.yml.
//
// Fails safe: a change counts as docs-only only if EVERY changed file is on the docs list below. Anything
// else, an unknown event, or a diff that can't be read means the full check runs.
//
// On pull_request, actions/checkout checks out GitHub's merge commit with fetch-depth 2, so HEAD^1 is the
// base branch and `git diff HEAD^1 HEAD` is exactly what the PR changes.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const DOCS_PREFIXES = ['docs/', '.github/rulesets/'];
const DOCS_FILES = ['LICENSE', '.github/CODEOWNERS', '.github/pull_request_template.md'];

/** True if the file is documentation only: changing it can't affect the build, tests or runtime. */
export function isDocsPath(file) {
  if (DOCS_FILES.includes(file)) return true;
  if (DOCS_PREFIXES.some((p) => file.startsWith(p))) return true;
  return file.endsWith('.md');
}

/** 'docs' when every file is documentation; 'code' otherwise, including when nothing could be read. */
export function classify(files) {
  const list = files.map((f) => f.trim()).filter(Boolean);
  if (list.length === 0) return 'code';
  return list.every(isDocsPath) ? 'docs' : 'code';
}

function changedFiles() {
  return execFileSync('git', ['diff', '--name-only', 'HEAD^1', 'HEAD'], { encoding: 'utf8' }).split('\n');
}

export function decide(event, readFiles = changedFiles) {
  if (event !== 'pull_request') return 'code';
  try {
    return classify(readFiles());
  } catch {
    return 'code';
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const kind = decide(process.env.GITHUB_EVENT_NAME);
  console.log(kind === 'docs' ? 'Docs-only change: skipping npm ci, lint, types, tests and build.' : 'Code or configuration changed: running the full check.');
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `code=${kind === 'code'}\n`);
}
