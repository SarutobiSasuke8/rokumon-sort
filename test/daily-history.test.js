'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { readIndex } = require('./load-core.js');

const loaded = Promise.all([import('../tools/dailyHistory.mjs'), import('../tools/dailyStreak.mjs')]);

function memory(initial = {}) {
  const data = new Map(Object.entries(initial));
  const writes = [];
  return {
    data, writes,
    getItem(k) { return data.has(k) ? data.get(k) : null; },
    setItem(k, v) { writes.push(['set', k]); data.set(k, String(v)); },
    removeItem(k) { writes.push(['remove', k]); data.delete(k); },
    clear() { writes.push(['clear']); data.clear(); },
  };
}
const e = (dayId, cleared, moves, par = 10) => ({ dayId, cleared, moves, par });

async function setup(initial = {}, time = '2026-12-30T12:00:00Z', enabled = true) {
  const [h, streak] = await loaded;
  const storage = memory(initial);
  const clock = { time: Date.parse(time) };
  const history = h.createDailyHistory(() => storage, () => clock.time, enabled);
  const stored = () => JSON.parse(storage.data.get(h.DAILY_HISTORY_KEY));
  const seed = (days) => storage.data.set(h.DAILY_HISTORY_KEY, JSON.stringify({ v: 1, days }));
  return { ...h, ...streak, storage, clock, history, stored, seed };
}

