// Audit existing CLI --auto replays, with no network or upstream checkout.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const dir = resolve(process.argv[2] ?? resolve(root, '.video-evidence/ui-before'));
const catalog = JSON.parse(readFileSync(resolve(root, 'src/app/catalog.generated.json'), 'utf8'));
const rows = new Map(Object.values(catalog.statuses).map(row => [row.id, row]));
function stats() {
  return { visible: new Set(), mapped: new Set(), template: new Set(), partial: new Set(), unmapped: new Set() };
}

const server = await createServer({ root, configFile: false, appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });
try {
  const { createScenarioDefinition, BattleRuntime, battleScenarios } = await server.ssrLoadModule('/src/index.ts');
  const { describeEffect } = await server.ssrLoadModule('/src/app/catalog.ts');
  const union = stats();
  const categories = new Set();
  for (const { id } of battleScenarios) {
    const replay = JSON.parse(readFileSync(resolve(dir, id + '.json'), 'utf8'));
    const battle = BattleRuntime.replay(createScenarioDefinition(id), replay);
    const counts = stats();
    for (const checkpoint of battle.inspectionCheckpoints()) {
      if (checkpoint.boundary !== 'input') continue;
      const snapshot = battle.checkpoint(checkpoint.id).snapshot;
      for (const { hp, departed, definition } of snapshot.entities) {
        if (!hp || departed) continue;
        for (const effect of battle.inspectEntity(definition.id, checkpoint.id).effects) {
          if (effect.visible === false) continue;
          const { effectKey, statusId, officialTemplate, description } = describeEffect(effect, snapshot, definition.id);
          assert.ok(effectKey && description && !/#\d+\[/.test(description), effect.id);
          const row = rows.get(statusId);
          if (row && row.type.toLowerCase() !== effect.kind) categories.add(effectKey + ' ' + row.type + '/' + effect.kind);
          for (const sample of [counts, union]) {
            sample.visible.add(effectKey);
            if (row) sample.mapped.add(effectKey);
            if (officialTemplate) sample.template.add(effectKey);
            else (row ? sample.partial : sample.unmapped).add(effectKey);
          }
        }
      }
    }
    console.log(id, Object.fromEntries(Object.entries(counts).map(([field, set]) => [field, set.size])));
  }
  console.log('union', Object.fromEntries(Object.entries(union).map(([field, set]) => [field, set.size])));
  console.log('unmapped', [...union.unmapped].sort().join(', '));
  console.log('partial', [...union.partial].sort().join(', '));
  console.log('category differences', [...categories].sort().join(', '));
} finally {
  await server.close();
}
