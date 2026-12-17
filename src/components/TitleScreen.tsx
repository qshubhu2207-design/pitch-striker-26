import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  KitColors,
  MatchBallPreset,
  WeatherPreset,
  WorldState,
} from '../game/types';
import { HeatmapLogo } from './ui/heatmap-logo';
import { Signature } from './ui/signature';
import {
  buildClubHeatmapColors,
  PITCH_STRIKER_CREST_DATA_URI,
} from '../lib/heatmapLogoUtils';

interface TitleScreenProps {
  homeKit: KitColors;
  awayKit: KitColors;
  difficulty: WorldState['difficulty'];
  weather: WeatherPreset;
  ballPreset: MatchBallPreset;
  modelLoadState: 'loading' | 'ready' | 'fallback';
  modelLoadProgress: number;
  modelClipNames: string[];
  isLaunching?: boolean;
  isControlsOpen?: boolean;
  onToggleControls?: () => void;
  onCloseControls?: () => void;
  onSelectHomeKit: (kit: KitColors) => void;
  onOpenLockerRoom: () => void;
  onSelectDifficulty: (diff: WorldState['difficulty']) => void;
  onSelectWeather: (weather: WeatherPreset) => void;
  onSelectBallPreset: (ball: MatchBallPreset) => void;
  onStartMatch: () => void;
}

const STADIUM_BACKDROP_SRC =
  '/src/assets/images/stadium_pitch_backdrop_1796486617315.jpg';

const WEATHER_OPTIONS: ReadonlyArray<{
  id: WeatherPreset;
  label: string;
  tag: string;
}> = [
  { id: 'night', label: 'Night', tag: 'Floodlights' },
  { id: 'daylight', label: 'Day', tag: 'Clear Sun' },
  { id: 'sunset', label: 'Sunset', tag: 'Golden Hour' },
  { id: 'rain', label: 'Rain', tag: 'Wet Pitch' },
];

const DIFFICULTY_OPTIONS: ReadonlyArray<{
  id: WorldState['difficulty'];
  label: string;
}> = [
  { id: 'club', label: 'Club' },
  { id: 'pro', label: 'Pro' },
  { id: 'champion', label: 'Champion' },
];

const BALL_OPTIONS: ReadonlyArray<{
  id: MatchBallPreset;
  label: string;
  tag: string;
}> = [
  { id: 'classic', label: 'Classic Panel', tag: 'Traditional Leather' },
  { id: 'champions', label: 'Champions Star', tag: 'European Nights' },
  { id: 'hivis_winter', label: 'Hi-Vis Neon Winter', tag: 'Night & Rain Glow' },
];

// Deterministic atmospheric dust motes catching stadium floodlight beams
const ATMOSPHERE_MOTES = [
  { left: '46%', top: '18%', size: 2.5, dx: 24, dy: -32, dur: 11, delay: -2, opacity: 0.48 },
  { left: '54%', top: '28%', size: 2, dx: 30, dy: -26, dur: 13, delay: -6, opacity: 0.36 },
  { left: '61%', top: '14%', size: 3, dx: -18, dy: -38, dur: 12, delay: -4, opacity: 0.52 },
  { left: '68%', top: '34%', size: 2, dx: 22, dy: -30, dur: 10, delay: -1, opacity: 0.42 },
  { left: '74%', top: '22%', size: 2.5, dx: -24, dy: -28, dur: 14, delay: -8, opacity: 0.55 },
  { left: '81%', top: '16%', size: 3, dx: 16, dy: -42, dur: 11.5, delay: -3, opacity: 0.45 },
  { left: '88%', top: '30%', size: 2, dx: -20, dy: -34, dur: 12.5, delay: -9, opacity: 0.4 },
  { left: '52%', top: '46%', size: 2, dx: 28, dy: -24, dur: 15, delay: -5, opacity: 0.32 },
  { left: '64%', top: '52%', size: 2.5, dx: -16, dy: -36, dur: 13.5, delay: -10, opacity: 0.38 },
  { left: '77%', top: '44%', size: 2, dx: 26, dy: -28, dur: 11, delay: -7, opacity: 0.44 },
  { left: '85%', top: '54%', size: 3, dx: -22, dy: -32, dur: 14.5, delay: -2.5, opacity: 0.36 },
  { left: '92%', top: '40%', size: 2, dx: -18, dy: -40, dur: 10.5, delay: -4.5, opacity: 0.46 },
  { left: '58%', top: '66%', size: 2, dx: 20, dy: -34, dur: 12, delay: -6.5, opacity: 0.28 },
  { left: '71%', top: '62%', size: 2.5, dx: -14, dy: -30, dur: 13, delay: -1.5, opacity: 0.34 },
  { left: '83%', top: '70%', size: 2, dx: 18, dy: -26, dur: 11, delay: -8.5, opacity: 0.3 },
  { left: '94%', top: '24%', size: 2.5, dx: -26, dy: -36, dur: 12.5, delay: -3.5, opacity: 0.42 },
  { left: '49%', top: '36%', size: 1.8, dx: 22, dy: -22, dur: 9.5, delay: -5.5, opacity: 0.35 },
  { left: '79%', top: '32%', size: 1.8, dx: -16, dy: -32, dur: 10.5, delay: -7.5, opacity: 0.48 },
];

