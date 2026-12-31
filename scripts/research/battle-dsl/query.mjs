import {read,manifest,identity} from './lib/source.mjs'
import {resolution} from './lib/core.mjs'
const [flag,name,group='config']=process.argv.slice(2)
const k=new Map(Object.entries({'--type':'types','--field':'fields','--event':'events','--reference':'refs','--hook':'struct','--pair':'pairs','--parent':'parents'})).get(flag)
if(!k||!name||!['config','layout','excel'].includes(group)) throw Error('Use --type|--event|--reference|--field|--hook|--pair|--parent NAME [config|layout|excel]')
if(identity(manifest())!==read('complete').id) throw Error('Run scan.mjs first')
const index=read(group+'-'+k)
const keys=Object.keys(index).filter(x=>x===name || x==='RPG.GameCore.'+name || (k==='refs'&&x.endsWith('|'+name)))
if(!keys.length){console.error('No exact match');process.exitCode=1}
for(const key of keys){
  const r=index[key]
  console.log(JSON.stringify({key,result:k==='refs'?{status:resolution(r),definitions:r.defs.length,uses:r.uses.length,defs:r.defs.slice(0,5),examples:r.uses.slice(0,5)}:r},null,2))
}
