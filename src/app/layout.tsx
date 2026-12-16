import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });

export const metadata: Metadata = {
  title: 'DuoSync - Listen Together',
  description: 'Real-time synchronized Spotify listening for up to five people',
  keywords: ['spotify', 'music', 'sync', 'listen together', 'party', 'duo'],
  authors: [{ name: 'DuoSync' }],
  openGraph: {
    title: 'DuoSync - Listen Together',
    description: 'Real-time synchronized Spotify listening for up to five people',
    type: 'website',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${inter.variable} font-sans`}>
      <head>
        <link rel="preconnect" href="https://sdk.scdn.co" />
        <link rel="dns-prefetch" href="https://api.spotify.com" />
        <link rel="dns-prefetch" href="https://accounts.spotify.com" />
      </head>
      <body className="min-h-screen bg-spotify-dark text-white">
        {children}
      </body>
    </html>
  );
}