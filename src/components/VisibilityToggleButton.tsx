import { Icon } from './Icon';

export type VisibilityToggleButtonProps = {
  visible: boolean;
  onClick: () => void;
  label: string;
  disabled?: boolean;
  surface?: 'default' | 'flat';
};

export function VisibilityToggleButton({
  visible,
  onClick,
  label,
  disabled = false,
  surface = 'flat',
}: VisibilityToggleButtonProps) {
  const actionLabel = `${label}を${visible ? '隠す' : '表示'}`;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={actionLabel}
      aria-pressed={visible}
      title={actionLabel}
      className={`grid h-10 w-10 shrink-0 place-items-center rounded-2xl text-white/70 transition-[transform,background-color,color,opacity] duration-150 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 ${surface === 'flat' ? 'border-0 bg-white/[0.065] shadow-none' : 'border border-white/10 bg-white/[0.055]'}`}
    >
      <span className="relative block h-4 w-4" aria-hidden="true">
        <span
          className={`absolute inset-0 transition-[opacity,transform] duration-150 ease-out ${visible ? 'scale-75 opacity-0' : 'scale-100 opacity-100'}`}
        >
          <Icon name="eye" className="h-4 w-4" />
        </span>
        <span
          className={`absolute inset-0 transition-[opacity,transform] duration-150 ease-out ${visible ? 'scale-100 opacity-100' : 'scale-75 opacity-0'}`}
        >
          <Icon name="eyeOff" className="h-4 w-4" />
        </span>
      </span>
    </button>
  );
}
