import { readFile } from 'node:fs/promises';
import { checkHubManifest } from './hubManifestShape.mjs';

const manifestPath = process.argv[2] ?? new URL('../game-hub-manifest.json', import.meta.url);
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const { findings } = checkHubManifest(manifest, { labCandidate: true });

console.log(`Hub manifest report (${findings.length} findings)`);
for (const { code, field, detail } of findings) {
  console.log(`${code}${field ? ` [${field}]` : ''}: ${detail}`);
}
