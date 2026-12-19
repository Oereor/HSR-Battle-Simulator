import assert from 'node:assert/strict';
import type { BattleSnapshot, Fact, TraceEntry } from '../../src/battle/types.js';

function unique(ids: string[]) {
  assert.equal(new Set(ids).size, ids.length, 'duplicate identity');
}

// Public, settled windows and terminal snapshots only.
export function checkSnapshot(s: BattleSnapshot) {
  assert.notEqual(s.status, 'blocked', s.diagnostic);
  assert.equal(s.status === 'waiting', !!s.window);
  assert(Number.isSafeInteger(s.points) && s.points >= 0 && s.points <= s.pointLimit);
  assert(Number.isSafeInteger(s.pointLimit) && Number.isFinite(s.av) && s.av >= 0);
  unique(s.entities.map(e => e.definition.id));
  unique(s.requests.map(r => r.id));
  unique(s.requests.filter(r => r.kind === 'ultimate').map(r => r.actor));
  unique(s.queue.map(q => q.id));
  if (s.window) {
    assert(s.window.options.length);
    unique(s.window.options.map(o => o.id));
  }
  const entities = new Map(s.entities.map(e => [e.definition.id, e]));
  for (const q of s.queue) {
    assert(entities.has(q.entity) && Number.isFinite(q.remainingAV) && q.remainingAV >= 0);
  }
  for (const e of s.entities) {
    const d = e.definition;
    assert(e.hp >= 0 && e.hp <= e.maxHp && e.energy >= 0 && e.energy <= (d.energyMax ?? 0), d.id);
    assert([e.hp,e.maxHp,e.energy,e.ag,e.toughness,...Object.values(e.counters)].every(Number.isFinite));
    assert(Number.isSafeInteger(e.turns) && e.turns >= 0);
    assert.equal(e.lifecycle === 'alive', e.hp > 0, d.id);
    assert.equal(e.lifecycle === 'departed', e.departed === true, d.id);
    if (e.lifecycle === 'departed') continue;
    if (d.hpOwner) {
      assert.equal(e.hp, entities.get(d.hpOwner)?.hp);
      assert.equal(e.lifecycle, entities.get(d.hpOwner)?.lifecycle);
    }
    if (d.summoner) assert.equal(entities.get(d.summoner)?.definition.team, d.team);
    const blocked = s.modifiers.filter(m => m.holder === d.id).reduce((v,m) => v + (m.hpRecoveryBlockedRatio ?? 0), 0);
    if (blocked) assert(e.hp <= Math.max(1, e.maxHp * (1 - blocked)));
  }
}

export function checkTrace(history: readonly TraceEntry[]) {
  const events = new Set<string>();
  const requests = new Map<string, string>();
  const started = new Set<string>();
  const finished = new Set<string>();
  const paid = new Set<string>();
  const windows = new Set<string>();
  const allowed: Record<string, string[]> = {
    requestPreparing: ['queued'], requestTargeting: ['requestPreparing'],
    requestStarted: ['requestPreparing','requestTargeting'], requestCompleted: ['requestStarted'],
    requestCancelled: ['queued','requestPreparing','requestTargeting'],
  };
  let av = 0;
  for (const [i, e] of history.entries()) {
    assert.equal(e.sequence, i + 1);
    assert(e.av >= av && e.cause);
    av = e.av;
    if (e.kind === 'window') {
      assert(!windows.has(e.cause));
      windows.add(e.cause);
    }
    if (e.kind === 'decision') {
      const d = e.detail as { selected: string; distribution: { id: string; probability: number }[] };
      assert(d.distribution.some(o => o.id === d.selected && o.probability > 0 && o.probability <= 1));
    }
    if (e.kind === 'event') {
      const f = e.detail as Fact;
      assert(!events.has(f.id) && f.cause);
      events.add(f.id);
      if (f.kind === 'requestEnqueued') {
        assert(f.request && !requests.has(f.request));
        requests.set(f.request, 'queued');
      }
      if (f.kind === 'skillStarted' && f.request) {
        assert(!paid.has(f.request));
        paid.add(f.request);
      }
      if (f.kind === 'actionStarted') {
        assert(f.action && !started.has(f.action));
        started.add(f.action);
      }
      if (f.kind === 'actionCompleted') {
        assert(f.action && started.has(f.action) && !finished.has(f.action));
        finished.add(f.action);
      }
    }
    if (allowed[e.kind]) {
      assert(allowed[e.kind]!.includes(requests.get(e.cause) ?? ''), e.kind + ' ' + e.cause);
      requests.set(e.cause, e.kind);
    }
  }
}
