import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempDisposableSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
export const parseTable = (contents) => JSON.parse(
  contents.toString('utf8'),
  (key, value, context) => typeof value === 'number' &&
    (key === 'Hash' || key === 'Value' || !Number.isSafeInteger(value)) ? context.source : value,
);
export const sha256 = (contents) => createHash('sha256').update(contents).digest('hex');
export const revision = (root) => execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

export async function archiveDatabase(database, simulatorRoot, pinned) {
  // Extract tracked source only. Generated artifacts are checked separately below.
  await mkdir(join(simulatorRoot, 'dist'), { recursive: true });
  const sources = mkdtempDisposableSync(join(simulatorRoot, 'dist/database-'));
  process.once('exit', () => sources.remove());
  const databaseRoot = sources.path;
  const archive = execFileSync('git', ['-C', database, 'archive', '--format=tar', pinned.databaseCommit,
    'api/_player', 'src/lib', 'scripts/data', 'package.json', 'upstream.lock.json'], { maxBuffer: 64 * 1024 * 1024 });
  execFileSync('tar', ['-xf', '-'], { cwd: databaseRoot, input: archive });
  // Node's type stripping loads the upstream pure TypeScript without building that repository.
  // Resolve only the sibling source's relative emitted-JS imports to their TS counterparts.
  const sourceRoots = [databaseRoot, simulatorRoot].map(
    (path) => pathToFileURL(path.replace(/[\\/]?$/, '/')).href,
  );
  const dependency = JSON.parse(await readFile(join(database, 'node_modules/lossless-json/package.json'), 'utf8'));
  assert.equal(dependency.version, pinned.losslessJson, 'node_modules/lossless-json/version');
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === 'lossless-json' && context.parentURL?.startsWith(sourceRoots[0])) {
        return nextResolve(specifier, { ...context, parentURL: pathToFileURL(join(database, 'package.json')).href });
      }
      try {
        return nextResolve(specifier, context);
      } catch (error) {
        if (error.code === 'ERR_MODULE_NOT_FOUND' && specifier.startsWith('.') &&
            specifier.endsWith('.js') && sourceRoots.some((root) => context.parentURL?.startsWith(root))) {
          return nextResolve(`${specifier.slice(0, -3)}.ts`, context);
        }
        throw error;
      }
    },
  });
  return databaseRoot;
}
