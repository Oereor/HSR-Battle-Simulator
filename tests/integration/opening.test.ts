import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { BattleRuntime, battleScenarios, createScenarioDefinition, definitionForReplay, openingPreset,
  scenarioTeam, validateOpening } from '../../src/index.js';
import type { OpeningConfiguration } from '../../src/index.js';

const id = 'break-moc';
const recorded = openingPreset(id);
function run(opening: OpeningConfiguration, scenario = id) {
  const battle = new BattleRuntime(createScenarioDefinition(scenario, { opening }));
  expect(battle.advance().diagnostic).toBeUndefined();
  return { battle, state: battle.checkpoint('checkpoint:system:opening')!.snapshot };
}

it('checks all registered openings including the functional direct entry', () => {
  const actors = new Set<string>();
  for (const scene of battleScenarios) {
    const team = scenarioTeam(scene.id);
    for (const member of team) {
      expect(member.rules).toBeDefined();
      actors.add(member.actor);
    }
    const preset = openingPreset(scene.id);
    if (scene.hasRecording) {
      const data = JSON.parse(readFileSync('scenarios/' + scene.id + '/operations.json', 'utf8'));
      expect(preset.techniques).toEqual(data.techniques.map(({actor,target}: {actor:string;target?:string}) =>
        target ? {actor,target} : {actor}));
      expect(preset.initiation).toEqual(data.entry.kind === 'entry' ? { kind:'entry' } :
        { actor:data.entry.actor, kind:data.entry.kind === 'fieldBasic' ? 'attack' : 'technique' });
    } else {
      expect(preset).toEqual(openingPreset(scene.id, 'none'));
      expect(() => openingPreset(scene.id, 'recorded')).toThrow();
    }
    for (const opening of [openingPreset(scene.id,'none'),preset]) {
      const battle = new BattleRuntime(createScenarioDefinition(scene.id, { opening, enemySteering:true }));
      expect(battle.advance().diagnostic).toBeUndefined();
      const replay = JSON.parse(JSON.stringify(battle.exportReplay()));
      expect(BattleRuntime.replay(definitionForReplay(replay),replay).history()).toEqual(battle.history());
    }
  }
  expect(actors.size).toBe(18);
});

it('rejects illegal actors, targets, initiators, repeats and field conflicts', () => {
  const team = scenarioTeam('archer-moc');
  const entry = { kind:'entry' };
  for (const use of [{actor:'cerydra'}, {actor:'cerydra',target:'griffin'}, {actor:'sparkle',target:'archer'},
    {actor:'firefly'}, {actor:'archer'}]) {
    expect(() => validateOpening(team,{ techniques:[use], initiation:entry })).toThrow();
  }
  for (const initiation of [{kind:'attack',actor:'sparkle'}, {kind:'technique',actor:'archer'}, {kind:'entry',actor:'archer'}])
    expect(() => validateOpening(team,{ techniques:[], initiation })).toThrow();
  expect(() => validateOpening(team,{ techniques:[{actor:'archer'},{actor:'sparkle'}],
    initiation:{kind:'technique',actor:'archer'} })).toThrow();
  const mixed = [...scenarioTeam(id), ...scenarioTeam('remembrance-moc')];
  expect(() => validateOpening(mixed,{techniques:[{actor:'cyrene'},{actor:'dahlia'}],initiation:entry})).toThrow('领域');
  const twice = {techniques:[{actor:'sparkle'},{actor:'sparkle'}],initiation:entry};
  expect(() => validateOpening(team,twice)).toThrow('重复');
  expect(validateOpening(team.map(m => ({...m,rules:{...m.rules,maxUses:2}})),twice)).toEqual(twice);
});

it('binds even deferred usage order and targets to the replay identity', () => {
  const key = 'archer-moc';
  const opening = openingPreset(key);
  const reordered = { ...opening, techniques: [opening.techniques[1]!,opening.techniques[0]!,...opening.techniques.slice(2)] };
  const changed = { ...opening, techniques: opening.techniques.map(t => t.target ? {...t,target:'sparkle'} : t) };
  const {battle} = run(opening,key);
  const replay = battle.exportReplay();
  const bound = definitionForReplay(replay).configuration!;
  expect(Object.isFrozen(bound)).toBe(true);
  expect(Object.isFrozen(bound.techniques[0])).toBe(true);
  expect(run(changed,key).state.modifiers).toContainEqual(expect.objectContaining({key:'military-merit',holder:'sparkle'}));
  for (const value of [reordered,changed]) {
    const edited = {...replay, opening:value};
    expect(() => BattleRuntime.replay(definitionForReplay(edited),edited)).toThrow();
    expect(() => BattleRuntime.replay(definitionForReplay(replay),edited)).toThrow();
  }
});

it('keeps entry effects with no techniques and resolves the separate Castorice attack exactly once', () => {
  const key = 'remembrance-moc';
  const none = openingPreset(key,'none');
  for (const opening of [none, { ...none, initiation:{kind:'attack' as const,actor:'castorice'} }]) {
    const {state} = run(opening,key);
    expect(state.entities.find(e => e.definition.id === 'castorice')?.counters.newbud).toBe(10200);
    expect(state.entities.filter(e => e.definition.profile === 'evey')).toHaveLength(1);
    expect(state.entities.some(e => e.definition.profile === 'netherwing')).toBe(false);
  }
  expect(run(openingPreset(key),key).state.entities.filter(e => e.definition.profile === 'netherwing')).toHaveLength(1);
});

