import { expect, test, type Page } from '@playwright/test';

const WHEN = new Date('2026-12-01T15:00:00Z');

function profile() {
  return {
    units: 'lb', bodyweight: 185, bags: [{ id: 'a', name: 'Sandbag', weight: 50, handles: true, adjustable: false }],
    kettlebells: [], experience: 2, programId: 'hybrid', startDate: '2026-10-01', daysPerWeek: 4, sessionMinutes: 45,
    excluded: [], painAreas: [], unlockAdvanced: true, name: 'Caleb', notify: false,
    trainingDays: [0, 1, 3, 4], preferredTypes: ['strength', 'emom', 'run'], goal: 'general', variety: 'strict',
    restCompound: 120, restAccessory: 90,
  };
}

async function boot(page: Page) {
  await page.clock.install({ time: WHEN });
  await page.addInitScript(saved => {
    if (localStorage.getItem('ballast.profile')) return;
    localStorage.setItem('ballast.profile', JSON.stringify(saved));
    localStorage.setItem('ballast.state', JSON.stringify({ patterns: {}, paused: {}, weekSetAdj: 0, log: [], workouts: [], weightLog: [] }));
  }, profile());
  page.on('dialog', dialog => dialog.accept());
  await page.goto('/');
  const later = page.getByTestId('backup-later');
  if (await later.isVisible().catch(() => false)) await later.click();
  await expect(page.getByTestId('fab-add')).toBeVisible();
}

function clockSession(mode: string, formatId: string, minutes: number, extra: Record<string, number> = {}) {
  return {
    kind: 'wod', date: '2026-12-01', dayName: formatId, programId: 'hybrid', blockName: 'Clock', week: 1, deload: false,
    readiness: 'normal', minutes, items: [], why: `${formatId} is the piece today.`, reasons: [],
    blocks: [{
      id: 'fin', kind: 'finisher', title: 'WOD', formatId, formatName: formatId, summary: 'Go.', howTo: ['Go.'],
      clock: { mode, minutes, ...extra },
      exercises: [{ exerciseId: 'bear_hug_squat', name: 'Bear Hug Squat', sets: 1, reps: [10], dose: 'reps', cue: '' }],
    }],
  };
}

async function leaveWarmup(page: Page) {
  const elapsed = page.getByTestId('session-elapsed');
  const clock = page.getByTestId('clock');
  await expect(elapsed.or(clock).first()).toBeVisible();
  const next = page.getByTestId('start-part');
  if (await next.isVisible().catch(() => false)) await next.click();
}

async function openClock(page: Page, mode: string, formatId: string, minutes: number, extra: Record<string, number> = {}) {
  await page.evaluate(session => {
    const today = {
      session, plan: session, results: {}, extraExclude: [], readiness: 'normal', minutes: session.minutes,
      marks: {}, place: 'overview', origin: 'built',
    };
    localStorage.setItem('ballast.today', JSON.stringify(today));
    location.assign('/?clock=' + session.blocks[0].clock.mode + '#overview');
  }, clockSession(mode, formatId, minutes, extra));
  await page.getByTestId('start-workout').click();
  await leaveWarmup(page);
  await expect(page.getByTestId('clock')).toBeVisible();
}

test('the block clock keeps running while a move is open', async ({ page }) => {
  await openClock(page, 'fortime', 'fortime', 12);
  const before = await page.getByTestId('clock').innerText();
  await page.getByText('Bear Hug Squat').click();
  await expect(page.getByTestId('readonly-detail')).toBeVisible();
  await expect(page.getByTestId('clock')).toBeVisible();
  await page.clock.fastForward(4_000);
  await expect(page.getByTestId('clock')).not.toHaveText(before);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByTestId('clock')).not.toHaveText(before);
});

test('notes and the real elapsed time show on the summary', async ({ page }) => {
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('ballast.state') || '{"log":[]}');
    state.log = [...(state.log || []), { id: 'n1', date: '2026-12-01', kind: 'session', title: 'Legs', seconds: 257, note: 'Squat A: knees ok', session: { blocks: [{ id: 'a', exercises: [] }], items: [], dayName: 'Legs', minutes: 4 }, results: [] }];
    localStorage.setItem('ballast.state', JSON.stringify(state));
    location.assign('/?note=1#summary/n1');
  });
  await expect(page.getByTestId('summary-notes')).toHaveText('Squat A: knees ok');
  await expect(page.getByTestId('summary-time')).toHaveText('4:17');
});

test.beforeEach(async ({ page }) => {
  await boot(page);
});

