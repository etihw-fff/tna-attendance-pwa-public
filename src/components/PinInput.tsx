import { NumericCodeInput } from './NumericCodeInput';
import type { NumericCodeInputProps } from './NumericCodeInput';
import { PIN_LENGTH } from '../utils/pinContract';

export type PinInputProps = Omit<NumericCodeInputProps, 'length' | 'type'> & {
  visible?: boolean;
};

export function PinInput({
  value,
  onValueChange,
  visible = false,
  ...props
}: PinInputProps) {
  return (
    <NumericCodeInput
      {...props}
      value={value}
      onValueChange={onValueChange}
      length={PIN_LENGTH}
      type={visible ? 'text' : 'password'}
    />
  );
}
