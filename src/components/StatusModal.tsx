import React, { useEffect, useId, useState } from 'react';
import { formatBroadcastClock, getPossessionPercentages } from '../game/physics';
import { GameState, KitColors, WorldState } from '../game/types';

interface StatusModalProps {
  gameState: GameState;
  world: WorldState;
  onResume: () => void;
  onStartSecondHalf: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
}

function parseHexRgb(hex: string): [number, number, number] {
  const cleaned = hex.trim().replace('#', '');
  if (cleaned.length === 3) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return [r, g, b];
    }
  } else if (cleaned.length >= 6) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return [r, g, b];
    }
  }
  return [226, 232, 240];
}

function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = parseHexRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Ensures dark team primary colors remain crisp and legible as text on obsidian glass
 * by subtly lifting luminance while preserving hue.
 */
function ensureLegibleOnDark(hex: string): string {
  const [r, g, b] = parseHexRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (lum >= 0.42) return hex;
  const boost = Math.min(0.68, (0.52 - lum) * 1.45);
  const nr = Math.round(r + (255 - r) * boost);
  const ng = Math.round(g + (255 - g) * boost);
  const nb = Math.round(b + (255 - b) * boost);
  return `rgb(${nr}, ${ng}, ${nb})`;
}

interface ClubShieldCrestProps {
  kit: KitColors;
  glowVar: string;
}

