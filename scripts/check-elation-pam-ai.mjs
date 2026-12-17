import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const dataRoot = join(root, '..', '..', 'TurnBasedGameData');
const expectedCommit = '957e082a26122ad5a9f41d7b7746a363c7fcef25';
const actualCommit = execFileSync('git', ['-C', dataRoot, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
assert.equal(actualCommit, expectedCommit, 'Unexpected TurnBasedGameData commit');
const config = JSON.parse(await readFile(join(dataRoot, 'Config/ConfigAI/Monster_W5_Pam_00_AI.json'), 'utf8'));

function findFlag(value) {
  if (Array.isArray(value)) {
    for (const item of value) {
      const result = findFlag(item);
      if (result !== undefined) return result;
    }
  } else if (value && typeof value === 'object') {
    if (value.$type?.endsWith('ByCompareDynamicValue') && value.DynamicKey?.Value === 'AIFlag')
      return value.CompareValue?.FixedValue?.Value;
    for (const item of Object.values(value)) {
      const result = findFlag(item);
      if (result !== undefined) return result;
    }
  }
}

function run(value, states) {
  if (Array.isArray(value)) return value.reduce((current, item) => run(item, current), states);
  if (!value || typeof value !== 'object') return states;
  const type = value.$type?.split('.').at(-1);
  if (type === 'DefineDynamicValue' && value.DynamicKey?.Value === 'AIFlag') {
    const next = value.ResetValue?.FixedValue?.Value;
    return states.map(state => ({ ...state, next }));
  }
  if (type === 'UseSkill') return states.map(state => ({ ...state, skill: value.SkillName }));
  if (type === 'PredicateTaskList') {
    assert.equal(value.Predicate?.$type, 'RPG.GameCore.ByIsContainModifier');
    assert.equal(value.Predicate?.ModifierName?.Value, 'OneMore');
    return [
      ...run(value.SuccessTaskList ?? [], states.map(state => ({ ...state, condition: 'OneMore' }))),
      ...run(value.FailedTaskList ?? [], states.map(state => ({ ...state, condition: 'normal' }))),
    ];
  }
  if (type === 'SequenceConfig') return run(value.TaskList ?? [], states);
  return states;
}

const actual = new Map();
for (const group of config.DecisionList) {
  const phase = group.DecisionGroupName.endsWith('Phase1') ? 1 : 2;
  for (const decision of group.DecisionList) {
    const flag = findFlag(decision.ConsiderAxisList);
    assert(Number.isInteger(flag), `Missing AIFlag guard in ${group.DecisionGroupName}/${decision.DecisionName}`);
    const branches = run(decision.RootTask, [{ next: undefined, skill: undefined, condition: 'normal' }]);
    for (const branch of branches) {
      assert(Number.isInteger(branch.next) && branch.skill, `Incomplete decision at AIFlag ${flag}`);
      const key = `${phase}/${flag}/${branch.condition}`;
      assert(!actual.has(key), `Duplicate decision ${key}`);
      actual.set(key, `${branch.skill}/${branch.next}`);
    }
  }
}

const expected = new Map([
  ['1/1/normal', 'Skill01/2'], ['1/2/OneMore', 'Skill01/2'], ['1/2/normal', 'Skill03/3'],
  ['1/3/normal', 'Skill01/4'], ['1/4/OneMore', 'Skill01/4'], ['1/4/normal', 'Skill02/3'],
  ['2/1/normal', 'Skill04/2'], ['2/2/OneMore', 'Skill01/2'], ['2/2/normal', 'Skill02/3'],
  ['2/3/normal', 'Skill02/4'], ['2/4/OneMore', 'Skill02/4'], ['2/4/normal', 'Skill05/5'],
  ['2/5/normal', 'Skill06/6'], ['2/6/OneMore', 'Skill01/8'], ['2/6/normal', 'Skill01/7'],
  ['2/7/normal', 'Skill04/8'], ['2/8/normal', 'Skill02/3'],
]);
assert.deepEqual(actual, expected);
console.log(`Verified ${actual.size} Pam King AI transitions at ${actualCommit}.`);
