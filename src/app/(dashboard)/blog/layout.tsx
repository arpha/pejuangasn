import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Blog & Panduan Belajar CPNS, Kedinasan',
  description:
    'Artikel tips lolos CPNS, PPPK, Tes Kedinasan, trik cepat TIU, TWK, TKP, dan strategi belajar tryout CAT terbaru dari KelasKuy.',
  alternates: {
    canonical: '/blog',
  },
};

export default function BlogLayout({ children }: { children: React.ReactNode }) {
  return children;
}
