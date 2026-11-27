import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AdapterError, compileAttackFragment, compileModifierTaskFragment, compilePostfixFragment, compilePredicateFragment, compilePropertyReadFragment, compileTemplateArguments,
  compileVariableWriteFragment, expectArray, expectNumber, expectObject, SourceDocument,
} from '../dist/src/index.js';

const root = resolve(process.argv[2] ?? '../TurnBasedGameData');
const ids = process.argv[3] ?? '8002,1001,1002';
const report = JSON.parse(execFileSync(process.execPath, [
  fileURLToPath(new URL('./trace-source-references.mjs', import.meta.url)), root, ids,
], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }));

const documents = new Map();
function document(file) {
  if (!documents.has(file)) {
    const json = execFileSync('git', ['-C', root, 'show', report.revision + ':' + file], {
      encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
    });
    documents.set(file, SourceDocument.parse(file, report.revision, json, {
      numberMode: 'retain-lexemes', maxBytes: 32 * 1024 * 1024, maxNodes: 2_000_000,
    }));
  }
  return documents.get(file);
}

function postfixCoverage({ file, pointer }, options) {
  const doc = document(file);
  const node = doc.at(pointer);
  try {
    // The converter reports opcode/shape errors before missing parameters.
    const compiled = compilePostfixFragment(node, new Map(), options);
    return { source: node.source, status: 'candidate', dynamicSlots: 0,
      operations: compiled.instructions.map(i => i.operation) };
  } catch (error) {
    if (!(error instanceof AdapterError)) throw error;
    if (error.diagnostic.code !== 'missing-parameter') {
      return { source: node.source, status: 'unsupported', diagnostic: error.diagnostic };
    }
    const hashes = expectArray(doc.at(pointer + '/DynamicHashes')).map(expectNumber);
    // Supply symbolic names with no numeric combat values to check IR compilation only.
    const bindings = new Map(hashes.map((hash, index) => [hash, 'input' + index]));
    const compiled = compilePostfixFragment(node, bindings, options);
    return { source: node.source, status: 'candidate', dynamicSlots: bindings.size,
      operations: compiled.instructions.map(i => i.operation), missingRuntimeBinding: error.diagnostic };
  }
}

function comparePostfixCoverage(node) {
  const baseline = postfixCoverage(node);
  const error = baseline.diagnostic;
  if (error?.code !== 'unsupported-opcode') return baseline;
  const input = document(node.file).at(node.pointer);
  const opcode = Buffer.from(input.value.OpCodes, 'base64')[error.byteOffset];
  if (opcode !== 0x05 && opcode !== 0x0e) return baseline;
  const withCandidateDivision = opcode === 0x05 ? postfixCoverage(node, { division: 'candidate' }) : undefined;
  return { ...baseline, ...(withCandidateDivision && { withCandidateDivision }),
    withCandidateArithmetic: withCandidateDivision?.status === 'candidate' ? withCandidateDivision
      : postfixCoverage(node, { division: 'candidate', negation: 'candidate' }) };
}

const modifierTypes = new Set(['RPG.GameCore.AddModifier', 'RPG.GameCore.RemoveSelfModifier']);

function collectAliases(target, bindings) {
  if (target?.$type === 'RPG.GameCore.TargetAlias' && typeof target.Alias === 'string') {
    bindings[target.Alias] = { kind: 'selected' };
  }
  if (target?.$type === 'RPG.GameCore.TargetConcat' && Array.isArray(target.Targets)) {
    for (const child of target.Targets) collectAliases(child, bindings);
  }
}

