import {fileURLToPath} from 'node:url'
import {execFileSync,spawn} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
export const root=fileURLToPath(new URL('../../../../',import.meta.url))
export const upstream=root+'../TurnBasedGameData'
export const stats=root+'docs/investigations/battle-dsl/statistics/'
export const sha='dde48a7383175f4f12782d145f57c3054d3a5c93'
export const cache=root+'test-results/battle-dsl/'+sha+'/'
export const tables='AvatarConfig AvatarSkillConfig AvatarSkillTreeConfig AvatarRankConfig AvatarSkillConfigLD AvatarRankConfigLD AvatarSkillTreeConfigLD AvatarServantConfig AvatarServantSkillConfig AvatarServantSkillLink AvatarSkillLink EquipmentSkillConfig RelicSetSkillConfig MonsterConfig MonsterSkillConfig MonsterSkillUniqueConfig MonsterTemplateConfig BattleEventConfig SummonUnitData StageConfig'.split(' ')
export function digest(x){return createHash('sha256').update(x).digest('hex')}
export function manifest(){
  const paths='Ability Character GlobalModifier GlobalTaskListTemplate CommonSkillPool AI SummonUnit'.split(' ').map(n=>'Config/Config'+n)
  const list=execFileSync('git',['ls-tree','-rz',sha,'--',...paths,...tables.map(n=>'ExcelOutput/'+n+'.json')],{cwd:upstream,encoding:'utf8',maxBuffer:8e6})
  const rows=list.split('\0').filter(Boolean).map(s=>{
    const [meta,path]=s.split('\t')
    const parts=path.split('/')
    const category=parts[0]==='ExcelOutput'?'Excel':parts[1]+(parts[1]==='ConfigAbility'?'/'+(parts.length>3?parts[2]:'root'):'')
    return {path,oid:meta.split(' ')[2],category,group:path.endsWith('.layout.json')?'layout':category==='Excel'?'excel':'config'}
  })
  if(rows.filter(r=>r.group==='excel').length!==tables.length) throw Error('Missing Excel table')
  return rows
}
export function identity(rows){
  return digest(JSON.stringify(rows)+['lib/core','lib/source','scan'].map(n=>readFileSync(new URL('../'+n+'.mjs',import.meta.url),'utf8').replaceAll('\r\n','\n')).join(''))
}
export async function blobs(rows,visit){
  const proc=spawn('git',['cat-file','--batch'],{cwd:upstream,stdio:['pipe','pipe','inherit']})
  const done=new Promise(resolve=>proc.once('close',resolve))
  proc.stdin.end(rows.map(r=>r.oid+'\n').join(''))
  let rest=Buffer.alloc(0),i=0
  for await(const chunk of proc.stdout){
    rest=Buffer.concat([rest,chunk])
    while(rest.length){
      const split=rest.indexOf(10)
      if(split<0) break
      const [id,kind,size]=rest.toString('ascii',0,split).split(' ')
      if(kind!=='blob'||id!==rows[i].oid) throw Error('Unexpected git object '+id)
      const end=split+1+Number(size)
      if(rest.length<=end) break
      visit(rows[i++],rest.toString('utf8',split+1,end))
      rest=rest.subarray(end+1)
    }
  }
  if(await done || i!==rows.length || rest.length) throw Error('Truncated batch')
}
export const read=name=>JSON.parse(readFileSync(cache+name+'.json','utf8'))

