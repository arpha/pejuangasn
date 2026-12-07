import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'KelasKuy',
    short_name: 'KelasKuy',
    description: 'Platform belajar dan simulasi tryout CAT CPNS, PPPK, Tes Kedinasan, dan UTBK-SNBT.',
    start_url: '/',
    display: 'standalone',
    background_color: '#090D16',
    theme_color: '#4f46e5',
    icons: [
      {
        src: '/icon.png',
        sizes: '512x512',
        type: 'image/png',
      },
      {
        src: '/apple-icon.png',
        sizes: '180x180',
        type: 'image/png',
      },
    ],
  };
}
