import { AnimatePresence, motion } from 'motion/react';
import { useAuthenticatedScreenEntering } from '../../app/AuthenticatedScreenEntranceContext';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  blockAnimate,
  blockInitial,
  blockTransition,
  metaTone,
  motionEase,
  numberTone,
  sectionTitleTone,
} from '../../../constants';
import { IconButton } from '../../../components/featureUi';
import {
  flatCardShapeClass,
  headerTopRowClass,
  flatCardStackClass,
  monthNavigationButtonClass,
  plainStatusErrorClass,
  plainStatusTextClass,
  hostIncompleteBadgeClass,
  sectionHeadingRowClass,
} from '../../../components/layoutClassNames';
import { shiftPeriod } from '../../../utils/period';
import type { HostMonthlySummaryModel } from './types';

export function HostMonthlySummary({
  model,
}: {
  model: HostMonthlySummaryModel;
}) {
  const isAuthenticatedScreenEntering = useAuthenticatedScreenEntering();
  const {
    recordsLoaded,
    recordsError,
    isDashboardRefreshing = false,
    isPeriodLockPending = false,
    onRefreshDashboard,
    periodLabel,
    periodValue,
    currentSelectablePeriod,
    onShiftMonth,
    periodControl,
    summary,
    selectedUserRecordId,
    showMonthOvertimeColumns,
    onSelectUserRecords,
    renderUserRecordPanel,
    onExportSummary,
  } = model;
  const displayNameCounts = new Map<string, number>();
  for (const { user } of summary) {
    const displayNameKey = user.displayName.toLocaleLowerCase('ja-JP');
    displayNameCounts.set(
      displayNameKey,
      (displayNameCounts.get(displayNameKey) ?? 0) + 1,
    );
  }
  const validPeriod = /^([0-9]{4})-(0[1-9]|1[0-2])$/u.exec(periodValue ?? '');
  const periodYear = validPeriod?.[1] ?? '';
  const periodMonth = validPeriod ? Number(validPeriod[2]) : null;
  const frenchMonth =
    periodMonth === null
      ? ''
      : new Intl.DateTimeFormat('fr-FR', {
          month: 'long',
          timeZone: 'UTC',
        })
          .format(new Date(Date.UTC(Number(periodYear), periodMonth - 1, 1)))
          .toLocaleUpperCase('fr-FR');
  const canGoPrevious = Boolean(
    !isPeriodLockPending &&
    onShiftMonth &&
    validPeriod &&
    periodValue &&
    periodValue > '0001-01',
  );
  const canGoNext = Boolean(
    !isPeriodLockPending &&
    onShiftMonth &&
    validPeriod &&
    periodValue &&
    currentSelectablePeriod &&
    shiftPeriod(periodValue, 1) <= currentSelectablePeriod,
  );

  return (
    <motion.section
      className="space-y-3"
      initial={isAuthenticatedScreenEntering ? false : blockInitial('right')}
      animate={blockAnimate}
      transition={{ ...blockTransition, delay: 0.14 }}
    >
      {periodLabel ? (
        <div
          data-tna-host-active-period
          role="group"
          aria-label={`対象月 ${periodLabel}`}
          className="flex w-full flex-col items-start bg-transparent px-1 pt-2 pb-3 text-left text-white"
        >
          {periodMonth !== null ? (
            <>
              <p
                data-tna-host-period-number
                className="block w-fit self-start text-left text-[clamp(7.5rem,32vw,9rem)] leading-[0.85] font-black tracking-[-0.085em] text-white tabular-nums"
              >
                <span
                  data-tna-host-period-glyph
                  className={periodMonth >= 10 ? '-ml-[0.13em]' : ''}
                >
                  {periodMonth}
                </span>
              </p>
              <div className="mt-[3.75rem] flex w-full items-start justify-between gap-4">
                <div className="min-w-0 text-left">
                  <p
                    data-tna-host-period-name
                    className="text-left text-[1.65rem] leading-[1.05] font-extrabold tracking-[-0.035em] text-white"
                  >
                    {frenchMonth}
                  </p>
                  <p
                    data-tna-host-period-year
                    className="mt-1 text-left text-[1.65rem] leading-none font-normal tracking-[-0.025em] text-white/65 tabular-nums"
                  >
                    {periodYear}
                  </p>
                </div>
                <div
                  data-tna-host-period-controls
                  className="flex h-[1.733rem] shrink-0 items-center justify-end gap-1 self-start"
                  role="group"
                  aria-label="対象月を前後に切り替え"
                >
                  <button
                    type="button"
                    aria-label="前の月"
                    title="前の月"
                    onClick={() => onShiftMonth?.(-1)}
                    disabled={!canGoPrevious}
                    className={monthNavigationButtonClass}
                  >
                    <ChevronLeft
                      className="h-8 w-8"
                      strokeWidth={3}
                      aria-hidden="true"
                    />
                  </button>
                  <button
                    type="button"
                    aria-label="次の月"
                    title="次の月"
                    onClick={() => onShiftMonth?.(1)}
                    disabled={!canGoNext}
                    className={monthNavigationButtonClass}
                  >
                    <ChevronRight
                      className="h-8 w-8"
                      strokeWidth={3}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>
            </>
          ) : (
            <p className="text-left text-[1.75rem] font-extrabold text-white">
              {periodLabel}
            </p>
          )}
        </div>
      ) : null}
      <div className={sectionHeadingRowClass}>
        <h2 className={sectionTitleTone}>月別集計</h2>
        <div data-tna-host-monthly-actions className="flex shrink-0 gap-2">
          <IconButton
            icon="download"
            label="月別集計CSVを出力"
            title="CSV"
            disabled={
              !recordsLoaded ||
              summary.length === 0 ||
              Boolean(recordsError) ||
              isDashboardRefreshing ||
              isPeriodLockPending
            }
            className="disabled:opacity-35"
            onClick={onExportSummary}
          />
          <IconButton
            icon="refresh"
            label="再読み込み"
            disabled={
              (!recordsLoaded && !recordsError) ||
              !onRefreshDashboard ||
              isDashboardRefreshing ||
              isPeriodLockPending
            }
            loading={isDashboardRefreshing}
            className="disabled:opacity-35"
            onClick={() => void onRefreshDashboard?.()}
          />
        </div>
      </div>

      {periodControl}

      {recordsError ? (
        <p role="alert" className={plainStatusErrorClass}>
          {recordsError}
        </p>
      ) : null}

      {!recordsLoaded ? (
        recordsError ? null : (
          <p className={plainStatusTextClass}>集計をDBから読み込み中です。</p>
        )
      ) : summary.length === 0 ? (
        <p className={plainStatusTextClass}>
          この期間の集計対象userはいません。
        </p>
      ) : (
        <div data-tna-monthly-user-list className={flatCardStackClass}>
          {summary.map((item) => {
            const isSelected = selectedUserRecordId === item.user.id;
            return (
              <div
                key={item.user.id}
                data-tna-monthly-user-card
                className={`w-full overflow-hidden bg-white/[0.055] ${flatCardShapeClass}`}
              >
                <button
                  type="button"
                  data-tna-monthly-user-trigger
                  aria-expanded={isSelected}
                  aria-controls={
                    isSelected
                      ? `tna-monthly-user-records-${item.user.id}`
                      : undefined
                  }
                  onClick={() => onSelectUserRecords(item.user.id)}
                  className="block w-full p-4 text-left focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-white/80"
                >
                  <div className={headerTopRowClass}>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-[0.875rem] leading-[1.45] font-semibold tracking-[0.015em]">
                          {item.user.displayName}
                        </p>
                        {!item.user.isActive ? (
                          <span className="tna-chip-warning rounded-full px-2 py-1 text-[0.5625rem] leading-none font-bold tracking-[0.1em]">
                            停止済み
                          </span>
                        ) : null}
                        {item.incompleteCount > 0 ? (
                          <span
                            className={`${hostIncompleteBadgeClass} tna-warning-surface`}
                          >
                            未完了 {item.incompleteCount}
                          </span>
                        ) : null}
                      </div>
                      <p className={`mt-1 ${metaTone}`}>
                        出勤 {item.days}日
                        {item.user.isActive ? '' : ' / 過去user'}
                        {(displayNameCounts.get(
                          item.user.displayName.toLocaleLowerCase('ja-JP'),
                        ) ?? 0) > 1 ? (
                          <span
                            data-tna-monthly-user-identity
                            title={`識別ID ${item.user.id}`}
                            aria-label={`識別ID ${item.user.id}`}
                            className="ml-2 inline-block font-mono text-[0.65rem] tracking-normal text-white/40"
                          >
                            識別ID {item.user.id.slice(-10)}
                          </span>
                        ) : null}
                      </p>
                    </div>
                    <div className="text-right">
                      <p
                        className={`text-[1.125rem] leading-none ${numberTone}`}
                      >
                        {item.hours}
                      </p>
                      {showMonthOvertimeColumns ? (
                        <p className={`mt-1 ${metaTone} text-white/40`}>
                          通常 {item.regularHours} / 残業 {item.overtimeHours}
                        </p>
                      ) : null}
                    </div>
                  </div>
                </button>
                <AnimatePresence initial={false}>
                  {isSelected ? (
                    <motion.div
                      key={item.user.id}
                      id={`tna-monthly-user-records-${item.user.id}`}
                      data-tna-monthly-inline-records
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{
                        height: {
                          duration: 0.33,
                          ease: motionEase,
                        },
                        opacity: { duration: 0.2 },
                      }}
                      className="overflow-hidden"
                    >
                      <div className="px-4 pb-4">
                        {renderUserRecordPanel?.(item)}
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      )}
    </motion.section>
  );
}
