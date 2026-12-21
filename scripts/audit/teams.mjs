import assert from 'node:assert/strict';
import { BattleRuntime, composeScenario, profileRegistry, createScenarioDefinition } from '../../dist/headless/index.js';
import { enemyDefinition, createEnemyProfiles } from '../../dist/headless/battle/profiles/enemies.js';
import a from '../../src/battle/data/wave-one.json' with { type: 'json' };
import b from '../../src/battle/data/remembrance-moc.json' with { type: 'json' };

const ids = [...new Set([...a.players, ...b.players].map(p => p.id))];
const full = b.players.map(p => p.id);
function make(team, opening) {
  return composeScenario(profileRegistry, {
    id: 'audit', version: '1', points: 3, pointLimit: 5, enemyCapacity: 5,
    party: team.map((id, i) => ({ build: [...b.players, ...a.players].find(p => p.id === id),
      servant: b.servants[id], slot: i + 1 })),
    enemies: a.enemies.map((e,i) => enemyDefinition(e,i+1)), enemyProfiles: createEnemyProfiles(a), opening,
  });
}
function step(r) {
  const {window:w} = r.advance();
  if (!w) return false;
  const priority = ['continue','enhancedSkill','skill','basic','griffin', 'archer','hyacine','claw','end'];
  const id = priority.find(x => w.options.some(o => o.id === x)) ?? w.options[0].id;
  r.submit(w.id,id);
  return true;
}
function sample(r) {
  const s = r.snapshot();
  return [s, r.history(), r.exportReplay()];
}
function settle(d, seed) {
  const r = new BattleRuntime(d,{seed,mode:'seeded'});
  for(let i=0;i<42 && step(r);i++) { /* bounded input prefix */ }
  return r;
}
const cases = [...ids.map(id=>[id]),['cerydra','hyacine'],['cerydra','archer'],['cyrene','archer'],
  ['castorice','hyacine'],['evernight','hyacine','castorice'],['cyrene','sparkle','evernight','hyacine']];
for(const team of cases) {
  const r = settle(make(team),1);
  const [s,h] = sample(r);
  const ended = h.filter(t=>t.label==='skillEnded' && team.includes(t.detail.actor)).map(t=>t.detail.actor+'/'+t.detail.skill);
  if(team.length===1) assert(ended.length, team[0]);
  console.log(team.join('+'),s.status,s.diagnostic??'', [...new Set(ended)].join(','), JSON.stringify(s.entities.filter(e=>team.includes(e.definition.id)).map(e=>e.counters)));
}
for(const seed of [1,7,29]) {
  const d = make(['cerydra','hyacine']);
  const pair = [seed,seed+1].map(n=>new BattleRuntime(d,{seed:n,mode:'seeded'}));
  for(let i=0;i<42;i++) for(const r of pair) step(r);
  pair.forEach((r,i)=>assert.deepEqual(sample(r),sample(settle(make(['cerydra','hyacine']),seed+i))));
}
console.log('interleaving equivalent');
function opening(team, techniques) {
  const init=team.flatMap(actor=>['passive','equipment'].map(kind=>({actor,kind})));
  const actions=techniques.flatMap(actor=>actor==='castorice'?[{actor,kind:'technique'},{actor,kind:'attack'}]:[{actor,kind:'technique'}]);
  return make(team,[...init,...actions]);
}
const fixed = ['cyrene','evernight','castorice','hyacine'];
const reversed = full.toReversed();
for(const [label,d] of [
  ['recorded',createScenarioDefinition('remembrance-moc')],
  ['fixed',opening(full,fixed)],['slot',opening(full,full)],['swap-fixed',opening(reversed,fixed)],
  ['swap-slot',opening(reversed,reversed)],['no-heal',opening(full,fixed.slice(0,3))],
  ['no-poet',opening(full.slice(0,3),fixed.slice(1))],
]) {
  const r = new BattleRuntime(d,{mode:'seeded',seed:1});
  const s = r.advance();
  console.log(label,s.status,s.window?.actor,s.diagnostic??'',s.entities.filter(e=>e.definition.team==='ally').map(e=>[e.definition.id,Math.floor(e.hp),e.energy,e.counters]).map(e=>JSON.stringify(e)).join(' '));
}
for(const ally of ['hyacine','sparkle','archer','castorice']) {
  const team=['cerydra',ally];
  const d=make(team,[...team.flatMap(actor=>['passive','equipment','entry'].map(kind=>({actor,kind}))),
    {actor:'cerydra',kind:'technique',target:ally}]);
  const r=settle(d,1);
  const h=r.history();
  const i=h.findIndex(t=>t.label==='skillStarted'&&t.detail.actor===ally);
  const j=h.findIndex((t,n)=>n>i && t.label==='skillEnded'&&t.detail.actor===ally);
  console.log('merit',ally,h[i]?.detail.skill,h[i]?.sequence,h[j]?.sequence, JSON.stringify(h.slice(i,j).filter(t=>JSON.stringify(t.detail)?.includes('military-charge')||t.label==='energyChanged'&&t.detail.target==='cerydra').map(t=>[t.label,t.detail])));
}

// Rename a player instance while retaining its configured avatar and profile factory.
for(const id of ids) {
  const base = [...b.players,...a.players].find(p=>p.id===id);
  const renamed = id+'-audit';
  const d = composeScenario(profileRegistry, {
    id:'audit',version:'1',points:3,pointLimit:5,enemyCapacity:5,
    party:[{build:{...base,id:renamed},servant:b.servants[id],slot:1}],
    enemies:a.enemies.map((e,i)=>enemyDefinition(e,i+1)),enemyProfiles:createEnemyProfiles(a),
  });
  const sig=r=>r.history().filter(t=>t.kind==='damage'||t.label==='skillEnded')
    .map(t=>[t.label.replaceAll(renamed,id),t.detail.skill,t.detail.result?.damage]);
  const x=settle(d,1);
  const left=sig(x), right=sig(settle(make([id]),1));
  const j=left.findIndex((e,i)=>JSON.stringify(e)!==JSON.stringify(right[i]));
  console.log('rename',id,x.snapshot().status,left.length,right.length,j,left[j],right[j]);
}
for(const name of ['archer-moc','remembrance-moc']) {
  const aha=createScenarioDefinition(name).profiles.find(p=>p.id==='aha');
  for(const s of aha.skills) {
    const factors=[5,20,25,30,40,45].map(n=>{
      const bounce=s.plan({fieldResources:{'moc/30149/punchline':n}})[0];
      return bounce.failure()[0].attack.hits[0].flat/(b.turbulence.aha.baseDamage*b.turbulence.aha.damageRatio);
    });
    console.log('Aha',name,s.id,factors);
  }
}

if (process.argv.includes('--sweep')) {
for(const team of [['evernight'],['evernight','castorice'],['evernight','sparkle'],['evernight','archer']]) {
  for(let seed=1;seed<=32;seed++){
   const r=settle(make(team),seed);
   const s=r.snapshot();
   if(s.status==='blocked'){console.log(team,seed,s.diagnostic,r.history().slice(-4).map(t=>[t.sequence,t.label])); break;}
   if(seed===32)console.log(team,'ok');
  }
  }
}
