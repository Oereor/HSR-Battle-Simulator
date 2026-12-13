// The production extractor now checks pinned sources and reports differing paths directly.
import assert from 'node:assert/strict';
assert(process.argv.includes('--check'));
await import('../extract-wave-one.mjs');
