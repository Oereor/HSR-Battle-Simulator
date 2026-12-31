export const escapeKey = key => key.replaceAll('~','~0').replaceAll('/','~1')
const kind = x => x===null?'null':Array.isArray(x)?'array':typeof x
const dict = () => Object.create(null)
const inc = (map,key) => map[key]=(map[key]??0)+1
export function classify(t){
  if (/Camera|PlaySound|PlayAudio|ShowUI|PlayEffect|PlayAnimation|PlayVFX/.test(t)) return 'presentation?'
  if (/Perform|Timeline|Display|Animation|Effect/.test(t)) return 'mixed?'
  if (/^(By|Target)|Modifier|Damage|Heal|Energy|Property|DynamicValue|Predicate|Skill|Action|Die|Stance|Summon|Ability|TaskList|HP|Turn|Attack|Speed|Buff|BoostPoint/.test(t)) return 'logic?'
  return 'unknown'
}
function track(index,key,cat,file,ptr){
  const r=index[key]??={n:0,files:0,categories:dict(),examples:[]}
  r.n++
  if(r.last!==file){
    r.last=file
    r.files++
    if(!r.categories[cat] || r.examples.length<2) r.examples.push([file,ptr])
  }
  inc(r.categories,cat)
  return r
}
function observe(r,x){
  inc(r.kinds??=dict(),kind(x))
  if(Array.isArray(x)){
    for(const item of x) inc(r.items??=dict(),kind(item))
    r.maxLength=Math.max(r.maxLength??0,x.length)
  }
  if(typeof x==='string' && /^[\w.:-]{1,80}$/.test(x) && !r.overflow){
    const values=r.values??=dict()
    if(!(x in values) && Object.keys(values).length===32){
      delete r.values
      r.overflow=true
    }else inc(values,x)
  }
  if(typeof x==='number' && Number.isSafeInteger(x)){
    r.min=Math.min(r.min??x,x)
    r.max=Math.max(r.max??x,x)
  }
}
export function create(){
  return {types:dict(),events:dict(),fields:dict(),parents:dict(),pairs:dict(),refs:dict(),struct:dict(),groups:0}
}
const definitions={Modifiers:'Modifier',GlobalModifiers:'Modifier',ModifierMap:'Modifier',GlobalTargetAlias:'Alias'}
const named={AbilityList:'Ability',SkillList:'Skill',GlobalTemplates:'Template',TaskListTemplate:'Template'}
const links={AbilityName:'Ability',EntryAbility:'Ability',AbilityList:'Ability',ModifierName:'Modifier',TargetAlias:'Alias',Skill:'Skill',SkillTriggerKey:'Skill',TemplateName:'Template'}
export function scan(data,root,file,cat){
  const groups=[]
  function ref(role,name,ptr,def=false){
    if(!role || typeof name!=='string'|| !name) return
    const entry=data.refs[role+'|'+name]??={defs:[],uses:[]}
    entry[def?'defs':'uses'].push([file,ptr])
  }
  function walk(x,p,key,parent,group,owner){
    if(Array.isArray(x)){
      for(let i=0;i<x.length;i++) walk(x[i],p+'/'+i,key,parent,group,owner)
      return
    }
    if(!x || typeof x!=='object'){
      if(key==='AbilityList') ref('Ability',x,p)
      return
    }
    const t=typeof x.$type==='string'?x.$type:''
    if((Object.hasOwn(named,key) && x.Name) || key==='_CallbackList' || Object.hasOwn(definitions,owner)){
      group=new Set()
      groups.push(group)
    }
    if(Object.hasOwn(named,key)) ref(named[key],x.Name,p+'/Name',true)
    let row
    if(t){
      row=track(data.types,t,cat,file,p)
      row.class??=classify(t.split('.').at(-1))
      group?.add(t)
      if(parent) inc(data.parents,parent+'|'+t)
    }
    if(typeof x.Event==='string'){
      const ev=track(data.events,x.Event,cat,file,p+'/Event')
      inc(ev.contexts??=dict(),key)
      if(x.Priority!==undefined) inc(ev.priorities??=dict(),String(x.Priority))
    }
    for(const [k,v] of Object.entries(x)){
      const ptr=p+'/'+escapeKey(k)
      if(Object.hasOwn(definitions,key)) ref(definitions[key],k,ptr,true)
      if(Object.hasOwn(links,k)) ref(links[k],v?.Value??v,ptr+(typeof v?.Value==='string'?'/Value':''))
      if(k==='Alias' && t.endsWith('.TargetAlias')) ref('Alias',v,ptr)
      if(k==='Name' && t.endsWith('.IncludeTaskListTemplate')) ref('Template',v,ptr)
      if(/^On[A-Z]/.test(k)) track(data.struct,k,cat,file,ptr)
      if(!Object.hasOwn(definitions,key) && key!=='Floats' && !/^\d+$/.test(k)){
        const field=track(data.fields,k,cat,file,ptr)
        observe(field,v)
        if(row){
          const f=(row.fields??=dict())[k]??={n:0}
          f.n++
          observe(f,v)
        }
      }
      if(v && typeof v==='object') walk(v,ptr,k,t||parent,group,key)
    }
  }
  walk(root,'','root','',null,'')
  for(const set of groups){
    if(!set.size) continue
    data.groups++
    const ids=[...set].sort()
    for(let i=0;i<ids.length;i++) for(let j=i+1;j<ids.length;j++) inc(data.pairs,ids[i]+'|'+ids[j])
  }
}
export function resolution(r){
  return !r.uses.length?'definitionOnly':!r.defs.length?'unmatched':r.defs.length===1?'candidate':'ambiguous'
}
export function parse(source){
  return JSON.parse(source.replace(/^\uFEFF/,''))
}

