// Browser checks for the default-off Daily Rack share line (?daily=1&share=1)
// and streak summary (?daily=1&streak=1). Serves index.html from disk on a
// fake origin, so nothing leaves the machine.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { loadCore } from '../test/load-core.js';
import { solve } from '../tools/sortSolver.mjs';

const origin = 'http://sort.test';
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const core = loadCore(html);
const day = '2026-12-30';
const rack = core.generateDailyRack(day, solve);
const legacyKeys = [core.SAVE_KEY, core.SESSION_KEY, core.SAVE_KEY + '-ramp', core.SESSION_KEY + '-ramp'];
const legacy = Object.fromEntries(legacyKeys.map((name, i) => [name, JSON.stringify({ fixture: i })]));
const evidence = process.env.SORT_SMOKE_EVIDENCE;
if (evidence) await mkdir(evidence, { recursive: true });
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks += 1; };

const browser = await chromium.launch();
async function open(query, size) {
  const context = await browser.newContext({ viewport: size, isMobile: size.width < 500, hasTouch: size.width < 500, reducedMotion: 'reduce' });
  const foreign = [];
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin && url.pathname === '/index.html') return route.fulfill({ contentType: 'text/html', body: html });
    if (url.origin === origin && url.pathname === '/seed.html') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
    foreign.push(url.href);
    return route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.clock.setFixedTime(new Date(day + 'T12:00:00Z'));
  await page.goto(origin + '/seed.html');
  await page.evaluate((old) => { for (const [k, v] of Object.entries(old)) localStorage.setItem(k, v); }, legacy);
  await page.goto(origin + '/index.html' + query);
  return { page, context, errors, foreign };
}

async function clearRack(page) {
  await page.getByRole('button', { name: 'Daily Rack', exact: true }).click();
  await page.locator('.rs-vial').first().waitFor();
  for (const [i, mv] of rack.solution.entries()) {
    await page.keyboard.press(String((mv.from + 1) % 10));
    await page.keyboard.press(String((mv.to + 1) % 10));
    await page.locator('[data-moves]').filter({ hasText: new RegExp('^' + (i + 1) + '$') }).waitFor();
  }
  await page.getByRole('heading', { name: 'Daily Rack sealed' }).waitFor();
}

const saves = (page) => page.evaluate((keys) => Object.fromEntries(keys.map((k) => [k, localStorage.getItem(k)])), legacyKeys);
const allStorage = (page) => page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));

