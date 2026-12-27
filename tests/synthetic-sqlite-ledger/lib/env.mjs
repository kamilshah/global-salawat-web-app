// Test environment: temp files for the on-disk cases, and a factory that pre-applies mutation faults.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Ledger } from './ledger.mjs';

export function makeEnv(faults = []) {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'gs-ledger-'));
  let n = 0;
  return {
    open: (o = {}) => Ledger.open({ faults, ...o }),
    tmp: () => path.join(dir, `db-${++n}.sqlite`),
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}