function modifierCoverage({ file, pointer, type }) {
  const node = document(file).at(pointer);
  const name = node.value.ModifierName?.Value;
  // Placeholders exercise only the converter shape and produce no executable actor configuration.
  const modifiers = typeof name === 'string' ? { [name]: '::probe::marker' } : {};
  const targetAliases = Object.create(null);
  collectAliases(node.value.TargetType, targetAliases);
  try {
    const converted = compileModifierTaskFragment(node, { modifiers, targetAliases });
    if (converted.status !== 'converted') throw new Error('Modifier fragment converter ignored a task');
    return { source: node.source, type, status: 'candidate',
      context: converted.value.type === 'addModifier' ? 'explicit modifier and target bindings' : 'active modifier instance' };
  } catch (error) {
    if (!(error instanceof AdapterError)) throw error;
    return { source: node.source, type, status: 'unsupported', diagnostic: error.diagnostic };
  }
}

const probedProperties = new Map([['Attack', 'attack'], ['Defence', 'defense'], ['MaxHP', 'maxHp'], ['MaxStance', 'maxToughness']]);

function propertyReadCoverage({ file, pointer }) {
  const node = document(file).at(pointer);
  const { Value: property, DynamicKey: key, ReadTargetType: rawTarget } = node.value;
  const targetAliases = Object.create(null);
  collectAliases(rawTarget, targetAliases);
  try {
    const converted = compilePropertyReadFragment(node, { properties: probedProperties, targetAliases,
      variables: new Map([[key, { type: 'declare', scope: 'execution', name: 'probeVariable' }]]),
    });
    if (converted.status !== 'converted') throw new Error('Property fragment converter ignored a task');
    return { source: node.source, property, status: 'candidate', projection: probedProperties.get(property),
      context: 'explicit property, target and destination bindings' };
  } catch (error) {
    if (!(error instanceof AdapterError)) throw error;
    return { source: node.source, property, status: 'unsupported', diagnostic: error.diagnostic };
  }
}

const variableTypes = new Set(['RPG.GameCore.DefineDynamicValue', 'RPG.GameCore.SetDynamicValue']);
const projectScopes = new Map([['ContextAbility', 'execution'], ['ContextTaskTemplate', 'template'], ['ContextModifier', 'modifier']]);

function variableWriteCoverage({ file, pointer, type }) {
  const node = document(file).at(pointer);
  const { DynamicKey, TargetType, ContextScope, ResetValue, Value } = node.value;
  const key = typeof DynamicKey === 'string' ? DynamicKey : DynamicKey?.Value;
  const targetAliases = Object.create(null);
  collectAliases(TargetType, targetAliases);
  const scope = ContextScope === undefined ? 'execution' : projectScopes.get(ContextScope);
  const variables = new Map();
  if (typeof key === 'string' && scope) {
    variables.set(key, { scope, name: 'probeVariable', ...(ContextScope && { sourceScope: ContextScope }) });
  }
  const hashes = (ResetValue ?? Value)?.PostfixExpr?.DynamicHashes;
  const parameters = new Map(Array.isArray(hashes) ? hashes.map((hash, index) => [hash, 'input' + index]) : []);
  const source = { source: node.source, type, ...(ContextScope === undefined ? {} : { sourceScope: ContextScope }) };
  try {
    const result = compileVariableWriteFragment(node, { policy: 'projectVariable', variables, parameters, targetAliases,
      postfix: { division: 'candidate', negation: 'candidate' } });
    if (result.status !== 'converted') throw new Error('Variable write converter ignored a task');
    return { ...source, status: 'candidate', context: 'placeholder project scope, target and parameter bindings' };
  } catch (error) {
    if (!(error instanceof AdapterError)) throw error;
    return { ...source, status: 'unsupported', diagnostic: error.diagnostic };
  }
}

