import { AnimatePresence, motion } from 'motion/react';
import { quickMotionTransition } from '../constants';
import { Icon } from './Icon';
import { floatingSheetTriggerClass } from './layoutClassNames';
export type FloatingSheetTriggerProps = {
  role: 'user' | 'host' | 'admin';
  activeSection?: 'monthly' | 'users';
  expanded: boolean;
  disabled: boolean;
  onClick: () => void;
};
export function FloatingSheetTrigger({
  role,
  activeSection = 'monthly',
  expanded,
  disabled,
  onClick,
}: FloatingSheetTriggerProps) {
  const sheetOpen = expanded;
  if (role === 'user')
    return (
      <button
        type="button"
        title="勤怠を入力"
        aria-label="勤怠を入力"
        aria-haspopup="dialog"
        aria-expanded={sheetOpen}
        data-tna-user-sheet-trigger
        disabled={disabled}
        onClick={onClick}
        className={floatingSheetTriggerClass}
      >
        <span className="grid h-12 w-12 place-items-center overflow-hidden rounded-full text-white/80">
          <Icon name="plus" className="h-5 w-5" />
        </span>
      </button>
    );
  if (role === 'admin')
    return (
      <button
        type="button"
        title="会社を追加"
        aria-label="会社を追加"
        aria-haspopup="dialog"
        aria-expanded={sheetOpen}
        data-tna-admin-sheet-trigger
        disabled={disabled}
        onClick={onClick}
        className={floatingSheetTriggerClass}
      >
        <span className="grid h-12 w-12 place-items-center overflow-hidden rounded-full text-white/80">
          <Icon name="plus" className="h-5 w-5" />
        </span>
      </button>
    );
  return (
    <button
      type="button"
      title={activeSection === 'monthly' ? '対象月を選択' : 'ユーザーを追加'}
      aria-label={
        activeSection === 'monthly' ? '対象月を選択' : 'ユーザーを追加'
      }
      aria-haspopup="dialog"
      aria-expanded={sheetOpen}
      disabled={disabled}
      onClick={onClick}
      data-tna-host-sheet-trigger
      className={floatingSheetTriggerClass}
    >
      <span className="grid h-12 w-12 place-items-center overflow-hidden rounded-full text-white/80">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={activeSection}
            initial={{ opacity: 0, y: 7, scale: 0.85 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -7, scale: 0.85 }}
            transition={quickMotionTransition}
            className="grid place-items-center"
            data-tna-host-action-icon={activeSection}
          >
            <Icon
              name={activeSection === 'monthly' ? 'calendar' : 'plus'}
              className="h-5 w-5"
            />
          </motion.span>
        </AnimatePresence>
      </span>
    </button>
  );
}
