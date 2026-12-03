import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { StreakSnapshot } from '../streaks/streakService';
import { StreakStar, type StreakMilestone, type StreakStarState } from './StreakStar';

interface StreakPopoverProps {
  streak: StreakSnapshot | null;
  loading: boolean;
  error: string | null;
}

interface PopoverPosition {
  top: number;
  left: number;
  maxHeight: number;
  mobile: boolean;
  mobileBottomOffset: number;
  mobileViewportHeight: number;
}

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
type Celebration = 'activity' | 'freeze' | 'milestone' | 'freeze-milestone';
const CELEBRATION_MILESTONES = [7, 14, 30, 60, 100];

function getMilestone(streakCount: number): StreakMilestone {
  if (streakCount >= 100) return 100;
  if (streakCount >= 60) return 60;
  if (streakCount >= 30) return 30;
  if (streakCount >= 14) return 14;
  if (streakCount >= 7) return 7;
  if (streakCount >= 3) return 3;
  return 0;
}

function getDayStarState(status: string): StreakStarState {
  if (status === 'active') return 'active';
  if (status === 'freeze') return 'frozen';
  if (status === 'missed') return 'broken';
  return 'muted';
}

function formatDay(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
}

function getStatusMessage(streak: StreakSnapshot): string {
  if (streak.week.some((day) => day.date === streak.localDate && day.status === 'active')) {
    return 'Your streak is alive!';
  }
  if (streak.currentStreak === 0 && streak.week.some((day) => day.status === 'missed')) {
    return 'Your streak has broken. Start a new one!';
  }
  if (streak.week.some((day) => day.status === 'freeze')) {
    return 'A frozen star protected your streak.';
  }
  if (streak.currentStreak === 0) {
    return 'One activity can start your streak.';
  }
  if (streak.freezeCount === 0) {
    return 'One activity keeps your streak alive.';
  }
  return 'Keep your star shining.';
}