function variablePredicateCoverage({ file, pointer }) {
  const node = document(file).at(pointer);
  const { CompareType, CompareValue, ContextScope, DynamicKey, TargetType } = node.value;
  const key = typeof DynamicKey === 'string' ? DynamicKey : DynamicKey?.Value;
  const targetAliases = Object.create(null);
  collectAliases(TargetType, targetAliases);
  const scope = ContextScope === undefined ? 'execution' : ContextScope === 'TargetEntity' ? 'entity' : projectScopes.get(ContextScope);
  const variables = new Map(typeof key === 'string' && scope
    ? [[key, { scope, name: 'probeVariable', ...(ContextScope && scope !== 'entity' && { sourceScope: ContextScope }) }]] : []);
  const hashes = CompareValue?.PostfixExpr?.DynamicHashes;
  const parameters = new Map(Array.isArray(hashes) ? hashes.map((hash, index) => [hash, 'input' + index]) : []);
  const source = { source: node.source, operator: CompareType, ...(ContextScope && { sourceScope: ContextScope }) };
  try {
    const result = compilePredicateFragment(node, { policy: 'projectVariable', entityVariables: true, variables, parameters, targetAliases,
      postfix: { division: 'candidate', negation: 'candidate' } });
    if (result.status !== 'converted') throw new Error('Variable predicate converter ignored a condition');
    return { ...source, status: 'candidate', context: 'placeholder project scope, target and parameter bindings' };
  } catch (error) {
    if (!(error instanceof AdapterError)) throw error;
    return { ...source, status: 'unsupported', diagnostic: error.diagnostic };
  }
}

function attackCoverage({ file, pointer }) {
  const node = document(file).at(pointer);
  const property = node.value.AttackProperty;
  const { FormulaType, FinalFormulaType } = property ?? {};
  const targetAliases = Object.create(null);
  collectAliases(node.value.TargetType, targetAliases);
  collectAliases(node.value.OverrideAttacker, targetAliases);
  const elements = new Map();
  const categories = new Map();
  const parameters = new Map();
  if (typeof property?.DamageType?.DamageType === 'string') elements.set(property.DamageType.DamageType, 'probe-element');
  if (typeof property?.AttackType === 'string') categories.set(property.AttackType, 'probe-category');
  for (const scalar of [property?.DamagePercentage, property?.StanceValue]) {
    const hashes = scalar?.PostfixExpr?.DynamicHashes;
    if (Array.isArray(hashes)) for (const hash of hashes) parameters.set(hash, 'input' + parameters.size);
  }
  const source = { source: node.source, ...(FormulaType && { formula: FormulaType }), ...(FinalFormulaType && { finalFormula: FinalFormulaType }) };
  try {
    const result = compileAttackFragment(node, { policy: 'projectAttack', stance: 'projectToughness', elements, categories, parameters, targetAliases });
    if (result.status !== 'converted') throw new Error('Attack fragment converter ignored a task');
    return { ...source, status: 'candidate', context: 'explicit project attack, category and parameter placeholders' };
  } catch (error) {
    if (!(error instanceof AdapterError)) throw error;
    return { ...source, status: 'unsupported', diagnostic: error.diagnostic };
  }
}

function scalarArguments(doc, call) {
  if (!Object.hasOwn(call.value, 'DynamicValues')) return { names: [] };
  const node = doc.at(call.source.pointer + '/DynamicValues');
  let names = [];
  try {
    names = Object.keys(expectObject(node));
    const { records } = compileTemplateArguments(node, new Map(names.map(name => [name, name])));
    return { names, status: 'candidate', records };
  } catch (error) {
    if (!(error instanceof AdapterError)) throw error;
    return { names, status: error.diagnostic.code === 'missing-parameter' ? 'requires-caller-binding' : 'unsupported',
      diagnostic: error.diagnostic };
  }
}

// Candidate text hash checked by the historical local audit, used only to describe matching source slots.
function candidateHash(name) {
  let even = 5381;
  let odd = 5381;
  for (let index = 0; index < name.length; index++) {
    if (index % 2 === 0) even = Math.imul(even, 33) ^ name.charCodeAt(index);
    else odd = Math.imul(odd, 33) ^ name.charCodeAt(index);
  }
  return (even + Math.imul(odd, 1566083941)) | 0;
}

