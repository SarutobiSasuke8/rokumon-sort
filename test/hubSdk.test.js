'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readIndex } = require('./load-core.js');

test('hub SDK loads only inside a frame', () => {
  const html = readIndex();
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
