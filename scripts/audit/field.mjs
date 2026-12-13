// Pass the exported seeded A and B files, then the original steered B candidate.
import {readFileSync} from 'node:fs';
import {BattleRuntime,createScenarioDefinition} from '../../dist/headless/index.js';
const files=process.argv.slice(2);
if(files.length!==3) throw Error('Expected paths to seeded A, seeded B, steered B');
for(const [i,file] of files.entries()) {
  const d=createScenarioDefinition(i?'remembrance-moc':'archer-moc',{enemySteering:i===2});
  const r=BattleRuntime.replay(d,JSON.parse(readFileSync(file,'utf8')));
  console.log(file,r.history().filter(t=>t.detail?.resource?.key==='moc/30149/punchline'&&t.detail.amount<0)
    .map(t=>[t.sequence,t.detail.amount]));
}
