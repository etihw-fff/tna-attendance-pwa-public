import type { ReactNode } from 'react';
import { Field, FieldGroup, Input } from '../../../components/ui';
import { PinInput } from '../../../components/PinInput';
import { VisibilityToggleButton } from '../../../components/VisibilityToggleButton';

export type HostUserFieldsProps = {
  displayName: string;
  loginName: string;
  pin: string;
  showPin: boolean;
  disabled?: boolean;
  displayNamePlaceholder?: string;
  loginNamePlaceholder?: string;
  pinPlaceholder?: string;
  pinLabelHint?: ReactNode;
  onDisplayNameChange: (value: string) => void;
  onLoginNameChange: (value: string) => void;
  onPinChange: (value: string) => void;
  onTogglePin: () => void;
};

export function HostUserFields({
  displayName,
  loginName,
  pin,
  showPin,
  disabled = false,
  displayNamePlaceholder,
  loginNamePlaceholder,
  pinPlaceholder = '0000',
  pinLabelHint,
  onDisplayNameChange,
  onLoginNameChange,
  onPinChange,
  onTogglePin,
}: HostUserFieldsProps) {
  return (
    <div className="grid gap-3">
      <Field label="user名">
        <Input
          value={loginName}
          onChange={(event) => onLoginNameChange(event.target.value)}
          placeholder={loginNamePlaceholder}
          autoCapitalize="none"
          spellCheck={false}
          disabled={disabled}
        />
      </Field>
      <Field label="表示名">
        <Input
          value={displayName}
          onChange={(event) => onDisplayNameChange(event.target.value)}
          placeholder={displayNamePlaceholder}
          disabled={disabled}
        />
      </Field>
      <FieldGroup
        label={
          <span className="inline-flex items-baseline gap-2">
            <span>PIN</span>
            {pinLabelHint ? (
              <span className="text-[0.625rem] font-semibold tracking-normal text-white/35">
                {pinLabelHint}
              </span>
            ) : null}
          </span>
        }
      >
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_2.5rem] items-center gap-2">
          <PinInput
            aria-label="PIN"
            value={pin}
            onValueChange={onPinChange}
            visible={showPin}
            placeholder={pinPlaceholder}
            disabled={disabled}
          />
          <VisibilityToggleButton
            surface="flat"
            visible={showPin}
            onClick={onTogglePin}
            disabled={disabled}
            label="PIN"
          />
        </div>
      </FieldGroup>
    </div>
  );
}
