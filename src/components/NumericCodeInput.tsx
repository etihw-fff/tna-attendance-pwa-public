import type { InputProps } from './ui';
import { Input } from './ui';

export type NumericCodeInputProps = Omit<
  InputProps,
  'value' | 'onChange' | 'inputMode' | 'maxLength'
> & {
  value: string;
  onValueChange: (value: string) => void;
  length: number;
};

export function NumericCodeInput({
  value,
  onValueChange,
  length,
  ...props
}: NumericCodeInputProps) {
  return (
    <Input
      {...props}
      value={value}
      onChange={(event) => {
        const nextValue = event.target.value
          .replace(/\D/g, '')
          .slice(0, length);
        onValueChange(nextValue);
      }}
      inputMode="numeric"
      maxLength={length}
    />
  );
}
