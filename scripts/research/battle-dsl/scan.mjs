import {mkdirSync,writeFileSync,existsSync} from 'node:fs'
import {create,scan,resolution,parse} from './lib/core.mjs'
import {manifest,identity,blobs,cache,stats,sha,digest,read,tables} from './lib/source.mjs'
const rows=manifest(),id=identity(rows),start=new Date().toISOString()
const groups={config:create(),layout:create(),excel:create()}
const summary={sha,id,files:rows.length,failed:[],excluded:[],tables,groups:{}}
mkdirSync(cache,{recursive:true})
mkdirSync(stats,{recursive:true})
if(!process.argv.includes('--force') && existsSync(cache+'complete.json') && read('complete').id===id && existsSync(stats+'summary.json')){
  console.log('Cached',id)
  process.exit(0)
}
const out=(p,s)=>writeFileSync(p,s,'utf8')
out(cache+'complete.json','{}')
await blobs(rows,(row,source)=>{
  if(!row.path.endsWith('.json')){
    row.status='non-JSON'
    summary.excluded.push(row.path)
    return
  }
  let json
  try{json=parse(source)}catch(e){
    row.status=e.name
    summary.failed.push(row.path)
    return
  }
  row.status='ok'
  scan(groups[row.group],json,row.path,row.category)
})
const hashes={}
function save(k,v){
  const raw=JSON.stringify(v,(key,value)=>key==='last'&&typeof value==='string'?undefined:value)
  hashes[k]=digest(raw)
  out(cache+k+'.json',raw)
}
save('files',rows)
for(const [g,d] of Object.entries(groups)){
  const info=summary.groups[g]={parsed:0,categories:{},types:Object.keys(d.types).length,nodes:Object.values(d.types).reduce((n,r)=>n+r.n,0),events:Object.keys(d.events).length,fields:Object.keys(d.fields).length,groups:d.groups,pairs:Object.keys(d.pairs).length,parents:Object.keys(d.parents).length,references:{}}
  for(const r of rows) if(r.group===g && r.status==='ok'){
    info.parsed++
    info.categories[r.category]=(info.categories[r.category]??0)+1
  }
  for(const [name,r] of Object.entries(d.refs)){
    const kind=name.split('|')[0],status=resolution(r)
    const rr=info.references[kind]??={definitions:0,uses:0}
    rr.definitions+=r.defs.length
    rr.uses+=r.uses.length
    rr[status]=(rr[status]??0)+1
  }
  for(const [k,v] of Object.entries(d)) save(g+'-'+k,v)
}
for(const k of ['types','events','struct']){
  const lines=['name\tinstances\tfiles\tclass\tpath\tpointer']
  for(const [name,v] of Object.entries(groups.config[k]).sort((a,b)=>b[1].n-a[1].n)){
    lines.push([name,v.n,v.files,v.class??k,...v.examples[0]].join('\t'))
  }
  out(stats+k+'.tsv',lines.join('\n')+'\n')
}
out(stats+'summary.json',JSON.stringify(summary,null,2)+'\n')
const run={start,end:new Date().toISOString(),node:process.version,platform:process.platform,id,hashes}
out(cache+'complete.json',JSON.stringify(run,null,2))
console.log(JSON.stringify({...summary,start,end:run.end}))
if(summary.failed.length) process.exitCode=1
