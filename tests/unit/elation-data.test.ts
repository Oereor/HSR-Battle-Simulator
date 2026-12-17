import { expect, it } from 'vitest';
import scene from '../../src/battle/data/elation-moc.json' with { type: 'json' };

it('preserves the maintainer-confirmed party positions', () => {
  expect(scene.players.map(({ id, slot }) => [id, slot])).toEqual([
    ['silver-wolf-lv999', 1], ['sparxie', 2], ['pearl', 4], ['aeon-aha', 3],
  ]);
});
