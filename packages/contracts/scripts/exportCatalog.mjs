import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROVIDER_CATALOG, NODE_DEFINITIONS, listProviderNodeTypes } from '../index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outPath = path.resolve(__dirname, '../integrations/catalogSnapshot.json');

const snapshot = {
  generatedAt: new Date().toISOString(),
  providers: PROVIDER_CATALOG.map((p) => ({
    provider: p.provider,
    name: p.name,
    category: p.category,
    authType: p.authType,
    isDatabase: Boolean(p.isDatabase),
    isAIProvider: Boolean(p.isAIProvider),
    actions: listProviderNodeTypes(p.provider),
    triggers: p.triggers || [],
    restrictions: p.freeTier?.restrictions || [],
  })),
  nodes: NODE_DEFINITIONS.map((n) => ({
    type: n.type,
    displayName: n.displayName,
    description: n.description,
    category: n.category,
    provider: n.provider || null,
    riskCategory: n.riskCategory,
    requiredFields: n.configSchema?.required || [],
    configSchema: n.configSchema || { type: 'object', properties: {} },
  })),
};

fs.writeFileSync(outPath, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
console.log(`Exported ${snapshot.providers.length} providers and ${snapshot.nodes.length} nodes to ${outPath}`);
