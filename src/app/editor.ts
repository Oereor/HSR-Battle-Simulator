import { ordinaryEnemyBaseDefense } from '../index.js';
import type { Adjustment, DamageRequest, ReferenceComponent } from '../index.js';
import { button, element, fieldset, numberField, rows, selectField, textField } from './controls.js';

function named(input: HTMLInputElement): { name?: string } {
  return input.value ? { name: input.value } : {};
}

function adjustments(title: string, singular: string, amount: string, percent = true) {
  return rows<Adjustment>(title, singular, value => {
    const row = element('div', undefined, 'term');
    const name = textField('名称（选填）');
    const field = numberField(amount, percent);
    name.input.value = value?.name ?? '';
    field.set(value?.value);
    row.append(name.element, field.element);
    return { element: row, read: () => ({ value: field.read(), ...named(name.input) }) };
  });
}

export function createEditor(reportError: (message: string) => void) {
  const form = element('form', undefined, 'editor');
  form.noValidate = true;
  form.setAttribute('aria-label', '伤害输入');

  const context = fieldset('伤害实例');
  const kind = selectField('伤害种类', [['skill', '普通技能伤害'], ['additional', '常规附加伤害'], ['dot', '非击破持续伤害']] as const);
  const level = numberField('攻击者等级');
  const toughness = selectField('本次结算的韧性状态', [
    ['unbroken', '具有韧性免伤 · 未击破'], ['broken', '已击破'], ['none', '无韧性免伤'],
  ] as const);
  context.append(kind.element, level.element, toughness.element);

  const base = fieldset('基础伤害');
  const baseMode = selectField('基础伤害模式', [['components', '参照分量与固定加算'], ['evaluated', '已求值表达式']] as const);
  const computed = element('div', undefined, 'fields');
  const expressionName = textField('表达式名称（选填）');
  const evaluated = numberField('已求值基础伤害');
  computed.append(expressionName.element, evaluated.element);
  const components = rows<ReferenceComponent>('有效属性参照', '参照分量', value => {
    const row = element('div', undefined, 'component');
    const name = textField('参照名称（选填）');
    const reference = numberField('有效参照值');
    const multiplier = numberField('基础倍率', true);
    const bonuses = adjustments('倍率加算', '倍率加算', '倍率加算');
    name.input.value = value?.name ?? '';
    reference.set(value?.referenceValue);
    multiplier.set(value?.baseMultiplier);
    bonuses.set(value?.multiplierBonuses);
    const fields = element('div', undefined, 'fields');
    fields.append(name.element, reference.element, multiplier.element);
    row.append(fields, bonuses.element);
    return {
      element: row,
      read: () => ({
        ...named(name.input), referenceValue: reference.read(),
        baseMultiplier: multiplier.read(), multiplierBonuses: bonuses.read(),
      }),
    };
  });
  const flatBase = adjustments('固定基础伤害', '固定加算', '固定伤害加算', false);
  function updateBaseMode() {
    const isEvaluated = baseMode.read() === 'evaluated';
    computed.hidden = !isEvaluated;
    components.element.hidden = isEvaluated;
    flatBase.element.hidden = isEvaluated;
  }
  baseMode.input.addEventListener('input', updateBaseMode);
  base.append(baseMode.element, computed, components.element, flatBase.element);

  const crit = fieldset('暴击');
  const criticalMode = selectField('暴击规则', [['normal', '普通暴击'], ['disabled', '禁止暴击'], ['special', '特殊暴击']] as const);
  const outcome = selectField('本次判定', [['hit', '暴击'], ['miss', '未暴击']] as const);
  const critDamage = numberField('暴击伤害', true);
  const critRate = numberField('暴击率（选填）', true);
  const critFields = element('div', undefined, 'fields');
  critFields.append(outcome.element, critDamage.element, critRate.element);
  const dotHint = element('p', '常规 DoT 使用独立暴击区，系数为 1。', 'hint');
  function updateCrit() {
    critFields.hidden = criticalMode.read() === 'disabled';
    dotHint.hidden = kind.read() !== 'dot';
  }
  criticalMode.input.addEventListener('input', updateCrit);
  kind.input.addEventListener('input', updateCrit);
  crit.append(criticalMode.element, critFields, dotHint);

  const original = adjustments('原伤害', '原伤害修正', '原伤害比例');
  const boosts = adjustments('增伤', '增伤效果', '增伤比例');
  const weaken = adjustments('虚弱 · 按施加顺序', '虚弱效果', '虚弱比例');
  weaken.element.insertBefore(element('p', '最下方的效果生效。', 'hint'), weaken.element.children[1] ?? null);
  const vulnerability = adjustments('易伤', '易伤效果', '易伤比例');
  const reductions = adjustments('独立免伤', '免伤效果', '免伤比例');

  const defense = fieldset('防御');
  const baseDefense = numberField('目标基础 DEF');
  const enemyLevel = numberField('普通敌人等级（选填）');
  const setDefense = button('填入基础 DEF', () => {
    try {
      baseDefense.set(ordinaryEnemyBaseDefense(enemyLevel.read()));
      baseDefense.element.dispatchEvent(new Event('input', { bubbles: true }));
    } catch (error) {
      reportError(error instanceof Error ? error.message : String(error));
    }
  }, 'subtle');
  const defenseFields = element('div', undefined, 'fields defense-fields');
  defenseFields.append(baseDefense.element);
  const helper = element('details', undefined, 'defense-helper');
  helper.append(element('summary', '按普通敌人等级填入 DEF'), enemyLevel.element, setDefense);
  const flatDef = adjustments('固定防御修正', '固定防御修正', '固定 DEF 修正', false);
  const defBoosts = adjustments('防御提高', '防御提高', '防御提高比例');
  const defReductions = adjustments('减防', '减防', '减防比例');
  const defIgnores = adjustments('无视防御', '无视防御', '无视防御比例');
  defense.append(defenseFields, helper, flatDef.element, defBoosts.element, defReductions.element, defIgnores.element);

  const resistance = fieldset('抗性');
  const baseRes = numberField('目标基础抗性', true);
  const resBoosts = adjustments('抗性提高', '抗性提高', '抗性提高比例');
  const resReductions = adjustments('抗性降低', '抗性降低', '抗性降低比例');
  const resPenetrations = adjustments('抗性穿透', '抗性穿透', '抗性穿透比例');
  resistance.append(baseRes.element, resBoosts.element, resReductions.element, resPenetrations.element);

  const submit = element('button', '计算伤害', 'primary');
  submit.type = 'submit';
  const actions = element('div', undefined, 'form-action');
  actions.append(submit);
  form.append(
    context, base, original.element, crit, boosts.element, weaken.element, defense, resistance,
    vulnerability.element, reductions.element, actions,
  );

  function readCritical(): DamageRequest['critical'] {
    const mode = criticalMode.read();
    if (mode === 'disabled') return { mode };
    const rate = critRate.readOptional();
    return {
      mode, didCrit: outcome.read() === 'hit', critDamage: critDamage.read(),
      ...(rate === undefined ? {} : { critRate: rate }),
    };
  }

  return {
    form,
    load(request: DamageRequest) {
      kind.set(request.kind);
      level.set(request.attackerLevel);
      toughness.set(request.toughness);
      baseMode.set(request.base.mode);
      if (request.base.mode === 'components') {
        components.set(request.base.components);
        flatBase.set(request.base.flat);
        evaluated.set(undefined);
        expressionName.input.value = '';
      } else {
        components.set();
        flatBase.set();
        expressionName.input.value = request.base.name ?? '';
        evaluated.set(request.base.value);
      }
      updateBaseMode();
      criticalMode.set(request.critical.mode);
      if (request.critical.mode === 'disabled') {
        outcome.set('miss');
        critDamage.set(undefined);
        critRate.set(undefined);
      } else {
        outcome.set(request.critical.didCrit ? 'hit' : 'miss');
        critDamage.set(request.critical.critDamage);
        critRate.set(request.critical.critRate);
      }
      updateCrit();
      original.set(request.original);
      boosts.set(request.boosts);
      weaken.set(request.effectiveWeaken === 0 ? [] : [{ value: request.effectiveWeaken }]);
      vulnerability.set(request.vulnerabilities);
      reductions.set(request.reductions);
      baseDefense.set(request.defense.base);
      enemyLevel.set(undefined);
      flatDef.set(request.defense.flat);
      defBoosts.set(request.defense.boosts);
      defReductions.set(request.defense.reductions);
      defIgnores.set(request.defense.ignores);
      baseRes.set(request.resistance.base);
      resBoosts.set(request.resistance.boosts);
      resReductions.set(request.resistance.reductions);
      resPenetrations.set(request.resistance.penetrations);
    },
    read(): DamageRequest {
      const mode = baseMode.read();
      const damageBase: DamageRequest['base'] = mode === 'components'
        ? { mode, components: components.read(), flat: flatBase.read() }
        : { mode, value: evaluated.read(), ...named(expressionName.input) };
      return {
        kind: kind.read(), base: damageBase, critical: readCritical(),
        attackerLevel: level.read(), toughness: toughness.read(),
        original: original.read(), boosts: boosts.read(), effectiveWeaken: weaken.read().at(-1)?.value ?? 0,
        vulnerabilities: vulnerability.read(), reductions: reductions.read(),
        defense: { base: baseDefense.read(), flat: flatDef.read(), boosts: defBoosts.read(), reductions: defReductions.read(), ignores: defIgnores.read() },
        resistance: { base: baseRes.read(), boosts: resBoosts.read(), reductions: resReductions.read(), penetrations: resPenetrations.read() },
      };
    },
  };
}