test('profile offers Google sign-in while logged out', async ({ page }) => {
  await page.getByTestId('nav-profile').click();
  await expect(page.getByTestId('sign-in-google')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  await expect(page.getByTestId('sign-out')).toHaveCount(0);
  await expect(page.getByTestId('health-connect')).toHaveCount(0);
});

test('the header and tab bar clear a simulated status bar and gesture bar', async ({ page }) => {
  await page.evaluate(() => {
    const root = document.documentElement;
    root.style.setProperty('--safe-area-inset-top', '47px');
    root.style.setProperty('--safe-area-inset-bottom', '34px');
  });
  const headerTop = await page.locator('.top').first().evaluate(el => el.getBoundingClientRect().top);
  expect(headerTop).toBeGreaterThanOrEqual(47);
  const tabGap = await page.getByTestId('nav-train').evaluate(el => window.innerHeight - el.getBoundingClientRect().bottom);
  expect(tabGap).toBeGreaterThanOrEqual(34);
});

test('each train tile opens a preview, and only Start begins it', async ({ page }) => {
  const tiles = page.locator('[data-testid^="day-"]:not([data-testid^="day-menu-"]):not([data-rest="1"])');
  const count = await tiles.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    await page.goto('/#train');
    await tiles.nth(i).click();
    await expect(page.getByTestId('start-workout')).toBeVisible();
    const before = await page.evaluate(() => JSON.parse(localStorage.getItem('ballast.today') || 'null'));
    expect(before?.startedAt ?? null).toBeNull();
    const runBefore = await page.evaluate(() => localStorage.getItem('ballast.run'));
    expect(runBefore).toBeNull();
    await page.getByTestId('start-workout').click();
    await expect(page.getByTestId('finish-workout')).toBeVisible();
    const started = await page.evaluate(() => {
      const today = JSON.parse(localStorage.getItem('ballast.today') || 'null');
      const run = JSON.parse(localStorage.getItem('ballast.run') || 'null');
      return Boolean(today?.startedAt || run?.startedAt);
    });
    expect(started).toBe(true);
    await page.getByTestId('discard-workout').click();
    await page.getByTestId('confirm-discard').click();
    await expect(page.getByTestId('fab-add')).toBeVisible();
  }
});

test('discard from the button and from opening another tile restores the week and clears the timer', async ({ page }) => {
  await page.getByTestId('fab-add').click();
  await page.getByRole('button', { name: /^Build/ }).click();
  await page.getByTestId('preset-conditioning').click();
  await page.getByTestId('start-workout').click();
  await leaveWarmup(page);
  await expect(page.getByTestId('clock')).toBeVisible();
  const snapshot = await page.evaluate(() => JSON.parse(localStorage.getItem('ballast.today') || '{}').weekBefore);
  expect(snapshot?.days?.length).toBe(7);
  await page.getByTestId('discard-workout').click();
  await page.getByTestId('confirm-discard').click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('ballast.timer'))).toBeNull();
  const restored = await page.evaluate(() => JSON.parse(localStorage.getItem('ballast.week') || 'null'));
  expect(restored.days.map((d: { type: string; note?: string }) => [d.type, d.note ?? ''])).toEqual(
    snapshot.days.map((d: { type: string; note?: string }) => [d.type, d.note ?? '']),
  );

  await page.getByTestId('fab-add').click();
  await page.getByRole('button', { name: /^Build/ }).click();
  await page.getByTestId('preset-full').click();
  await page.getByTestId('start-workout').click();
  const again = await page.evaluate(() => JSON.parse(localStorage.getItem('ballast.today') || '{}').weekBefore);
  await page.goto('/#train');
  await page.locator('[data-testid^="day-"]:not([data-testid^="day-menu-"]):not([data-rest="1"])').first().click();
  const yes = page.getByTestId('confirm-yes');
  if (await yes.isVisible().catch(() => false)) await yes.click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('ballast.timer'))).toBeNull();
  const week = await page.evaluate(() => JSON.parse(localStorage.getItem('ballast.week') || 'null'));
  expect(week.days.map((d: { date: string; type: string }) => `${d.date}:${d.type}`)).toEqual(
    again.days.map((d: { date: string; type: string }) => `${d.date}:${d.type}`),
  );
});

test('strength set chips log a set and start rest', async ({ page }) => {
  await page.locator('[data-type="strength"]').first().click();
  await page.getByTestId('start-workout').click();
  await expect(page.getByTestId('session-elapsed')).toBeVisible();
  await leaveWarmup(page);
  await expect(page.getByTestId('session-elapsed')).toBeVisible();
  await page.locator('.face b').first().click();
  await page.getByTestId('log-set').click();
  await expect(page.getByTestId('rest-clock')).toBeVisible();
  await expect(page.getByTestId('set-row').first()).toHaveClass(/done/);
  await expect(page.getByTestId('set-row').first()).toHaveCSS('background-color', 'rgb(0, 212, 255)');
});

test('format clocks run on a fake clock and the score is what gets saved', async ({ page }) => {
  const phases: Record<string, string> = { fortime: 'FOR TIME', amrap: 'AMRAP', emom: 'ROUND 1 of 10', tabata: 'WORK', interval: 'WORK' };
  for (const [mode, formatId, minutes, extra] of [
    ['fortime', 'fortime', 12, {}],
    ['amrap', 'amrap', 12, {}],
    ['emom', 'emom', 10, { window: 60 }],
    ['tabata', 'tabata', 4, { work: 20, rest: 10, rounds: 8 }],
    ['interval', 'intervals', 15, { work: 30, rest: 60, rounds: 10 }],
  ] as const) {
    await openClock(page, mode, formatId, minutes, extra);
    await expect(page.getByTestId('clock')).toHaveAttribute('data-phase', 'GET READY');
    await page.clock.fastForward(12_000);
    await expect(page.getByTestId('clock')).toHaveAttribute('data-phase', phases[mode]);
  }
  await openClock(page, 'amrap', 'amrap', 12);
  await page.clock.fastForward(12_000);
  await page.getByRole('button', { name: '+1 round' }).click();
  await page.getByTestId('finish-workout').click();
  await expect(page.getByRole('heading', { name: 'Unfinished sets' })).toHaveCount(0);
  await page.getByTestId('save-workout').click();
  await expect(page.getByText('1 round')).toBeVisible();
  await expect(page.getByText('Bear Hug Squat')).toHaveCount(0);
});

