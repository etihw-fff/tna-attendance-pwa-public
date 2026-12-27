import type { ReactNode } from 'react';

export const metadata = {
  title: 'TNA - admin',
  description: 'TNAは勤怠管理用PWAアプリの管理画面です。',
  applicationName: 'TNA Admin',
  manifest: '/admin-manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'TNA Admin',
    statusBarStyle: 'black',
  },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return children;
}
