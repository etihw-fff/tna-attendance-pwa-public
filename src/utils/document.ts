const DEFAULT_VISIBLE_BOTTOM_GAP = 14;
const MIN_VISIBLE_BOTTOM = 240;
const TOP_FIELD_GAP = 12;
const FIELD_ADJUST_THRESHOLD = 4;
const ELEMENT_ADJUST_THRESHOLD = 3;
const MAX_KEYBOARD_OFFSET = 520;
const FIELD_ADJUST_DELAYS_MS = [120, 320, 560];
const KEYBOARD_RESET_DELAYS_MS = [80, 280];

type VisualViewportMetrics = {
  height: number;
  offsetTop: number;
  layoutHeight: number;
};

export type ScrollElementOptions = {
  gap?: number;
  topGap?: number;
  behavior?: ScrollBehavior;
  delay?: number;
};

export function isFormControlFocused(): boolean {
  if (typeof document === 'undefined') return false;
  const tagName = document.activeElement?.tagName?.toLowerCase();
  return tagName === 'input' || tagName === 'textarea';
}

function getVisualViewportMetrics(): VisualViewportMetrics {
  if (typeof window === 'undefined')
    return { height: 0, offsetTop: 0, layoutHeight: 0 };
  const layoutHeight = Number(window.innerHeight || 0);
  const viewport = window.visualViewport;
  const height = Number(viewport?.height || layoutHeight || 0);
  const offsetTop = Number(viewport?.offsetTop || 0);
  return { height, offsetTop, layoutHeight };
}

function getKeyboardOffset(): number {
  const { height, offsetTop, layoutHeight } = getVisualViewportMetrics();
  if (!layoutHeight || !height) return 0;
  return Math.max(0, Math.round(layoutHeight - height - offsetTop));
}

function getVisibleBottom(gap = DEFAULT_VISIBLE_BOTTOM_GAP): number {
  const { height, offsetTop, layoutHeight } = getVisualViewportMetrics();
  const bottom =
    Number(height || layoutHeight || 0) + Number(offsetTop || 0) - gap;
  return Math.max(MIN_VISIBLE_BOTTOM, Math.round(bottom));
}

export function updateKeyboardState(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const focused = isFormControlFocused();
  const keyboardOffset = focused
    ? Math.min(getKeyboardOffset(), MAX_KEYBOARD_OFFSET)
    : 0;

  document.documentElement.style.setProperty(
    '--tna-keyboard-offset',
    `${keyboardOffset}px`,
  );
  document.documentElement.dataset.tnaKeyboard = focused ? 'open' : 'closed';
}

function getVisibleTop(gap: number): number {
  const header = document.querySelector('[data-tna-overlay-header]');
  if (!header) return gap;
  return Math.max(gap, header.getBoundingClientRect().bottom + gap);
}

function getScrollableParent(
  target: Element | null | undefined,
): Element | null {
  if (!target || typeof target.closest !== 'function') return null;
  return target.closest('.tna-scrollable, [data-tna-sheet-scroll-area]');
}

