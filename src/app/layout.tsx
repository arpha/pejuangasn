import type { Metadata } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import "katex/dist/katex.min.css";
import Providers from "@/components/providers";
import { getSiteUrl } from "@/lib/site-url";

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta-sans",
  subsets: ["latin"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const siteUrl = getSiteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "KelasKuy - Media Pembelajaran & Tryout CAT SKD CPNS, Kedinasan & UTBK",
    template: "%s | KelasKuy",
  },
  description:
    "Platform belajar dan simulasi tryout CAT SKD CPNS, PPPK, Tes Kedinasan, Rekrutmen Perusahaan, dan UTBK-SNBT terlengkap dengan materi terstruktur dan pembahasan detail.",
  keywords: [
    "KelasKuy",
    "Tryout CAT CPNS",
    "SKD CPNS",
    "PPPK",
    "Tes Kedinasan",
    "UTBK SNBT",
    "Latihan Soal CPNS",
    "Simulasi CAT BKN",
    "Bimbel CPNS Online",
  ],
  authors: [{ name: "KelasKuy" }],
  creator: "KelasKuy",
  publisher: "KelasKuy",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "id_ID",
    url: siteUrl,
    siteName: "KelasKuy",
    title: "KelasKuy - Media Pembelajaran & Tryout CAT SKD CPNS, Kedinasan & UTBK",
    description:
      "Platform belajar dan simulasi tryout CAT SKD CPNS, PPPK, Tes Kedinasan, Rekrutmen Perusahaan, dan UTBK-SNBT terlengkap dengan materi terstruktur dan pembahasan detail.",
    images: [
      {
        url: "/logo-full.png",
        width: 1200,
        height: 630,
        alt: "KelasKuy - Platform Belajar & Tryout CAT",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "KelasKuy - Media Pembelajaran & Tryout CAT SKD CPNS, Kedinasan & UTBK",
    description:
      "Platform belajar dan simulasi tryout CAT SKD CPNS, PPPK, Tes Kedinasan, Rekrutmen Perusahaan, dan UTBK-SNBT terlengkap.",
    images: ["/logo-full.png"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || undefined,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" suppressHydrationWarning>
      <body
        className={`${plusJakartaSans.variable} ${inter.variable} antialiased min-h-screen bg-background text-foreground transition-colors duration-300 font-sans`}
      >
        <Providers>
          {children}
        </Providers>
      </body>
    </html>
  );
}
