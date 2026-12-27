import { formatClosingDayLabel, isValidPeriod } from '../../../utils/period';
import { Field, Input, PrimaryButton } from '../../../components/ui';
import { plainStatusErrorClass } from '../../../components/layoutClassNames';
import { metaTone } from '../../../constants';
import { HostPeriodSwipeLock } from './HostPeriodSwipeLock';
import type { HostMonthlyManagementModel } from './types';

type MonthSheetProps = {
  model: HostMonthlyManagementModel;
  onDone: () => void;
};

export function HostMonthlyManagement({ model, onDone }: MonthSheetProps) {
  const {
    draftMonth,
    currentSelectablePeriod,
    isPeriodLockPending,
    onDraftMonthChange,
    onCommitDraftMonth,
  } = model;
  const valid =
    isValidPeriod(draftMonth) && draftMonth <= currentSelectablePeriod;

  return (
    <div className="space-y-5">
      <Field label="対象月">
        <Input
          type="month"
          value={draftMonth}
          max={currentSelectablePeriod}
          disabled={isPeriodLockPending}
          onChange={(event) => onDraftMonthChange(event.target.value)}
        />
      </Field>
      <PrimaryButton
        surface="flat"
        type="button"
        disabled={!valid || isPeriodLockPending}
        onClick={() => {
          onCommitDraftMonth(draftMonth);
          onDone();
        }}
      >
        決定
      </PrimaryButton>
    </div>
  );
}

export function HostPeriodLockControl({
  model,
}: {
  model: HostMonthlyManagementModel;
}) {
  const {
    roundingLabel,
    closingDay,
    periodValue,
    selectedPeriodRangeLabel,
    isCurrentPeriodLocked,
    periodLockLoaded,
    isPeriodLockPending,
    isPeriodLockRefreshing,
    periodLockError,
    recordsLoaded,
    incompleteMonthRecords,
    onChangePeriodLock,
  } = model;

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <HostPeriodSwipeLock
          key={periodValue}
          isLocked={isCurrentPeriodLocked}
          isLoaded={periodLockLoaded}
          isPending={isPeriodLockPending}
          isRefreshing={isPeriodLockRefreshing}
          onChange={onChangePeriodLock}
        />
        <p className={`px-1 ${metaTone} text-white/45`}>
          {formatClosingDayLabel(closingDay)} ／ {selectedPeriodRangeLabel} ／{' '}
          {roundingLabel}
        </p>
        {periodLockError ? (
          <p role="alert" className={plainStatusErrorClass}>
            {periodLockError}
          </p>
        ) : null}
      </div>
      {recordsLoaded && incompleteMonthRecords.length > 0 ? (
        <div
          data-tna-host-incomplete-notice
          role="status"
          className="tna-warning-surface rounded-xl px-3 py-2.5"
        >
          <p className="text-[0.75rem] leading-[1.5] font-semibold text-black">
            退勤未入力の記録が{incompleteMonthRecords.length}件あります。
          </p>
          <p className="mt-0.5 text-[0.6875rem] leading-[1.5] text-black/70">
            userの月別記録で日付を確認してください。
          </p>
        </div>
      ) : null}
    </div>
  );
}