test('presets generate, shuffle, and can be edited', async ({ page }) => {
  await page.getByTestId('fab-add').click();
  await page.getByRole('button', { name: /^Build/ }).click();
  await page.getByTestId('preset-full').click();
  await expect(page.getByTestId('adjust-workout')).toBeVisible();
  await expect(page.getByTestId('start-workout')).toBeVisible();
  await expect(page.getByTestId('shuffle-workout')).toHaveText('Shuffle');
  const names = () => page.evaluate(() => JSON.parse(localStorage.getItem('ballast.today') || '{}').session.items.map((i: { name: string }) => i.name).join('|'));
  const first = await names();
  expect(first.length).toBeGreaterThan(3);
  await page.getByTestId('shuffle-workout').click();
  await expect.poll(names).not.toBe(first);
  const beforeRemove = await names();
  await page.getByRole('button', { name: /Options for/ }).first().click();
  await page.getByRole('button', { name: 'Remove exercise' }).click();
  await expect.poll(names).not.toBe(beforeRemove);

  await page.goto('/#build');
  await page.getByTestId('preset-conditioning').click();
  const kind = await page.evaluate(() => JSON.parse(localStorage.getItem('ballast.today') || '{}').session.kind);
  expect(kind).toBe('wod');
  await expect(page.getByRole('button', { name: /Warm-up/ })).toBeVisible();
  await expect(page.getByTestId('start-workout')).toBeVisible();
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('ballast.today') || '{}').session.blocks.flatMap((b: { exercises: { exerciseId: string }[] }) => b.exercises.map(e => e.exerciseId)).join('|'));
  await page.getByRole('button', { name: /Options for/ }).first().click();
  await page.getByRole('button', { name: 'Remove exercise' }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('ballast.today') || '{}').session.blocks.flatMap((b: { exercises: { exerciseId: string }[] }) => b.exercises.map(e => e.exerciseId)).join('|'))).not.toBe(before);
});

test('a custom leg day moves a later leg day and leaves a finished day alone', async ({ page }) => {
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('ballast.week') || 'null'));
  const finished = before.days.find((d: { session?: { items: { exerciseId: string }[] } }) => d.session?.items?.length);
  expect(finished?.session?.items?.[0]?.exerciseId).toBeTruthy();
  await page.addInitScript(done => {
    if (localStorage.getItem('ballast.e2e-leg')) return;
    localStorage.setItem('ballast.e2e-leg', '1');
    const state = JSON.parse(localStorage.getItem('ballast.state') || '{}');
    state.log = [{ id: 'done', date: done.date, kind: 'session', session: done.session, results: [] }];
    localStorage.setItem('ballast.state', JSON.stringify(state));
    const week = JSON.parse(localStorage.getItem('ballast.week') || 'null');
    const donor = week.days.find((d: { session?: unknown }) => d.session);
    const leg = JSON.parse(JSON.stringify(donor.session));
    leg.items = [{ slot: 'primary', exerciseId: 'front_loaded_squat', name: 'Front-Loaded Squat', ladder: 'squat', sets: 8, reps: [6, 6, 6, 6, 6, 6, 6, 6], dose: 'reps', reasons: [], anchor: true }];
    const press = JSON.parse(JSON.stringify(donor.session));
    press.items = [{ slot: 'primary', exerciseId: 'sandbag_floor_press', name: 'Sandbag Floor Press', ladder: 'hpress', sets: 4, reps: [8, 8, 8, 8], dose: 'reps', reasons: [], anchor: true }];
    const thu = week.days[3];
    thu.rest = false; thu.type = 'strength'; thu.session = leg; thu.session.date = thu.date; thu.note = undefined;
    const fri = week.days[4];
    fri.rest = false; fri.type = 'strength'; fri.session = press; fri.session.date = fri.date; fri.note = undefined;
    localStorage.setItem('ballast.week', JSON.stringify(week));
  }, finished);
  await page.reload();
  const later = page.getByTestId('backup-later');
  if (await later.isVisible().catch(() => false)) await later.click();
  await page.evaluate(() => {
    const leg = { exerciseId: 'front_loaded_squat', name: 'Front-Loaded Squat', ladder: 'squat', sets: 8, reps: Array(8).fill(6), dose: 'reps', reasons: [], anchor: true, slot: 'primary' };
    const session = {
      kind: 'full', date: '2026-12-01', dayName: 'Legs', programId: 'hybrid', blockName: 'Custom', week: 1, deload: false,
      readiness: 'normal', minutes: 45, items: [leg], why: 'Squat is the anchor today. The warm-up matches that work.', reasons: [],
      blocks: [{ id: 'm', kind: 'main', title: 'Part 1 · Strength', formatId: 'strength', formatName: 'Straight sets', summary: 'sets', howTo: ['Lift'], clock: { mode: 'rest', minutes: 2 }, exercises: [{ ...leg, cue: 'Sit.' }] }],
    };
    const today = { session, plan: session, results: {}, extraExclude: [], readiness: 'normal', minutes: 45, marks: {}, place: 'overview', origin: 'preset' };
    localStorage.setItem('ballast.today', JSON.stringify(today));
    const week = JSON.parse(localStorage.getItem('ballast.week') || 'null');
    const thu = week.days.find((d: { date: string }) => d.date === '2026-12-03');
    thu.rest = false; thu.type = 'strength'; thu.session = { ...session, date: thu.date, dayName: 'Legs' }; thu.note = undefined;
    const fri = week.days.find((d: { date: string }) => d.date === '2026-12-04');
    fri.rest = false; fri.type = 'strength'; fri.session = { ...session, date: fri.date, dayName: 'Press', items: [{ ...leg, exerciseId: 'sandbag_floor_press', name: 'Floor Press', sets: 4, reps: [8, 8, 8, 8] }], blocks: [] };
    localStorage.setItem('ballast.week', JSON.stringify(week));
    location.assign('/?leg=1#overview');
  });
  const backup = page.getByTestId('backup-later');
  if (await backup.isVisible().catch(() => false)) await backup.click();
  await page.getByTestId('start-workout').click();
  await expect.poll(async () => page.evaluate(() => {
    const week = JSON.parse(localStorage.getItem('ballast.week') || 'null');
    return week?.days?.some((d: { note?: string }) => d.note === 'Week adjusted');
  })).toBe(true);
  const week = await page.evaluate(() => JSON.parse(localStorage.getItem('ballast.week') || 'null'));
  const kept = week.days.find((d: { date: string }) => d.date === finished.date);
  expect(kept.session.items[0].exerciseId).toBe(finished.session.items[0].exerciseId);
});