export const StreakPopover: React.FC<StreakPopoverProps> = ({ streak, loading, error }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const previousStreakRef = useRef<StreakSnapshot | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [position, setPosition] = useState<PopoverPosition | null>(null);
  const [celebration, setCelebration] = useState<Celebration | null>(null);

  const closePopover = () => {
    setOpen(false);
    setIsClosing(true);
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      setIsClosing(false);
      closeTimerRef.current = null;
    }, 150);
  };

  useEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;

      const viewport = window.visualViewport;
      const viewportWidth = viewport?.width ?? window.innerWidth;
      const viewportHeight = viewport?.height ?? window.innerHeight;
      const viewportOffsetTop = viewport?.offsetTop ?? 0;
      const mobile = viewportWidth < 640;
      const width = Math.min(384, Math.max(0, viewportWidth - 24));
      const left = Math.max(12, Math.min(rect.right - width, viewportWidth - width - 12));
      const top = rect.bottom + 8;
      setPosition({
        top,
        left,
        maxHeight: Math.max(0, window.innerHeight - top - 12),
        mobile,
        mobileBottomOffset: Math.max(0, window.innerHeight - viewportOffsetTop - viewportHeight),
        mobileViewportHeight: viewportHeight,
      });
    };

    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        closePopover();
      }
    };

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closePopover();
        triggerRef.current?.focus();
      }
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('orientationchange', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    window.visualViewport?.addEventListener('resize', updatePosition);
    window.visualViewport?.addEventListener('scroll', updatePosition);
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    document.addEventListener('keydown', closeOnEscape);

    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('orientationchange', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      window.visualViewport?.removeEventListener('resize', updatePosition);
      window.visualViewport?.removeEventListener('scroll', updatePosition);
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  useEffect(() => () => {
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
  }, []);

  useEffect(() => {
    if (!streak) {
      previousStreakRef.current = null;
      return;
    }

    const previous = previousStreakRef.current;
    previousStreakRef.current = streak;
    if (!previous) return;

    const wasTodayActive = previous.week.some(
      (day) => day.date === previous.localDate && day.status === 'active'
    );
    const isTodayActive = streak.week.some(
      (day) => day.date === streak.localDate && day.status === 'active'
    );
    const reachedMilestone = CELEBRATION_MILESTONES.some(
      (milestone) => previous.currentStreak < milestone && streak.currentStreak >= milestone
    );
    const earnedFreeze = streak.freezeCount > previous.freezeCount;

    const nextCelebration: Celebration | null = earnedFreeze && reachedMilestone
      ? 'freeze-milestone'
      : earnedFreeze
        ? 'freeze'
        : reachedMilestone
          ? 'milestone'
          : !wasTodayActive && isTodayActive
            ? 'activity'
            : null;

    if (!nextCelebration) return;
    setCelebration(nextCelebration);
    const timeout = window.setTimeout(() => setCelebration(null), 1100);
    return () => window.clearTimeout(timeout);
  }, [streak]);

  const currentStreak = streak?.currentStreak ?? 0;
  const isActive = currentStreak > 0;
  const isBroken = Boolean(
    streak?.week.some((day) => day.status === 'missed')
    && currentStreak === 0
  );
  const todayIsActive = Boolean(
    streak?.week.some((day) => day.date === streak.localDate && day.status === 'active')
  );
  const hasRecentFreeze = Boolean(streak?.week.some((day) => day.status === 'freeze'));
  const triggerStarState: StreakStarState = isBroken
    ? 'broken'
    : isActive
      ? hasRecentFreeze && !todayIsActive ? 'frozen' : 'active'
      : 'muted';
  const milestone = getMilestone(currentStreak);
  const rewardPercent = streak
    ? streak.freezeCount === 5
      ? 100
      : (streak.rewardProgress / 14) * 100
    : 0;

  return (
    <div ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          if (open) {
            closePopover();
          } else {
            if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
            closeTimerRef.current = null;
            setIsClosing(false);
            setOpen(true);
          }
        }}
        aria-label={`Streak: ${currentStreak} ${currentStreak === 1 ? 'day' : 'days'}. Open streak details`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls="dayflow-streak-popover"
        className={`streak-trigger streak-trigger--${triggerStarState} relative flex min-h-11 min-w-12 items-center justify-center gap-1.5 rounded-xl border px-2.5 text-sm font-semibold text-primary-theme shadow-xs transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent-theme`}
        title="View your streak"
      >
        <StreakStar state={triggerStarState} size="header" milestone={milestone} celebration={celebration} />
        <span>{currentStreak}</span>
      </button>

      {(open || isClosing) && position && (
        <div
          id="dayflow-streak-popover"
          role="dialog"
          aria-label="Your streak"
          style={position.mobile ? {
            position: 'fixed',
            left: 'max(12px, env(safe-area-inset-left))',
            right: 'max(12px, env(safe-area-inset-right))',
            bottom: `calc(${position.mobileBottomOffset}px + max(12px, env(safe-area-inset-bottom)))`,
            width: 'auto',
            maxHeight: `min(${Math.max(0, position.mobileViewportHeight * 0.84)}px, max(0px, calc(${position.mobileViewportHeight}px - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 24px)))`,
            boxSizing: 'border-box',
          } : {
            position: 'fixed',
            top: position.top,
            left: position.left,
            width: 'min(24rem, calc(100vw - 1.5rem))',
            maxHeight: position.maxHeight,
            boxSizing: 'border-box',
          }}
          className={`z-[60] overflow-x-hidden overflow-y-auto overscroll-contain rounded-2xl border border-theme bg-card-theme p-4 text-primary-theme shadow-elevated sm:p-5 ${position.mobile ? 'streak-popover-mobile' : ''} ${isClosing ? 'streak-popover-exit' : 'streak-popover-enter'}`}
        >
          <div className="flex items-start gap-3">
            <StreakStar state={triggerStarState} size="hero" milestone={milestone} celebration={celebration} />
            <div className="min-w-0 flex-1 pt-1">
              <p className="text-sm font-semibold text-secondary-theme">Current Streak</p>
              <p className="mt-0.5 text-2xl font-extrabold leading-tight text-primary-theme">
                {currentStreak} {currentStreak === 1 ? 'day' : 'days'}
              </p>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <span className="inline-flex items-center gap-2 rounded-full border border-theme bg-secondary-theme px-3 py-1.5 text-xs font-semibold text-primary-theme">
                <span className={`h-2.5 w-2.5 rounded-full ${isActive ? 'bg-amber-500' : isBroken ? 'bg-slate-500' : 'bg-tertiary-theme'}`} />
                {isActive ? 'Alive' : isBroken ? 'Broken' : 'Ready'}
              </span>
              <button
                type="button"
                onClick={closePopover}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-secondary-theme transition-colors hover:bg-card-hover hover:text-primary-theme sm:hidden"
                aria-label="Close streak details"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="my-4 border-t border-theme" />

          <div className="flex items-center gap-3">
            <StreakStar state="frozen" size="day" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-primary-theme">Streak Freezes</p>
              <p className="text-xs text-secondary-theme">Use a freeze if you miss a day.</p>
            </div>
            <p className="shrink-0 text-xl font-bold text-primary-theme" aria-label={`${streak?.freezeCount ?? 0} of 5 freezes`}>
              {streak?.freezeCount ?? 0} / 5
            </p>
          </div>

          <div className="my-4 border-t border-theme" />

          <section aria-labelledby="streak-week-title">
            <h3 id="streak-week-title" className="text-sm font-bold text-primary-theme">This Week</h3>
            {streak ? (
              <div className="mt-3 grid grid-cols-7 gap-1.5">
                {streak.week.map((day, index) => {
                  const label = day.status === 'active'
                    ? 'active'
                    : day.status === 'freeze'
                      ? 'freeze used'
                      : day.status === 'missed'
                        ? 'missed'
                        : 'no activity';
                  const isToday = day.date === streak.localDate;
                  const starState = getDayStarState(day.status);
                  return (
                    <div
                      key={day.date}
                      className="flex min-w-0 flex-col items-center gap-1.5"
                      title={`${formatDay(day.date)}: ${label}`}
                    >
                      <span
                        role="img"
                        aria-label={`${formatDay(day.date)}: ${label}`}
                        className={`streak-week-star${isToday ? ' streak-week-star--today' : ''}`}
                      >
                        <StreakStar state={starState} size="day" milestone={starState === 'active' ? milestone : 0} />
                      </span>
                      <span className="text-[11px] text-secondary-theme">{DAY_LABELS[index]}</span>
                    </div>
                  );
                })}
              </div>
            ) : loading ? (
              <p className="mt-3 text-xs text-secondary-theme" role="status">Loading this week…</p>
            ) : null}
          </section>

          <div className="my-4 border-t border-theme" />

          <section aria-label="Next freeze reward">
            <div className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-primary-theme">
                <StreakStar state="active" size="reward" milestone={14} />
                <span>Next Freeze in</span>
              </span>
              <span className="shrink-0 text-sm font-bold text-primary-theme">
                {streak?.freezeCount === 5 ? 'Inventory full' : `${streak?.rewardProgress ?? 0} / 14 days`}
              </span>
            </div>
            <div
              className="mt-2 h-2 overflow-hidden rounded-full bg-tertiary-theme"
              role="progressbar"
              aria-label="Progress towards next freeze"
              aria-valuemin={0}
              aria-valuemax={14}
              aria-valuenow={streak?.freezeCount === 5 ? 14 : streak?.rewardProgress ?? 0}
            >
              <div
                className="streak-reward-progress h-full rounded-full transition-[width] duration-300"
                style={{ width: `${rewardPercent}%` }}
              />
            </div>
          </section>

          {error && (
            <p className="mt-3 rounded-xl border border-theme bg-secondary-theme p-3 text-xs text-secondary-theme" role="alert">
              {error}
            </p>
          )}

          {streak ? (
            <p className="mt-4 flex items-center gap-2 rounded-xl border border-theme bg-secondary-theme p-3 text-xs text-primary-theme" role="status">
              <StreakStar
                state={todayIsActive ? 'active' : isBroken ? 'broken' : hasRecentFreeze ? 'frozen' : isActive ? 'active' : 'muted'}
                size="reward"
              />
              <span>{getStatusMessage(streak)}</span>
            </p>
          ) : !loading && !error ? (
            <p className="mt-4 rounded-xl border border-theme bg-secondary-theme p-3 text-xs text-secondary-theme" role="status">
              Streak information is not available yet.
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
};
