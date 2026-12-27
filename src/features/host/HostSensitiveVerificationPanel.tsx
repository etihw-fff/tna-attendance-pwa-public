import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import { CollapsiblePanel } from '../../components/CollapsiblePanel';
import { reauthenticateHost } from '../../utils/apiClient';
import { PinInput } from '../../components/PinInput';
import { VisibilityToggleButton } from '../../components/VisibilityToggleButton';
import { DangerButton, GhostButton, PrimaryButton } from '../../components/ui';
import {
  flatInsetPanelClass,
  plainStatusErrorClass,
} from '../../components/layoutClassNames';
import { scrollElementIntoView } from '../../utils/document';
import { PIN_LENGTH, isValidPinText } from '../../utils/pinContract';

export type HostSensitiveVerificationPanelProps = {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  onVerified: () => void | Promise<void>;
  onCancel: () => void;
  onOpenComplete?: () => void;
};

type HostSensitiveVerificationContentProps = Omit<
  HostSensitiveVerificationPanelProps,
  'open'
> & {
  resetRef: MutableRefObject<(() => void) | null>;
  verificationGenerationRef: MutableRefObject<number>;
};

function HostSensitiveVerificationContent({
  title,
  description,
  confirmLabel,
  danger = false,
  onVerified,
  onCancel,
  resetRef,
  verificationGenerationRef,
}: HostSensitiveVerificationContentProps) {
  const mountedRef = useRef(false);
  const [pin, setPin] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [isPending, setIsPending] = useState(false);

  useLayoutEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const resetVerificationState = useCallback(() => {
    setPin('');
    setVisible(false);
    setError('');
    setIsPending(false);
  }, []);

  useLayoutEffect(() => {
    resetRef.current = resetVerificationState;
    return () => {
      if (resetRef.current === resetVerificationState) resetRef.current = null;
    };
  }, [resetRef, resetVerificationState]);

  const confirm = async () => {
    if (isPending) return;
    setError('');
    if (!isValidPinText(pin)) {
      setError(`現在のhost PINを${PIN_LENGTH}桁で入力してください`);
      return;
    }
    const verificationGeneration = verificationGenerationRef.current;
    setIsPending(true);
    try {
      await reauthenticateHost({ pin });
      if (
        !mountedRef.current ||
        verificationGenerationRef.current !== verificationGeneration
      )
        return;
      await onVerified();
      if (
        !mountedRef.current ||
        verificationGenerationRef.current !== verificationGeneration
      )
        return;
      onCancel();
    } catch (err) {
      if (
        !mountedRef.current ||
        verificationGenerationRef.current !== verificationGeneration
      )
        return;
      setError(
        err instanceof Error ? err.message : 'host PINを確認できませんでした',
      );
    } finally {
      if (
        mountedRef.current &&
        verificationGenerationRef.current === verificationGeneration
      )
        setIsPending(false);
    }
  };

  return (
    <div
      data-tna-host-verification-surface
      className={`grid gap-3 ${flatInsetPanelClass}`}
    >
      <div className="min-w-0">
        <p className="text-[0.8125rem] font-bold tracking-[0.04em] text-white/90">
          {title}
        </p>
        <p className="mt-1 text-xs leading-relaxed text-white/50">
          {description}
        </p>
      </div>
      <div className="min-w-0">
        <span className="mb-2 block text-[0.6875rem] font-bold tracking-[0.08em] text-white/55">
          現在のhost PIN
        </span>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_2.5rem] items-center gap-2">
          <PinInput
            aria-label="現在のhost PIN"
            value={pin}
            onValueChange={setPin}
            visible={visible}
            placeholder="0000"
            disabled={isPending}
            autoComplete="off"
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              void confirm();
            }}
          />
          <VisibilityToggleButton
            surface="flat"
            visible={visible}
            onClick={() => setVisible((value) => !value)}
            disabled={isPending}
            label="現在のhost PIN"
          />
        </div>
      </div>
      {error ? (
        <p role="alert" className={plainStatusErrorClass}>
          {error}
        </p>
      ) : null}
      <div className="grid gap-2">
        {danger ? (
          <DangerButton
            type="button"
            onClick={() => void confirm()}
            loading={isPending}
            loadingLabel="確認中"
          >
            {confirmLabel}
          </DangerButton>
        ) : (
          <PrimaryButton
            surface="flat"
            type="button"
            onClick={() => void confirm()}
            loading={isPending}
            loadingLabel="確認中"
          >
            {confirmLabel}
          </PrimaryButton>
        )}
        <GhostButton
          surface="flat"
          type="button"
          disabled={isPending}
          onClick={onCancel}
        >
          キャンセル
        </GhostButton>
      </div>
    </div>
  );
}

export function HostSensitiveVerificationPanel({
  open,
  title,
  description,
  confirmLabel,
  danger = false,
  onVerified,
  onCancel,
  onOpenComplete,
}: HostSensitiveVerificationPanelProps) {
  const contentRef = useRef<HTMLDivElement | null>(null);
  const resetRef = useRef<(() => void) | null>(null);
  const verificationGenerationRef = useRef(0);

  useLayoutEffect(() => {
    if (open) {
      resetRef.current?.();
      return;
    }
    verificationGenerationRef.current += 1;
  }, [open]);

  return (
    <CollapsiblePanel
      open={open}
      onOpenComplete={() => {
        if (onOpenComplete) {
          onOpenComplete();
          return;
        }
        scrollElementIntoView(contentRef.current, {
          gap: 36,
          topGap: 16,
          behavior: 'smooth',
          delay: 0,
        });
      }}
    >
      <div
        ref={contentRef}
        data-tna-sensitive-panel="host"
        data-tna-keyboard-panel="host-sensitive-verification"
      >
        <HostSensitiveVerificationContent
          title={title}
          description={description}
          confirmLabel={confirmLabel}
          danger={danger}
          onVerified={onVerified}
          onCancel={onCancel}
          resetRef={resetRef}
          verificationGenerationRef={verificationGenerationRef}
        />
      </div>
    </CollapsiblePanel>
  );
}