test('the week opens on today, and intervals are chosen before Start', async ({ page }) => {
  const carousel = page.getByTestId('week-carousel');
  await expect(carousel.locator('.hero').first()).toBeVisible();
  const focused = await carousel.evaluate(el => {
    const heroes = [...el.querySelectorAll('.hero')];
    const hit = heroes.find(h => Math.abs((h as HTMLElement).offsetLeft - el.scrollLeft) < 48);
    return hit?.getAttribute('data-type') ?? '';
  });
  expect(focused === 'strength' || focused === 'emom' || focused === 'fortime').toBe(true);
  expect(focused).not.toBe('run');
  await page.getByTestId('fab-add').click();
  await page.getByRole('button', { name: 'Intervals' }).click();
  await expect(page.getByTestId('interval-formats')).toBeVisible();
  await page.getByRole('button', { name: 'EMOM' }).click();
  await expect(page.getByTestId('interval-work')).toBeVisible();
  await page.getByTestId('interval-editor').getByRole('button', { name: '+' }).first().click();
  await page.getByTestId('start-workout').click();
  await page.clock.fastForward(12_000);
  await expect(page.getByTestId('clock')).toHaveAttribute('data-phase', /ROUND/);
});

test('the overview explains each part in plain language', async ({ page }) => {
  await page.locator('[data-type="strength"]').first().click();
  await expect(page.getByTestId('part-title').first()).toBeVisible();
  await expect(page.getByTestId('part-instruction').first()).toBeVisible();
  const titles = await page.getByTestId('part-title').allInnerTexts();
  expect(titles.some(t => /Part \d+ · /.test(t) || t === 'Warm-up')).toBe(true);
  expect(titles.join(' ')).not.toMatch(/STRAIGHT SETS|Straight sets/);
  await expect(page.getByText(/\bA1\b/)).toHaveCount(0);
  const lines = await page.getByTestId('part-instruction').allInnerTexts();
  expect(lines.some(t => /rest|rounds|min|Easy pace|back to back/i.test(t))).toBe(true);
  await page.goto('/#build');
  await page.getByTestId('preset-conditioning').click();
  await expect(page.getByTestId('part-title').first()).toBeVisible();
  await expect(page.getByTestId('linked-group').first()).toBeVisible();
  await expect(page.getByText(/\bA1\b/)).toHaveCount(0);
});

