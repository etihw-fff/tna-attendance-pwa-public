import { useEffect } from 'react';
import {
  isFormControlFocused,
  resetViewportScroll,
  resetViewportScrollAfterKeyboard,
  scrollFocusedControlIntoView,
  updateKeyboardState,
} from '../utils/document';

type GlobalDocumentStyleProps = { ready?: boolean };

export function GlobalDocumentStyle({
  ready = true,
}: GlobalDocumentStyleProps = {}) {
  useEffect(() => {
    if (typeof document === 'undefined') return;

    updateKeyboardState();
    resetViewportScroll();

    const refreshViewportState = () => {
      updateKeyboardState();
      if (!isFormControlFocused()) resetViewportScroll();
    };

    const handleFocusIn = (event: FocusEvent) => {
      updateKeyboardState();
      const target = event.target instanceof Element ? event.target : null;
      if (target?.tagName?.toLowerCase() === 'select') return;
      scrollFocusedControlIntoView(target);
    };
    const handleFocusOut = () => resetViewportScrollAfterKeyboard();

    window.addEventListener('resize', refreshViewportState);
    window.addEventListener('orientationchange', refreshViewportState);
    window.addEventListener('focusin', handleFocusIn);
    window.addEventListener('focusout', handleFocusOut);
    window.visualViewport?.addEventListener('resize', refreshViewportState);
    window.visualViewport?.addEventListener('scroll', refreshViewportState);

    return () => {
      window.removeEventListener('resize', refreshViewportState);
      window.removeEventListener('orientationchange', refreshViewportState);
      window.removeEventListener('focusin', handleFocusIn);
      window.removeEventListener('focusout', handleFocusOut);
      window.visualViewport?.removeEventListener(
        'resize',
        refreshViewportState,
      );
      window.visualViewport?.removeEventListener(
        'scroll',
        refreshViewportState,
      );
    };
  }, []);

  useEffect(() => {
    if (!ready) {
      // A manual session recheck must not leave the screen black either.
      document.body.removeAttribute('data-tna-app-ready');
      return;
    }

    // Keep the first-HTML boot screen visible until its replacement is mounted
    // and has had an opportunity to paint. Do not use a fixed startup delay.
    let removalTimer: number | undefined;
    let paintFrame = 0;
    const readyFrame = window.requestAnimationFrame(() => {
      paintFrame = window.requestAnimationFrame(() => {
        document.body.dataset.tnaAppReady = 'true';
        removalTimer = window.setTimeout(() => {
          if (document.body.dataset.tnaAppReady === 'true') {
            document.body.dataset.tnaAppReady = 'removed';
          }
        }, 260);
      });
    });

    return () => {
      window.cancelAnimationFrame(readyFrame);
      window.cancelAnimationFrame(paintFrame);
      if (removalTimer !== undefined) window.clearTimeout(removalTimer);
    };
  }, [ready]);

  return null;
}
