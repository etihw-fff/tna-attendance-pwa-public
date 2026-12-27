import { Icon } from '../../components/Icon';
const hostNavigationButtonClass =
  'relative z-10 grid h-12 w-12 shrink-0 place-items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';
const selectedNavigationButtonClass = 'text-neutral-950';
const inactiveNavigationButtonClass = 'text-white/55 active:bg-white/10';
const navigationButtonClass = (isActive: boolean) =>
  `${hostNavigationButtonClass} ${isActive ? selectedNavigationButtonClass : inactiveNavigationButtonClass}`;
export type HostBottomNavigationProps = {
  activeSection: 'monthly' | 'users';
  sheetOpen: boolean;
  disabled: boolean;
  onSelect: (section: 'monthly' | 'users') => void;
};
export function HostBottomNavigation({
  activeSection,
  sheetOpen,
  disabled,
  onSelect,
}: HostBottomNavigationProps) {
  return (
    <nav
      inert={sheetOpen}
      aria-label="ホスト管理メニュー"
      className="absolute bottom-[calc(max(2.25rem,env(safe-area-inset-bottom))+max(0px,100lvh-100dvh))] left-5 z-30 inline-flex w-fit items-center gap-2 rounded-full border border-white/15 bg-neutral-900/95 p-1.5"
    >
      <span
        aria-hidden="true"
        data-tna-host-nav-indicator
        className={`pointer-events-none absolute top-1 left-1 h-[52px] w-[52px] rounded-full bg-white transition-transform duration-300 ease-[var(--tna-motion-ease)] motion-reduce:transition-none ${activeSection === 'monthly' ? 'translate-x-0' : 'translate-x-[3.5rem]'}`}
      />
      <button
        type="button"
        title="月次管理"
        aria-label="月次管理"
        aria-current={activeSection === 'monthly' ? 'page' : undefined}
        disabled={disabled}
        onClick={() => onSelect('monthly')}
        className={navigationButtonClass(activeSection === 'monthly')}
      >
        <Icon name="calendar" className="h-5 w-5" />
      </button>
      <button
        type="button"
        title="ユーザー管理"
        aria-label="ユーザー管理"
        aria-current={activeSection === 'users' ? 'page' : undefined}
        disabled={disabled}
        onClick={() => onSelect('users')}
        className={navigationButtonClass(activeSection === 'users')}
      >
        <Icon name="users" className="h-5 w-5" />
      </button>
    </nav>
  );
}
