#!/usr/bin/env node
// Privacy scan (AGENTS.md rule 2). Fails on a UK postcode, a numbered street address or a real email
// address anywhere in source, tests, docs or configuration. Prints file names and line numbers only,
// never the matching text.
// Usage: node scripts/privacy-scan.mjs [path ...]

import fs from 'node:fs';
import path from 'node:path';
import { scanLine } from './lib/privacy-patterns.mjs';

const DEFAULT_PATHS = ['src', 'tests', 'docs', 'scripts', '.github', 'README.md', 'AGENTS.md', 'CONTRIBUTING.md', 'SECURITY.md', '.env.example'];
const TEXT_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.md', '.mdx', '.json', '.jsonc', '.html', '.txt', '.css', '.sql', '.yml', '.yaml', '.example', '']);
const SKIP_DIRS = new Set(['node_modules', '.git', 'coverage', 'test-results', 'playwright-report', '.wrangler', '.open-next']);

function* walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (entry.isFile() && TEXT_EXT.has(path.extname(entry.name).toLowerCase())) yield full;
  }
}

export function scanPaths(paths) {
  const results = [];
  for (const p of paths) {
    if (!fs.existsSync(p)) continue;
    const files = fs.statSync(p).isDirectory() ? walk(p) : [p];
    for (const file of files) {
      fs.readFileSync(file, 'utf8').split(/\r?\n/).forEach((line, i) => {
        for (const kind of scanLine(line)) results.push({ file, line: i + 1, kind });
      });
    }
  }
  return results;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const args = process.argv.slice(2);
  const findings = scanPaths(args.length ? args : DEFAULT_PATHS);
  if (findings.length) {
    console.error(`Privacy scan failed: ${findings.length} finding(s).`);
    for (const f of findings) console.error(`  ${f.file}:${f.line}  ${f.kind}`);
    process.exit(1);
  }
  console.log('Privacy scan passed.');
}
