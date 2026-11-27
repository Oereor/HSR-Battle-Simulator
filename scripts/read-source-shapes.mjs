import { execFileSync } from 'node:child_process';
import { basename, resolve } from 'node:path';

// Read-only structural inventory. Outputs locations, counts and field names.
const root = resolve(process.argv[2] ?? '../TurnBasedGameData');
const read = file => JSON.parse(execFileSync('git', ['-C', root, 'show', revision + ':' + file],
  { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }));
const table = name => read('ExcelOutput/' + name + '.json');
const revision = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const skills = table('AvatarSkillConfig');
const ranks = table('AvatarRankConfig');
const talents = table('AvatarSkillTreeConfig');
const growth = table('AvatarPromotionConfig');

const index = table('AvatarConfig').flatMap((row, i) => {
  if (![8002, 1001, 1002].includes(row.AvatarID)) return [];
  const source = read(row.JsonPath);
  const behavior = 'Config/ConfigAbility/Avatar/' + basename(row.JsonPath).replace('_Config.json', '_Ability.json');
  return [{
    id: row.AvatarID, identity: { file: 'ExcelOutput/AvatarConfig.json', pointer: '/' + i },
    characterConfig: row.JsonPath, skillEntries: source.SkillList.length,
    entryReferences: source.SkillList.filter(entry => Object.hasOwn(entry, 'EntryAbility')).length,
    skillLevelRows: skills.filter(skill => row.SkillList.includes(skill.SkillID)).length,
    rankRows: ranks.filter(rank => row.RankIDList.includes(rank.RankID)).length,
    treeRows: talents.filter(node => node.AvatarID === row.AvatarID).length,
    promotionRows: growth.filter(node => node.AvatarID === row.AvatarID).length,
    behaviorSource: behavior, definitionSections: Object.keys(read(behavior)).sort(),
  }];
});

const extra = ['Avatar_Asta_00_Ability.json', 'Avatar_Himeko_00_Ability.json']
  .map(file => 'Config/ConfigAbility/Avatar/' + file);
const encode = key => key.replaceAll('~', '~0').replaceAll('/', '~1');
function shapes(file) {
  const stack = [{ value: read(file), pointer: '' }];
  const seen = new Map();
  while (stack.length) {
    const { value, pointer } = stack.pop();
    if (value === null || typeof value !== 'object') continue;
    if (typeof value.$type === 'string') {
      const fields = Object.keys(value).filter(key => key !== '$type').sort();
      const key = JSON.stringify([value.$type, fields]);
      if (!seen.has(key)) seen.set(key, { file, pointer, type: value.$type, fields });
    }
    for (const [key, child] of Object.entries(value)) {
      if (child !== null && typeof child === 'object') stack.push({ value: child, pointer: pointer + '/' + encode(key) });
    }
  }
  return seen;
}

const [first, second] = extra.map(shapes);
const sharedShapes = [...first.entries()].flatMap(([key, from]) => {
  const to = second.get(key);
  return to ? [{ from, to }] : [];
});
console.log(JSON.stringify({ revision, index, crossSourceShapeCount: sharedShapes.length,
  crossSourceExamples: sharedShapes.filter(item => item.from.fields.length > 1).slice(0, 6) }, null, 2));
