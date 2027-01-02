import type { Metadata, Viewport } from 'next';
import { Inter, Newsreader, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const newsreader = Newsreader({ subsets: ['latin'], variable: '--font-newsreader' });
const jetbrainsMono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono' });

const PORTAL_TITLE = 'QMMA Interactive Hung Gar Learning Center';
const PORTAL_DESCRIPTION =
  'Scientific Hung Gar Kung Fu training portal, dynamic workout builder, and progression tracker for Quam Mixed Martial Arts.';

export const metadata: Metadata = {
  metadataBase: new URL('https://hunggarscience.com'),
  title: PORTAL_TITLE,
  description: PORTAL_DESCRIPTION,
  manifest: '/manifest.json',
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
  icons: {
    icon: '/brand/tiger-crane-seal.png',
    apple: '/brand/hung-gar-crest.png',
  },
  openGraph: {
    type: 'website',
    url: 'https://hunggarscience.com',
    siteName: 'QMMA Hung Gar Learning Center',
    title: PORTAL_TITLE,
    description: PORTAL_DESCRIPTION,
    images: [
      {
        url: '/brand/hung-gar-crest.png',
        width: 840,
        height: 428,
        alt: 'QMMA Hung Gar Crest',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: PORTAL_TITLE,
    description: PORTAL_DESCRIPTION,
    images: ['/brand/hung-gar-crest.png'],
  },
};

export const viewport: Viewport = {
  themeColor: '#B22222',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${newsreader.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-xuan font-sans text-sumi antialiased">
        {children}
      </body>
    </html>
  );
}
