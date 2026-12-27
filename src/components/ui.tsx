import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
} from 'react';
import { labelTone } from '../constants';
import {
  actionButtonMotionClass,
  actionButtonTypographyClass,
  dangerActionButtonClass,
  flatCardBodyClass,
  flatCardBackgroundClass,
  flatCardShapeClass,
} from './layoutClassNames';

export type CardProps = HTMLAttributes<HTMLDivElement> & {
  children?: ReactNode;
  tone?: 'default' | 'danger';
  surface?: 'default' | 'flat';
};

export function Card({
  children,
  className = '',
  tone = 'default',
  surface = 'default',
  ...props
}: CardProps) {
  const cardSurfaceClass =
    surface === 'flat'
      ? `${flatCardShapeClass} ${flatCardBodyClass} ${tone === 'danger' ? 'tna-surface-danger' : flatCardBackgroundClass}`
      : `rounded-[1.7rem] border p-4 shadow-xl shadow-black/30 backdrop-blur ${tone === 'danger' ? 'tna-border-danger tna-surface-danger' : 'border-white/10 bg-white/[0.075]'}`;

  return (
    <div {...props} className={`${cardSurfaceClass} ${className}`}>
      {children}
    </div>
  );
}

export type FieldProps = {
  label: ReactNode;
  children?: ReactNode;
  labelClassName?: string;
};

export function Field({ label, children, labelClassName = '' }: FieldProps) {
  return (
    <label className="block w-full min-w-0">
      <span className={`mb-2 block ${labelTone} ${labelClassName}`}>
        {label}
      </span>
      {children}
    </label>
  );
}

export type FieldGroupProps = FieldProps;

export function FieldGroup({
  label,
  children,
  labelClassName = '',
}: FieldGroupProps) {
  return (
    <fieldset className="block w-full min-w-0">
      <legend className={`mb-2 block w-full ${labelTone} ${labelClassName}`}>
        {label}
      </legend>
      {children}
    </fieldset>
  );
}

export type InputProps = InputHTMLAttributes<HTMLInputElement>;

/** Shared borderless input surface for Login, Host, User and Admin forms. */
export const formControlSurfaceClass =
  'rounded-2xl border-0 bg-white/[0.065] shadow-none';
const formControlFocusClass =
  'outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white/35';

export function Input(props: InputProps) {
  const isNativeDateTimeInput =
    props.type === 'date' || props.type === 'time' || props.type === 'month';
  const { style, className = '', ...inputProps } = props;

  if (isNativeDateTimeInput) {
    return (
      <div
        data-tna-native-input-surface
        className={`h-12 w-full max-w-full min-w-0 overflow-hidden ${formControlSurfaceClass} focus-within:outline-2 focus-within:outline-offset-[-2px] focus-within:outline-white/35`}
      >
        <input
          {...inputProps}
          style={style}
          className={`tna-native-date-time block h-full w-full max-w-full min-w-0 appearance-none border-0 bg-transparent px-4 py-[0.75rem] text-[1rem] leading-[1.25rem] font-semibold tracking-[0.035em] text-white caret-white outline-none placeholder:text-white/25 disabled:cursor-not-allowed disabled:opacity-40 ${className}`}
        />
      </div>
    );
  }

  return (
    <input
      {...inputProps}
      style={style}
      className={`block h-12 w-full max-w-full min-w-0 appearance-none ${formControlSurfaceClass} ${formControlFocusClass} px-4 py-0 text-[1rem] leading-[3rem] font-semibold tracking-[0.035em] text-white caret-white placeholder:text-white/25 disabled:cursor-not-allowed disabled:opacity-40 ${className}`}
    />
  );
}

export type BackButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  surface?: 'default' | 'flat';
};

export function BackButton({
  children,
  className = '',
  type = 'button',
  surface = 'default',
  ...props
}: BackButtonProps) {
  return (
    <button
      {...props}
      type={type}
      className={`inline-flex h-10 w-auto items-center gap-2 px-3 text-left text-[0.75rem] leading-none font-extrabold tracking-[0.04em] text-white/80 transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 ${surface === 'flat' ? 'rounded-full border-0 bg-white/[0.065] shadow-none' : 'rounded-2xl border border-white/10 bg-white/[0.055]'} ${className}`}
    >
      <span
        aria-hidden="true"
        className={`grid h-5 w-5 shrink-0 place-items-center text-[0.75rem] leading-none ${surface === 'flat' ? 'bg-transparent' : 'rounded-full bg-white/[0.08]'}`}
      >
        ←
      </span>
      <span className="truncate">{children}</span>
    </button>
  );
}

export type InlineSpinnerProps = HTMLAttributes<HTMLSpanElement>;

export function InlineSpinner({
  className = '',
  ...props
}: InlineSpinnerProps) {
  return (
    <span
      {...props}
      aria-hidden="true"
      className={`inline-block h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent ${className}`}
    />
  );
}

type BusyContentProps = {
  loading?: boolean;
  loadingLabel?: ReactNode;
  children?: ReactNode;
};

function BusyContent({
  loading = false,
  loadingLabel = '処理中',
  children,
}: BusyContentProps) {
  if (!loading) return children;
  return (
    <>
      <InlineSpinner />
      {loadingLabel ? (
        <span>{loadingLabel}</span>
      ) : (
        <span className="sr-only">{children}</span>
      )}
    </>
  );
}

export type ActionButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  loading?: boolean;
  loadingLabel?: ReactNode;
  surface?: 'default' | 'flat';
};

export function PrimaryButton({
  children,
  className = '',
  surface = 'default',
  shape = 'default',
  style,
  loading = false,
  loadingLabel = '処理中',
  disabled,
  ...props
}: ActionButtonProps & { shape?: 'default' | 'pill' }) {
  return (
    <button
      {...props}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      style={style}
      className={`flex h-12 w-full items-center justify-center gap-2 bg-white px-4 text-neutral-950 ${actionButtonTypographyClass} ${actionButtonMotionClass} ${shape === 'pill' ? 'rounded-full' : 'rounded-2xl'} ${surface === 'flat' ? 'shadow-none' : 'shadow-lg shadow-white/10'} ${className}`}
    >
      <BusyContent loading={loading} loadingLabel={loadingLabel}>
        {children}
      </BusyContent>
    </button>
  );
}

export function GhostButton({
  children,
  className = '',
  surface = 'default',
  shape = 'default',
  loading = false,
  loadingLabel = '処理中',
  disabled,
  ...props
}: ActionButtonProps & { shape?: 'default' | 'pill' }) {
  return (
    <button
      {...props}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`flex h-12 items-center justify-center gap-2 px-4 text-white/80 ${actionButtonTypographyClass} ${actionButtonMotionClass} ${shape === 'pill' ? 'rounded-full' : 'rounded-2xl'} ${surface === 'flat' ? 'border-0 bg-white/[0.07] shadow-none' : 'border border-white/10 bg-white/[0.06]'} ${className}`}
    >
      <BusyContent loading={loading} loadingLabel={loadingLabel}>
        {children}
      </BusyContent>
    </button>
  );
}

/** Shared destructive action: same color and interaction state in all roles. */
export function DangerButton({
  children,
  className = '',
  loading = false,
  loadingLabel = '処理中',
  disabled,
  ...props
}: ActionButtonProps) {
  return (
    <button
      {...props}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${dangerActionButtonClass} ${className}`}
    >
      <BusyContent loading={loading} loadingLabel={loadingLabel}>
        {children}
      </BusyContent>
    </button>
  );
}
