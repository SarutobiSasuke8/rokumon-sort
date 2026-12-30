const { test } = require('node:test');
const assert = require('node:assert/strict');
let checkHubManifest, summariseManifestChecks;
require('node:test').before(async () => {
  ({ checkHubManifest, summariseManifestChecks } = await import('../tools/hubManifestShape.mjs'));
});

function manifest(over = {}) {
  return {
    slug: 'rokumon-sort', title: 'Rokumon Sort', description: 'Sort tokens into the Rokumon catalogue.',
    status: 'prototype', visibility: 'unlisted', version: '0.1.0',
    runtime: { kind: 'iframe', entry: '/games/rokumon-sort/index.html' },
    bridge: { version: 1, capabilities: ['score'], events: [{ name: 'score:update', properties: { score: 'number' } }] },
    ...over,
  };
}

const pairs = (result) => result.findings.map((f) => [f.code, f.field]);

test('valid hub-schema lab manifest passes', () => {
  const result = checkHubManifest(manifest(), { labCandidate: true, emittedEvents: ['score:update'] });
  assert.equal(result.ok, true);
  assert.deepEqual(result.findings, []);
});

test('missing status and visibility are flagged', () => {
  const body = manifest();
  delete body.status;
  delete body.visibility;
  const result = checkHubManifest(body);
  assert.equal(result.ok, false);
  assert.deepEqual(pairs(result), [['missing-field', 'status'], ['missing-field', 'visibility']]);
});

test('legacy game-repo shape is flagged', () => {
  const result = checkHubManifest({ id: 'rokumon-sort', category: 'puzzle', entry: 'src/main.js', title: 'Rokumon Sort' });
  assert.equal(result.ok, false);
  assert.ok(result.findings.some((f) => f.code === 'legacy-manifest-shape'));
});

test('object-shaped bridge.events is flagged', () => {
  const body = manifest();
  body.bridge = { ...body.bridge, events: { 'score:update': { score: 'number' } } };
  const result = checkHubManifest(body);
  assert.deepEqual(pairs(result), [['legacy-events-shape', 'bridge.events']]);
});

test('undeclared and unused events are flagged', () => {
  const body = manifest();
  body.bridge = { ...body.bridge, events: [{ name: 'score:update' }, { name: 'run:complete' }] };
  const result = checkHubManifest(body, { emittedEvents: ['score:update', 'life:lost'] });
  assert.equal(result.ok, false);
  assert.ok(result.findings.some((f) => f.code === 'undeclared-event' && f.detail.includes('life:lost')));
  assert.ok(result.findings.some((f) => f.code === 'unused-event' && f.detail.includes('run:complete')));
  assert.equal(result.findings.some((f) => f.detail.includes('score:update')), false);
});

test('released is flagged when labCandidate is true', () => {
  const released = manifest({ status: 'released' });
  const flagged = checkHubManifest(released, { labCandidate: true });
  assert.deepEqual(pairs(flagged), [['lab-status-mismatch', 'status']]);
  assert.equal(checkHubManifest(released).ok, true);
  assert.equal(checkHubManifest(manifest(), { labCandidate: true }).ok, true);
});

test('null and non-object input does not throw', () => {
  for (const input of [null, undefined, 1, 'manifest', [], true]) {
    const result = checkHubManifest(input);
    assert.equal(result.ok, false);
    assert.deepEqual(pairs(result), [['invalid-manifest', '']]);
  }
  assert.equal(checkHubManifest(manifest(), null).ok, true);
});

test('summary counts by code', () => {
  const broken = checkHubManifest(null);
  const legacy = checkHubManifest({ id: 'old', entry: 'index.html', category: 'puzzle' });
  const ok = checkHubManifest(manifest());
  const summary = summariseManifestChecks([
    { slug: 'none', result: broken }, { slug: 'old', result: legacy }, { slug: 'ok', result: ok },
  ]);
  assert.equal(summary.checked, 3);
  assert.equal(summary.ok, 1);
  assert.equal(summary.withFindings, 2);
  assert.equal(summary.byCode['invalid-manifest'], 1);
  assert.equal(summary.byCode['legacy-manifest-shape'], 1);
  assert.equal(summary.byCode['missing-field'], 10);
  assert.deepEqual(summariseManifestChecks(null), { checked: 0, ok: 0, withFindings: 0, byCode: {} });
});

test('bridge.version is the numeric hub protocol version 1', () => {
  assert.equal(checkHubManifest(manifest({ bridge: { version: 1, capabilities: [], events: [] } })).ok, true);
  for (const version of ['1', '', 0, 2, 1.5, null, true, NaN, {}, []]) {
    assert.deepEqual(pairs(checkHubManifest(manifest({ bridge: { version, capabilities: [] } }))), [['invalid-field', 'bridge.version']]);
  }
  assert.deepEqual(pairs(checkHubManifest(manifest({ bridge: { capabilities: [] } }))), [['missing-field', 'bridge.version']]);
});

test('visibility matches the hub schema, including private previews', () => {
  for (const visibility of ['public', 'unlisted', 'private']) {
    assert.equal(checkHubManifest(manifest({ visibility })).ok, true);
  }
  assert.deepEqual(pairs(checkHubManifest(manifest({ visibility: 'hidden' }))), [['invalid-visibility', 'visibility']]);
});

test('the current Rokumon Sort manifest has no findings', () => {
  const current = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'game-hub-manifest.json'), 'utf8'));
  assert.deepEqual(checkHubManifest(current, { labCandidate: true }), { ok: true, findings: [] });
});
