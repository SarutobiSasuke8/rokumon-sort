'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');

test('Night Pour difficulty matches the pinned stage 1–30 sample', { timeout: 55_000 }, async () => {
  const { measureNightPour, readNightPourFixture } = await import('../tools/night-pour-difficulty.mjs');
  assert.deepEqual(measureNightPour(), readNightPourFixture());
});
