import assert from 'node:assert/strict'
import {existsSync,readFileSync,readdirSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {manifest,identity,cache,read,stats,blobs,digest,root} from './lib/source.mjs'
import {parse,create,scan} from './lib/core.mjs'
const summary=JSON.parse(readFileSync(stats+'summary.json','utf8'))
const rows=manifest(),run=read('complete'),dir=resolve(stats,'..')
assert.equal(identity(rows),run.id)
assert.equal(run.id,summary.id)
assert.equal(rows.length,summary.files)
assert.deepEqual(read('files'),rows.map(r=>({...r,status:'ok'})))
assert.deepEqual(summary.failed,[])
assert.deepEqual(summary.excluded,[])
for(const [k,hash] of Object.entries(run.hashes)) assert.equal(digest(readFileSync(cache+k+'.json')),hash,k)
for(const [g,r] of Object.entries(summary.groups)){
  const types=read(g+'-types')
  assert.equal(rows.filter(x=>x.group===g).length,r.parsed)
  assert.equal(Object.keys(types).length,r.types)
  assert.equal(Object.values(types).reduce((a,b)=>a+b.n,0),r.nodes)
  for(const v of Object.values(types)){
    assert.equal(Object.values(v.categories).reduce((a,b)=>a+b,0),v.n)
    assert.ok(v.files<=v.n)
    for(const f of Object.values(v.fields??{})) assert.ok(f.n<=v.n)
  }
}
const check=new Map()
function add(path,pointer,key,name){
  if(!check.has(path)) check.set(path,[])
  check.get(path).push({pointer,key,name})
}
for(const k of ['types','events','struct']){
  const table=readFileSync(stats+k+'.tsv','utf8').trimEnd().split(/\r?\n/).slice(1)
  const index=read('config-'+k)
  assert.equal(table.length,Object.keys(index).length)
  for(const line of table){
    const [name,n,files,c,path,p]=line.split('\t')
    const v=index[name]
    assert.deepEqual([+n,+files,c,path,p],[v.n,v.files,v.class??k,...v.examples[0]])
    add(path,p,k,name)
  }
}
function docs(folder){
  for(const f of readdirSync(folder,{withFileTypes:true})){
    const p=resolve(folder,f.name)
    if(f.isDirectory()) docs(p)
    else if(p.endsWith('.md')){
      const body=readFileSync(p,'utf8')
      for(const [,target] of body.matchAll(/\[[^\]\n]*\]\(([^)\n]+)\)/g)){
        if(!/^(https?:|#)/.test(target)) assert.ok(existsSync(resolve(dirname(p),target.split('#')[0])),p+' '+target)
      }
    }
  }
}
if(process.argv.includes('--docs')){
  docs(dir)
  for(const letter of [...'ABCDEFGH','OBS']){
    const lines=readFileSync(resolve(dir,'evidence',letter+'.tsv'),'utf8').trimEnd().split(/\r?\n/).slice(1)
    assert.ok(lines.length)
    for(const line of lines){
      const [id,path,p]=line.split('\t')
      assert.ok(id.startsWith(letter+'-'),id)
      if(letter==='H') assert.ok(+p>0 && +p<=readFileSync(resolve(root,path),'utf8').split('\n').length,path)
      else add(path,p,'evidence',id)
    }
  }
}
add('Config/ConfigCommonSkillPool/Avatar_HimekoNovaAssist.json','/PoolList/0/SkillList/0/Config/Name','expected','Skill51Fake')
add('Config/ConfigAbility/Avatar/Avatar_Tribbie_00_Ability.json','/AbilityList/7/Modifiers/MAvatar_Tribbie_00_Passive_Listen/_CallbackList/1/Event','expected','OnListenAfterSkillUse')
add('Config/ConfigAbility/RelicAbility.layout.json','/BakeInfoLayouts/0/UniqueName','expected','RelicAbility100')
const repeat=process.argv.includes('--repeat')
const all={config:create(),excel:create(),layout:create()}
let checked=0
await blobs(repeat?rows:rows.filter(r=>check.has(r.path)),(r,source)=>{
  const json=parse(source)
  if(repeat) scan(all[r.group],json,r.path,r.category)
  for(const {pointer:p,key,name} of check.get(r.path)??[]){
    let v=json
    if(p!==''){
      assert.ok(p.startsWith('/'),name+' '+p)
      for(const k of p.slice(1).split('/')) v=v?.[k.replaceAll('~1','/').replaceAll('~0','~')]
    }
    assert.notEqual(v,undefined,name+' '+r.path+' '+p)
    if(key==='types') assert.equal(v.$type,name)
    if(key==='events'||key==='expected') assert.equal(v,name)
    checked++
  }
  check.delete(r.path)
})
assert.deepEqual([...check.keys()],[])
if(repeat) for(const [g,data] of Object.entries(all)) for(const [k,v] of Object.entries(data)){
  const raw=JSON.stringify(v,(key,value)=>key==='last'&&typeof value==='string'?undefined:value)
  assert.equal(digest(raw),run.hashes[g+'-'+k],g+'-'+k)
}
console.log({files:rows.length,checked,repeat,id:run.id})

