// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { expect, it } from 'vitest';
import { BattleRuntime, battleScenarios, createScenarioDefinition } from '../../src/index.js';
import { effectIcon, elementIcon, pathIcon, portrait, skillIcon } from '../../src/app/art.js';
import Art from '../../src/app/Art.svelte';

it('resolves each registered avatar, path, element and player command offline', () => {
  const portraits = new Set<string>();
  for (const scenario of battleScenarios) {
    const definition = createScenarioDefinition(scenario.id);
    for (const unit of new BattleRuntime(definition).snapshot().entities) {
      const { avatarId, profile, path, element } = unit.definition;
      if (!avatarId) continue;
      expect(portrait(unit)).toContain('/art/icon/character/' + avatarId);
      portraits.add(portrait(unit)!);
      expect(pathIcon(path!)).toContain('/art/icon/path/');
      expect(elementIcon(element!)).toContain('/art/icon/element/');
      for (const skill of definition.profiles.find(row => row.id === profile)!.skills) {
        expect(skillIcon(unit, skill.id), profile + '/' + skill.id).toContain('/art/icon/skill/');
      }
    }
  }
  expect(portraits.size).toBe(18);
});

it('uses template and profile IDs across generations, phases and enhanced skills', () => {
  const { entities } = new BattleRuntime(createScenarioDefinition('break-moc')).snapshot();
  const firefly = entities.find(row => row.definition.profile === 'firefly')!;
  expect(skillIcon(firefly, 'enhancedSkill')).toBe(skillIcon(firefly, '1131009'));
  expect(skillIcon(firefly, 'enhancedSkill')).not.toBe(skillIcon(firefly, 'skill'));
  const enemy = entities.find(row => row.definition.team === 'enemy')!;
  const sting = { ...enemy, definition: { ...enemy.definition, profile: 'sting', id: 'sting:1' } };
  const next = { ...sting, phase: 2, definition: { ...sting.definition, slot: 5, id: 'sting:2', name: 'changed' } };
  expect(portrait(sting)).toContain('icons/Monster_8022010.webp');
  expect(portrait(next)).toBe(portrait(sting));
  expect(portrait(next, true)).toContain('figures/Monster_8022010.webp');
  const sprite = { ...enemy, definition: { ...enemy.definition, team: 'ally' as const, profile: 'netherwing' } };
  expect(portrait(sprite)).toContain('1407_memosprite_skill1');
  expect(skillIcon(sprite, 'skill')).toContain('1407_memosprite_skill2');
  expect(portrait({ ...enemy, definition: { ...enemy.definition, profile: 'unknown' } })).toBeUndefined();
});

it('uses supported attribute effects and handles image failure without a network retry loop', async () => {
  expect(effectIcon('SpriteOutput/BuffIcon/Inlevel/IconBuffSpeedUp.png')).toContain('IconSpeed');
  expect(effectIcon('missing', 'break_dmg')).toContain('IconBreakUp');
  expect(effectIcon('missing')).toBeUndefined();
  expect(effectIcon('__proto__', 'constructor')).toBeUndefined();
  const target = document.createElement('div');
  const component = mount(Art, { target, props: { src: '/broken.webp', fallback: '/icon.webp', alt: 'test', kind: 'buff' } });
  flushSync(() => target.querySelector('img')!.dispatchEvent(new Event('error')));
  expect(target.querySelector('img')?.getAttribute('src')).toBe('/icon.webp');
  flushSync(() => target.querySelector('img')!.dispatchEvent(new Event('error')));
  expect(target.querySelector('img')).toBeNull();
  expect(target.querySelector('svg')?.getAttribute('aria-label')).toBe('test');
  await unmount(component);
});
