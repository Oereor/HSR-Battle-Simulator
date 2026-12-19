import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, imports } from './graph.mjs';

test('Svelte, mixed imports, barrel and lazy imports retain edge types', () => {
  assert.deepEqual(imports('Demo.svelte', `<script lang="ts">
    import { type A, B } from './mixed.js';
    import data from './input.json' with { type: 'json' };
    const load = () => import('./lazy.js');
  </script>`), [['./mixed.js','type'],['./mixed.js','value'],['./input.json','value'],['./lazy.js','dynamic']]);
  assert.deepEqual(imports('index.ts', "export * from './b.js'; type T = import('./t.js').T;"),
    [['./b.js','export'],['./t.js','type']]);
});

test('reject forbidden runtime edges while allowing type-only cycles', () => {
  const core = 'battle/runtime.ts';
  const ally = 'battle/profiles/allies/a.ts';
  for (const [from,to] of [[core,ally], [core,'app/foo.ts'], [core,'../tests/mock.ts'],
    [core,'battle/data/acheron-moc.json'], [ally,'battle/state.ts'], ['battle/profiles/equipment.ts',ally]]) {
    assert(analyze([from,to], [[from,'dynamic',to]]).violations.length, from + ' → ' + to);
  }
  const cycle = kind => analyze(['a','b'], [['a','export','b'], ['b',kind,'a']]);
  assert.equal(cycle('type').violations.length, 0);
  assert.equal(cycle('type').cyclesIncludingTypes.length, 1);
  assert.equal(cycle('value').violations.length, 1);
});

test('indirect equipment to character dependency through re-export', () => {
  const files = ['battle/profiles/equipment.ts', 'bridge.ts', 'battle/profiles/allies/a.ts'];
  const report = analyze(files, [[files[0], 'value', files[1]], [files[1], 'export', files[2]]]);
  assert.deepEqual(report.violations, ['间接跨层依赖: ' + files.join(' → ')]);
});

test('modern assembly rejects direct and hidden preset edges without blocking acceptance adapters', () => {
  const assemble = 'battle/assemble.ts';
  const bridge = 'bridge.ts';
  const presets = 'battle/acceptance/presets.ts';
  const fixture = 'battle/data/elation-moc.json';
  const files = [assemble, bridge, presets, fixture];
  assert.equal(analyze(files, [[presets, 'value', assemble], [presets, 'value', fixture]]).violations.length, 0);
  assert.match(analyze(files, [[assemble, 'value', fixture]]).violations[0], /通用战斗依赖/);
  assert.deepEqual(analyze(files, [[assemble, 'value', bridge], [bridge, 'export', presets]]).violations,
    ['间接跨层依赖: ' + [assemble, bridge, presets].join(' → ')]);
});
