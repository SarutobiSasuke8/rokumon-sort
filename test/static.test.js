'use strict';
// Guards the shipping rules: one self-contained file, only the hub's same-origin
// bridge SDK when framed, no third-party network access, no analytics,
// and a manifest that matches what the game actually emits.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadCore, readIndex } = require('./load-core.js');

const html = readIndex();
const root = path.join(__dirname, '..');

test('index.html loads nothing from anywhere', () => {
  assert.doesNotMatch(html, /<script[^>]+src=/i, 'no external scripts');
  assert.doesNotMatch(html, /<link[^>]+rel=["']?stylesheet/i, 'no external stylesheets');
  assert.doesNotMatch(html, /@import/i, 'no CSS imports');
  assert.doesNotMatch(html, /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|import\s*\(/, 'no network APIs');
  assert.doesNotMatch(html, /url\(\s*['"]?(https?:)?\/\//i, 'no remote CSS urls');
  const urls = html.match(/https?:\/\/[^\s"'<>)]+/g) || [];
  for (const u of urls) assert.equal(u, 'http://www.w3.org/2000/svg', `unexpected URL ${u}`);
  assert.doesNotMatch(html, /gtag|google-analytics|googletagmanager|plausible|segment\.|mixpanel|posthog/i, 'no analytics');
});

test('postMessage only targets the same origin', () => {
  const calls = html.match(/postMessage\([^)]*\)/g) || [];
  assert.ok(calls.length >= 1);
  for (const c of calls) assert.match(c, /window\.location\.origin/);
});

test('index.html has the expected inline scripts and loads the hub SDK only inside a frame', () => {
  const scripts = html.match(/<script\b[^>]*>/g) || [];
  assert.deepEqual(scripts, ['<script>', '<script id="rs-core">', '<script id="rs-ui">']);
  const loader = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const vm = require('node:vm');
  for (const framed of [false, true]) {
    const loaded = [];
    const window = {};
    window.parent = framed ? {} : window;
    const document = {
      createElement: (tag) => { assert.equal(tag, 'script'); return {}; },
      head: { appendChild: (script) => loaded.push(script.src) }
    };
    vm.runInNewContext(loader, { window, document });
    assert.deepEqual(loaded, framed ? ['/hub-bridge.js'] : []);
  }
});

test('manifest identity and event list match the game', () => {
  const m = JSON.parse(fs.readFileSync(path.join(root, 'game-hub-manifest.json'), 'utf8'));
  assert.equal(m.slug, 'rokumon-sort');
  assert.equal(m.title, 'Rokumon Sort');
  assert.equal(m.status, 'prototype');
  assert.equal(m.visibility, 'unlisted');
  assert.equal(m.publication.status, 'preview');
  assert.equal(m.releasedAt, null);
  assert.equal(m.media.cover, null);
  assert.equal(m.delivery.mode, 'embedded');
  assert.equal(m.delivery.release, m.version);
  assert.equal(m.runtime.entry, '/games/rokumon-sort/index.html');
  assert.deepEqual(m.players, { min: 1, max: 1 });
  assert.equal(m.bridge.enabled, true);
  assert.deepEqual(m.bridge.capabilities, ['score', 'event']);
  const C = loadCore();
  const names = m.bridge.events.map(({ name }) => name).sort();
  const emitted = [...html.matchAll(/hub\.event\('([^']+)'/g)].map((match) => match[1]);
  assert.deepEqual(names, [...new Set(emitted)].sort());
  assert.deepEqual(names, Object.keys(C.EVENTS).sort());
  for (const { name, properties } of m.bridge.events) {
    assert.deepEqual(properties, JSON.parse(JSON.stringify(C.EVENTS[name])), name);
  }
  const versionInGame = html.match(/GAME_VERSION = '([^']+)'/)[1];
  assert.equal(m.version, versionInGame, 'manifest version matches the game');
});

test('manifest declares gameplay confirmation, source bundle and local screenshots', () => {
  const m = JSON.parse(fs.readFileSync(path.join(root, 'game-hub-manifest.json'), 'utf8'));
  assert.deepEqual(m.bridge.events.filter((event) => event.confirmsPlay).map((event) => event.name), ['level-complete']);
  assert.equal(m.source.repo, 'https://github.com/SarutobiSasuke8/rokumon-sort');
  assert.deepEqual(m.source.bundleIncludes, ['index.html']);
  assert.equal(m.source.buildCommand, null);
  assert.ok(m.media.screenshots.length > 0);
  for (const screenshot of m.media.screenshots) {
    assert.match(screenshot, /^\/media\/rokumon-sort\/screenshot-\d+\.webp$/);
    assert.ok(fs.existsSync(path.join(root, 'media', path.basename(screenshot))), screenshot);
  }
});
