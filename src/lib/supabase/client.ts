import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@/types/database';
import { hasStoredSession } from './storedSession';

// --- Backend status callback registry ---

type StatusListener = (isError: boolean) => void;

const listeners = new Set<StatusListener>();

/**
 * Register a callback invoked when a Supabase request detects an outage
 * (network error or 5xx) or recovery (2xx). Returns an unsubscribe function.
 */
export function onSupabaseStatus(listener: StatusListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyListeners(isError: boolean) {
  listeners.forEach((fn) => fn(isError));
}

// --- Monitored fetch wrapper ---

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

/**
 * Throw instead of letting a signed-in user's database request run as `anon`.
 *
 * supabase-js sends the anon key whenever getSession() returns no session, and
 * getSession() also returns none when a token refresh fails, e.g. on a laptop
 * waking up before its network does. Those requests don't fail cleanly: most
 * tables raise 42501, but user_availability_defaults returns an empty list,
 * which then caches as "this user has no defaults".
 *
 * Throwing makes it an ordinary request failure, so reads are retried and the
 * retry asks for the session again. Signed-out visitors have no stored session
 * and still go through as `anon`.
 */
function refuseAnonymousFallback(url: string, init?: RequestInit) {
  if (!url.startsWith(`${supabaseUrl}/rest/v1/`)) return;
  const authorization = new Headers(init?.headers).get('Authorization');
  const isAnonymous = !authorization || authorization === `Bearer ${supabaseAnonKey}`;
  if (isAnonymous && hasStoredSession()) {
    throw new Error('Your sign-in is being renewed. Try again in a moment.');
  }
}

export function createMonitoredFetch(): typeof fetch {
  return async (input, init) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url;

    const isSupabaseRequest = url.startsWith(supabaseUrl);

    refuseAnonymousFallback(url, init);

    try {
      const response = await fetch(input, init);

      if (isSupabaseRequest) {
        if (response.status >= 500) {
          notifyListeners(true);
        } else if (response.ok) {
          notifyListeners(false);
        }
      }

      return response;
    } catch (error) {
      if (!isSupabaseRequest) throw error;

      // Retry once on network errors — Safari closes idle keep-alive
      // connections, so the first request after inactivity fails but
      // a retry on a fresh connection succeeds.
      try {
        const retryResponse = await fetch(input, init);

        if (retryResponse.status >= 500) {
          notifyListeners(true);
        } else if (retryResponse.ok) {
          notifyListeners(false);
        }

        return retryResponse;
      } catch (retryError) {
        notifyListeners(true);
        throw retryError;
      }
    }
  };
}

// --- Client factory ---

export function createClient() {
  return createBrowserClient<Database>(
    supabaseUrl,
    supabaseAnonKey,
    {
      global: {
        fetch: createMonitoredFetch(),
      },
    }
  );
}

// --- Shared browser client singleton ---

// Multiple GoTrueClient instances in one tab race on token refresh, so every
// browser-side consumer (hooks, pages, AuthContext) must share this instance.
// Only tests should call createClient() directly.
let browserClient: ReturnType<typeof createClient> | null = null;

export function getSupabaseClient() {
  if (!browserClient) {
    browserClient = createClient();
  }
  return browserClient;
}
