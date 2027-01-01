// npm start: runs the built app with a database that stays in .local/ until that folder is deleted.
import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { startLocal } from './server.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
mkdirSync(`${root}.local`, { recursive: true });
const [sqlite, journal] = ['made-up', 'made-up-deletions'].map((name) => new DatabaseSync(`${root}.local/${name}.sqlite`));
const log = (entry) => { if (['deletion-waiting', 'public-total'].includes(entry.event)) console.log(JSON.stringify(entry)); };
const { url, batch } = await startLocal({ dist: `${root}dist`, sqlite, journal, log, host: process.env.HOST, port: Number(process.env.PORT ?? 4173), withoutAccount: process.env.COUNT_WITHOUT_ACCOUNT === 'on' });
console.log(`Global Salawat, test version with made-up data: ${url}\nOnly this computer can open it. Press Enter to run a batch of the public total, and Ctrl+C to stop.`);
process.stdin.on('data', batch);
