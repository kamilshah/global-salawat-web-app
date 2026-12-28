// npm start: runs the built app with a database that stays in .local/ until that folder is deleted.
import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { startLocal } from './server.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
mkdirSync(`${root}.local`, { recursive: true });
const { url } = await startLocal({ dist: `${root}dist`, sqlite: new DatabaseSync(`${root}.local/made-up.sqlite`), host: process.env.HOST, port: Number(process.env.PORT ?? 4173) });
console.log(`Global Salawat, test version with made-up data: ${url}\nOnly this computer can open it. Press Ctrl+C to stop.`);
