import type { Page } from '@playwright/test';

export const installStandaloneMode = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
    Object.defineProperty(window.navigator, 'standalone', {
      configurable: true,
      get: () => true,
    });
    const originalMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => {
      const result = originalMatchMedia(query);
      if (query === '(display-mode: standalone)') {
        Object.defineProperty(result, 'matches', {
          configurable: true,
          get: () => true,
        });
      }
      return result;
    };
  });
};
