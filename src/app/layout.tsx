import type { Metadata } from "next";
import Script from "next/script";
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
    default: "KelasKuy - Belajar & Tryout CAT CPNS, Kedinasan, UTBK",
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
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/icon.png", type: "image/png", sizes: "512x512" },
    ],
    shortcut: "/favicon.ico",
    apple: "/apple-icon.png",
  },
  openGraph: {
    type: "website",
    locale: "id_ID",
    url: siteUrl,
    siteName: "KelasKuy",
    title: "KelasKuy - Belajar & Tryout CAT CPNS, Kedinasan, UTBK",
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
    title: "KelasKuy - Belajar & Tryout CAT CPNS, Kedinasan, UTBK",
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
  const gaMeasurementId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || "GTM-M6DG5BNZ";
  const isGtmTag = gaMeasurementId.startsWith("GTM-");

  return (
    <html lang="id" suppressHydrationWarning>
      <body
        className={`${plusJakartaSans.variable} ${inter.variable} antialiased min-h-screen bg-background text-foreground transition-colors duration-300 font-sans`}
      >
        {gaMeasurementId && (
          <>
            <Script
              src={
                isGtmTag
                  ? `https://www.googletagmanager.com/gtm.js?id=${gaMeasurementId}`
                  : `https://www.googletagmanager.com/gtag/js?id=${gaMeasurementId}`
              }
              strategy="afterInteractive"
            />
            <Script id="google-analytics" strategy="afterInteractive">
              {isGtmTag
                ? `
                  window.dataLayer = window.dataLayer || [];
                  function gtag(){dataLayer.push(arguments);}
                  gtag('js', new Date());
                `
                : `
                  window.dataLayer = window.dataLayer || [];
                  function gtag(){dataLayer.push(arguments);}
                  gtag('js', new Date());
                  gtag('config', '${gaMeasurementId}');
                `}
            </Script>
          </>
        )}
        <Providers>
          {children}
        </Providers>
      </body>
    </html>
  );
}
