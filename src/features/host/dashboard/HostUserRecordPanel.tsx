import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { metaTone, motionEase, sectionTitleTone } from '../../../constants';
import { IconButton } from '../../../components/featureUi';
import {
  collapsibleContentClass,
  plainStatusErrorClass,
  plainStatusTextClass,
  sectionHeadingRowClass,
} from '../../../components/layoutClassNames';
import { HostAttendanceRecordCard } from './HostAttendanceRecordCard';
import type { HostUserRecordPanelModel } from './types';

function UserRecordStatusCard({
  statusKey,
  visible,
  children,
  error = false,
}: {
  statusKey: string;
  visible: boolean;
  children: ReactNode;
  error?: boolean;
}) {
  return (
    <motion.div
      key={statusKey}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: visible ? 1 : 0, y: visible ? 0 : 10 }}
      transition={{
        duration: 0.2,
        delay: visible ? 0.05 : 0,
        ease: motionEase,
      }}
    >
      <p
        role={error ? 'alert' : undefined}
        className={error ? plainStatusErrorClass : plainStatusTextClass}
      >
        {children}
      </p>
    </motion.div>
  );
}

export function HostUserRecordPanel({
  model,
}: {
  model: HostUserRecordPanelModel;
}) {
  const {
    isOpen,
    selectedUserRecordId,
    renderedUserRecordId,
    renderedUserRecordUser,
    renderedUserMonthRecords,
    isContentVisible,
    selectedPeriodRangeLabel,
    recordsLoaded,
    recordsError,
    isDashboardRefreshing = false,
    overtimePolicies,
    overtimePolicyFallback,
    onTransitionClosed,
    onShowContent,
    onExport,
  } = model;

  return (
    <div
      className={`mt-0 grid overflow-hidden transition-[grid-template-rows] duration-300 ease-[var(--tna-motion-ease)] ${
        isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
      }`}
      onTransitionEnd={(event) => {
        if (event.propertyName !== 'grid-template-rows') return;
        if (selectedUserRecordId) {
          onShowContent();
          return;
        }
        onTransitionClosed();
      }}
      aria-hidden={!isOpen}
      inert={!isOpen}
    >
      <div className={collapsibleContentClass}>
        {renderedUserRecordUser ? (
          <section
            className={`space-y-3 pt-4 transition-[opacity,transform] duration-200 ease-out ${
              isContentVisible
                ? 'pointer-events-auto translate-y-0 opacity-100'
                : 'pointer-events-none translate-y-2 opacity-0'
            }`}
            aria-hidden={!isContentVisible}
            inert={!isContentVisible}
          >
            <motion.div
              key={`${renderedUserRecordId || 'user-record'}-heading`}
              initial={{ opacity: 0, y: 8 }}
              animate={{
                opacity: isContentVisible ? 1 : 0,
                y: isContentVisible ? 0 : 8,
              }}
              transition={{ duration: 0.18, ease: motionEase }}
              className={sectionHeadingRowClass}
            >
              <div className="min-w-0">
                <h2 className={`${sectionTitleTone} truncate`}>月別記録</h2>
                <p className={`mt-1 ${metaTone}`}>
                  {selectedPeriodRangeLabel} ／{' '}
                  {renderedUserMonthRecords.length}件
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {isContentVisible && renderedUserMonthRecords.length > 0 ? (
                  <IconButton
                    icon="download"
                    label={`${renderedUserRecordUser.displayName}の月別記録CSVを出力`}
                    title="CSV"
                    disabled={
                      !recordsLoaded ||
                      Boolean(recordsError) ||
                      isDashboardRefreshing
                    }
                    onClick={onExport}
                  />
                ) : null}
              </div>
            </motion.div>

            <div className="space-y-2">
              {recordsError ? (
                <UserRecordStatusCard
                  statusKey={`${renderedUserRecordId || 'user-record'}-error`}
                  visible={isContentVisible}
                  error
                >
                  {recordsError}
                </UserRecordStatusCard>
              ) : null}

              {!recordsLoaded ? (
                recordsError ? null : (
                  <UserRecordStatusCard
                    statusKey={`${renderedUserRecordId || 'user-record'}-loading`}
                    visible={isContentVisible}
                  >
                    記録をDBから読み込み中です。
                  </UserRecordStatusCard>
                )
              ) : renderedUserMonthRecords.length === 0 ? (
                <UserRecordStatusCard
                  statusKey={`${renderedUserRecordId || 'user-record'}-empty`}
                  visible={isContentVisible}
                >
                  このuserの記録はありません。
                </UserRecordStatusCard>
              ) : (
                renderedUserMonthRecords.map((record, index) => (
                  <motion.div
                    key={`${renderedUserRecordId || 'user-record'}-${record.id}`}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{
                      opacity: isContentVisible ? 1 : 0,
                      y: isContentVisible ? 0 : 10,
                    }}
                    transition={{
                      duration: 0.22,
                      delay: isContentVisible
                        ? Math.min(0.06 + index * 0.035, 0.28)
                        : 0,
                      ease: motionEase,
                    }}
                  >
                    <HostAttendanceRecordCard
                      record={record}
                      overtimePolicies={overtimePolicies}
                      overtimePolicyFallback={overtimePolicyFallback}
                    />
                  </motion.div>
                ))
              )}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
