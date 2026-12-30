// Browser checks for opt-in multi-day Daily Rack history (?daily=1&streak=1).
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { loadCore } from '../test/load-core.js';
import { solve } from '../tools/sortSolver.mjs';

const origin = 'http://sort.test';
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const core = loadCore(html);
const KEY = 'rokumon-sort:daily-history:v1';
const DAILY = 'rokumon-sort-daily-v1';
const racks = new Map();
function rack(day) {
  if (!racks.has(day)) racks.set(day, core.generateDailyRack(day, solve));
  return racks.get(day);
}
const legacyKeys = [core.SAVE_KEY, core.SESSION_KEY, core.SAVE_KEY + '-ramp', core.SESSION_KEY + '-ramp'];
const legacy = Object.fromEntries(legacyKeys.map((name, i) => [name, JSON.stringify({ fixture: i }, null, 1)]));
const entry = (dayId, cleared, moves, par = 20) => ({ dayId, cleared, moves, par });
const historyValue = (days) => JSON.stringify({ v: 1, days });
const evidence = process.env.SORT_SMOKE_EVIDENCE;
if (evidence) await mkdir(evidence, { recursive: true });

const browser = await chromium.launch();
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks += 1; };
const same = (actual, expected, msg) => { assert.deepEqual(actual, expected, msg); checks += 1; };

async function open(query, seeded = {}, time = '2026-12-30T12:00:00Z') {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    reducedMotion: 'reduce', timezoneId: 'Pacific/Kiritimati',
  });
  const foreign = [];
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin && url.pathname === '/index.html') return route.fulfill({ contentType: 'text/html', body: html });
    if (url.origin === origin && url.pathname === '/seed.html') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
    foreign.push(url.href);
    return route.abort();
  });
  await context.addInitScript(() => {
    window.__historyAccess = [];
    for (const method of ['getItem', 'setItem', 'removeItem']) {
      const original = Storage.prototype[method];
      Storage.prototype[method] = function (key, ...args) {
        if (key === 'rokumon-sort:daily-history:v1') window.__historyAccess.push(method);
        return original.call(this, key, ...args);
      };
    }
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.clock.setFixedTime(new Date(time));
  await page.goto(origin + '/seed.html');
  await page.evaluate((data) => { for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v); }, { ...legacy, ...seeded });
  await page.goto(origin + '/index.html' + query);
  return { page, context, errors, foreign };
}

async function start(page) {
  await page.getByRole('button', { name: 'Daily Rack', exact: true }).click();
  await page.locator('.rs-vial').first().waitFor();
}
async function pour(page, mv, count) {
  await page.keyboard.press(String((mv.from + 1) % 10));
  await page.keyboard.press(String((mv.to + 1) % 10));
  await page.locator('[data-moves]').filter({ hasText: new RegExp('^' + count + '$') }).waitFor();
}
async function clear(page, day, from = 0) {
  const r = rack(day);
  for (let i = from; i < r.solution.length; i++) await pour(page, r.solution[i], i + 1);
  await page.getByRole('heading', { name: 'Daily Rack sealed' }).waitFor();
}
const storage = (page) => page.evaluate(() => Object.fromEntries(Object.entries(localStorage).sort()));
const history = async (page) => JSON.parse((await storage(page))[KEY]);
const streak = async (page) => (await page.locator('[data-daily-streak]').innerText()).trim();

async function finish(t, nonDaily = false) {
  const saved = await storage(t.page);
  for (const key of legacyKeys) {
    // The existing non-daily page removes an invalid in-progress session at startup.
    if (nonDaily && key === core.SESSION_KEY) continue;
    same(saved[key], legacy[key], key + ' stays byte-identical');
  }
  same(t.errors, [], 'no page errors');
  same(t.foreign, [], 'no external requests');
  await t.context.close();
}

