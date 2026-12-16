import { startVitest } from 'vitest/node';

process.env.HSR_EXPLORE = '1';
const run = await startVitest('test', ['tests/integration/properties.test.ts'], { watch: false });
await run.close();
