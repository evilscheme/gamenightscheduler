/**
 * Capture the screen stills for the landing-page demo video (marketing/demo-video).
 *
 * Re-run this whenever the UI changes, then re-render the video:
 *
 *   npm run db:start               # local Supabase must be running
 *   npm run demo:stills            # seeds the showcase game and writes the stills
 *   npm run demo:render            # renders marketing/demo-video to public/demo/
 *
 * What it does:
 *   1. Re-seeds the showcase game ("Curse of Strahd") in LOCAL Supabase.
 *   2. Clears a few of the GM's upcoming dates, so the video can show him marking them.
 *   3. Starts `next dev` against local Supabase (or reuses one already serving /dev-login).
 *   4. Signs in as the showcase GM through /dev-login and walks the real UI with
 *      Playwright, saving a 2x screenshot at each step.
 *   5. Writes the stills plus a manifest of on-screen element rects (CSS px, in the
 *      1280x800 frame) to marketing/demo-video/assets/stills/. The composition reads
 *      the manifest, so its highlights follow the UI when layouts move.
 *
 * Options (env):
 *   DEMO_BASE_URL   Use this already-running local dev server instead of starting one.
 *   DEMO_PORT       Port for the dev server this script starts (default 3123).
 *   DEMO_HEADED=1   Show the browser while it runs.
 *   SEED_TODAY      Passed through to the seed (YYYY-MM-DD) to fix the calendar month.
 *
 * Local only: the seed refuses non-local Supabase and /dev-login only works in dev.
 */
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { chromium, type Browser, type Locator, type Page } from '@playwright/test';

// Local Supabase only. Defaults are the standard local CLI keys (as in playwright.config.ts).
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://localhost:54321';
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? 'sb_secret_N7UND0UgjKTVK-Uodkm0Hg_xSvEMPvz';

if (!/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(SUPABASE_URL)) {
  console.error(`Refusing to run: ${SUPABASE_URL} is not local Supabase.`);
  process.exit(1);
}

const INVITE_CODE = 'strahd-showcase';
const GM_PERSONA = 'Withers'; // label of the showcase persona on /dev-login
const VIEWPORT = { width: 1280, height: 800 };
const SCALE = 2;
const BLANK_COUNT = 5; // GM dates cleared so the video can show them being marked
const NEW_GAME_NAME = 'Curse of Strahd';
const NEW_GAME_DAYS = ['Thursday', 'Friday', 'Saturday', 'Sunday'];

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'marketing/demo-video/assets/stills');

type Rect = { x: number; y: number; w: number; h: number };
type Mark = 'available' | 'unavailable' | 'maybe';
/** Clicks from "not set" to each status: the cell cycles available → unavailable → maybe. */
const CLICKS: Record<Mark, number> = { available: 1, unavailable: 2, maybe: 3 };
type Shot = { file: string; rects: Record<string, Rect> };
const manifest: {
  generatedAt: string;
  viewport: typeof VIEWPORT;
  scale: number;
  heroDate: string;
  markedDates: string[];
  /** What the GM marks each cleared date as, in order. */
  marks: Record<string, Mark>;
  /** Every play-day cell of the hero's month on the group calendar, with its DateState. */
  groupCells: { date: string; state: string; rect: Rect }[];
  /** Page background, for panels the composition paints over the app. */
  pageBackground: string;
  /** Where each typed prefix of the game name ends, in px from the input's left edge. */
  typing: { text: string; textLeft: number; ends: number[] };
  shots: Record<string, Shot>;
} = {
  generatedAt: '',
  viewport: VIEWPORT,
  scale: SCALE,
  heroDate: '',
  markedDates: [],
  marks: {},
  groupCells: [],
  pageBackground: '',
  typing: { text: '', textLeft: 0, ends: [] },
  shots: {},
};

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function step(msg: string) {
  console.log(`\n▸ ${msg}`);
}

function toLocalDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Same rule as scripts/seed-showcase.ts: the first upcoming Friday is the full-house night.
function firstUpcoming(weekday: number): string {
  const d = process.env.SEED_TODAY ? new Date(`${process.env.SEED_TODAY}T12:00:00`) : new Date();
  d.setHours(12, 0, 0, 0);
  do d.setDate(d.getDate() + 1);
  while (d.getDay() !== weekday);
  return toLocalDate(d);
}