test('exercise detail edits sets, logs rest, and walks a superset', async ({ page }) => {
  const load = { bagId: 'a', bagName: 'Sandbag', weight: 50, handles: true };
  const session = {
    kind: 'full', date: '2026-12-01', dayName: 'Detail', programId: 'hybrid', blockName: 'Test', week: 1, deload: false,
    readiness: 'normal', minutes: 30, why: 'Straight sets, then a pair, so the detail screen can be checked.', reasons: [],
    items: [{ slot: 'primary', exerciseId: 'front_loaded_squat', name: 'Squat A', ladder: 'squat', sets: 2, reps: [8, 8], dose: 'reps', load, reasons: [], anchor: true }],
    blocks: [
      { id: 'w', kind: 'warmup', title: 'Warm-up', formatId: 'flow', formatName: 'Warm-up', summary: 'easy', howTo: ['Move'], clock: { mode: 'countup', minutes: 4 }, exercises: [{ exerciseId: 'bear_crawl', name: 'Bear Crawl', sets: 1, reps: [8], dose: 'reps', cue: 'Crawl.' }] },
      {
        id: 'b', kind: 'main', title: 'Part 1 · Superset', formatId: 'superset', formatName: 'Superset', summary: 'pair', howTo: ['Pair'], clock: { mode: 'rest', minutes: 2 }, restSec: 120, rounds: 2,
        exercises: [
          { exerciseId: 'front_loaded_squat', name: 'Squat A', sets: 2, reps: [8, 8], dose: 'reps', load, cue: 'Sit tall.', tag: 'A1' },
          { exerciseId: 'offset_carry', name: 'Offset Carry', sets: 2, reps: [1, 1], dose: 'distance', amount: 40, load, cue: 'Walk.', tag: 'A2' },
        ],
      },
    ],
  };
  await page.evaluate(body => {
    localStorage.setItem('ballast.today', JSON.stringify({ session: body, plan: body, results: {}, extraExclude: [], readiness: 'normal', minutes: 30, marks: {}, place: 'overview', origin: 'built' }));
    location.assign('/?detail=1#overview');
  }, session);
  const later = page.getByTestId('backup-later');
  if (await later.isVisible().catch(() => false)) await later.click();
  await page.getByTestId('start-workout').click();
  await leaveWarmup(page);
  await expect(page.getByText(/40 m/).first()).toBeVisible();
  await expect(page.getByText(/40 reps/)).toHaveCount(0);
  await page.getByText('Squat A', { exact: true }).click();
  await expect(page.getByTestId('exercise-detail')).toBeVisible();
  await page.getByTestId('video-pill').click();
  await expect(page.getByTestId('demo-thumb').first()).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByTestId('rest-pill')).toHaveText('Rest 02:00');
  await expect(page.getByTestId('pair-step')).toHaveText('A1 → A2');
  await page.getByTestId('reps-cell').first().click();
  await page.getByTestId('step-up').click();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByTestId('reps-cell').first()).toHaveText('9');
  await page.getByTestId('load-cell').first().click();
  await page.getByTestId('step-up').click();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByTestId('load-cell').first()).toHaveText('55');
  await expect(page.getByTestId('set-row')).toHaveCount(2);
  await page.getByTestId('add-set').click();
  await expect(page.getByTestId('set-row')).toHaveCount(3);
  await page.getByTestId('set-row').last().click({ button: 'right' });
  await page.getByTestId('delete-set').click();
  await expect(page.getByTestId('set-row')).toHaveCount(2);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ballast.today') || '{}').session.blocks[1].exercises[0].reps[0])).toBe(9);
  await page.getByTestId('log-set').click();
  await expect(page.getByRole('heading', { name: 'Offset Carry' })).toBeVisible();
  await expect(page.getByTestId('rest-clock')).toHaveCount(0);
  await page.getByTestId('log-set').click();
  await expect(page.getByTestId('rest-clock')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Squat A' })).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByTestId('part-title')).toContainText('Superset');
  await expect(page.locator('[data-phase="REST"]')).toBeVisible();
  await expect(page.getByText('Warm-up', { exact: true })).toHaveCount(0);
});

test('a program card opens its detail before the week changes', async ({ page }) => {
  await page.getByTestId('nav-profile').click();
  await page.getByRole('button', { name: 'Training' }).click();
  await expect(page.getByTestId('program-foundation')).toBeVisible();
  await expect(page.getByTestId('program-hybrid')).toBeVisible();
  await expect(page.getByTestId('program-sandbag')).toBeVisible();
  await expect(page.getByTestId('program-ruckready')).toBeVisible();
  await expect(page.getByTestId('program-engine')).toBeVisible();
  await expect(page.getByTestId('program-athlete')).toBeVisible();
  await page.getByTestId('program-foundation').click();
  await expect(page.getByTestId('program-detail')).toContainText('Who it\'s for');
  await page.getByTestId('use-program').click();
  await expect(page.getByText('Your plan was updated')).toBeVisible();
});

test('tapping a demo thumbnail opens that YouTube video', async ({ page }) => {
  await page.context().route('https://www.youtube.com/**', route => route.fulfill({
    status: 200,
    contentType: 'text/html',
    body: '<!doctype html><title>YouTube</title>',
  }));
  await page.getByTestId('nav-library').click();
  const thumb = page.getByTestId('demo-thumb').first();
  await thumb.scrollIntoViewIfNeeded();
  await expect(thumb).toBeVisible();
  const href = await thumb.getAttribute('href');
  expect(href).toMatch(/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/);
  const covered = await thumb.evaluate(el => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + 24);
    return !(hit === el || (hit && el.contains(hit)));
  });
  expect(covered).toBe(false);
  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    thumb.click(),
  ]);
  await popup.waitForURL(href!);
});

