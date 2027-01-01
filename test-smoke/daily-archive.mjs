
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { loadCore } from '../test/load-core.js';
import { solve } from '../tools/sortSolver.mjs';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const core = loadCore(html);
const evidence = new URL('./evidence/archive/', import.meta.url);
const clock = new Date('2027-01-01T12:00:00Z');
const day = '2026-12-31';
const official = {
  'rokumon-sort:daily-history:v1': JSON.stringify({ v: 1, days: [
    { dayId: day, cleared: true, moves: 19, par: 19 },
    { dayId: '2026-12-30', cleared: false, moves: 1, par: 18 }
  ] }),
  'rokumon-sort-daily-v1': JSON.stringify({ v: 1, date: day, active: false, sound: false, bestMoves: 19 })
};
const practiceKey = 'rokumon-sort:daily-practice:v1';
const rack = core.generateDailyRack(day, solve);
const browser = await chromium.launch();
await mkdir(evidence, { recursive: true });

try {
  for (const phone of [false, true]) {
    const viewport = phone ? { width: 390, height: 844 } : { width: 1280, height: 800 };
    const mode = phone ? 'phone' : 'desktop';
    const context = await browser.newContext({
      viewport, hasTouch: phone, isMobile: phone, reducedMotion: 'reduce', timezoneId: 'Pacific/Kiritimati',
      ...(phone ? { recordVideo: { dir: new URL('.', evidence).pathname.replace(/^\/([A-Z]:)/i, '$1'), size: viewport } } : {})
    });
    try {
      await context.route('**/*', route => {
        const path = new URL(route.request().url()).pathname;
        if (path === '/index.html') return route.fulfill({ contentType: 'text/html', body: html });
        if (path === '/seed') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
        return route.abort();
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.clock.setFixedTime(clock);
      await page.goto('http://sort.test/seed');
      await page.evaluate(values => {
        for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
      }, official);
      const base = 'http://sort.test/index.html?daily=1&share=1&streak=1';
      await page.goto(base);
      assert.equal(await page.getByRole('button', { name: 'Past racks' }).count(), 0);
      await page.goto(base + '&archive=1');
      const archive = page.getByRole('button', { name: 'Past racks' });
      await (phone ? archive.tap() : archive.click());
      const rows = page.locator('[data-act=practice]');
      assert.equal(await rows.count(), 7);
      assert.match(await rows.nth(0).innerText(), /2026-12-31.*cleared.*official 19.*on par/i);
      assert.match(await rows.nth(1).innerText(), /2026-12-30.*attempted/i);
      assert.match(await rows.nth(6).innerText(), /2026-12-25.*missed/i);
      const video = page.video();
      await page.screenshot({ path: new URL(mode + '-past-racks.png', evidence).pathname.replace(/^\/([A-Z]:)/i, '$1') });
      await (phone ? rows.first().tap() : rows.first().click());
      await page.locator('.rs-vial').first().waitFor();
      for (const [i, move] of rack.solution.entries()) {
        for (const index of [move.from, move.to]) {
          if (phone) await page.locator('.rs-vial').nth(index).tap();
          else await page.keyboard.press(String((index + 1) % 10));
        }
        await page.locator('[data-moves]').filter({ hasText: new RegExp('^' + (i + 1) + '$') }).waitFor();
      }
      await page.getByRole('heading', { name: 'Practice rack sealed' }).waitFor();
      assert.equal(await page.locator('[data-daily-share], [data-daily-streak]').count(), 0);
      const saved = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
      for (const [key, value] of Object.entries(official)) assert.equal(saved[key], value);
      assert.deepEqual(JSON.parse(saved[practiceKey]), [{ dayId: day, moves: rack.par, par: rack.par }]);
      assert.deepEqual(errors, []);
      await page.screenshot({ path: new URL(mode + '-practice-clear.png', evidence).pathname.replace(/^\/([A-Z]:)/i, '$1') });
      await context.close();
      if (video) {
        await video.saveAs(new URL('phone-practice.webm', evidence).pathname.replace(/^\/([A-Z]:)/i, '$1'));
        await video.delete();
      }
      console.log(mode + ': seven UTC days, solved practice, official storage unchanged');
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