async function checkSupabase() {
  step('Checking local Supabase');
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/health`, { headers: { apikey: ANON_KEY } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  } catch (e) {
    throw new Error(`Local Supabase isn't answering at ${SUPABASE_URL} (${(e as Error).message}). Run: npm run db:start`);
  }
}

function seed() {
  step('Seeding the showcase game');
  execFileSync('npx', ['tsx', 'scripts/seed-showcase.ts'], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY },
  });
}

/** Clears the GM's marks on a few upcoming play dates so the video can show them being filled in. */
async function prepareGame() {
  step('Clearing a few of the GM’s upcoming dates');
  const { data: game, error } = await admin
    .from('games')
    .select('id, gm_id, play_days')
    .eq('invite_code', INVITE_CODE)
    .single();
  if (error || !game) throw new Error(`Showcase game not found after seeding: ${error?.message}`);

  const heroDate = firstUpcoming(5);
  const { data: sessions } = await admin.from('sessions').select('date').eq('game_id', game.id);
  const keep = new Set([heroDate, ...(sessions ?? []).map((s) => s.date as string)]);

  const today = toLocalDate(new Date());
  const { data: marks, error: marksErr } = await admin
    .from('availability')
    .select('date')
    .eq('game_id', game.id)
    .eq('user_id', game.gm_id)
    .gt('date', today)
    .order('date');
  if (marksErr) throw new Error(`Reading the GM's availability failed: ${marksErr.message}`);

  const playDays = new Set<number>(game.play_days as number[]);
  const dates = (marks ?? [])
    .map((m) => m.date as string)
    .filter((d) => !keep.has(d) && playDays.has(new Date(`${d}T12:00:00`).getDay()))
    .slice(0, BLANK_COUNT);
  if (dates.length < 3) throw new Error(`Only found ${dates.length} GM dates to clear; expected ${BLANK_COUNT}.`);

  const { error: delErr } = await admin
    .from('availability')
    .delete()
    .eq('game_id', game.id)
    .eq('user_id', game.gm_id)
    .in('date', dates);
  if (delErr) throw new Error(`Clearing dates failed: ${delErr.message}`);

  console.log(`  cleared ${dates.join(', ')}; hero night ${heroDate}`);
  return { gameId: game.id as string, heroDate, blanked: dates };
}

async function isServing(baseUrl: string): Promise<boolean> {
  try {
    const res = await fetch(`${baseUrl}/dev-login`, { redirect: 'manual' });
    return res.status === 200;
  } catch {
    return false;
  }
}

async function startDevServer(): Promise<{ baseUrl: string; child?: ChildProcess }> {
  if (process.env.DEMO_BASE_URL) {
    const baseUrl = process.env.DEMO_BASE_URL.replace(/\/$/, '');
    if (!(await isServing(baseUrl))) throw new Error(`${baseUrl}/dev-login isn't answering. Is it a local dev server?`);
    return { baseUrl };
  }
  if (await isServing('http://localhost:3000')) {
    step('Reusing the dev server on http://localhost:3000');
    return { baseUrl: 'http://localhost:3000' };
  }

  const port = process.env.DEMO_PORT ?? '3123';
  const baseUrl = `http://localhost:${port}`;
  step(`Starting next dev on ${baseUrl}`);
  const child = spawn('npx', ['next', 'dev', '--port', port], {
    cwd: ROOT,
    env: {
      ...process.env,
      NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON_KEY,
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
      NEXT_PUBLIC_APP_URL: baseUrl,
      NEXT_PUBLIC_WARNING_MESSAGE: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
  });
  let log = '';
  child.stdout?.on('data', (b) => (log += b));
  child.stderr?.on('data', (b) => (log += b));

  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`next dev exited early:\n${log.slice(-2000)}`);
    if (await isServing(baseUrl)) return { baseUrl, child };
    await new Promise((r) => setTimeout(r, 1000));
  }
  stopDevServer(child);
  throw new Error(`next dev didn't serve /dev-login within 3 minutes:\n${log.slice(-2000)}`);
}

