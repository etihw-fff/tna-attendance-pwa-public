import { copyTone, metaTone } from '../constants';

/** Shared text-only loading, empty, and state messages for Host and User. */
export const plainStatusTextClass = `${copyTone} px-1 py-2`;
export const plainStatusErrorClass =
  'px-1 py-2 text-[0.8125rem] font-normal leading-[1.82] tracking-[0.025em] tna-text-danger';

export const loginMainClass =
  'tna-login-main relative z-10 flex min-h-0 flex-1 flex-col justify-end overflow-y-auto overflow-x-hidden px-5 pb-[calc(2.25rem+max(0px,100lvh-100dvh)+env(safe-area-inset-bottom))] pt-8';
export const loginEyebrowClass =
  'mb-3 text-[0.625rem] font-extrabold leading-none tracking-[0.22em] text-white/60';
export const loginTitleClass =
  'text-[3.65rem] font-extrabold leading-[0.92] tracking-[-0.085em]';

export const mobileScrollableMainClass =
  'tna-scrollable tna-keyboard-safe relative z-0 min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pt-[calc(env(safe-area-inset-top)+5rem)] pb-24';
export const hostScrollableMainClass =
  'tna-scrollable tna-keyboard-safe relative z-0 min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pt-[calc(env(safe-area-inset-top)+5rem)] pb-[calc(7.5rem+max(0px,100lvh-100dvh))]';

/** Shared borderless asymmetric card shape for monthly Host/User screens. */
export const flatCardShapeClass =
  'rounded-tl-none rounded-tr-[1.4rem] rounded-br-none rounded-bl-[1.4rem] border-0';

/** Shared spacing between full-size flat cards in Host and User views. */
export const flatCardStackClass = 'space-y-5';

/** Shared flat card body across User, Host and Admin. */
export const flatCardBodyClass = 'p-4 shadow-none';
export const flatCardBackgroundClass = 'bg-white/[0.055]';

/** Shared button metrics, typography and interaction feedback. */
export const actionButtonTypographyClass =
  'text-[0.8125rem] leading-none font-extrabold tracking-[0.055em]';
export const actionButtonMotionClass =
  'transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40';

/** The same destructive color for all role-specific action buttons. */
const dangerButtonColorsClass = 'tna-action-danger';
export const dangerActionButtonClass = `flex h-12 w-full items-center justify-center gap-2 rounded-full border-0 px-4 shadow-none ${actionButtonTypographyClass} ${actionButtonMotionClass} ${dangerButtonColorsClass}`;

/** Compact button pair used for inline edit and delete confirmations. */
export const compactPrimaryActionClass =
  'h-10 rounded-full bg-white px-3 text-[0.75rem] font-extrabold text-neutral-950 disabled:cursor-not-allowed disabled:opacity-40';
export const compactSecondaryActionClass =
  'h-10 rounded-full bg-white/[0.08] px-3 text-[0.75rem] font-bold text-white/75 active:bg-white/[0.12] disabled:cursor-not-allowed disabled:opacity-40';

/** Shared inset surface for compact panels inside a flat card. */
export const flatInsetPanelClass =
  'rounded-tl-none rounded-tr-[1.25rem] rounded-br-none rounded-bl-[1.25rem] border-0 bg-white/[0.045] p-3 shadow-none';

/** Identical backdrop-free month navigation buttons; icon sizes stay local. */
export const monthNavigationButtonClass =
  'grid h-11 w-11 shrink-0 place-items-center text-white transition-colors focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-white active:text-white disabled:opacity-25';

export const headerRowClass = 'flex items-center justify-between gap-3';
export const headerTopRowClass = 'flex items-start justify-between gap-3';
export const headerIconTileClass =
  'grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/[0.08]';
export const headerIconClass = 'h-5 w-5 text-white/70';

/** Shared host/user flat card actions (PIN, edit, delete). */
export const flatCardActionButtonClass =
  'flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-full bg-white/[0.065] px-1 text-[0.6875rem] leading-none font-semibold text-white/75 shadow-none transition-colors active:bg-white/[0.12] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-35';

/** Shared lower-right sheet trigger, identical in Host and User. */
export const floatingSheetTriggerClass =
  'absolute right-5 bottom-[calc(max(2.25rem,env(safe-area-inset-bottom))+max(0px,100lvh-100dvh))] z-30 inline-flex w-fit items-center rounded-full border border-white/15 bg-neutral-900/95 p-1.5 transition-transform active:scale-95 disabled:opacity-80';

export const headerActionIconButtonClass =
  'grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/15 bg-transparent text-white/75 shadow-none active:scale-95';
export const sectionHeadingRowClass = 'flex items-center justify-between px-1';
export const compactActionRowClass = 'mt-3 grid grid-cols-2 gap-2';
export const collapsibleContentClass = 'min-h-0 overflow-hidden';

export const softNoticeClass =
  'rounded-2xl bg-white/[0.04] px-4 py-3 text-xs text-white/50';
export const inlineErrorWithMarginClass = `mt-3 ${plainStatusErrorClass}`;
export const hostIncompleteBadgeClass =
  'rounded-full tna-chip-warning px-2 py-1 text-[0.5625rem] font-extrabold leading-none tracking-[0.08em]';

export const secondaryMiniButtonClass =
  'h-10 rounded-2xl border border-white/10 bg-white/[0.05] text-[0.75rem] font-extrabold tracking-[0.06em] text-white/70 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40';
export const primaryMiniButtonClass =
  'h-10 rounded-2xl bg-white text-[0.75rem] font-extrabold tracking-[0.06em] text-neutral-950 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40';
export const dangerMiniButtonClass = `h-10 rounded-full px-3 text-[0.75rem] font-extrabold tracking-[0.06em] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 ${dangerButtonColorsClass}`;
export const dangerConfirmTextClass =
  'text-[0.75rem] font-medium leading-[1.6] tracking-[0.02em] tna-text-danger';

export const adminSmallButtonClass =
  'inline-flex h-10 shrink-0 items-center justify-center rounded-full border-0 bg-white/[0.065] px-3 text-[0.75rem] font-semibold leading-none text-white/75 shadow-none transition-colors active:bg-white/[0.12] disabled:cursor-not-allowed disabled:opacity-40';
export const adminNestedPanelClass = `grid gap-3 ${flatInsetPanelClass}`;
export const adminSubheadingClass =
  'text-[0.875rem] font-extrabold leading-[1.35] tracking-[0.005em]';
export const adminMetaGridClass = `mt-3 grid grid-cols-2 gap-2 ${metaTone}`;
export const adminStatusBadgeClass = (status: 'active' | 'inactive') =>
  `rounded-full px-2.5 py-1 text-[0.625rem] font-extrabold leading-none tracking-[0.08em] ${status === 'active' ? 'bg-white/[0.085] text-white/85' : 'tna-warning-surface'}`;
