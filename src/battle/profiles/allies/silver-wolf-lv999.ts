import type { PlayerData, SkillData } from '../../scene-types.js';
import type { BattleView, Effect, EntityProfile, Hit, Step } from '../../types.js';
import { certifiedBanger, pointsFor, punchline } from '../elation.js';
import { activeTrace, buff, counter, entity, living, options, param, rank, skill, trace } from '../queries.js';

const score = 'hidden-score';
const mode = 'invincible-player';
const streak = 'box-triggers';
const enemies = (v: BattleView) => options(v, 'enemy').map(o => o.id);
const set = (entity: string, key: string, amount: number): Effect => ({ kind:'counter', entity, key, amount, set:true });

export function silverWolf(data: PlayerData & { readonly ascension?: readonly SkillData[] }): EntityProfile {
  const actor = data.id;
  const talent = skill(data,'talent'), ult = skill(data,'ultimate'), enhanced = skill(data,'enhancedBasic');
  const active = (v: BattleView) => counter(v,actor,mode) > 0;
  const total = (v: BattleView) => counter(v,actor,score);
  const tier = (v: BattleView) => v.modifiers.find(m=>m.values?.ascension)?.values?.ascension ?? 0;
  const raised = (v: BattleView) => data.ascension?.find(row => row.level === tier(v));
  const original = (v: BattleView) => 1 + Math.min(param(enhanced,6),Math.floor(total(v)/param(enhanced,5)))*param(enhanced,7);
  const cap = (v: BattleView) => {
    const row = raised(v);
    return row ? param(row,0) : param(talent,0) + param(talent,1);
  };
  const gain = (v: BattleView, amount: number): Effect => ({kind:'counter',entity:actor,key:score,amount,max:cap(v),resource:{source:actor}});
  const points = (amount: number): Effect => ({kind:'fieldResource',key:punchline,source:actor,amount});
  const extra = (): Effect => ({ kind:'enqueue',request:{kind:'extra',actor,label:'是机制，不是BUG',acrossWave:'retain'} });
  const bonus = (v: BattleView, targets: string[]): Hit[] => certifiedBanger(v,actor) ? [
    {targets,elation:{skillMultiplier:param(talent,2),effectivePunchline:certifiedBanger(v,actor)}}] : [];

  // 150610/12/18 share the same all-target StanceValue.
  const boxToughness = skill(data,'150618').toughness![1]!;
  function box(fixed?: number): Step {
    return {kind:'compute',run(v) {
      const targets = enemies(v);
      if (!targets.length) return [];
      const label = '头号补给盲盒';
      const hit: Step = {kind:'attack',attack:{actor,label,element:data.element,category:'extra',damageKind:'additional',deferDefeat:true,
        hits:[{targets,toughness:boxToughness,elation:{skillMultiplier:param(ult,2)/targets.length,effectivePunchline:fixed ?? certifiedBanger(v,actor)}}]}};
      if (fixed !== undefined) return [points(param(ult,5)), hit];
      const last = counter(v,actor,'last-box');
      const weight = (n:number, base:number) => last === n ? 0.01 * base : base;
      const p = v.points <= 1 ? 10 : v.points >= v.pointLimit ? 0.001 : v.points >= 4 ? 0.1 : 1;
      const h = total(v) < param(talent,0) ? 10 : total(v) >= cap(v) ? 0.001 : total(v) >= 2*param(talent,0) ? 0.1 : 1;
      return [set(actor,'box-damage',0),
      {kind:'choose',input:'random',label,options:()=>['超超超大剑','爆爆爆炸蛋','怪怪怪味豆'].map((name,i)=>({
        id:String(i+1),label:name,weight:weight(i+1,[1,p,h][i]!)})),
        select(id) {
          const result: Step[] = [set(actor,'last-box',Number(id))];
          // Item3 grants punchline before its own hit, including hidden-score stat updates.
          if (id==='3') result.push(points(param(ult,5)));
          if (id==='2') result.push({kind:'points',actor,amount:param(ult,6)});
          result.push(hit);
          if (id==='1') result.push({kind:'compute',run(current) {
            const target = living(current,'enemy').filter(e=>enemies(current).includes(e.definition.id)).sort((a,b)=>b.hp-a.hp)[0];
            return target ? [{kind:'attack',attack:{actor,label:'超超超大剑',element:data.element,category:'extra',
              trueDamage:true,damageKind:'additional',hits:[{targets:[target.definition.id],crit:false,flat:counter(current,actor,'box-damage')*param(ult,4)}]}}] : [];
          }});
          return result;
        }}];
    }};
  }

  function pauseSalvo(v: BattleView, remaining: number): Step[] {
    const turn = (entity(v,actor)?.turns ?? 0) + 1;
    const extend = counter(v,actor,'salvo-extension-turn') !== turn;
    return [set(actor,'salvo-resume',1),set(actor,'salvo-boxes-left',remaining),set(actor,'salvo-active',0),
      ...(extend ? [set(actor,'salvo-extension-turn',turn), ...v.modifiers.filter(m => m.holder === actor && m.lifetime &&
        !m.dot && !m.breakEffect && !m.values?.debuff && entity(v,m.source)?.definition.team !== 'enemy')
        .map((m):Effect=>({kind:'modifier',modifier:{...m,lifetime:{...m.lifetime!,turns:m.lifetime!.turns+1}}}))] : []),
      {kind:'enqueue',request:{kind:'extra',actor,label:'狼尊时刻·续射',acrossWave:'retain',
        eligible:next=>enemies(next).length>0}}];
  }

  function salvo(start: number, remaining = param(enhanced,4), groupSize = Math.ceil(param(enhanced,2)/param(enhanced,4))): Step {
    return {kind:'compute',run(v) {
      const targets = enemies(v);
      if (!targets.length) return pauseSalvo(v,remaining);
      const count = param(enhanced,2);
      const echo = certifiedBanger(v,actor);
      const make = (ratio:number) => echo ? {elation:{skillMultiplier:ratio,effectivePunchline:echo}} :
        {scaling:{stat:'atk' as const,ratio}};
      const afterBox = (): Step => ({kind:'compute',run:next=>enemies(next).length
        ? [salvo(counter(next,actor,'salvo-fired'),remaining-1,groupSize)] : pauseSalvo(next,remaining-1)});
      if (start < count) {
        const end = Math.min(count,start+groupSize);
        const hits:Hit[] = Array.from({length:end-start},(_,i)=>({targets:[],
          randomTarget:{label:'狼尊时刻 '+(start+i+1),options:next=>options(next,'enemy')},
          toughness:(enhanced.toughness?.[0] ?? 0)/count,...make(param(enhanced,0)/count)}));
        return [{kind:'attack',attack:{actor,label:enhanced.name!,category:'basic',element:data.element,hits,
          deferDefeat:'chain',completion:'action'}}, {kind:'compute',run:next=>{
          if (!enemies(next).length) return pauseSalvo(next,remaining);
          return remaining > 0 ? [box(),afterBox()] : [salvo(end,0,groupSize)];
        }}];
      }
      if (remaining > 0) return [box(),afterBox()];
      return [set(actor,'salvo-finishing',1),{kind:'attack',attack:{actor,label:enhanced.name!,category:'basic',element:data.element,
        hits:[{targets,toughness:enhanced.toughness![1]!,...make(param(enhanced,3)/targets.length)}],
        deferDefeat:'chain',completion:'chainEnd'}},{kind:'compute',run:next=>{
          const left = counter(next,actor,mode)-1;
          return left > 0 ? [set(actor,'salvo-active',0),set(actor,mode,left)] : [set(actor,'salvo-active',0),set(actor,mode,0),
            gain(next,(data.eidolon ? Math.floor(total(next)*rank(data,'150601',0)) : 0)-total(next)),
            {kind:'removeModifier',id:next.modifiers.find(m=>m.key===mode && m.holder===actor)!.id,reason:'completed'}];
        }}];
    }};
  }

  return {id:actor, inspection: (owner, subject, v) => owner === subject ? {
      resources: [{ id: score, name: '隐藏分', value: total(v), max: cap(v), holder: owner }],
    } : {},
    listeners:()=>[
    {kind:'waveStarted',run:(_,v)=>v.modifiers.some(m=>m.key==='supply-beans' && m.holder===actor)
      ? [supply(actor)] : []},
    {kind:'resourceChanged',run(e,v) {
      if (e.resource?.key===punchline && e.resource.reason!=='retained' && (e.amount??0)>0) return [gain(v,e.amount!)];
      if (e.resource?.key!==score || e.target!==actor) return [];
      const rate = param(talent,3);
      const old = v.modifiers.find(m=>m.key===score && m.holder===actor)?.values?.crit ?? 0;
      // The point that crosses 100% still belongs entirely to CriticalChanceScore.
      const needed = Math.ceil(Math.max(0,1-v.stat(actor,'crit_rate')+old)/rate);
      const allocated = Math.min(total(v),needed);
      const crit = allocated*rate;
      const effects:Effect[] = [buff(v,actor,score,'隐藏分',actor,[{stat:'crit_rate',amount:crit},
        {stat:'crit_dmg',amount:(total(v)-allocated)*param(talent,5)}],{values:{crit},stacks:total(v)})];
      if (data.eidolon>=2 && active(v)) {
        const threshold = rank(data,'150602',0);
        const n = Math.floor(e.resource.after/threshold)-Math.floor(e.resource.before/threshold);
        if (n>0) effects.push({kind:'counter',entity:actor,key:mode,amount:n},...Array.from({length:n},extra));
      }
      return effects;
    }},
    {kind:'pointsSpent',run(e,v) {
      if (!active(v) || !certifiedBanger(v,actor)) return [];
      return Array.from({length:e.amount??0},():Effect=>({kind:'enqueue',request:{actor,label:'头号补给盲盒',kind:'ability',
        acrossWave:'retain',steps:[{kind:'chance',label:'补给',probability:next=>param(ult,3)**counter(next,actor,streak),
          success:()=>[{kind:'counter',entity:actor,key:streak,amount:1},box()]}]}}));
    }},
    {kind:'modifierAdded',run(e,v) {
      const row = raised(v);
      if (e.modifier?.values?.ascension && row) {
        return [buff(v,actor,'wolf-ascension',row.name!,actor,[{stat:'crit_dmg',amount:param(row,2)}],
          {parent:e.modifier.id})];
      }
      if (e.modifier?.key==='elation/temporary') return [gain(v,e.modifier.stacks??0)];
      return e.target===actor && e.modifier?.key==='elation/echo' && !e.modifier.values?.retained && row ?
        [gain(v,Math.floor((e.modifier.stacks??0)*param(row,1)))] : [];
    }},
  ],
  afterDamage(detail,a,v) {
    if (a.actor!==actor) return [];
    if (a.label==='头号补给盲盒') return [{kind:'counter',entity:actor,key:'box-damage',amount:(detail.creditedDamage ?? detail.result.damage)}];
    return a.label===enhanced.name && counter(v,actor,'salvo-active') && !counter(v,actor,'salvo-finishing')
      ? [{kind:'counter',entity:actor,key:'salvo-fired',amount:1}] : [];
  },
  breakDamage({actor:source,target,kind},v) {
    if (!active(v) || entity(v,target)?.definition.team!=='enemy') return {};
    return { ...(data.eidolon ? {vulnerabilities:rank(data,'150601',1)} : {}),
      ...(source===actor && kind==='direct' && counter(v,actor,'salvo-active') ? {original:[original(v)]} : {}) };
  },
  hit({attack,target},v) {
    if (!active(v)) return {};
    return { ...(data.eidolon && entity(v,target)?.definition.team==='enemy' ? {vulnerabilities:rank(data,'150601',1)} : {}),
      ...(attack.actor===actor && counter(v,actor,'salvo-active') && !attack.trueDamage ? {original:[original(v)]} : {}) };
  },
  skills:[
    {id:'basic',name:skill(data,'basic').name!,category:'basic',legal:v=>!active(v),targets:v=>options(v,'enemy'),
      plan:(v,_,target)=>[{kind:'attack',attack:{actor,label:skill(data,'basic').name!,category:'basic',element:data.element,
        hits:[{targets:[target!],scaling:{stat:'atk',ratio:param(skill(data,'basic'),0)},toughness:30},...bonus(v,[target!])]}},{kind:'points',actor,amount:1}]},
    {id:'skill',name:skill(data,'skill').name!,category:'skill',legal:v=>!active(v)&&v.points>0,
      pay:()=>[{kind:'points',actor,amount:-1}],plan:v=>[points(param(skill(data,'skill'),1)),{kind:'attack',attack:{actor,
        label:skill(data,'skill').name!,category:'skill',element:data.element,hits:[{targets:enemies(v),scaling:{stat:'atk',ratio:param(skill(data,'skill'),0)},
          toughness:skill(data,'skill').toughness![1]!},...bonus(v,enemies(v))]}}]},
    {id:'ultimate',name:ult.name!,category:'ultimate',legal:v=>!active(v)&&total(v)>=param(ult,0),
      targets:()=>[{id:actor,label:data.name}],plan(v) {
        const n = data.eidolon>=2 ? Math.floor((total(v)-param(talent,0))/rank(data,'150602',0)) : 0;
        return [gain(v,-param(talent,0)),set(actor,mode,param(talent,4)+n),set(actor,streak,0),
          {kind:'modifier',modifier:{id:mode+'/'+v.revision,key:mode,holder:actor,source:actor,name:'无敌玩家',immuneToControl:true}},
          ...(activeTrace(data,'1506103') ? [gain(v,trace(data,'1506103',0))] : []),
          {kind:'advanceBatch',targets:[{entity:actor,ratio:1}]},...Array.from({length:n},extra)];
      }},
    {id:'enhancedBasic',name:enhanced.name!,category:'basic',legal:active,plan:v=>{
      const resume = counter(v,actor,'salvo-resume') > 0;
      const fired = resume ? counter(v,actor,'salvo-fired') : 0;
      const boxes = resume ? counter(v,actor,'salvo-boxes-left') : param(enhanced,4);
      return [set(actor,'salvo-resume',0),set(actor,'salvo-active',1),set(actor,'salvo-finishing',0),
        ...(!resume ? [set(actor,'salvo-fired',0)] : []),
        salvo(fired,boxes,boxes > 0 ? Math.ceil((param(enhanced,2)-fired)/boxes) : 1)];
    }},
    {id:'elation',name:skill(data,'elation').name!,category:'elation',insertOnly:true,plan(v,_,__,progress) {
      const p=pointsFor(v,progress), row=skill(data,'enhancedElation');
      const steps:Step[]=active(v)?[set(actor,streak,0),{kind:'attack',attack:{actor,label:row.name!,category:'elation',element:data.element,
        hits:Array.from({length:param(row,1)},()=>({targets:[],toughness:row.toughness![0]!,randomTarget:{label:row.name!,options:next=>options(next,'enemy')},
          elation:{skillMultiplier:param(row,0),effectivePunchline:p}}))}}]:[gain(v,param(skill(data,'elation'),0))];
      if (activeTrace(data,'1506102')) {
        for (const i of [0,1]) if (p>=trace(data,'1506102',i)) steps.push(gain(v,trace(data,'1506102',i+2)));
      }
      return steps;
    }},
    {id:'technique',name:skill(data,'technique').name!,category:'technique',insertOnly:true,plan:()=>[box(param(skill(data,'technique'),0))]},
  ]};
}

function supply(actor:string):Effect {
  return {kind:'enqueue',request:{kind:'ability',actor,skill:'technique',label:'头号补给盲盒'}};
}

export function silverTechnique(data:PlayerData):Step[] {
  return [{kind:'modifier',modifier:{id:'supply-beans/'+data.id,key:'supply-beans',name:'怪怪怪味豆',
    holder:data.id,source:data.id,dispellable:false}},supply(data.id)];
}

export function silverPassive(data:PlayerData):Step[] {
  const actor=data.id, key='1506101';
  if (!activeTrace(data,key)) return [];
  return [{kind:'compute',run:v=>[buff(v,actor,key,'假结局速通攻略',actor,[],{live:[{id:key,source:{instanceId:key,effectId:key},
    target:{entity:actor,stat:'elation_dmg'},stage:'afterConversion',reads:[{entity:actor,stat:'spd',view:'effective'}],
    evaluate:([spd])=>spd!<trace(data,key,0)?0:trace(data,key,1)+Math.min(trace(data,key,4),Math.floor(spd!-trace(data,key,0)))*trace(data,key,3)}]})]}];
}
