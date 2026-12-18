import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { BattleRuntime, createScenarioDefinition } from '../../src/index.js';
import type { InspectionEffect } from '../../src/battle/inspection.js';
import { describeEffect, entityName, equipmentName, renderTemplate, skillGameId, skillName } from '../../src/app/catalog.js';
import catalog from '../../src/app/catalog.generated.json' with { type: 'json' };

it('keeps unsafe and safe TextMap hashes as decimal strings before Number conversion', () => {
  const parsed = execFileSync(process.execPath, ['--input-type=module', '-e', `
    import {readLossless} from './scripts/ui-text.mjs';
    console.log(JSON.stringify(readLossless('[{"Hash":18446744073709551615},{"Hash":1}]')));
  `], { encoding: 'utf8' });
  expect(JSON.parse(parsed)).toEqual([{ Hash: '18446744073709551615' }, { Hash: '1' }]);
  expect(catalog.statuses['attack-to-break'].nameHash).toBe('10401582570228603972');
});

it('renders known text tokens as plain text and rejects missing arguments and unknown markup', () => {
  expect(renderTemplate('<color=#f29e38ff><unbreak>#1[f1]%</unbreak></color> / #2[i]', [0.2768, 12.5])).toBe('27.6% / 12');
  expect(renderTemplate('#1[f1]%，#2[i]%', [0.5])).toBeUndefined();
  expect(renderTemplate('#1[f3]', [2])).toBeUndefined();
  expect(renderTemplate('<script>bad()</script>', [])).toBeUndefined();
  expect(renderTemplate('#1[i]', [NaN])).toBeUndefined();
  expect(renderTemplate('被%CasterName锁定。', [], '月夜天马')).toBe('被月夜天马锁定。');
  for (const row of Object.values(catalog.statuses)) {
    expect(renderTemplate(row.template, row.params.map(() => 1), 'Unit'), row.modifier).toBeTruthy();
  }
});

it('uses current conversion values and the registered Firefly form, including at earlier checkpoints', () => {
  const runtime = new BattleRuntime(createScenarioDefinition('break-moc'));
  const start = runtime.advance();
  const checkpoint = 'checkpoint:' + start.window!.id;
  const actor = start.entities.find(unit => unit.definition.id === 'firefly')!;
  expect(entityName(actor)).toBe('流萤');
  expect(skillGameId(actor, 'enhancedSkill')).toBe(1131009);
  expect(skillName(actor, 'enhancedSkill', '')).toContain('死星过载');
  expect(skillName(actor, 'unknown', 'custom')).toBe('custom');
  expect(equipmentName('23025')).toBe('梦应归于何处');
  runtime.submit(start.window!.id, 'skill');
  runtime.advance();
  const before = runtime.exportReplay();
  const effects = runtime.inspectEntity('firefly', checkpoint).effects;
  for (const [key, name, statusId] of [
    ['attack-to-break', 'γ模组-过载核心', 100131012],
    ['harmony-share-recipient', '袒护白鸽的冠冕', 10080061],
    ['dahlia-inspiration', '又一场葬礼', 10013214],
  ]) {
    const effect = effects.find(row => row.key === key)!;
    const summary = describeEffect(effect, start, 'firefly');
    expect(summary).toMatchObject({ name, statusId });
    expect(summary.description).toMatch(/^击破特攻提高\d+\.\d+%。$/);
    const changed = { ...effect, values: [{ label: 'break_dmg', value: 0.237 }] };
    expect(describeEffect(changed, start, 'firefly').description).toBe('击破特攻提高23.7%。');
  }
  expect(runtime.exportReplay()).toEqual(before);
});

it('separates a white ratio from its actual stat delta and keeps an unobserved vulnerability source-specific', () => {
  const runtime = new BattleRuntime(createScenarioDefinition('archer-moc'));
  const snapshot = runtime.advance();
  const effect = runtime.inspectEntity('archer').effects.find(row => row.key === 'nocturne')!;
  const term = effect.values![0]!;
  expect(term.whiteRatio).toBeCloseTo(0.45);
  expect(term.value).toBeGreaterThan(500);
  expect(describeEffect(effect, snapshot, 'archer').description).toBe('攻击力提高45%。');
  const cone: InspectionEffect = { ...effect, key: 'MEquip_23025_Sub', source: 'archer',
    values: [{ label: 'spd', value: -40.92, whiteRatio: -0.2 }] };
  const summary = describeEffect(cone, snapshot, 'archer');
  expect(summary).toMatchObject({ name: '溃败', description: '受到Archer造成的击破伤害提高。速度降低20.0%。' });
  expect(describeEffect({ ...cone, parameters: { breakVulnerability: 0.24 } }, snapshot, 'archer').description)
    .toBe('受到装备者造成的击破伤害提高24.0%，速度降低20%。仅在结算即时击破伤害时生效。');
  expect(describeEffect({ ...cone, key: 'unbound', values: [] }, snapshot, 'archer')).toMatchObject({
    name: effect.name, description: '当前效果未提供详细说明。',
  });
});

