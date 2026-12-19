// Compatibility for both the original command and readLossless imports.
import { pathToFileURL } from 'node:url';
import { writeCatalog } from './data/ui-text.mjs';
export { readLossless } from './data/ui-text.mjs';

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  writeCatalog(process.argv[2]);
}
