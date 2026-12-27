import type { ReactNode } from 'react';

// Storybook-only presentation shell. Production AppShell checks PWA/device
// capabilities, which intentionally cannot be satisfied by a desktop Canvas.
export function AppShell({ children }: { children?: ReactNode }) {
  return (
    <div
      lang="ja"
      translate="no"
      className="notranslate h-[100lvh] w-[100dvw] overflow-hidden bg-neutral-950 text-white selection:bg-white selection:text-neutral-950"
    >
      <div className="relative flex h-[100lvh] w-full flex-col overflow-hidden bg-neutral-950">
        {children}
      </div>
    </div>
  );
}
