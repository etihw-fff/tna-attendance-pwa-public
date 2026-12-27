import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export const expectNoHorizontalOverflow = async (page: Page): Promise<void> => {
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
    )
    .toBe(true);
};
