import { execFileSync } from 'node:child_process';
import { basename, resolve } from 'node:path';
import { AdapterError, expectArray, expectNumberText, expectObject, SkillParamIndex, SkillRankParamIndex, SkillTreeParamIndex, SourceDocument, SourceNumber } from '../dist/src/index.js';

const root = resolve(process.argv[2] ?? '../TurnBasedGameData');
const ids = (process.argv[3] ?? '8002,1001,1002').split(',').map(Number);
if (ids.some(id => !Number.isSafeInteger(id) || id < 1)) throw new Error('Expected comma-separated avatar IDs');
const revision = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const load = file => SourceDocument.parse(file, revision, execFileSync('git', ['-C', root, 'show', revision + ':' + file], {
  encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
}), { numberMode: 'retain-lexemes', maxBytes: 32 * 1024 * 1024, maxNodes: 2_000_000 });
const avatarDb = load('ExcelOutput/AvatarConfig.json');
const skillDb = load('ExcelOutput/AvatarSkillConfig.json');
const owners = expectArray(avatarDb.at());
const rows = expectArray(skillDb.at()).map(row => row.value);
const index = new SkillParamIndex(skillDb.at());
const rankDb = load('ExcelOutput/AvatarRankConfig.json');
const treeDb = load('ExcelOutput/AvatarSkillTreeConfig.json');
const rankRows = expectArray(rankDb.at());
const treeRows = expectArray(treeDb.at());
const ranksIndex = new SkillRankParamIndex(rankDb.at());
const treeIndex = new SkillTreeParamIndex(treeDb.at());
function duplicateGroupCount(rows, key) {
  const groups = new Map();
  for (const { value } of rows) {
    const id = JSON.stringify(key(value));
    groups.set(id, (groups.get(id) ?? 0) + 1);
  }
  return [...groups.values()].filter(count => count > 1).length;
}
const treeSelectionEvidence = {
  duplicateTriggerGroups: duplicateGroupCount(treeRows, row => [row.AvatarID, row.PointTriggerKey, row.Level]),
  duplicatePointGroups: duplicateGroupCount(treeRows, row => [row.AvatarID, row.PointID, row.Level]),
};
const escape = field => field.replaceAll('~', '~0').replaceAll('/', '~1');

function walk(doc) {
  const result = [];
  const stack = [doc.at()];
  while (stack.length) {
    const node = stack.pop();
    if (!node.value || typeof node.value !== 'object' || node.value instanceof SourceNumber) continue;
    result.push(node);
    for (const [field, child] of Object.entries(node.value).reverse()) {
      if (child && typeof child === 'object') stack.push(doc.at(node.source.pointer + '/' + escape(field)));
    }
  }
  return result;
}

function floats(doc, nodes) {
  return nodes.flatMap(({ value, source }) =>
    Object.keys(value.DynamicValues?.Floats ?? {}).map(hash => ({
      hash, node: doc.at(source.pointer + '/DynamicValues/Floats/' + escape(hash)),
    })),
  );
}

function unmappedHashes(doc, nodes, known) {
  const missing = new Map();
  for (const { value, source } of nodes) {
    if (!value.PostfixExpr || !Array.isArray(value.PostfixExpr.DynamicHashes)) continue;
    for (const operand of expectArray(doc.at(source.pointer + '/PostfixExpr/DynamicHashes'))) {
      const identity = expectNumberText(operand);
      if (known.has(identity)) continue;
      const locations = missing.get(identity) ?? [];
      locations.push(operand.source);
      missing.set(identity, locations);
    }
  }
  return [...missing].map(([hash, uses]) => ({ hash, uses }));
}

function resolveJoin(owner, declaration, level) {
  try {
    const { value: _value, ...binding } = index.resolve(owner, declaration, level);
    return { status: 'unique', ...binding };
  } catch (error) {
    if (!(error instanceof AdapterError)) throw error;
    return { status: error.diagnostic.code, level, diagnostic: error.diagnostic };
  }
}

