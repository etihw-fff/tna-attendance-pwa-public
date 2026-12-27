import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
} from 'motion/react';
import { X } from 'lucide-react';
import { motionEase } from '../constants';

type HostBottomSheetProps = {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  dismissDisabled?: boolean;
  initialHeight?: number;
};

function getViewportHeight() {
  return typeof window === 'undefined' ? 800 : window.innerHeight;
}

function SheetContent({
  open,
  onExitComplete,
  title,
  onClose,
  children,
  dismissDisabled = false,
  initialHeight = 520,
}: HostBottomSheetProps & { onExitComplete: () => void }) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const pointerStart = useRef<{
    id: number;
    y: number;
    time: number;
    height: number;
  } | null>(null);
  const dragY = useMotionValue(0);
  const reduceMotion = useReducedMotion();
  const [viewportHeight, setViewportHeight] = useState(getViewportHeight);
  const viewportWidthRef = useRef(
    typeof window === 'undefined' ? 0 : window.innerWidth,
  );
  const [expanded, setExpanded] = useState(false);
  const collapsedHeight = Math.min(initialHeight, viewportHeight * 0.78);
  const expandedHeight = Math.max(collapsedHeight, viewportHeight - 12);
  // Keep the sheet's lower edge anchored to the viewport while dragging up.
  // Translating the entire surface upwards exposes an empty strip underneath.
  const sheetHeight = useMotionValue(collapsedHeight);
  const layoutHeightsRef = useRef({ collapsedHeight, expandedHeight });
  const sheetTransition = useMemo(
    () =>
      reduceMotion ? { duration: 0 } : { duration: 0.3, ease: motionEase },
    [reduceMotion],
  );

  useEffect(() => {
    // Keyboard and native month-picker viewport changes must not move the sheet.
    // Only recalculate its snap points when the viewport width actually changes.
    const update = () => {
      if (Math.abs(window.innerWidth - viewportWidthRef.current) < 2) return;
      viewportWidthRef.current = window.innerWidth;
      setViewportHeight(getViewportHeight());
    };
    window.addEventListener('resize', update);
    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    // Prevent focus scrolling the clipped overlay and cancelling the slide-in.
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener('resize', update);
      previousFocus?.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const previous = layoutHeightsRef.current;
    if (
      previous.collapsedHeight === collapsedHeight &&
      previous.expandedHeight === expandedHeight
    )
      return;
    layoutHeightsRef.current = { collapsedHeight, expandedHeight };
    // Only apply new snap dimensions when the actual viewport dimensions change.
    // Expanded/collapsed state changes animate separately from the drag position.
    sheetHeight.stop();
    sheetHeight.set(expanded ? expandedHeight : collapsedHeight);
  }, [collapsedHeight, expandedHeight, expanded, sheetHeight]);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !dismissDisabled) onClose();
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [dismissDisabled, onClose]);

  const snapAfterDrag = (movement: number, velocity: number) => {
    let nextExpanded = expanded;
    if (expanded) {
      if (movement > 75 || velocity > 500) nextExpanded = false;
    } else if (movement < -80 || velocity < -650) {
      nextExpanded = true;
    } else if (!dismissDisabled && (movement > 110 || velocity > 650)) {
      onClose();
      return;
    }
    setExpanded(nextExpanded);
    // Animate the bottom-anchored height from the exact dragged height.
    // Never translate the surface upwards during expansion.
    void animate(
      sheetHeight,
      nextExpanded ? expandedHeight : collapsedHeight,
      sheetTransition,
    );
    void animate(dragY, 0, sheetTransition);
  };

  const startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    dragY.stop();
    dragY.set(0);
    sheetHeight.stop();
    pointerStart.current = {
      id: event.pointerId,
      y: event.clientY,
      time: performance.now(),
      height: sheetHeight.get(),
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = pointerStart.current;
    if (!start || event.pointerId !== start.id) return;
    const movement = event.clientY - start.y;
    if (expanded || movement < 0 || start.height > collapsedHeight + 1) {
      // Resize the actual panel from its bottom edge in both snap directions.
      // A negative translateY leaves the area below the panel uncovered.
      sheetHeight.set(
        Math.max(
          collapsedHeight,
          Math.min(expandedHeight, start.height - movement),
        ),
      );
      dragY.set(0);
    } else {
      // Retain the existing downward swipe-to-dismiss interaction.
      sheetHeight.set(collapsedHeight);
      dragY.set(Math.min(viewportHeight, Math.max(0, movement)));
    }
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = pointerStart.current;
    if (!start || event.pointerId !== start.id) return;
    pointerStart.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const movement = event.clientY - start.y;
    const seconds = Math.max(0.016, (performance.now() - start.time) / 1000);
    snapAfterDrag(movement, movement / seconds);
  };

  const cancelDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerStart.current?.id !== event.pointerId) return;
    pointerStart.current = null;
    void animate(
      sheetHeight,
      expanded ? expandedHeight : collapsedHeight,
      sheetTransition,
    );
    void animate(dragY, 0, sheetTransition);
  };

  return (
    <div
      className={`fixed inset-0 z-50 overflow-hidden ${open ? 'tna-host-sheet-overlay-open' : ''}`}
      data-tna-host-sheet-overlay
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="シートの外側を閉じる"
        className={`absolute inset-0 h-full w-full bg-black/65 ${open ? '' : 'tna-host-backdrop-close'}`}
        onClick={() => {
          if (!dismissDisabled) onClose();
        }}
      />
      <motion.div
        className="absolute right-0 bottom-0 left-0"
        style={{ height: sheetHeight }}
      >
        <div
          data-tna-host-sheet-enter
          className={`${open ? 'tna-host-sheet-enter' : 'tna-host-sheet-exit'} h-full`}
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget && !open) onExitComplete();
          }}
        >
          <motion.section
            ref={sectionRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            data-tna-host-bottom-sheet
            data-sheet-expanded={expanded ? 'true' : 'false'}
            onKeyDown={(event) => {
              if (event.key !== 'Tab') return;
              const focusables =
                sectionRef.current?.querySelectorAll<HTMLElement>(
                  'button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])',
                );
              if (!focusables?.length) return;
              const first = focusables[0];
              const last = focusables[focusables.length - 1];
              if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
              } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
              }
            }}
            className="flex h-full flex-col overflow-hidden rounded-t-[2rem] border border-white/15 bg-neutral-900 shadow-[0_-20px_70px_rgba(0,0,0,0.55)]"
            style={{ y: dragY }}
          >
            <div
              data-tna-sheet-drag-handle
              className="relative flex h-16 shrink-0 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
              onPointerDown={startDrag}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={cancelDrag}
            >
              <div className="absolute top-2.5 h-1.5 w-10 rounded-full bg-white/30" />
              <h2
                id={titleId}
                className="px-12 text-sm font-bold tracking-[0.035em]"
              >
                {title}
              </h2>
              <button
                ref={closeRef}
                type="button"
                aria-label="閉じる"
                disabled={dismissDisabled}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={onClose}
                className="absolute top-3 right-4 grid h-10 w-10 place-items-center text-white/85 focus-visible:rounded-xl focus-visible:outline-2 focus-visible:outline-white disabled:opacity-40"
              >
                <X className="h-6 w-6" aria-hidden="true" />
              </button>
            </div>
            <div
              data-tna-sheet-scroll-area
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-2 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
              style={{
                maxHeight: expanded
                  ? viewportHeight - 76
                  : collapsedHeight - 64,
              }}
            >
              {children}
            </div>
          </motion.section>
        </div>
      </motion.div>
    </div>
  );
}

export function HostBottomSheet({ open, ...props }: HostBottomSheetProps) {
  const [previousOpen, setPreviousOpen] = useState(open);
  const [exitFinished, setExitFinished] = useState(!open);

  // Adjust during render when the prop changes: no extra painted frame or effect.
  if (open !== previousOpen) {
    setPreviousOpen(open);
    if (open) setExitFinished(false);
  }

  if (exitFinished) return null;

  return (
    <SheetContent
      {...props}
      open={open}
      onExitComplete={() => setExitFinished(true)}
    />
  );
}
