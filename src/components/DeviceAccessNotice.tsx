import { Icon } from './Icon';
import { Card } from './ui';
export type DeviceAccessNoticeProps = {
  status: 'blocked-browser' | 'blocked-device' | 'blocked-landscape';
  title: string;
  message: string;
};
export function DeviceAccessNotice({
  status,
  title,
  message,
}: DeviceAccessNoticeProps) {
  const state = { status, title, message };
  return (
    <div
      data-tna-device-access-guard={state.status}
      className="fixed inset-0 z-[1100] grid place-items-center bg-neutral-950 px-5 text-white"
    >
      <Card
        surface="flat"
        data-tna-device-access-card
        className="w-full max-w-sm space-y-4 p-6 text-left"
      >
        <div className="grid h-11 w-11 place-items-center rounded-full bg-white/[0.08] text-white/75">
          <Icon name="phone" className="h-5 w-5" />
        </div>
        <h2 className="text-[1.1875rem] leading-[1.35] font-extrabold tracking-[-0.035em]">
          {state.title}
        </h2>
        <p className="text-[0.8125rem] leading-[1.7] font-medium text-white/65">
          {state.message}
        </p>
      </Card>
    </div>
  );
}
