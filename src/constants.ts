export const BRANDING = {
  loginEyebrow: 'STAFF ATTENDANCE',
  loginHeadline: 'Attendance',
} as const;

export const SITE_LOCALE = {
  lang: 'ja',
  translate: 'no',
} as const;

export const copyTone =
  'text-[0.8125rem] font-normal leading-[1.82] tracking-[0.025em] text-white/55';
export const labelTone =
  'text-[0.625rem] font-semibold leading-none tracking-[0.12em] text-white/55 uppercase';
export const sectionTitleTone =
  'text-[0.875rem] font-semibold leading-[1.35] tracking-[0.005em]';
export const metaTone =
  'text-[0.75rem] font-normal leading-[1.7] tracking-[0.03em] text-white/55';
export const numberTone = 'font-semibold tracking-[-0.02em] tabular-nums';

/** Shared easing for Host/User transitions and expandable panels. */
export const motionEase = [0.22, 1, 0.36, 1] as const;
export const motionExitEase = [0.4, 0, 1, 1] as const;
export const quickMotionTransition = {
  duration: 0.18,
  ease: motionEase,
} as const;

export const blockTransition = {
  duration: 0.44,
  ease: motionEase,
} as const;

export const blockInitial = (side: 'left' | 'right' = 'left') => ({
  opacity: 0,
  x: side === 'left' ? -28 : 28,
});

export const blockAnimate = { opacity: 1, x: 0 } as const;
