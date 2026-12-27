// Prints, for every disabled protection, WHY the detecting test failed (first line of the assertion). LOCAL SQLite, synthetic.
import { scenarios, randomRun } from './lib/scenarios.mjs';
import { makeEnv } from './lib/env.mjs';
import { MUTANTS } from './lib/mutants.mjs';
const first = (e) => String(e.message).split('\n')[0].slice(0, 150);
for (const [fault, names, alsoRandom] of MUTANTS) {
  for (const n of names) { const env = makeEnv([fault]); try { scenarios[n](env); console.log(`${fault} | ${n} | NOT DETECTED`); } catch (e) { console.log(`${fault} | ${n} | detected: ${first(e)}`); } finally { env.cleanup(); } }
  if (alsoRandom) { const env = makeEnv([fault]); let hit = 'NOT DETECTED in seeds 1..25';
    for (let s = 1; s <= 25; s++) { try { randomRun(env, s); } catch (e) { hit = `detected at seed ${s}: ${first(e)}`; break; } } env.cleanup(); console.log(`${fault} | randomRun | ${hit}`); }
}
