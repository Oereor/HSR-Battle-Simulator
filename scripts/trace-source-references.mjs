import { execFileSync } from 'node:child_process';
import { basename, resolve } from 'node:path';
import { SourceDocument, SourceNumber } from '../dist/src/index.js';

// This index records locations and symbol relationships without emitting task bodies or numeric values.
const root = resolve(process.argv[2] ?? '../TurnBasedGameData');
const requested = (process.argv[3] ?? '8002,1001,1002').split(',').map(Number);
if (requested.some(id => !Number.isSafeInteger(id) || id < 1)) throw new Error('Expected comma-separated positive avatar IDs');
const revision = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const maxBytes = 32 * 1024 * 1024;
const readBlob = (repo, commit, file) => execFileSync('git', ['-C', repo, 'show', commit + ':' + file], {
  encoding: 'utf8', maxBuffer: maxBytes, stdio: ['ignore', 'pipe', 'pipe'],
});
const documents = new Map();
function document(file) {
  if (!documents.has(file)) {
    documents.set(file, SourceDocument.parse(file, revision, readBlob(root, revision, file), {
      numberMode: 'retain-lexemes', maxBytes, maxNodes: 2_000_000,
    }));
  }
  return documents.get(file);
}
const read = file => document(file).at().value;

const pointer = (parent, segment) => parent + '/' + String(segment).replaceAll('~', '~0').replaceAll('/', '~1');
const source = (file, pointer) => ({ file, pointer });
const key = (file, at) => file + '#' + at;
const table = name => 'ExcelOutput/' + name + '.json';
const common = 'Config/ConfigAbility/Avatar/Avatar_Common_Ability.json';
function jsonFiles(folder) {
  const files = execFileSync('git', ['-C', root, 'ls-tree', '-r', '--name-only', revision, '--', folder], { encoding: 'utf8' });
  return files.trim().split('\n').filter(file => file.startsWith(folder + '/')
    && !file.slice(folder.length + 1).includes('/') && file.endsWith('.json') && !file.endsWith('.layout.json')).sort();
}
const shared = [common, ...jsonFiles('Config/ConfigGlobalModifier'), ...jsonFiles('Config/ConfigGlobalTaskListTemplate')];

function objects(value) { return value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof SourceNumber); }
function literal(value) {
  if (typeof value === 'string') return value.trim() || undefined;
  if (objects(value) && typeof value.Value === 'string') return literal(value.Value);
  return undefined;
}

function indexDocument(file) {
  const document = read(file);
  const definitions = [];
  const add = (domain, name, at, value, enclosing) => {
    if (typeof name !== 'string' || !name || !objects(value)) return;
    definitions.push({ domain, name, file, pointer: at, value, ...(enclosing === undefined ? {} : { enclosing }) });
  };
  const templates = (entries, at, enclosing) => {
    for (const [i, template] of (entries ?? []).entries()) add('template', template.Name, pointer(at, i), template, enclosing);
  };
  const modifiers = (entries, at, enclosing) => {
    for (const [name, value] of Object.entries(entries ?? {})) {
      const modifier = pointer(at, name);
      add('modifier', name, modifier, value, enclosing);
      templates(value.TaskListTemplate, modifier + '/TaskListTemplate', modifier);
    }
  };
  for (const [i, entry] of (document.AbilityList ?? []).entries()) {
    const at = '/AbilityList/' + i;
    add('ability', entry.Name, at, entry);
    modifiers(entry.Modifiers, at + '/Modifiers', at);
    templates(entry.TaskListTemplate, at + '/TaskListTemplate', at);
  }
  for (const section of ['GlobalModifiers', 'ModifierMap']) modifiers(document[section], '/' + section);
  templates(document.TaskListTemplate, '/TaskListTemplate');
  templates(document.GlobalTemplates, '/GlobalTemplates');
  return definitions;
}

const publicDeclarations = shared.flatMap(indexDocument);
const publicSymbols = new Map();
for (const def of publicDeclarations) {
  const symbol = def.domain + ':' + def.name;
  publicSymbols.set(symbol, [...(publicSymbols.get(symbol) ?? []), def]);
}

