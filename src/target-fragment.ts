import {
  AdapterError, expectArray, expectString, SourceAdapter, type ConversionDomain, type ConversionResult, type SourceNode,
} from './adapter.js';
import type { Target } from './model.js';
import { validTarget } from './target-validation.js';

interface TargetDomains { readonly target: Target }

export function targetFragmentDomain(bindings: Readonly<Record<string, Target>>): ConversionDomain<TargetDomains, Target> {
  return {
    validate: validTarget,
    converters: {
      'RPG.GameCore.TargetAlias': {
        fields: { required: ['Alias'] },
        method: { kind: 'normalized', reason: 'Use the supplied project binding for the literal alias' },
        convert: ctx => {
          const alias = ctx.field('Alias');
          const name = expectString(alias);
          const entry = Object.getOwnPropertyDescriptor(bindings, name);
          if (entry && !Object.hasOwn(entry, 'value')) {
            throw new AdapterError({ code: 'invalid-output', source: alias.source, message: 'Target alias binding must be a data property' });
          }
          const binding: unknown = entry?.value;
          if (binding === undefined) {
            throw new AdapterError({ code: 'missing-symbol', source: alias.source, message: 'Target alias has no explicit binding' });
          }
          if (!validTarget(binding)) {
            throw new AdapterError({ code: 'invalid-output', source: alias.source, message: 'Target alias binding is invalid Battle IR' });
          }
          return structuredClone(binding);
        },
      },
      'RPG.GameCore.TargetConcat': {
        fields: { required: ['Targets'] },
        method: { kind: 'inferred', reason: 'Project semantics combine ordered candidates and deduplicate entity IDs' },
        convert: ctx => ({
          kind: 'union',
          from: expectArray(ctx.field('Targets')).map(child => {
            const result = ctx.convert('target', child);
            if (result.status === 'converted') return result.value;
            throw new AdapterError({ code: 'invalid-output', source: child.source, message: 'A target child cannot be ignored' });
          }),
        }),
      },
    },
  };
}

/** Bounded target-shape adapter. Alias meaning is supplied explicitly by the consumer. */
export function compileTargetFragment(
  node: SourceNode, bindings: Readonly<Record<string, Target>>,
): ConversionResult<Target> {
  const adapter = new SourceAdapter<TargetDomains>({ target: targetFragmentDomain(bindings) });
  return adapter.convert('target', node);
}
