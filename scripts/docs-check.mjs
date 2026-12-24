#!/usr/bin/env node
// Docs check: keeps the documents true to the repository.
//  1. A repository path written in backticks must exist, unless the line marks it as planned, proposed,
//     future, deferred or [TBD].
//  2. Relative Markdown links ([text](path)) must resolve.
// Usage: node scripts/docs-check.mjs   (exit 1 with a list of problems)
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// Add your own top-level folders here as the project grows.
const ROOTS = ['docs/', 'scripts/', 'tests/', '.github/', 'src/', 'migrations/'];
const ROOT_FILES = ['README.md', 'AGENTS.md', 'CONTRIBUTING.md', 'SECURITY.md', 'package.json', '.env.example'];
// Folders whose Markdown may name paths in other repositories (links are still checked).
const PATH_CHECK_EXEMPT = [];
const PLANNED = /\b(planned|proposed|future|deferred|not built|later phase)\b|\[TBD/i;
const TICK = /`([^`\s]+)`/g;
const LINK = /\]\((?!https?:|mailto:|#)([^)\s]+)\)/g;

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.git')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.md')) out.push(p);
  }
  return out;
}

export function checkDocs(root = '.') {
  const files = [...walk(path.join(root, 'docs')), ...walk(path.join(root, 'src')), ...ROOT_FILES.filter((f) => f.endsWith('.md')).map((f) => path.join(root, f))].filter((f) => existsSync(f));
  const problems = [];
  for (const file of files) {
    const lines = readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, i) => {
      const where = `${path.relative(root, file)}:${i + 1}`;
      const exempt = PATH_CHECK_EXEMPT.some((d) => path.relative(root, file).split(path.sep).join('/').startsWith(d));
      if (!exempt && !PLANNED.test(line)) {
        for (const m of line.matchAll(TICK)) {
          const p = m[1].replace(/[.,;:)]+$/, '').split('#')[0];
          const isRepoPath = ROOTS.some((r) => p.startsWith(r)) || ROOT_FILES.includes(p);
          if (isRepoPath && !p.includes('*') && !p.includes('<') && !existsSync(path.join(root, p))) problems.push(`${where} path does not exist: ${p}`);
        }
      }
      for (const m of line.matchAll(LINK)) {
        const target = m[1].split('#')[0];
        if (target && !existsSync(path.join(path.dirname(file), target))) problems.push(`${where} broken link: ${m[1]}`);
      }
    });
  }
  return problems;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const problems = checkDocs();
  if (problems.length) {
    console.error(`Docs check: ${problems.length} problem(s). Fix the path or mark the line planned/[TBD].`);
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log('Docs check passed.');
}
