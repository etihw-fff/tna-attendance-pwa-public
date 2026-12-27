import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useAuthenticatedScreenEntering } from '../../app/AuthenticatedScreenEntranceContext';
import {
  blockAnimate,
  blockInitial,
  blockTransition,
  labelTone,
  numberTone,
} from '../../../constants';
import { formatMonthLabel, getRecordPeriod } from '../../../utils/attendance';
import { formatDurationHM } from '../../../utils/dateTime';
import { Card, GhostButton } from '../../../components/ui';
import {
  flatCardStackClass,
  monthNavigationButtonClass,
  plainStatusErrorClass,
  plainStatusTextClass,
} from '../../../components/layoutClassNames';
import { SectionCardHeader, Select } from '../../../components/featureUi';
import { UserAttendanceRecordCard } from './UserAttendanceRecordCard';
import type { UserAttendanceHistoryModel } from './types';

export function UserAttendanceHistory({
  model,
  onRetry,
}: {
  model: UserAttendanceHistoryModel;
  onRetry?: () => void | Promise<unknown>;
}) {
  const {
    historyMonth,
    historyMonths,
    canMoveOlderMonth,
    canMoveNewerMonth,
    visibleHistory,
    historySummary,
    recordsLoaded,
    recordsError,
    historyError,
    historyMetaText,
    isHistoryPeriodLocked,
    closingDay,
    periodLockMap,
    date,
    deleteTargetId,
    isSaving,
    pendingRecordId,
    overtimePolicies,
    overtimePolicyFallback,
    onMoveHistoryMonth,
    onHistoryMonthChange,
    onSelectHistoryForEdit,
    onToggleDelete,
    onCancelDelete,
    onDelete,
  } = model;

  const isAuthenticatedScreenEntering = useAuthenticatedScreenEntering();
  // On a failed background refresh, the last confirmed history can still be
  // viewed; its summary must not collapse back to loading placeholders.
  const showHistoryMetrics =
    recordsLoaded || (Boolean(recordsError) && visibleHistory.length > 0);
  return (
    <motion.section
      className="space-y-3"
      data-tna-user-history-section
      data-tna-stabilize-bottom-collapse="true"
      initial={isAuthenticatedScreenEntering ? false : blockInitial('right')}
      animate={blockAnimate}
      transition={{ ...blockTransition, delay: 0.16 }}
    >
      <div className="px-1">
        <SectionCardHeader
          surface="flat"
          heading
          icon="calendar"
          title="自分の履歴"
          description="締め期間を切り替えて確認"
        />
      </div>

      <Card surface="flat" data-tna-user-history-summary className="space-y-3">
        <div
          className="flex items-center gap-2"
          role="group"
          aria-label="履歴の対象月を切り替え"
        >
          <div className="relative min-w-0 flex-1">
            <Select
              value={historyMonth}
              onChange={(event) => onHistoryMonthChange(event.target.value)}
              className="pr-10 text-left"
              aria-label="履歴の表示月"
              disabled={isSaving}
            >
              {historyMonths.map((month) => (
                <option key={month} value={month}>
                  {formatMonthLabel(month)}
                </option>
              ))}
            </Select>
            <ChevronDown
              className="pointer-events-none absolute top-1/2 right-4 h-4 w-4 -translate-y-1/2 text-white/55"
              aria-hidden="true"
            />
          </div>
          <div
            data-tna-user-period-controls
            className="flex shrink-0 items-center justify-end gap-1"
            role="group"
            aria-label="対象月を前後に切り替え"
          >
            <button
              type="button"
              onClick={() => onMoveHistoryMonth('prev')}
              disabled={!canMoveOlderMonth || isSaving}
              className={monthNavigationButtonClass}
              aria-label="前の月"
            >
              <ChevronLeft
                className="h-6 w-6"
                strokeWidth={2.5}
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              onClick={() => onMoveHistoryMonth('next')}
              disabled={!canMoveNewerMonth || isSaving}
              className={monthNavigationButtonClass}
              aria-label="次の月"
            >
              <ChevronRight
                className="h-6 w-6"
                strokeWidth={2.5}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
        <p className="px-1 text-[0.6875rem] leading-[1.6] text-white/50">
          {historyMetaText}
        </p>
        {isHistoryPeriodLocked ? (
          <p className="tna-notice-warning rounded-tl-none rounded-tr-xl rounded-br-none rounded-bl-xl px-3 py-2 text-[0.6875rem] leading-[1.5]">
            この締め期間はロックされています
          </p>
        ) : null}
        <div className="grid grid-cols-3 gap-2" aria-label="月別集計">
          <div className="min-w-0 rounded-tl-none rounded-tr-xl rounded-br-none rounded-bl-xl bg-white/[0.045] px-3 py-2.5">
            <p className={labelTone}>出勤日数</p>
            <p className={numberTone}>
              {showHistoryMetrics ? String(historySummary.days) : '...'}
              {showHistoryMetrics ? (
                <span className="ml-1 text-xs text-white/60">日</span>
              ) : null}
            </p>
          </div>
          <div className="min-w-0 rounded-tl-none rounded-tr-xl rounded-br-none rounded-bl-xl bg-white/[0.045] px-3 py-2.5">
            <p className={labelTone}>総労働</p>
            <p className={numberTone}>
              {showHistoryMetrics
                ? formatDurationHM(historySummary.minutes)
                : '...'}
            </p>
          </div>
          <div
            data-tna-user-incomplete-metric
            className="tna-warning-surface min-w-0 rounded-tl-none rounded-tr-xl rounded-br-none rounded-bl-xl px-3 py-2.5"
          >
            <p className={labelTone}>未完了</p>
            <p className={numberTone}>
              {showHistoryMetrics
                ? String(historySummary.incompleteCount)
                : '...'}
              {showHistoryMetrics ? (
                <span className="ml-1 text-xs text-white/60">件</span>
              ) : null}
            </p>
          </div>
        </div>
      </Card>

      {historyError ? (
        <p role="alert" className={plainStatusErrorClass}>
          {historyError}
        </p>
      ) : null}

      <AnimatePresence mode="wait">
        <motion.div
          key={historyMonth}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.22 }}
          data-tna-user-history-record-list
          className={flatCardStackClass}
        >
          {recordsError ? (
            <div className="space-y-1">
              <p className={plainStatusTextClass}>
                {visibleHistory.length > 0
                  ? '最新の履歴を確認できません。取得済みの記録は閲覧のみ可能です。'
                  : '履歴を表示できません。'}
              </p>
              <p role="alert" className={plainStatusErrorClass}>
                {recordsError}
              </p>
              {onRetry ? (
                <GhostButton
                  type="button"
                  shape="pill"
                  surface="flat"
                  onClick={() => void onRetry()}
                >
                  再読み込み
                </GhostButton>
              ) : null}
            </div>
          ) : null}
          {!recordsLoaded && !recordsError ? (
            <p className={plainStatusTextClass}>記録をDBから読み込み中です。</p>
          ) : visibleHistory.length === 0 ? (
            recordsError ? null : (
              <p className={plainStatusTextClass}>この月の記録はありません。</p>
            )
          ) : (
            visibleHistory.map((record) => {
              const recordPeriod = getRecordPeriod(
                record.date,
                closingDay,
                periodLockMap,
              );
              const isRecordLocked = Boolean(periodLockMap[recordPeriod]);

              return (
                <UserAttendanceRecordCard
                  key={record.id}
                  record={record}
                  selectedDate={date}
                  isRecordLocked={isRecordLocked}
                  deleteTargetId={deleteTargetId}
                  isSaving={isSaving || !recordsLoaded}
                  pendingRecordId={pendingRecordId}
                  overtimePolicies={overtimePolicies}
                  overtimePolicyFallback={overtimePolicyFallback}
                  onSelectForEdit={onSelectHistoryForEdit}
                  onToggleDelete={onToggleDelete}
                  onCancelDelete={onCancelDelete}
                  onDelete={onDelete}
                />
              );
            })
          )}
        </motion.div>
      </AnimatePresence>
    </motion.section>
  );
}
