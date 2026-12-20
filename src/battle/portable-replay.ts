import { assemble, assembleBattle, currentBattleIdentity, legacyBattleIdentity, type BattleConfiguration, type BattleIdentity,
  type BattleSession } from './assemble.js';
import type { NodeResult } from './node-objective.js';
import { inputFingerprint, replayVersion } from './replay-identity.js';
import { BattleRuntime, type BattleReplay, type ReplayInput } from './runtime.js';
import type { StageOccurrence } from './stage-catalog.js';
import type { TraceEntry } from './types.js';

export const portableReplayLimits = Object.freeze({ bytes: 64 * 1024 * 1024, inputs: 100_000, random: 1_000_000, ticks: 2_000_000 });

export interface RandomEvidence {
  readonly sequence: number;
  readonly id: string;
  readonly context: TraceEntry['context'];
  readonly selected: string;
  readonly distribution: readonly { readonly id: string; readonly probability: number }[];
  readonly roll?: number;
}

export interface PortableReplay {
  readonly schema: 4;
  readonly configuration: BattleConfiguration;
  readonly identity: BattleIdentity;
  readonly inputKey: string;
  readonly occurrences: readonly StageOccurrence[];
  readonly mode: 'seeded';
  readonly inputs: readonly ReplayInput[];
  readonly random: readonly RandomEvidence[];
  readonly end: Pick<BattleReplay, 'end' | 'endTrace' | 'endPosition' | 'endStatus'>;
  readonly goal: NodeResult;
  readonly summary: { readonly version: 1; readonly state: string };
}

export class ReplayValidationError extends Error {
  constructor(readonly path: string, readonly expected: unknown, readonly actual: unknown, message = '回放校验不匹配') {
    super(`${message} · ${path} · expected=${JSON.stringify(expected)} · actual=${JSON.stringify(actual)}`);
    this.name = 'ReplayValidationError';
  }
}

function object(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ReplayValidationError(path, 'object', typeof value, '回放格式无效');
  return value as Record<string, unknown>;
}

function keys(value: Record<string, unknown>, allowed: readonly string[], path: string) {
  const unknown = Object.keys(value).find(key => !allowed.includes(key));
  if (unknown) throw new ReplayValidationError(path + '.' + unknown, 'known field', 'unknown field', '回放含未声明字段');
}

function compare(expected: unknown, actual: unknown, path: string): void {
  if (expected === actual) return;
  if (expected && actual && typeof expected === 'object' && typeof actual === 'object' && Array.isArray(expected) === Array.isArray(actual)) {
    if (Array.isArray(expected) && Array.isArray(actual) && expected.length !== actual.length)
      throw new ReplayValidationError(path + '.length', expected.length, actual.length);
    const a = expected as Record<string, unknown>;
    const b = actual as Record<string, unknown>;
    const fields = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const field of fields) compare(a[field], b[field], path + (Array.isArray(expected) ? '[' + field + ']' : '.' + field));
    return;
  }
  throw new ReplayValidationError(path, expected, actual);
}

function assertConfiguration(raw: unknown): asserts raw is BattleConfiguration {
  const config = object(raw, 'configuration');
  keys(config, ['party', 'stage', 'opening', 'worldLevel', 'seed', 'actionBudget', 'tickBudget', 'activity'], 'configuration');
  if (!Array.isArray(config.party) || config.party.length < 1 || config.party.length > 4)
    throw new ReplayValidationError('configuration.party', '1–4 members', config.party);
  config.party.forEach((entry, i) => keys(object(entry, `configuration.party[${i}]`), ['slot', 'build'], `configuration.party[${i}]`));
  if (typeof config.stage === 'object') keys(object(config.stage, 'configuration.stage'), ['mode', 'season', 'floor', 'node', 'stageId'], 'configuration.stage');
  if (config.activity !== undefined) keys(object(config.activity, 'configuration.activity'), ['invasionLevel', 'supportLevel'], 'configuration.activity');
}

function checked(raw: unknown): PortableReplay {
  const pack = object(raw, 'replay');
  keys(pack, ['schema', 'configuration', 'identity', 'inputKey', 'occurrences', 'mode', 'inputs', 'random', 'end', 'goal', 'summary'], 'replay');
  if (pack.schema !== 4) throw new ReplayValidationError('schema', 4, pack.schema, '不支持此 Portable Replay 版本');
  if (pack.mode !== 'seeded') throw new ReplayValidationError('mode', 'seeded', pack.mode, '正式回放仅支持 seeded');
  assertConfiguration(pack.configuration);
  for (const [field, limit] of [['inputs', portableReplayLimits.inputs], ['random', portableReplayLimits.random]] as const) {
    if (!Array.isArray(pack[field]) || pack[field].length > limit)
      throw new ReplayValidationError(field, `array length <= ${limit}`, Array.isArray(pack[field]) ? pack[field].length : typeof pack[field], '回放记录超限或格式无效');
  }
  const end = object(pack.end, 'end');
  keys(end, ['end', 'endTrace', 'endPosition', 'endStatus'], 'end');
  if (!Number.isSafeInteger(end.end) || (end.end as number) < 0 || (end.end as number) > portableReplayLimits.ticks ||
    !Number.isSafeInteger(end.endTrace) || (end.endTrace as number) < 0)
    throw new ReplayValidationError('end', 'valid bounded execution position', end, '回放执行范围无效');
  const budget = pack.configuration.tickBudget;
  if (budget !== undefined && budget > portableReplayLimits.ticks)
    throw new ReplayValidationError('configuration.tickBudget', `<= ${portableReplayLimits.ticks}`, budget, '回放执行预算超限');
  object(pack.identity, 'identity');
  object(pack.summary, 'summary');
  return raw as PortableReplay;
}

