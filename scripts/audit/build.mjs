// Node 24 --experimental-transform-types. No account input or writes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { BattleRuntime, composeBuild, composeScenario, profileRegistry } from '../../dist/headless/index.js';
import { createEnemyProfiles, enemyDefinition } from '../../dist/headless/battle/profiles/enemies.js';
import lowDragon from '../../src/battle/data/castorice-75.json' with { type: 'json' };
import a from '../../src/battle/data/wave-one.json' with { type: 'json' };
import b from '../../src/battle/data/remembrance-moc.json' with { type: 'json' };
import runtime from '../../../HSR-Database/src/lib/generated/runtime/player.json' with { type: 'json' };
registerHooks({
  resolve(specifier, context, next) {
    try { return next(specifier, context); }
    catch (error) {
      if (specifier.startsWith('.') && specifier.endsWith('.js') && error.code === 'ERR_MODULE_NOT_FOUND')
        return next(specifier.slice(0, -3) + '.ts', context);
      throw error;
    }
  },
});
const { collectPropertyContributions, synthesizePlayerCharacter } =
  await import('../../../HSR-Database/src/lib/player/stat-synthesis.ts');
const table = name => JSON.parse(readFileSync(new URL(
  '../../../TurnBasedGameData/ExcelOutput/' + name + '.json', import.meta.url), 'utf8'),
  (k, v, ctx) => k === 'Hash' ? ctx.source : v);
const sets = table('RelicSetSkillConfig');
const cones = table('EquipmentSkillConfig');
const skills = table('AvatarSkillConfig');
const params = row => row.ParamList.map(p => p.Value);
const desc = cones.find(row => row.SkillID === 23042 && row.Level === 1).SkillDesc.Hash;
console.log('23042', desc, JSON.parse(readFileSync(new URL(
  '../../../TurnBasedGameData/TextMap/TextMapCHS.json', import.meta.url), 'utf8'))[desc]);
const players = Object.fromEntries([...a.players, ...b.players].map(p => [p.id, p]));
const { cerydra, sparkle, archer, hyacine, evernight } = players;
function rebuild(base, change = {}) {
  const p = structuredClone({ ...base, ...change });
  const c = p.lightCone;
  if (c) c.params = params(cones.find(x => x.SkillID === c.id && x.Level === c.rank));
  const raw = { ...p, avatarId: String(p.avatarId), lightCone: c && {
    ...c, lightConeId: String(c.id), superimposition: c.rank,
  } };
  const { contributions, diagnostics } = collectPropertyContributions(raw, runtime);
  assert.deepEqual(diagnostics, []);
  p.properties = contributions;
  p.stats = synthesizePlayerCharacter(raw, runtime).values;
  for (const [key, suffix] of Object.entries({ hp: 'HP', atk: 'Attack', def: 'Defence', spd: 'Speed' }))
    p.white[key] = contributions.filter(x => x.propertyType === 'Base' + suffix).reduce((n, x) => n + x.value, 0);
  const count = new Map();
  for (const relic of p.relics) {
    const set = Number(runtime.relics[relic.tid].setId);
    count.set(set, (count.get(set) ?? 0) + 1);
  }
  p.relicSets = [...count].map(([id, n]) => ({
    id, count: n, thresholds: base.relicSets.find(x => x.id === id)?.thresholds ?? [],
    bonuses: sets.filter(r => r.SetID === id && r.RequireNum <= n).map(r => ({
      required: r.RequireNum, ability: r.AbilityName, params: r.AbilityParamList.map(x => x.Value),
    })),
  }));
  if (p.id === 'cerydra') {
    const row = skills.find(x => x.SkillID === 141202 && x.Level === p.traces.find(t => t.pointId === '1412002').rawLevel);
    p.skills.skill = { ...p.skills.skill, level: row.Level, params: params(row) };
  }
  return p;
}
const member = (build, index = 0) => ({ build, slot: index + 1, servant: build.id === 'castorice' && build.level === 75
  ? { ...b.servants[build.id], ...lowDragon.servant } : b.servants[build.id] });
