import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assemble, importLocal } from '../../dist/headless/index.js';

const benchmarkRoot = fileURLToPath(new URL('../../dist/', import.meta.url));
const source = fileURLToPath(new URL('../../static/acheron-team-config.json', import.meta.url));
const output = process.argv[2] ? resolve(process.argv[2]) : join(benchmarkRoot, 'phase5-benchmark');
const location = relative(benchmarkRoot, output);
if (process.argv.length > 3 || !location || location === '..' || location.startsWith('..' + sep) || isAbsolute(location))
  throw new Error('Usage: node scripts/verification/prepare-solver-benchmark.mjs [subdirectory of dist/]');

const raw = JSON.parse(readFileSync(source, 'utf8').replace(/^\uFEFF/, ''));
const library = importLocal(raw);
if (!library.ok) throw new Error('无法导入维护者指定的 Enka 配置');
const party = [1407, 1413, 1409, 1415].map((avatarId, index) => {
  const builds = library.value.entries.flatMap(entry =>
    entry.ok && entry.value.avatarId === avatarId ? [entry.value] : []);
  if (builds.length !== 1) throw new Error(`期望角色 ${avatarId} 恰有一份可导入的配装`);
  return { slot: index + 1, build: builds[0] };
});
const { worldLevel } = library.value;
const assembled = assemble({ party, stage: 30127122, seed: 1, ...(worldLevel === undefined ? {} : { worldLevel }) });
if (!assembled.ok) throw new Error('盲测输入无法正式组装 · ' + assembled.diagnostics.map(item => item.code).join(', '));
const { configuration, identity } = assembled.value;
const options = {
  targetCycle: 0, searchOpening: true, searchSeed: 20261220,
  strategy: 'hybrid', sample: 'boundaries',
  budget: { ms: 180_000, nodes: 5_000, branches: 12_000, depth: 260, frontier: 16, prefixBytes: 8_000_000, rolloutCount: 12 },
  stabilitySeeds: [2, 3, 5],
};

mkdirSync(output, { recursive: true, mode: 0o700 });
const write = (name, data) => writeFileSync(join(output, name), JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
write('configuration.json', configuration);
write('options.json', options);
write('registration.json', { source: 'static/acheron-team-config.json', stage: configuration.stage,
  formation: party.map(({ slot, build }) => ({ slot, avatarId: build.avatarId, level: build.level,
    promotion: build.promotion, eidolon: build.eidolon, lightCone: build.lightCone,
    relicCount: build.relics.length, traceCount: build.traces.length })),
  battleSeed: configuration.seed, searchOpening: options.searchOpening,
  verificationSeeds: options.stabilitySeeds, identity });
process.stdout.write(JSON.stringify({ output, identity }) + '\n');
