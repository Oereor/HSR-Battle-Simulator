// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { OpeningController } from '../../src/app/opening.svelte.js';
import { BattleController } from '../../src/app/controller.svelte.js';
import { t, formatStat } from '../../src/app/messages.js';
import { battleScenarios, createScenarioDefinition } from '../../src/battle/scene.js';

function create(initialScenario = 'archer-moc') {
  return new BattleController({ scenarios: battleScenarios, createDefinition: createScenarioDefinition, initialScenario });
}

it('interpolates typed site messages and falls back safely for missing keys, values and unknown stats', () => {
  expect(t('turns', { turns: 2 })).toBe('剩余 2 回合');
  expect(t('inspect', { name: '$&' })).toBe('查看$&的详情');
  expect(t('toString' as 'battle')).toBe('toString');
  expect(t('missing' as 'battle')).toBe('missing');
  expect(formatStat('hp', undefined)).toBe('—');
  expect(formatStat('hp', 0)).toBe('0');
  expect(formatStat('spd', -21.9)).toBe('-21');
});

it('follows the engine order, dynamic point limit and option IDs, rejecting a stale skill window', () => {
  const model = create();
  expect(model.live.pointLimit).toBe(5);
  model.advance();
  expect(model.live.pointLimit).toBe(9);
  expect(model.snapshot.actionOrder).toEqual(model.battle.snapshot().actionOrder);
  const skill = model.live.window!;
  model.submit(skill.id, skill.options[0]!.id);
  const aim = model.live.window!;
  expect([...model.targets]).toEqual(aim.options.map(o => o.id));
  const before = model.battle.exportReplay();
  model.submit(skill.id, skill.options[0]!.id);
  expect(model.error).toContain('过期');
  expect(model.battle.exportReplay()).toEqual(before);
  model.selectHistory(undefined, 'checkpoint:' + skill.id);
  expect(model.snapshot.window?.id).toBe(skill.id);
  expect(model.live.window?.id).toBe(aim.id);
  expect(model.targets.size).toBe(0);
  expect(model.battle.exportReplay()).toEqual(before);
  model.selectHistory();
  model.auto = false;
  model.submit(aim.id, aim.options[0]!.id);
  expect(model.live.status).toBe('running');
  expect(model.live.window).toBeUndefined();
  model.advance(true);
  expect(model.battle.exportReplay().end).toBe(before.end + 1);
});

it('replaces a session only after replay validation and clears instance selections on successful import', () => {
  const model = create('remembrance-moc');
  model.advance();
  const sprite = model.groups.flat().find(e => e.definition.profile === 'evey')!;
  model.inspect(sprite.definition.id);
  expect(model.inspections(sprite.definition.id).resources.some(r => r.id === 'energy')).toBe(false);
  const before = model.battle.exportReplay();
  const next = create('break-moc');
  next.advance();
  next.submit(next.live.window!.id,'skill');
  const replay = next.battle.exportReplay();
  expect(() => model.importReplay({...replay, schema:1} as unknown as typeof replay, [])).toThrow();
  expect(() => model.importReplay({...replay, inputs:[]}, [])).toThrow();
  expect(model.battle.exportReplay()).toEqual(before);
  expect(model.drawer).toBe(true);
  model.importReplay(replay, []);
  expect(model.drawer).toBe(false);
  expect(model.snapshot).toEqual(next.snapshot);
  expect(model.scenario).toBe('break-moc');
  expect(model.selectedId).not.toBe(sprite.definition.id);
});

it('preserves the distinction between an observation decision, a selectable target and an ultimate option', () => {
  const model = create('remembrance-moc');
  model.mode = 'observed';
  model.seed = 0;
  model.restart();
  model.advance();
  expect(model.live.window).toMatchObject({ kind: 'target', actor: 'evernight:evey:1' });
  expect(model.targets.has('unicorn')).toBe(true);
  for (const id of ['unicorn', 'skill', 'continue', 'continue', 'continue']) {
    const window = model.live.window!;
    expect(window.options.map(option => option.id)).toContain(id);
    model.submit(window.id, id);
  }
  expect(model.live.window?.kind).toBe('decision');
  expect(model.targets.size).toBe(0);
  expect(model.ultimates).toEqual(model.battle.ultimateOptions());
  const before = model.battle.exportReplay();
  model.seed = -1;
  model.restart('archer-moc');
  expect(model.error).toContain('种子');
  expect(model.battle.exportReplay()).toEqual(before);
});

it('starts only explicitly and isolates drafts, replay configuration, selections and pending actions', () => {
  const setup = new OpeningController();
  expect(setup.session).toBeUndefined();
  setup.select('break-moc');
  setup.seed = -1;
  setup.start();
  expect(setup.session).toBeUndefined();
  setup.seed = 35;
  setup.start();
  const model = setup.session!;
  model.advance();
  const replay = model.battle.exportReplay();
  model.inspect('firefly');
  model.selectHistory(undefined,'checkpoint:system:opening');
  model.restart();
  expect(model.checkpoint).toBeUndefined();
  expect(model.drawer).toBe(false);
  expect(model.live.window).toBeUndefined();
  expect(model.battle.exportReplay().opening).toEqual(replay.opening);
  setup.configure();
  expect(setup.session).toBeUndefined();
  setup.select('break-moc','none');
  setup.start();
  const next = setup.session!;
  expect(next.battle).not.toBe(model.battle);
  expect(next.battle.exportReplay().opening?.techniques).toHaveLength(0);
  const before = next.battle;
  expect(() => next.importReplay({...replay,opening:setup.draft},[])).toThrow();
  expect(next.battle).toBe(before);
  next.importReplay(replay,[]);
  expect(next.battle.exportReplay()).toEqual(replay);
  setup.configure();
  expect(setup.draft).toEqual(replay.opening);
  setup.select('remembrance-moc');
  setup.start();
  expect(setup.session!.observations).toEqual([]);
  expect(setup.session!.live.window).toBeUndefined();
});
