import type { Metadata, Viewport } from 'next';
import { Inter, Newsreader, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const newsreader = Newsreader({ subsets: ['latin'], variable: '--font-newsreader' });
const jetbrainsMono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono' });

export const metadata: Metadata = {
  title: 'QMMA Interactive Hung Gar Learning Center',
  description:
    'Scientific Hung Gar Kung Fu training portal, dynamic workout builder, and progression tracker for Quam Mixed Martial Arts.',
  manifest: '/manifest.json',
  icons: {
    icon: '/brand/tiger-crane-seal.png',
    apple: '/brand/hung-gar-crest.png',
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
