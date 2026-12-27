import { useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { ChevronLeft, LockKeyhole } from 'lucide-react';
import type { PeriodLockAction } from './types';

const THUMB_SIZE = 48;
const TRACK_INSET = 6;
const COMPLETE_RATIO = 0.75;

type ActiveDrag = {
  pointerId: number;
  startX: number;
  travel: number;
  wasLocked: boolean;
};

type Props = {
  isLocked: boolean;
  isLoaded: boolean;
  isPending: boolean;
  isRefreshing?: boolean;
  onChange: (action: PeriodLockAction) => void | Promise<void>;
};

const clamp = (value: number) => Math.min(1, Math.max(0, value));

export function HostPeriodSwipeLock({
  isLocked,
  isLoaded,
  isPending,
  isRefreshing = false,
  onChange,
}: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const activeDragRef = useRef<ActiveDrag | null>(null);
  const pendingChangeRef = useRef(false);
  const [dragProgress, setDragProgress] = useState<number | null>(null);
  const [pendingTarget, setPendingTarget] = useState<boolean | null>(null);
  const disabled = !isLoaded || isPending || pendingTarget !== null;
  // Optimistically keep the thumb at its destination while saving.
  // Failed requests restore the server-confirmed state without an intermediate bounce.
  const shownLocked = pendingTarget ?? isLocked;
  const progress = dragProgress ?? (shownLocked ? 1 : 0);
  const thumbLeft = (1 - progress) * 100;
  const lockingInProgress = pendingTarget ?? !isLocked;
  // Show opaque success only after the locked state has been confirmed.
  const isConfirmedLocked =
    isLoaded &&
    isLocked &&
    !isPending &&
    pendingTarget === null &&
    dragProgress === null;
  const fillTone = isConfirmedLocked
    ? 'tna-lock-fill-confirmed'
    : 'tna-lock-fill-progress';
  const statusTone = 'text-white';
  const helperTone = isConfirmedLocked ? 'text-white/80' : 'text-white/55';
  const statusText = !isLoaded
    ? '確認中'
    : isPending
      ? isRefreshing
        ? '更新中'
        : lockingInProgress
          ? '締め中'
          : '解除中'
      : shownLocked
        ? '締め済み'
        : '未締め';

  const requestChange = (nextLocked: boolean) => {
    if (disabled || pendingChangeRef.current || nextLocked === isLocked) return;
    pendingChangeRef.current = true;
    setPendingTarget(nextLocked);
    void Promise.resolve(onChange(nextLocked ? 'lock' : 'unlock')).finally(
      () => {
        pendingChangeRef.current = false;
        setPendingTarget(null);
      },
    );
  };

  const finishDrag = (
    event: PointerEvent<HTMLDivElement>,
    cancelled: boolean,
  ) => {
    const drag = activeDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    activeDragRef.current = null;
    setDragProgress(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (cancelled || disabled) return;
    const dx = event.clientX - drag.startX;
    const distance = drag.wasLocked ? dx : -dx;
    if (distance >= drag.travel * COMPLETE_RATIO) {
      requestChange(!drag.wasLocked);
    }
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0 || activeDragRef.current) return;
    const width = trackRef.current?.getBoundingClientRect().width ?? 0;
    const travel = width - THUMB_SIZE - TRACK_INSET * 2;
    if (travel <= 0) return;
    activeDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      travel,
      wasLocked: isLocked,
    };
    setDragProgress(isLocked ? 1 : 0);
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = activeDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const distance = (event.clientX - drag.startX) / drag.travel;
    setDragProgress(clamp(drag.wasLocked ? 1 - distance : -distance));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (
      (!isLocked && (event.key === 'ArrowLeft' || event.key === 'Home')) ||
      (isLocked && (event.key === 'ArrowRight' || event.key === 'End'))
    ) {
      event.preventDefault();
      requestChange(!isLocked);
    }
  };

  return (
    <div
      ref={trackRef}
      data-tna-period-lock-track
      data-lock-state={
        !isLoaded ? 'loading' : shownLocked ? 'locked' : 'unlocked'
      }
      role="group"
      aria-label="締め操作をスワイプ"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => finishDrag(event, false)}
      onPointerCancel={(event) => finishDrag(event, true)}
      onLostPointerCapture={(event) => {
        if (activeDragRef.current?.pointerId !== event.pointerId) return;
        activeDragRef.current = null;
        setDragProgress(null);
      }}
      className="relative h-[60px] w-full touch-none overflow-hidden rounded-full border-0 bg-white/[0.09]"
    >
      <div
        data-tna-period-lock-fill
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 right-0 transition-[width] duration-200 ease-out motion-reduce:transition-none ${fillTone}`}
        style={{
          width: `${progress * 100}%`,
          transitionDuration: dragProgress === null ? undefined : '0ms',
        }}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 flex flex-col justify-center gap-0.5 ${
          shownLocked
            ? 'right-5 items-end text-right'
            : 'left-5 items-start text-left'
        }`}
      >
        <span
          className={`text-[0.875rem] leading-tight font-bold ${statusTone}`}
        >
          {statusText}
        </span>
        <span
          className={`text-[0.625rem] leading-tight font-medium tracking-[0.035em] ${helperTone}`}
        >
          {!isLoaded
            ? '締め状態を読み込み中'
            : isPending
              ? isRefreshing
                ? '最新の勤務情報を取得中'
                : '締め状態を保存中'
              : shownLocked
                ? '右へスワイプして解除'
                : '左へスワイプして締める'}
        </span>
      </div>
      <div className="pointer-events-none absolute inset-[6px]">
        <div
          data-tna-period-lock-thumb
          role="slider"
          aria-label="締め状態"
          aria-valuemin={0}
          aria-valuemax={1}
          aria-valuenow={shownLocked ? 0 : 1}
          aria-valuetext={statusText}
          aria-disabled={disabled}
          tabIndex={disabled ? -1 : 0}
          onKeyDown={onKeyDown}
          className={`pointer-events-auto absolute top-0 grid h-12 w-12 touch-none place-items-center rounded-full border-0 shadow-none transition-[left,transform,background-color] duration-200 ease-out outline-none select-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-950 motion-reduce:transition-none ${
            disabled
              ? 'cursor-not-allowed'
              : 'cursor-grab active:cursor-grabbing'
          } ${
            shownLocked
              ? 'bg-emerald-200 text-emerald-950'
              : 'bg-white text-neutral-950'
          }`}
          style={{
            left: `${thumbLeft}%`,
            transform: `translateX(-${thumbLeft}%)`,
            transitionDuration: dragProgress === null ? undefined : '0ms',
          }}
        >
          {shownLocked ? (
            <LockKeyhole
              className="h-6 w-6"
              strokeWidth={2.75}
              aria-hidden="true"
            />
          ) : (
            <ChevronLeft
              className="h-7 w-7"
              strokeWidth={2.75}
              aria-hidden="true"
            />
          )}
        </div>
      </div>
    </div>
  );
}
