import { useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { motion } from 'motion/react';
import { ActionConfirmPanel } from '../../../components/ActionConfirmPanel';
import { CollapsiblePanel } from '../../../components/CollapsiblePanel';
import { Icon } from '../../../components/Icon';
import { Card } from '../../../components/ui';
import {
  flatCardActionButtonClass,
  headerRowClass,
  hostIncompleteBadgeClass,
} from '../../../components/layoutClassNames';
import { metaTone, numberTone } from '../../../constants';
import {
  formatRecordClockRange,
  isRecordIncomplete,
} from '../../../utils/attendance';
import { yenDate } from '../../../utils/dateTime';
import { scrollElementIntoView } from '../../../utils/document';
import type {
  OvertimePolicyLike,
  OvertimeSettingsLike,
} from '../../../utils/overtimeSettings';
import type { NormalizedAttendanceRecord } from '../../../client/api/types';
import { AttendanceRecordMetrics } from '../AttendanceRecordMetrics';

export type UserAttendanceRecordCardProps = {
  record: NormalizedAttendanceRecord;
  selectedDate: string;
  isRecordLocked: boolean;
  deleteTargetId: string | null;
  isSaving: boolean;
  pendingRecordId: string | null;
  overtimePolicies?: OvertimePolicyLike[];
  overtimePolicyFallback?: OvertimeSettingsLike;
  onSelectForEdit: (date: string) => void;
  onToggleDelete: (recordId: string) => void;
  onCancelDelete: () => void;
  onDelete: (recordId: string) => void | Promise<void>;
};

export function UserAttendanceRecordCard({
  record,
  selectedDate,
  isRecordLocked,
  deleteTargetId,
  isSaving,
  pendingRecordId,
  overtimePolicies = [],
  overtimePolicyFallback = {},
  onSelectForEdit,
  onToggleDelete,
  onCancelDelete,
  onDelete,
}: UserAttendanceRecordCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const selected = record.date === selectedDate;
  const [expanded, setExpanded] = useState(false);
  const detailId = useId();
  const deleteOpen = deleteTargetId === record.id;
  const recordIncomplete = isRecordIncomplete(record);
  const scrollExpandedCardIntoView = () => {
    scrollElementIntoView(cardRef.current, {
      gap: 18,
      topGap: 16,
      behavior: 'smooth',
      delay: 0,
    });
  };

  return (
    <motion.div
      ref={cardRef}
      className="[overflow-anchor:none]"
      data-tna-user-history-record-card={deleteOpen ? 'true' : undefined}
    >
      <Card
        surface="flat"
        data-tna-user-flat-record-card
        data-tna-record-incomplete={recordIncomplete ? 'true' : undefined}
        className={'transition-colors ' + (selected ? 'bg-white/[0.08]' : '')}
      >
        <div className={headerRowClass}>
          <button
            type="button"
            onClick={() => setExpanded((current) => !current)}
            aria-label={
              yenDate(record.date) + 'の詳細を' + (expanded ? '閉じる' : '表示')
            }
            aria-expanded={expanded || deleteOpen}
            aria-controls={detailId}
            className="min-w-0 flex-1 text-left focus-visible:rounded-md focus-visible:outline-2 focus-visible:outline-white/60"
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className={'text-[0.875rem] leading-[1.3] ' + numberTone}>
                {yenDate(record.date)}
              </p>
              {isRecordLocked ? (
                <span className="rounded-full bg-white/[0.08] px-2 py-1 text-[0.5625rem] leading-none font-bold text-white/60">
                  締め済み
                </span>
              ) : null}
              {recordIncomplete ? (
                <span className={hostIncompleteBadgeClass}>未完了</span>
              ) : null}
            </div>
            <div className="mt-1 flex items-center justify-between gap-2">
              <p className={metaTone}>{formatRecordClockRange(record)}</p>
              <ChevronDown
                className={
                  'h-4 w-4 shrink-0 transition-transform ' +
                  (recordIncomplete ? 'text-black ' : 'text-white/50 ') +
                  (expanded || deleteOpen ? 'rotate-180' : '')
                }
                aria-hidden="true"
              />
            </div>
          </button>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSelectForEdit(record.date)}
              disabled={isRecordLocked || isSaving}
              className={flatCardActionButtonClass + ' w-10 shrink-0'}
              data-tna-user-warning-action={
                recordIncomplete ? 'true' : undefined
              }
              aria-label={yenDate(record.date) + 'の記録を編集'}
            >
              <Icon name="edit" className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onToggleDelete(record.id)}
              disabled={isRecordLocked || isSaving}
              className={
                flatCardActionButtonClass + ' tna-text-danger w-10 shrink-0'
              }
              data-tna-user-warning-action={
                recordIncomplete ? 'true' : undefined
              }
              aria-label={yenDate(record.date) + 'の記録を削除'}
            >
              <Icon name="trash" className="h-4 w-4" />
            </button>
          </div>
        </div>
        <CollapsiblePanel
          open={expanded || deleteOpen}
          onOpenComplete={scrollExpandedCardIntoView}
        >
          <div
            id={detailId}
            data-tna-user-record-details
            data-tna-warning-detail={recordIncomplete ? 'true' : undefined}
            className="pt-2"
          >
            <p className={metaTone}>休憩 {record.breakMinutes}分</p>
            <AttendanceRecordMetrics
              surface="flat"
              record={record}
              overtimePolicies={overtimePolicies}
              overtimePolicyFallback={overtimePolicyFallback}
            />
            <CollapsiblePanel open={deleteOpen}>
              <ActionConfirmPanel
                surface="flat"
                className={recordIncomplete ? 'tna-warning-confirm-panel' : ''}
                message="この記録を削除しますか？"
                onCancel={onCancelDelete}
                onConfirm={() => void onDelete(record.id)}
                cancelDisabled={isSaving}
                confirmDisabled={isSaving}
                pending={isSaving && pendingRecordId === record.id}
                pendingLabel="削除中"
                confirmLabel="削除"
                data-tna-user-history-delete-panel={
                  deleteOpen ? 'true' : undefined
                }
              />
            </CollapsiblePanel>
          </div>
        </CollapsiblePanel>
      </Card>
    </motion.div>
  );
}