function indexAudit(path) {
  if (!path) return undefined;
  const auditRoot = resolve(path);
  const auditRevision = execFileSync('git', ['-C', auditRoot, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const byName = new Map();
  for (const [domain, table] of [
    ['ability', '01-entity-ability/ability-definitions.tsv'],
    ['modifier', '03-modifier/definitions.tsv'],
  ]) {
    const [header, ...rows] = readBlob(auditRoot, auditRevision, table).split(/\r?\n/);
    const columns = header.split('\t');
    const [nameCol, fileCol, pointerCol] = ['name', 'path', 'pointer'].map(field => columns.indexOf(field));
    if ([nameCol, fileCol, pointerCol].includes(-1)) throw new Error('Missing index column in ' + table);
    for (const row of rows) {
      const values = row.split('\t');
      const [name, file, pointer] = [values[nameCol], values[fileCol], values[pointerCol]];
      if (!name || !file || !pointer) continue;
      const entry = domain + ':' + name;
      const matches = byName.get(entry) ?? new Map();
      matches.set(key(file, pointer), source(file, pointer));
      byName.set(entry, matches);
    }
  }
  return { revision: auditRevision, byName };
}
const archived = indexAudit(process.argv[4]);
function archivedHints(domain, name) {
  const matches = archived?.byName.get(domain + ':' + name);
  if (!matches) return [];
  return [...matches.values()].map(anchor => {
    try {
      const node = document(anchor.file).at(anchor.pointer).value;
      const nameAtPointer = domain === 'ability' ? node?.Name
        : anchor.pointer.split('/').at(-1).replaceAll('~1', '/').replaceAll('~0', '~');
      return { ...anchor, check: objects(node) && nameAtPointer === name ? 'present' : 'changed' };
    } catch (cause) {
      return { ...anchor, check: 'unavailable', diagnostic: cause.diagnostic?.code ?? String(cause) };
    }
  });
}

const matchedTypes = new Set(['ByCompareModifierValue', 'ByIsContainModifier', 'SetDynamicValueByModifierValue',
  'SetModifierValue', 'AddModifier', 'RemoveModifier']);
function symbolFields(node) {
  const type = typeof node.$type === 'string' ? node.$type.split('.').at(-1) : '';
  const fields = [];
  if (['TriggerAbility', 'TurnInsertAbility', 'TurnInsertAction'].includes(type)) {
    for (const field of ['AbilityName', 'PrepareAbilityName']) {
      if (Object.hasOwn(node, field)) fields.push(['ability', field]);
    }
  }
  if (matchedTypes.has(type) && Object.hasOwn(node, 'ModifierName')) fields.push(['modifier', 'ModifierName']);
  if (type === 'IncludeTaskListTemplate' && Object.hasOwn(node, 'Name')) fields.push(['template', 'Name']);
  return fields;
}

function shapeRole(value, at) {
  const field = at.split('/').at(-1);
  if (field === 'DynamicValues') return 'dynamic-data';
  if (field === 'PostfixExpr') return 'expression-input';
  if (field === 'TargetInfo' || /TargetType$|^(Target|AbilityTarget)$/.test(field)) return 'target-input';
  if (field === 'Predicate') return 'predicate-input';
  if (/_CallbackList\/\d+$/.test(at)) return 'callback-entry';
  if (typeof value.$type === 'string') return 'typed-node';
  return undefined;
}

const avatarTable = table('AvatarConfig');
const skillTable = table('AvatarSkillConfig');
const rankTable = table('AvatarRankConfig');
const treeTable = table('AvatarSkillTreeConfig');
const promotionTable = table('AvatarPromotionConfig');

function graph(id) {
  const main = read(avatarTable).findIndex(row => row.AvatarID === id);
  if (main === -1) throw new Error('Avatar ID absent from source index: ' + id);
  const mainRow = read(avatarTable)[main];
  const characterFile = mainRow.JsonPath;
  const file = 'Config/ConfigAbility/Avatar/' + basename(characterFile).replace(/_Config\.json$/, '_Ability.json');
  const character = read(characterFile);
  const local = indexDocument(file);
  const queue = new Map();
  const roots = [];
  const edges = [];
  const signatures = [];
  const seen = new Set();
  const nodeKeys = new Set();
  const declarationKeys = new Set([...local, ...publicDeclarations].map(def => key(def.file, def.pointer)));
  const anchoredRows = (tablePath, predicate) => read(tablePath).flatMap((row, index) => predicate(row) ? [{ row, index }] : []);

  function link(domain, from, value, relationship, current) {
    const name = literal(value);
    let tier = 'dynamic-or-empty';
    let candidates = [];
    if (name !== undefined) {
      const global = publicSymbols.get(domain + ':' + name) ?? [];
      const scoped = [...local, ...global].filter(def => def.file === (current?.file ?? file)
        && def.domain === domain && def.name === name);
      const localScope = scoped.filter(def => def.enclosing !== undefined && current
        && (current.pointer === def.enclosing || current.pointer.startsWith(def.enclosing + '/')));
      const closest = Math.max(-1, ...localScope.map(def => def.enclosing.length));
      const fileScope = scoped.filter(def => def.enclosing === undefined);
      const commonScope = global.filter(def => def.file === common && def.enclosing === undefined);
      const available = global.filter(def => def.enclosing === undefined);
      for (const [layer, matches] of [['local-scope', localScope.filter(def => def.enclosing.length === closest)], ['same-file', fileScope], ['common-ability-file', commonScope], ['shared-index', available]]) {
        if (matches.length) { tier = layer; candidates = matches; break; }
      }
      if (candidates.length === 0) tier = 'no-candidate';
    }
    const status = candidates.length > 1 ? 'ambiguous' : candidates.length === 1 ? 'candidate' : tier;
    const to = candidates.map(match => source(match.file, match.pointer));
    const historical = status === 'no-candidate' && name !== undefined ? archivedHints(domain, name) : [];
    edges.push({ from, domain, relationship, tier, status, ...(to.length ? { to } : {}),
      ...(historical.length ? { historical } : {}),
    });
    if (candidates.length === 1) {
      const [match] = candidates;
      queue.set(key(match.file, match.pointer), match);
    }
  }

  const selectRows = [
    [skillTable, row => mainRow.SkillList.includes(row.SkillID), ['ParamList', 'SkillEffect']],
    [rankTable, row => mainRow.RankIDList.includes(row.RankID), ['Param', 'SkillAddLevelList']],
    [treeTable, row => row.AvatarID === id, ['ParamList', 'LevelUpSkillID', 'PointTriggerKey']],
    [promotionTable, row => row.AvatarID === id,
      ['AttackBase', 'AttackAdd', 'DefenceBase', 'DefenceAdd', 'HPBase', 'HPAdd', 'SpeedBase', 'CriticalChance', 'CriticalDamage', 'BaseAggro']],
  ];
  const parameterSources = selectRows.flatMap(([path, predicate, possibleFields]) => anchoredRows(path, predicate)
    .map(({ row, index }) => ({
      ...source(path, '/' + index), fields: possibleFields.filter(field => Object.hasOwn(row, field)),
    })));

  for (const [i, entry] of character.SkillList.entries()) {
    const at = '/SkillList/' + i;
    roots.push({ ...source(characterFile, at), role: 'skill-entry' });
    for (const field of ['EntryAbility', 'PrepareAbility']) {
      if (Object.hasOwn(entry, field)) link('ability', source(characterFile, pointer(at, field)), entry[field], field);
    }
  }
  function listLinks(values, at, relationship) {
    for (const [i, value] of (values ?? []).entries()) link('ability', source(characterFile, pointer(at, i)), value, relationship);
  }
  listLinks(character.AbilityList, '/AbilityList', 'character-member');
  for (const [i, group] of (character.SkillAbilityList ?? []).entries()) {
    listLinks(group.AbilityList, '/SkillAbilityList/' + i + '/AbilityList', 'skill-member');
  }
  for (const [tablePath, predicate, field] of [
    [rankTable, row => mainRow.RankIDList.includes(row.RankID), 'RankAbility'],
    [treeTable, row => row.AvatarID === id, 'AbilityName'],
  ]) {
    for (const { row, index } of anchoredRows(tablePath, predicate)) {
      if (literal(row[field])) link('ability', source(tablePath, '/' + index + '/' + field), row[field], field);
    }
  }

  // Keep global declarations in the index, but expand only resolved references.
  for (const [definitionKey, definition] of queue) {
    if (seen.has(definitionKey)) continue;
    seen.add(definitionKey);
    const { file, pointer: start, value, domain } = definition;
    const stack = [{ value, at: start }];
    while (stack.length) {
      const { value, at } = stack.pop();
      if (at !== start && declarationKeys.has(key(file, at))) continue;
      const role = at === start ? domain + '-definition' : shapeRole(value ?? {}, at);
      if (role && !nodeKeys.has(key(file, at))) {
        nodeKeys.add(key(file, at));
        const fields = objects(value) ? Object.keys(value).filter(field => field !== '$type') : undefined;
        signatures.push({
          ...source(file, at), definition: source(file, start), role,
          ...(typeof value?.$type === 'string' ? { type: value.$type } : {}),
          ...(fields === undefined ? {} : { fields }),
        });
      }
      if (value === null || typeof value !== 'object' || value instanceof SourceNumber) continue;
      for (const [targetDomain, field] of symbolFields(value)) {
        link(targetDomain, source(file, pointer(at, field)), value[field], field, definition);
      }
      for (const [field, child] of Object.entries(value).reverse()) {
        const childAt = pointer(at, field);
        if ((child !== null && typeof child === 'object') || shapeRole(child ?? {}, childAt)) {
          stack.push({ value: child, at: childAt });
        }
      }
    }
  }
  return {
    id, identity: source(avatarTable, '/' + main), roots, parameterSources,
    declarations: local.map(({ domain, file, pointer }) => ({ domain, file, pointer, reached: seen.has(key(file, pointer)) })),
    references: edges, nodes: signatures,
  };
}

console.log(JSON.stringify({
  revision,
  ...(archived ? { auditIndexRevision: archived.revision } : {}),
  model: 'literal reference candidates, read-only structural analysis',
  limits: [
    'Candidate tiers are research rules and do not establish game loader semantics.',
    'Only singleton candidates are traversed. Other configuration domains and unsupported fields may contribute references.',
    'Archived matches are separately verified by current JSON Pointer. They remain out-of-scope hints and are never traversed.',
    'The index retains JSON locations without task bodies, resolved numerical values, or executable IR.',
  ],
  avatars: requested.map(graph),
}, null, 2));
