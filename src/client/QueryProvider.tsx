'use client';

import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { getAppQueryClient } from './queryClient';

export function AppQueryProvider({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={getAppQueryClient()}>
      {children}
    </QueryClientProvider>
  );
}