function adjustScrollableField(target: Element | null | undefined): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  if (!target || typeof target.getBoundingClientRect !== 'function') return;
  if (target.closest?.('[data-tna-login-panel]')) return;
  const scrollParent = getScrollableParent(target);
  if (!scrollParent) return;

  const rect = target.getBoundingClientRect();
  const panel = target.closest?.('[data-tna-keyboard-panel]');
  const panelRect = panel?.getBoundingClientRect?.();
  const bottomLimit = getVisibleBottom(6);
  const topLimit = getVisibleTop(TOP_FIELD_GAP);
  let delta = 0;

  // Keep the whole form panel above the keyboard. The focused input itself is
  // not used as the scroll target, otherwise display-name / login-name / PIN
  // fields land at slightly different vertical positions.
  if (panelRect && panelRect.height > 0) {
    if (panelRect.bottom > bottomLimit) {
      delta = panelRect.bottom - bottomLimit;
    } else if (panelRect.top < topLimit) {
      delta = panelRect.top - topLimit;
    }
  } else if (rect.bottom > bottomLimit) {
    delta = rect.bottom - bottomLimit;
  } else if (rect.top < topLimit) {
    delta = rect.top - topLimit;
  }

  if (Math.abs(delta) <= FIELD_ADJUST_THRESHOLD) return;
  const maxScrollTop = Math.max(
    0,
    scrollParent.scrollHeight - scrollParent.clientHeight,
  );
  const nextScrollTop = Math.min(
    maxScrollTop,
    Math.max(0, scrollParent.scrollTop + delta),
  );
  if (Math.abs(nextScrollTop - scrollParent.scrollTop) < 3) return;
  scrollParent.scrollTo({ top: nextScrollTop, behavior: 'auto' });
}

function scheduleFieldAdjustment(target: Element | null | undefined): void {
  if (!target || target.closest?.('[data-tna-login-panel]')) return;
  const run = () => {
    updateKeyboardState();
    adjustScrollableField(target);
  };
  requestAnimationFrame(run);
  FIELD_ADJUST_DELAYS_MS.forEach((delay) => window.setTimeout(run, delay));
}

function adjustScrollableElement(
  element: Element | null | undefined,
  { gap = 16, topGap = 16, behavior = 'smooth' }: ScrollElementOptions = {},
): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  if (!element || typeof element.getBoundingClientRect !== 'function') return;

  const scrollParent = getScrollableParent(element);
  if (!scrollParent) return;

  const rect = element.getBoundingClientRect();
  const bottomLimit = getVisibleBottom(gap);
  const topLimit = getVisibleTop(topGap);
  let delta = 0;

  if (rect.bottom > bottomLimit) {
    delta = rect.bottom - bottomLimit;
  } else if (rect.top < topLimit) {
    delta = rect.top - topLimit;
  }

  if (Math.abs(delta) <= ELEMENT_ADJUST_THRESHOLD) return;
  const maxScrollTop = Math.max(
    0,
    scrollParent.scrollHeight - scrollParent.clientHeight,
  );
  const nextScrollTop = Math.min(
    maxScrollTop,
    Math.max(0, scrollParent.scrollTop + delta),
  );
  if (Math.abs(nextScrollTop - scrollParent.scrollTop) < 2) return;
  scrollParent.scrollTo({ top: nextScrollTop, behavior });
}

export function scrollElementIntoView(
  element: Element | null | undefined,
  options: ScrollElementOptions = {},
): void {
  if (typeof window === 'undefined') return;
  const delay = Number.isFinite(options.delay) ? Number(options.delay) : 190;
  window.setTimeout(() => {
    requestAnimationFrame(() => adjustScrollableElement(element, options));
  }, delay);
}

export function scrollFocusedControlIntoView(target?: Element | null): void {
  const resolvedTarget =
    target === undefined
      ? typeof document === 'undefined'
        ? null
        : document.activeElement
      : target;
  updateKeyboardState();
  if (resolvedTarget?.tagName?.toLowerCase?.() === 'select') return;
  if (resolvedTarget?.closest?.('[data-tna-login-panel]')) {
    updateKeyboardState();
    return;
  }
  scheduleFieldAdjustment(resolvedTarget);
}

export function resetViewportScroll(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  window.scrollTo(0, 0);
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
}

export function resetViewportScrollAfterKeyboard(): void {
  if (typeof window === 'undefined') return;
  requestAnimationFrame(() => updateKeyboardState());
  window.setTimeout(() => updateKeyboardState(), KEYBOARD_RESET_DELAYS_MS[0]);
  window.setTimeout(() => {
    updateKeyboardState();
    if (!isFormControlFocused()) resetViewportScroll();
  }, KEYBOARD_RESET_DELAYS_MS[1]);
}
