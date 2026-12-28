import { useState } from 'react';
import { Header } from '../../components/Header';
import type { HeaderProps } from '../../components/Header';
import { HostBottomSheet } from '../../components/HostBottomSheet';
import { Icon } from '../../components/Icon';
import { headerActionIconButtonClass } from '../../components/layoutClassNames';
import { PasskeyEnrollment } from './PasskeyEnrollment';
import { usePasskeyAvailability } from './usePasskeyAvailability';

export function PasskeyHeader({ action, ...props }: HeaderProps) {
  const available = usePasskeyAvailability();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);

  return (
    <>
      <Header
        {...props}
        action={
          <>
            {action}
            {available ? (
              <button
                type="button"
                aria-label="パスキー"
                title="パスキー"
                className={headerActionIconButtonClass}
                onClick={() => setOpen(true)}
              >
                <Icon name="fingerprint" className="h-4 w-4" />
              </button>
            ) : null}
          </>
        }
      />
      <HostBottomSheet
        open={open}
        title="パスキー"
        onClose={() => setOpen(false)}
        dismissDisabled={pending}
        initialHeight={420}
      >
        <PasskeyEnrollment onPendingChange={setPending} />
      </HostBottomSheet>
    </>
  );
}