function stopDevServer(child?: ChildProcess) {
  if (!child || child.exitCode !== null || !child.pid) return;
  try {
    if (process.platform === 'win32') child.kill();
    else process.kill(-child.pid, 'SIGTERM'); // whole group: npx + next + its workers
  } catch {
    // already gone
  }
}

// Next's dev-tools badge (the "N" in the corner) mounts late and re-mounts, so hide it at
// screenshot time rather than trusting CSS injected on page load.
const HIDE_DEV_UI = 'nextjs-portal, [data-nextjs-toast], [data-next-badge-root] { display: none !important; }';

async function rectOf(loc: Locator, name: string): Promise<Rect> {
  await loc.waitFor({ state: 'visible' });
  const b = await loc.boundingBox();
  if (!b) throw new Error(`No box for "${name}"`);
  const r = { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
  if (r.y < 0 || r.y + r.h > VIEWPORT.height || r.x < 0 || r.x + r.w > VIEWPORT.width) {
    console.warn(`  ! "${name}" is partly outside the frame (${JSON.stringify(r)})`);
  }
  return r;
}

/** Screenshots the viewport and records the rects of the named elements. */
async function snap(page: Page, name: string, targets: Record<string, Locator> = {}) {
  await page.waitForTimeout(400); // let fonts, toasts and transitions settle
  const rects: Record<string, Rect> = {};
  for (const [key, loc] of Object.entries(targets)) rects[key] = await rectOf(loc, `${name}.${key}`);
  const file = `${name}.png`;
  await page.screenshot({
    path: path.join(OUT_DIR, file),
    animations: 'disabled',
    caret: 'hide',
    style: HIDE_DEV_UI,
  });
  manifest.shots[name] = { file, rects };
  console.log(`  ✓ ${file}`);
}

/** Scrolls so `loc` sits `offset` px below the top of the viewport. */
async function scrollTo(page: Page, loc: Locator, offset = 96) {
  await loc.waitFor({ state: 'visible' });
  await loc.evaluate((el, off) => {
    const top = el.getBoundingClientRect().top + window.scrollY - off;
    window.scrollTo(0, Math.max(0, top));
  }, offset);
  await page.waitForTimeout(150);
}

async function main() {
  await checkSupabase();
  seed();
  const { gameId, heroDate, blanked } = await prepareGame();
  // Mostly yeses, one "can't make it" and one "maybe": the whole loop in five clicks' worth.
  const marks: Record<string, Mark> = Object.fromEntries(
    blanked.map((d, i) => [d, i === 2 ? 'unavailable' : i === blanked.length - 1 ? 'maybe' : 'available']),
  );
  manifest.heroDate = heroDate;
  manifest.markedDates = blanked;
  manifest.marks = marks;

  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'public/logo.png'), path.join(OUT_DIR, 'logo.png'));

  const { baseUrl, child } = await startDevServer();
  let browser: Browser | undefined;
  try {
    browser = await chromium.launch({ headless: !process.env.DEMO_HEADED });
    const context = await browser.newContext({
      baseURL: baseUrl,
      viewport: VIEWPORT,
      deviceScaleFactor: SCALE,
      colorScheme: 'dark',
      reducedMotion: 'reduce',
      locale: 'en-US',
      timezoneId: 'America/Los_Angeles',
    });
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseUrl });
    await context.addInitScript(() => {
      // Dark mode with the default colour theme, whatever this browser profile last saw.
      localStorage.setItem('theme', 'dark');
      localStorage.removeItem('color-theme');
    });
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);

    step(`Signing in as ${GM_PERSONA}`);
    await page.goto(`/dev-login?callbackUrl=${encodeURIComponent('/dashboard')}`);
    await page.getByRole('button', { name: new RegExp(GM_PERSONA) }).click();
    await page.waitForURL(/\/dashboard/);

    // Shot 1: set up a game. Four stills of the name field, so the video can type it the
    // way a browser does: focus (placeholder still showing), then the first key clears the
    // placeholder and each character appears in turn.
    step('Shot 1: Create New Game');
    await page.goto('/games/new');
    await page.getByRole('heading', { name: /create new game/i }).waitFor();
    const nameInput = page.getByPlaceholder(/friday night board games/i);
    const nameHandle = await nameInput.elementHandle();
    if (!nameHandle) throw new Error('Game name input not found');
    const days = Object.fromEntries(NEW_GAME_DAYS.map((d) => [`day${d}`, page.getByRole('button', { name: d })]));
    const createTargets = {
      name: nameInput,
      daysPrompt: page.getByText(/which days can your group play/i),
      ...days,
    };
    await snap(page, '01-create-before', createTargets);
    await nameInput.focus();
    await snap(page, '01-create-focused', { name: nameInput });
    const placeholder = await nameHandle.evaluate((el) => {
      const p = el.getAttribute('placeholder') ?? '';
      el.setAttribute('placeholder', '');
      return p;
    });
    await snap(page, '01-create-blank'); // focused and empty: what's left once typing starts
    await nameHandle.evaluate((el, p) => el.setAttribute('placeholder', p), placeholder);
    await nameInput.pressSequentially(NEW_GAME_NAME);
    manifest.typing = await nameHandle.evaluate((el) => {
      const input = el as HTMLInputElement;
      const cs = getComputedStyle(input);
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.font = cs.font;
      ctx.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
      const text = input.value;
      const ends = Array.from(text, (_, i) => Math.round(ctx.measureText(text.slice(0, i + 1)).width * 10) / 10);
      return { text, textLeft: parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft), ends };
    });
    await snap(page, '01-create-typed', { name: nameInput });
    for (const d of NEW_GAME_DAYS) await page.getByRole('button', { name: d }).click();
    await page.locator('body').click({ position: { x: 5, y: 5 } }); // drop focus ring from the last day
    await snap(page, '01-create-after', createTargets);

    // Shot 2: share the invite link.
    step('Shot 2: game overview and invite link');
    await page.goto(`/games/${gameId}`);
    const copyInvite = page.getByRole('button', { name: /copy invite link/i });
    await copyInvite.waitFor();
    await snap(page, '02-overview-before', { copyInvite });
    await copyInvite.click();
    const inviteToast = page.getByText('Invite link copied to clipboard.');
    await inviteToast.waitFor();
    await snap(page, '02-overview-after', { copyInvite, toast: inviteToast });

    // Shot 3: mark availability.
    step('Shot 3: marking availability');
    await page.goto(`/games/${gameId}?tab=availability`);
    const markHeading = page.getByText(/mark your availability/i);
    await markHeading.waitFor();
    const cell = (d: string) => page.locator(`button[data-date="${d}"]`).first();
    await scrollTo(page, cell(blanked[0]), 260);
    const cellTargets = Object.fromEntries(blanked.map((d) => [d, cell(d)]));
    await snap(page, '03-availability-before', cellTargets);
    for (const d of blanked) {
      const want = marks[d];
      for (let i = 0; i < CLICKS[want]; i++) await cell(d).click();
      await page.waitForFunction(
        ([date, status]) => document.querySelector(`button[data-date="${date}"]`)?.getAttribute('data-status') === status,
        [d, want] as const,
      );
    }
    await page.mouse.move(2, 2); // clear the hover popover
    await page.waitForTimeout(800); // let the saves land before leaving the tab
    // Marking dates scrolls the page, so line the cells up with the "before" still again;
    // the video copies each "after" cell onto its "before" spot.
    await scrollTo(page, cell(blanked[0]), 260);
    await snap(page, '03-availability-after', cellTargets);
    const beforeCells = manifest.shots['03-availability-before'].rects;
    const afterCells = manifest.shots['03-availability-after'].rects;
    for (const d of blanked) {
      if (JSON.stringify(beforeCells[d]) !== JSON.stringify(afterCells[d])) {
        console.warn(`  ! ${d} moved between the availability stills; the video maps each cell separately`);
      }
    }

    // Shots 4 and 5: the ranked nights, then confirm the top one. The dialog is captured
    // over the same scroll position as the ranked list, so opening it isn't a jump cut.
    step('Shot 4: ranked suggestions');
    await page.goto(`/games/${gameId}?tab=schedule`);
    const rows = page.locator('[data-testid="ranked-row"]');
    await rows.first().waitFor();
    await page.getByText(/best nights for the party/i).first().waitFor();
    manifest.pageBackground = await page.evaluate(() => {
      const body = getComputedStyle(document.body).backgroundColor;
      return body === 'rgba(0, 0, 0, 0)' ? getComputedStyle(document.documentElement).backgroundColor : body;
    });
    const topRow = page.locator(`[data-testid="ranked-row"][data-date="${heroDate}"]`);
    if ((await rows.first().getAttribute('data-date')) !== heroDate) {
      console.warn(`  ! the top suggestion isn't the hero night ${heroDate}; check the seed`);
    }
    const scheduleBtn = topRow.getByRole('button', { name: /schedule game/i });
    const heroCell = page.locator(`[data-testid="calendar-cell"][data-date="${heroDate}"]`).first();
    const sessionsList = page.getByTestId('upcoming-sessions-list');

    // Where the confirmed session will show up: the sessions list and the calendar.
    await scrollTo(page, heroCell, 300);
    const calendarY = await page.evaluate(() => window.scrollY);
    const heroMonth = page.locator(`[data-testid="calendar-month"][data-month="${heroDate.slice(0, 7)}"]`);
    await snap(page, '05-calendar-before', { heroCell, sessions: sessionsList, month: heroMonth });
    // The group view: which nights work and which don't, straight from each cell's DateState.
    manifest.groupCells = await heroMonth.evaluate((month) =>
      Array.from(month.querySelectorAll<HTMLElement>('[data-testid="calendar-cell"]')).map((el) => {
        const b = el.getBoundingClientRect();
        return {
          date: el.dataset.date ?? '',
          state: el.dataset.state ?? '',
          rect: { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) },
        };
      }),
    );
    const states = new Set(manifest.groupCells.map((c) => c.state));
    if (!states.has('not-enough')) console.warn("  ! no \"can't happen\" night in the hero month; the video's second beat will be empty");
    if (!['enough', 'everyone', 'enough-maybe-everyone'].some((st) => states.has(st))) {
      console.warn('  ! no night that works in the hero month; the video\'s first beat will be empty');
    }

    // The whole top suggestion, expanded, with its Schedule button in frame.
    await scrollTo(page, topRow, 140);
    const rowCount = Math.min(await rows.count(), 5);
    const rowTargets: Record<string, Locator> = { top: topRow, scheduleButton: scheduleBtn };
    for (let i = 0; i < rowCount; i++) rowTargets[`row${i + 1}`] = rows.nth(i);
    await snap(page, '04-schedule', rowTargets);

    step('Shot 5: confirm the session');
    await scheduleBtn.click(); // already in view, so this doesn't scroll
    const modal = page.locator('[data-testid="session-details-modal"]');
    const submit = page.locator('[data-testid="session-details-submit"]');
    await submit.waitFor();
    await snap(page, '05-dialog', { modal, submit });
    await submit.click();
    await modal.waitFor({ state: 'hidden' });
    const scheduledToast = page.getByRole('status').filter({ hasText: /scheduled/i });
    await scheduledToast.waitFor();
    const heroLabel = new Date(`${heroDate}T12:00:00`).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
    const newSession = sessionsList.locator(':scope > *').filter({ hasText: heroLabel });
    await newSession.waitFor();
    await page.evaluate((y) => window.scrollTo(0, y), calendarY);
    await page.mouse.move(2, 2);
    await snap(page, '05-calendar-after', { heroCell, toast: scheduledToast, sessions: sessionsList, newSession });

    manifest.generatedAt = new Date().toISOString();
    const json = JSON.stringify(manifest, null, 2);
    fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), `${json}\n`);
    fs.writeFileSync(path.join(OUT_DIR, 'manifest.js'), `window.STILLS = ${json};\n`);
    console.log(`\nDone: ${Object.keys(manifest.shots).length} stills in ${path.relative(ROOT, OUT_DIR)}`);
  } finally {
    await browser?.close();
    stopDevServer(child);
  }
}

main().catch((e) => {
  console.error(`\n✗ ${(e as Error).message ?? e}`);
  process.exit(1);
});
