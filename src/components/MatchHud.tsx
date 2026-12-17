import React, { useEffect, useState } from 'react';
import { formatBroadcastClock, WEATHER_PRESETS } from '../game/physics';
import {
  BroadcastPopup,
  CameraMode,
  CommentaryEntry,
  GoalReplayState,
  MatchPhase,
  TeamMentality,
  VarCheckState,
  WeatherPreset,
  WorldState,
} from '../game/types';

export interface HudSnapshot {
  homeScore: number;
  awayScore: number;
  homeYellowCards: number;
  awayYellowCards: number;
  homeRedCards: number;
  awayRedCards: number;
  elapsedSeconds: number;
  matchDurationSeconds: number;
  half: 1 | 2;
  matchPhase: MatchPhase;
  weather: WeatherPreset;
  activePlayerName: string;
  activePlayerNumber: number;
  activePlayerRole: string;
  stamina: number;
  ghostStamina: number;
  isSprinting: boolean;
  shotCharge: number;
  isChargingShot: boolean;
  cameraMode: CameraMode;
  teamHasBall: boolean;
  mentality: TeamMentality;
  homePossession: number;
  celebration: WorldState['celebration'];
  cardCutscene: WorldState['cardCutscene'];
  goalReplay: GoalReplayState;
  varCheck: VarCheckState;
  latestCommentary: CommentaryEntry | null;
  broadcastPopup: BroadcastPopup | null;
  outBannerText: string | null;
}

interface MatchHudProps {
  hud: HudSnapshot;
  world: WorldState;
  isMuted: boolean;
  onToggleMute: () => void;
  onCycleWeather: () => void;
  onPause: () => void;
  onSetMentality: (m: TeamMentality) => void;
  onSelectCelebration: (choice: 'knee_slide' | 'fist_pump' | 'shush') => void;
  onTriggerAction: (
    action:
      | 'pass'
      | 'through'
      | 'shoot'
      | 'tackle'
      | 'switch'
      | 'sprint'
      | 'camera'
  ) => void;
}

