import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { AdminCompanyDeleteCard } from './AdminCompanyDeleteCard';
import { adminCompany } from '../../../storybook/fixtures';
const meta = { title: 'Admin/AdminCompanyDeleteCard' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
function DeleteDemo({ mode }: { mode: string }) {
  const [id, setId] = useState(
    mode === 'verify' || mode === 'deleting' ? 'demo' : '',
  );
  const [open, setOpen] = useState(mode === 'verify' || mode === 'deleting');
  const [deleted, setDeleted] = useState(false);
  const deleting = mode === 'deleting';
  if (deleted) {
    return (
      <p role="status">
        Storybookデモ：会社を一覧から削除しました。実データは変更していません。
      </p>
    );
  }
  return (
    <div className="max-w-[430px]">
      <AdminCompanyDeleteCard
        company={adminCompany}
        confirmCompanyId={id}
        isMutating={deleting || open}
        canDelete={id === adminCompany.id && !deleting && !open}
        isDeleting={deleting}
        verificationOpen={open}
        onConfirmCompanyIdChange={setId}
        onOpenVerification={() => setOpen(true)}
        onCloseVerification={() => setOpen(false)}
        onConfirmDelete={async () => {
          setOpen(false);
          setDeleted(true);
        }}
      />
    </div>
  );
}
export const Interactive: Story = {
  render: () => <DeleteDemo mode="interactive" />,
};
export const Verification: Story = {
  render: () => <DeleteDemo mode="verify" />,
};
export const Deleting: Story = { render: () => <DeleteDemo mode="deleting" /> };
