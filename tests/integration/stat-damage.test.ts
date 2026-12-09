import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';

it('构建后的公共 API 将属性和本次命中修正传入同一伤害核心', () => {
  const child = spawnSync(process.execPath, ['examples/stat-damage.mjs'], { encoding: 'utf8' });
  expect(child.status).toBe(0);
  expect(child.stderr).toBe('');
  const output: unknown = JSON.parse(child.stdout);
  expect(output).toMatchObject({
    panelAttack: 1800,
    panelDefense: 1300,
    hits: [
      {
        attackCategory: 'skill',
        toughness: 'unbroken',
        request: {
          defense: { base: 1000, flat: [{ value: 100 }], boosts: [{ value: 0.2 }], ignores: [{ value: 0.3 }] },
          boosts: [{ value: 0.2, name: '量子增伤' }, { value: 0.2, name: '繁星竞技场' }],
        },
        result: {
          base: { components: [{ referenceValue: 1800 }] },
          defense: { effective: expect.closeTo(1000, 10) },
          resistance: { effective: expect.closeTo(0.10, 12), multiplier: expect.closeTo(0.9, 12) },
          damage: expect.closeTo(3061.8, 9),
        },
      },
      {
        attackCategory: 'ultimate',
        toughness: 'unbroken',
        request: { boosts: [{ value: 0.2, name: '量子增伤' }] },
        result: { base: { components: [{ referenceValue: 1800 }] }, damage: expect.closeTo(2624.4, 9) },
      },
      {
        attackCategory: 'skill',
        toughness: 'broken',
        result: { base: { components: [{ referenceValue: 2200 }] }, damage: expect.closeTo(4158, 9) },
      },
    ],
  });
});
