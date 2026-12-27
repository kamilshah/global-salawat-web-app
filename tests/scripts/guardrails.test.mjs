import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { classify } from '../../scripts/ci-changes.mjs';
import { scanLine } from '../../scripts/lib/privacy-patterns.mjs';

// Samples are built at runtime so this file passes the privacy scan itself.
test('the project contact domain is allowed, look-alike domains are not', () => {
  assert.deepEqual(scanLine(['someone', 'globalsalawat.com'].join('@')), []);
  assert.deepEqual(scanLine(['someone', 'notglobalsalawat.com'].join('@')), ['email']);
  assert.deepEqual(scanLine(['someone', 'globalsalawat.com.example.test'].join('@')), ['email']);
});

test('the privacy scan finds a postcode, a street address and a real email', () => {
  assert.deepEqual(scanLine(['SW1A', '1AA'].join(' ')), ['postcode']);
  assert.deepEqual(scanLine(['12 High', 'Street'].join(' ')), ['street-address']);
  assert.deepEqual(scanLine(['someone', 'mail.test'].join('@')), ['email']);
  assert.deepEqual(scanLine('someone@example.com'), []);
});

test('only documentation changes skip the code checks', () => {
  assert.equal(classify(['README.md', 'docs/a.png']), 'docs');
  assert.equal(classify(['README.md', 'scripts/a.mjs']), 'code');
  assert.equal(classify([]), 'code');
});

test('every GitHub Action is pinned to a commit SHA', () => {
  for (const file of readdirSync('.github/workflows')) {
    for (const [, ref] of readFileSync(`.github/workflows/${file}`, 'utf8').matchAll(/uses:\s*[^@\s]+@(\S+)/g)) {
      assert.match(ref, /^[0-9a-f]{40}$/, file);
    }
  }
});
