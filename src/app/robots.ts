import type { MetadataRoute } from 'next';
import { getSiteUrl } from '@/lib/site-url';

export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl();

  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/blog', '/blog/*', '/kontak', '/kebijakan-privasi', '/ketentuan-layanan'],
        disallow: [
          '/api/',
          '/admin/',
          '/dashboard/',
          '/profil/',
          '/materi/',
          '/latihan/',
          '/tryout/',
          '/login',
          '/register',
        ],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
