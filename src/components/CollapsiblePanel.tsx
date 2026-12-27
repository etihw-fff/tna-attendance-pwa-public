import { motionEase } from '../constants';
import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { AnimatePresence, motion, useIsPresent } from 'motion/react';

export type CollapsiblePanelProps = {
  open: boolean;
  children: ReactNode;
  className?: string;
  innerClassName?: string;
  marginTop?: number;
  duration?: number;
  onOpenComplete?: () => void;
};

type CollapsibleMotionContentProps = Omit<CollapsiblePanelProps, 'open'>;

const BOTTOM_EDGE_THRESHOLD = 24;

const readAnimatedBlockHeight = (element: HTMLElement): number => {
  const rect = element.getBoundingClientRect();
  const marginTop = Number.parseFloat(
    window.getComputedStyle(element).marginTop,
  );
  return rect.height + (Number.isFinite(marginTop) ? marginTop : 0);
};

function CollapsibleMotionContent({
  children,
  className = '',
  innerClassName = '',
  marginTop = 12,
  duration = 0.28,
  onOpenComplete,
}: CollapsibleMotionContentProps) {
  const isPresent = useIsPresent();
  const panelRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (isPresent || typeof window === 'undefined') return;

    const panel = panelRef.current;
    if (!panel?.closest('[data-tna-stabilize-bottom-collapse="true"]')) return;

    const scrollParent = panel.closest('.tna-scrollable');
    if (!(scrollParent instanceof HTMLElement)) return;

    const initialMaxScroll = Math.max(
      0,
      scrollParent.scrollHeight - scrollParent.clientHeight,
    );
    if (initialMaxScroll - scrollParent.scrollTop > BOTTOM_EDGE_THRESHOLD)
      return;

    const initialScrollTop = scrollParent.scrollTop;
    const initialBlockHeight = readAnimatedBlockHeight(panel);
    let frame = 0;

    const syncScrollToCollapse = () => {
      const currentPanel = panelRef.current;
      if (!currentPanel) return;

      const currentBlockHeight = readAnimatedBlockHeight(currentPanel);
      const collapsedHeight = Math.max(
        0,
        initialBlockHeight - currentBlockHeight,
      );
      const desiredScrollTop = Math.max(0, initialScrollTop - collapsedHeight);
      const currentMaxScroll = Math.max(
        0,
        scrollParent.scrollHeight - scrollParent.clientHeight,
      );

      scrollParent.scrollTop = Math.min(desiredScrollTop, currentMaxScroll);
      frame = window.requestAnimationFrame(syncScrollToCollapse);
    };

    frame = window.requestAnimationFrame(syncScrollToCollapse);
    return () => window.cancelAnimationFrame(frame);
  }, [isPresent]);

  return (
    <motion.div
      ref={panelRef}
      initial={{ height: 0, opacity: 0, marginTop: 0 }}
      animate={{ height: 'auto', opacity: 1, marginTop }}
      exit={{ height: 0, opacity: 1, marginTop: 0 }}
      transition={{
        duration,
        ease: motionEase,
      }}
      aria-hidden={!isPresent}
      onAnimationComplete={() => {
        if (isPresent) onOpenComplete?.();
      }}
      className={`overflow-hidden [overflow-anchor:none] ${className}`}
    >
      <div className={innerClassName}>{children}</div>
    </motion.div>
  );
}

export function CollapsiblePanel({
  open,
  children,
  className = '',
  innerClassName = '',
  marginTop = 12,
  duration = 0.28,
  onOpenComplete,
}: CollapsiblePanelProps) {
  return (
    <AnimatePresence initial={false}>
      {open ? (
        <CollapsibleMotionContent
          className={className}
          innerClassName={innerClassName}
          marginTop={marginTop}
          duration={duration}
          onOpenComplete={onOpenComplete}
        >
          {children}
        </CollapsibleMotionContent>
      ) : null}
    </AnimatePresence>
  );
}
