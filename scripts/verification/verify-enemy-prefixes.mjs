// Manual Phase 7.5 comparison. See docs/investigations/battle-dsl/phase-7.5/VALIDATION.md.
import * as baseline from '../../dist/75-baseline/headless/index.js';
import * as candidate from '../../dist/headless/index.js';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
function portable(engine, id, label) {
  const config = { ...engine.acceptancePreset(id).configuration, seed: 1 };
  let result = engine.assemble(config);
  if (!result.ok && ['archer-moc', 'remembrance-moc'].includes(id)) {
    assert.equal(config.stage.stageId ?? config.stage, 30126122);
    assert.ok(result.diagnostics.every(d => d.code === 'STAGE_MECHANISM' && d.contentId === '5034010'), JSON.stringify(result.diagnostics));
    console.log(id, label, '30126122 STAGE_MECHANISM (5034010), Solver only uses 30127122');
    result = engine.assemble({ ...config, stage: 30127122 });
  }
  if (!result.ok)
    throw new Error(JSON.stringify(result.diagnostics));
  const session = result.value;
  for (let i = 0; i < 4; i++) {
    const { window, diagnostic } = session.runtime.advance();
    assert.ok(window, diagnostic);
    session.runtime.submit(window.id, window.options[0].id);
  }
  session.runtime.advance();
  const replay = JSON.parse(JSON.stringify(engine.exportPortableReplay(session)));
  const restored = engine.restorePortableReplay(replay);
  assert.deepEqual(JSON.parse(JSON.stringify(engine.exportPortableReplay(restored))), replay);
  const path = 'dist/75-' + id + '-' + label + '-replay.json';
  writeFileSync(path, JSON.stringify(replay));
  return { path, replay };
}
const ids = baseline.battleScenarios.map(x => x.id);
assert.equal(ids.length, 6);
assert.deepEqual(ids, candidate.battleScenarios.map(x => x.id));
for (const arg of process.argv.slice(2))
  if (!ids.includes(arg))
    throw Error('unknown scenario ' + arg);
for (const id of ids) {
  if (process.argv.length > 2 && !process.argv.slice(2).includes(id))
    continue;
  try {
    const a = portable(baseline, id, 'baseline');
    const b = portable(candidate, id, 'candidate');
    assert.deepEqual(a.replay.configuration, b.replay.configuration);
    const log = execFileSync(process.execPath, ['scripts/verification/verify-memory-prefix.mjs', a.path, b.path], { encoding: 'utf8' });
    writeFileSync('dist/75-' + id + '-prefix.log', log);
    const { strictInputs, prefixes, first, resumed } = JSON.parse(log);
    assert.equal(strictInputs, 4);
    for (const [run, budget] of [[first, 12], [resumed, 18]]) {
      assert.equal(run.unsupported, 0);
      assert.equal(run.branches, budget);
      assert.equal(run.stopReason, 'branches');
    }
    console.log(id, 'strict inputs', strictInputs, 'prefixes', prefixes, 'branches', first.branches, resumed.branches, 'unsupported', first.unsupported, resumed.unsupported);
  }
  catch (error) {
    console.error(id, error);
    process.exitCode = 1;
  }
}
