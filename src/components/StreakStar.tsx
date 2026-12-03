import React, { useId } from 'react';

export type StreakStarState = 'active' | 'frozen' | 'broken' | 'muted';
export type StreakMilestone = 0 | 3 | 7 | 14 | 30 | 60 | 100;

interface StreakStarProps {
  state: StreakStarState;
  size?: 'header' | 'day' | 'reward' | 'hero';
  milestone?: StreakMilestone;
  celebration?: 'activity' | 'freeze' | 'milestone' | 'freeze-milestone' | null;
  className?: string;
}

const STAR_PATH = 'M50 7.5 61.6 37.2 93.5 39.4 69 59.8 76.8 91.8 50 74.4 23.2 91.8 31 59.8 6.5 39.4 38.4 37.2Z';

export const StreakStar: React.FC<StreakStarProps> = ({
  state,
  size = 'day',
  milestone = 0,
  celebration = null,
  className = '',
}) => {
  const rawId = useId().replace(/:/g, '');
  const fillId = `streak-star-fill-${rawId}`;
  const coreId = `streak-star-core-${rawId}`;
  const glowId = `streak-star-glow-${rawId}`;
  const filterId = `streak-star-filter-${rawId}`;
  const isActive = state === 'active';
  const isFrozen = state === 'frozen';
  const isBroken = state === 'broken';
  const isMuted = state === 'muted';

  return (
    <span
      className={`streak-star streak-star--${state} streak-star--${size} streak-star--milestone-${milestone}${celebration ? ` streak-star--celebration-${celebration}` : ''} ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 100 100" focusable="false">
        <defs>
          <linearGradient id={fillId} x1="18%" y1="8%" x2="82%" y2="94%">
            {isActive && (
              <>
                <stop offset="0%" stopColor="#fff4b0" />
                <stop offset="34%" stopColor="#ffd45c" />
                <stop offset="68%" stopColor="#f4a51c" />
                <stop offset="100%" stopColor="#b96a11" />
              </>
            )}
            {isFrozen && (
              <>
                <stop offset="0%" stopColor="#f1fdff" />
                <stop offset="38%" stopColor="#a8f0ff" />
                <stop offset="72%" stopColor="#58b9df" />
                <stop offset="100%" stopColor="#3475a5" />
              </>
            )}
            {isBroken && (
              <>
                <stop offset="0%" stopColor="#cbd1db" />
                <stop offset="48%" stopColor="#818a98" />
                <stop offset="100%" stopColor="#424b5a" />
              </>
            )}
            {isMuted && (
              <>
                <stop offset="0%" stopColor="#a3aab6" />
                <stop offset="100%" stopColor="#687181" />
              </>
            )}
          </linearGradient>
          <radialGradient id={coreId} cx="45%" cy="36%" r="65%">
            <stop offset="0%" stopColor="#fffbe0" stopOpacity=".95" />
            <stop offset="45%" stopColor={isFrozen ? '#d9fbff' : '#ffe59a'} stopOpacity=".45" />
            <stop offset="100%" stopColor={isFrozen ? '#63d8ff' : '#ffbd45'} stopOpacity="0" />
          </radialGradient>
          <linearGradient id={glowId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={isFrozen ? '#c8f7ff' : '#fff3b2'} stopOpacity=".9" />
            <stop offset="100%" stopColor={isFrozen ? '#43bfe9' : '#e58a12'} stopOpacity="0" />
          </linearGradient>
          <filter id={filterId} x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation={isActive && milestone >= 30 ? '3.2' : '1.8'} />
          </filter>
        </defs>

        {isActive && milestone >= 7 && (
          <g className="streak-star__comet" fill="none" stroke={`url(#${glowId})`} strokeLinecap="round">
            <path d="M22 71 Q10 77 5 89" strokeWidth="5" opacity=".34" />
            <path d="M27 67 Q18 72 14 80" strokeWidth="2" opacity=".8" />
            {milestone >= 60 && <path d="M18 73 Q6 81 2 94" strokeWidth="2" opacity=".48" />}
          </g>
        )}

        {isActive && milestone >= 14 && (
          <circle
            cx="50"
            cy="50"
            r="46"
            fill="none"
            stroke={`url(#${glowId})`}
            strokeWidth="1.5"
            strokeDasharray={milestone >= 100 ? '1 4' : '2 6'}
            opacity={milestone >= 30 ? '.72' : '.45'}
          />
        )}

        {(isActive || isFrozen) && (
          <path
            d={STAR_PATH}
            fill={`url(#${glowId})`}
            opacity={isActive ? '.55' : '.38'}
            filter={`url(#${filterId})`}
            transform="scale(1.03) translate(-1.5 -1.5)"
          />
        )}

        <path
          d={STAR_PATH}
          fill={isMuted ? 'none' : `url(#${fillId})`}
          stroke={isMuted ? 'currentColor' : isActive ? '#ffe8a0' : isFrozen ? '#d6f8ff' : '#c7ced8'}
          strokeOpacity={isMuted ? '.72' : '.9'}
          strokeWidth={isMuted ? '3.2' : '2'}
          strokeLinejoin="round"
          className="streak-star__body"
        />

        {!isMuted && (
          <>
            <path d="M50 14 58.2 38.8 50 50Z" fill={`url(#${coreId})`} opacity=".9" />
            <path d="M50 14 50 50 12 41Z" fill="#fff" opacity={isActive ? '.13' : isFrozen ? '.2' : '.08'} />
            <ellipse cx="48" cy="39" rx="8" ry="15" fill={`url(#${coreId})`} opacity=".75" />
          </>
        )}

        {isFrozen && (
          <g className="streak-star__frost" fill="none" stroke="#effdff" strokeLinecap="round">
            <path d="M20 50h14m-7-7v14m-5-12 10 10m0-10L22 55" strokeWidth="1.6" opacity=".88" />
            <path d="m74 26 3 3m-3 0 3-3M73 72l2 2m-2 0 2-2" strokeWidth="1.5" opacity=".85" />
          </g>
        )}

        {isBroken && (
          <path
            d="m56 13-7 18 9 8-12 11 8 8-12 8 5 17"
            fill="none"
            stroke="#303846"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="streak-star__crack"
          />
        )}

        {isActive && (
          <g className="streak-star__sparkles" fill="#fff5c9">
            <path d="M83 18v6m-3-3h6" stroke="#fff5c9" strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="18" cy="25" r="1.8" />
            {(milestone >= 30) && <circle cx="79" cy="77" r="1.6" />}
            {(milestone >= 100) && <path d="M28 17v4m-2-2h4" stroke="#fff5c9" strokeWidth="1.5" strokeLinecap="round" />}
          </g>
        )}

        {isBroken && (
          <g className="streak-star__fade" fill="#c5ccd6">
            <circle cx="84" cy="25" r="1.7" />
            <circle cx="18" cy="77" r="1.3" />
            <circle cx="77" cy="83" r="1" />
          </g>
        )}
      </svg>
    </span>
  );
};
