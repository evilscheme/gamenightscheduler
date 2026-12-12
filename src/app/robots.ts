import type { MetadataRoute } from 'next';
import { getSiteUrl } from '@/lib/url';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getSiteUrl();

  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/help', '/privacy', '/terms', '/login', '/games/join/'],
        disallow: ['/dashboard', '/games/', '/settings', '/admin', '/api/', '/auth', '/dev-login'],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
