import { describe, expect, it } from 'vitest';
import { Timeline } from '../../src/battle/timeline.js';
import type { ActionOrderRelation } from '../../src/battle/types.js';

function pull(timeline: Timeline, targets: Record<string, number>, order?: readonly ActionOrderRelation[]) {
  return timeline.adjust({ kind: 'advanceBatch', targets: Object.entries(targets).map(([entity, ratio]) => ({ entity, ratio })),
    ...(order ? { order } : {}) }, () => true);
}

const next = (timeline: Timeline) => timeline.next().candidates.map(({ entity }) => entity);

describe('精确自然时间轴', () => {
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

  it('在精确平局中仅暴露无前驱候选，声明式约束可以逆转原顺位', () => {
    const timeline = new Timeline();
    timeline.add('a', 0.5, 100);
    timeline.add('b', 0.5, 100);
    timeline.add('c', 0.5, 100);
    expect(next(timeline)).toEqual(['a', 'b', 'c']);
    pull(timeline, { c: 1, b: 1, a: 1 }, [{ before: 'a', after: 'b' }]);
    expect(next(timeline)).toEqual(['a', 'c']);
    expect(() => pull(timeline.clone(), { a: 1, b: 1 }, [
      { before: 'a', after: 'b' }, { before: 'b', after: 'a' },
    ])).toThrow('Cyclic');
    expect(next(timeline)).toEqual(['a', 'c']);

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
    expect(next(timeline)).toEqual(['a', 'b']);
    const group = timeline.project()[0]!;
    expect(group.relations).toEqual([{ before: group.actions[0]!.id, after: group.actions.at(-1)!.id }]);

    timeline.move(timeline.next().at);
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
