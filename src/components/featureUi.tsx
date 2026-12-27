import type {
  ButtonHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from 'react';
import { metaTone, sectionTitleTone } from '../constants';
import {
  headerActionIconButtonClass,
  headerIconClass,
  headerIconTileClass,
  headerRowClass,
  headerTopRowClass,
  flatCardShapeClass,
  flatCardBackgroundClass,
} from './layoutClassNames';
import { Icon } from './Icon';
import type { IconName } from './Icon';
import { formControlSurfaceClass, InlineSpinner } from './ui';

const menuButtonClass =
  'rounded-2xl border border-white/10 bg-neutral-950/35 px-4 py-3 text-left transition active:scale-[0.99]';
const menuIconTileClass =
  'grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-white/[0.08] text-white/70';
const flatMenuButtonClass = `${flatCardShapeClass} min-h-[7rem] ${flatCardBackgroundClass} px-4 py-4 text-left shadow-none transition-colors active:bg-white/[0.11]`;
const flatMenuIconTileClass =
  'grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/[0.08] text-white/70 shadow-none';
const compactToolButtonClass =
  'flex h-12 min-w-0 items-center justify-between gap-1.5 rounded-full border-0 bg-white/[0.055] px-3 text-[0.75rem] font-semibold text-white/85 shadow-none transition-colors active:bg-white/[0.12] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';
const selectClass = `block h-12 w-full max-w-full min-w-0 appearance-none ${formControlSurfaceClass} px-4 py-0 text-[1rem] font-semibold tracking-[0.035em] text-white outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white/35 disabled:cursor-not-allowed disabled:opacity-40`;

export type SectionCardHeaderProps = {
  title: ReactNode;
  description?: ReactNode;
  icon?: IconName;
  onIconClick?: () => void;
  iconLabel?: string;
  iconLoading?: boolean;
  iconDisabled?: boolean;
  surface?: 'default' | 'flat';
  heading?: boolean;
};

export function SectionCardHeader({
  title,
  description,
  icon,
  onIconClick,
  iconLabel,
  iconLoading = false,
  iconDisabled = false,
  surface = 'default',
  heading = false,
}: SectionCardHeaderProps) {
  return (
    <div className={headerTopRowClass}>
      <div className="min-w-0">
        {heading ? (
          <h2 className={sectionTitleTone}>{title}</h2>
        ) : (
          <p className={sectionTitleTone}>{title}</p>
        )}
        {description ? (
          <p className={`mt-1 ${metaTone}`}>{description}</p>
        ) : null}
      </div>
      {icon ? (
        onIconClick ? (
          <IconButton
            icon={icon}
            label={iconLabel || '再読み込み'}
            title={iconLabel || '再読み込み'}
            loading={iconLoading}
            disabled={iconDisabled}
            onClick={onIconClick}
          />
        ) : (
          <div
            className={
              surface === 'flat'
                ? 'grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/[0.08] shadow-none'
                : headerIconTileClass
            }
          >
            <Icon name={icon} className={headerIconClass} />
          </div>
        )
      ) : null}
    </div>
  );
}

export type MenuButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  title: string;
  description?: ReactNode;
  icon?: IconName;
  surface?: 'default' | 'flat';
};

export function MenuButton({
  title,
  description,
  icon,
  onClick,
  className = '',
  surface = 'default',
  ...props
}: MenuButtonProps) {
  return (
    <button
      type="button"
      {...props}
      onClick={onClick}
      className={`${surface === 'flat' ? flatMenuButtonClass : menuButtonClass} ${className}`}
    >
      <div className={headerRowClass}>
        <div className="min-w-0">
          <p className="text-[0.8125rem] font-extrabold tracking-[0.04em] text-white/90">
            {title}
          </p>
          {description ? (
            <p
              className={`mt-1 ${metaTone} ${surface === 'flat' ? 'min-h-[2.55rem]' : ''}`}
            >
              {description}
            </p>
          ) : null}
        </div>
        {icon ? (
          <div
            className={
              surface === 'flat' ? flatMenuIconTileClass : menuIconTileClass
            }
          >
            <Icon name={icon} className="h-4 w-4" />
          </div>
        ) : null}
      </div>
    </button>
  );
}

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement>;

export function Select({ className = '', ...props }: SelectProps) {
  return <select {...props} className={`${selectClass} ${className}`} />;
}

export type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: IconName;
  label: string;
  loading?: boolean;
};

export function IconButton({
  icon = 'refresh',
  label,
  title = label,
  loading = false,
  disabled,
  className = '',
  ...props
}: IconButtonProps) {
  return (
    <button
      type="button"
      {...props}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      aria-label={label}
      title={title}
      className={`${headerActionIconButtonClass} ${className}`}
    >
      {loading ? (
        <InlineSpinner className="h-4 w-4" />
      ) : (
        <Icon name={icon} className="h-4 w-4" />
      )}
    </button>
  );
}

/** Compact administration links are intentionally distinct from content cards. */
export function CompactToolButton({
  title,
  icon,
  className = '',
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'title'> & {
  title: string;
  icon: IconName;
}) {
  return (
    <button
      type="button"
      {...props}
      aria-label={title}
      className={`${compactToolButtonClass} ${className}`}
    >
      <span className="flex min-w-0 items-center gap-2">
        <Icon name={icon} className="h-4 w-4 shrink-0 text-white/55" />
        <span className="truncate">{title}</span>
      </span>
      <Icon name="chevron-right" className="h-4 w-4 shrink-0 text-white/40" />
    </button>
  );
}
