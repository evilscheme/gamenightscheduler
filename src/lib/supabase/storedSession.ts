/** The key auth-js derives from the project URL when no `storageKey` is set. */
function authStorageKey(): string {
  const ref = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split('.')[0];
  return `sb-${ref}-auth-token`;
}

/**
 * Whether this browser holds a Supabase session, valid or not.
 *
 * auth-js keeps the stored session when a refresh fails for a transient reason
 * and deletes it when the session is really over. So "stored, but getSession()
 * returned null" means signed in with a refresh pending, not signed out.
 *
 * Matches cookie names exactly: @supabase/ssr stores the session under the key
 * itself or in `.0`, `.1`… chunks, while `<key>-code-verifier` and friends are
 * left behind by an OAuth attempt a signed-out visitor never finished.
 */
export function hasStoredSession(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const key = authStorageKey();
    const inCookies = document.cookie.split(';').some((cookie) => {
      const name = cookie.split('=')[0].trim();
      return name === key || (name.startsWith(`${key}.`) && /^\d+$/.test(name.slice(key.length + 1)));
    });
    // @supabase/supabase-js without ssr falls back to localStorage
    return inCookies || localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}