export function parsePortableReplay(text: string): PortableReplay {
  if (new TextEncoder().encode(text).byteLength > portableReplayLimits.bytes)
    throw new ReplayValidationError('bytes', portableReplayLimits.bytes, text.length, '回放文件过大');
  return checked(JSON.parse(text));
}

function randomEvidence(history: readonly TraceEntry[]): RandomEvidence[] {
  return history.filter(event => event.kind === 'decision').map(event => {
    const detail = event.detail as { selected: string; distribution: RandomEvidence['distribution']; roll?: number };
    return { sequence: event.sequence, id: event.cause, context: event.context, selected: detail.selected,
      distribution: detail.distribution.map(({ id, probability }) => ({ id, probability })),
      ...(detail.roll === undefined ? {} : { roll: detail.roll }) };
  });
}

export function exportPortableReplay(session: BattleSession): PortableReplay {
  const runtime = session.runtime;
  const log = runtime.exportReplay();
  if (log.mode !== 'seeded' || log.enemySteering || session.definition.stopAfterWave || session.definition.stopAfterPhase)
    throw new ReplayValidationError('mode', 'formal seeded session', log.mode, '研究会话请使用历史回放入口');
  assertConfiguration(session.configuration);
  return structuredClone({ schema: 4, configuration: session.configuration, identity: session.identity,
    inputKey: replayVersion(session.definition), occurrences: session.stage.occurrences, mode: 'seeded',
    inputs: log.inputs, random: randomEvidence(runtime.history()),
    end: { end: log.end, endTrace: log.endTrace, endPosition: log.endPosition, endStatus: log.endStatus },
    goal: runtime.nodeResult(), summary: { version: 1, state: inputFingerprint(runtime.snapshot()) },
  });
}

function prepare(raw: unknown) {
  const pack = checked(raw);
  const legacy = legacyBattleIdentity();
  const useLegacy = pack.identity.engine === legacy.engine;
  compare(pack.identity, useLegacy ? legacy : currentBattleIdentity(), 'identity');
  const assembled = useLegacy ? assembleBattle(pack.configuration, undefined, 'endgame-node-1') : assemble(pack.configuration);
  if (!assembled.ok) throw new ReplayValidationError('configuration', 'supported legal configuration', assembled.diagnostics, '无法组装回放');
  const session = assembled.value;
  compare(pack.configuration, session.configuration, 'configuration');
  compare(pack.occurrences, session.stage.occurrences, 'occurrences');
  compare(pack.inputKey, replayVersion(session.definition), 'inputKey');
  const initial = session.runtime.exportReplay();
  const replay: BattleReplay = { ...initial, ...pack.end, inputs: pack.inputs };
  return { pack, session, replay };
}

function finish(pack: PortableReplay, session: BattleSession, runtime: BattleRuntime): BattleSession {
  compare(pack.goal, runtime.nodeResult(), 'goal');
  compare(pack.summary, { version: 1, state: inputFingerprint(runtime.snapshot()) }, 'summary');
  return { ...session, runtime };
}

function verifyRandom(pack: PortableReplay) {
  let index = 0;
  return {
    onTrace: (entries: readonly TraceEntry[]) => {
      for (const actual of randomEvidence(entries)) {
        compare(pack.random[index], actual, `random[${index}]`);
        index++;
      }
    },
    finish: () => compare(pack.random.length, index, 'random.length'),
  };
}

export function restorePortableReplay(raw: unknown): BattleSession {
  const { pack, session, replay } = prepare(raw);
  const verification = verifyRandom(pack);
  const runtime = BattleRuntime.replay(session.definition, replay, verification);
  verification.finish();
  return finish(pack, session, runtime);
}

export interface ReplayRestoreOptions {
  readonly signal?: AbortSignal;
  readonly onProgress?: (tick: number, end: number) => void;
}

export async function restorePortableReplayAsync(raw: unknown, options: ReplayRestoreOptions = {}): Promise<BattleSession> {
  options.signal?.throwIfAborted();
  const { pack, session, replay } = prepare(raw);
  const verification = verifyRandom(pack);
  const runtime = await BattleRuntime.replayAsync(session.definition, replay, { ...options, onTrace: verification.onTrace });
  verification.finish();
  return finish(pack, session, runtime);
}
