import type { HTMLAttributes, MouseEventHandler, ReactNode } from 'react';
import { InlineSpinner } from './ui';
import {
  compactActionRowClass,
  dangerConfirmTextClass,
  dangerMiniButtonClass,
  compactPrimaryActionClass,
  compactSecondaryActionClass,
  flatInsetPanelClass,
  primaryMiniButtonClass,
  secondaryMiniButtonClass,
} from './layoutClassNames';

const neutralPanelClass =
  'rounded-2xl border border-white/10 bg-neutral-950/40 p-3';
const neutralMessageClass =
  'text-[0.75rem] font-medium leading-[1.6] tracking-[0.02em] text-white/65';
const hostFlatMessageClass =
  'text-[0.75rem] leading-[1.6] font-medium text-white/70';
const hostFlatCancelButtonClass = compactSecondaryActionClass;
const hostFlatConfirmButtonClass = compactPrimaryActionClass;

export type ActionConfirmPanelProps = Omit<
  HTMLAttributes<HTMLDivElement>,
  'children'
> & {
  message: ReactNode;
  onCancel: MouseEventHandler<HTMLButtonElement>;
  onConfirm: MouseEventHandler<HTMLButtonElement>;
  confirmLabel?: ReactNode;
  pendingLabel?: ReactNode;
  pending?: boolean;
  cancelDisabled?: boolean;
  confirmDisabled?: boolean;
  tone?: 'danger' | 'primary';
  surface?: 'default' | 'flat';
};

export function ActionConfirmPanel({
  message,
  onCancel,
  onConfirm,
  confirmLabel = '確定',
  pendingLabel = '処理中',
  pending = false,
  cancelDisabled = false,
  confirmDisabled = false,
  tone = 'danger',
  surface = 'default',
  className = '',
  ...props
}: ActionConfirmPanelProps) {
  const danger = tone === 'danger';
  const flat = surface === 'flat';

  return (
    <div
      {...props}
      className={`${flat || danger ? flatInsetPanelClass : neutralPanelClass} ${className}`}
    >
      <p
        className={
          flat
            ? hostFlatMessageClass
            : danger
              ? dangerConfirmTextClass
              : neutralMessageClass
        }
      >
        {message}
      </p>
      <div className={compactActionRowClass}>
        <button
          type="button"
          onClick={onCancel}
          disabled={cancelDisabled}
          className={
            flat ? hostFlatCancelButtonClass : secondaryMiniButtonClass
          }
        >
          取消
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={confirmDisabled || pending}
          aria-busy={pending || undefined}
          className={
            danger
              ? dangerMiniButtonClass
              : flat
                ? hostFlatConfirmButtonClass
                : primaryMiniButtonClass
          }
        >
          {pending ? (
            <span className="inline-flex items-center justify-center gap-2">
              <InlineSpinner />
              {pendingLabel ? (
                <span>{pendingLabel}</span>
              ) : (
                <span className="sr-only">{confirmLabel}</span>
              )}
            </span>
          ) : (
            confirmLabel
          )}
        </button>
      </div>
    </div>
  );
}
