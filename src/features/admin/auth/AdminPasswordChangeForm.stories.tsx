import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { AdminPasswordChangeForm } from './AdminPasswordChangeForm';
import {
  adminPasswordChangeFormSchema,
  type AdminPasswordChangeFormValues,
} from '../forms/adminPasswordChangeForm';
const meta = {
  title: 'Auth/AdminPasswordChangeForm',
  component: Demo,
  args: { mode: 'default' },
  render: (args) => <Demo key={args.mode} {...args} />,
  argTypes: {
    mode: {
      control: 'select',
      options: ['default', 'validation', 'server', 'submitting', 'saved'],
    },
  },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;
function Demo({ mode }: { mode: string }) {
  const [feedback, setFeedback] = useState('');
  const [serverError, setServerError] = useState(
    mode === 'server' ? '現在のパスワードが正しくありません' : '',
  );
  const [validationNotice, setValidationNotice] = useState(
    mode === 'validation' ? '入力した確認用パスワードが一致しません' : '',
  );
  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<AdminPasswordChangeFormValues>({
    resolver: zodResolver(adminPasswordChangeFormSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
      mfaCode: '',
    },
  });
  return (
    <div className="max-w-[430px]">
      <AdminPasswordChangeForm
        control={control}
        handlePasswordSubmit={(event) => {
          // Production clears the previous server/form messages on a new attempt.
          setFeedback('');
          setServerError('');
          setValidationNotice('');
          void handleSubmit(async () => {
            reset();
            setFeedback(
              'Storybookデモ：入力内容を確認しました。実際のパスワードは変更していません。',
            );
          })(event);
        }}
        isSubmitting={mode === 'submitting' || isSubmitting}
        error={serverError}
        formError={
          validationNotice ||
          errors.currentPassword?.message ||
          errors.newPassword?.message ||
          errors.confirmPassword?.message ||
          errors.mfaCode?.message ||
          ''
        }
        message={mode === 'saved' ? 'Adminパスワードを変更しました' : feedback}
      />
    </div>
  );
}
export const Interactive: Story = {};
export const ServerError: Story = { args: { mode: 'server' } };
