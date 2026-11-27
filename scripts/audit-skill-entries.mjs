import { execFileSync } from 'node:child_process';
import { basename, resolve } from 'node:path';
import { AbilitySourceScope, AdapterError, expectArray, SkillEntryIndex, SourceDocument } from '../dist/src/index.js';

const root = resolve(process.argv[2] ?? '../TurnBasedGameData');
const ids = (process.argv[3] ?? '8002,1001,1002').split(',').map(Number);
if (ids.some(id => !Number.isSafeInteger(id) || id < 1)) throw new Error('Expected positive avatar IDs');
const revision = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const maxBytes = 32 * 1024 * 1024;
const load = file => SourceDocument.parse(file, revision, execFileSync('git', ['-C', root, 'show', revision + ':' + file], {
  encoding: 'utf8', maxBuffer: maxBytes,
}), { numberMode: 'retain-lexemes', maxBytes, maxNodes: 2_000_000 }).at();

const owners = expectArray(load('ExcelOutput/AvatarConfig.json'));
const skillTable = load('ExcelOutput/AvatarSkillConfig.json');
const rows = expectArray(skillTable);
const index = new SkillEntryIndex(skillTable);
const commonFile = 'Config/ConfigAbility/Avatar/Avatar_Common_Ability.json';
const common = load(commonFile);

const field = (node, name) => ({ source: { ...node.source, pointer: node.source.pointer + '/' + name }, value: node.value[name] });
function exists(file) {
  return execFileSync('git', ['-C', root, 'ls-tree', '--name-only', revision, '--', file], { encoding: 'utf8' }).trim() === file;
}

function inspect(id) {
  const owner = owners.find(node => node.value.AvatarID === id);
  if (!owner) throw new Error('No avatar row for ' + id);
  const character = load(owner.value.JsonPath);
  // Filenames discover documents for this audit. The resolver receives an explicit search scope.
  const stem = basename(character.source.file).replace(/_Config\.json$/, '');
  const localFile = 'Config/ConfigAbility/Avatar/' + stem + '_Ability.json';
  const cameraFile = 'Config/ConfigAbility/Avatar/Camera/' + stem + '_Camera.json';
  const local = load(localFile);
  const searchScope = new AbilitySourceScope([local, common]);
  const supplementalScope = exists(cameraFile) ? new AbilitySourceScope([local, common, load(cameraFile)]) : undefined;
  const membership = expectArray(field(owner, 'SkillList'));
  const members = new Set(membership.map(entry => entry.value));
  const owned = rows.filter(row => members.has(row.value.SkillID));
  const seenSkills = new Set(owned.map(row => row.value.SkillID));
  const linkedEntryRows = new Set();
  const declaredTriggers = new Set(owned.map(row => row.value.SkillTriggerKey).filter(key => typeof key === 'string' && key.trim()));
  const selectedRows = owned.map(row => {
    const selection = { skillId: row.value.SkillID, level: row.value.Level };
    try {
      const link = index.resolve(owner, character, searchScope, selection);
      linkedEntryRows.add(link.provenance.entryRow.pointer);
      return link;
    } catch (error) {
      if (!(error instanceof AdapterError)) throw error;
      return { ...selection, kind: 'unresolved', diagnostic: error.diagnostic };
    }
  });
  const characterEntries = expectArray(field(character, 'SkillList'));
  const describeEntry = node => ({ name: node.value.Name, source: node.source });
  const unlinkedCharacterEntries = characterEntries.filter(node => !declaredTriggers.has(node.value.Name)).map(describeEntry);
  const unresolvedCharacterEntries = characterEntries.filter(node => declaredTriggers.has(node.value.Name)
    && !linkedEntryRows.has(node.source.pointer)).map(describeEntry);
  const missingSkillMembers = membership.filter(node => !seenSkills.has(node.value))
    .map(node => ({ skillId: node.value, source: node.source }));
  const associationGroups = Object.hasOwn(character.value, 'SkillAbilityList')
    ? expectArray(field(character, 'SkillAbilityList')).map(group => ({
      triggerKey: group.value.Skill, source: group.source, matchesTable: declaredTriggers.has(group.value.Skill),
      abilities: expectArray(field(group, 'AbilityList')).map(reference => ({
        base: searchScope.inspect(reference),
        ...(supplementalScope ? { withCamera: supplementalScope.inspect(reference) } : {}),
      })),
    })) : [];
  return {
    id, owner: owner.source, searchScope: [localFile, commonFile],
    ...(supplementalScope ? { supplementalAssociationSource: cameraFile } : {}),
    selectedRows, missingSkillMembers, unlinkedCharacterEntries, unresolvedCharacterEntries, associationGroups,
  };
}

console.log(JSON.stringify({
  revision,
  contract: 'Static selected level links. Entry, preparation, and associated source references are separate from runtime dispatch.',
  avatars: ids.map(inspect),
}, null, 2));