test('the self-contained page inlines the same history module', () => {
  const tool = fs.readFileSync(path.join(__dirname, '../tools/dailyHistory.mjs'), 'utf8');
  const NL = String.fromCharCode(10);
  const inline = tool.replace(/^export (const|function) /gm, '$1 ').split(NL);
  inline.pop();
  const expected = inline.map((line) => line ? '  ' + line : '').join(NL) + NL;
  const m = readIndex().match(/  \/\* ---- Daily Rack history \(tools\/dailyHistory\.mjs\) ---- \*\/\n([\s\S]*?)  \/\* ---- end Daily Rack history ---- \*\//);
  assert.ok(m);
  assert.equal(m[1], expected);
});

test('upserts one entry per day and stores only result fields', async () => {
  const t = await setup();
  assert.equal(t.DAILY_HISTORY_KEY, 'rokumon-sort:daily-history:v1');
  assert.deepEqual(t.history.read(), []);
  assert.equal(t.history.record({ ...e('2026-12-30', false, 4), tubes: [[1, 2]], solution: [1] }), true);
  t.history.record(e('2026-12-29', true, 9));
  t.history.record(e('2026-12-30', true, 12));
  assert.deepEqual(t.stored(), { v: 1, days: [e('2026-12-29', true, 9), e('2026-12-30', true, 12)] });
  const writes = t.storage.writes.length;
  t.history.record(e('2026-12-30', true, 12));
  assert.equal(t.storage.writes.length, writes, 'unchanged result does not rewrite storage');
});

test('keeps the best result: cleared first, then fewer moves', async () => {
  const t = await setup();
  const day = '2026-12-30';
  const steps = [
    [e(day, false, 5), e(day, false, 5)],
    [e(day, false, 8), e(day, false, 5)],
    [e(day, false, 3), e(day, false, 3)],
    [e(day, true, 20), e(day, true, 20)],
    [e(day, true, 14), e(day, true, 14)],
    [e(day, true, 18), e(day, true, 14)],
    [e(day, false, 0), e(day, true, 14)],
    [e(day, true, 10), e(day, true, 10)],
  ];
  for (const [input, expected] of steps) {
    t.history.record(input);
    assert.deepEqual(t.history.read(), [expected]);
  }
  t.seed([e(day, true, 12), e(day, false, 1), e(day, true, 11, null)]);
  assert.deepEqual(t.history.read(), [e(day, true, 11)]);
});

test('keeps only the 400 most recent days', async () => {
  const t = await setup();
  const day = (offset) => new Date(Date.UTC(2026, 11, 30) - offset * 86400000).toISOString().slice(0, 10);
  const days = Array.from({ length: 400 }, (_, i) => e(day(i + 1), true, 10));
  t.seed(days);
  t.history.record(e('2026-12-30', true, 9));
  const saved = t.stored().days;
  assert.equal(saved.length, 400);
  assert.equal(saved[0].dayId, day(399));
  assert.equal(saved[399].dayId, '2026-12-30');
  assert.equal(saved.some((entry) => entry.dayId === day(400)), false);
  t.history.record(e(day(500), true, 1));
  assert.deepEqual(t.stored().days, saved, 'an entry older than the retained days is not kept');
  t.seed(Array.from({ length: 450 }, (_, i) => e(day(i), true, 10)));
  assert.equal(t.history.read().length, 400);
});

test('corrupt or foreign JSON starts fresh without touching other saves', async () => {
  const others = {
    'rokumon-sort-v1': '{ "version": 1, "endlessBest": 4 }',
    'rokumon-sort-session-v1': '{"v":1,"kind":"endless"}',
    'rokumon-sort-v1-ramp': '{"version":1}',
    'rokumon-sort-session-v1-ramp': '{"v":1,"kind":"endless","stage":2}',
    'rokumon-sort-daily-v1': '{"v":1,"date":"2026-12-30"}',
  };
  const bad = [
    '', '{broken', 'null', '42', '"text"', '[]', 'true',
    JSON.stringify({ v: 2, days: [e('2026-12-29', true, 5)] }),
    JSON.stringify({ version: 1, unlocked: 3 }),
    JSON.stringify([e('2026-12-29', true, 5)]),
    JSON.stringify({ v: 1, days: { '2026-12-29': true } }),
  ];
  for (const raw of bad) {
    const t = await setup({ ...others, 'rokumon-sort:daily-history:v1': raw });
    assert.deepEqual(t.history.read(), [], raw);
    assert.deepEqual(t.storage.writes, [], 'reading never writes');
    assert.equal(t.history.record(e('2026-12-30', true, 10)), true);
    assert.deepEqual(t.stored(), { v: 1, days: [e('2026-12-30', true, 10)] });
    for (const [key, value] of Object.entries(others)) assert.equal(t.storage.data.get(key), value, key);
    assert.deepEqual(t.storage.writes, [['set', t.DAILY_HISTORY_KEY]]);
  }
});

test('drops invalid entries and ignores invalid results', async () => {
  const t = await setup();
  const good = e('2026-12-29', true, 10);
  t.seed([null, 3, 'x', [], good, e('2026-02-30', true, 1), e('bad', true, 1),
    e('2026-12-28', 'yes', 1), e('2026-12-27', true, -1), e('2026-12-26', true, 1.5),
    e('2026-12-25', true, 3, 0)]);
  assert.deepEqual(t.history.read(), [good]);
  assert.equal(t.history.record(e('2026-12-30', true, -2)), false);
  assert.equal(t.history.record(null), false);
  assert.deepEqual(t.storage.writes, []);
});

test('ignores future dates and never writes a future result', async () => {
  const t = await setup();
  assert.equal(t.history.record(e('2026-12-31', true, 10)), false);
  assert.equal(t.storage.data.has(t.DAILY_HISTORY_KEY), false);
  const past = e('2026-12-29', true, 11);
  t.seed([past, e('2026-12-31', true, 5), e('2030-01-01', true, 5)]);
  assert.deepEqual(t.history.read(), [past]);
  assert.equal(t.history.record(e('2026-12-31', true, 1)), false);
  assert.deepEqual(t.storage.writes, []);
  t.history.record(e('2026-12-30', true, 10));
  assert.deepEqual(t.stored().days, [past, e('2026-12-30', true, 10)]);
  assert.equal(t.summariseStreak(t.history.read(), '2026-12-30').currentStreak, 2);
});

test('splits days at midnight UTC across a year boundary', async () => {
  const t = await setup({}, '2026-12-31T23:59:59.999Z', true);
  assert.equal(t.history.record(e('2027-01-01', true, 10)), false);
  assert.equal(t.history.record(e('2026-12-31', false, 1)), true);
  assert.equal(t.history.record(e('2026-12-31', true, 10)), true);
  t.clock.time = Date.parse('2027-01-01T00:00:00.000Z');
  assert.equal(t.history.record(e('2027-01-01', true, 9)), true);
  assert.equal(t.history.record(e('2027-01-02', true, 9)), false);
  assert.deepEqual(t.history.read().map((entry) => entry.dayId), ['2026-12-31', '2027-01-01']);
  const summary = t.summariseStreak(t.history.read(), '2027-01-01');
  assert.equal(summary.currentStreak, 2);
  assert.equal(summary.bestStreak, 2);
  assert.equal(summary.parDays, 2);
});

test('disabled history neither reads nor writes storage', async () => {
  const [h] = await loaded;
  let access = 0;
  const history = h.createDailyHistory(() => { access += 1; throw new Error('storage accessed'); }, () => Date.now(), false);
  assert.deepEqual(history.read(), []);
  assert.equal(history.record(e('2026-12-30', true, 10)), false);
  assert.equal(access, 0);
});

test('blocked or full storage does not throw', async () => {
  const [h] = await loaded;
  const blocked = h.createDailyHistory(() => { throw new Error('blocked'); }, () => Date.parse('2026-12-30T00:00:00Z'), true);
  assert.deepEqual(blocked.read(), []);
  assert.equal(blocked.record(e('2026-12-30', true, 10)), false);
  const t = await setup();
  t.storage.setItem = () => { throw new Error('quota'); };
  assert.equal(t.history.record(e('2026-12-30', true, 10)), false);
});
