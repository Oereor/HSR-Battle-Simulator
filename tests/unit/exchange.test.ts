import { expect, it } from 'vitest';
import { readExchange } from '../../src/app/research/exchange.js';

it('导入读数与手动录入同样拒绝负数', () => {
  const data = (observed: number) => JSON.stringify({ battle: {}, observations: [
    { revision: 1, sequence: 1, metric: 'hp', subject: 'unit', observed, simulated: 0, tolerance: 0 },
  ] });
  expect(readExchange(data(0)).observations).toHaveLength(1);
  expect(() => readExchange(data(-1))).toThrow();
});
