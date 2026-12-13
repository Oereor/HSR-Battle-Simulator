import ts from 'typescript';
import { readFileSync, readdirSync } from 'node:fs';
import { posix as path } from 'node:path';
const files = readdirSync('src',{recursive:true}).map(p=>p.replaceAll('\\','/')).filter(p=>p.endsWith('.ts')).sort();
const graph = new Map();
for (const file of files) {
  const ast = ts.createSourceFile(file,readFileSync('src/'+file,'utf8'),ts.ScriptTarget.Latest);
  const deps = new Set();
  for(const s of ast.statements) {
    if(!ts.isImportDeclaration(s) && !ts.isExportDeclaration(s)) continue;
    const from = s.moduleSpecifier?.text;
    if(!from?.startsWith('.')) continue;
    const target=path.join(path.dirname(file),from.replace(/\.js$/,'.ts'));
    const typeOnly = s.isTypeOnly || s.importClause?.isTypeOnly;
    console.log([file,typeOnly?'type':'value',target].join('\t'));
    if(!typeOnly && files.includes(target)) deps.add(target);
  }
  graph.set(file,deps);
}
const seen = new Set();
function walk(file,chain) {
  if(chain.includes(file)) throw new Error([...chain,file].join(' -> '));
  if(seen.has(file)) return;
  seen.add(file);
  for(const dep of graph.get(file)) walk(dep,[...chain,file]);
}
for(const f of files) walk(f,[]);
console.error(files.length,'modules, no static value cycles');