function auxiliaryCandidates(owner, declaration, read) {
  const rank = read?.Type === 'SkillRank';
  const tree = read?.Type === 'SkillTreeParam';
  if (!rank && !tree) return {};
  const ranks = new Set(owner.value.RankIDList);
  const rows = rank
    ? rankRows.filter(row => ranks.has(row.value.RankID)
      && 'Rank' + String(row.value.Rank).padStart(2, '0') === read.TriggerKey)
    : treeRows.filter(row => row.value.AvatarID === owner.value.AvatarID && row.value.PointTriggerKey === read.TriggerKey);
  return {
    candidateRule: rank ? 'owner-member and RankNN label candidate' : 'owner and exact PointTriggerKey',
    candidateRows: rows.map(row => {
      const candidate = { row: row.source,
        ...(rank ? { rank: row.value.Rank, rankId: row.value.RankID } : { level: row.value.Level, pointId: row.value.PointID }),
      };
      try {
        const binding = rank ? ranksIndex.resolve(owner, declaration, row.value.RankID)
          : treeIndex.resolve(owner, declaration, { pointId: row.value.PointID, level: row.value.Level });
        return { ...candidate, parameter: binding.provenance.value, selectedBinding: binding.provenance };
      } catch (error) {
        if (!(error instanceof AdapterError)) throw error;
        return { ...candidate, diagnostic: error.diagnostic };
      }
    }),
  };
}

const levelOneByHash = new Map();
function inspect(id) {
  const owner = owners.find(row => row.value.AvatarID === id);
  if (!owner) throw new Error('No owner row for ' + id);
  const config = owner.value.JsonPath;
  const ability = 'Config/ConfigAbility/Avatar/' + basename(config).replace(/_Config\.json$/, '_Ability.json');
  const members = new Set(owner.value.SkillList);
  const matchedRows = rows.filter(row => members.has(row.SkillID));
  const configDoc = load(config);
  const abilityDoc = load(ability);
  const characterDeclarations = floats(configDoc, walk(configDoc));
  const rootHashes = new Set(characterDeclarations
    .filter(({ hash, node }) => node.source.pointer === '/DynamicValues/Floats/' + escape(hash))
    .map(({ hash }) => hash));
  const abilityNodes = walk(abilityDoc);
  const declarations = [...characterDeclarations, ...floats(abilityDoc, abilityNodes)];
  const outsideCharacterFloats = unmappedHashes(abilityDoc, abilityNodes, rootHashes);
  const coverage = declarations.map(({ hash, node }) => {
    const read = expectObject(node).ReadInfo;
    const type = read?.Type;
    const descriptor = { hash, source: node.source, type: type ?? null };
    if (type !== 'SkillParam') {
      try {
        return { ...descriptor, status: 'requires-separate-source-or-runtime', ...auxiliaryCandidates(owner, node, read) };
      } catch (error) {
        if (!(error instanceof AdapterError)) throw error;
        return { ...descriptor, status: 'requires-separate-source-or-runtime', diagnostic: error.diagnostic };
      }
    }
    const available = matchedRows.filter(row => row.SkillTriggerKey === read.TriggerKey).map(row => row.Level);
    const levels = [...new Set([1, ...available])].sort((a, b) => a - b);
    const missingLevelRanges = levels.flatMap((level, i) => {
      const previous = levels[i - 1];
      return previous !== undefined && level - previous > 1 ? [{ from: previous + 1, through: level - 1 }] : [];
    });
    const joins = levels.map(level => resolveJoin(owner, node, level));
    if (joins[0]?.status === 'unique') {
      const { value, provenance } = index.resolve(owner, node, 1);
      const sameHash = levelOneByHash.get(hash) ?? [];
      sameHash.push({ id, source: node.source, value, valueSource: provenance.value });
      levelOneByHash.set(hash, sameHash);
    }
    return { ...descriptor, status: 'static-table-join', joins, missingLevelRanges };
  });
  return { id, source: owner.source, coverage, outsideCharacterFloats };
}

const avatars = ids.map(inspect);
const sharedLevelOneHashes = [...levelOneByHash].flatMap(([hash, slots]) =>
  new Set(slots.map(slot => slot.id)).size < 2 ? [] : [{
    hash, equalValues: new Set(slots.map(slot => slot.value)).size === 1,
    slots: slots.map(({ value: _value, ...slot }) => slot),
  }],
);
console.log(JSON.stringify({
  revision,
  contract: 'Explicit owner and level, declaration-to-table provenance. Execution scope and actual runtime injection remain separate.',
  avatars, sharedLevelOneHashes, treeSelectionEvidence,
}, null, 2));
