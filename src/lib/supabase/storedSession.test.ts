import { describe, it, expect, beforeEach } from 'vitest';
import { hasStoredSession } from './storedSession';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
const KEY = 'sb-test-auth-token';

function clearStorage() {
  document.cookie.split(';').forEach((cookie) => {
    document.cookie = `${cookie.split('=')[0].trim()}=; max-age=0; path=/`;
  });
  localStorage.clear();
}

describe('hasStoredSession', () => {
  beforeEach(clearStorage);

  it('is false when nothing is stored', () => {
    expect(hasStoredSession()).toBe(false);
  });

  it.each([KEY, `${KEY}.0`, `${KEY}.1`])('is true for the session cookie %s', (name) => {
    document.cookie = `${name}=value; path=/`;
    expect(hasStoredSession()).toBe(true);
  });

  it.each([`${KEY}-code-verifier`, `${KEY}-flows-code-verifier`, 'sb-other-auth-token'])(
    'ignores %s, which a signed-out visitor can have',
    (name) => {
      document.cookie = `${name}=value; path=/`;
      expect(hasStoredSession()).toBe(false);
    },
  );

  it('is true for a session in localStorage', () => {
    localStorage.setItem(KEY, '{}');
    expect(hasStoredSession()).toBe(true);
  });
});