test('reorder keeps a finished day and moves an open workout', async ({ page }) => {
  const before = await page.evaluate(() => {
    const week = JSON.parse(localStorage.getItem('ballast.week') || 'null');
    const state = JSON.parse(localStorage.getItem('ballast.state') || '{"log":[]}');
    const finished = week.days.find((d: { rest: boolean; session?: { items: unknown[] } }) => !d.rest && d.session?.items?.length);
    state.log = [{ id: 'done-day', date: finished.date, kind: 'session', session: finished.session, seconds: 1800 }];
    localStorage.setItem('ballast.state', JSON.stringify(state));
    const open = week.days.filter((d: { rest: boolean; date: string; session?: { items: { exerciseId: string }[] } }) => !d.rest && d.date !== finished.date && d.session);
    return {
      finished: finished.date,
      finishedKey: finished.session.items.map((i: { exerciseId: string }) => i.exerciseId).join('|'),
      from: open[0].date,
      fromKey: open[0].session.items.map((i: { exerciseId: string }) => i.exerciseId).join('|'),
      to: open[1].date,
      toKey: open[1].session.items.map((i: { exerciseId: string }) => i.exerciseId).join('|'),
    };
  });
  await page.reload();
  const later = page.getByTestId('backup-later');
  if (await later.isVisible().catch(() => false)) await later.click();
  await page.getByTestId('week-menu').click();
  await page.getByTestId('reorder-workouts').click();
  await expect(page.getByTestId(`reorder-locked-${before.finished}`)).toBeVisible();
  await page.getByTestId(`move-down-${before.from}`).click();
  const after = await page.evaluate(() => {
    const week = JSON.parse(localStorage.getItem('ballast.week') || 'null');
    const key = (date: string) => week.days.find((d: { date: string }) => d.date === date).session.items.map((i: { exerciseId: string }) => i.exerciseId).join('|');
    return week;
  });
  const key = (date: string) => after.days.find((d: { date: string }) => d.date === date).session.items.map((i: { exerciseId: string }) => i.exerciseId).join('|');
  expect(key(before.finished)).toBe(before.finishedKey);
  expect(key(before.from)).toBe(before.toKey);
  expect(key(before.to)).toBe(before.fromKey);
});

test('regenerate week changes open days and the day menu changes one day', async ({ page }) => {
  const snap = () => page.evaluate(() => {
    const week = JSON.parse(localStorage.getItem('ballast.week') || 'null');
    return week.days.map((d: { date: string; rest: boolean; type: string; session?: { dayName?: string; items: { exerciseId: string }[] } }) => ({
      date: d.date,
      rest: d.rest,
      name: d.session?.dayName ?? d.type,
      key: d.session?.items?.map(i => i.exerciseId).join('|') ?? '',
    }));
  });
  const before = await snap();
  await page.getByTestId('week-menu').click();
  await page.getByTestId('regenerate-week').click();
  await expect(page.getByRole('dialog', { name: 'Regenerate this week?' })).toBeVisible();
  await page.getByTestId('confirm-regenerate').click();
  await expect(page.getByText('Week regenerated')).toBeVisible();
  const after = await snap();
  expect(after.map(d => d.date).join()).toBe(before.map(d => d.date).join());
  expect(after.some((d, i) => d.key && d.key !== before[i].key)).toBe(true);
  expect(after.some((d, i) => d.key && d.key !== before[i].key && d.name !== before[i].name)).toBe(true);
  expect(after.filter(d => !d.rest).every(d => d.name.length <= 18 && !d.name.includes('+'))).toBe(true);
  for (const title of await page.locator('.hero-copy h2').all()) {
    const box = await title.evaluate(el => {
      const style = getComputedStyle(el);
      return { scroll: el.scrollWidth, client: el.clientWidth, clamp: style.getPropertyValue('-webkit-line-clamp') };
    });
    expect(box.scroll).toBeLessThanOrEqual(box.client + 1);
    expect(box.clamp === '' || box.clamp === 'none').toBe(true);
  }
  const target = after.find(d => d.key);
  expect(target).toBeTruthy();
  const mid = await snap();
  await page.getByTestId(`day-menu-${target!.date}`).click();
  await expect(page.getByRole('dialog', { name: 'Workout options' })).toBeVisible();
  await expect(page.getByText('Keep the same muscles with different exercises.')).toBeVisible();
  await page.getByTestId('day-regenerate').click();
  const one = await snap();
  expect(one.find(d => d.date === target!.date)?.key).not.toBe(mid.find(d => d.date === target!.date)?.key);
  for (const day of one) if (day.date !== target!.date) expect(day.key).toBe(mid.find(d => d.date === day.date)?.key);
});

