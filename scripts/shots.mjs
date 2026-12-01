import { mkdirSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const out = process.env.SHOTS || '/tmp/ballast-shots';
mkdirSync(out, { recursive: true });
const base = process.env.BASE || 'http://127.0.0.1:4173/';
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const page = await browser.newPage();
await page.setViewport({ width: 412, height: 915, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const errors = [];
page.on('pageerror', e => errors.push('page: ' + e.message));
page.on('console', msg => { if (msg.type() === 'error') errors.push('console: ' + msg.text()); });
page.on('dialog', d => d.accept());

const shot = async name => {
  await page.evaluate(() => window.scrollTo(0, 0));
  await new Promise(r => setTimeout(r, 200));
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log('shot', name);
};
const clickText = async (text) => {
  const handle = await page.waitForSelector(`xpath/.//button[contains(normalize-space(.), "${text}")]`, { timeout: 8000 });
  await handle.click();
  await new Promise(r => setTimeout(r, 350));
};
const clickSel = async sel => {
  const handle = await page.waitForSelector(sel, { timeout: 8000 });
  await handle.click();
  await new Promise(r => setTimeout(r, 350));
};

process.on('unhandledRejection', async err => {
  console.error('FAIL', err);
  try { await page.screenshot({ path: `${out}/fail.png` }); } catch { /* ignore */ }
  console.log('url', page.url());
  console.log('errors', errors);
  process.exit(1);
});

await page.goto(base, { waitUntil: 'networkidle0' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0' });
await shot('01-onboarding');

const inputs = await page.$$('input');
await inputs[0].type('Caleb');
await inputs[1].type('185');
await inputs[3].type('50');
await clickText('Start training');
await page.evaluate(() => {
  const state = JSON.parse(localStorage.getItem('ballast.state'));
  const d = new Date();
  const iso = dt => new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const today = iso(d);
  const older = iso(new Date(d.getTime() - 6 * 86400000));
  state.log.push({
    id: 'ruck1', date: today, kind: 'offplan', title: 'Ruck', seconds: 2400, kcal: 410, xp: 55, distanceM: 4800,
    offplan: { type: 'Ruck', minutes: 40, effort: 'moderate', distanceM: 4800, ruck: 40, kcal: 410 },
  });
  state.log.push({
    id: 'lift1', date: older, kind: 'session', title: 'Squat + Pull', volume: 3200, kcal: 260, xp: 120, seconds: 2700,
    results: [{ exerciseId: 'bear_hug_squat', ladder: 'squat', repsDone: [8, 8, 8], rating: 'right' }],
    session: {
      kind: 'full', blocks: [], date: older, dayName: 'Squat + Pull', programId: 'hybrid', blockName: 'Base', week: 3,
      deload: false, readiness: 'normal', minutes: 45,
      items: [{ slot: 'primary', exerciseId: 'bear_hug_squat', name: 'Bear Hug Squat', ladder: 'squat', sets: 3, reps: [8, 8, 8], dose: 'reps', reasons: [], anchor: true, load: { bagId: 'a', bagName: 'Sandbag', weight: 50, handles: true } }],
      why: 'Earlier session.', reasons: [],
    },
  });
  localStorage.setItem('ballast.state', JSON.stringify(state));
});
await page.reload({ waitUntil: 'networkidle0' });
await new Promise(r => setTimeout(r, 500));
const later = await page.$('[data-testid="backup-later"]');
if (later) { await later.click(); await new Promise(r => setTimeout(r, 300)); }
await shot('02-train');

await clickSel('[data-testid="fab-add"]');
await shot('03-add-sheet');
await page.evaluate(() => document.querySelector('.backdrop')?.click());
await new Promise(r => setTimeout(r, 300));

await clickSel('.hero');
await shot('04-overview');
await clickSel('button[aria-label^="Options for"]');
await shot('05-exercise-menu');
await clickSel('.backdrop');
await new Promise(r => setTimeout(r, 200));

await clickSel('[data-testid="start-workout"]');
await shot('06-active');
await clickSel('[data-kind="main"]');
await shot('07-logging');
await clickText('Loads');
await shot('08-loads');
await clickSel('.backdrop');
await new Promise(r => setTimeout(r, 200));
await clickSel('[data-testid="log-set"]');
await shot('09-rest');
await clickSel('button[aria-label="Stop rest"]');
await page.goBack({ waitUntil: 'networkidle0' });
await shot('10-active-progress');

const face = await page.$('.face');
const box = await face.boundingBox();
await page.mouse.move(box.x + 30, box.y + box.height / 2);
await page.mouse.down();
await page.mouse.move(box.x + 180, box.y + box.height / 2, { steps: 10 });
await page.mouse.up();
await new Promise(r => setTimeout(r, 400));
if (page.url().includes('replace') || (await page.$('input.search, input[placeholder="Search moves"]'))) {
  await shot('11-replace');
  await page.goBack({ waitUntil: 'networkidle0' });
} else {
  console.log('swipe did not open replace, hash', page.url());
  await page.goBack({ waitUntil: 'networkidle0' });
  await clickSel('button[aria-label^="Options for"]');
  await clickText('Replace exercise');
  await shot('11-replace');
  await page.goBack({ waitUntil: 'networkidle0' });
  await clickSel('[data-testid="start-workout"]');
}

await clickSel('[data-testid="finish-workout"]');
await shot('12-unfinished');
await clickSel('.modal .primary');
await shot('13-save');
await clickSel('[data-testid="save-workout"]');
await shot('14-summary');
await clickText('Share');
await shot('15-share');

const jump = async hash => {
  await page.evaluate(h => { location.hash = h; }, hash);
  await new Promise(r => setTimeout(r, 400));
};
await jump('#progress');
await shot('16-progress');
await jump('#feed');
await shot('17-feed');
await jump('#library');
await shot('18-library');
await clickSel('button.item');
await shot('19-exercise');
await jump('#profile');
await shot('20-profile');
await clickText('Sandbags and kettlebells');
await shot('21-gear');
await jump('#cardio');
await shot('22-cardio');
await clickText('Intervals');
await new Promise(r => setTimeout(r, 1200));
await shot('23-hiit');

console.log('errors', errors);
await browser.close();
if (errors.some(e => /TypeError|ReferenceError|is not a function|Cannot read/.test(e))) process.exit(1);