it('settles full opening buffs, advance, weakness, fixed and efficiency-scaled reductions at the opening checkpoint', () => {
  const { battle, state } = run(recorded);
  const effects = (key:string) => state.modifiers.filter(m => m.key === key);
  expect(effects('dahlia-dancer').map(m => m.holder)).toEqual(['dahlia','firefly']);
  expect(effects('zone-efficiency')).toHaveLength(4);
  expect(effects('zone-permission')).toHaveLength(2);
  expect(effects('implant-speed')).toHaveLength(1);
  for (const actor of scenarioTeam(id)) {
    const inspected = battle.inspectEntity(actor.actor,'checkpoint:system:opening').effects;
    const harmony = inspected.filter(e => e.key === 'harmony-technique');
    expect(harmony).toHaveLength(1);
    expect(harmony[0]).toMatchObject({ lifetime:{ turns:2 },values:[{label:'break_dmg',value:0.3}] });
    if (actor.actor === 'firefly') expect(inspected.find(e => e.key === 'implant-speed')).toMatchObject({
      values:[{label:'spd',whiteRatio:0.3,value:31.2}],
    });
  }
  const fugue = state.queue.find(e => e.entity === 'fugue')!;
  expect(fugue.remainingAV * fugue.effectiveSpeed).toBeCloseTo(6000);
  for (const key of ['fire-implant','fugue-defense']) {
    expect(effects(key).map(m => m.lifetime?.turns)).toEqual([2,2]);
  }
  const history = battle.history();
  expect(history.filter(e => e.kind === 'decision' && e.label.includes('防御降低'))).toHaveLength(2);
  const hits = history.filter(e => e.kind === 'damage' && e.label.includes('焦土陨击'));
  expect(hits).toHaveLength(2);
  for (const hit of hits) expect(hit.detail).toMatchObject({ toughness:{ base:60,applied:90,efficiency:0.5,fixed:false,
    implants:[expect.any(String)] } });
  const fixed = history.filter(e => e.kind === 'reduction' && e.context.attack === hits[0]!.context.attack);
  expect(fixed).toHaveLength(2);
  for (const hit of fixed) expect(hit.detail).toMatchObject({ fixed:true,applied:60,efficiency:0 });
  expect(history.filter(e => e.kind === 'damage' && e.label.includes('dahlia-technique'))).toHaveLength(2);
});

it('isolates optional techniques and the passive partner fallback', () => {
  const direct = openingPreset(id,'none');
  const single = run({...direct,techniques:[{actor:'dahlia'}]}).state;
  const partial = run({...recorded,techniques:[{actor:'fugue'},{actor:'firefly'}]}).state;
  for (const state of [single,partial]) {
    expect(state.modifiers.filter(m => m.key === 'dahlia-dancer')).toHaveLength(2);
    expect(state.modifiers.filter(m => m.key === 'harmony-technique')).toHaveLength(0);
    expect(state.modifiers.filter(m => m.key === 'attack-to-break')).toHaveLength(1);
  }
  expect(single.modifiers.some(m => m.key === 'dahlia-zone')).toBe(true);
  expect(single.modifiers.some(m => m.key === 'fire-implant')).toBe(false);
  expect(partial.modifiers.some(m => m.key === 'dahlia-zone')).toBe(false);
  expect(partial.modifiers.some(m => m.key === 'implant-speed')).toBe(true);
});

it('caps the entry energy gain and exposes uncertain defense rolls in observation mode', () => {
  const definition = createScenarioDefinition(id,{opening:recorded});
  // The normal talent supplies the 50% floor. Spend energy after it to exercise the conditional refund.
  const low = new BattleRuntime({...definition,opening:definition.opening.flatMap(step =>
    step.kind === 'call' && step.label === 'firefly／passive'
      ? [step,{kind:'energy' as const,entity:'firefly',amount:-60}] : [step])});
  low.advance();
  expect(low.checkpoint('checkpoint:system:opening')!.snapshot.entities.find(e => e.definition.id === 'firefly')?.energy).toBe(84);
  const uncertain = {...definition,entities:definition.entities.map(e => e.id !== 'fugue' ? e : {
    ...e,stats:{...e.stats,effect_hit:{mode:'split' as const,convertible:0,converted:0}},
  })};
  const observed = new BattleRuntime(uncertain,{mode:'observed'});
  for (const choice of ['no','yes']) {
    const window = observed.advance().window!;
    expect(window.label).toContain('防御降低');
    observed.submit(window.id,choice);
  }
  expect(observed.advance().modifiers.filter(m => m.key === 'fugue-defense').map(m => m.holder)).toEqual(['black-griffin']);
  const seeded = new BattleRuntime(uncertain,{mode:'seeded',seed:41});
  expect(seeded.advance()).toEqual(new BattleRuntime(uncertain,{mode:'seeded',seed:41}).advance());
});

it('开战能力副本不能修改下一次构建的权威规则', () => {
  const rules = scenarioTeam('acheron-moc').find(m => m.actor === 'sparkle')!.rules!;
  Object.assign(rules, { maxUses: 2 });
  expect(() => createScenarioDefinition('acheron-moc', { opening: {
    techniques: [{ actor: 'sparkle' }, { actor: 'sparkle' }], initiation: { kind: 'entry' },
  } })).toThrow(/重复秘技/);
});

it('拒绝外部无效预设和非布尔敌方控制', () => {
  expect(() => Reflect.apply(openingPreset, undefined, [id, 'missing'])).toThrow(/预设/);
  expect(() => Reflect.apply(createScenarioDefinition, undefined, [id, { enemySteering: 'false' }])).toThrow(/布尔/);
});