test('docks stay at the bottom and sheets open in view', async ({ page }) => {
  const viewport = page.viewportSize()!;
  const inView = async (locator: ReturnType<Page['locator']>, pinned: boolean) => {
    const box = await locator.evaluate(el => {
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom };
    });
    expect(box.top).toBeGreaterThanOrEqual(-1);
    expect(box.bottom).toBeLessThanOrEqual(viewport.height + 1);
    expect(box.bottom).toBeGreaterThan(viewport.height - 40);
    if (pinned) expect(box.top).toBeGreaterThan(viewport.height * 0.7);
  };
  await page.locator('[data-type="strength"]').first().click();
  await page.locator('.pad').evaluate(el => { el.scrollTop = el.scrollHeight; });
  await inView(page.locator('.dock').last(), true);
  await page.getByRole('button', { name: /Options for/ }).first().click();
  const sheet = page.getByTestId('sheet');
  await expect(sheet).toBeVisible();
  await inView(sheet, false);
  await expect(page.getByRole('button', { name: 'Replace exercise' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add to superset' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove exercise' })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByTestId('start-workout').click();
  await leaveWarmup(page);
  const skip = page.getByTestId('skip-rest');
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await page.locator('.face b').first().click();
  await expect(page.getByTestId('exercise-detail')).toBeVisible();
  await page.getByTestId('warmup-toggle').click();
  await expect(page.getByTestId('warmup-set').first()).toBeVisible();
  await page.getByTestId('warmup-set').first().click();
  await expect(page.getByTestId('warmup-set').first()).toHaveClass(/done/);
  await page.locator('.pad').evaluate(el => { el.scrollTop = el.scrollHeight; });
  await inView(page.getByTestId('log-set'), true);
  await page.getByTestId('set-num').first().click();
  const row = page.getByTestId('set-row').first();
  await expect(row).toHaveClass(/done/);
  await expect(row).toHaveCSS('background-color', 'rgb(0, 212, 255)');
  await page.getByTestId('set-num').first().click();
  await expect(row).not.toHaveClass(/done/);
  await page.getByTestId('reps-cell').first().click();
  await inView(page.getByTestId('sheet'), false);
});

test('the add sheet uses one icon family', async ({ page }) => {
  await page.getByTestId('fab-add').click();
  const sheet = page.getByTestId('sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet).not.toContainText('✦');
  await expect(sheet).not.toContainText('⏱');
  await expect(sheet).not.toContainText('▣');
  await expect(sheet.locator('.opticon svg')).toHaveCount(6);
});

test('a short interval can be resumed instead of discarded', async ({ page }) => {
  await page.getByTestId('fab-add').click();
  await page.getByRole('button', { name: /Intervals/ }).click();
  await page.getByTestId('start-workout').click();
  await page.getByTestId('finish-workout').click();
  await expect(page.getByRole('dialog', { name: 'Save this short session?' })).toBeVisible();
  await page.getByTestId('resume-short').click();
  await expect(page.getByTestId('finish-workout')).toBeVisible();
  await expect(page.getByTestId('fab-add')).toHaveCount(0);
});

test('the workout is still there after a reload', async ({ page }) => {
  await page.locator('[data-type="strength"]').first().click();
  await page.getByTestId('start-workout').click();
  await leaveWarmup(page);
  await page.locator('.face b').first().click();
  await page.getByTestId('log-set').click();
  const started = await page.evaluate(() => JSON.parse(localStorage.getItem('ballast.today') || '{}').startedAt);
  await page.reload();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByTestId('finish-workout')).toBeVisible();
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('ballast.today') || '{}').startedAt);
  expect(after).toBe(started);
});

