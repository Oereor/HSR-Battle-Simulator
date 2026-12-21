import { describe, expect, it } from 'vitest';
import { Timeline } from '../../src/battle/timeline.js';
import type { ActionOrderRelation } from '../../src/battle/types.js';

function pull(timeline: Timeline, targets: Record<string, number>, order?: readonly ActionOrderRelation[]) {
  return timeline.adjust({ kind: 'advanceBatch', targets: Object.entries(targets).map(([entity, ratio]) => ({ entity, ratio })),
    ...(order ? { order } : {}) }, () => true);
}

const next = (timeline: Timeline) => timeline.next().candidates.map(({ entity }) => entity);

describe('精确自然时间轴', () => {
  it('把受过延后且锁定的下一自然行动置零，解锁后按调整顺序入列', () => {
    const timeline = new Timeline();
    timeline.add('summon', 0, 100);
    timeline.begin('summon');
    timeline.add('ally', 0, 100);
    pull(timeline, { summon: -0.5 });
    timeline.adjust({ kind: 'advanceBatch', adjustCurrentTurn: true, targets: [{ entity: 'summon', ratio: -0.5 }] }, () => true);
    expect(timeline.project().at(-1)?.remainingAV).toBe(150);
    timeline.adjust({ kind: 'setActionReady', targets: [{ entity: 'summon' }], adjustCurrentTurn: true }, () => true);
    expect(timeline.project()[0]?.actions.map(action => action.entity)).toEqual(['summon', 'ally']);
    expect(next(timeline)).toEqual(['ally']);
    timeline.unlock('summon');
    expect(next(timeline)).toEqual(['summon']);
  });
  it('按独立生成后的调整批次建立同 AV 先后关系', () => {
    const timeline = new Timeline();
    timeline.add('longnight', 0, 100);

    timeline.add('first-batch-dragon', 1, 100);
    pull(timeline, { 'first-batch-dragon': 1 });
    expect(next(timeline)).toEqual(['first-batch-dragon']);

    timeline.add('second-batch-servant', 1, 100);
    pull(timeline, { 'second-batch-servant': 1 });
    expect(next(timeline)).toEqual(['second-batch-servant']);
    const tie = timeline.project()[0]!;
    expect(tie.actions.map(({ entity }) => entity)).toEqual([
      'second-batch-servant', 'first-batch-dragon', 'longnight',
    ]);
    expect(tie.relations).toContainEqual({
      before: tie.actions[0]!.id, after: tie.actions[1]!.id,
    });
  });

  it('按召唤实际初始位置和部分提前量排序，直接生成不覆盖既有同值行动', () => {
    const timeline = new Timeline();
    timeline.add('ally', 0.3, 100);
    timeline.add('summon', 0.7, 100);
    pull(timeline, { summon: 0.4 });
    expect(timeline.project()[0]!.remainingAV).toBe(30);
    expect(next(timeline)).toEqual(['summon']);
    timeline.add('later', 0.3, 100);
    expect(timeline.project()[0]!.actions.map(action => action.entity)).toEqual(['summon', 'ally', 'later']);
  });

  it('交换不同批次的调整顺序会交换新生成行动的先后', () => {
    const make = (first: string, second: string) => {
      const timeline = new Timeline();
      timeline.add('existing-zero', 0, 100);
      timeline.add('new-a', 1, 100);
      timeline.add('new-b', 1, 100);
      pull(timeline, { [first]: 1 });
      pull(timeline, { [second]: 1 });
      return timeline;
    };

    expect(next(make('new-a', 'new-b'))).toEqual(['new-b']);
    expect(next(make('new-b', 'new-a'))).toEqual(['new-a']);
  });

  it('同一批次内的行动提前不丢失调整前已有的相对顺序', () => {
    const timeline = new Timeline();
    timeline.add('first', 0.5, 100);
    timeline.add('second', 0.75, 100);
    pull(timeline, { first: 0.5, second: 0.75 });
    expect(next(timeline)).toEqual(['first']);
    expect(timeline.project()[0]!.relations).toContainEqual({
      before: timeline.project()[0]!.actions[0]!.id,
      after: timeline.project()[0]!.actions[1]!.id,
    });
  });

  it('新生成单位经调整排在既存零 AG 行动之前，未调整的零 AG 仍是真平局', () => {
    const adjusted = new Timeline();
    adjusted.add('existing', 0, 100);
    adjusted.add('new', 1, 100);
    pull(adjusted, { new: 1 });
    expect(next(adjusted)).toEqual(['new']);

    const unadjusted = new Timeline();
    unadjusted.add('direct-a', 0, 100);
    unadjusted.add('direct-b', 0, 100);
    expect(next(unadjusted)).toEqual(['direct-a']);
  });

  it('离场后重新生成的未来行动不继承旧行动身份上的偏序', () => {
    const timeline = new Timeline();
    timeline.add('returning', 0.5, 100);
    timeline.add('other', 0.7, 100);
    pull(timeline, { returning: 0.5, other: 0.7 });
    expect(next(timeline)).toEqual(['returning']);

    timeline.reconcile(new Map([['other', 100]]));
    timeline.add('returning', 0, 100);
    expect(next(timeline)).toEqual(['other']);
    expect(timeline.project().flatMap(({ relations }) => relations)).toEqual([]);
  });

  it.each([0, 10])('跨批后拉优先于旧批次和未覆盖单位（%s AV）', (value) => {
    const timeline = new Timeline();
    timeline.add('untouched', value / 100, 100);
    timeline.add('a', 0.5, 100);
    timeline.add('b', 0.6, 100);
    pull(timeline, { a: (50 - value) / 100 });
    expect(next(timeline)).toEqual(['a']);
    pull(timeline, { b: (60 - value) / 100 });
    expect(next(timeline)).toEqual(['b']);
    expect(timeline.project()[0]?.actions.map(({ entity }) => entity)).toEqual(['b', 'a', 'untouched']);
  });

  it('同一群拉保存原顺序并覆盖已经是零 AG 的行动', () => {
    const timeline = new Timeline();
    timeline.add('outside', 0, 90);
    timeline.add('a', 0, 100);
    timeline.add('b', 0.2, 100);
    const adjusted = pull(timeline, { b: 0.5, a: 0.5 });
    expect(adjusted.find(({ entity }) => entity === 'a')?.amount).toBe(0);
    expect(timeline.project()[0]?.actions.map(({ entity }) => entity)).toEqual(['a', 'b', 'outside']);
    expect(next(timeline)).toEqual(['a']);
  });

  it('链接槽跟随变速，隔轮重建，不继承已消费的行动身份', () => {
    const t = new Timeline();
    t.add('owner', 1, 100, true, { entity: 'child', interval: 2 });
    const speeds = new Map([['owner', 200], ['child', 50]]);
    t.reconcile(speeds);
    const pair = t.project()[0]!;
    expect(pair.remainingAV).toBe(50);
    expect(pair.actions.map(a => a.entity)).toEqual(['owner', 'child']);
    const removed = t.clone();
    removed.reconcile(new Map([['child', 50]]));
    expect(removed.project()).toEqual([]);
    t.move(t.next().at);
    expect(t.begin('owner')).toBe(pair.actions[0]!.id);
    t.unlock('owner');
    expect(next(t)).toEqual(['child']);
    expect(t.begin('child')).toBe(pair.actions[1]!.id);
    expect(t.project()[0]!.actions.map(a => a.entity)).toEqual(['owner']);
    t.move(t.next().at);
    t.begin('owner');
    t.unlock('owner');
    expect(next(t)).toEqual(['owner']);
    expect(t.project()[0]!.actions.map(a => a.entity)).toEqual(['owner', 'child']);
    expect(t.project()[0]!.actions[1]!.id).not.toBe(pair.actions[1]!.id);
  });

  it('链接行动共享 AV 和推条批次，保留锚点先于链接行动的顺序', () => {
    const timeline = new Timeline();
    timeline.add('nikadory', 0.5, 158.4);
    timeline.link('nikadory', 'hearse');
    expect(timeline.gauge('hearse')).toBeCloseTo(timeline.gauge('nikadory')!);
    const before = timeline.project().flatMap(group => group.actions);
    expect(before.map(({ entity }) => entity)).toEqual(['nikadory', 'hearse']);

    const adjusted = pull(timeline, { nikadory: 0.5 });
    expect(adjusted.map(({ entity }) => entity)).toEqual(['nikadory', 'hearse']);
    expect(timeline.gauge('nikadory')).toBe(0);
    expect(timeline.gauge('hearse')).toBe(0);
    expect(next(timeline)).toEqual(['nikadory']);

    timeline.add('netherwing', 1, 100);
    pull(timeline, { netherwing: 1 });
    const group = timeline.project()[0]!;
    expect(group.actions.map(({ entity }) => entity)).toEqual(['netherwing', 'nikadory', 'hearse']);
    expect(group.candidates.map(id => group.actions.find(action => action.id === id)?.entity)).toEqual(['netherwing']);
    expect(group.relations).toContainEqual({ before: group.actions[1]!.id, after: group.actions[2]!.id });
  });

  it('在精确平局中仅暴露无前驱候选，声明式约束可以逆转原顺位', () => {
    const timeline = new Timeline();
    timeline.add('a', 0.5, 100);
    timeline.add('b', 0.5, 100);
    timeline.add('c', 0.5, 100);
    expect(next(timeline)).toEqual(['a']);
    pull(timeline, { c: 1, b: 1, a: 1 }, [{ before: 'a', after: 'b' }]);
    expect(next(timeline)).toEqual(['a']);
    expect(() => pull(timeline.clone(), { a: 1, b: 1 }, [
      { before: 'a', after: 'b' }, { before: 'b', after: 'a' },
    ])).toThrow('Cyclic');
    expect(next(timeline)).toEqual(['a']);

    const original = new Timeline();
    original.add('summon', 0.2, 100);
    original.add('owner', 0.4, 100);
    const ordinary = original.clone();
    pull(ordinary, { owner: 1, summon: 1 });
    expect(next(ordinary)).toEqual(['summon']);
    pull(original, { owner: 1, summon: 1 }, [{ before: 'owner', after: 'summon' }]);
    expect(next(original)).toEqual(['owner']);
  });

  it('经过普通推进保留正 AV 同值，变速只保留未拆组的已知关系', () => {
    const timeline = new Timeline();
    timeline.add('early', 0.01, 300);
    timeline.add('a', 0.2, 100);
    timeline.add('b', 0.3, 100);
    timeline.add('c', 0.4, 100);
    pull(timeline, { a: 0.1, b: 0.2, c: 0.3 });
    timeline.move(timeline.next().at);
    timeline.begin('early');
    expect(next(timeline)).toEqual(['a']);

    timeline.reconcile(new Map([['a', 100], ['b', 200], ['c', 100]]));
    expect(next(timeline)).toEqual(['b']);
    timeline.reconcile(new Map([['a', 100], ['b', 100], ['c', 100]]));
    expect(next(timeline)).toEqual(['b']);
    const group = timeline.project()[0]!;
    expect(group.relations).toEqual([{ before: group.actions[1]!.id, after: group.actions.at(-1)!.id }]);

    timeline.move(timeline.next().at);
    timeline.begin('b');
    const old = timeline.begin('a');
    expect(timeline.project().flatMap(({ relations }) => relations).some(({ before, after }) => before === old || after === old)).toBe(false);
    const upcoming = timeline.project().flatMap(({ actions }) => actions).find(({ entity }) => entity === 'a')!;
    expect(upcoming).toMatchObject({ id: expect.not.stringMatching(old), eligible: false });
    expect(pull(timeline, { a: 1 })).toEqual([]);
    timeline.unlock('a');
    expect(timeline.gauge('a')).toBe(10000);
    pull(timeline, { a: -0.6 });
    expect(timeline.gauge('a')).toBe(16000);
    timeline.reconcile(new Map([['a', 100]]));
    expect(timeline.project().flatMap(({ actions }) => actions).map(({ entity }) => entity)).toEqual(['a']);
  });

  it('真实极小差异保持可比较，界面舍入不决定平局', () => {
    const timeline = new Timeline();
    timeline.add('later', 0.10000000000000002, 100);
    timeline.add('earlier', 0.1, 100);
    expect(timeline.project()).toHaveLength(2);
    expect(timeline.project().map(({ remainingAV }) => Math.round(remainingAV))).toEqual([10, 10]);
    expect(next(timeline)).toEqual(['earlier']);
    timeline.move(timeline.next().at);
    timeline.begin('earlier');
    expect(timeline.gauge('later')).toBeGreaterThan(0);
  });

  it('每波首轮独立计时 150 AV，后续各为 100 AV', () => {
    const firstWave = new Timeline();
    firstWave.add('ally', 0.5, 32);
    firstWave.add('earlier', 0.1, 64);
    firstWave.move(firstWave.next().at);
    expect(firstWave.av).toBe(15.625);
    firstWave.begin('earlier');

    const secondWave = firstWave.clone();
    secondWave.resetForWave(new Set(['ally']));
    expect(secondWave.av).toBe(15.625);
    expect(next(secondWave)).toEqual([]);

    expect(firstWave.next().cycle).toBe(true);
    firstWave.startCycle();
    expect(firstWave.av).toBe(150);
    expect(next(firstWave)).toEqual(['ally']);

    expect(secondWave.next().cycle).toBe(true);
    secondWave.startCycle();
    expect(secondWave.av).toBe(165.625);
    expect(secondWave.next().cycle).toBe(true);
    secondWave.startCycle();
    expect(secondWave.av).toBe(265.625);
  });
});

it('preserves positive AV, future identity and retained ties while resetting other slots', () => {
  const timeline = new Timeline();
  for (const entity of ['first', 'second', 'reset']) timeline.add(entity, 1, 100);
  pull(timeline, { reset: 0.5 });
  pull(timeline, { second: 0.5 });
  pull(timeline, { first: 0.5 });
  const before = timeline.project()[0]!;
  expect(before.actions.map(a => a.entity)).toEqual(['first', 'second', 'reset']);
  timeline.resetForWave(new Set(['reset']));
  const [retained, restarted] = timeline.project();
  expect(retained!.remainingAV).toBe(50);
  expect(retained!.actions).toEqual(before.actions.slice(0, 2));
  expect(next(timeline)).toEqual(['first']);
  expect(restarted!.remainingAV).toBe(100);
  pull(timeline, { reset: 0.5 });
  expect(next(timeline)).toEqual(['reset']);
});