const ClubShieldCrest: React.FC<ClubShieldCrestProps> = ({ kit, glowVar }) => {
  const clipId = useId();
  const secondary = kit.secondary || '#FFFFFF';

  return (
    <div
      className="relative flex h-12 w-12 shrink-0 items-center justify-center"
      style={{ filter: `drop-shadow(0 0 12px ${glowVar})` }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 40 44" className="h-12 w-11">
        <defs>
          <clipPath id={clipId}>
            <path d="M20 2.5L36 7.5V21.5C36 31.8 29.1 38.6 20 41.8C10.9 38.6 4 31.8 4 21.5V7.5L20 2.5Z" />
          </clipPath>
          <linearGradient id={`${clipId}-sheen`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="rgba(255,255,255,0.28)" />
            <stop offset="48%" stopColor="rgba(255,255,255,0.04)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0.34)" />
          </linearGradient>
        </defs>

        <g clipPath={`url(#${clipId})`}>
          {/* Base primary fill */}
          <rect x="0" y="0" width="40" height="44" fill={kit.primary} />

          {/* Minimal geometric pattern accent reflecting club kit */}
          {kit.pattern === 'vertical_stripes' && (
            <>
              <rect x="11" y="0" width="5.5" height="44" fill={secondary} opacity="0.82" />
              <rect x="23.5" y="0" width="5.5" height="44" fill={secondary} opacity="0.82" />
            </>
          )}
          {kit.pattern === 'hoops' && (
            <>
              <rect x="0" y="12" width="40" height="6" fill={secondary} opacity="0.82" />
              <rect x="0" y="25" width="40" height="6" fill={secondary} opacity="0.82" />
            </>
          )}
          {kit.pattern === 'diagonal_sash' && (
            <polygon points="-4,34 32,-2 44,6 8,42" fill={secondary} opacity="0.84" />
          )}
          {kit.pattern === 'solid' && (
            <>
              <path d="M20 2.5L36 7.5V21.5C36 31.8 29.1 38.6 20 41.8V2.5Z" fill="rgba(0,0,0,0.18)" />
              <path
                d="M11 16.5L20 23L29 16.5"
                fill="none"
                stroke={secondary}
                strokeWidth="2.4"
                strokeLinecap="square"
                opacity="0.85"
              />
            </>
          )}

          {/* Subtle glass sheen */}
          <rect x="0" y="0" width="40" height="44" fill={`url(#${clipId}-sheen)`} />
        </g>

        {/* Crisp inner & outer specular shield outline */}
        <path
          d="M20 2.5L36 7.5V21.5C36 31.8 29.1 38.6 20 41.8C10.9 38.6 4 31.8 4 21.5V7.5L20 2.5Z"
          fill="none"
          stroke="rgba(255,255,255,0.42)"
          strokeWidth="1.35"
        />
        <path
          d="M20 5.5L33 9.5V21.2C33 29.8 27.4 35.6 20 38.4C12.6 35.6 7 29.8 7 21.2V9.5L20 5.5Z"
          fill="none"
          stroke="rgba(255,255,255,0.14)"
          strokeWidth="0.9"
        />
      </svg>
    </div>
  );
};

export const StatusModal: React.FC<StatusModalProps> = ({
  gameState,
  world,
  onResume,
  onStartSecondHalf,
  onRestart,
  onReturnTitle,
}) => {
  const isOpen =
    gameState === 'paused' ||
    gameState === 'halftime' ||
    gameState === 'gameover';

  const [animateBars, setAnimateBars] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setAnimateBars(false);
      return;
    }
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setAnimateBars(true);
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [isOpen, gameState]);

  if (!isOpen) {
    return null;
  }

  const isPaused = gameState === 'paused';
  const isHalfTime = gameState === 'halftime';
  const {
    homeScore,
    awayScore,
    homeShots,
    awayShots,
    homeShotsOnTarget,
    awayShotsOnTarget,
    homePassesCompleted,
    homePassesAttempted,
    awayPassesCompleted,
    awayPassesAttempted,
    homeTacklesWon,
    awayTacklesWon,
    homeYellowCards,
    awayYellowCards,
    homeRedCards,
    awayRedCards,
  } = world.stats;

  const possession = getPossessionPercentages(world);
  const homePassAccuracy =
    homePassesAttempted > 0
      ? Math.round((homePassesCompleted / homePassesAttempted) * 100)
      : 100;
  const awayPassAccuracy =
    awayPassesAttempted > 0
      ? Math.round((awayPassesCompleted / awayPassesAttempted) * 100)
      : 100;

  const isVictory = homeScore > awayScore;
  const isDraw = homeScore === awayScore;

  const headline = isPaused
    ? 'MATCH PAUSED'
    : isHalfTime
      ? 'HALF TIME'
      : isVictory
        ? 'FULL TIME · VICTORY'
        : isDraw
          ? 'FULL TIME · DRAW'
          : 'FULL TIME · DEFEAT';

  const subheadline = isPaused
    ? 'Live tactical timeout from the touchline'
    : isHalfTime
      ? null
      : isVictory
        ? `${world.homeKit.name} claim the win under the floodlights`
        : isDraw
          ? 'Level after 90 minutes of competitive football'
          : `${world.awayKit.name} take the result at the final whistle`;

  const broadcastLabel = isPaused
    ? 'LIVE BROADCAST · TACTICAL PAUSE'
    : isHalfTime
      ? 'LIVE HALFTIME SHOW'
      : 'OFFICIAL FULL-TIME REPORT';

  const clockBadge = isHalfTime
    ? '45:00 HT'
    : gameState === 'gameover'
      ? '90:00 FT'
      : `${formatBroadcastClock(world.elapsedSeconds, world.matchDurationSeconds)} LIVE`;

  // Normalize head-to-head percentages for animated tug-of-war broadcast bars
  const calcSplitPct = (hVal: number, aVal: number, fallbackHome = 50) => {
    const total = hVal + aVal;
    if (total <= 0) return fallbackHome;
    if (hVal <= 0) return 3;
    if (aVal <= 0) return 97;
    return Math.max(6, Math.min(94, Math.round((hVal / total) * 100)));
  };

  const shotsHomeShare = calcSplitPct(homeShots, awayShots, 50);
  const passHomeShare = calcSplitPct(homePassAccuracy, awayPassAccuracy, 50);
  const tackleHomeShare = calcSplitPct(homeTacklesWon, awayTacklesWon, 50);

  const fieldW = Math.max(1, world.fieldRight - world.fieldLeft);
  const fieldD = Math.max(1, world.fieldBottom - world.fieldTop);
  const toPitchX = (wx: number) =>
    Math.max(4, Math.min(96, ((wx - world.fieldLeft) / fieldW) * 100));
  const toPitchY = (wz: number) =>
    Math.max(8, Math.min(92, ((wz - world.fieldTop) / fieldD) * 100));

  const homeColor = world.homeKit.primary;
  const awayColor = world.awayKit.primary;
  const homeText = ensureLegibleOnDark(homeColor);
  const awayText = ensureLegibleOnDark(awayColor);

  const themeVars = {
    '--home-color': homeColor,
    '--away-color': awayColor,
    '--home-text': homeText,
    '--away-text': awayText,
    '--home-glow': hexToRgba(homeColor, 0.45),
    '--away-glow': hexToRgba(awayColor, 0.45),
    '--home-soft': hexToRgba(homeColor, 0.14),
    '--away-soft': hexToRgba(awayColor, 0.14),
    '--home-border': hexToRgba(homeColor, 0.34),
    '--away-border': hexToRgba(awayColor, 0.34),
    '--home-radial': hexToRgba(homeColor, 0.13),
    '--away-radial': hexToRgba(awayColor, 0.13),
  } as React.CSSProperties;

  const statRows = [
    {
      label: 'BALL POSSESSION',
      leftValue: (
        <span style={{ color: 'var(--home-text)' }}>{possession.home}%</span>
      ),
      rightValue: (
        <span style={{ color: 'var(--away-text)' }}>{possession.away}%</span>
      ),
      homePct: possession.home,
      awayPct: possession.away,
      barHeight: 'h-2',
    },
    {
      label: 'SHOTS (ON TARGET)',
      leftValue: (
        <span className="text-white">
          {Math.round(homeShots)}{' '}
          <span
            className="text-[11px] font-semibold"
            style={{ color: 'var(--home-text)' }}
          >
            ({Math.round(homeShotsOnTarget)} OT)
          </span>
        </span>
      ),
      rightValue: (
        <span className="text-white">
          <span
            className="text-[11px] font-semibold"
            style={{ color: 'var(--away-text)' }}
          >
            ({Math.round(awayShotsOnTarget)} OT)
          </span>{' '}
          {Math.round(awayShots)}
        </span>
      ),
      homePct: shotsHomeShare,
      awayPct: 100 - shotsHomeShare,
      barHeight: 'h-1.5',
    },
    {
      label: 'PASS ACCURACY',
      leftValue: (
        <span style={{ color: 'var(--home-text)' }}>{homePassAccuracy}%</span>
      ),
      rightValue: (
        <span style={{ color: 'var(--away-text)' }}>{awayPassAccuracy}%</span>
      ),
      homePct: passHomeShare,
      awayPct: 100 - passHomeShare,
      barHeight: 'h-1.5',
    },
    {
      label: 'TACKLES WON',
      leftValue: (
        <span style={{ color: 'var(--home-text)' }}>
          {Math.round(homeTacklesWon)}
        </span>
      ),
      rightValue: (
        <span style={{ color: 'var(--away-text)' }}>
          {Math.round(awayTacklesWon)}
        </span>
      ),
      homePct: tackleHomeShare,
      awayPct: 100 - tackleHomeShare,
      barHeight: 'h-1.5',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#03050A]/70 px-4 py-3 pointer-events-auto font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-headline"
      style={themeVars}
    >
      <div
        className={`relative w-full max-w-[780px] rounded-2xl text-white overflow-hidden transition-all duration-300 ${
          animateBars
            ? 'opacity-100 translate-y-0 scale-100'
            : 'opacity-0 translate-y-3 scale-[0.985]'
        }`}
        style={{
          backgroundColor: 'rgba(8, 10, 15, 0.84)',
          backdropFilter: 'blur(22px)',
          WebkitBackdropFilter: 'blur(22px)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          boxShadow:
            '0 32px 96px rgba(0, 0, 0, 0.88), inset 0 1px 0 rgba(255, 255, 255, 0.06)',
        }}
      >
        {/* Subtle Dual-Team Ambient Radial Glows inside Obsidian Backdrop */}
        <div
          className="pointer-events-none absolute inset-0"
          aria-hidden="true"
          style={{
            backgroundImage:
              'radial-gradient(ellipse 46% 52% at 6% 14%, var(--home-radial) 0%, transparent 72%), radial-gradient(ellipse 46% 52% at 94% 14%, var(--away-radial) 0%, transparent 72%)',
          }}
        />

        {/* Glowing 3px Split Team Top Accent Bar + Diffused Under-Glow */}
        <div className="relative z-10 w-full">
          <div className="relative z-10 flex h-[3px] w-full">
            <div
              className="h-full w-1/2"
              style={{
                backgroundColor: 'var(--home-color)',
                boxShadow:
                  '0 0 18px var(--home-glow), 0 2px 14px var(--home-glow)',
              }}
            />
            <div
              className="h-full w-1/2"
              style={{
                backgroundColor: 'var(--away-color)',
                boxShadow:
                  '0 0 18px var(--away-glow), 0 2px 14px var(--away-glow)',
              }}
            />
          </div>
          <div
            className="pointer-events-none absolute inset-x-0 top-0 flex h-3 w-full opacity-55 blur-md"
            aria-hidden="true"
          >
            <div
              className="h-full w-1/2"
              style={{ backgroundColor: 'var(--home-color)' }}
            />
            <div
              className="h-full w-1/2"
              style={{ backgroundColor: 'var(--away-color)' }}
            />
          </div>
        </div>

        {/* Top Broadcast Header Strip */}
        <div
          className="relative z-10 flex items-center justify-between px-6 py-3"
          style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.07)' }}
        >
          <div className="flex items-center gap-2.5">
            <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.85)]" />
            </span>
            <span
              className="text-[11px] font-bold uppercase tracking-[0.18em]"
              style={{ color: 'rgba(255, 255, 255, 0.55)' }}
            >
              {broadcastLabel}
            </span>
          </div>

          <span
            className="font-mono-tabular text-[11px] font-bold tracking-[0.12em] uppercase px-2.5 py-0.5 rounded-md"
            style={{
              color: 'rgba(255, 255, 255, 0.88)',
              backgroundColor: 'rgba(255, 255, 255, 0.06)',
              border: '1px solid rgba(255, 255, 255, 0.09)',
            }}
          >
            {clockBadge}
          </span>
        </div>

        {/* Main Broadcast Body */}
        <div className="relative z-10 px-6 pt-5 pb-6 space-y-5">
          {/* Headline & Consolidated Status */}
          <div className="text-center space-y-1">
            <h2
              id="modal-headline"
              className="font-condensed-score text-[28px] sm:text-[32px] font-extrabold tracking-[0.06em] text-white uppercase leading-none"
            >
              {headline}
            </h2>
            {subheadline && (
              <p
                className="text-xs font-medium tracking-wide"
                style={{ color: 'rgba(255, 255, 255, 0.5)' }}
              >
                {subheadline}
              </p>
            )}
          </div>

          {/* Borderless Hero Broadcast Scoreboard with Geometric Shield Crests */}
          <div
            className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 sm:gap-7 pb-5"
            style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.07)' }}
          >
            {/* Home Club Side */}
            <div className="flex items-center gap-3.5 min-w-0">
              <ClubShieldCrest kit={world.homeKit} glowVar="var(--home-glow)" />
              <div className="min-w-0 text-left">
                <div className="flex items-center gap-2">
                  <span className="font-condensed-score text-2xl sm:text-[26px] font-extrabold tracking-[0.04em] text-white leading-none">
                    {world.homeKit.shortName}
                  </span>
                  <span
                    className="rounded px-1.5 py-0.5 font-mono-tabular text-[9px] font-bold tracking-[0.12em] uppercase shrink-0"
                    style={{
                      color: 'var(--home-text)',
                      backgroundColor: 'var(--home-soft)',
                      border: '1px solid var(--home-border)',
                    }}
                  >
                    HOME
                  </span>
                </div>
                <div
                  className="mt-1 text-xs font-medium leading-snug whitespace-nowrap"
                  style={{ color: 'rgba(255, 255, 255, 0.68)' }}
                >
                  {world.homeKit.name}
                </div>
                {(homeYellowCards > 0 || homeRedCards > 0) && (
                  <div className="mt-1.5 flex items-center gap-1.5">
                    {homeYellowCards > 0 && (
                      <span className="inline-flex items-center gap-1 rounded bg-white/[0.06] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-white/80">
                        <span className="h-2.5 w-1.5 rounded-[1px] bg-yellow-400" />
                        {homeYellowCards}
                      </span>
                    )}
                    {homeRedCards > 0 && (
                      <span className="inline-flex items-center gap-1 rounded bg-white/[0.06] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-white/80">
                        <span className="h-2.5 w-1.5 rounded-[1px] bg-red-500" />
                        {homeRedCards}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Center Condensed Scoreline (No Clunky Nested Box) */}
            <div className="flex flex-col items-center justify-center px-2">
              <div className="flex items-baseline gap-3.5 sm:gap-4">
                <span className="font-condensed-score text-6xl sm:text-[68px] font-extrabold leading-none tracking-tight text-white">
                  {Math.round(homeScore)}
                </span>
                <span
                  className="font-condensed-score text-4xl sm:text-5xl font-bold leading-none select-none"
                  style={{ color: 'rgba(255, 255, 255, 0.25)' }}
                >
                  :
                </span>
                <span className="font-condensed-score text-6xl sm:text-[68px] font-extrabold leading-none tracking-tight text-white">
                  {Math.round(awayScore)}
                </span>
              </div>

              {isHalfTime ? (
                <span
                  className="mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 font-mono-tabular text-[10px] font-semibold tracking-[0.14em] uppercase"
                  style={{
                    color: 'rgba(255, 255, 255, 0.78)',
                    backgroundColor: 'rgba(255, 255, 255, 0.06)',
                    border: '1px solid rgba(255, 255, 255, 0.11)',
                  }}
                >
                  ⇄ ENDS SWAP
                </span>
              ) : (
                <span
                  className="mt-2 font-mono-tabular text-[10px] font-semibold tracking-[0.16em] uppercase"
                  style={{ color: 'rgba(255, 255, 255, 0.44)' }}
                >
                  {isPaused ? 'MATCH IN PROGRESS' : '90 MINS COMPLETE'}
                </span>
              )}
            </div>

            {/* Away Club Side */}
            <div className="flex items-center justify-end gap-3.5 min-w-0">
              <div className="min-w-0 text-right">
                <div className="flex items-center justify-end gap-2">
                  <span
                    className="rounded px-1.5 py-0.5 font-mono-tabular text-[9px] font-bold tracking-[0.12em] uppercase shrink-0"
                    style={{
                      color: 'var(--away-text)',
                      backgroundColor: 'var(--away-soft)',
                      border: '1px solid var(--away-border)',
                    }}
                  >
                    AWAY
                  </span>
                  <span className="font-condensed-score text-2xl sm:text-[26px] font-extrabold tracking-[0.04em] text-white leading-none">
                    {world.awayKit.shortName}
                  </span>
                </div>
                <div
                  className="mt-1 text-xs font-medium leading-snug whitespace-nowrap"
                  style={{ color: 'rgba(255, 255, 255, 0.68)' }}
                >
                  {world.awayKit.name}
                </div>
                {(awayYellowCards > 0 || awayRedCards > 0) && (
                  <div className="mt-1.5 flex items-center justify-end gap-1.5">
                    {awayYellowCards > 0 && (
                      <span className="inline-flex items-center gap-1 rounded bg-white/[0.06] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-white/80">
                        <span className="h-2.5 w-1.5 rounded-[1px] bg-yellow-400" />
                        {awayYellowCards}
                      </span>
                    )}
                    {awayRedCards > 0 && (
                      <span className="inline-flex items-center gap-1 rounded bg-white/[0.06] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-white/80">
                        <span className="h-2.5 w-1.5 rounded-[1px] bg-red-500" />
                        {awayRedCards}
                      </span>
                    )}
                  </div>
                )}
              </div>
              <ClubShieldCrest kit={world.awayKit} glowVar="var(--away-glow)" />
            </div>
          </div>

          {/* Hairline-Divided Two-Column Telemetry & Dark Broadcast Radar */}
          <div className="grid grid-cols-1 sm:grid-cols-[1.32fr_1fr] gap-6 items-stretch">
            {/* Left Column: Head-to-Head Match Telemetry */}
            <div className="space-y-3.5">
              <div
                className="flex items-center justify-between pb-2"
                style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.07)' }}
              >
                <span
                  className="text-[10px] font-bold uppercase tracking-[0.16em]"
                  style={{ color: 'rgba(255, 255, 255, 0.55)' }}
                >
                  HEAD-TO-HEAD MATCH TELEMETRY
                </span>
                <span
                  className="font-mono-tabular text-[10px] font-semibold tracking-wider uppercase"
                  style={{ color: 'rgba(255, 255, 255, 0.42)' }}
                >
                  {world.homeKit.shortName} · {world.awayKit.shortName}
                </span>
              </div>

              <div className="space-y-3">
                {statRows.map((row) => (
                  <div key={row.label} className="space-y-1.5">
                    <div className="flex items-center justify-between font-mono-tabular text-xs font-bold">
                      <div>{row.leftValue}</div>
                      <span
                        className="text-[10px] font-semibold uppercase tracking-[0.14em]"
                        style={{ color: 'rgba(255, 255, 255, 0.55)' }}
                      >
                        {row.label}
                      </span>
                      <div>{row.rightValue}</div>
                    </div>
                    <div
                      className={`flex ${row.barHeight} w-full overflow-hidden rounded-full gap-[2px]`}
                      style={{ backgroundColor: 'rgba(255, 255, 255, 0.07)' }}
                    >
                      <div
                        className="h-full rounded-l-full transition-[width] duration-500 ease-out"
                        style={{
                          width: `${animateBars ? row.homePct : 0}%`,
                          backgroundColor: 'var(--home-color)',
                          boxShadow: '0 0 10px var(--home-glow)',
                        }}
                      />
                      <div
                        className="h-full rounded-r-full transition-[width] duration-500 ease-out ml-auto"
                        style={{
                          width: `${animateBars ? row.awayPct : 0}%`,
                          backgroundColor: 'var(--away-color)',
                          boxShadow: '0 0 10px var(--away-glow)',
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Right Column: Dark Broadcast Pitch Radar */}
            <div className="flex flex-col justify-between border-t border-white/[0.07] pt-5 sm:border-t-0 sm:pt-0 sm:border-l sm:border-white/[0.07] sm:pl-6">
              <div
                className="flex items-center justify-between pb-2"
                style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.07)' }}
              >
                <span
                  className="text-[10px] font-bold uppercase tracking-[0.16em]"
                  style={{ color: 'rgba(255, 255, 255, 0.55)' }}
                >
                  LIVE PITCH FORMATION
                </span>
                <span
                  className="font-mono-tabular text-[10px] font-semibold uppercase tracking-[0.12em]"
                  style={{ color: 'rgba(255, 255, 255, 0.42)' }}
                >
                  {gameState === 'gameover' ? 'FT' : `HALF ${world.half}`}
                </span>
              </div>

              {/* Sleek Dark-Slate Broadcast Tactical Radar */}
              <div
                className="relative my-3 h-36 w-full rounded-lg overflow-hidden"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(13, 21, 30, 0.94) 0%, rgba(9, 15, 22, 0.96) 100%)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  boxShadow: 'inset 0 0 28px rgba(0, 0, 0, 0.55)',
                }}
              >
                <svg
                  viewBox="0 0 200 112"
                  className="absolute inset-0 h-full w-full"
                  aria-hidden="true"
                >
                  {/* Faint dark-turf mower stripes */}
                  <rect x="0" y="0" width="25" height="112" fill="rgba(255,255,255,0.022)" />
                  <rect x="50" y="0" width="25" height="112" fill="rgba(255,255,255,0.022)" />
                  <rect x="100" y="0" width="25" height="112" fill="rgba(255,255,255,0.022)" />
                  <rect x="150" y="0" width="25" height="112" fill="rgba(255,255,255,0.022)" />

                  {/* Thin 1px translucent white pitch markings */}
                  <rect
                    x="7"
                    y="7"
                    width="186"
                    height="98"
                    fill="none"
                    stroke="rgba(255,255,255,0.22)"
                    strokeWidth="1"
                  />
                  <line
                    x1="100"
                    y1="7"
                    x2="100"
                    y2="105"
                    stroke="rgba(255,255,255,0.22)"
                    strokeWidth="1"
                  />
                  <circle
                    cx="100"
                    cy="56"
                    r="15"
                    fill="none"
                    stroke="rgba(255,255,255,0.22)"
                    strokeWidth="1"
                  />
                  <circle cx="100" cy="56" r="1.4" fill="rgba(255,255,255,0.3)" />
                  {/* Left penalty & 6-yard boxes */}
                  <rect
                    x="7"
                    y="27"
                    width="26"
                    height="58"
                    fill="none"
                    stroke="rgba(255,255,255,0.22)"
                    strokeWidth="1"
                  />
                  <rect
                    x="7"
                    y="41"
                    width="10"
                    height="30"
                    fill="none"
                    stroke="rgba(255,255,255,0.16)"
                    strokeWidth="1"
                  />
                  {/* Right penalty & 6-yard boxes */}
                  <rect
                    x="167"
                    y="27"
                    width="26"
                    height="58"
                    fill="none"
                    stroke="rgba(255,255,255,0.22)"
                    strokeWidth="1"
                  />
                  <rect
                    x="183"
                    y="41"
                    width="10"
                    height="30"
                    fill="none"
                    stroke="rgba(255,255,255,0.16)"
                    strokeWidth="1"
                  />
                </svg>

                {/* Luminous Team-Colored Player Dots */}
                {world.players.map((p) => {
                  if (p.sentOff) return null;
                  const isHome = p.team === 'home';
                  return (
                    <span
                      key={p.id}
                      className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full transition-all duration-500"
                      style={{
                        left: `${toPitchX(p.x)}%`,
                        top: `${toPitchY(p.z)}%`,
                        backgroundColor: isHome
                          ? 'var(--home-color)'
                          : 'var(--away-color)',
                        boxShadow: isHome
                          ? '0 0 8px var(--home-glow), 0 0 0 1px rgba(255,255,255,0.45)'
                          : '0 0 8px var(--away-glow), 0 0 0 1px rgba(255,255,255,0.45)',
                      }}
                    />
                  );
                })}

                {/* Crisp Luminous Ball Marker */}
                <span
                  className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white"
                  style={{
                    left: `${toPitchX(world.ball.x)}%`,
                    top: `${toPitchY(world.ball.z)}%`,
                    boxShadow: '0 0 10px rgba(255,255,255,0.9), 0 0 2px #ffffff',
                  }}
                />
              </div>

              <div
                className="flex items-center justify-between text-[11px] font-mono-tabular"
                style={{ color: 'rgba(255, 255, 255, 0.5)' }}
              >
                <span>
                  MENTALITY{' '}
                  <strong
                    className="uppercase tracking-wider"
                    style={{ color: 'var(--home-text)' }}
                  >
                    {world.mentality}
                  </strong>
                </span>
                <span>
                  PASSES{' '}
                  <strong className="text-white/90">
                    {homePassesCompleted}/{homePassesAttempted}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          {/* Hairline Footer with High-Contrast Sheen CTA */}
          <div
            className="flex flex-wrap items-center justify-between gap-3 pt-4"
            style={{ borderTop: '1px solid rgba(255, 255, 255, 0.07)' }}
          >
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onReturnTitle();
              }}
              className="rounded-lg px-4 py-2.5 text-xs font-semibold tracking-wide text-white/70 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
              }}
            >
              Return to Title
            </button>

            <div className="flex items-center gap-3">
              {isPaused ? (
                <button
                  type="button"
                  data-start="true"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onResume();
                  }}
                  className="cta-sheen-btn rounded-lg px-6 py-2.5 font-condensed-score text-lg font-extrabold tracking-[0.06em] uppercase text-[#080A0F] transition-all active:scale-[0.99] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span className="relative z-10">RESUME MATCH</span>
                </button>
              ) : isHalfTime ? (
                <button
                  type="button"
                  data-start="true"
                  data-testid="start-second-half-btn"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onStartSecondHalf();
                  }}
                  className="cta-sheen-btn rounded-lg px-6 py-2.5 font-condensed-score text-lg font-extrabold tracking-[0.06em] uppercase text-[#080A0F] transition-all active:scale-[0.99] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span className="relative z-10">START 2ND HALF [ENTER]</span>
                </button>
              ) : (
                <button
                  type="button"
                  data-start="true"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onRestart();
                  }}
                  className="cta-sheen-btn rounded-lg px-6 py-2.5 font-condensed-score text-lg font-extrabold tracking-[0.06em] uppercase text-[#080A0F] transition-all active:scale-[0.99] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span className="relative z-10">PLAY AGAIN [ENTER]</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
