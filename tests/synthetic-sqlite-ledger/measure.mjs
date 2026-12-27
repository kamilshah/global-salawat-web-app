// LOCAL measurement (node:sqlite). Prints statements/batches/rows-changed per operation. NOT D1 rows_read / rows_written.
import { Ledger } from './lib/ledger.mjs';
const L = Ledger.open(); const A = 'acct-001';
const rows = [];
const run = (op, fn) => { const m = L.measure(fn); rows.push([op, m.statements, m.batches, m.rowsChanged, m.result?.status ?? '']); return m.result; };
run('first submit (new account)', () => L.submit({ accountId: A, key: 'k-1', units: 5 }));
const e2 = run('submit (existing account)', () => L.submit({ accountId: A, key: 'k-2', units: 5 }));
run('duplicate retry', () => L.submit({ accountId: A, key: 'k-2', units: 5 }));
run('correction', () => L.correct({ accountId: A, key: 'k-c1', targetId: e2.entryId, units: 2 }));
run('duplicate correction retry', () => L.correct({ accountId: A, key: 'k-c1', targetId: e2.entryId, units: 2 }));
run('refused correction (over-correct)', () => { try { L.correct({ accountId: A, key: 'k-c2', targetId: e2.entryId, units: 9 }); } catch (e) { return { status: e.code }; } });
const t0 = L.m.statements; L.publicTotal(); // direct read, one statement outside the batch runner
console.log('| operation | SQL statements in batch | batches | rows changed (table rows incl. trigger writes, excl. index entries) | outcome |');
console.log('|---|---|---|---|---|');
for (const r of rows) console.log(`| ${r.join(' | ')} |`);
console.log(`\nreconcile(): ${JSON.stringify(L.reconcile())}`);