const CONTROL_GROUPS: ReadonlyArray<{
  title: string;
  items: ReadonlyArray<{ keys: string; action: string }>;
}> = [
  {
    title: 'MOVEMENT & DEFENSE',
    items: [
      { keys: 'WASD / Arrows', action: 'Move & Dribble' },
      { keys: 'Shift', action: 'Sprint Burst' },
      { keys: 'L', action: 'Slide Tackle' },
      { keys: 'Q', action: 'Switch Active Player' },
    ],
  },
  {
    title: 'PASSING & SHOOTING',
    items: [
      { keys: 'J / Space', action: 'Ground Pass' },
      { keys: 'U', action: 'Lofted Through-Ball / Lob' },
      { keys: 'K / Hold Click', action: 'Charged Power Shot' },
    ],
  },
  {
    title: 'TACTICS & BROADCAST',
    items: [
      { keys: '1 / 2 / 3', action: 'Defend / Balanced / Attack' },
      { keys: 'C', action: 'Toggle Broadcast / Pro Cam' },
      { keys: 'M / P / Esc', action: 'Mute Audio / Pause Match' },
    ],
  },
];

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
  return [16, 185, 129];
}

function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = parseHexRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getRelativeLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function ensureLegibleOnDark(hex: string): string {
  const [r, g, b] = parseHexRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (lum >= 0.44) return hex;
  const boost = Math.min(0.62, (0.54 - lum) * 1.45);
  const nr = Math.round(r + (255 - r) * boost);
  const ng = Math.round(g + (255 - g) * boost);
  const nb = Math.round(b + (255 - b) * boost);
  return `rgb(${nr}, ${ng}, ${nb})`;
}