export const MatchHud: React.FC<MatchHudProps> = ({
  hud,
  world,
  isMuted,
  onToggleMute,
  onCycleWeather,
  onPause,
  onSetMentality,
  onSelectCelebration,
  onTriggerAction,
}) => {
  const [showControlsModal, setShowControlsModal] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyH') {
        e.preventDefault();
        setShowControlsModal((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const clockText = formatBroadcastClock(
    hud.elapsedSeconds,
    hud.matchDurationSeconds
  );

  const shotPct = Math.round(hud.shotCharge * 100);
  const currentWeatherPreset =
    WEATHER_PRESETS.find((w) => w.id === hud.weather) ?? WEATHER_PRESETS[2];

  // Normalize world coordinates (fieldLeft..fieldRight, fieldTop..fieldBottom) to 0..100% for the 2D Pitch Radar
  const fieldW = world.fieldRight - world.fieldLeft;
  const fieldD = world.fieldBottom - world.fieldTop;
  const toRadarX = (wx: number) =>
    Math.max(3, Math.min(97, ((wx - world.fieldLeft) / fieldW) * 100));
  const toRadarY = (wz: number) =>
    Math.max(5, Math.min(95, ((wz - world.fieldTop) / fieldD) * 100));

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 sm:p-5 font-sans">
      {/* Top Perimeter Row: Broadcast Score Bug (Left) + Utility Buttons (Right) */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-start justify-between gap-3">
          {/* Cluster 1: Broadcast TV Scoreboard Bug with Crisp Geometric Sans-Serif & Half Badge */}
          <div
            className="pointer-events-auto inline-flex items-stretch rounded-lg bg-[#080E1A]/92 border border-slate-800/90 shadow-[0_10px_28px_rgba(0,0,0,0.65)] overflow-hidden"
            aria-label="Match Scoreboard"
          >
            {/* Home Team Block */}
            <div className="flex items-center gap-2.5 px-3.5 py-2">
              <span
                className="h-5 w-1.5 rounded-xs shrink-0"
                style={{ backgroundColor: world.homeKit.primary }}
              />
              <span className="font-sans text-base sm:text-lg font-extrabold tracking-normal text-white">
                {world.homeKit.shortName}
              </span>
              {hud.homeYellowCards > 0 && (
                <span
                  title={`Home Yellow Cards: ${hud.homeYellowCards}`}
                  className="inline-flex h-3.5 w-2.5 items-center justify-center rounded-[2px] bg-yellow-400 text-[9px] font-black text-slate-950"
                >
                  {hud.homeYellowCards > 1 ? hud.homeYellowCards : ''}
                </span>
              )}
              {hud.homeRedCards > 0 && (
                <span
                  title={`Home Red Cards: ${hud.homeRedCards}`}
                  className="inline-flex h-3.5 w-2.5 items-center justify-center rounded-[2px] bg-red-500 text-[9px] font-black text-white"
                >
                  {hud.homeRedCards > 1 ? hud.homeRedCards : ''}
                </span>
              )}
            </div>

            {/* Score Numerals */}
            <div className="flex items-center gap-2.5 bg-[#0F172A] px-3.5 py-1.5 border-x border-slate-800">
              <span
                data-testid="home-score"
                className="font-mono-tabular text-2xl font-extrabold text-white"
              >
                {Math.round(hud.homeScore)}
              </span>
              <span className="text-slate-500 font-bold">-</span>
              <span
                data-testid="away-score"
                className="font-mono-tabular text-2xl font-extrabold text-white"
              >
                {Math.round(hud.awayScore)}
              </span>
            </div>

            {/* Away Team Block */}
            <div className="flex items-center gap-2.5 px-3.5 py-2">
              {hud.awayRedCards > 0 && (
                <span
                  title={`Away Red Cards: ${hud.awayRedCards}`}
                  className="inline-flex h-3.5 w-2.5 items-center justify-center rounded-[2px] bg-red-500 text-[9px] font-black text-white"
                >
                  {hud.awayRedCards > 1 ? hud.awayRedCards : ''}
                </span>
              )}
              {hud.awayYellowCards > 0 && (
                <span
                  title={`Away Yellow Cards: ${hud.awayYellowCards}`}
                  className="inline-flex h-3.5 w-2.5 items-center justify-center rounded-[2px] bg-yellow-400 text-[9px] font-black text-slate-950"
                >
                  {hud.awayYellowCards > 1 ? hud.awayYellowCards : ''}
                </span>
              )}
              <span className="font-sans text-base sm:text-lg font-extrabold tracking-normal text-white">
                {world.awayKit.shortName}
              </span>
              <span
                className="h-5 w-1.5 rounded-xs shrink-0"
                style={{ backgroundColor: world.awayKit.primary }}
              />
            </div>

            {/* Match Clock, Half Indicator & Live Possession Kicker */}
            <div className="flex items-center gap-3 bg-[#050911] px-3.5 py-2 border-l border-slate-800">
              <div>
                <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-emerald-400 leading-none">
                  <span>{hud.half === 1 ? '1ST HALF' : '2ND HALF'}</span>
                </div>
                <div
                  data-testid="match-clock"
                  className="font-mono-tabular text-base font-bold text-white leading-tight mt-0.5"
                >
                  {clockText}
                </div>
              </div>
              <div className="hidden sm:block border-l border-slate-800 pl-3">
                <div className="text-[10px] font-bold tracking-wider text-slate-400 leading-none">
                  POSSESSION
                </div>
                <div className="font-mono-tabular text-sm font-bold text-slate-200 leading-tight mt-0.5">
                  {Math.round(hud.homePossession)}%
                </div>
              </div>
            </div>
          </div>

          {/* Cluster 2: Top-Right Utility Buttons (Weather, Camera [C], Mute [M], Pause [P]) */}
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              tabIndex={-1}
              data-testid="weather-mode-toggle"
              aria-label={`Cycle Weather Preset (Current: ${currentWeatherPreset.label})`}
              title="Cycle Weather & Time-of-Day Preset (Daylight / Sunset / Night / Rain)"
              onClick={(e) => {
                e.currentTarget.blur();
                onCycleWeather();
              }}
              className="flex h-10 items-center gap-2 rounded-lg bg-[#080E1A]/92 border border-slate-800 px-3 text-slate-200 hover:border-amber-400 hover:text-white transition-colors cursor-pointer"
            >
              <span
                className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                  hud.weather === 'daylight'
                    ? 'bg-amber-300'
                    : hud.weather === 'sunset'
                      ? 'bg-orange-400'
                      : hud.weather === 'rain'
                        ? 'bg-sky-400'
                        : 'bg-emerald-400'
                }`}
              />
              <span className="text-xs font-semibold text-white whitespace-nowrap">
                {currentWeatherPreset.label}
              </span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="camera-mode-toggle"
              aria-label={`Switch 3D Camera View (Current: ${hud.cameraMode === 'broadcast' ? 'Broadcast' : 'Player'})`}
              title="Toggle 3D Camera View [C] (Broadcast / Behind-Player)"
              onClick={(e) => {
                e.currentTarget.blur();
                onTriggerAction('camera');
              }}
              className="flex h-10 items-center gap-2 rounded-lg bg-[#080E1A]/92 border border-slate-800 px-3 text-slate-200 hover:border-sky-400 hover:text-white transition-colors cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
                <path
                  d="M15 8l5-3v14l-5-3v2a2 2 0 01-2 2H4a2 2 0 01-2-2V6a2 2 0 012-2h9a2 2 0 012 2v2z"
                  fill="#0EA5E9"
                  stroke="#BAE6FD"
                  strokeWidth="1.6"
                />
              </svg>
              <span className="font-mono-tabular text-xs font-bold text-sky-300">
                [C]
              </span>
              <span className="hidden md:inline text-xs font-semibold text-white whitespace-nowrap">
                {hud.cameraMode === 'broadcast' ? 'Broadcast 3D' : 'Player 3D'}
              </span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label={isMuted ? 'Unmute Audio (M)' : 'Mute Audio (M)'}
              title="Mute / Unmute Audio [M]"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#080E1A]/92 border border-slate-800 text-slate-200 hover:border-emerald-400 hover:text-white transition-colors cursor-pointer"
            >
              {isMuted ? (
                <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
                  <path
                    d="M11 5L6 9H2v6h4l5 4V5z"
                    fill="#334155"
                    stroke="#94A3B8"
                    strokeWidth="1.8"
                  />
                  <path
                    d="M22 9l-6 6M16 9l6 6"
                    stroke="#EF4444"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
                  <path
                    d="M11 5L6 9H2v6h4l5 4V5z"
                    fill="#10B981"
                    stroke="#A7F3D0"
                    strokeWidth="1.6"
                  />
                  <path
                    d="M15.5 8.5a5 5 0 010 7M18.5 5.5a9 9 0 010 13"
                    fill="none"
                    stroke="#34D399"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </svg>
              )}
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Pause Match (P)"
              title="Pause Match [P / Esc]"
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#080E1A]/92 border border-slate-800 text-slate-200 hover:border-emerald-400 hover:text-white transition-colors cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
                <rect
                  x="6"
                  y="5"
                  width="4"
                  height="14"
                  rx="1"
                  fill="#F8FAFC"
                  stroke="#0F172A"
                  strokeWidth="1.2"
                />
                <rect
                  x="14"
                  y="5"
                  width="4"
                  height="14"
                  rx="1"
                  fill="#F8FAFC"
                  stroke="#0F172A"
                  strokeWidth="1.2"
                />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* 3-Second "VAR CHECK" Stadium Screen Overlay */}
      {hud.varCheck.active && (
        <div
          data-testid="var-check-overlay"
          className="self-center my-auto pointer-events-none w-full max-w-lg px-4"
        >
          <div className="relative overflow-hidden rounded-xl bg-[#09071A]/95 border-2 border-purple-500/90 p-5 shadow-[0_24px_64px_rgba(0,0,0,0.9)]">
            {/* Top VAR Broadcast Monitor Header */}
            <div className="flex items-center justify-between border-b border-purple-500/30 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex items-center justify-center rounded bg-purple-600 px-2.5 py-1 font-mono-tabular text-xs font-black tracking-widest text-white">
                  VAR
                </span>
                <div>
                  <div className="font-mono-tabular text-[11px] font-extrabold tracking-widest text-purple-300">
                    VIDEO ASSISTANT REFEREE · STADIUM REVIEW
                  </div>
                  <div className="font-sans text-lg font-black tracking-tight text-white">
                    {hud.varCheck.checkType === 'tight_offside'
                      ? 'CHECKING POSSIBLE OFFSIDE'
                      : 'CHECKING PENALTY BOX CHALLENGE'}
                  </div>
                </div>
              </div>
              <div className="text-right font-mono-tabular">
                <div className="text-[10px] font-bold text-slate-400">
                  CROWD HUSH
                </div>
                <div className="text-sm font-extrabold text-cyan-300">
                  {hud.varCheck.timer.toFixed(1)}s
                </div>
              </div>
            </div>

            {/* Virtual Calibration Graphics & Incident Telemetry */}
            <div className="mt-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-mono-tabular text-slate-300">
                <span>
                  INCIDENT:{' '}
                  <strong className="text-white">
                    {hud.varCheck.subjectPlayerName}
                  </strong>
                </span>
                <span className="text-cyan-300">
                  {hud.varCheck.checkType === 'tight_offside'
                    ? 'LASER LINE CALIBRATION ACTIVE'
                    : '18-YARD BOX CONTACT ANALYSIS'}
                </span>
              </div>

              {/* Animated Scan Progress Bar */}
              <div className="h-2 w-full rounded-full bg-slate-900 border border-purple-500/40 overflow-hidden">
                <div
                  className={`h-full transition-all duration-100 ${
                    hud.varCheck.decisionRevealed
                      ? hud.varCheck.decision === 'no_goal_offside' ||
                        hud.varCheck.decision === 'play_on'
                        ? 'bg-red-500'
                        : 'bg-emerald-400'
                      : 'bg-gradient-to-r from-purple-500 via-cyan-400 to-purple-500'
                  }`}
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        ((hud.varCheck.duration - hud.varCheck.timer) /
                          Math.max(0.1, hud.varCheck.duration)) *
                          100
                      )
                    )}%`,
                  }}
                />
              </div>

              {/* Verdict Reveal Banner */}
              <div
                className={`mt-2 flex items-center justify-between rounded-lg border px-4 py-2.5 ${
                  hud.varCheck.decisionRevealed
                    ? hud.varCheck.decision === 'no_goal_offside' ||
                      hud.varCheck.decision === 'play_on'
                      ? 'bg-red-950/80 border-red-500 text-red-200'
                      : 'bg-emerald-950/80 border-emerald-400 text-emerald-200'
                    : 'bg-slate-900/90 border-slate-700 text-slate-300'
                }`}
              >
                <span className="font-mono-tabular text-xs font-bold tracking-wider uppercase">
                  {hud.varCheck.decisionRevealed
                    ? 'OFFICIAL VAR DECISION'
                    : 'DRAWING VIRTUAL LINES...'}
                </span>
                <span
                  data-testid="var-verdict-text"
                  className="font-sans text-base sm:text-lg font-black tracking-wide text-white"
                >
                  {hud.varCheck.decisionRevealed
                    ? hud.varCheck.decision === 'no_goal_offside'
                      ? 'NO GOAL — OFFSIDE'
                      : hud.varCheck.decision === 'goal_awarded'
                        ? 'GOAL AWARDED!'
                        : hud.varCheck.decision === 'penalty_awarded'
                          ? 'PENALTY AWARDED!'
                          : 'NO PENALTY — PLAY ON'
                    : 'REVIEW IN PROGRESS'}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FIFA Broadcast Lower-Third Event Popup (Hidden during Goal Replay or VAR Check so the view is never blocked) */}
      {hud.broadcastPopup && !hud.varCheck.active && !hud.goalReplay.active && (
        <div
          data-testid="broadcast-popup"
          className="self-center my-auto pointer-events-none"
        >
          <div
            className={`flex items-center gap-4 rounded-xl bg-[#070B14]/95 border-2 px-6 py-3.5 shadow-[0_18px_48px_rgba(0,0,0,0.85)] ${
              hud.broadcastPopup.type === 'red_card'
                ? 'border-red-500'
                : hud.broadcastPopup.type === 'yellow_card'
                  ? 'border-yellow-400'
                  : hud.broadcastPopup.type === 'goal'
                    ? 'border-emerald-400'
                    : 'border-sky-400'
            }`}
          >
            {/* Event Icon / Card Badge */}
            {hud.broadcastPopup.type === 'yellow_card' && (
              <div className="h-11 w-8 rounded-[4px] bg-yellow-400 border-2 border-yellow-200 shadow-md shrink-0" />
            )}
            {hud.broadcastPopup.type === 'red_card' && (
              <div className="h-11 w-8 rounded-[4px] bg-red-500 border-2 border-red-200 shadow-md shrink-0" />
            )}
            {hud.broadcastPopup.type === 'goal' && (
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-emerald-500/20 border border-emerald-400 text-emerald-300 font-sans text-base font-black shrink-0">
                GOAL
              </div>
            )}
            {(hud.broadcastPopup.type === 'free_kick' ||
              hud.broadcastPopup.type === 'goal_kick' ||
              hud.broadcastPopup.type === 'corner_kick' ||
              hud.broadcastPopup.type === 'penalty' ||
              hud.broadcastPopup.type === 'halftime') && (
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-sky-500/20 border border-sky-400 text-sky-300 font-mono-tabular text-xs font-extrabold shrink-0">
                SET
              </div>
            )}

            <div className="text-left">
              <div className="flex items-center gap-2">
                <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono-tabular text-[11px] font-bold text-amber-300">
                  {hud.broadcastPopup.minuteText}
                </span>
                <span
                  className={`font-mono-tabular text-xs font-extrabold tracking-widest ${
                    hud.broadcastPopup.type === 'red_card'
                      ? 'text-red-400'
                      : hud.broadcastPopup.type === 'yellow_card'
                        ? 'text-yellow-300'
                        : hud.broadcastPopup.type === 'goal'
                          ? 'text-emerald-400'
                          : 'text-sky-300'
                  }`}
                >
                  {hud.broadcastPopup.title}
                </span>
              </div>
              <div className="font-sans text-xl sm:text-2xl font-extrabold tracking-tight text-white leading-snug mt-0.5">
                {hud.broadcastPopup.subtitle}
              </div>
              <div className="font-mono-tabular text-xs text-slate-300">
                {hud.broadcastPopup.detail}
              </div>
            </div>
          </div>
        </div>
      )}

      {!hud.broadcastPopup &&
        !hud.varCheck.active &&
        !hud.goalReplay.active &&
        hud.outBannerText && (
          <div className="self-center pointer-events-none">
            <div className="rounded-md bg-[#080E1A]/92 border border-slate-700 px-4 py-1.5 font-sans text-sm font-extrabold tracking-wider text-amber-300">
              {hud.outBannerText}
            </div>
          </div>
        )}

      {/* Interactive 2-Second Goal Celebration Picker ([1] Knee Slide · [2] Jump & Fist Pump · [3] Shush Crowd · or Sprint Freely) */}
      {hud.celebration.active &&
        hud.celebration.scoringTeam === 'home' &&
        !hud.goalReplay.active &&
        !hud.varCheck.active &&
        (hud.celebration.promptTimer > 0 || hud.celebration.choiceMade) && (
          <div
            data-testid="celebration-picker"
            className="self-center mt-auto mb-3 pointer-events-auto"
          >
            {!hud.celebration.choiceMade ? (
              <div className="rounded-xl bg-[#070C17]/95 border border-emerald-400/75 px-4 py-2.5 shadow-[0_16px_44px_rgba(0,0,0,0.85)] space-y-2">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular text-[11px] font-extrabold tracking-widest text-emerald-400 uppercase">
                      CELEBRATION PICKER
                    </span>
                    <span className="text-[11px] font-semibold text-slate-300">
                      · Hold WASD to sprint to corner flag
                    </span>
                  </div>
                  <span className="font-mono-tabular text-[11px] font-bold text-amber-300">
                    {hud.celebration.promptTimer.toFixed(1)}s
                  </span>
                </div>

                {/* Live 2-Second Countdown Bar */}
                <div className="h-1 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-none"
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(100, (hud.celebration.promptTimer / 2.0) * 100)
                      )}%`,
                    }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2">
                  {(
                    [
                      {
                        id: 'knee_slide',
                        key: '1',
                        label: 'Knee Slide',
                        testId: 'celebrate-choice-knee-slide',
                      },
                      {
                        id: 'fist_pump',
                        key: '2',
                        label: 'Jump & Fist Pump',
                        testId: 'celebrate-choice-fist-pump',
                      },
                      {
                        id: 'shush',
                        key: '3',
                        label: 'Shush Crowd',
                        testId: 'celebrate-choice-shush',
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      tabIndex={-1}
                      data-testid={opt.testId}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onSelectCelebration(opt.id);
                      }}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#0F172A] hover:bg-emerald-500/20 border border-slate-700 hover:border-emerald-400 px-3 py-1.5 text-xs font-bold text-white transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span className="rounded bg-emerald-500/20 border border-emerald-400/60 px-1.5 py-0.5 font-mono-tabular text-[10px] font-extrabold text-emerald-300">
                        [{opt.key}]
                      </span>
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div
                data-testid="celebration-choice-confirmed"
                className="inline-flex items-center gap-2 rounded-lg bg-[#070C17]/95 border border-emerald-400/80 px-4 py-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.8)]"
              >
                <span className="font-mono-tabular text-[10px] font-extrabold tracking-widest text-emerald-400 uppercase">
                  CELEBRATION
                </span>
                <span className="font-sans text-xs font-extrabold tracking-wide text-white uppercase">
                  {hud.celebration.style === 'celebrate_knee_slide'
                    ? 'Knee Slide'
                    : hud.celebration.style === 'celebrate_shush'
                      ? 'Shush Crowd'
                      : 'Jump & Fist Pump'}
                </span>
              </div>
            )}
          </div>
        )}

      {/* Centered Controls Overlay Modal (Toggled via [H] Controls button or 'H' key) */}
      {showControlsModal && (
        <div
          data-testid="controls-overlay-modal"
          className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/75 px-4 pointer-events-auto"
          onClick={() => setShowControlsModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-xl bg-[#0B1220] border border-slate-700 p-6 text-slate-100 shadow-[0_24px_64px_rgba(0,0,0,0.85)] space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <div className="font-mono-tabular text-xs font-bold tracking-widest text-emerald-400">
                  MATCH CONTROLS & TACTICS
                </div>
                <h3 className="font-sans text-xl font-extrabold text-white">
                  Keyboard & Quick Actions
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowControlsModal(false)}
                className="rounded-lg bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-bold text-slate-200 cursor-pointer"
              >
                Close [H]
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="flex items-center justify-between rounded-lg bg-[#070B14] border border-slate-800 px-3 py-2">
                <span className="text-slate-300 font-semibold">Move / Aim</span>
                <span className="font-mono-tabular font-bold text-emerald-400">
                  WASD / Arrows
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-[#070B14] border border-slate-800 px-3 py-2">
                <span className="text-slate-300 font-semibold">Sprint Boost</span>
                <span className="font-mono-tabular font-bold text-emerald-400">
                  Shift / Space
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  onTriggerAction('pass');
                  setShowControlsModal(false);
                }}
                className="flex items-center justify-between rounded-lg bg-[#070B14] hover:bg-slate-900 border border-slate-800 px-3 py-2 cursor-pointer"
              >
                <span className="text-white font-semibold">Ground Pass</span>
                <span className="font-mono-tabular font-bold text-emerald-400">
                  [J]
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onTriggerAction('through');
                  setShowControlsModal(false);
                }}
                className="flex items-center justify-between rounded-lg bg-[#070B14] hover:bg-slate-900 border border-slate-800 px-3 py-2 cursor-pointer"
              >
                <span className="text-white font-semibold">Lob / Through</span>
                <span className="font-mono-tabular font-bold text-emerald-400">
                  [U]
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onTriggerAction('shoot');
                  setShowControlsModal(false);
                }}
                className="flex items-center justify-between rounded-lg bg-[#070B14] hover:bg-slate-900 border border-slate-800 px-3 py-2 cursor-pointer"
              >
                <span className="text-white font-semibold">Shoot (Hold)</span>
                <span className="font-mono-tabular font-bold text-amber-300">
                  [K]
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onTriggerAction('tackle');
                  setShowControlsModal(false);
                }}
                className="flex items-center justify-between rounded-lg bg-[#070B14] hover:bg-slate-900 border border-slate-800 px-3 py-2 cursor-pointer"
              >
                <span className="text-white font-semibold">Slide Tackle</span>
                <span className="font-mono-tabular font-bold text-amber-400">
                  [L]
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onTriggerAction('switch');
                  setShowControlsModal(false);
                }}
                className="flex items-center justify-between rounded-lg bg-[#070B14] hover:bg-slate-900 border border-slate-800 px-3 py-2 cursor-pointer"
              >
                <span className="text-white font-semibold">Switch Player</span>
                <span className="font-mono-tabular font-bold text-sky-400">
                  [Q]
                </span>
              </button>
              <div className="flex items-center justify-between rounded-lg bg-[#070B14] border border-slate-800 px-3 py-2">
                <span className="text-slate-300 font-semibold">Team Tactics</span>
                <span className="font-mono-tabular font-bold text-sky-400">
                  [1] [2] [3]
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Perimeter Row: Player Card (Left) + Floating Translucent 2D Radar (Center) + Unclipped [H] Controls Pill (Right) */}
      <div className="relative flex items-end justify-between gap-3">
        {/* Bottom-Left: Controlled Player Card with Crisp Geometric Sans-Serif */}
        <div className="pointer-events-auto flex items-center gap-3 rounded-lg bg-[#080E1A]/92 border border-slate-800/90 px-3.5 py-2 shadow-[0_10px_28px_rgba(0,0,0,0.65)]">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-md font-sans text-lg font-extrabold text-slate-950 border border-white/30 shrink-0"
              style={{ backgroundColor: world.homeKit.primary }}
            >
              {hud.activePlayerNumber}
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-1.5">
                <span className="font-sans text-sm sm:text-base font-extrabold tracking-normal text-white leading-none">
                  {hud.activePlayerName}
                </span>
                <span className="font-mono-tabular text-[11px] font-bold text-emerald-400">
                  · {hud.activePlayerRole}
                </span>
              </div>

              {/* Continuous Stamina Bar with Delayed Ghost Drain Bar */}
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold tracking-wider text-slate-400 w-13">
                  STAMINA
                </span>
                <div className="relative h-2 w-24 rounded-xs bg-slate-900 border border-slate-700 overflow-hidden">
                  <div
                    className="absolute inset-y-0 left-0 bg-amber-400/75 transition-none"
                    style={{
                      width: `${Math.round(hud.ghostStamina)}%`,
                    }}
                  />
                  <div
                    className={`
                      absolute inset-y-0 left-0 transition-none ${
                        hud.stamina < 25 ? 'bg-red-500' : 'bg-emerald-400'
                      }
                    `}
                    style={{
                      width: `${Math.round(hud.stamina)}%`,
                    }}
                  />
                </div>
                <span className="font-mono-tabular text-[11px] font-bold text-slate-200 w-8 text-right">
                  {Math.round(hud.stamina)}%
                </span>
              </div>

              {/* Shot Power Bar (Mirrors the 3D curved power gauge beneath the active player's feet) */}
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold tracking-wider text-amber-300 w-13">
                  POWER
                </span>
                <div
                  data-testid="shot-power-bar"
                  className="relative h-2 w-24 rounded-xs bg-slate-900 border border-slate-700 overflow-hidden"
                >
                  <div
                    className={`absolute inset-y-0 left-0 transition-none ${
                      shotPct > 82
                        ? 'bg-red-500'
                        : shotPct > 45
                          ? 'bg-amber-400'
                          : 'bg-emerald-400'
                    }`}
                    style={{
                      width: `${shotPct}%`,
                    }}
                  />
                </div>
                <span className="font-mono-tabular text-[11px] font-bold text-amber-200 w-8 text-right">
                  {shotPct}%
                </span>
              </div>
            </div>
          </div>

          {/* Team Mentality Selector ([1] Defend · [2] Balanced · [3] Attack) */}
          <div className="hidden md:flex items-center gap-1 border-l border-slate-800 pl-2.5">
            {(
              [
                { id: 'defensive', key: '1', label: 'Defend' },
                { id: 'balanced', key: '2', label: 'Balanced' },
                { id: 'attacking', key: '3', label: 'Attack' },
              ] as const
            ).map((m) => {
              const active = hud.mentality === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSetMentality(m.id);
                  }}
                  className={`rounded px-2 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-emerald-500 text-slate-950 font-bold'
                      : 'bg-slate-900 text-slate-300 hover:text-white'
                  }`}
                >
                  [{m.key}] {m.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom-Center: Floating Translucent 2D FIFA Pitch Radar (No opaque dark bounding box) */}
        <div
          data-testid="pitch-radar"
          aria-label="2D Pitch Tactical Radar"
          className="hidden sm:block pointer-events-none relative h-[86px] w-[158px] shrink-0"
        >
          {/* Translucent Floating SVG Pitch Markings */}
          <svg
            viewBox="0 0 158 86"
            className="absolute inset-0 h-full w-full drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]"
            aria-hidden="true"
          >
            {/* Subtle translucent turf tint */}
            <rect
              x="4"
              y="4"
              width="150"
              height="78"
              rx="3"
              fill="rgba(16, 185, 129, 0.11)"
              stroke="rgba(248, 250, 252, 0.62)"
              strokeWidth="1.35"
            />
            {/* Halfway Line & Center Circle */}
            <line
              x1="79"
              y1="4"
              x2="79"
              y2="82"
              stroke="rgba(248, 250, 252, 0.58)"
              strokeWidth="1.25"
            />
            <circle
              cx="79"
              cy="43"
              r="11"
              fill="none"
              stroke="rgba(248, 250, 252, 0.58)"
              strokeWidth="1.25"
            />
            {/* Left & Right Penalty Boxes */}
            <rect
              x="4"
              y="21"
              width="21"
              height="44"
              fill="none"
              stroke="rgba(248, 250, 252, 0.58)"
              strokeWidth="1.25"
            />
            <rect
              x="133"
              y="21"
              width="21"
              height="44"
              fill="none"
              stroke="rgba(248, 250, 252, 0.58)"
              strokeWidth="1.25"
            />
          </svg>

          {/* Player Dots on Radar (excluding sent-off players) */}
          {world.players.map((p) => {
            if (p.sentOff) return null;
            const leftPct = toRadarX(p.x);
            const topPct = toRadarY(p.z);
            const isActive = p.id === world.activePlayerId;
            const color =
              p.team === 'home'
                ? world.homeKit.primary
                : world.awayKit.primary;
            return (
              <span
                key={p.id}
                className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${
                  isActive
                    ? 'h-3 w-3 ring-2 ring-white z-20'
                    : 'h-2.5 w-2.5 border border-slate-950 z-10'
                }`}
                style={{
                  left: `${leftPct}%`,
                  top: `${topPct}%`,
                  backgroundColor: color,
                }}
              />
            );
          })}

          {/* Referee Dot (Neon Yellow Diamond) */}
          <span
            title="Referee"
            className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-yellow-300 border border-slate-950 z-10"
            style={{
              left: `${toRadarX(world.referee.x)}%`,
              top: `${toRadarY(world.referee.z)}%`,
            }}
          />

          {/* Match Ball Dot */}
          <span
            className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white border border-slate-950 shadow z-30"
            style={{
              left: `${toRadarX(world.ball.x)}%`,
              top: `${toRadarY(world.ball.z)}%`,
            }}
          />
        </div>

        {/* Bottom-Right: Sleek Unclipped [H] Controls Button */}
        <div className="pointer-events-auto flex items-center gap-2 shrink-0">
          <button
            type="button"
            tabIndex={-1}
            data-testid="controls-toggle-button"
            onClick={(e) => {
              e.currentTarget.blur();
              setShowControlsModal((prev) => !prev);
            }}
            className="flex h-10 items-center gap-2 rounded-lg bg-[#080E1A]/92 border border-slate-700/90 hover:border-emerald-400 px-3.5 text-slate-100 shadow-[0_10px_28px_rgba(0,0,0,0.65)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="font-mono-tabular text-xs font-extrabold text-emerald-400">
              [H]
            </span>
            <span className="text-xs font-bold text-white">Controls</span>
          </button>
        </div>
      </div>
    </div>
  );
};
