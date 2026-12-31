import {read,stats,identity,manifest,blobs} from './lib/source.mjs'
import {writeFileSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const id=identity(manifest())
assert.equal(read('complete').id,id)
const refs=read('config-refs'),excel=read('excel-refs')
const out={id,byClass:{},opaque:{},links:{},callbacks:{},fields:{},leaders:{}}
const types=read('config-types'),fields=read('config-fields'),events=read('config-events')
for(const r of Object.values(types)){
  const a=out.byClass[r.class]??={types:0,nodes:0}
  a.types++
  a.nodes+=r.n
}
for(const [key,map] of Object.entries({types,fields})){
  const subset=Object.entries(map).filter(([k])=>/^[A-Z]{11}$/.test(k))
  out.opaque[key]={keys:subset.length,instances:subset.reduce((n,[,v])=>n+v.n,0)}
}
for(const [name,map,filter] of [
  ['include',refs,(k,p)=>k.startsWith('Template|')&&p.endsWith('/Name')],
  ['templateName',refs,(k,p)=>k.startsWith('Template|')&&p.endsWith('/TemplateName')],
  ['entry',refs,(k,p)=>k.startsWith('Ability|')&&p.endsWith('/EntryAbility')],
  ['excelAbility',excel,k=>k.startsWith('Ability|')],
  ['excelSkill',excel,k=>k.startsWith('Skill|')]
]){
  const r=out.links[name]={unique:0,multiple:0,none:0,sameFile:0}
  for(const [k,v] of Object.entries(map)){
    const defs=refs[k]?.defs??[]
    const paths=new Set(defs.map(([file])=>file))
    for(const [file,p] of v.uses) if(filter(k,p)){
      r[defs.length===0?'none':defs.length===1?'unique':'multiple']++
      if(paths.has(file)) r.sameFile++
    }
  }
}
const cb=Object.keys(events).filter(k=>events[k].contexts._CallbackList)
const listen=cb.filter(k=>k.startsWith('OnListen'))
out.callbacks={names:cb.length,count:cb.reduce((n,k)=>n+events[k].contexts._CallbackList,0),listen:listen.length,paired:listen.filter(k=>cb.includes('On'+k.slice(8))).length}
for(const k of 'SkillList SkillAbilityList EntryAbility GlobalModifiers GlobalTemplates GlobalTargetAlias Stacking LifeStepMoment LifeTime MaxLayer BehaviorFlagList _CallbackList DynamicKey DynamicValues ContextScope PostfixExpr OpCodes DynamicHashes FixedValues'.split(' ')){
  const {n,files,kinds,values}=fields[k]
  out.fields[k]={n,files,kinds,values}
}
for(const k of ['pairs','parents']) out.leaders[k]=Object.entries(read('config-'+k)).sort((a,b)=>b[1]-a[1]).slice(0,10)
const groupMatch={first:0,later:0,absent:0,ambiguousGroup:0,noGroup:0,empty:0}
const aiRoots={},pool={wrapped:0,named:0,other:0}
const servant={rows:0,destroy:0}
await blobs(manifest().filter(r=>r.group==='config'&&['ConfigCharacter','ConfigAI','ConfigCommonSkillPool'].includes(r.category)||r.path==='ExcelOutput/SummonUnitData.json'),(r,source)=>{
  const x=JSON.parse(source)
  if(r.category==='ConfigAI'){
    for(const key of ['DecisionList','GroupsMap','SkillMap','RootState']) if(Object.hasOwn(x,key)) aiRoots[key]=(aiRoots[key]??0)+1
  }else if(r.category==='ConfigCharacter' && Array.isArray(x.SkillList)){
    for(const skill of x.SkillList){
      if(!skill.EntryAbility){groupMatch.empty++;continue}
      const group=(x.SkillAbilityList??[]).filter(a=>a.Skill===skill.Name)
      if(!group.length){groupMatch.noGroup++;continue}
      if(group.length>1){groupMatch.ambiguousGroup++;continue}
      const i=(group[0].AbilityList??[]).indexOf(skill.EntryAbility)
      groupMatch[i<0?'absent':i===0?'first':'later']++
    }
  }else if(r.category==='ConfigCommonSkillPool'){
    for(const p of x.PoolList??[]) for(const s of p.SkillList??[]) pool[s.Config?.Name?'wrapped':s.Name?'named':'other']++
  }else if(r.category==='Excel'){
    servant.rows=x.length
    servant.destroy=x.filter(a=>a.DestroyOnEnterBattle===true).length
  }
})
Object.assign(out,{groupMatch,aiRoots,pool,summonUnitData:servant})
const raw=JSON.stringify(out,null,2)+'\n'
if(process.argv.includes('--check')) assert.equal(readFileSync(stats+'derived.json','utf8').replaceAll('\r\n','\n'),raw)
else writeFileSync(stats+'derived.json',raw)
console.log(out.links)

