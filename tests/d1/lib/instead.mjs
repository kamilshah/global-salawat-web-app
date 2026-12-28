// Runs tests that were written for local SQLite on D1's own engine, unchanged (#129): `npm run test:d1` loads this first.
// It hands out other modules for two imports. `node:sqlite` gives a database that D1's engine has open too, so that a test
// can look into it and damage it. `src/db/local.mjs` gives the app the D1 adapter on that same database.
import { registerHooks } from 'node:module';

const LOCAL = new URL('../../../src/db/local.mjs', import.meta.url).href;
const ENGINE = new URL('./engine.mjs', import.meta.url).href;
const ADAPTER = new URL('../../../src/db/d1.mjs', import.meta.url).href;

registerHooks({
  resolve(name, context, next) {
    const found = next(name, context);
    if (found.url !== 'node:sqlite' && found.url !== LOCAL) return found;
    if ([ENGINE, ADAPTER].includes(context.parentURL) || context.parentURL?.includes('/node_modules/')) return found;
    return { ...found, url: ENGINE, format: 'module' };
  },
});