it('keeps the two conditional components separate for a projected Sparkle aura', () => {
  const snapshot = new BattleRuntime(createScenarioDefinition('archer-moc')).advance();
  const effect: InspectionEffect = {
    id: 'projection', name: 'test', source: 'sparkle', kind: 'debuff', holder: 'unicorn', parent: 'aura', recipients: ['unicorn'],
    values: [{ label: '易伤', value: 0.04 }, { label: '持有【谜诡】时额外易伤', value: 0.06 }],
  };
  const state = { ...snapshot, modifiers: [{ id: 'aura', source: 'sparkle', name: 'aura', holder: 'sparkle', key: 'illusion' }] };
  const summary = describeEffect(effect, state, 'unicorn');
  expect(summary.statusId).toBe(100130611);
  expect(summary.description).toBe('受到的伤害提高4.0%。攻击者持有【谜诡】时，额外提高6.0%。');
});

it('projects only active, source-matched profile parameters without touching the event stream', () => {
  const definition = createScenarioDefinition('break-moc');
  const runtime = new BattleRuntime(definition);
  const control = new BattleRuntime(definition);
  const choices = ['skill', 'black-griffin', '@harmony-trailblazer', 'continue', 'harmony-trailblazer',
    'skill', 'black-griffin', '@firefly', 'continue', '@dahlia', 'continue', 'enhancedSkill', 'black-griffin',
    'skill', 'firefly', 'skill', 'black-griffin', '@fugue', 'continue'];
  const first = runtime.advance();
  const early = 'checkpoint:' + first.window!.id;
  control.advance();
  const seen = new Set<string>();
  for (const choice of choices) {
    for (const battle of [runtime, control]) {
      const window = battle.snapshot().window!;
      if (choice.startsWith('@')) battle.queueUltimate(choice.slice(1), 'ultimate', window.id);
      else battle.submit(window.id, choice);
      battle.advance();
    }
    const snapshot = runtime.snapshot();
    for (const { definition: { id: subject } } of snapshot.entities) {
      const { effects } = runtime.inspectEntity(subject);
      for (const effect of effects) {
        if (!effect.key || !effect.parameters) continue;
        seen.add(effect.key);
        const description = describeEffect(effect, snapshot, subject).description;
        if (effect.key === 'complete-combustion') {
          expect(description).toContain('击破伤害提高20.0%');
          expect(description).toContain('速度提高60点');
          expect(description).toContain('击破特攻提高25.0%');
        }
        if (effect.key === 'MEquip_23025_Sub') {
          expect(effect.source).toBe('firefly');
          expect(description).toContain('受到装备者造成的击破伤害提高24.0%，速度降低20%');
        }
        if (effect.key === 'dahlia-dancer') expect(description).toContain('60%的超击破伤害');
        if (effect.key === 'dahlia-zone') expect(description).toContain('弱点击破效率提高50%');
        if (effect.key === 'cone/24003') expect(description).toContain('持续伤害提高48%');
      }
    }
  }
  expect(seen).toEqual(new Set(['complete-combustion', 'MEquip_23025_Sub', 'dahlia-dancer', 'dahlia-zone', 'cone/24003']));
  expect(runtime.inspectEntity('firefly', early).effects.some(row => row.key === 'complete-combustion')).toBe(false);
  expect(runtime.snapshot()).toEqual(control.snapshot());
  expect(runtime.exportReplay()).toEqual(control.exportReplay());
  expect(runtime.history()).toEqual(control.history());
});

it('preserves registered replay identities with and without inspection parameters', () => {
  const techniques = ['harmony-trailblazer', 'fugue', 'dahlia', 'firefly'];
  const cases = [
    ['archer-moc', [], '2b0943641c700739', 'e8e8601b76db2ab0'],
    ['acheron-moc', [], 'add3cc6e82b445b3', '121d4ac7e11f53e6'],
    ['remembrance-moc', [], '70d299d54a063be0', '26197cee72254075'],
    ['break-moc', [], '51c2e26f720a906e', 'ef8e6fab352f5117'],
    ['break-moc', techniques, '682e6f915f710381', '644e4afa9b69b3f6'],
  ] as const;
  for (const [scenario, actors, base, steered] of cases) {
    for (const enemySteering of [false, true]) {
      const definition = createScenarioDefinition(scenario, { enemySteering, ...(actors.length ? { opening: {
        techniques: actors.map(actor => ({ actor })), initiation: { kind: 'technique' as const, actor: 'firefly' },
      } } : {}) });
      const replay = new BattleRuntime(definition).exportReplay();
      expect(replay.schema).toBe(3);
      expect(replay.version.endsWith(':inputs-1-' + (enemySteering ? steered : base))).toBe(true);
    }
  }
});
