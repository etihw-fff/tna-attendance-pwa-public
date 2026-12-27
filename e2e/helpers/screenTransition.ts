import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

/** Wait until the depth entrance finishes before comparing viewport geometry. */
export async function waitForAuthenticatedScreenEntrance(page: Page) {
  const screen = page.locator('[data-tna-screen-transition="authenticated"]');
  await expect(screen).toBeVisible();
  await expect
    .poll(async () =>
      screen.evaluate((element) => {
        const transform = getComputedStyle(element).transform;
        const scale =
          transform === 'none' ? 1 : new DOMMatrixReadOnly(transform).a;
        return Math.abs(scale - 1) < 0.001;
      }),
    )
    .toBe(true);
}
