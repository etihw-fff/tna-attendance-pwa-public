import { QueryClient } from '@tanstack/react-query';

const createAppQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
      mutations: {
        retry: false,
      },
    },
  });

let browserQueryClient: QueryClient | undefined;

export const getAppQueryClient = (): QueryClient => {
  if (typeof window === 'undefined') return createAppQueryClient();
  browserQueryClient ??= createAppQueryClient();
  return browserQueryClient;
};

export const clearAdminQueryCache = (): void => {
  if (typeof window === 'undefined') return;
  getAppQueryClient().removeQueries({ queryKey: ['admin'] });
};
