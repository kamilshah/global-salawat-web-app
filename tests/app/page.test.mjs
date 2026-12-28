// The app tests must end by themselves, also when the browser does not start.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chrome } from './lib/page.mjs';

test('a browser that does not start in time is an error, and is not left running', { skip: process.platform === 'win32' }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'no-browser-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const binary = join(dir, 'browser');
  writeFileSync(binary, `#!/bin/sh\necho $$ > '${dir}/pid'\nexec sleep 60\n`, { mode: 0o755 });
  await assert.rejects(chrome(binary, 1000), /the browser to start/);
  const pid = Number(readFileSync(join(dir, 'pid'), 'utf8'));
  assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
});