try {
  const seededHistory = historyValue([
    entry('2026-12-20', true, 9),
    entry('2026-12-28', true, 22),
    entry('2026-12-29', true, 25),
    entry('2026-12-31', true, 5),
  ]);

  // Flag off, including invalid flag values and streak without daily.
  const offSnapshots = [];
  for (const query of ['?daily=1', '?daily=1&streak=0', '?daily=1&share=1', '?daily=1&streak=true']) {
    const t = await open(query);
    await start(t.page);
    await pour(t.page, rack('2026-12-30').solution[0], 1);
    await t.page.getByRole('button', { name: 'Restart', exact: true }).click();
    await clear(t.page, '2026-12-30');
    same(await t.page.locator('[data-daily-streak]').count(), 0, query + ': no streak panel');
    const saved = await storage(t.page);
    same(Object.keys(saved).sort(), [...legacyKeys, DAILY].sort(), query + ': no new storage');
    same(await t.page.evaluate(() => window.__historyAccess), [], query + ': history is not accessed');
    offSnapshots.push(saved);
    await finish(t);
  }
  for (const saved of offSnapshots.slice(1)) same(saved, offSnapshots[0], 'flag-off storage is identical');

  // Flag off preserves an existing history byte for byte.
  for (const query of ['?daily=1', '?streak=1', '?daily=1&streak=0']) {
    const raw = '{ existing corrupt history ';
    const t = await open(query, { [KEY]: raw });
    if (query.startsWith('?daily=1')) {
      await start(t.page);
      await clear(t.page, '2026-12-30');
      await t.page.reload();
      await t.page.getByRole('heading', { name: 'Daily Rack sealed' }).waitFor();
    } else {
      same(await t.page.getByRole('button', { name: 'Daily Rack', exact: true }).count(), 0, 'daily required');
    }
    same((await storage(t.page))[KEY], raw, query + ': existing history unchanged');
    same(await t.page.evaluate(() => window.__historyAccess), [], query + ': history not accessed');
    await finish(t, !query.startsWith('?daily=1'));
  }

  {
    const day = '2026-12-30';
    const r = rack(day);
    const t = await open('?daily=1&streak=1', { [KEY]: seededHistory }, day + 'T23:59:00Z');
    await start(t.page);
    same(await history(t.page), JSON.parse(seededHistory), 'opening a fresh rack does not record a result');
    await pour(t.page, r.solution[0], 1);
    same((await history(t.page)).days.at(-1), entry(day, false, 1, r.par), 'first move records an uncleared day');
    await t.page.getByRole('button', { name: 'Restart', exact: true }).click();
    await clear(t.page, day);
    const won = entry(day, true, r.solution.length, r.par);
    same((await history(t.page)).days, [
      entry('2026-12-20', true, 9),
      entry('2026-12-28', true, 22),
      entry('2026-12-29', true, 25),
      won,
    ], 'clear replaces the uncleared day and drops future entries');
    const parDays = 1 + (won.moves <= won.par ? 1 : 0); // 20 Dec was on par; 28 and 29 Dec were over par.
    ok((await streak(t.page)).includes('current streak: 3'), 'three consecutive cleared days: ' + await streak(t.page));
    same(await streak(t.page),
      'Daily Rack current streak: 3 · best streak 3 · days on par ' + parDays + ' · 4 of 4 days cleared',
      'panel shows current streak, best streak and days on par');
    ok(await t.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), '390px: no horizontal scroll');
    ok(await t.page.locator('[data-daily-streak]').evaluate((el) => {
      const box = el.getBoundingClientRect();
      return box.left >= 0 && box.right <= window.innerWidth;
    }), '390px: streak fits');
    same(await t.page.locator('[data-daily-share]').count(), 0, 'share remains independent');
    if (evidence) {
      await t.page.locator('[data-daily-streak]').scrollIntoViewIfNeeded();
      await t.page.screenshot({ path: join(evidence, 'phone-390-daily-history.png') });
    }

    await t.page.getByRole('button', { name: 'Pour again', exact: true }).click();
    await pour(t.page, r.solution[0], 1);
    same((await history(t.page)).days.at(-1), won, 'starting a replay keeps the clear');
    await t.page.getByRole('button', { name: 'Restart', exact: true }).click();
    await clear(t.page, day);
    same((await history(t.page)).days.at(-1), won, 'replay keeps one result for the day');
    await t.page.reload();
    await t.page.getByRole('heading', { name: 'Daily Rack sealed' }).waitFor();
    ok((await streak(t.page)).includes('current streak: 3'), 'streak survives reload');

    // Next UTC day: add a fourth consecutive clear.
    await t.page.clock.setFixedTime(new Date('2026-12-31T00:00:01Z'));
    await t.page.getByRole('button', { name: 'Back to title', exact: true }).click();
    await start(t.page);
    await clear(t.page, '2026-12-31');
    ok((await streak(t.page)).includes('current streak: 4 · best streak 4'), 'next UTC day extends the streak');
    same((await history(t.page)).days.map((d) => d.dayId), ['2026-12-20', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']);
    await finish(t);

    // Migrate the single result left by the previous Daily Rack version.
    {
      const old = JSON.stringify({ v: 1, date: '2026-12-29', sound: false, active: false, bestMoves: 8, progress: null });
      const m = await open('?daily=1&streak=1', { [DAILY]: old });
      await start(m.page);
      same((await history(m.page)).days, [entry('2026-12-29', true, 8, null)], 'previous single-day result is preserved');
      await clear(m.page, day);
      ok((await streak(m.page)).includes('current streak: 2'), 'migrated day counts toward the streak');
      await finish(m);
    }

    // A rack finished after midnight belongs to the day it started.
    {
      const m = await open('?daily=1&streak=1', {}, '2026-12-29T23:59:59Z');
      await start(m.page);
      await pour(m.page, rack('2026-12-29').solution[0], 1);
      await m.page.clock.setFixedTime(new Date('2026-12-30T00:00:00Z'));
      await clear(m.page, '2026-12-29', 1);
      same((await history(m.page)).days.map((d) => [d.dayId, d.cleared]), [['2026-12-29', true]], 'rollover keeps the original day');
      await finish(m);
    }

    for (const raw of ['{broken', '{"unlocked":4}']) {
      const m = await open('?daily=1&streak=1', { [KEY]: raw });
      await start(m.page);
      await clear(m.page, day);
      same((await history(m.page)).days, [won], 'corrupt or foreign history starts fresh');
      ok((await streak(m.page)).includes('current streak: 1'), 'clear panel still renders');
      await finish(m);
    }
  }
  console.log('daily history: ' + checks + ' checks passed');
} finally {
  await browser.close();
}
