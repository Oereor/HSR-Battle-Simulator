import ts from 'typescript';
import { parse } from 'svelte/compiler';
import { readFileSync, readdirSync } from 'node:fs';
import { posix as path, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function imports(file, text) {
  const result = [];
  const roots = [];
  if (file.endsWith('.svelte')) {
    const component = parse(text, { modern: true });
    for (const script of [component.module, component.instance]) {
      if (script) roots.push(text.slice(script.content.start, script.content.end));
    }
  } else roots.push(text);
  for (const source of roots) {
    function visit(node) {
      const add = (specifier, kind) => result.push([specifier?.text ?? '<computed>', kind]);
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) && node.moduleSpecifier) {
        const clause = node.importClause;
        const bindings = clause?.namedBindings ?? node.exportClause;
        const names = bindings?.elements ?? [];
        const type = node.isTypeOnly || clause?.isTypeOnly;
        if (type || names.some(n => n.isTypeOnly)) add(node.moduleSpecifier, 'type');
        if (!type && (clause?.name || !names.length || names.some(n => !n.isTypeOnly)))
          add(node.moduleSpecifier, ts.isExportDeclaration(node) ? 'export' : 'value');
      } else if (ts.isImportTypeNode(node)) add(node.argument.literal, 'type');
      else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        add(ts.isStringLiteralLike(node.arguments[0]) ? node.arguments[0] : undefined, 'dynamic');
      }
      ts.forEachChild(node, visit);
    }
    visit(ts.createSourceFile(file + '.ts', source, ts.ScriptTarget.Latest));
  }
  return result;
}

function historicalBattle(file) {
  return /^battle\/(acceptance\/|scene\.ts$|progression\.ts$|profiles\/allies\.ts$|data\/(?:.*-moc|.*-skill-points|wave-one|castorice-75|progression)\.json$)/.test(file);
}

export function analyze(files, edges) {
  const violations = [];
  const graph = new Map(files.map(f => [f, new Set()]));
  const runtime = new Map(files.map(f => [f, new Set()]));
  for (const [from, kind, to] of edges) {
    const fail = why => violations.push(why + ': ' + from + ' → ' + to);
    if (from === 'app/main.ts' && to === '../examples/basic-damage.json') continue;
    if (/^(\.\.\/)*(tests|scripts|e2e|examples|scenarios|docs)\//.test(to)) fail('生产依赖研究或测试');
    if (!from.startsWith('app/') && /^(app\/|svelte($|\/))|\.(svelte|css|svg|png|webp)$/.test(to)) fail('Headless 依赖展示层');
    if (kind === 'type') continue;
    if (from.startsWith('battle/') && to === 'index.ts') fail('内部模块通过公共入口回引');
    if (from.startsWith('battle/') && !historicalBattle(from) && historicalBattle(to)) fail('通用战斗依赖历史适配器或夹具');
    if (from.startsWith('battle/profiles/allies/') && to.startsWith('battle/profiles/allies/') &&
        to !== 'battle/profiles/allies/poems.ts') fail('角色依赖其他角色实现');
    if (/^battle\/[^/]+\.ts$/.test(from) && !historicalBattle(from) && !['battle/composition.ts',
      'battle/assemble.ts', 'battle/stage-battle.ts', 'battle/enemy-registry.ts'].includes(from)
        && /^battle\/profiles\//.test(to)) fail('共享核心依赖 Profile');
    if (from.startsWith('battle/profiles/') && ['battle/state.ts','battle/runtime.ts'].includes(to))
      fail('Profile 绕过领域接口');
    if (/\/[^/]*equipment\.ts$/.test(from) && /\/allies[./]/.test(to)) fail('装备依赖角色');
    if (runtime.has(to)) runtime.get(from).add(to);
  }
  for (const [from,,to] of edges) if (graph.has(to)) graph.get(from).add(to);
  // Do not let a helper or re-export hide the dependency from its caller.
  const roots = ['battle/runtime.ts', 'battle/state.ts', 'battle/timeline.ts', 'battle/eligibility.ts'];
  for (const start of files) {
    const core = roots.includes(start);
    const equipment = /\/[^/]*equipment\.ts$/.test(start);
    const assembly = start === 'battle/assemble.ts';
    if (!core && !equipment && !assembly) continue;
    const seen = new Set([start]);
    const paths = [[start]];
    for (const chain of paths) {
      for (const next of runtime.get(chain.at(-1))) {
        if (seen.has(next)) continue;
        seen.add(next);
        const blocked = core ? historicalBattle(next) || /^battle\/(profiles\/|data\/)/.test(next)
          : assembly ? historicalBattle(next) : /^battle\/profiles\/allies[./]/.test(next);
        if (blocked && chain.length > 1) violations.push('间接跨层依赖: ' + [...chain, next].join(' → '));
        if (!blocked) paths.push([...chain, next]);
      }
    }
  }
  // Mutual reachability identifies each strongly connected component once.
  function cycles(map) {
    const closure = new Map();
    for (const file of files) {
      const reachable = new Set(map.get(file));
      for (const target of reachable) for (const dep of map.get(target)) reachable.add(dep);
      closure.set(file, reachable);
    }
    return files.map(f => files.filter(g => closure.get(f).has(g) && closure.get(g).has(f)))
      .filter((group, i) => group[0] === files[i]);
  }
  const valueCycles = cycles(runtime);
  for (const cycle of valueCycles) violations.push('运行时循环: ' + cycle.join(', '));
  const fan = files.map(file => ({ file, in: [...graph.values()].filter(s => s.has(file)).length, out: graph.get(file).size }));
  const top = key => fan.toSorted((a,b) => b[key] - a[key]).slice(0, 6);
  return { modules: files.length, edges: edges.length, valueCycles, cyclesIncludingTypes: cycles(graph),
    fanIn: top('in'), fanOut: top('out'), violations };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = readdirSync('src', { recursive: true }).map(p => p.replaceAll('\\','/'))
    .filter(p => /\.(ts|svelte|json|css|svg)$/.test(p)).sort();
  const edges = [];
  const config = ts.readConfigFile('tsconfig.json', ts.sys.readFile);
  const { options } = ts.parseJsonConfigFileContent(config.config, ts.sys, process.cwd());
  const aliases = Object.keys(options.paths ?? {}).map(key => key.replace(/\*.*$/, ''));
  const unresolved = [];
  for (const file of files.filter(f => /\.(ts|svelte)$/.test(f))) {
    for (const [spec, kind] of imports(file, readFileSync('src/' + file, 'utf8'))) {
      let target = spec;
      if (spec.startsWith('.') || aliases.some(prefix => spec.startsWith(prefix))) {
        const resolved = ts.resolveModuleName(spec, resolve('src', file), options, ts.sys).resolvedModule;
        target = resolved ? relative('src', resolved.resolvedFileName).replaceAll('\\','/')
          : path.join(path.dirname(file), spec);
        if (!files.includes(target) && !(file === 'app/main.ts' && target === '../examples/basic-damage.json'))
          unresolved.push([file, target]);
      }
      if (spec === '<computed>') unresolved.push([file, target]);
      edges.push([file, kind, target]);
    }
  }
  const report = analyze(files, edges);
  if (!process.argv.includes('--check')) for (const edge of edges) console.log(edge.join('\t'));
  console.error(JSON.stringify({ ...report, unresolved }, null, 2));
  if (process.argv.includes('--check') && (report.violations.length || unresolved.length)) process.exitCode = 1;
}
