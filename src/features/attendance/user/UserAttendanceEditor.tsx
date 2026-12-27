import { labelTone, metaTone, numberTone } from '../../../constants';
import { formatDurationHM, todayISO, yenDate } from '../../../utils/dateTime';
import {
  Card,
  Field,
  FieldGroup,
  Input,
  PrimaryButton,
  GhostButton,
} from '../../../components/ui';
import {
  headerRowClass,
  inlineErrorWithMarginClass,
} from '../../../components/layoutClassNames';
import { Icon } from '../../../components/Icon';
import { SectionCardHeader } from '../../../components/featureUi';
import type { UserAttendanceEditorModel } from './types';

export function UserAttendanceEditor({
  model,
}: {
  model: UserAttendanceEditorModel;
}) {
  const {
    formRef,
    selected,
    date,
    inputMetaText,
    timeStepSeconds,
    clockIn,
    clockOut,
    breakMinutes,
    canSelectBreakMinutes,
    canTypeBreakMinutes,
    normalizedBreakPresetMinutes,
    workMinutes,
    shouldShowRoundingLabel,
    roundingLabel,
    roundedClockIn,
    roundedClockOut,
    isSelectedPeriodLocked,
    recordsLoaded,
    recordsError,
    error,
    isSaving,
    pendingRecordId,
    saved,
    onDateChange,
    onClockInChange,
    onClockOutChange,
    onCurrentClockIn,
    onCurrentClockOut,
    onClearClockOut,
    onBreakPreset,
    onBreakMinutesChange,
    onBreakMinutesBlur,
    onSave,
  } = model;
  const controlsDisabled = !recordsLoaded || isSaving;
  return (
    <div ref={formRef}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void onSave();
        }}
      >
        <Card
          surface="flat"
          data-tna-user-editor-card
          className={`space-y-5 transition-colors ${selected ? 'bg-white/[0.09]' : ''}`}
        >
          <SectionCardHeader
            surface="flat"
            icon="clock"
            title={
              <span className="flex flex-wrap items-center gap-2">
                <span>{selected ? '記録を編集中' : '勤怠入力'}</span>
                {selected ? (
                  <span className="rounded-full bg-white px-2.5 py-1 text-[0.5625rem] leading-none font-bold tracking-[0.08em] text-neutral-950">
                    EDIT
                  </span>
                ) : null}
              </span>
            }
            description={
              selected
                ? `${yenDate(date)} の記録を編集しています`
                : inputMetaText
            }
          />

          <Field label="日付">
            <Input
              type="date"
              value={date}
              max={todayISO()}
              onChange={(event) => onDateChange(event.target.value)}
              disabled={controlsDisabled}
            />
          </Field>

          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
            <FieldGroup label="出勤">
              <div className="space-y-2">
                <Input
                  aria-label="出勤"
                  type="time"
                  step={timeStepSeconds}
                  value={clockIn}
                  onChange={(event) => onClockInChange(event.target.value)}
                  disabled={controlsDisabled}
                />
                <GhostButton
                  type="button"
                  surface="flat"
                  shape="pill"
                  onClick={onCurrentClockIn}
                  disabled={controlsDisabled}
                  className="w-full"
                >
                  現在時刻
                </GhostButton>
              </div>
            </FieldGroup>

            <FieldGroup label="退勤">
              <div className="space-y-2">
                <Input
                  aria-label="退勤"
                  type="time"
                  step={timeStepSeconds}
                  value={clockOut}
                  onChange={(event) => onClockOutChange(event.target.value)}
                  disabled={controlsDisabled}
                />
                <div className="grid gap-2">
                  <GhostButton
                    type="button"
                    surface="flat"
                    shape="pill"
                    onClick={onCurrentClockOut}
                    disabled={controlsDisabled}
                    className="w-full"
                  >
                    現在時刻
                  </GhostButton>
                  <GhostButton
                    type="button"
                    surface="flat"
                    shape="pill"
                    onClick={onClearClockOut}
                    disabled={controlsDisabled || !clockOut}
                    className="w-full text-white/60"
                  >
                    未入力
                  </GhostButton>
                </div>
              </div>
            </FieldGroup>
          </div>

          <FieldGroup label="休憩（分）">
            <div className="space-y-3">
              {canSelectBreakMinutes ? (
                <div className="grid grid-cols-4 gap-2">
                  {normalizedBreakPresetMinutes.map((minutes) => {
                    const selectedBreak = Number(breakMinutes || 0) === minutes;
                    return (
                      <button
                        key={minutes}
                        type="button"
                        onClick={() => onBreakPreset(minutes)}
                        disabled={controlsDisabled}
                        aria-pressed={selectedBreak}
                        className={`h-10 rounded-full border-0 px-2 text-[0.75rem] leading-none font-bold tracking-[0.04em] shadow-none transition-colors active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 ${selectedBreak ? 'bg-white text-neutral-950' : 'bg-white/[0.065] text-white/70'}`}
                      >
                        {minutes}分
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {canSelectBreakMinutes && canTypeBreakMinutes ? (
                <p className={`${metaTone} px-1 text-white/50`}>
                  選択肢を押すと下の入力欄に入ります。直接入力した場合は、入力欄の数字を休憩時間として保存します。
                </p>
              ) : null}

              {canTypeBreakMinutes ? (
                <Input
                  aria-label="休憩（分）"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  value={breakMinutes}
                  onChange={(event) => onBreakMinutesChange(event.target.value)}
                  onBlur={onBreakMinutesBlur}
                  disabled={controlsDisabled}
                />
              ) : (
                <p className={`${metaTone} px-1`}>
                  会社設定により、休憩時間は選択肢から選びます。
                </p>
              )}
            </div>
          </FieldGroup>

          <div
            data-tna-user-work-summary
            data-tna-work-incomplete={!clockOut ? 'true' : undefined}
            className="rounded-tl-none rounded-tr-[1.25rem] rounded-br-none rounded-bl-[1.25rem] bg-white/[0.045] p-4 shadow-none"
          >
            <div className={headerRowClass}>
              <p className={labelTone}>労働時間</p>
              <span
                data-tna-user-pending={clockOut ? undefined : 'true'}
                className="shrink-0 rounded-full bg-white/[0.085] px-2.5 py-1 text-[0.625rem] leading-none font-bold tracking-[0.08em] text-white/65"
              >
                {clockOut ? '計算可' : '未完了'}
              </span>
            </div>
            <p className={`mt-2 text-[2.125rem] leading-none ${numberTone}`}>
              {clockOut ? formatDurationHM(workMinutes) : '未確定'}
            </p>
            <p className="mt-2 text-[0.6875rem] leading-[1.55] font-medium tracking-[0.02em] text-white/55">
              {clockOut
                ? '入力内容を確認して保存してください'
                : '退勤未入力のため、後で修正が必要です'}
            </p>
            {shouldShowRoundingLabel ? (
              <div className="mt-3 rounded-tl-none rounded-tr-xl rounded-br-none rounded-bl-xl bg-white/[0.05] p-3">
                <p className="text-[0.6875rem] leading-[1.45] font-semibold tracking-[0.04em] text-white/55">
                  保存時は{roundingLabel}で切り下げます
                </p>
                <p className="mt-1 text-[0.75rem] leading-[1.45] font-bold tracking-[0.04em] text-white/75">
                  （保存時刻 {roundedClockIn} - {roundedClockOut || '未入力'}）
                </p>
              </div>
            ) : null}
          </div>

          {isSelectedPeriodLocked ? (
            <p className="tna-notice-warning rounded-tl-none rounded-tr-[1.1rem] rounded-br-none rounded-bl-[1.1rem] px-4 py-3 text-xs leading-[1.6] font-medium tracking-[0.02em]">
              この日付の締め期間はロックされています。記録の追加・更新はできません。
            </p>
          ) : null}
          {recordsError ? (
            <p role="alert" className={inlineErrorWithMarginClass}>
              {recordsError}
            </p>
          ) : null}
          {error ? (
            <p role="alert" className={inlineErrorWithMarginClass}>
              {error}
            </p>
          ) : null}

          <PrimaryButton
            surface="flat"
            shape="pill"
            type="submit"
            loading={isSaving && pendingRecordId === 'form'}
            loadingLabel={selected ? '更新中' : '追加中'}
            disabled={!recordsLoaded || isSelectedPeriodLocked || isSaving}
          >
            <Icon name="save" className="h-4 w-4" />
            {saved ? '保存しました' : selected ? '記録を更新' : '記録を追加'}
          </PrimaryButton>
        </Card>
      </form>
    </div>
  );
}