const WeatherIcon: React.FC<{ preset: WeatherPreset; className?: string }> = ({
  preset,
  className = 'h-3.5 w-3.5 shrink-0',
}) => {
  if (preset === 'night') {
    return (
      <svg viewBox="0 0 18 18" className={className} fill="none" aria-hidden="true">
        <path
          d="M14.2 10.6A5.6 5.6 0 0 1 7.4 3.8a5.6 5.6 0 1 0 6.8 6.8Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="13.2" cy="4.4" r="1" fill="currentColor" />
      </svg>
    );
  }
  if (preset === 'daylight') {
    return (
      <svg viewBox="0 0 18 18" className={className} fill="none" aria-hidden="true">
        <circle cx="9" cy="9" r="3.3" stroke="currentColor" strokeWidth="1.5" />
        <path
          d="M9 2.2v1.6M9 14.2v1.6M2.2 9h1.6M14.2 9h1.6M4.2 4.2l1.1 1.1M12.7 12.7l1.1 1.1M13.8 4.2l-1.1 1.1M5.3 12.7l-1.1 1.1"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (preset === 'sunset') {
    return (
      <svg viewBox="0 0 18 18" className={className} fill="none" aria-hidden="true">
        <path
          d="M2.5 13h13M5 13a4 4 0 0 1 8 0M9 4.5v2M4.3 6.8l1.3 1.3M13.7 6.8l-1.3 1.3"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path d="M5 15.3h8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" opacity="0.6" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 18 18" className={className} fill="none" aria-hidden="true">
      <path
        d="M5.2 10.6h7.8a2.6 2.6 0 0 0 .4-5.16A3.7 3.7 0 0 0 6.2 4.9a2.8 2.8 0 0 0-1 5.7Z"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M6.2 13.2 5.2 15.5M9.4 13.2 8.4 15.5M12.6 13.2 11.6 15.5"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
      />
    </svg>
  );
};

const BallPresetIcon: React.FC<{ preset: MatchBallPreset; className?: string }> = ({
  preset,
  className = 'h-4 w-4 shrink-0',
}) => {
  if (preset === 'champions') {
    return (
      <svg viewBox="0 0 20 20" className={className} aria-hidden="true">
        <circle cx="10" cy="10" r="8.5" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="1" />
        <polygon
          points="10,4.2 11.7,7.6 15.5,8.1 12.7,10.7 13.4,14.5 10,12.6 6.6,14.5 7.3,10.7 4.5,8.1 8.3,7.6"
          fill="#1D4ED8"
          stroke="#0F172A"
          strokeWidth="0.6"
        />
      </svg>
    );
  }
  if (preset === 'hivis_winter') {
    return (
      <svg viewBox="0 0 20 20" className={className} aria-hidden="true">
        <circle cx="10" cy="10" r="8.5" fill="#E5FF00" stroke="#FF4500" strokeWidth="1.2" />
        <path
          d="M3.2 7.5 L10 10 L16.8 7.5 M3.2 12.5 L10 10 L16.8 12.5"
          stroke="#FF4500"
          strokeWidth="1.9"
          strokeLinecap="round"
          fill="none"
        />
        <circle cx="10" cy="10" r="2.2" fill="#0F172A" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 20 20" className={className} aria-hidden="true">
      <circle cx="10" cy="10" r="8.5" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="1" />
      <polygon points="10,6.2 13.4,8.7 12.1,12.6 7.9,12.6 6.6,8.7" fill="#0F172A" />
      <path
        d="M10 6.2V2.2M13.4 8.7L17.2 7M12.1 12.6L14.8 16.2M7.9 12.6L5.2 16.2M6.6 8.7L2.8 7"
        stroke="#0F172A"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
};

/** Lightweight GPU-friendly canvas layer rendering angled silver rain streaks when Rain preset is active */
const TitleRainOverlay: React.FC<{ active: boolean }> = ({ active }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const drops = Array.from({ length: 115 }, (_, idx) => ({
      x: ((idx * 97) % 100) * 0.01 * window.innerWidth,
      y: ((idx * 61) % 100) * 0.01 * window.innerHeight,
      len: 18 + (idx % 5) * 7,
      speed: 740 + (idx % 6) * 115,
      alpha: 0.2 + (idx % 4) * 0.075,
      width: idx % 3 === 0 ? 1.35 : 0.9,
    }));

    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      for (let i = 0; i < drops.length; i++) {
        const d = drops[i];
        d.x -= d.speed * 0.24 * dt;
        d.y += d.speed * dt;
        if (d.y > h + 40) {
          d.y = -30 - (i % 7) * 12;
          d.x = Math.random() * (w + 260);
        }
        if (d.x < -60) {
          d.x = w + 60;
        }
        ctx.strokeStyle = `rgba(203, 224, 248, ${d.alpha})`;
        ctx.lineWidth = d.width;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - d.len * 0.24, d.y + d.len);
        ctx.stroke();
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [active]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-500 ${
        active ? 'opacity-100' : 'opacity-0'
      }`}
    />
  );
};

export const TitleScreen: React.FC<TitleScreenProps> = ({
  homeKit,
  awayKit,
  difficulty,
  weather,
  ballPreset,
  modelLoadState,
  modelLoadProgress,
  modelClipNames,
  isLaunching = false,
  isControlsOpen = false,
  onToggleControls,
  onCloseControls,
  onSelectHomeKit,
  onOpenLockerRoom,
  onSelectDifficulty,
  onSelectWeather,
  onSelectBallPreset,
  onStartMatch,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [localControlsOpen, setLocalControlsOpen] = useState(false);
  const parallaxRef = useRef<HTMLDivElement | null>(null);
  const lastLoggedModelStateRef = useRef<string>('');

  const controlsOpen = onToggleControls ? isControlsOpen : localControlsOpen;
  const toggleControls = () => {
    if (onToggleControls) {
      onToggleControls();
    } else {
      setLocalControlsOpen((v) => !v);
    }
  };
  const closeControls = () => {
    if (onCloseControls) {
      onCloseControls();
    } else {
      setLocalControlsOpen(false);
    }
  };

  // Log 3D rigged footballer preload state to console only (zero dev clutter in UI)
  useEffect(() => {
    if (
      modelLoadState !== 'loading' &&
      lastLoggedModelStateRef.current !== modelLoadState
    ) {
      lastLoggedModelStateRef.current = modelLoadState;
      if (modelLoadState === 'ready') {
        console.info(
          `[TitleScreen] 3D rigged footballer ready (${modelLoadProgress}% · clips: ${modelClipNames.join(', ')})`
        );
      } else {
        console.info('[TitleScreen] Procedural 3D footballer rig fallback active');
      }
    }
  }, [modelLoadState, modelLoadProgress, modelClipNames]);

  // Smooth mouse-driven 3D parallax (±8px horizontal, ±6px vertical smoothed lerp)
  useEffect(() => {
    let targetX = 0;
    let targetY = 0;
    let currX = 0;
    let currY = 0;
    let rafId = 0;

    const handleMouseMove = (e: MouseEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      targetX = -nx * 8;
      targetY = -ny * 6;
    };

    const handleMouseLeave = () => {
      targetX = 0;
      targetY = 0;
    };

    const animate = () => {
      currX += (targetX - currX) * 0.065;
      currY += (targetY - currY) * 0.065;
      const el = parallaxRef.current;
      if (el) {
        el.style.transform = `translate3d(${currX.toFixed(2)}px, ${currY.toFixed(2)}px, 0) scale(1.06)`;
      }
      rafId = requestAnimationFrame(animate);
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    document.addEventListener('mouseleave', handleMouseLeave);
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, []);

  const clubColor = homeKit.primary;
  const clubHeatmapColors = useMemo(
    () => buildClubHeatmapColors(clubColor),
    [clubColor]
  );
  const clubText = ensureLegibleOnDark(clubColor);
  const clubLum = getRelativeLuminance(clubColor);
  const clubCtaText = clubLum > 0.48 ? '#06090F' : '#FFFFFF';
  const clubCtaBadgeBg =
    clubLum > 0.48 ? 'rgba(6, 9, 15, 0.14)' : 'rgba(255, 255, 255, 0.18)';
  const clubCtaBadgeBorder =
    clubLum > 0.48 ? 'rgba(6, 9, 15, 0.24)' : 'rgba(255, 255, 255, 0.3)';

  const themeVars = {
    '--club-color': clubColor,
    '--club-text': clubText,
    '--club-glow': hexToRgba(clubColor, 0.48),
    '--club-glow-soft': hexToRgba(clubColor, 0.22),
    '--club-soft': hexToRgba(clubColor, 0.15),
    '--club-border': hexToRgba(clubColor, 0.58),
    '--club-cta-text': clubCtaText,
  } as React.CSSProperties;

  // Real-time weather visual grading on the stadium backdrop
  const backdropFilter =
    weather === 'daylight'
      ? 'brightness(1.26) contrast(1.05) saturate(1.16)'
      : weather === 'sunset'
        ? 'brightness(1.04) contrast(1.08) saturate(1.28) sepia(0.2) hue-rotate(-14deg)'
        : weather === 'rain'
          ? 'brightness(0.72) contrast(1.16) saturate(0.82)'
          : 'brightness(0.84) contrast(1.12) saturate(1.06)';

  const weatherBeamGradient =
    weather === 'daylight'
      ? 'radial-gradient(ellipse 60% 55% at 86% 6%, rgba(254, 249, 195, 0.46) 0%, rgba(186, 230, 253, 0.18) 42%, transparent 72%)'
      : weather === 'sunset'
        ? 'linear-gradient(125deg, transparent 24%, rgba(249, 115, 22, 0.28) 58%, rgba(219, 39, 119, 0.26) 82%, rgba(251, 191, 36, 0.34) 100%)'
        : weather === 'rain'
          ? 'radial-gradient(ellipse 56% 52% at 78% 12%, rgba(148, 197, 255, 0.24) 0%, rgba(30, 58, 95, 0.18) 48%, transparent 76%)'
          : 'radial-gradient(ellipse 55% 48% at 76% 10%, rgba(226, 240, 255, 0.26) 0%, rgba(56, 189, 248, 0.12) 44%, transparent 74%)';

  const difficultyIndex = Math.max(
    0,
    DIFFICULTY_OPTIONS.findIndex((d) => d.id === difficulty)
  );

  const activeWeatherOption =
    WEATHER_OPTIONS.find((w) => w.id === weather) ?? WEATHER_OPTIONS[0];
  const activeBallOption =
    BALL_OPTIONS.find((b) => b.id === ballPreset) ?? BALL_OPTIONS[0];

  const glassStyle: React.CSSProperties = {
    backgroundColor: 'rgba(10, 13, 20, 0.65)',
    backdropFilter: 'blur(16px)',
    WebkitBackdropFilter: 'blur(16px)',
    border: '1px solid rgba(255, 255, 255, 0.08)',
  };

  return (
    <div
      style={themeVars}
      className={`fixed inset-0 z-30 flex flex-col justify-between overflow-hidden bg-[#06080C] text-white transition-all duration-[450ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
        isLaunching
          ? 'opacity-0 scale-[1.09] pointer-events-none'
          : 'opacity-100 scale-100'
      }`}
    >
      {/* Live Reactive Stadium Backdrop with Ken Burns Drift, Mouse Parallax, & Weather Preview */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div
          ref={parallaxRef}
          className="absolute inset-0 will-change-transform"
          style={{ transform: 'translate3d(0px, 0px, 0) scale(1.06)' }}
        >
          <div className="h-full w-full animate-ken-burns">
            {!imgFailed ? (
              <img
                src={STADIUM_BACKDROP_SRC}
                alt="Floodlit football stadium arena"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="h-full w-full object-cover object-right transition-[filter] duration-700 ease-out"
                style={{ filter: backdropFilter }}
              />
            ) : (
              <div
                className="h-full w-full transition-all duration-700"
                style={{
                  background:
                    'radial-gradient(ellipse at 75% 48%, var(--club-glow-soft) 0%, #06080C 72%)',
                }}
              />
            )}
          </div>
        </div>

        {/* Real-Time Weather Atmosphere Wash & Volumetric Floodlight Shimmer */}
        <div
          className="absolute inset-0 transition-all duration-700 ease-out"
          style={{ background: weatherBeamGradient }}
        />

        {/* Angled Floodlight Cones Shimmering Across the Right Stadium */}
        <div
          className="absolute inset-0 animate-floodlight-shimmer mix-blend-screen"
          style={{
            backgroundImage:
              weather === 'sunset'
                ? 'conic-gradient(from 215deg at 88% -6%, transparent 0deg, rgba(251, 146, 60, 0.24) 18deg, transparent 42deg), conic-gradient(from 200deg at 64% -8%, transparent 0deg, rgba(244, 114, 182, 0.16) 14deg, transparent 34deg)'
                : weather === 'daylight'
                  ? 'conic-gradient(from 210deg at 90% -8%, transparent 0deg, rgba(255, 251, 235, 0.34) 22deg, transparent 48deg)'
                  : 'conic-gradient(from 215deg at 86% -6%, transparent 0deg, rgba(226, 240, 255, 0.22) 16deg, transparent 36deg), conic-gradient(from 198deg at 62% -8%, transparent 0deg, var(--club-glow-soft) 14deg, transparent 34deg)',
          }}
        />

        {/* Subtle Floating Dust / Atmosphere Motes Catching Stadium Floodlights */}
        <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
          {ATMOSPHERE_MOTES.map((m, i) => (
            <span
              key={i}
              className="animate-mote absolute rounded-full"
              style={
                {
                  left: m.left,
                  top: m.top,
                  width: `${m.size}px`,
                  height: `${m.size}px`,
                  backgroundColor:
                    weather === 'sunset'
                      ? 'rgba(254, 215, 170, 0.9)'
                      : weather === 'daylight'
                        ? 'rgba(255, 255, 255, 0.85)'
                        : 'rgba(226, 242, 255, 0.9)',
                  boxShadow:
                    weather === 'sunset'
                      ? '0 0 6px rgba(251, 146, 60, 0.7)'
                      : '0 0 6px rgba(226, 242, 255, 0.7)',
                  '--mote-dx': `${m.dx}px`,
                  '--mote-dy': `${m.dy}px`,
                  '--mote-dur': `${m.dur}s`,
                  '--mote-delay': `${m.delay}s`,
                  '--mote-opacity': String(
                    weather === 'rain' ? m.opacity * 0.45 : m.opacity
                  ),
                } as React.CSSProperties
              }
            />
          ))}
        </div>

        {/* Dynamic Angled Rain Streaks Canvas when Rain Preset is Selected */}
        <TitleRainOverlay active={weather === 'rain'} />

        {/* Clean Left-to-Right Obsidian Gradient Scrim Leaving Right Stadium Wide Open */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, rgba(6, 8, 12, 0.92) 0%, rgba(6, 8, 12, 0.84) 32%, rgba(6, 8, 12, 0.34) 56%, transparent 78%)',
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(6, 8, 12, 0.38) 0%, transparent 22%, transparent 78%, rgba(6, 8, 12, 0.62) 100%)',
          }}
        />

        {/* Subtle Dynamic Club-Tinted Ambient Left Aura */}
        <div
          className="absolute inset-0 transition-opacity duration-[350ms]"
          style={{
            background:
              'radial-gradient(ellipse 38% 48% at 10% 34%, var(--club-soft) 0%, transparent 72%)',
          }}
        />

        {/* Launch Floodlight Bloom */}
        <div
          className={`absolute inset-0 transition-opacity duration-[420ms] ${
            isLaunching ? 'opacity-35' : 'opacity-0'
          }`}
          style={{
            background:
              'radial-gradient(circle at 68% 50%, rgba(255,255,255,0.7) 0%, var(--club-glow) 35%, transparent 72%)',
          }}
        />
      </div>

      {/* Main Left-Aligned AAA Broadcast Menu */}
      <div
        className={`relative z-10 flex flex-1 items-center px-8 sm:px-14 lg:px-20 transition-all duration-[420ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isLaunching ? '-translate-x-6 opacity-0' : 'translate-x-0 opacity-100'
        }`}
      >
        <div className="w-full max-w-[530px] space-y-5">
          {/* 1. Eyebrow + Championship Shield Crest & Logo Lockup with Periodic Glint */}
          <div
            className="title-stagger space-y-3"
            style={{ '--stagger-delay': '0ms' } as React.CSSProperties}
          >
            <div className="inline-flex items-center gap-2">
              <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                <span
                  className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75"
                  style={{ backgroundColor: 'var(--club-color)' }}
                />
                <span
                  className="relative inline-flex h-2 w-2 rounded-full transition-colors duration-[350ms]"
                  style={{
                    backgroundColor: 'var(--club-color)',
                    boxShadow: '0 0 8px var(--club-glow)',
                  }}
                />
              </span>
              <span
                className="font-mono-tabular text-[11px] font-bold uppercase tracking-[0.22em]"
                style={{ color: 'rgba(255, 255, 255, 0.62)' }}
              >
                LIVE STADIUM EDITION
              </span>
            </div>

            <div className="flex items-center gap-2 py-1">
              {/* Animated Heatmap Shader Championship Crest (@componentry/heatmap-logo) */}
              <div
                className="relative -ml-5 -my-4 shrink-0"
                data-testid="title-heatmap-logo"
              >
                <HeatmapLogo
                  image={PITCH_STRIKER_CREST_DATA_URI}
                  colors={clubHeatmapColors}
                  glow={0.62}
                  className="w-28 sm:w-32"
                />
              </div>

              <h1
                className="relative flex flex-col items-start min-w-0"
                aria-label="Pitch Striker '26"
                data-testid="title-signature-lockup"
              >
                <span className="sr-only">PITCH STRIKER &apos;26</span>
                <Signature
                  text="Pitch"
                  color="#F8FAFC"
                  fontSize={30}
                  duration={0.5}
                  delay={0.05}
                  charDelay={0.055}
                  className="max-w-full h-auto -mb-2 drop-shadow-[0_4px_16px_rgba(0,0,0,0.65)]"
                />
                <Signature
                  segments={[
                    { text: 'Striker ', color: '#F8FAFC' },
                    { text: "'26", color: clubText },
                  ]}
                  fontSize={30}
                  duration={0.5}
                  delay={0.34}
                  charDelay={0.055}
                  className="max-w-full h-auto drop-shadow-[0_4px_18px_var(--club-glow)]"
                />
              </h1>
            </div>
          </div>

          {/* 2. Weather Preset Selector (Night / Day / Sunset / Rain — Zero Truncation) */}
          <div
            className="title-stagger space-y-2"
            style={{ '--stagger-delay': '45ms' } as React.CSSProperties}
          >
            <div className="flex items-center justify-between">
              <span
                className="text-[10px] font-bold uppercase tracking-[0.18em]"
                style={{ color: 'rgba(255, 255, 255, 0.55)' }}
              >
                WEATHER
              </span>
              <span
                className="font-mono-tabular text-[10px] font-semibold uppercase tracking-[0.14em]"
                style={{ color: 'rgba(255, 255, 255, 0.46)' }}
              >
                {activeWeatherOption.tag}
              </span>
            </div>

            <div
              className="grid grid-cols-4 gap-2"
              role="radiogroup"
              aria-label="Select Weather and Time of Day"
            >
              {WEATHER_OPTIONS.map((preset) => {
                const selected = preset.id === weather;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-testid={`weather-preset-${preset.id}`}
                    onClick={() => onSelectWeather(preset.id)}
                    style={{
                      ...glassStyle,
                      borderColor: selected
                        ? 'var(--club-color)'
                        : 'rgba(255, 255, 255, 0.08)',
                      backgroundColor: selected
                        ? 'rgba(14, 18, 28, 0.82)'
                        : 'rgba(10, 13, 20, 0.65)',
                      boxShadow: selected
                        ? '0 0 18px var(--club-glow-soft), inset 0 0 0 1px var(--club-border)'
                        : 'none',
                    }}
                    className="group flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2.5 transition-all duration-[350ms] hover:border-white/20 cursor-pointer whitespace-nowrap"
                  >
                    <span
                      className="transition-colors duration-[350ms]"
                      style={{
                        color: selected
                          ? 'var(--club-text)'
                          : 'rgba(255, 255, 255, 0.52)',
                      }}
                    >
                      <WeatherIcon preset={preset.id} />
                    </span>
                    <span
                      className={`text-xs font-bold tracking-wide transition-colors duration-200 ${
                        selected
                          ? 'text-white'
                          : 'text-white/70 group-hover:text-white'
                      }`}
                    >
                      {preset.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. 1-Click Match Ball Switcher (Classic Panel / Champions Star / Hi-Vis Neon Winter) */}
          <div
            className="title-stagger space-y-2"
            style={{ '--stagger-delay': '90ms' } as React.CSSProperties}
          >
            <div className="flex items-center justify-between">
              <span
                className="text-[10px] font-bold uppercase tracking-[0.18em]"
                style={{ color: 'rgba(255, 255, 255, 0.55)' }}
              >
                MATCH BALL
              </span>
              <span
                className="font-mono-tabular text-[10px] font-semibold uppercase tracking-[0.14em]"
                style={{
                  color:
                    ballPreset === 'hivis_winter'
                      ? '#E5FF00'
                      : 'rgba(255, 255, 255, 0.46)',
                }}
              >
                {activeBallOption.tag}
              </span>
            </div>

            <div
              className="grid grid-cols-3 gap-2"
              role="radiogroup"
              aria-label="Select Match Ball Style"
            >
              {BALL_OPTIONS.map((ball) => {
                const selected = ball.id === ballPreset;
                const isHiVis = ball.id === 'hivis_winter';
                return (
                  <button
                    key={ball.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-testid={`ball-preset-${ball.id}`}
                    onClick={() => onSelectBallPreset(ball.id)}
                    style={{
                      ...glassStyle,
                      borderColor: selected
                        ? isHiVis
                          ? '#D9F99D'
                          : 'var(--club-color)'
                        : 'rgba(255, 255, 255, 0.08)',
                      backgroundColor: selected
                        ? 'rgba(14, 18, 28, 0.84)'
                        : 'rgba(10, 13, 20, 0.65)',
                      boxShadow: selected
                        ? isHiVis
                          ? '0 0 18px rgba(229, 255, 0, 0.28), inset 0 0 0 1px rgba(229, 255, 0, 0.55)'
                          : '0 0 18px var(--club-glow-soft), inset 0 0 0 1px var(--club-border)'
                        : 'none',
                    }}
                    className="group flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 transition-all duration-[350ms] hover:border-white/20 cursor-pointer whitespace-nowrap"
                  >
                    <BallPresetIcon preset={ball.id} />
                    <span
                      className={`text-[11px] font-bold tracking-wide transition-colors duration-200 ${
                        selected
                          ? isHiVis
                            ? 'text-[#E5FF00]'
                            : 'text-white'
                          : 'text-white/70 group-hover:text-white'
                      }`}
                    >
                      {ball.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Segmented Difficulty Slider with Smooth Sliding Club-Colored Pill */}
          <div
            className="title-stagger space-y-2"
            style={{ '--stagger-delay': '135ms' } as React.CSSProperties}
          >
            <span
              className="block text-[10px] font-bold uppercase tracking-[0.18em]"
              style={{ color: 'rgba(255, 255, 255, 0.55)' }}
            >
              DIFFICULTY
            </span>

            <div
              style={glassStyle}
              className="relative grid grid-cols-3 rounded-xl p-1"
              role="radiogroup"
              aria-label="Select Difficulty"
            >
              {/* Smooth sliding active-pill indicator */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-1 bottom-1 left-1 rounded-lg transition-all duration-[350ms] ease-[cubic-bezier(0.16,1,0.3,1)]"
                style={{
                  width: 'calc((100% - 8px) / 3)',
                  transform: `translateX(${difficultyIndex * 100}%)`,
                  backgroundColor: 'var(--club-color)',
                  boxShadow:
                    '0 4px 18px var(--club-glow), inset 0 1px 0 rgba(255,255,255,0.28)',
                }}
              />

              {DIFFICULTY_OPTIONS.map((tier) => {
                const active = difficulty === tier.id;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onSelectDifficulty(tier.id)}
                    style={{
                      color: active
                        ? clubCtaText
                        : 'rgba(255, 255, 255, 0.72)',
                    }}
                    className={`relative z-10 py-2 text-xs font-bold uppercase tracking-[0.12em] transition-colors duration-[350ms] cursor-pointer whitespace-nowrap ${
                      active ? '' : 'hover:text-white'
                    }`}
                  >
                    {tier.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. High-Contrast Hero CTA with Diagonal Light-Sheen, Magnetic Hover, & Inline [ENTER] Keycap */}
          <div
            className="title-stagger pt-2"
            style={{ '--stagger-delay': '135ms' } as React.CSSProperties}
          >
            <button
              type="button"
              data-start="true"
              data-testid="open-locker-room"
              disabled={isLaunching}
              onClick={(e) => {
                e.currentTarget.blur();
                onStartMatch();
              }}
              style={{
                backgroundColor: 'var(--club-color)',
                color: 'var(--club-cta-text)',
                boxShadow:
                  '0 12px 36px var(--club-glow), inset 0 1px 0 rgba(255, 255, 255, 0.35)',
              }}
              className="hero-cta-sheen group inline-flex items-center justify-between gap-6 rounded-xl px-7 py-4 transition-all duration-[350ms] ease-[cubic-bezier(0.16,1,0.3,1)] hover:scale-[1.02] active:scale-[0.985] cursor-pointer whitespace-nowrap"
            >
              <span className="relative z-10 flex items-center gap-3">
                <svg
                  viewBox="0 0 24 24"
                  className="h-5 w-5 fill-current transition-transform duration-200 group-hover:translate-x-0.5"
                  aria-hidden="true"
                >
                  <polygon points="6,4 20,12 6,20" />
                </svg>
                <span className="font-condensed-score text-[26px] font-extrabold tracking-[0.08em] uppercase leading-none">
                  ENTER LOCKER ROOM
                </span>
              </span>

              <kbd
                className="relative z-10 rounded-md px-2 py-1 font-mono-tabular text-[10px] font-bold tracking-[0.14em] uppercase"
                style={{
                  backgroundColor: clubCtaBadgeBg,
                  border: `1px solid ${clubCtaBadgeBorder}`,
                }}
              >
                ENTER
              </kbd>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom-Right Sleek [H] Controls Obsidian Glass Pill */}
      <div
        className={`title-stagger fixed right-6 bottom-6 z-20 transition-opacity duration-300 ${
          isLaunching ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
        style={{ '--stagger-delay': '225ms' } as React.CSSProperties}
      >
        <button
          type="button"
          data-testid="title-controls-toggle"
          onClick={(e) => {
            e.currentTarget.blur();
            toggleControls();
          }}
          style={glassStyle}
          className="inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold tracking-wide text-white/75 hover:text-white hover:border-white/25 transition-all duration-200 cursor-pointer shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
        >
          <kbd
            className="rounded px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold transition-colors duration-[350ms]"
            style={{
              color: 'var(--club-text)',
              backgroundColor: 'var(--club-soft)',
              border: '1px solid var(--club-border)',
            }}
          >
            H
          </kbd>
          <span>Controls</span>
        </button>
      </div>

      {/* Clean Obsidian Glass Controls Modal (toggled via [H] Controls pill or H key) */}
      {controlsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#03050A]/70 px-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="title-controls-heading"
          onClick={closeControls}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-lg rounded-2xl overflow-hidden text-white"
            style={{
              backgroundColor: 'rgba(8, 10, 15, 0.88)',
              backdropFilter: 'blur(22px)',
              WebkitBackdropFilter: 'blur(22px)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              boxShadow: '0 28px 80px rgba(0, 0, 0, 0.85)',
            }}
          >
            {/* Dynamic club accent top bar */}
            <div
              className="h-[3px] w-full"
              style={{
                backgroundColor: 'var(--club-color)',
                boxShadow: '0 0 18px var(--club-glow)',
              }}
            />

            <div
              className="flex items-center justify-between px-6 py-4"
              style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.07)' }}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{
                    backgroundColor: 'var(--club-color)',
                    boxShadow: '0 0 8px var(--club-glow)',
                  }}
                />
                <h2
                  id="title-controls-heading"
                  className="font-condensed-score text-xl font-extrabold uppercase tracking-[0.12em] text-white"
                >
                  MATCH CONTROLS
                </h2>
              </div>

              <button
                type="button"
                onClick={closeControls}
                className="rounded-lg px-2.5 py-1 font-mono-tabular text-[11px] font-bold uppercase tracking-wider text-white/60 hover:text-white transition-colors cursor-pointer"
                style={{
                  backgroundColor: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.09)',
                }}
              >
                ESC
              </button>
            </div>

            <div className="p-6 space-y-5">
              {CONTROL_GROUPS.map((group) => (
                <div key={group.title} className="space-y-2.5">
                  <div
                    className="text-[10px] font-bold uppercase tracking-[0.18em]"
                    style={{ color: 'rgba(255, 255, 255, 0.5)' }}
                  >
                    {group.title}
                  </div>
                  <div className="space-y-1.5">
                    {group.items.map((item) => (
                      <div
                        key={item.action}
                        className="flex items-center justify-between py-1.5"
                        style={{
                          borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                        }}
                      >
                        <span className="text-xs font-medium text-white/80">
                          {item.action}
                        </span>
                        <kbd
                          className="rounded-md px-2 py-0.5 font-mono-tabular text-[11px] font-bold"
                          style={{
                            color: 'var(--club-text)',
                            backgroundColor: 'var(--club-soft)',
                            border: '1px solid var(--club-border)',
                          }}
                        >
                          {item.keys}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
