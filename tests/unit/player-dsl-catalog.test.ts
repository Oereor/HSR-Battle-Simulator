import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { compileRules } from '../../src/battle/dsl/rules.js';
import { characterDefinitions } from '../../src/battle/profiles/character-definitions.js';
import { resolveCharacter } from '../../src/battle/profiles/player-catalog.js';
import { neutralProfile } from '../../src/battle/profiles/elation.js';
import poems from '../../src/battle/profiles/rules/poems.json' with { type: 'json' };
import elation from '../../src/battle/profiles/rules/elation.json' with { type: 'json' };
import base from '../../src/battle/data/player-skills.json' with { type: 'json' };
import extended from '../../src/battle/data/player-phase-six-four.json' with { type: 'json' };

const forms = { ...base.forms, ...extended.forms } as Record<string, {
  id: string; skills: { point?: string }[]; servant?: { skills: { point?: string }[] };
}>;
const folder = new URL('../../src/battle/profiles/rules/', import.meta.url);
const gifts = ['castorice', 'cyrene', 'evernight', 'hyacine', 'cerydra', 'phainon', 'dan-heng-permansor-terrae'];
const performers = ['silver-wolf-lv999', 'sparxie', 'pearl', 'aeon-aha'];

it('binds each supported form and associated unit to its sole character declaration', () => {
  const covered: string[] = [];
  for (const file of readdirSync(folder).filter(name => name.endsWith('.json'))) {
    const source = JSON.parse(readFileSync(new URL(file, folder), 'utf8'));
    if (!source.entries.character) continue;
    const library = gifts.includes(source.id) ? poems : performers.includes(source.id) ? elation : undefined;
    const rules = compileRules(source, library);
    for (const variant of source.id === 'remembrance-trailblazer' ? [8007, 8008] : [undefined]) {
      const { avatarId, form } = rules.run<{ avatarId: number; form: number }>('character', variant);
      const key = avatarId + '/' + form;
      covered.push(key);
      const definition = characterDefinitions.find(d => d.avatarId === avatarId && d.form === form)!;
      expect(definition.maxSupportedEidolon).toBe(6);
      const entry = forms[key]!;
      const points = new Set([...entry.skills, ...entry.servant?.skills ?? []].flatMap(s => s.point ? [s.point] : []));
      const build = resolveCharacter({ key: entry.id, avatarId, form, level: 80, promotion: 6, eidolon: 0,
        exRankIds: [], relics: [], traces: [...points].map(pointId => ({ pointId, rawLevel: 1 })) }, 6);
      if (!build.ok) throw new Error(JSON.stringify(build.diagnostics));
      const { player, servant } = build.value;
      const units = definition.profiles(player, servant, 6);
      expect(units.map(u => u.id)).toContain(player.id);
      for (const unit of units) expect(unit.inputKey, key + '/' + unit.id).toBe(rules.bind(player, servant, 6));
    }
  }
  expect(covered.sort()).toEqual(Object.keys(forms).sort());
  expect(covered).toEqual(characterDefinitions.map(d => d.avatarId + '/' + d.form).sort());
});

it('binds the neutral host independently of the playable performer', () => {
  const members = [{ actor: 'performer', skill: 'elation', priority: 1 }];
  const host = neutralProfile(members);
  expect(host.inputKey).toBe(compileRules(elation).bind(members));
  expect(host.inputKey).not.toBe(neutralProfile([{ ...members[0]!, last: true }]).inputKey);
});