function candidateReads(definition, names) {
  const hashes = new Map();
  for (const name of names) {
    if (!/^[\x20-\x7e]+$/.test(name)) continue;
    const hash = candidateHash(name);
    hashes.set(hash, [...(hashes.get(hash) ?? []), name]);
  }
  if (!hashes.size) return [];
  const matches = [];
  function visit(value, pointer) {
    if (value === null || typeof value !== 'object') return;
    const operands = value.PostfixExpr?.DynamicHashes;
    if (Array.isArray(operands)) {
      const candidates = [];
      operands.forEach((hash, index) => {
        const names = hashes.get(hash);
        if (names) candidates.push({ names, hash,
          source: { ...definition.source, pointer: pointer + '/PostfixExpr/DynamicHashes/' + index } });
      });
      if (candidates.length) {
        const postfix = document(definition.source.file).at(pointer + '/PostfixExpr');
        const bindings = new Map(operands.map((hash, index) => [hash, 'slot' + index]));
        try {
          const { instructions } = compilePostfixFragment(postfix, bindings);
          for (const candidate of candidates) {
            const loadOffsets = instructions.filter(instruction => instruction.operation === 'parameter'
              && instruction.source.pointer === candidate.source.pointer).map(instruction => instruction.byteOffset);
            matches.push({ ...candidate, loadOffsets });
          }
        } catch (error) {
          if (!(error instanceof AdapterError)) throw error;
          for (const candidate of candidates) matches.push({ ...candidate, diagnostic: error.diagnostic });
        }
      }
    }
    for (const [key, child] of Object.entries(value)) {
      visit(child, pointer + '/' + key.replaceAll('~', '~0').replaceAll('/', '~1'));
    }
  }
  visit(definition.value, definition.source.pointer);
  return matches;
}

function templateReferences(avatar) {
  return avatar.references.filter(ref => ref.domain === 'template').map(ref => {
    const doc = document(ref.from.file);
    const call = doc.at(ref.from.pointer.slice(0, -'/Name'.length));
    const { names, ...argumentsCoverage } = scalarArguments(doc, call);
    return {
      call: call.source, status: ref.status,
      suppliedFields: Object.keys(call.value).filter(key => key !== '$type' && key !== 'Name'),
      ...(argumentsCoverage.status && { scalarArguments: argumentsCoverage }),
      definitions: (ref.to ?? []).map(location => {
        const definition = document(location.file).at(location.pointer);
        const fields = Object.keys(definition.value).filter(key => key !== 'Name' && key !== 'TaskList');
        return { source: definition.source, fields, firstTaskType: definition.value.TaskList?.[0]?.$type ?? null,
          candidateArgumentReads: candidateReads(definition, names) };
      }),
    };
  });
}

function summarize(avatar) {
  const shapes = new Map();
  for (const { file, pointer, role, type, fields = [] } of avatar.nodes) {
    const sorted = [...fields].sort();
    const signature = JSON.stringify([role, type, sorted]);
    if (!shapes.has(signature)) shapes.set(signature, {
      role, ...(type === undefined ? {} : { type }), fields: sorted, occurrences: 0, sample: { file, pointer },
    });
    shapes.get(signature).occurrences++;
  }
  return {
    id: avatar.id, indexedShapes: [...shapes.values()],
    postfix: avatar.nodes.filter(n => n.role === 'expression-input').map(comparePostfixCoverage),
    modifierTasks: avatar.nodes.filter(n => modifierTypes.has(n.type)).map(modifierCoverage),
    propertyReads: avatar.nodes.filter(n => n.type === 'RPG.GameCore.SetDynamicValueByProperty').map(propertyReadCoverage),
    variableWrites: avatar.nodes.filter(n => variableTypes.has(n.type)).map(variableWriteCoverage),
    variablePredicates: avatar.nodes.filter(n => n.type === 'RPG.GameCore.ByCompareDynamicValue').map(variablePredicateCoverage),
    attacks: avatar.nodes.filter(n => n.type === 'RPG.GameCore.DamageByAttackProperty').map(attackCoverage),
    templateReferences: templateReferences(avatar),
  };
}

console.log(JSON.stringify({
  revision: report.revision,
  contract: 'Only current static candidate graph. Shape checks and template links imply no official runtime bindings.',
  avatars: report.avatars.map(summarize),
}, null, 2));
