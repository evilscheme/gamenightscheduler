/**
 * Sanitize a callback URL to prevent open-redirect attacks.
 * Only allows relative paths (starting with `/`) that are not
 * protocol-relative (`//`) or backslash-relative (`/\`), both of
 * which browsers resolve to external hosts.
 */
export function safeCallbackUrl(raw: string | null, fallback = '/dashboard'): string {
  if (!raw) return fallback;
  if (raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\')) {
    return raw;
  }
  return fallback;
}

const DEFAULT_SITE_URL = 'http://localhost:3000';

/**
 * The site's public origin, from NEXT_PUBLIC_APP_URL, with any trailing
 * slash removed. Build absolute URLs as `${getSiteUrl()}/path`: a value set
 * with a trailing slash would otherwise produce `https://host//path`, which
 * is what the production sitemap and robots.txt were serving.
 */
export function getSiteUrl(raw: string | undefined = process.env.NEXT_PUBLIC_APP_URL): string {
  const trimmed = raw?.trim().replace(/\/+$/, '');
  return trimmed || DEFAULT_SITE_URL;
}