test('long exercise names wrap in full on a narrow phone', async ({ page }) => {
  const load = { bagId: 'a', bagName: 'Sandbag', weight: 50, handles: true };
  const moves = [
    ['clean_thruster_toss_complex', 'Sandbag Clean-Thruster-Toss Complex'],
    ['front_loaded_reverse_lunge', 'Sandbag Front-Loaded Reverse Lunge'],
    ['half_kneeling_shoulder', 'Sandbag Half-Kneeling Shouldering'],
    ['sled_style_backward_drag', 'Sandbag Sled-Style Backward Drag'],
  ] as const;
  const exercise = (id: string, name: string) => ({ exerciseId: id, name, sets: 3, reps: [8, 7, 6], dose: 'reps', load, cue: 'Move.' });
  const session = {
    kind: 'full', date: '2026-12-01', dayName: 'Names', programId: 'hybrid', blockName: 'Test', week: 1, deload: false,
    readiness: 'normal', minutes: 45, why: 'Long names have to fit the row.', reasons: [],
    items: moves.map(([id, name]) => ({ slot: 'primary', exerciseId: id, name, ladder: 'squat', sets: 3, reps: [8, 7, 6], dose: 'reps', load, reasons: [], anchor: false })),
    blocks: [{
      id: 'pair', kind: 'main', title: 'Superset', formatId: 'superset', formatName: 'Superset', summary: 'pair', howTo: ['Pair'],
      clock: { mode: 'rest', minutes: 2 }, restSec: 90, rounds: 3,
      exercises: moves.map(([id, name]) => exercise(id, name)),
    }],
  };
  const assertNames = async (expected?: string[]) => {
    const rows = page.getByTestId('move-name');
    const count = await rows.count();
    expect(count).toBeGreaterThan(0);
    const seen: string[] = [];
    for (let i = 0; i < count; i++) {
      const box = await rows.nth(i).evaluate(el => {
        const style = getComputedStyle(el);
        return {
          scroll: el.scrollWidth,
          client: el.clientWidth,
          scrollH: el.scrollHeight,
          clientH: el.clientHeight,
          clamp: style.getPropertyValue('-webkit-line-clamp'),
          overflow: style.overflow,
          text: (el.textContent ?? '').trim(),
        };
      });
      expect(box.scroll, box.text).toBeLessThanOrEqual(box.client + 1);
      expect(box.scrollH, box.text).toBeLessThanOrEqual(box.clientH + 1);
      expect(box.clamp === '' || box.clamp === 'none' || box.clamp === 'unset' || box.clamp === '0', `${box.text} clamp=${box.clamp}`).toBe(true);
      expect(box.text.includes('…') || box.text.endsWith('...'), box.text).toBe(false);
      seen.push(box.text);
    }
    if (expected) {
      for (const name of expected) expect(seen, seen.join(' | ')).toContain(name);
    }
  };
  await page.evaluate(body => {
    localStorage.setItem('ballast.today', JSON.stringify({ session: body, plan: body, results: {}, extraExclude: [], readiness: 'normal', minutes: 45, marks: {}, place: 'overview', origin: 'built' }));
    location.assign('/?names=1#overview');
  }, session);
  const later = page.getByTestId('backup-later');
  if (await later.isVisible().catch(() => false)) await later.click();
  await expect(page.getByTestId('move-name').first()).toBeVisible();
  const expected = moves.map(([, name]) => name);
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await assertNames(expected);
    const indented = page.locator('.linkrest [data-testid="move-name"]');
    expect(await indented.count()).toBeGreaterThanOrEqual(3);
    const narrow = await indented.first().evaluate(el => el.clientWidth);
    expect(narrow).toBeGreaterThan(90);
  }
  await page.getByRole('button', { name: 'Options for Sandbag Clean-Thruster-Toss Complex' }).click();
  await page.getByRole('button', { name: 'Replace exercise' }).click();
  await expect(page.getByRole('heading', { name: /Replace/ })).toBeVisible();
  await page.getByRole('button', { name: 'Muscle', exact: true }).click();
  await page.getByPlaceholder('Search moves').fill('Sandbag Cossack');
  await expect(page.getByTestId('move-name')).toHaveText('Sandbag Cossack Squat (Bear Hug)');
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await assertNames(['Sandbag Cossack Squat (Bear Hug)']);
  }
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByTestId('start-workout').click();
  await leaveWarmup(page);
  await expect(page.getByTestId('move-name').first()).toBeVisible();
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await assertNames(expected);
    const indented = page.locator('.linkrest [data-testid="move-name"]');
    expect(await indented.count()).toBeGreaterThanOrEqual(3);
  }
});

async function logShortWorkout(page: Page) {
  await page.getByTestId('fab-add').click();
  await page.getByRole('button', { name: /^Build/ }).click();
  await page.getByTestId('preset-full').click();
  await page.getByTestId('start-workout').click();
  await leaveWarmup(page);
  await page.locator('.face b').first().click();
  await page.getByTestId('log-set').click();
  await page.clock.fastForward(65_000);
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByTestId('finish-workout').click();
  const save = page.getByTestId('save-workout');
  const confirmFinish = page.getByRole('dialog').getByRole('button', { name: 'Finish' });
  await expect(save.or(confirmFinish)).toBeVisible();
  if (await confirmFinish.isVisible().catch(() => false)) await confirmFinish.click();
  await save.click();
  await expect(page.getByTestId('summary-time')).toBeVisible();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
}

async function deleteLogged(page: Page, from: 'feed' | 'progress') {
  await page.getByTestId(from === 'feed' ? 'nav-feed' : 'nav-progress').click();
  const menu = page.locator('[data-testid^="log-menu-"]');
  await expect(menu).toHaveCount(1);
  await menu.click();
  await page.getByTestId('delete-workout').click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('confirm-delete')).toHaveCount(0);
  await expect(menu).toHaveCount(1);
  await menu.click();
  await page.getByTestId('delete-workout').click();
  await page.getByTestId('confirm-delete').click();
  await expect(page.getByText('Workout deleted')).toBeVisible();
}

test('a logged workout can be deleted from Feed or Progress', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const tile = page.getByTestId('day-2026-12-01');
  await logShortWorkout(page);
  await expect(page.getByTestId('week-count')).toContainText(/1 of \d+ done/);
  await expect(tile).toContainText('DONE');

  await deleteLogged(page, 'feed');
  await expect(page.getByTestId('feed-empty')).toBeVisible();
  await page.getByTestId('nav-progress').click();
  await expect(page.getByTestId('workout-count')).toContainText('0/');
  await expect(page.getByText('Your finished workouts and cardio land here.')).toBeVisible();
  await page.getByTestId('nav-train').click();
  await expect(page.getByTestId('week-count')).toContainText(/0 of \d+ done/);
  await expect(tile).not.toContainText('DONE');
  await expect(tile).toContainText('TODAY');
  await expect(tile.locator('.startbtn')).toHaveText('Start');

  await logShortWorkout(page);
  await expect(tile).toContainText('DONE');
  await deleteLogged(page, 'progress');
  await expect(page.getByText('Your finished workouts and cardio land here.')).toBeVisible();
  await page.getByTestId('nav-feed').click();
  await expect(page.getByTestId('feed-empty')).toBeVisible();
  await page.getByTestId('nav-train').click();
  await expect(tile).not.toContainText('DONE');
  await expect(tile.locator('.startbtn')).toHaveText('Start');
});
