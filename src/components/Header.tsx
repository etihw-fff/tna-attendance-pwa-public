import type { ReactNode } from 'react';
import { headerActionIconButtonClass } from './layoutClassNames';
import { Icon } from './Icon';
import type { IconName } from './Icon';

export type HeaderProps = {
  title: ReactNode;
  subtitle: ReactNode;
  onLogout?: () => void | Promise<void>;
  icon?: IconName;
  action?: ReactNode;
};

export function Header({
  title,
  subtitle,
  onLogout,
  icon = 'calendar',
  action = null,
}: HeaderProps) {
  return (
    <header
      data-tna-overlay-header
      className="pointer-events-none absolute inset-x-0 top-0 isolate z-40 bg-transparent px-5 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-4 shadow-none"
    >
      <div className="flex items-center justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full bg-white text-neutral-950 shadow-none">
            <Icon name={icon} className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-[1.0625rem] leading-[1.22] font-bold tracking-[-0.035em]">
              {title}
            </h1>
            <p className="mt-1 truncate text-[0.625rem] leading-none font-semibold tracking-[0.14em] text-white/55">
              {subtitle}
            </p>
          </div>
        </div>
        {(action || onLogout) && (
          <div className="pointer-events-auto flex shrink-0 items-center gap-2">
            {action}
            {onLogout && (
              <button
                type="button"
                onClick={() => void onLogout()}
                className={headerActionIconButtonClass}
                aria-label="ログアウト"
              >
                <Icon name="logout" className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