try {
  const phone = { width: 390, height: 844 };
  const small = { width: 320, height: 568 };

  // Flag off: ?daily=1 only, and share/streak without daily, render nothing extra.
  let baseline = null;
  for (const query of ['?daily=1', '?share=1&streak=1', '?share=1']) {
    const { page, context, errors, foreign } = await open(query, phone);
    if (query === '?daily=1') {
      await clearRack(page);
      ok(await page.locator('[data-daily-share]').count() === 0, 'no share line with ?daily=1');
      ok(await page.locator('[data-daily-streak]').count() === 0, 'no streak with ?daily=1');
      ok(!(await page.locator('body').innerText()).includes('Rokumon Sort Daily'), 'no share text anywhere with ?daily=1');
      baseline = await allStorage(page);
    } else {
      ok(await page.getByRole('button', { name: 'Daily Rack', exact: true }).count() === 0, 'Daily Rack hidden without ?daily=1: ' + query);
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(foreign, []);
    await context.close();
  }

  // Share on.
  for (const [label, size] of [['phone-390', phone], ['phone-320', small], ['desktop', { width: 1280, height: 800 }]]) {
    const { page, context, errors, foreign } = await open('?daily=1&share=1', size);
    await page.getByRole('button', { name: 'Daily Rack', exact: true }).waitFor();
    ok(await page.locator('[data-daily-share]').count() === 0, label + ': no share line before the clear');
    await clearRack(page);
    const line = page.locator('[data-daily-share]');
    ok(await line.count() === 1, label + ': one share line after the clear');
    const moves = rack.solution.length;
    const expected = 'Rokumon Sort Daily ' + day + ': cleared in ' + moves + ' moves (par ' + rack.par + ').' + (moves === rack.par ? ' Perfect.' : '');
    ok((await line.innerText()).trim() === expected, label + ': share text is ' + expected);
    ok(await line.evaluate((el) => getComputedStyle(el).userSelect) === 'text', label + ': share line is selectable');
    ok(await page.locator('[data-daily-streak]').count() === 0, label + ': streak stays hidden without &streak=1');
    ok(await line.evaluate((el) => el.getBoundingClientRect().right <= window.innerWidth && el.scrollWidth <= el.clientWidth + 1), label + ': share line fits the width');
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), label + ': no horizontal scroll');
    if (evidence) {
      await line.scrollIntoViewIfNeeded();
      await page.screenshot({ path: join(evidence, label + '-share-on.png') });
    }
    await page.reload();
    await page.getByRole('heading', { name: 'Daily Rack sealed' }).waitFor();
    ok(await page.locator('[data-daily-share]').count() === 1, label + ': share line survives reload of a cleared rack');
    assert.deepEqual(await saves(page), legacy, label + ': campaign, Night Pour and ramp saves byte-identical');
    assert.deepEqual(errors, []);
    assert.deepEqual(foreign, []);
    console.log(label + ': share line shown after clear with &share=1: ' + expected);
    await context.close();
  }

  // Share on: storage identical to flag off after the same clear.
  {
    const { page, context } = await open('?daily=1&share=1', phone);
    await clearRack(page);
    ok(await allStorage(page) === baseline, 'share flag writes nothing beyond what ?daily=1 writes');
    if (evidence) {
      await context.close();
      const off = await open('?daily=1', phone);
      await clearRack(off.page);
      await off.page.screenshot({ path: join(evidence, 'phone-390-share-off.png') });
      await off.context.close();
    } else await context.close();
  }

  // Streak on.
  {
    const { page, context, errors, foreign } = await open('?daily=1&streak=1', phone);
    await clearRack(page);
    const s = page.locator('[data-daily-streak]');
    ok(await s.count() === 1, 'streak summary shown with &streak=1');
    ok(await page.locator('[data-daily-share]').count() === 0, 'share line stays hidden without &share=1');
    const text = (await s.innerText()).trim();
    ok(text === 'Daily Rack current streak: 1 · best streak 1 · days on par ' + (rack.solution.length <= rack.par ? 1 : 0) + ' · 1 of 1 days cleared', 'streak text: ' + text);
    const withHistory = await page.evaluate(() => {
      const data = Object.fromEntries(Object.entries(localStorage).sort());
      const history = data['rokumon-sort:daily-history:v1'];
      delete data['rokumon-sort:daily-history:v1'];
      return { rest: JSON.stringify(Object.entries(data).sort()), history };
    });
    ok(withHistory.rest === baseline, 'streak flag changes no other saved data');
    assert.deepEqual(JSON.parse(withHistory.history), { v: 1, days: [{ dayId: day, cleared: true, moves: rack.solution.length, par: rack.par }] });
    if (evidence) await page.screenshot({ path: join(evidence, 'phone-390-streak-on.png') });
    assert.deepEqual(errors, []);
    assert.deepEqual(foreign, []);
    console.log('phone-390: streak summary shown with &streak=1: ' + text);
    await context.close();
  }

  // Both on.
  {
    const { page, context } = await open('?daily=1&share=1&streak=1', phone);
    await clearRack(page);
    ok(await page.locator('[data-daily-share]').count() === 1 && await page.locator('[data-daily-streak]').count() === 1, 'both lines with both flags');
    if (evidence) await page.screenshot({ path: join(evidence, 'phone-390-share-and-streak.png') });
    await context.close();
  }
  console.log('daily share/streak: ' + checks + ' checks passed');
} finally {
  await browser.close();
}
