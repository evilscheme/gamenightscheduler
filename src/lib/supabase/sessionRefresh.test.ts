/**
 * Runs the real @supabase/ssr browser client against a fake server, because the
 * bug lived in how the library, its cookie storage and our fetch wrapper
 * combine: around a token refresh, a signed-in user's requests went out with
 * the anon key and the database refused them.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createBrowserClient } from '@supabase/ssr';

const URL_ = 'https://test.supabase.co';
const ANON_KEY = 'test-anon-key';
const KEY = 'sb-test-auth-token';

const nowSeconds = () => Math.floor(Date.now() / 1000);

function storeSession(session: { access_token: string; refresh_token: string; expires_at: number }) {
  const json = JSON.stringify({ ...session, token_type: 'bearer', expires_in: 3600, user: { id: 'u1' } });
  document.cookie = `${KEY}=${encodeURIComponent(json)}; path=/`;
}

function clearCookies() {
  document.cookie.split(';').forEach((cookie) => {
    document.cookie = `${cookie.split('=')[0].trim()}=; max-age=0; path=/`;
  });
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const refreshed = () =>
  json({
    access_token: 'new',
    refresh_token: 'r-new',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: nowSeconds() + 3600,
    user: { id: 'u1' },
  });

/** Authorization header of every database request that reached the server. */
let restAuthorizations: (string | null)[];
let refreshCount: number;
let onRefresh: (attempt: number) => Promise<Response>;

/** A client like the one in ./client.ts; each stands for one tab, sharing cookies. */
async function openTab() {
  const { createMonitoredFetch } = await import('./client');
  return createBrowserClient(URL_, ANON_KEY, {
    isSingleton: false,
    auth: { autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: createMonitoredFetch() },
  });
}

describe('database requests around a token refresh', () => {
  beforeEach(() => {
    vi.resetModules();
    process.env.NEXT_PUBLIC_SUPABASE_URL = URL_;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ANON_KEY;
    clearCookies();
    restAuthorizations = [];
    refreshCount = 0;
    vi.stubGlobal('fetch', async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/auth/v1/token')) return onRefresh(++refreshCount);
      if (url.includes('/rest/v1/')) {
        restAuthorizations.push(new Headers(init?.headers).get('Authorization'));
        return json([]);
      }
      return json({});
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    clearCookies();
  });

  it('keeps both tabs signed in when they refresh at the same moment', async () => {
    // Opened with a valid session, which then expires, like tabs left in the background.
    storeSession({ access_token: 'old', refresh_token: 'r-old', expires_at: nowSeconds() + 3600 });
    const tabs = await Promise.all([openTab(), openTab()]);
    await Promise.all(tabs.map((tab) => tab.auth.getSession()));
    storeSession({ access_token: 'old', refresh_token: 'r-old', expires_at: nowSeconds() - 60 });

    // Like Supabase within its reuse window: both refreshes succeed, one lands later.
    onRefresh = async (attempt) => {
      await new Promise((resolve) => setTimeout(resolve, attempt * 20));
      return refreshed();
    };

    const results = await Promise.all(tabs.map((tab) => tab.from('games').select('id')));

    expect(refreshCount).toBe(2);
    expect(results.map((r) => r.error)).toEqual([null, null]);
    expect(restAuthorizations).toEqual(['Bearer new', 'Bearer new']);
  });

  it('holds requests back while the refresh cannot get through, then recovers', async () => {
    storeSession({ access_token: 'old', refresh_token: 'r-old', expires_at: nowSeconds() + 3600 });
    const tab = await openTab();
    await tab.auth.getSession();
    storeSession({ access_token: 'old', refresh_token: 'r-old', expires_at: nowSeconds() - 60 });
    onRefresh = async () => {
      throw new TypeError('Failed to fetch');
    };

    vi.useFakeTimers();
    // auth-js keeps trying for up to 30s before getSession() gives up.
    const offline = tab.from('games').select('id').retry(false).then((result) => result);
    await vi.advanceTimersByTimeAsync(35_000);
    const { data, error } = await offline;

    expect(refreshCount).toBeGreaterThan(0);
    expect(data).toBeNull();
    expect(error?.message).toMatch(/sign-in is being renewed/i);
    expect(restAuthorizations).toEqual([]);

    // Back online. auth-js remembers the failure for a minute, then renews.
    onRefresh = async () => refreshed();
    await vi.advanceTimersByTimeAsync(61_000);
    const online = await tab.from('games').select('id');

    expect(online.error).toBeNull();
    expect(restAuthorizations).toEqual(['Bearer new']);
  });

  it('still sends signed-out requests with the anon key', async () => {
    const tab = await openTab();
    const { error } = await tab.from('games').select('id');

    expect(error).toBeNull();
    expect(restAuthorizations).toEqual([`Bearer ${ANON_KEY}`]);
  });

  it('goes back to the anon key once the server ends the session', async () => {
    storeSession({ access_token: 'old', refresh_token: 'r-old', expires_at: nowSeconds() - 60 });
    onRefresh = async () => json({ code: 'refresh_token_not_found', message: 'Invalid Refresh Token' }, 400);
    const tab = await openTab();

    const { data } = await tab.auth.getSession();
    expect(data.session).toBeNull();

    await tab.from('games').select('id');
    expect(restAuthorizations).toEqual([`Bearer ${ANON_KEY}`]);
  });
});
