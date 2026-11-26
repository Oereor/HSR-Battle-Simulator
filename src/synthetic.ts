import { BattleEngine } from './index.js';
import type { ActionInput, BattleConfig, BattleState, EntityId, Expression, Target } from './model.js';

const self = { kind: 'self' } as const satisfies Target;
const selected = { kind: 'selected' } as const satisfies Target;
const companions = { kind: 'allies', includeSelf: false } as const satisfies Target;
const energy = { kind: 'energy' } as const;
const teamBP = { kind: 'teamBP' } as const;
const entityBP = { kind: 'entityBP' } as const;
const charge = { kind: 'special', key: 'charge' } as const;
const num = (value: number): Expression => ({ kind: 'literal', value });

export const syntheticBattle = {
  phase: 'shell',
  initial: ['navigator', 'ceramic-shell'],
  teamBP: { allies: { value: 0, max: 5 } },
  entities: [
    {
      id: 'navigator', kind: 'avatar', team: 'allies', hp: 60,
      stats: { attack: 4, speed: 10 },
      action: { gauge: 10, initial: 0 },
      energy: { value: 0, max: 6 },
      entityBP: { value: 0, max: 4 },
      special: { charge: { value: 0, max: 3 } },
      skills: ['double-tap', 'rig-relay', 'resonant-pulse', 'deploy-reserve'],
      modifiers: ['break-witness', 'pressure-dial'],
    },
    {
      id: 'ceramic-shell', kind: 'monster', team: 'enemies', hp: 50, toughness: 5,
      stats: { attack: 2, speed: 5 },
      action: { gauge: 10, initial: 3 },
      skills: ['sentry-strike'],
      modifiers: ['core-gate'],
    },
    {
      id: 'mobile-relay', kind: 'servant', team: 'allies', hp: 20,
      stats: { attack: 3, speed: 10 },
      action: { gauge: 10, initial: 5 },
      skills: ['relay-beam'],
    },
    {
      id: 'ceramic-core', kind: 'monster', team: 'enemies', hp: 48,
      stats: { attack: 6, speed: 5 },
      action: { gauge: 10, initial: 2 },
      skills: ['sentry-strike'],
    },
  ],
  skills: [
    { id: 'double-tap', kind: 'basic', ability: 'tap', target: 'enemy' },
    {
      id: 'rig-relay', kind: 'skill', ability: 'rig', target: 'enemy',
      costs: [[{ resource: charge, amount: 3 }], [{ resource: teamBP, amount: 1 }]],
    },
    {
      id: 'resonant-pulse', kind: 'ultimate', ability: 'pulse', target: 'enemy',
      costs: [[{ resource: energy, amount: 6 }]],
    },
    { id: 'deploy-reserve', kind: 'skill', ability: 'relay-shield', target: 'ally' },
    { id: 'relay-beam', kind: 'basic', ability: 'beam', target: 'enemy' },
    { id: 'sentry-strike', kind: 'basic', ability: 'strike', target: 'enemy' },
  ],
  abilities: [
    {
      id: 'tap',
      tasks: [
        {
          type: 'attack', target: selected,
          hits: [
            { power: num(1), toughness: num(3) },
            { power: num(1.25), toughness: num(2) },
          ],
        },
        { type: 'resource', target: self, resource: energy, delta: num(6) },
        { type: 'resource', target: self, resource: charge, delta: num(3) },
        { type: 'resource', target: self, resource: teamBP, delta: num(1) },
      ],
    },
    {
      id: 'rig',
      tasks: [
        { type: 'addModifier', target: self, modifier: 'reserve-ticket' },
        { type: 'spawn', definition: 'mobile-relay' },
        { type: 'addModifier', target: companions, modifier: 'calibrated' },
        { type: 'advance', target: companions, fraction: num(0.25) },
        { type: 'insertAction', skill: 'resonant-pulse', targets: selected },
        { type: 'insertAbility', ability: 'relay-shield' },
        {
          type: 'insertAction', skill: 'deploy-reserve', targets: self,
          activate: { kind: 'phase', phase: 'shell' },
          onCancel: [{ type: 'removeModifier', target: self, modifier: 'reserve-ticket' }],
        },
      ],
    },
    {
      id: 'relay-shield',
      variables: { baseShield: 3 },
      tasks: [
        {
          type: 'template', template: 'supply',
          args: {
            shield: {
              kind: 'binary', op: '+',
              left: { kind: 'var', scope: 'execution', name: 'baseShield' },
              right: { kind: 'random' },
            },
          },
        },
      ],
    },
    {
      id: 'pulse',
      tasks: [{ type: 'attack', target: selected, hits: [{ power: num(20) }] }],
    },
    {
      id: 'beam',
      tasks: [{ type: 'attack', target: selected, hits: [{ power: num(6) }] }],
    },
    {
      id: 'strike',
      tasks: [{ type: 'attack', target: selected, hits: [{ power: num(1) }] }],
    },
    {
      id: 'record-break',
      tasks: [{ type: 'resource', target: self, resource: entityBP, delta: num(1) }],
    },
  ],
  templates: [
    {
      id: 'supply', parameters: ['shield'],
      tasks: [
        { type: 'heal', target: self, amount: num(2) },
        { type: 'shield', target: self, amount: { kind: 'var', scope: 'template', name: 'shield' } },
      ],
    },
  ],
  modifiers: [
    { id: 'reserve-ticket' },
    { id: 'calibrated', duration: 1, stats: { attack: 4 } },
    {
      id: 'break-witness',
      callbacks: [
        {
          event: 'broken',
          when: { kind: 'isEventActor', target: self },
          tasks: [{ type: 'triggerAbility', ability: 'record-break', targets: { kind: 'eventTarget' } }],
        },
      ],
    },
    {
      id: 'pressure-dial', variables: { triggered: false },
      callbacks: [
        {
          event: 'resourceChanged',
          when: {
            kind: 'all',
            predicates: [
              { kind: 'isEventActor', target: self },
              { kind: 'event', ids: { abilityId: 'record-break' } },
              {
                kind: 'compare', op: 'eq',
                left: { kind: 'var', scope: 'modifier', name: 'triggered' },
                right: { kind: 'literal', value: false },
              },
            ],
          },
          tasks: [
            { type: 'set', scope: 'modifier', name: 'triggered', value: { kind: 'literal', value: true } },
            { type: 'resource', target: self, resource: entityBP, delta: num(1) },
          ],
        },
      ],
    },
    {
      id: 'core-gate',
      callbacks: [
        {
          event: 'entityDied',
          when: {
            kind: 'all',
            predicates: [{ kind: 'phase', phase: 'shell' }, { kind: 'isEventTarget', target: self }],
          },
          tasks: [
            { type: 'setPhase', phase: 'core' },
            { type: 'spawn', definition: 'ceramic-core', team: 'enemies' },
          ],
        },
      ],
    },
  ],
} satisfies BattleConfig;

export function chooseSyntheticAction(state: BattleState, actor: EntityId): ActionInput {
  const entity = state.entities.find(({ id }) => id === actor);
  if (entity === undefined) throw new Error(`Missing synthetic actor ${actor}`);
  const target = state.entities.find(({ alive, removed, team }) => alive && !removed && team !== entity.team);
  if (target === undefined) throw new Error(`Missing opponent for synthetic actor ${actor}`);
  const targets = [target.id];
  switch (entity.definitionId) {
    case 'navigator':
      return { skill: state.clock > 0 && state.phase === 'shell' ? 'rig-relay' : 'double-tap', targets };
    case 'mobile-relay':
      return { skill: 'relay-beam', targets };
    case 'ceramic-shell':
    case 'ceramic-core':
      return { skill: 'sentry-strike', targets };
    default:
      throw new Error(`Missing synthetic action for ${entity.definitionId}`);
  }
}

export function runSyntheticBattle(options: ConstructorParameters<typeof BattleEngine>[1] = {}) {
  const engine = new BattleEngine(syntheticBattle, options);
  const result = engine.run(chooseSyntheticAction);
  return { result, state: engine.snapshot(), trace: engine.trace() };
}
