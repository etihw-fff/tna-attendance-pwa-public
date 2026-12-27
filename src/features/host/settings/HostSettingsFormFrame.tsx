import type { FormEvent, ReactNode } from 'react';
import { motion } from 'motion/react';
import {
  blockAnimate,
  blockInitial,
  blockTransition,
} from '../../../constants';
import { PrimaryButton } from '../../../components/ui';
import {
  plainStatusErrorClass,
  softNoticeClass,
} from '../../../components/layoutClassNames';

export type HostSettingsFormFrameProps = {
  onSubmit: () => void | Promise<void>;
  children: ReactNode;
  notice: string;
  error: string;
  loading: boolean;
  loadingLabel?: ReactNode;
  submitLabel: ReactNode;
};

export function HostSettingsFormFrame({
  onSubmit,
  children,
  notice,
  error,
  loading,
  loadingLabel = '保存中',
  submitLabel,
}: HostSettingsFormFrameProps) {
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void onSubmit();
  };

  return (
    <form className="grid gap-4" onSubmit={handleSubmit}>
      <motion.section
        initial={blockInitial('left')}
        animate={blockAnimate}
        transition={{ ...blockTransition, delay: 0.1 }}
        className="space-y-4"
      >
        {children}
      </motion.section>

      <motion.section
        initial={blockInitial('right')}
        animate={blockAnimate}
        transition={{ ...blockTransition, delay: 0.14 }}
        className="grid gap-3"
      >
        {notice ? (
          <p role="status" aria-live="polite" className={softNoticeClass}>
            {notice}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className={plainStatusErrorClass}>
            {error}
          </p>
        ) : null}
        <PrimaryButton
          surface="flat"
          shape="pill"
          type="submit"
          loading={loading}
          loadingLabel={loadingLabel}
          className="text-[0.875rem] font-extrabold"
        >
          {submitLabel}
        </PrimaryButton>
      </motion.section>
    </form>
  );
}
