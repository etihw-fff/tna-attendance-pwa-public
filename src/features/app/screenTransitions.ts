import { motionEase, motionExitEase } from '../../constants';

/** Screen-specific transitions keep login as a fade and authenticate with depth. */
export const loginScreenTransition = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: {
    opacity: 0,
    transition: { duration: 0.26, ease: motionExitEase },
  },
  transition: {
    duration: 0.3,
    ease: motionEase,
  },
} as const;

export const authenticatedScreenTransition = {
  initial: { opacity: 0, scale: 0.94 },
  animate: { opacity: 1, scale: 1 },
  exit: {
    opacity: 0,
    scale: 0.94,
    transition: { duration: 0.34, ease: motionExitEase },
  },
  transition: {
    duration: 0.46,
    ease: motionEase,
  },
} as const;
