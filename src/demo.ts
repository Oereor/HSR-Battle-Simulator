import { runSyntheticBattle } from './synthetic.js';

const seed = Number(process.argv[2] ?? 41);
const battle = runSyntheticBattle({ seed });
process.stdout.write(JSON.stringify({ seed, ...battle }, null, 2) + '\n');
if (battle.result.kind !== 'finished') process.exitCode = 1;