const compose = p => composeBuild(profileRegistry, member(p));
for (const p of Object.values(players)) {
  const copy = rebuild(p);
  for (const key of ['white', 'properties', 'stats', 'lightCone', 'skills'])
    assert.deepEqual(copy[key], p[key], p.id + '/' + key);
}
const mixed = [...cerydra.relics.slice(0, 2), ...archer.relics.slice(2, 4)];
const low = cerydra.traces.filter(t => !t.pointId.startsWith('14121') && !t.pointId.startsWith('14122'))
  .map(t => t.pointId === '1412002' ? { ...t, rawLevel: 1 } : t);
// Skill-tree ParamList of 1412002 is empty at both levels. Skill values come from AvatarSkillConfig.
const skill1 = rebuild(cerydra, { traces: low, traceParameters: Object.fromEntries(low.map(t =>
  [t.pointId, cerydra.traceParameters[t.pointId]])) });
const dance = rebuild(cerydra, { lightCone: sparkle.lightCone });
const rainbow = rebuild(evernight, { lightCone: hyacine.lightCone });
const wrong = rebuild(cerydra, { lightCone: archer.lightCone });
const cases = {
  none: rebuild(cerydra, { lightCone: undefined, relics: [] }),
  one: rebuild(cerydra, { relics: mixed.slice(0, 1) }),
  pair: rebuild(cerydra, { relics: mixed.slice(0, 2) }),
  four: rebuild(cerydra, { relics: cerydra.relics.slice(0, 4) }),
  mixed: rebuild(cerydra, { relics: mixed }), wrong, dance, rainbow, skill1,
  lower: rebuild(cerydra, { level: 75, lightCone: { ...cerydra.lightCone, level: 75, rank: 1 } }),
  e0: rebuild(evernight, { eidolon: 0, ranks: {} }),
  noCone: rebuild(hyacine, { lightCone: undefined }),
  alternate: rebuild(cerydra, { relics: [...sparkle.relics.slice(0, 4), ...cerydra.relics.slice(4)] }),
};
for (const [name, p] of Object.entries(cases)) {
  const { entity, profiles } = compose(p);
  assert.equal(entity.stats.hp.white, p.white.hp);
  console.log(name, p.id, p.eidolon, entity.stats.hp.white, p.skills.skill.params[0],
    profiles[0].behaviors.map(x => x.id).join(','), p.relicSets.map(x => x.id + 'x' + x.count).join(','));
}
assert(!Object.values(compose(wrong).entity.stats).some(s => s.sources?.some(x => x.source === 'lightConeAbility')));
assert(cases.lower.lightCone.params[1] !== cerydra.lightCone.params[1]);
function run(team, ult = false, expectedBlock = false) {
  const battle = new BattleRuntime(composeScenario(profileRegistry, {
    id: 'build', version: '1', points: 3, pointLimit: 5,
    ...(team[0].id === 'castorice' ? { opening: ['passive', 'equipment', 'technique', 'attack'].map(kind =>
      ({ actor: 'castorice', kind })) } : {}),
    party: team.map((p, i) => ({ ...member(p, i), initialEnergy: ult ? p.energyMax : 0 })),
    enemies: [enemyDefinition(a.enemies[0], 1)], enemyProfiles: createEnemyProfiles(a),
  }), { seed: 1, mode: 'seeded' });
  if (ult) battle.queueUltimate(team.at(-1).id === 'hyacine' ? 'hyacine' : 'cerydra', 'ultimate');
  for (let i = 0; i < (ult && team[0].id === 'cerydra' ? 2 : 10); i++) {
    const s = battle.advance();
    const w = s.window;
    if (!w) break;
    const opt = w.options.find(x => x.id === 'skill') ?? w.options[0];
    battle.submit(w.id, opt.id);
  }
  const s = battle.snapshot();
  if (expectedBlock) {
    assert.equal(s.status, 'blocked');
    console.log(s.diagnostic);
    return [];
  }
  assert.notEqual(s.status, 'blocked', s.diagnostic);
  const events = battle.history();
  console.log(team.map(p => p.id + '/E' + p.eidolon + '/' + p.lightCone?.id), s.status);
  for (const t of events) {
    if (t.kind === 'damage' && (t.detail.actor.startsWith('ica') || t.detail.actor.includes('evey') || t.detail.actor.includes('netherwing')) && t.detail.hit === 1)
      console.log(t.sequence, t.label, 'vulnerability', t.detail.result.vulnerability.terms.map(v => v.value));
    if (t.kind === 'commit') for (const e of t.detail) if (e.key === 'cone-hp') console.log(t.sequence, e.entity, e.amount);
    if (t.label === 'timelineAdjusted' && ult && team[0].id === 'cerydra') console.log(t.sequence, t.detail.target, t.detail.amount);
  }
  return events;
}
const advances = events => events.filter(t => t.label === 'timelineAdjusted' && t.detail.amount === -1600).map(t => t.detail.target);
assert.deepEqual(advances(run([dance, sparkle], true)), ['cerydra', 'sparkle']);
assert.deepEqual(advances(run([cerydra, sparkle], true)), []);
const extra = events => events.filter(t => t.kind === 'damage' && t.label.includes('愿虹'));
assert(extra(run([hyacine], true)).length > 0);
assert.equal(extra(run([cases.noCone], true)).length, 0);
for (const p of [rainbow, rebuild(evernight, { eidolon: 0, ranks: {}, lightCone: hyacine.lightCone })]) {
  const events = run([p]);
  const charges = events.filter(t => t.kind === 'commit' && t.detail.some(e => e.key === 'cone-hp' && e.amount > 0));
  assert(charges.length >= 2);
  const attack = events.find(t => t.sequence > charges[1].sequence && t.label === 'attackEnded' && t.detail.actor.includes('evey'));
  assert(attack);
  console.log('all Evey ends', events.filter(t => t.label === 'attackEnded' && t.detail.actor.includes('evey')).map(t => t.sequence));
  console.log('EQUIP-001', attack.sequence, 'extra damage records', extra(events).length);
}
const both = run([rainbow, hyacine], true);
console.log('EQUIP-002 max vulnerability', Math.max(...both.filter(t => t.kind === 'damage').map(t => t.detail.result.vulnerability.sum)));
run([evernight, hyacine]);
run([rebuild(players.castorice, { level: 75 })], false, true);
const dragon = run([rebuild(players.castorice, { lightCone: hyacine.lightCone })]);
assert(dragon.some(t => t.kind === 'damage' && t.detail.actor.includes('netherwing')));
console.log('EQUIP-003 dragon vulnerability markers', dragon.filter(t => t.detail?.modifier?.includes('cone-vulnerability')).length);
for (const p of [skill1, cases.none, cases.one, cases.pair, cases.four, cases.mixed, cases.lower, cases.alternate, wrong]) {
  const events = run([p]);
  assert(events.some(t => t.label === 'skillStarted' && t.detail.actor === p.id && t.detail.skill === 'skill'));
  console.log('conqueror', events.some(t => t.detail?.modifier?.includes('/conqueror/')));
}
// Malformed snapshots below are deliberately isolated from legal variants.
const stale = { ...cerydra, level: 75, lightCone: { ...cerydra.lightCone, level: 75, rank: 1 } };
for (const p of [stale, { ...cerydra, relics: cases.alternate.relics }, { ...cerydra, level: 81 },
  { ...cerydra, relicSets: cerydra.relicSets.map(s => ({ ...s, bonuses: [] })) }])
  assert.throws(() => compose(p), /养成快照/);
assert.equal(compose(cases.lower).entity.stats.hp.white, 2232.24);
assert.equal(compose(cases.alternate).entity.stats.atk.convertible, cases.alternate.stats.atk);
console.log('BUILD-002 stale snapshots rejected, regenerated variants accepted');
assert.throws(() => compose({ ...cerydra, eidolon: 1 }), /尚未支持/);
assert.throws(() => compose({ ...cerydra, relics: [cerydra.relics[0], cerydra.relics[0]] }), /重复/);
