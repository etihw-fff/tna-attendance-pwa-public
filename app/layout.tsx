import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import '../src/index.css';
import { AppQueryProvider } from '../src/client/QueryProvider';
import {
  BootLoaderVisual,
  bootLoaderCss,
} from '../src/features/app/BootLoaderVisual';

const appDescription = 'TNAは勤怠管理用のPWAアプリです。';
const robots: NonNullable<Metadata['robots']> = {
  index: false,
  follow: false,
  nocache: true,
  googleBot: {
    index: false,
    follow: false,
    noimageindex: true,
    'max-image-preview': 'none',
    'max-snippet': -1,
    'max-video-preview': -1,
  },
};

export const metadata: Metadata = {
  title: 'TNA',
  description: appDescription,
  applicationName: 'TNA',
  manifest: '/manifest.webmanifest',
  robots,
  appleWebApp: {
    capable: true,
    title: 'TNA',
    statusBarStyle: 'black',
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icons/icon-192.png', type: 'image/png', sizes: '192x192' },
      { url: '/icons/icon-512.png', type: 'image/png', sizes: '512x512' },
    ],
    shortcut: '/favicon.ico',
    apple: '/icons/apple-touch-icon.png',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0a0a0a',
  colorScheme: 'dark',
};

const appleStartupImages: ReadonlyArray<readonly [string, string]> = [
  [
    '/splash/iphone-se-1st-portrait.png',
    '(device-width: 320px) and (device-height: 568px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)',
  ],
  [
    '/splash/iphone-se-1st-landscape.png',
    '(device-width: 320px) and (device-height: 568px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)',
  ],
  [
    '/splash/iphone-6-7-8-se2-se3-portrait.png',
    '(device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)',
  ],
  [
    '/splash/iphone-6-7-8-se2-se3-landscape.png',
    '(device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)',
  ],
  [
    '/splash/iphone-6plus-7plus-8plus-portrait.png',
    '(device-width: 414px) and (device-height: 736px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)',
  ],
  [
    '/splash/iphone-6plus-7plus-8plus-landscape.png',
    '(device-width: 414px) and (device-height: 736px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)',
  ],
  [
    '/splash/iphone-x-xs-11pro-12mini-13mini-portrait.png',
    '(device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)',
  ],
  [
    '/splash/iphone-x-xs-11pro-12mini-13mini-landscape.png',
    '(device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)',
  ],
  [
    '/splash/iphone-xr-11-portrait.png',
    '(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)',
  ],
  [
    '/splash/iphone-xr-11-landscape.png',
    '(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)',
  ],
  [
    '/splash/iphone-xsmax-11promax-portrait.png',
    '(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)',
  ],
  [
    '/splash/iphone-xsmax-11promax-landscape.png',
    '(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)',
  ],
  [
    '/splash/iphone-12-13-14-portrait.png',
    '(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)',
  ],
  [
    '/splash/iphone-12-13-14-landscape.png',
    '(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)',
  ],
  [
    '/splash/iphone-12promax-13promax-14plus-portrait.png',
    '(device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)',
  ],
  [
    '/splash/iphone-12promax-13promax-14plus-landscape.png',
    '(device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)',
  ],
  [
    '/splash/iphone-14pro-15-16-portrait.png',
    '(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)',
  ],
  [
    '/splash/iphone-14pro-15-16-landscape.png',
    '(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)',
  ],
  [
    '/splash/iphone-14promax-15plus-15promax-16plus-portrait.png',
    '(device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)',
  ],
  [
    '/splash/iphone-14promax-15plus-15promax-16plus-landscape.png',
    '(device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)',
  ],
  [
    '/splash/iphone-air-portrait.png',
    '(device-width: 420px) and (device-height: 912px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)',
  ],
  [
    '/splash/iphone-air-landscape.png',
    '(device-width: 420px) and (device-height: 912px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)',
  ],
  [
    '/splash/iphone-16pro-portrait.png',
    '(device-width: 402px) and (device-height: 874px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)',
  ],
  [
    '/splash/iphone-16pro-landscape.png',
    '(device-width: 402px) and (device-height: 874px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)',
  ],
  [
    '/splash/iphone-16promax-portrait.png',
    '(device-width: 440px) and (device-height: 956px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)',
  ],
  [
    '/splash/iphone-16promax-landscape.png',
    '(device-width: 440px) and (device-height: 956px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)',
  ],
];

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const nonce = (await headers()).get('x-nonce') || undefined;
  const fontHref =
    'https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&family=Zen+Kaku+Gothic+New:wght@400;500;700&display=swap';

  // Standalone PWA boot code may add data-tna-boot-* to <html> before
  // React hydrates it, so the root attribute mismatch is intentional.
  // Browsers also hide nonce attribute values from DOM attribute reads; the
  // nonce-bearing script/style tags therefore need one-level hydration
  // suppression even though the server/client nonce is the same request value.
  return (
    <html
      lang="ja"
      translate="no"
      className="notranslate"
      suppressHydrationWarning
    >
      <head>
        <meta name="google" content="notranslate" />
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `
          (function() {
            // Keep the spinner's angle continuous across the static-to-app navigation.
            try {
              var stored = sessionStorage.getItem('tna-launch-spinner-origin');
              sessionStorage.removeItem('tna-launch-spinner-origin');
              var origin = Number(stored);
              var elapsed = Date.now() - origin;
              if (stored !== null && Number.isFinite(origin) && elapsed >= 0 && elapsed < 60000) {
                document.documentElement.setAttribute('data-tna-arrived-from-launch', 'true');
                document.documentElement.style.setProperty('--tna-spinner-phase', '-' + (elapsed % 750) + 'ms');
              }
            } catch (error) {
              // Storage restrictions do not prevent startup.
            }
          })();
        `,
          }}
        />
        <style
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `
          html, body { margin: 0; min-height: 100%; background: #0a0a0a; color: #fff; }
          /* Preserve the same loading image across the static-to-app navigation. */
          @view-transition { navigation: auto; }
          ::view-transition-old(root), ::view-transition-new(root) { animation: none; }
          ${bootLoaderCss}
          /* Experimental iOS 27 edge-blur mitigation with an unpainted
             fixed surface, leaving the visible header transparent. */
          .tna-ios-top-blur-shield {
            position: fixed;
            top: 0;
            right: 0;
            left: 0;
            height: 11px;
            z-index: 2147483647;
            pointer-events: none;
            background-color: #0a0a0a;
            -webkit-background-clip: text;
            background-clip: text;
          }

`,
          }}
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link rel="preload" href={fontHref} as="style" />
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `
          (function(){
            var href = ${JSON.stringify(fontHref)};
            var load = function(){
              if (document.querySelector('link[data-tna-fonts="true"]')) return;
              var link = document.createElement('link');
              link.rel = 'stylesheet';
              link.href = href;
              link.setAttribute('data-tna-fonts', 'true');
              document.head.appendChild(link);
            };
            if ('requestIdleCallback' in window) window.requestIdleCallback(load, { timeout: 1200 });
            else window.setTimeout(load, 120);
          })();
        `,
          }}
        />
        {appleStartupImages.map(([href, media]) => (
          <link
            key={href}
            rel="apple-touch-startup-image"
            href={`${href}?v=20261105-unified1`}
            media={media}
          />
        ))}
      </head>
      <body translate="no" className="notranslate">
        <div
          className="tna-ios-top-blur-shield"
          data-tna-ios-top-blur-shield
          aria-hidden="true"
        />
        <BootLoaderVisual />
        <div id="root">
          <AppQueryProvider>{children}</AppQueryProvider>
        </div>
      </body>
    </html>
  );
}
