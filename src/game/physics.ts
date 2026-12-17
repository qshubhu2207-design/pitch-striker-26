import {
  BallEntity,
  CameraMode,
  CommentaryCategory,
  CommentaryEntry,
  InputState,
  JerseyPattern,
  KitColors,
  MatchBallPreset,
  Particle,
  PlayerEmotionState,
  PlayerEntity,
  RefereeEntity,
  ReplayCameraAngle,
  ReplayFrame,
  SetPieceState,
  SimulationEvents,
  TeamId,
  WeatherPreset,
  WorldState,
} from './types';

export const MATCH_BALL_PRESETS: ReadonlyArray<{
  id: MatchBallPreset;
  label: string;
  shortLabel: string;
  tag: string;
  primaryColor: string;
  accentColor: string;
}> = [
  {
    id: 'classic',
    label: 'Classic Panel',
    shortLabel: 'Classic',
    tag: 'Traditional Leather',
    primaryColor: '#F8FAFC',
    accentColor: '#0F172A',
  },
  {
    id: 'champions',
    label: 'Champions Star',
    shortLabel: 'Champions',
    tag: 'European Nights',
    primaryColor: '#F1F5F9',
    accentColor: '#1E3A8A',
  },
  {
    id: 'hivis_winter',
    label: 'Hi-Vis Neon Winter',
    shortLabel: 'Hi-Vis Winter',
    tag: 'Night & Rain Glow',
    primaryColor: '#E5FF00',
    accentColor: '#FF4500',
  },
];

export const WEATHER_PRESETS: Array<{
  id: WeatherPreset;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: 'night',
    label: 'Night Floodlights',
    shortLabel: 'Night',
    description: 'High-contrast floodlit stadium atmosphere',
  },
  {
    id: 'daylight',
    label: 'Daylight Match',
    shortLabel: 'Daylight',
    description: 'Crisp afternoon sun & clear stadium shadows',
  },
  {
    id: 'sunset',
    label: 'Golden Sunset',
    shortLabel: 'Sunset',
    description: 'Warm amber golden-hour horizon & glowing towers',
  },
  {
    id: 'rain',
    label: 'Downpour Rain',
    shortLabel: 'Rain',
    description: 'Falling rain streaks, wet-sheen turf, tackle spray & fast ball skid',
  },
];

export const REPLAY_BUFFER_CAPACITY = 270; // 4.5 seconds at 60Hz fixed timestep

export const KIT_PRESETS: KitColors[] = [
  {
    id: 'emerald-royals',
    name: 'Emerald Royals FC',
    shortName: 'EMR',
    primary: '#059669',
    secondary: '#FFFFFF',
    shortsColor: '#064E3B',
    accent: '#A7F3D0',
    gkPrimary: '#EC4899',
    pattern: 'vertical_stripes',
  },
  {
    id: 'cobalt-city',
    name: 'Cobalt City SC',
    shortName: 'COB',
    primary: '#1D4ED8',
    secondary: '#FFFFFF',
    shortsColor: '#F8FAFC',
    accent: '#BFDBFE',
    gkPrimary: '#F97316',
    pattern: 'solid',
  },
  {
    id: 'crimson-united',
    name: 'Crimson Athletic',
    shortName: 'CRM',
    primary: '#DC2626',
    secondary: '#FFFFFF',
    shortsColor: '#F8FAFC',
    accent: '#FECACA',
    gkPrimary: '#0EA5E9',
    pattern: 'hoops',
  },
  {
    id: 'solar-vanguard',
    name: 'Solar United',
    shortName: 'SOL',
    primary: '#EAB308',
    secondary: '#111827',
    shortsColor: '#111827',
    accent: '#FEF08A',
    gkPrimary: '#9333EA',
    pattern: 'diagonal_sash',
  },
  {
    id: 'onyx-wanderers',
    name: 'Onyx Wanderers',
    shortName: 'ONX',
    primary: '#111827',
    secondary: '#F8FAFC',
    shortsColor: '#0F172A',
    accent: '#E2E8F0',
    gkPrimary: '#10B981',
    pattern: 'solid',
  },
];

const HIGH_CONTRAST_WHITE_OPPONENT: KitColors = {
  id: 'albion-white',
  name: 'Albion Rovers FC',
  shortName: 'ALB',
  primary: '#F8FAFC',
  secondary: '#1E293B',
  shortsColor: '#1E293B',
  accent: '#DC2626',
  gkPrimary: '#7C3AED',
  pattern: 'solid',
};

function parseHexRgb(hex: string): { r: number; g: number; b: number } {
  const clean = (hex || '#ffffff').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 255, g: 255, b: 255 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function perceptualColorDistance(hexA: string, hexB: string): number {
  const a = parseHexRgb(hexA);
  const b = parseHexRgb(hexB);
  const rMean = (a.r + b.r) * 0.5;
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  // Redmean perceptual RGB distance (0 .. ~765)
  return Math.sqrt(
    (2 + rMean / 256) * dr * dr +
      4 * dg * dg +
      (2 + (255 - rMean) / 256) * db * db
  );
}

function relativeLuminance(hex: string): number {
  const { r, g, b } = parseHexRgb(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function colorHueAndSat(hex: string): { hueDeg: number; sat: number } {
  const { r, g, b } = parseHexRgb(hex);
  const rf = r / 255;
  const gf = g / 255;
  const bf = b / 255;
  const max = Math.max(rf, gf, bf);
  const min = Math.min(rf, gf, bf);
  const d = max - min;
  const sat = max === 0 ? 0 : d / max;
  if (d < 1e-4) return { hueDeg: 0, sat: 0 };
  let h = 0;
  if (max === rf) h = ((gf - bf) / d) % 6;
  else if (max === gf) h = (bf - rf) / d + 2;
  else h = (rf - gf) / d + 4;
  return { hueDeg: (h * 60 + 360) % 360, sat };
}

/**
 * Scores perceptual visual separation between two kits on green pitch turf.
 * Higher score = easier for players to distinguish home vs. away in a split second.
 */
export function computeKitContrastScore(
  homeKit: KitColors,
  awayKit: KitColors
): number {
  const primaryDist = perceptualColorDistance(homeKit.primary, awayKit.primary);
  const shortsDist = perceptualColorDistance(
    homeKit.shortsColor,
    awayKit.shortsColor
  );
  const homeLum = relativeLuminance(homeKit.primary);
  const awayLum = relativeLuminance(awayKit.primary);
  const lumDiff = Math.abs(homeLum - awayLum);

  const hA = colorHueAndSat(homeKit.primary);
  const hB = colorHueAndSat(awayKit.primary);
  const rawHueDiff = Math.abs(hA.hueDeg - hB.hueDeg);
  const hueDiff = Math.min(rawHueDiff, 360 - rawHueDiff);

  // Penalize same-family chromatic clashes (e.g. green vs cyan/teal, red vs orange)
  const bothChromatic = hA.sat > 0.25 && hB.sat > 0.25;
  const hueClashPenalty =
    bothChromatic && hueDiff < 65 ? (65 - hueDiff) * 5.2 : 0;

  // Penalize dark-on-dark or light-on-light jersey pairings
  const darkClashPenalty = homeLum < 0.2 && awayLum < 0.2 ? 240 : 0;
  const lightClashPenalty = homeLum > 0.72 && awayLum > 0.72 ? 220 : 0;

  // Penalize pattern/secondary color clashes (e.g., white opponent vs. green-and-white stripes)
  let secondaryOverlapPenalty = 0;
  if (homeKit.pattern !== 'solid') {
    const homeSecToAwayPrim = perceptualColorDistance(
      homeKit.secondary,
      awayKit.primary
    );
    if (homeSecToAwayPrim < 170) {
      secondaryOverlapPenalty += (170 - homeSecToAwayPrim) * 1.45;
    }
  }
  if (awayKit.pattern !== 'solid') {
    const awaySecToHomePrim = perceptualColorDistance(
      awayKit.secondary,
      homeKit.primary
    );
    if (awaySecToHomePrim < 170) {
      secondaryOverlapPenalty += (170 - awaySecToHomePrim) * 1.2;
    }
  }

  // Slight penalty for referee-like neon yellow + dark shorts opponent kits when another vivid contrast exists
  const refDist = perceptualColorDistance(awayKit.primary, '#EAB308');
  const refereeClashPenalty =
    refDist < 150 && relativeLuminance(awayKit.shortsColor) < 0.25 ? 115 : 0;

  // Reward opponent kits that stand out strongly from green pitch turf (#2B6E3F)
  const turfDist = perceptualColorDistance(awayKit.primary, '#2B6E3F');
  const turfClarityBonus = Math.min(185, turfDist * 0.34);

  // Reward distinct warm vs. cool or light vs. dark pairings
  const hueSepBonus = bothChromatic ? hueDiff * 1.1 : 105;

  return (
    primaryDist * 1.15 +
    shortsDist * 0.4 +
    lumDiff * 210 +
    hueSepBonus +
    turfClarityBonus -
    hueClashPenalty -
    darkClashPenalty -
    lightClashPenalty -
    secondaryOverlapPenalty -
    refereeClashPenalty
  );
}

/**
 * Automatically selects the highest-contrast opponent kit against any preset or custom home kit.
 */
export function pickHighContrastOpponentKit(
  homeKit: KitColors,
  candidates: KitColors[] = KIT_PRESETS
): KitColors {
  const pool = [...candidates, HIGH_CONTRAST_WHITE_OPPONENT].filter(
    (k) =>
      k.id !== homeKit.id &&
      k.primary.toLowerCase() !== homeKit.primary.toLowerCase()
  );

  let best = pool[0] ?? KIT_PRESETS[2];
  let bestScore = -Infinity;

  for (const candidate of pool) {
    const score = computeKitContrastScore(homeKit, candidate);
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }

  return best;
}

const VALID_JERSEY_PATTERNS: readonly JerseyPattern[] = [
  'solid',
  'vertical_stripes',
  'hoops',
  'diagonal_sash',
];

/**
 * Pure helper: normalizes any raw club code into a clean 1-3 character uppercase alphanumeric code.
 */
export function sanitizeClubCode(raw: string, fallback = 'FC'): string {
  const cleaned = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 3);
  if (cleaned.length > 0) return cleaned;
  const cleanFallback = String(fallback || 'FC')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 3);
  return cleanFallback || 'FC';
}

/**
 * Pure helper: constructs a validated custom KitColors configuration from a base preset
 * and player locker-room customizations.
 */
export function createCustomKit(
  base: KitColors,
  overrides: Partial<KitColors>
): KitColors {
  const nextPattern: JerseyPattern =
    overrides.pattern && VALID_JERSEY_PATTERNS.includes(overrides.pattern)
      ? overrides.pattern
      : base.pattern;
  const nextShortName =
    overrides.shortName !== undefined
      ? sanitizeClubCode(overrides.shortName, base.shortName)
      : sanitizeClubCode(base.shortName, 'FC');
  const nextName =
    overrides.name !== undefined && overrides.name.trim().length > 0
      ? overrides.name.trim().slice(0, 28)
      : base.name;

  return {
    ...base,
    ...overrides,
    id: overrides.id ?? base.id,
    name: nextName,
    shortName: nextShortName,
    primary: overrides.primary ?? base.primary,
    secondary: overrides.secondary ?? base.secondary,
    shortsColor: overrides.shortsColor ?? base.shortsColor,
    accent: overrides.accent ?? overrides.secondary ?? base.accent,
    gkPrimary: overrides.gkPrimary ?? base.gkPrimary,
    pattern: nextPattern,
  };
}

export const GAME_CONFIG = {
  teamSize: 9 as 5 | 9 | 11,
  defaultMatchDurationSeconds: 360, // 3 real minutes per half (6 minutes full match)
};

export const PARTICLE_POOL_SIZE = 220;
export const FIXED_DT = 1 / 60;
export const MAX_SUBSTEPS = 4;
export const POSSESSION_LOCK_COOLDOWN = 0.25;
export const CAMERA_DEADZONE_RADIUS = 24;
export const CAMERA_MAX_PAN_SPEED = 460;

export function clampDt(rawDt: number): number {
  if (!Number.isFinite(rawDt) || rawDt <= 0) return 0.016;
  return Math.min(rawDt, 0.05);
}

/**
 * Time-based exponential interpolation factor: 1 - Math.exp(-speed * dt).
 * Guarantees identical smoothing behavior across 60Hz, 120Hz, and 144Hz monitors.
 */
export function expLerpFactor(speed: number, dt: number): number {
  return 1 - Math.exp(-Math.max(0, speed) * Math.max(0, dt));
}

/**
 * Time-based exponential decay factor: Math.exp(-decayRate * dt).
 * Replaces frame-rate-dependent `vel *= 0.95` damping.
 */
export function expDecayFactor(decayRate: number, dt: number): number {
  return Math.exp(-Math.max(0, decayRate) * Math.max(0, dt));
}

/**
 * Returns the current attacking X direction (+1 toward fieldRight, -1 toward fieldLeft)
 * accounting for half-time side swapping.
 */
export function getTeamAttackDir(world: WorldState, team: TeamId): 1 | -1 {
  const baseDir = team === 'home' ? 1 : -1;
  return (world.sidesSwapped ? -baseDir : baseDir) as 1 | -1;
}

export function getTeamOwnGoalX(world: WorldState, team: TeamId): number {
  return getTeamAttackDir(world, team) === 1
    ? world.fieldLeft
    : world.fieldRight;
}

export function getTeamOppGoalX(world: WorldState, team: TeamId): number {
  return getTeamAttackDir(world, team) === 1
    ? world.fieldRight
    : world.fieldLeft;
}

/**
 * Applies deliberate FIFA-style acceleration, deceleration, turning inertia (players lose
 * slight momentum on sharp 90°–180° turns), and a ~12% ball-carrying dribbling penalty.
 */
export function applyPlayerMomentumAndTurning(
  player: PlayerEntity,
  desiredDirX: number,
  desiredDirZ: number,
  targetSpeed: number,
  hasBall: boolean,
  dt: number
): void {
  const isMoving =
    targetSpeed > 1 &&
    (Math.abs(desiredDirX) > 1e-4 || Math.abs(desiredDirZ) > 1e-4);

  if (!isMoving) {
    // Crisp exponential turf deceleration
    const stopDecay = expDecayFactor(16.0, dt);
    player.vx *= stopDecay;
    player.vz *= stopDecay;
    if (Math.hypot(player.vx, player.vz) < 2) {
      player.vx = 0;
      player.vz = 0;
    }
    return;
  }

  const normDir = normalizeXZ(desiredDirX, desiredDirZ);

  // Dribbling with the ball reduces top running speed by ~12% (0.88x)
  const dribbleMult = hasBall ? 0.88 : 1.0;

  // Turning inertia: compare desired movement direction with current velocity or facing
  const currentSpeed = Math.hypot(player.vx, player.vz);
  let turnPenaltyMult = 1.0;
  if (currentSpeed > 25) {
    const curDirX = player.vx / currentSpeed;
    const curDirZ = player.vz / currentSpeed;
    const alignment = curDirX * normDir.x + curDirZ * normDir.z; // 1 = straight, 0 = 90 deg, -1 = 180 deg
    if (alignment < 0.35) {
      // Sharp 90°–180° cut: shed existing momentum smoothly without feeling sluggish
      const cutSeverity = Math.max(0, Math.min(1, (0.35 - alignment) / 1.35));
      turnPenaltyMult = 1 - cutSeverity * 0.16;
      const shedFactor = expDecayFactor(cutSeverity * 4.2, dt);
      player.vx *= shedFactor;
      player.vz *= shedFactor;
    }
  }

  const effectiveTargetSpeed = targetSpeed * dribbleMult * turnPenaltyMult;
  const targetVx = normDir.x * effectiveTargetSpeed;
  const targetVz = normDir.z * effectiveTargetSpeed;

  // Responsive acceleration blend (time-based exponential smoothing)
  const accelBlend = expLerpFactor(14.5, dt);
  player.vx += (targetVx - player.vx) * accelBlend;
  player.vz += (targetVz - player.vz) * accelBlend;

  // Snappy facing direction rotation
  const facingBlend = expLerpFactor(22.0, dt);
  const blendedFacing = normalizeXZ(
    player.facingX + (normDir.x - player.facingX) * facingBlend,
    player.facingZ + (normDir.z - player.facingZ) * facingBlend
  );
  if (blendedFacing.x !== 0 || blendedFacing.z !== 0) {
    player.facingX = blendedFacing.x;
    player.facingZ = blendedFacing.z;
  } else {
    player.facingX = normDir.x;
    player.facingZ = normDir.z;
  }
}

// Ground-plane (X, Z) Euclidean distance
export function distanceXZ(
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  return Math.hypot(bx - ax, bz - az);
}

// Keep alias distance2D for existing tests/helpers
export const distance2D = distanceXZ;

export function normalizeXZ(x: number, z: number): { x: number; z: number } {
  const len = Math.hypot(x, z);
  if (len < 1e-6) return { x: 0, z: 0 };
  return { x: x / len, z: z / len };
}

/**
 * Remap keyboard directional inputs (WASD / Arrow keys) relative to active 3D camera mode:
 * - 'broadcast': Sideline TV camera looking across Z (-Z is up screen, +X is right screen)
 * - 'player': Behind-the-Player third-person view looking toward opponent goal (+X is forward, -Z is left, +Z is right)
 */
export function mapInputToWorldDirection(
  rawInputX: number,
  rawInputZ: number,
  cameraMode: CameraMode
): { x: number; z: number } {
  if (rawInputX === 0 && rawInputZ === 0) return { x: 0, z: 0 };
  if (cameraMode === 'player') {
    return normalizeXZ(-rawInputZ, rawInputX);
  }
  return normalizeXZ(rawInputX, rawInputZ);
}

/**
 * Predict the exact 3D ground-plane landing coordinates (x, z) and remaining flight time
 * for an airborne ball under gravity (g = 510 units/s^2).
 */
export function predictBallLandingXZ(ball: BallEntity): {
  x: number;
  z: number;
  timeToLand: number;
} {
  if (ball.y <= 0.5 && ball.vy <= 0) {
    return { x: ball.x, z: ball.z, timeToLand: 0 };
  }
  const g = 510;
  const disc = Math.max(0, ball.vy * ball.vy + 2 * g * Math.max(0, ball.y));
  const t = Math.max(0, (ball.vy + Math.sqrt(disc)) / g);
  const dragScale = Math.max(0.75, 1 - 0.16 * t);
  return {
    x: ball.x + ball.vx * t * dragScale,
    z: ball.z + ball.vz * t * dragScale,
    timeToLand: t,
  };
}

/**
 * Predicts the best ground-plane intercept point (x, z) for a loose ball, combining
 * parabolic landing prediction when airborne and short rolling projection when on turf.
 */
export function predictLooseBallInterceptXZ(
  world: WorldState,
  ball: BallEntity
): { x: number; z: number } {
  if (ball.y > 4 || ball.vy > 20) {
    const landing = predictBallLandingXZ(ball);
    return {
      x: Math.max(
        world.fieldLeft + 18,
        Math.min(world.fieldRight - 18, landing.x)
      ),
      z: Math.max(
        world.fieldTop + 18,
        Math.min(world.fieldBottom - 18, landing.z)
      ),
    };
  }
  const leadTime = 0.24;
  return {
    x: Math.max(
      world.fieldLeft + 18,
      Math.min(world.fieldRight - 18, ball.x + ball.vx * leadTime)
    ),
    z: Math.max(
      world.fieldTop + 18,
      Math.min(world.fieldBottom - 18, ball.z + ball.vz * leadTime)
    ),
  };
}

export function createParticlePool(): Particle[] {
  const pool: Particle[] = [];
  for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
    pool.push({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      size: 3,
      color: '#10B981',
      alpha: 1,
      life: 0,
      maxLife: 0.4,
      shape: 'circle',
    });
  }
  return pool;
}

export function spawnParticles(
  world: WorldState,
  x: number,
  y: number,
  z: number,
  count: number,
  options: {
    color: string;
    speedMin: number;
    speedMax: number;
    dirX?: number;
    dirZ?: number;
    spread?: number;
    sizeMin?: number;
    sizeMax?: number;
    lifeMin?: number;
    lifeMax?: number;
    vyMin?: number;
    vyMax?: number;
    shape?: 'circle' | 'blade' | 'spark';
  }
): void {
  const baseAngle =
    options.dirX !== undefined && options.dirZ !== undefined
      ? Math.atan2(options.dirZ, options.dirX)
      : 0;
  const spread = options.spread ?? Math.PI * 2;

  for (let i = 0; i < count; i++) {
    const p = world.particles[world.particleCursor];
    world.particleCursor = (world.particleCursor + 1) % PARTICLE_POOL_SIZE;

    const angle =
      options.dirX !== undefined
        ? baseAngle + (Math.random() - 0.5) * spread
        : Math.random() * Math.PI * 2;
    const speed =
      options.speedMin + Math.random() * (options.speedMax - options.speedMin);

    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = Math.cos(angle) * speed;
    p.vz = Math.sin(angle) * speed;
    const vyMin = options.vyMin ?? 45;
    const vyMax = options.vyMax ?? 140;
    p.vy = vyMin + Math.random() * (vyMax - vyMin);
    p.size =
      (options.sizeMin ?? 2.5) +
      Math.random() * ((options.sizeMax ?? 5.5) - (options.sizeMin ?? 2.5));
    p.color = options.color;
    p.alpha = 1;
    p.life = 0;
    p.maxLife =
      (options.lifeMin ?? 0.22) +
      Math.random() * ((options.lifeMax ?? 0.48) - (options.lifeMin ?? 0.22));
    p.shape = options.shape ?? 'circle';
  }
}

export function createInitialPlayers(
  teamSize: 5 | 9 | 11 = GAME_CONFIG.teamSize
): PlayerEntity[] {
  // Full-Scale 2.0x FIFA Pitch Ground Plane:
  // X in [140..2260], Z in [110..1330], center at (x=1200, y=0, z=720)
  // Structured 9v9 / 11v11 tactical formation (back line, midfield trio, front three)
  const homeConfigs: Array<{
    id: string;
    number: number;
    name: string;
    role: PlayerEntity['role'];
    archetype: PlayerEntity['archetype'];
    homeX: number;
    homeZ: number;
    baseSpeed: number;
  }> = [
    {
      id: 'home-gk',
      number: 1,
      name: 'V. Becker',
      role: 'GK',
      archetype: 'sweeper_keeper',
      homeX: 224,
      homeZ: 720,
      baseSpeed: 138,
    },
    {
      id: 'home-def',
      number: 4,
      name: 'R. Dias',
      role: 'DEF',
      archetype: 'pressing_stopper',
      homeX: 570,
      homeZ: 720,
      baseSpeed: 162,
    },
    {
      id: 'home-mid',
      number: 8,
      name: 'L. Modric',
      role: 'MID',
      archetype: 'playmaker_orbit',
      homeX: 930,
      homeZ: 450,
      baseSpeed: 170,
    },
    {
      id: 'home-wng',
      number: 7,
      name: 'B. Saka',
      role: 'WNG',
      archetype: 'rapid_winger',
      homeX: 970,
      homeZ: 1000,
      baseSpeed: 182,
    },
    {
      id: 'home-str',
      number: 9,
      name: 'E. Haaland',
      role: 'STR',
      archetype: 'clinical_striker',
      homeX: 1130,
      homeZ: 720,
      baseSpeed: 176,
    },
  ];

  const awayConfigs: Array<{
    id: string;
    number: number;
    name: string;
    role: PlayerEntity['role'];
    archetype: PlayerEntity['archetype'];
    homeX: number;
    homeZ: number;
    baseSpeed: number;
  }> = [
    {
      id: 'away-gk',
      number: 1,
      name: 'M. Maignan',
      role: 'GK',
      archetype: 'sweeper_keeper',
      homeX: 2176,
      homeZ: 720,
      baseSpeed: 138,
    },
    {
      id: 'away-def',
      number: 5,
      name: 'W. Saliba',
      role: 'DEF',
      archetype: 'pressing_stopper',
      homeX: 1830,
      homeZ: 720,
      baseSpeed: 160,
    },
    {
      id: 'away-mid',
      number: 10,
      name: 'J. Musiala',
      role: 'MID',
      archetype: 'playmaker_orbit',
      homeX: 1470,
      homeZ: 990,
      baseSpeed: 168,
    },
    {
      id: 'away-wng',
      number: 11,
      name: 'Vini Jr',
      role: 'WNG',
      archetype: 'rapid_winger',
      homeX: 1430,
      homeZ: 440,
      baseSpeed: 178,
    },
    {
      id: 'away-str',
      number: 9,
      name: 'K. Mbappe',
      role: 'STR',
      archetype: 'clinical_striker',
      homeX: 1290,
      homeZ: 720,
      baseSpeed: 174,
    },
  ];

  if (teamSize >= 9) {
    homeConfigs.push(
      {
        id: 'home-lb',
        number: 3,
        name: 'A. Davies',
        role: 'DEF',
        archetype: 'pressing_stopper',
        homeX: 590,
        homeZ: 340,
        baseSpeed: 170,
      },
      {
        id: 'home-rb',
        number: 2,
        name: 'A. Hakimi',
        role: 'DEF',
        archetype: 'pressing_stopper',
        homeX: 590,
        homeZ: 1100,
        baseSpeed: 172,
      },
      {
        id: 'home-cm',
        number: 6,
        name: 'Rodri',
        role: 'MID',
        archetype: 'playmaker_orbit',
        homeX: 810,
        homeZ: 720,
        baseSpeed: 164,
      },
      {
        id: 'home-lw',
        number: 11,
        name: 'P. Foden',
        role: 'WNG',
        archetype: 'rapid_winger',
        homeX: 1020,
        homeZ: 310,
        baseSpeed: 178,
      }
    );

    awayConfigs.push(
      {
        id: 'away-lb',
        number: 3,
        name: 'T. Hernandez',
        role: 'DEF',
        archetype: 'pressing_stopper',
        homeX: 1810,
        homeZ: 1100,
        baseSpeed: 168,
      },
      {
        id: 'away-rb',
        number: 2,
        name: 'D. Carvajal',
        role: 'DEF',
        archetype: 'pressing_stopper',
        homeX: 1810,
        homeZ: 340,
        baseSpeed: 164,
      },
      {
        id: 'away-cm',
        number: 6,
        name: 'J. Bellingham',
        role: 'MID',
        archetype: 'playmaker_orbit',
        homeX: 1590,
        homeZ: 720,
        baseSpeed: 168,
      },
      {
        id: 'away-lw',
        number: 7,
        name: 'R. Leao',
        role: 'WNG',
        archetype: 'rapid_winger',
        homeX: 1380,
        homeZ: 1130,
        baseSpeed: 176,
      }
    );
  }

  if (teamSize === 11) {
    homeConfigs.push(
      {
        id: 'home-cb2',
        number: 5,
        name: 'J. Stones',
        role: 'DEF',
        archetype: 'pressing_stopper',
        homeX: 560,
        homeZ: 530,
        baseSpeed: 160,
      },
      {
        id: 'home-cam',
        number: 10,
        name: 'K. De Bruyne',
        role: 'MID',
        archetype: 'playmaker_orbit',
        homeX: 960,
        homeZ: 720,
        baseSpeed: 168,
      }
    );
    awayConfigs.push(
      {
        id: 'away-cb2',
        number: 4,
        name: 'V. van Dijk',
        role: 'DEF',
        archetype: 'pressing_stopper',
        homeX: 1840,
        homeZ: 910,
        baseSpeed: 160,
      },
      {
        id: 'away-cam',
        number: 8,
        name: 'F. Valverde',
        role: 'MID',
        archetype: 'playmaker_orbit',
        homeX: 1440,
        homeZ: 720,
        baseSpeed: 170,
      }
    );
  }

  const makePlayer = (
    cfg: (typeof homeConfigs)[0],
    team: TeamId
  ): PlayerEntity => ({
    id: cfg.id,
    team,
    number: cfg.number,
    name: cfg.name,
    role: cfg.role,
    archetype: cfg.archetype,
    x: cfg.homeX,
    y: 0,
    z: cfg.homeZ,
    vx: 0,
    vy: 0,
    vz: 0,
    facingX: team === 'home' ? 1 : -1,
    facingZ: 0,
    headLookX: team === 'home' ? 1 : -1,
    headLookZ: 0,
    homeX: cfg.homeX,
    homeZ: cfg.homeZ,
    baseSpeed: cfg.baseSpeed,
    stamina: 100,
    ghostStamina: 100,
    isSprinting: false,
    gaitPhase: 0,
    kickSwingTimer: 0,
    scaleX: 1,
    scaleY: 1,
    hitFlashTimer: 0,
    tackleState: 'none',
    tackleTimer: 0,
    tackleDirX: team === 'home' ? 1 : -1,
    tackleDirZ: 0,
    tackleResolved: false,
    telegraphType: 'none',
    telegraphTimer: 0,
    telegraphMax: 0.35,
    telegraphTargetX: 0,
    telegraphTargetZ: 0,
    stunTimer: 0,
    emotionState: 'none',
    emotionTimer: 0,
    goalsScored: 0,
    foulsCommitted: 0,
    yellowCards: 0,
    redCard: false,
    sentOff: false,
  });

  return [
    ...homeConfigs.map((c) => makePlayer(c, 'home')),
    ...awayConfigs.map((c) => makePlayer(c, 'away')),
  ];
}

export function createInitialReferee(): RefereeEntity {
  return {
    x: 1200,
    y: 0,
    z: 540,
    vx: 0,
    vz: 0,
    facingX: 0,
    facingZ: 1,
    gaitPhase: 0,
    actionState: 'follow',
    actionTimer: 0,
    cardShown: 'none',
    targetOffenderId: null,
    pointDirX: 1,
    pointDirZ: 0,
  };
}

export function createInitialWorld(options?: {
  homeKit?: KitColors;
  awayKit?: KitColors;
  difficulty?: WorldState['difficulty'];
  matchDurationSeconds?: number;
  cameraMode?: CameraMode;
  weather?: WeatherPreset;
  ballPreset?: MatchBallPreset;
  teamSize?: 5 | 9 | 11;
}): WorldState {
  const players = createInitialPlayers(
    options?.teamSize ?? GAME_CONFIG.teamSize
  );
  // Give kickoff possession to home striker (#9) on an open path at center circle
  const striker = players.find((p) => p.id === 'home-str')!;
  striker.x = 1176;
  striker.y = 0;
  striker.z = 720;

  const ball: BallEntity = {
    x: 1200,
    y: 0,
    z: 720,
    vx: 0,
    vy: 0,
    vz: 0,
    spin: 0,
    rollX: 0,
    rollZ: 0,
    ownerId: 'home-str',
    lastTouchTeam: 'home',
    lastTouchPlayerName: striker.name,
    lastTouchPlayerId: striker.id,
    trail: [],
  };

  const initialCommentary: CommentaryEntry = {
    id: 1,
    minuteText: "1'",
    text: 'Kickoff at the championship arena! Both squads are underway.',
    category: 'general',
    accentColor: '#34D399',
    timer: 5.5,
  };

  return {
    pitchWidth: 2400,
    pitchDepth: 1440,
    fieldLeft: 140,
    fieldRight: 2260,
    fieldTop: 110,
    fieldBottom: 1330,
    goalTop: 620,
    goalBottom: 820,
    goalDepth: 56,
    goalHeight: 60,
    players,
    referee: createInitialReferee(),
    ball,
    activePlayerId: 'home-str',
    nextSwitchTargetId: 'home-mid',
    targetedTeammateId: 'home-mid',
    passTargetId: null,
    passAssistTimer: 0,
    mentality: 'balanced',
    cameraMode: options?.cameraMode ?? 'broadcast',
    weather: options?.weather ?? 'night',
    ballPreset: options?.ballPreset ?? 'classic',
    matchPhase: 'LIVE_PLAY',
    half: 1,
    sidesSwapped: false,
    isChargingShot: false,
    shotCharge: 0,
    shotBufferTimer: 0,
    passBufferTimer: 0,
    throughBufferTimer: 0,
    tackleBufferTimer: 0,
    matchDurationSeconds:
      options?.matchDurationSeconds ?? GAME_CONFIG.defaultMatchDurationSeconds,
    elapsedSeconds: 0,
    stoppageSeconds: 2,
    kickoffGraceTimer: 2.0,
    possessionShieldTimer: 0.6,
    possessionLockTimer: 0,
    hitstopTimer: 0,
    cameraTrauma: 0,
    cameraX: 1200,
    cameraZ: 720,
    cameraZoomBoost: 0,
    netRippleLeft: 0,
    netRippleRight: 0,
    netImpactLeftY: 26,
    netImpactLeftZ: 720,
    netImpactRightY: 26,
    netImpactRightZ: 720,
    celebration: {
      active: false,
      timer: 0,
      promptTimer: 0,
      choiceMade: false,
      freeSprintActive: false,
      scoringTeam: 'home',
      scorerId: 'home-str',
      scorerName: '',
      scorerNumber: 9,
      shotSpeedKph: 0,
      style: 'celebrate_knee_slide',
    },
    replayBuffer: [],
    goalReplay: {
      active: false,
      frames: [],
      playhead: 0,
      playbackRate: 0.5,
      cameraAngle: 'behind_net',
      scoringTeam: 'home',
      scorerName: '',
      scorerNumber: 9,
      shotSpeedKph: 0,
      targetGoalX: 2260,
      minuteText: "1'",
    },
    varCheck: {
      active: false,
      timer: 0,
      duration: 3.0,
      checkType: 'tight_offside',
      decision: 'goal_awarded',
      decisionRevealed: false,
      incidentX: 1200,
      incidentZ: 720,
      defenderLineX: 1850,
      attackerLineX: 1858,
      subjectPlayerId: 'home-str',
      subjectPlayerName: 'E. Haaland',
      subjectTeam: 'home',
      pendingGoalSpeedKph: 108,
    },
    varCheckCount: 0,
    cardCutscene: {
      active: false,
      timer: 0,
      cardType: 'yellow',
      offenderId: '',
      offenderName: '',
      offenderNumber: 0,
      offenderTeam: 'away',
      victimId: '',
      reason: '',
      foulX: 1200,
      foulZ: 720,
      isPenalty: false,
      awardedTeam: 'home',
    },
    setPiece: {
      active: false,
      type: 'free_kick',
      team: 'home',
      takerId: 'home-str',
      x: 1200,
      z: 720,
      timer: 0,
      aimDirX: 1,
      aimDirZ: 0,
    },
    crowdEmotion: 'CALM',
    crowdEmotionTimer: 0,
    ledBannerMode: 'DEFAULT',
    ledBannerTimer: 0,
    broadcastPopup: null,
    popupSeq: 0,
    commentaryLog: [initialCommentary],
    latestCommentary: initialCommentary,
    commentarySeq: 1,
    outBannerText: null,
    outBannerTimer: 0,
    stats: {
      homeScore: 0,
      awayScore: 0,
      homeShots: 0,
      awayShots: 0,
      homeShotsOnTarget: 0,
      awayShotsOnTarget: 0,
      homePassesCompleted: 0,
      homePassesAttempted: 0,
      awayPassesCompleted: 0,
      awayPassesAttempted: 0,
      homeTacklesWon: 0,
      awayTacklesWon: 0,
      homePossessionFrames: 1,
      awayPossessionFrames: 1,
      bestGoalMargin: 0,
      homeFouls: 0,
      awayFouls: 0,
      homeYellowCards: 0,
      awayYellowCards: 0,
      homeRedCards: 0,
      awayRedCards: 0,
    },
    particles: createParticlePool(),
    particleCursor: 0,
    difficulty: options?.difficulty ?? 'pro',
    homeKit: options?.homeKit ?? KIT_PRESETS[0],
    awayKit:
      options?.awayKit ??
      pickHighContrastOpponentKit(options?.homeKit ?? KIT_PRESETS[0]),
  };
}

export function getMatchMinuteNumber(world: WorldState): number {
  const ratio = Math.min(
    1,
    Math.max(0, world.elapsedSeconds / Math.max(1, world.matchDurationSeconds))
  );
  return Math.max(1, Math.min(90, Math.ceil(ratio * 90)));
}

export function pushCommentary(
  world: WorldState,
  text: string,
  category: CommentaryCategory = 'general',
  events?: SimulationEvents
): CommentaryEntry {
  world.commentarySeq += 1;
  const matchMinute = getMatchMinuteNumber(world);
  const accentMap: Record<CommentaryCategory, string> = {
    general: '#38BDF8',
    goal: '#34D399',
    hat_trick: '#FBBF24',
    woodwork: '#F59E0B',
    last_minute_winner: '#F43F5E',
    red_card: '#EF4444',
    yellow_card: '#FACC15',
    var_check: '#A855F7',
    save: '#38BDF8',
  };
  const entry: CommentaryEntry = {
    id: world.commentarySeq,
    minuteText: `${matchMinute}'`,
    text,
    category,
    accentColor: accentMap[category],
    timer: 6.5,
  };
  world.latestCommentary = entry;
  world.commentaryLog.push(entry);
  if (world.commentaryLog.length > 8) {
    world.commentaryLog.shift();
  }
  events?.onCommentary?.(text, category);
  return entry;
}

/**
 * Records a lightweight snapshot of ball, player, referee, and net transforms
 * into a 4.5-second ring buffer (270 frames at 60Hz) for Multi-Angle Goal Replays.
 */
export function recordReplayFrame(world: WorldState): void {
  const frame: ReplayFrame = {
    ballX: world.ball.x,
    ballY: world.ball.y,
    ballZ: world.ball.z,
    ballVx: world.ball.vx,
    ballVy: world.ball.vy,
    ballVz: world.ball.vz,
    ballRollX: world.ball.rollX,
    ballRollZ: world.ball.rollZ,
    ballOwnerId: world.ball.ownerId,
    netRippleLeft: world.netRippleLeft,
    netRippleRight: world.netRippleRight,
    netImpactLeftY: world.netImpactLeftY,
    netImpactLeftZ: world.netImpactLeftZ,
    netImpactRightY: world.netImpactRightY,
    netImpactRightZ: world.netImpactRightZ,
    players: world.players.map((p) => ({
      id: p.id,
      x: p.x,
      y: p.y,
      z: p.z,
      vx: p.vx,
      vz: p.vz,
      facingX: p.facingX,
      facingZ: p.facingZ,
      gaitPhase: p.gaitPhase,
      kickSwingTimer: p.kickSwingTimer,
      tackleState: p.tackleState,
      emotionState: p.emotionState,
      telegraphType: p.telegraphType,
      telegraphTargetZ: p.telegraphTargetZ,
    })),
    refX: world.referee.x,
    refY: world.referee.y,
    refZ: world.referee.z,
    refFacingX: world.referee.facingX,
    refFacingZ: world.referee.facingZ,
    refGaitPhase: world.referee.gaitPhase,
  };

  world.replayBuffer.push(frame);
  if (world.replayBuffer.length > REPLAY_BUFFER_CAPACITY) {
    world.replayBuffer.shift();
  }
}

/**
 * Starts a 0.5x slow-motion Multi-Angle Goal Replay from the recorded 4.5s ring buffer.
 */
export function startGoalReplay(
  world: WorldState,
  initialAngle: ReplayCameraAngle = 'touchline'
): boolean {
  if (world.replayBuffer.length < 4) {
    return false;
  }
  const frames = world.replayBuffer.slice(-REPLAY_BUFFER_CAPACITY);
  const scoringTeam = world.celebration.scoringTeam;
  const targetGoalX = getTeamOppGoalX(world, scoringTeam);

  world.celebration.active = false;
  world.goalReplay = {
    active: true,
    frames,
    playhead: 0,
    playbackRate: 0.5, // 0.5x slow motion
    cameraAngle: initialAngle,
    scoringTeam,
    scorerName: world.celebration.scorerName || 'Striker',
    scorerNumber: world.celebration.scorerNumber || 9,
    shotSpeedKph: world.celebration.shotSpeedKph || 98,
    targetGoalX,
    minuteText: `${getMatchMinuteNumber(world)}'`,
  };
  world.matchPhase = 'GOAL_REPLAY';
  return true;
}

export function toggleReplayCameraAngle(world: WorldState): ReplayCameraAngle {
  world.goalReplay.cameraAngle =
    world.goalReplay.cameraAngle === 'behind_net' ? 'touchline' : 'behind_net';
  return world.goalReplay.cameraAngle;
}

export function skipGoalReplay(
  world: WorldState,
  events?: SimulationEvents
): void {
  const scoringTeam = world.goalReplay.scoringTeam;
  world.goalReplay.active = false;
  world.goalReplay.frames = [];
  world.replayBuffer = [];
  const kickoffTeam: TeamId = scoringTeam === 'home' ? 'away' : 'home';
  resetKickoffPositions(world, kickoffTeam);
  events?.onWhistle?.();
}

export type GoalCelebrationChoice = 'knee_slide' | 'fist_pump' | 'shush';

/**
 * Locks in an interactive goal celebration style during the 2-second post-goal prompt
 * ([1] Knee Slide · [2] Jump & Fist Pump · [3] Shush Crowd).
 */
export function selectGoalCelebrationStyle(
  world: WorldState,
  choice: GoalCelebrationChoice
): boolean {
  if (!world.celebration.active || world.celebration.scoringTeam !== 'home') {
    return false;
  }

  const styleMap: Record<
    GoalCelebrationChoice,
    WorldState['celebration']['style']
  > = {
    knee_slide: 'celebrate_knee_slide',
    fist_pump: 'celebrate_fist_pump',
    shush: 'celebrate_shush',
  };

  const nextStyle = styleMap[choice];
  world.celebration.style = nextStyle;
  world.celebration.choiceMade = true;
  world.celebration.promptTimer = 0;
  world.celebration.freeSprintActive = false;
  world.celebration.timer = Math.max(world.celebration.timer, 1.9);

  const scorer = world.players.find(
    (p) => p.id === world.celebration.scorerId
  );
  if (scorer) {
    scorer.emotionState = nextStyle;
    scorer.emotionTimer = Math.max(scorer.emotionTimer, world.celebration.timer);

    if (nextStyle === 'celebrate_knee_slide') {
      // Carry current sprint direction into a dramatic turf knee slide, steered away from boundaries if close
      const curSpd = Math.hypot(scorer.vx, scorer.vz);
      let rawX = curSpd > 30 ? scorer.vx / curSpd : scorer.facingX;
      let rawZ = curSpd > 30 ? scorer.vz / curSpd : scorer.facingZ;
      if (scorer.x > world.fieldRight - 140 && rawX > 0) rawX = -0.45;
      if (scorer.x < world.fieldLeft + 140 && rawX < 0) rawX = 0.45;
      if (scorer.z < world.fieldTop + 130 && rawZ < 0) rawZ = 0.65;
      if (scorer.z > world.fieldBottom - 130 && rawZ > 0) rawZ = -0.65;
      const dir = normalizeXZ(rawX, rawZ);
      scorer.facingX = dir.x;
      scorer.facingZ = dir.z;
      scorer.vx = dir.x * 245;
      scorer.vz = dir.z * 245;
    } else if (nextStyle === 'celebrate_shush') {
      // Slow stride facing the nearest touchline stand
      const standDir = normalizeXZ(0, scorer.z < 720 ? -1 : 1);
      scorer.facingX = standDir.x;
      scorer.facingZ = standDir.z;
      scorer.vx = standDir.x * 65;
      scorer.vz = standDir.z * 65;
    } else {
      // Jump & Fist Pump: plant firmly for celebratory leaps
      scorer.vx *= 0.2;
      scorer.vz *= 0.2;
    }
  }

  return true;
}

export function applyReplayFrameToWorld(
  world: WorldState,
  f0: ReplayFrame,
  f1: ReplayFrame,
  alpha: number
): void {
  const t = Math.max(0, Math.min(1, alpha));
  world.ball.x = f0.ballX + (f1.ballX - f0.ballX) * t;
  world.ball.y = f0.ballY + (f1.ballY - f0.ballY) * t;
  world.ball.z = f0.ballZ + (f1.ballZ - f0.ballZ) * t;
  world.ball.vx = f1.ballVx;
  world.ball.vy = f1.ballVy;
  world.ball.vz = f1.ballVz;
  world.ball.rollX = f0.ballRollX + (f1.ballRollX - f0.ballRollX) * t;
  world.ball.rollZ = f0.ballRollZ + (f1.ballRollZ - f0.ballRollZ) * t;
  world.ball.ownerId = f1.ballOwnerId;

  world.netRippleLeft =
    f0.netRippleLeft + (f1.netRippleLeft - f0.netRippleLeft) * t;
  world.netRippleRight =
    f0.netRippleRight + (f1.netRippleRight - f0.netRippleRight) * t;
  world.netImpactLeftY = f1.netImpactLeftY;
  world.netImpactLeftZ = f1.netImpactLeftZ;
  world.netImpactRightY = f1.netImpactRightY;
  world.netImpactRightZ = f1.netImpactRightZ;

  for (let i = 0; i < f0.players.length; i++) {
    const p0 = f0.players[i];
    const p1 = f1.players[i] ?? p0;
    const liveP = world.players.find((pl) => pl.id === p0.id);
    if (!liveP) continue;
    liveP.x = p0.x + (p1.x - p0.x) * t;
    liveP.y = p0.y + (p1.y - p0.y) * t;
    liveP.z = p0.z + (p1.z - p0.z) * t;
    liveP.vx = p1.vx;
    liveP.vz = p1.vz;
    liveP.facingX = p1.facingX;
    liveP.facingZ = p1.facingZ;
    liveP.gaitPhase = p0.gaitPhase + (p1.gaitPhase - p0.gaitPhase) * t;
    liveP.kickSwingTimer = p1.kickSwingTimer;
    liveP.tackleState = p1.tackleState;
    liveP.emotionState = p1.emotionState;
    liveP.telegraphType = p1.telegraphType;
    liveP.telegraphTargetZ = p1.telegraphTargetZ;
  }

  world.referee.x = f0.refX + (f1.refX - f0.refX) * t;
  world.referee.y = f0.refY + (f1.refY - f0.refY) * t;
  world.referee.z = f0.refZ + (f1.refZ - f0.refZ) * t;
  world.referee.facingX = f1.refFacingX;
  world.referee.facingZ = f1.refFacingZ;
  world.referee.gaitPhase = f1.refGaitPhase;
}

/**
 * Triggers a 3.0-second VAR Check Cutaway on tight offside goal calls or borderline penalty-box tackles.
 */
export function triggerVarCheck(
  world: WorldState,
  options: {
    checkType: 'tight_offside' | 'borderline_penalty';
    decision: 'goal_awarded' | 'no_goal_offside' | 'penalty_awarded' | 'play_on';
    incidentX: number;
    incidentZ: number;
    defenderLineX?: number;
    attackerLineX?: number;
    subjectPlayerId: string;
    subjectPlayerName: string;
    subjectTeam: TeamId;
    pendingGoalSpeedKph?: number;
  },
  events?: SimulationEvents
): void {
  world.varCheckCount += 1;
  world.varCheck = {
    active: true,
    timer: 3.0,
    duration: 3.0,
    checkType: options.checkType,
    decision: options.decision,
    decisionRevealed: false,
    incidentX: options.incidentX,
    incidentZ: options.incidentZ,
    defenderLineX: options.defenderLineX ?? options.incidentX - 18,
    attackerLineX: options.attackerLineX ?? options.incidentX - 10,
    subjectPlayerId: options.subjectPlayerId,
    subjectPlayerName: options.subjectPlayerName,
    subjectTeam: options.subjectTeam,
    pendingGoalSpeedKph: options.pendingGoalSpeedKph ?? 102,
  };
  world.matchPhase = 'VAR_CHECK';
  world.ledBannerMode = 'VAR_CHECK';
  world.ledBannerTimer = 3.5;
  world.crowdEmotion = 'TENSE';
  world.crowdEmotionTimer = 3.5;

  world.referee.actionState = 'whistle_arm';
  world.referee.actionTimer = 3.0;

  pushBroadcastPopup(world, {
    type: 'var_check',
    title: 'VAR CHECK IN PROGRESS',
    subtitle:
      options.checkType === 'tight_offside'
        ? 'CHECKING: POSSIBLE OFFSIDE ON GOAL'
        : 'CHECKING: PENALTY BOX CHALLENGE',
    detail: `Reviewing incident involving ${options.subjectPlayerName}...`,
    team: options.subjectTeam,
    timer: 3.0,
  });

  pushCommentary(
    world,
    options.checkType === 'tight_offside'
      ? `VAR CHECK! A hush falls over the stadium as officials draw the virtual offside lines on ${options.subjectPlayerName}...`
      : `VAR CHECK! The referee holds a finger to the earpiece—checking a borderline penalty-box tackle!`,
    'var_check',
    events
  );
  events?.onVarCheckStart?.();
}

function pushBroadcastPopup(
  world: WorldState,
  popup: Omit<NonNullable<WorldState['broadcastPopup']>, 'id' | 'minuteText'>
): void {
  world.popupSeq += 1;
  const matchMinute = getMatchMinuteNumber(world);
  world.broadcastPopup = {
    ...popup,
    id: world.popupSeq,
    minuteText: `${matchMinute}'`,
  };
}

export function resetKickoffPositions(
  world: WorldState,
  kickoffTeam: TeamId
): void {
  const fresh = createInitialPlayers();
  for (const p of world.players) {
    if (p.sentOff) {
      // Sent-off players remain off the pitch in the tunnel area
      p.x = 1200;
      p.y = 0;
      p.z = world.fieldTop - 85;
      p.vx = 0;
      p.vz = 0;
      continue;
    }
    const template = fresh.find((f) => f.id === p.id);
    if (template) {
      const mirroredHomeX = world.sidesSwapped
        ? 2400 - template.homeX
        : template.homeX;
      p.homeX = mirroredHomeX;
      p.homeZ = template.homeZ;
      p.x = mirroredHomeX;
      p.y = 0;
      p.z = template.homeZ;
      p.vx = 0;
      p.vy = 0;
      p.vz = 0;
      p.facingX = getTeamAttackDir(world, p.team);
      p.facingZ = 0;
      p.tackleState = 'none';
      p.tackleTimer = 0;
      p.tackleResolved = false;
      p.telegraphType = 'none';
      p.telegraphTimer = 0;
      p.stunTimer = 0;
      p.kickSwingTimer = 0;
      p.emotionState = 'none';
      p.emotionTimer = 0;
      p.scaleX = 1;
      p.scaleY = 1;
    }
  }

  const eligibleTakers = world.players.filter(
    (p) => p.team === kickoffTeam && !p.sentOff && p.role !== 'GK'
  );
  const preferredId = kickoffTeam === 'home' ? 'home-str' : 'away-str';
  const taker =
    eligibleTakers.find((p) => p.id === preferredId) ??
    eligibleTakers[0] ??
    world.players.find((p) => p.team === kickoffTeam && !p.sentOff)!;

  const kickoffAttackDir = getTeamAttackDir(world, kickoffTeam);
  taker.x = 1200 - kickoffAttackDir * 26;
  taker.z = 720;

  // Keep opponent players outside center circle (radius 145)
  const oppTeam: TeamId = kickoffTeam === 'home' ? 'away' : 'home';
  const oppPlayers = world.players.filter(
    (p) => p.team === oppTeam && !p.sentOff && p.role !== 'GK'
  );
  for (const opp of oppPlayers) {
    if (Math.hypot(opp.x - 1200, opp.z - 720) < 160) {
      opp.x = 1200 + kickoffAttackDir * 170;
    }
  }

  world.referee.x = 1200;
  world.referee.z = 540;
  world.referee.vx = 0;
  world.referee.vz = 0;
  world.referee.actionState = 'follow';
  world.referee.cardShown = 'none';

  world.ball.x = 1200;
  world.ball.y = 0;
  world.ball.z = 720;
  world.ball.vx = 0;
  world.ball.vy = 0;
  world.ball.vz = 0;
  world.ball.spin = 0;
  world.ball.ownerId = taker.id;
  world.ball.lastTouchTeam = kickoffTeam;
  world.ball.lastTouchPlayerName = taker.name;
  world.ball.lastTouchPlayerId = taker.id;
  world.ball.trail = [];

  const homeActive =
    world.players.find((p) => p.id === 'home-str' && !p.sentOff) ??
    world.players.find(
      (p) => p.team === 'home' && !p.sentOff && p.role !== 'GK'
    ) ??
    world.players.find((p) => p.team === 'home')!;
  world.activePlayerId = homeActive.id;
  world.passTargetId = null;
  world.passAssistTimer = 0;
  world.cameraX = 1200;
  world.cameraZ = 720;

  world.isChargingShot = false;
  world.shotCharge = 0;
  world.kickoffGraceTimer = 1.8;
  world.possessionShieldTimer = 0.45;
  world.possessionLockTimer = POSSESSION_LOCK_COOLDOWN;
  world.setPiece.active = false;
  world.matchPhase = 'LIVE_PLAY';
}

/**
 * Transitions the match from HALF_TIME into the 2nd half (45:00 -> 90:00):
 * swaps team sides and attacking directions, mirrors formation home anchors,
 * and awards 2nd-half kickoff to the away team.
 */
export function startSecondHalf(
  world: WorldState,
  events?: SimulationEvents
): void {
  world.half = 2;
  world.sidesSwapped = true;
  world.elapsedSeconds = world.matchDurationSeconds * 0.5;
  world.celebration.active = false;
  world.cardCutscene.active = false;
  world.setPiece.active = false;
  resetKickoffPositions(world, 'away');
  world.matchPhase = 'LIVE_PLAY';
  world.outBannerText = '2ND HALF KICKOFF';
  world.outBannerTimer = 1.8;
  events?.onWhistle?.();
}

// Evaluate how heavily opponents occlude a pass lane from (fromX, fromZ) to (toX, toZ)
// Returns { blockage: 0..1, receiverSpace: distance to nearest opponent around target }
function evaluatePassLaneSafety(
  world: WorldState,
  team: TeamId,
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number
): { blockage: number; receiverSpace: number } {
  const segX = toX - fromX;
  const segZ = toZ - fromZ;
  const segLenSq = segX * segX + segZ * segZ;
  if (segLenSq < 1) return { blockage: 0, receiverSpace: 300 };

  let maxBlockage = 0;
  let minReceiverSpace = 400;

  for (const opp of world.players) {
    if (opp.team === team || opp.sentOff || opp.stunTimer > 0) continue;

    const dTarget = distanceXZ(opp.x, opp.z, toX, toZ);
    if (dTarget < minReceiverSpace) minReceiverSpace = dTarget;

    const projT =
      ((opp.x - fromX) * segX + (opp.z - fromZ) * segZ) / segLenSq;
    if (projT <= 0.08 || projT >= 0.96) continue;

    const closestX = fromX + segX * projT;
    const closestZ = fromZ + segZ * projT;
    const perpDist = distanceXZ(opp.x, opp.z, closestX, closestZ);
    // Defenders within ~58 units of the pass corridor can step in and intercept
    const corridorRadius = 38 + projT * 26;
    if (perpDist < corridorRadius) {
      const threat = 1 - perpDist / corridorRadius;
      if (threat > maxBlockage) maxBlockage = threat;
    }
  }

  return { blockage: maxBlockage, receiverSpace: minReceiverSpace };
}

// Find best teammate to pass to on the 3D ground plane (X, Z) with passing-lane & openness awareness
export function findBestPassTarget(
  world: WorldState,
  carrier: PlayerEntity,
  aimDirX: number,
  aimDirZ: number
): PlayerEntity | null {
  const teammates = world.players.filter(
    (p) => p.team === carrier.team && p.id !== carrier.id && !p.sentOff
  );
  if (teammates.length === 0) return null;

  const normAim = normalizeXZ(aimDirX, aimDirZ);
  const attackDir = getTeamAttackDir(world, carrier.team);
  let bestPlayer: PlayerEntity | null = null;
  let bestScore = -Infinity;

  for (const mate of teammates) {
    const dx = mate.x - carrier.x;
    const dz = mate.z - carrier.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 30 || dist > 1420) continue;

    const dirX = dx / dist;
    const dirZ = dz / dist;
    const alignment = dirX * normAim.x + dirZ * normAim.z; // -1 to 1

    const distScore = 1 - Math.abs(dist - 360) / 980;
    const forwardBonus = ((mate.x - carrier.x) * attackDir) / 960;
    const lane = evaluatePassLaneSafety(
      world,
      carrier.team,
      carrier.x,
      carrier.z,
      mate.x,
      mate.z
    );
    const spaceBonus = Math.min(1, lane.receiverSpace / 210) * 0.58;
    const gkPenalty = mate.role === 'GK' && alignment < 0.78 ? -1.45 : 0;

    const score =
      alignment * 2.85 +
      distScore * 0.85 +
      forwardBonus * 0.4 +
      spaceBonus -
      lane.blockage * 1.35 +
      gkPenalty;

    if (score > bestScore) {
      bestScore = score;
      bestPlayer = mate;
    }
  }

  return bestPlayer ?? teammates[0];
}

// Execute a crisp friction-compensated ground pass or lofted 3D chip/through-ball to target teammate
export function executePass(
  world: WorldState,
  passer: PlayerEntity,
  aimDirX: number,
  aimDirZ: number,
  isLoftedThroughBall = false,
  events?: SimulationEvents
): PlayerEntity | null {
  const wasThrowIn =
    world.matchPhase === 'THROW_IN' ||
    (world.setPiece.active && world.setPiece.type === 'throw_in');
  const target = findBestPassTarget(world, passer, aimDirX, aimDirZ);
  world.ball.ownerId = null;
  world.ball.lastTouchTeam = passer.team;
  world.ball.lastTouchPlayerName = passer.name;
  world.ball.lastTouchPlayerId = passer.id;
  world.kickoffGraceTimer = 0;
  world.setPiece.active = false;
  world.matchPhase = 'LIVE_PLAY';
  world.possessionLockTimer = POSSESSION_LOCK_COOLDOWN;

  if (passer.team === 'home') {
    world.stats.homePassesAttempted += 1;
  } else {
    world.stats.awayPassesAttempted += 1;
  }

  const normAim = normalizeXZ(aimDirX, aimDirZ);
  const attackDir = getTeamAttackDir(world, passer.team);
  let destX = passer.x + (normAim.x || attackDir) * 440;
  let destZ = passer.z + normAim.z * 440;

  if (target) {
    const rawDist = distanceXZ(passer.x, passer.z, target.x, target.z);
    if (isLoftedThroughBall) {
      const leadDir = normalizeXZ(
        attackDir * 0.78 + normAim.x * 0.22,
        normAim.z * 0.32
      );
      const channelLead = Math.min(220, Math.max(115, rawDist * 0.42));
      destX = Math.max(
        world.fieldLeft + 75,
        Math.min(
          world.fieldRight - 75,
          target.x + leadDir.x * channelLead + target.vx * 0.34
        )
      );
      destZ = Math.max(
        world.fieldTop + 55,
        Math.min(
          world.fieldBottom - 55,
          target.z + leadDir.z * channelLead * 0.65 + target.vz * 0.3
        )
      );
    } else {
      // Lead receiver slightly into their current stride based on estimated ground travel time
      const estSpeed = Math.min(820, Math.max(450, rawDist * 1.22 + 225));
      const leadT = Math.min(0.32, (rawDist / estSpeed) * 0.52);
      destX = Math.max(
        world.fieldLeft + 35,
        Math.min(world.fieldRight - 35, target.x + target.vx * leadT)
      );
      destZ = Math.max(
        world.fieldTop + 35,
        Math.min(world.fieldBottom - 35, target.z + target.vz * leadT)
      );
    }
  }

  // Ensure ball launches cleanly from passer's front foot if dribble lag trailed slightly behind
  const prelimDir = normalizeXZ(destX - passer.x, destZ - passer.z);
  if (distanceXZ(world.ball.x, world.ball.z, passer.x, passer.z) > 22) {
    world.ball.x = passer.x + prelimDir.x * 14;
    world.ball.z = passer.z + prelimDir.z * 14;
  }

  const dx = destX - world.ball.x;
  const dz = destZ - world.ball.z;
  const dist = Math.hypot(dx, dz);
  const dir = normalizeXZ(dx, dz);

  // Friction-compensated pass speed (matches turf drag 1.22 so ground passes arrive crisply at ~215 u/s across all ranges;
  // in rain, wet-turf skidding launches low passes ~14% faster and glides further)
  const wetSkidMult =
    world.weather === 'rain' && !isLoftedThroughBall ? 1.14 : 1.0;
  const dryPassSpeed = isLoftedThroughBall
    ? Math.min(720, Math.max(430, dist * 0.96 + 210))
    : Math.min(820, Math.max(450, dist * 1.22 + 225));
  const passSpeed = dryPassSpeed * wetSkidMult;

  world.ball.vx = dir.x * passSpeed;
  world.ball.vz = dir.z * passSpeed;
  // Vertical 3D loft: parabolic arc (175-245) for lob/through-ball, clean grass-skimming roll (14) for ground pass
  world.ball.vy = isLoftedThroughBall
    ? Math.min(245, Math.max(175, 165 + dist * 0.11))
    : 14;
  world.ball.spin = 0;

  passer.facingX = dir.x;
  passer.facingZ = dir.z;
  passer.kickSwingTimer = wasThrowIn
    ? 0.48
    : isLoftedThroughBall
      ? 0.35
      : 0.28;
  passer.scaleX = 1.18;
  passer.scaleY = 0.84;

  world.passTargetId = target ? target.id : null;
  world.passAssistTimer = target ? (isLoftedThroughBall ? 1.65 : 1.35) : 0;

  if (passer.team === 'home' && target) {
    world.activePlayerId = target.id;
  }

  spawnParticles(world, world.ball.x, 2, world.ball.z, 5, {
    color: world.weather === 'rain' ? '#BAE6FD' : '#A7F3D0',
    speedMin: 50,
    speedMax: 145,
    dirX: -dir.x,
    dirZ: -dir.z,
    spread: 1.1,
    shape: world.weather === 'rain' ? 'circle' : 'blade',
  });

  events?.onPass?.(passSpeed);
  return target;
}

// Execute a charged 3D shot toward goal or aim vector (calibrated for both close finishes and realistic long-range screamers)
export function executeShot(
  world: WorldState,
  shooter: PlayerEntity,
  aimDirX: number,
  aimDirZ: number,
  chargeRatio: number,
  events?: SimulationEvents
): void {
  const clampedCharge = Math.min(1, Math.max(0.22, chargeRatio));
  world.ball.ownerId = null;
  world.ball.lastTouchTeam = shooter.team;
  world.ball.lastTouchPlayerName = shooter.name;
  world.ball.lastTouchPlayerId = shooter.id;
  world.kickoffGraceTimer = 0;
  world.setPiece.active = false;
  world.matchPhase = 'LIVE_PLAY';
  world.possessionLockTimer = POSSESSION_LOCK_COOLDOWN;

  const targetGoalX = getTeamOppGoalX(world, shooter.team);
  const attackDir = getTeamAttackDir(world, shooter.team);
  const defTeam: TeamId = shooter.team === 'home' ? 'away' : 'home';
  const defGk = world.players.find(
    (p) => p.team === defTeam && p.role === 'GK' && !p.sentOff
  );

  // Pick a clinical corner inside the goal frame (goalTop = 620, goalBottom = 820 -> half-width = 100)
  // If user is steering Z, aim toward that corner; if running straight (|aimDirZ| < 0.18),
  // pick the open corner farthest from the goalkeeper so long-range strikes can beat the keeper.
  let cornerOffset = Math.max(-82, Math.min(82, aimDirZ * 118));
  if (Math.abs(aimDirZ) < 0.18) {
    const openCornerSign = defGk && defGk.z > 720 ? -1 : 1;
    cornerOffset = openCornerSign * (52 + clampedCharge * 26);
  } else if (Math.abs(cornerOffset) < 44) {
    cornerOffset = Math.sign(aimDirZ) * (46 + clampedCharge * 28);
  }

  const dxGoalRaw = targetGoalX - world.ball.x;
  const distToGoalRaw = Math.hypot(dxGoalRaw, 720 + cornerOffset - world.ball.z);

  // Subtle inward Magnus spin toward the inside of the post, with initial aim pre-compensated so the curl finishes on target
  const curlSign = (cornerOffset >= 0 ? -1 : 1) * attackDir;
  const shotSpin = curlSign * (0.28 + clampedCharge * 0.42);
  const spinCompensationZ =
    distToGoalRaw > 240 ? Math.sign(cornerOffset) * (10 + clampedCharge * 8) : 0;
  const targetGoalZ = Math.max(
    world.goalTop + 14,
    Math.min(world.goalBottom - 14, 720 + cornerOffset + spinCompensationZ)
  );

  const dxGoal = targetGoalX - world.ball.x;
  const dzGoal = targetGoalZ - world.ball.z;
  const distToGoal = Math.hypot(dxGoal, dzGoal);
  const toGoal = normalizeXZ(dxGoal, dzGoal);
  const normAim = normalizeXZ(aimDirX, aimDirZ);

  // Treat any shot taken while running in the attacking direction (or angled up to ~115 deg) as a goal-bound strike
  const attackingForward = normAim.x * attackDir > -0.45;

  // Since targetGoalZ already encodes the player's directional Z input (cornerOffset), use toGoal for forward strikes
  // with a light directional blend on close-range angled shots
  const goalAssistWeight =
    distToGoal > 300 ? 0.96 : distToGoal > 180 ? 0.88 : 0.78;
  const aimWeight = 1 - goalAssistWeight;

  const shotDir = attackingForward
    ? normalizeXZ(
        normAim.x * aimWeight + toGoal.x * goalAssistWeight,
        normAim.z * aimWeight + toGoal.z * goalAssistWeight
      )
    : normAim;

  // Distance-compensated shot velocity: long-range drives (260..1100 units) get extra pace so they don't die on the grass
  const longRangeBoost = Math.min(185, Math.max(0, (distToGoal - 250) * 0.28));
  const shotSpeed = 620 + clampedCharge * 360 + longRangeBoost;
  world.ball.vx = shotDir.x * shotSpeed;
  world.ball.vz = shotDir.z * shotSpeed;

  // Calibrate vertical 3D loft (vy) accounting for air drag (0.42) and gravity (510 units/s^2)
  // so both mid-range and long-range shots dip realistically under the crossbar (goalHeight = 60)
  const rawFlightT = distToGoal / Math.max(300, shotSpeed);
  const flightTime = Math.min(
    1.18,
    Math.max(0.15, rawFlightT / Math.max(0.74, 1 - 0.18 * rawFlightT))
  );
  const desiredGoalHeight =
    distToGoal > 340
      ? 24 + clampedCharge * 22
      : 14 + clampedCharge * 28;
  const ballisticVy =
    desiredGoalHeight / flightTime + 0.5 * 510 * flightTime;
  world.ball.vy = Math.min(248, Math.max(68, ballisticVy));
  world.ball.spin = shotSpin;

  if (shooter.team === 'home') {
    world.stats.homeShots += 1;
    if (attackingForward) world.stats.homeShotsOnTarget += 1;
  } else {
    world.stats.awayShots += 1;
    if (attackingForward) world.stats.awayShotsOnTarget += 1;
  }

  shooter.kickSwingTimer = 0.35;
  shooter.scaleX = 1.26;
  shooter.scaleY = 0.76;
  world.cameraZoomBoost = Math.min(1, 0.35 + clampedCharge * 0.65);

  if (clampedCharge > 0.55) {
    world.hitstopTimer = Math.max(world.hitstopTimer, 0.042);
    world.cameraTrauma = Math.min(1, world.cameraTrauma + 0.34 * clampedCharge);
  }

  // Realistic Goalkeeper reaction: for close/medium shots (< 420 units), GK dives immediately;
  // for long-range screamers (> 420 units), GK reacts once the ball enters the 360-unit visibility zone
  if (defGk && Math.abs(world.ball.vx) > 260 && distToGoal < 420) {
    const tToGoal = (defGk.x - world.ball.x) / world.ball.vx;
    if (tToGoal > 0.05 && tToGoal < 0.95) {
      const predZ = world.ball.z + world.ball.vz * tToGoal;
      if (
        predZ >= world.goalTop - 35 &&
        predZ <= world.goalBottom + 35 &&
        Math.abs(predZ - defGk.z) > 14
      ) {
        defGk.telegraphType = 'keeper_dive';
        defGk.telegraphMax = 0.46;
        defGk.telegraphTimer = 0.46;
        defGk.telegraphTargetX = defGk.x;
        defGk.telegraphTargetZ = Math.max(
          world.goalTop + 16,
          Math.min(world.goalBottom - 16, predZ)
        );
        const diveDir = Math.sign(defGk.telegraphTargetZ - defGk.z);
        defGk.vz = diveDir * 215;
        defGk.vx = 0;
      }
    }
  }

  spawnParticles(world, world.ball.x, 4, world.ball.z, 14, {
    color: clampedCharge > 0.7 ? '#F59E0B' : '#34D399',
    speedMin: 90,
    speedMax: 270,
    dirX: -shotDir.x,
    dirZ: -shotDir.z,
    spread: 1.4,
    sizeMin: 3,
    sizeMax: 6.5,
    shape: 'spark',
  });

  events?.onPowerShot?.(clampedCharge);
}

// Initiate a slide tackle lunge on the 3D ground plane
export function initiateSlideTackle(
  world: WorldState,
  player: PlayerEntity,
  dirX: number,
  dirZ: number,
  events?: SimulationEvents
): boolean {
  if (
    player.sentOff ||
    player.tackleState !== 'none' ||
    player.stunTimer > 0 ||
    world.ball.ownerId === player.id
  ) {
    return false;
  }

  const norm = normalizeXZ(dirX, dirZ);
  const lungeDir =
    norm.x === 0 && norm.z === 0
      ? { x: player.facingX, z: player.facingZ }
      : norm;

  player.tackleState = 'windup';
  player.tackleTimer = 0.07;
  player.tackleDirX = lungeDir.x;
  player.tackleDirZ = lungeDir.z;
  player.tackleResolved = false;
  player.facingX = lungeDir.x;
  player.facingZ = lungeDir.z;
  player.scaleX = 0.84;
  player.scaleY = 1.18;

  events?.onTackle?.(world.weather === 'rain');
  return true;
}

export function findNextSwitchCandidate(world: WorldState): PlayerEntity | null {
  const homeFieldPlayers = world.players.filter(
    (p) => p.team === 'home' && p.role !== 'GK' && !p.sentOff
  );
  let best: PlayerEntity | null = null;
  let bestDist = Infinity;

  for (const p of homeFieldPlayers) {
    if (p.id === world.activePlayerId) continue;
    const d = distanceXZ(p.x, p.z, world.ball.x, world.ball.z);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

// Switch active home player to the teammate closest to the ball
export function switchActivePlayer(world: WorldState): string {
  const best = findNextSwitchCandidate(world);

  if (best) {
    world.activePlayerId = best.id;
    best.scaleX = 1.16;
    best.scaleY = 0.86;
  }
  const nextCandidate = findNextSwitchCandidate(world);
  world.nextSwitchTargetId = nextCandidate ? nextCandidate.id : null;
  return world.activePlayerId;
}

export function toggleCameraMode(world: WorldState): CameraMode {
  world.cameraMode = world.cameraMode === 'broadcast' ? 'player' : 'broadcast';
  return world.cameraMode;
}

// Update stamina and delayed trailing ghost bar
export function updatePlayerStamina(
  player: PlayerEntity,
  isMoving: boolean,
  wantsSprint: boolean,
  dt: number
): void {
  if (isMoving && wantsSprint && player.stamina > 4) {
    player.isSprinting = true;
    player.stamina = Math.max(0, player.stamina - 20 * dt);
  } else {
    player.isSprinting = false;
    const recoveryRate = isMoving ? 11 : 23;
    player.stamina = Math.min(100, player.stamina + recoveryRate * dt);
  }

  if (player.ghostStamina > player.stamina) {
    player.ghostStamina = Math.max(
      player.stamina,
      player.ghostStamina - 18 * dt
    );
  } else {
    player.ghostStamina = player.stamina;
  }
}

/**
 * Determine whether a coordinate (x, z) is inside the defending team's 18-yard penalty box
 * (boxW = 310, boxD = 620 -> Z in [410..1030])
 */
export function isInsidePenaltyBox(
  world: WorldState,
  defendingTeam: TeamId,
  x: number,
  z: number
): boolean {
  if (z < 720 - 310 || z > 720 + 310) return false;
  const ownGoalX = getTeamOwnGoalX(world, defendingTeam);
  if (ownGoalX === world.fieldLeft) {
    return x <= world.fieldLeft + 310;
  }
  return x >= world.fieldRight - 310;
}

/**
 * Setup Set Piece (Free Kick, Penalty, Goal Kick, Corner Kick, or Throw-In):
 * Immediately freezes live physics, places the ball stationary at the spot,
 * repositions all players legally (10-yard wall on Free Kicks; opposing attackers
 * cleared outside the penalty area on Goal Kicks), and transitions `world.matchPhase`.
 */
export function setupSetPiece(
  world: WorldState,
  awardedTeam: TeamId,
  spotXInput: number,
  spotZInput: number,
  isPenaltyOrType: boolean | SetPieceState['type']
): void {
  const pieceType: SetPieceState['type'] =
    typeof isPenaltyOrType === 'boolean'
      ? isPenaltyOrType
        ? 'penalty'
        : 'free_kick'
      : isPenaltyOrType;

  const defendingTeam: TeamId = awardedTeam === 'home' ? 'away' : 'home';
  const attackDir = getTeamAttackDir(world, awardedTeam);
  const ownGoalX = getTeamOwnGoalX(world, awardedTeam);
  const targetGoalX = getTeamOppGoalX(world, awardedTeam);

  let spotX = spotXInput;
  let spotZ = spotZInput;

  if (pieceType === 'penalty') {
    spotX =
      targetGoalX === world.fieldRight
        ? world.fieldRight - 210
        : world.fieldLeft + 210;
    spotZ = 720;
  } else if (pieceType === 'goal_kick') {
    spotX =
      ownGoalX === world.fieldLeft
        ? world.fieldLeft + 92
        : world.fieldRight - 92;
    spotZ = 720;
  } else if (pieceType === 'corner_kick') {
    spotX =
      targetGoalX === world.fieldRight
        ? world.fieldRight - 14
        : world.fieldLeft + 14;
    spotZ = spotZInput < 720 ? world.fieldTop + 14 : world.fieldBottom - 14;
  } else if (pieceType === 'throw_in') {
    spotX = Math.max(
      world.fieldLeft + 65,
      Math.min(world.fieldRight - 65, spotXInput)
    );
    spotZ = spotZInput < 720 ? world.fieldTop + 6 : world.fieldBottom - 6;
  } else {
    spotX = Math.max(
      world.fieldLeft + 70,
      Math.min(world.fieldRight - 70, spotXInput)
    );
    spotZ = Math.max(
      world.fieldTop + 55,
      Math.min(world.fieldBottom - 55, spotZInput)
    );
  }

  // Pick taker
  const candidates = world.players.filter(
    (p) => p.team === awardedTeam && !p.sentOff && p.role !== 'GK'
  );
  const teamGk = world.players.find(
    (p) => p.team === awardedTeam && p.role === 'GK' && !p.sentOff
  );
  const striker = candidates.find((p) => p.role === 'STR');

  let taker: PlayerEntity;
  if (pieceType === 'goal_kick' && teamGk) {
    taker = teamGk;
  } else if (pieceType === 'penalty' && striker) {
    taker = striker;
  } else {
    taker =
      candidates.reduce((best, p) =>
        distanceXZ(p.x, p.z, spotX, spotZ) <
        distanceXZ(best.x, best.z, spotX, spotZ)
          ? p
          : best
      ) ??
      teamGk ??
      world.players[0];
  }

  // Freeze all player velocities and clear transient states cleanly
  for (const p of world.players) {
    if (p.sentOff) continue;
    p.tackleState = 'none';
    p.tackleTimer = 0;
    p.tackleResolved = false;
    p.telegraphType = 'none';
    p.telegraphTimer = 0;
    p.kickSwingTimer = 0;
    p.stunTimer = 0;
    p.emotionState = 'none';
    p.emotionTimer = 0;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
  }
  world.passTargetId = null;
  world.passAssistTimer = 0;

  let aimDir = normalizeXZ(targetGoalX - spotX, 720 - spotZ);
  if (pieceType === 'goal_kick') {
    aimDir = { x: attackDir, z: 0 };
  } else if (pieceType === 'corner_kick') {
    const boxTargetX = targetGoalX - attackDir * 195;
    aimDir = normalizeXZ(boxTargetX - spotX, 720 - spotZ);
  } else if (pieceType === 'throw_in') {
    const intoPitchZ = spotZ < 720 ? 1 : -1;
    aimDir = normalizeXZ(attackDir * 0.45, intoPitchZ * 0.89);
  }

  taker.x = spotX - aimDir.x * 16;
  taker.z = spotZ - aimDir.z * 16;
  taker.facingX = aimDir.x;
  taker.facingZ = aimDir.z;

  if (pieceType === 'penalty') {
    // Position defending GK on the goal line and move all other players outside the 18-yard box
    const defGk = world.players.find(
      (p) => p.team === defendingTeam && p.role === 'GK'
    );
    if (defGk) {
      defGk.x =
        targetGoalX === world.fieldRight
          ? world.fieldRight - 14
          : world.fieldLeft + 14;
      defGk.z = 720;
      defGk.facingX = -attackDir;
      defGk.facingZ = 0;
    }

    const boxEdgeX =
      targetGoalX === world.fieldRight
        ? world.fieldRight - 345
        : world.fieldLeft + 345;
    let slotIdx = 0;
    for (const p of world.players) {
      if (p.sentOff || p.id === taker.id || p.id === defGk?.id) continue;
      if (p.role === 'GK') continue;
      if (
        (targetGoalX === world.fieldRight && p.x > boxEdgeX) ||
        (targetGoalX === world.fieldLeft && p.x < boxEdgeX)
      ) {
        p.x = boxEdgeX - attackDir * (20 + (slotIdx % 2) * 35);
        p.z = 440 + slotIdx * 55;
        slotIdx++;
      }
    }

    world.ledBannerMode = 'PENALTY';
    world.ledBannerTimer = 3.5;
    world.outBannerText = 'PENALTY KICK';
    world.outBannerTimer = 1.8;
    world.matchPhase = 'PENALTY';
  } else if (pieceType === 'goal_kick') {
    // Reposition all players to formation and clear ALL opposing attackers outside the penalty box
    const minOpponentClearDist = 365;
    for (const p of world.players) {
      if (p.sentOff || p.id === taker.id) continue;
      if (p.team === awardedTeam) {
        // Spread teammates ahead of penalty box ready to receive goal kick
        p.x = p.homeX;
        p.z = p.homeZ;
        if (Math.abs(p.x - ownGoalX) < 330) {
          p.x = ownGoalX + attackDir * 350;
        }
      } else if (p.role !== 'GK') {
        p.x = p.homeX;
        p.z = p.homeZ;
        if (Math.abs(p.x - ownGoalX) < minOpponentClearDist) {
          p.x = ownGoalX + attackDir * (minOpponentClearDist + 35);
        }
      }
      p.facingX = getTeamAttackDir(world, p.team);
      p.facingZ = 0;
    }
    world.outBannerText = 'GOAL KICK';
    world.outBannerTimer = 1.5;
    world.matchPhase = 'GOAL_KICK';
  } else if (pieceType === 'corner_kick') {
    // Position attacking targets & defending markers inside the 18-yard penalty area
    const boxCenterX = targetGoalX - attackDir * 195;
    const attackers = world.players.filter(
      (p) =>
        p.team === awardedTeam &&
        !p.sentOff &&
        p.role !== 'GK' &&
        p.id !== taker.id
    );
    const defenders = world.players.filter(
      (p) => p.team === defendingTeam && !p.sentOff && p.role !== 'GK'
    );
    const boxSlots = [
      { dx: 0, z: 720 },
      { dx: -35, z: 635 },
      { dx: -35, z: 805 },
      { dx: 45, z: 675 },
      { dx: 45, z: 765 },
    ];
    attackers.forEach((att, idx) => {
      if (idx < boxSlots.length) {
        att.x = boxCenterX - attackDir * boxSlots[idx].dx;
        att.z = boxSlots[idx].z;
      }
    });
    defenders.forEach((def, idx) => {
      if (idx < boxSlots.length) {
        def.x = boxCenterX - attackDir * (boxSlots[idx].dx - 24);
        def.z = boxSlots[idx].z;
      }
    });
    world.outBannerText = 'CORNER KICK';
    world.outBannerTimer = 1.5;
    world.matchPhase = 'CORNER_KICK';
  } else if (pieceType === 'throw_in') {
    // Ensure opponents stay at least 90 units away from throw-in spot
    for (const p of world.players) {
      if (p.sentOff || p.id === taker.id || p.role === 'GK') continue;
      if (p.team === defendingTeam) {
        const d = distanceXZ(p.x, p.z, spotX, spotZ);
        if (d < 110) {
          const pushDir = normalizeXZ(p.x - spotX, 720 - spotZ);
          p.x = Math.max(
            world.fieldLeft + 40,
            Math.min(world.fieldRight - 40, spotX + pushDir.x * 120)
          );
          p.z = Math.max(
            world.fieldTop + 40,
            Math.min(world.fieldBottom - 40, spotZ + pushDir.z * 120)
          );
        }
      }
    }
    world.outBannerText = 'THROW-IN';
    world.outBannerTimer = 1.2;
    world.matchPhase = 'THROW_IN';
  } else {
    // FREE KICK: Form a 10-yard (180-unit) 3-man defensive wall between spot and goal
    const wallDist = 180;
    const defFieldPlayers = world.players
      .filter((p) => p.team === defendingTeam && !p.sentOff && p.role !== 'GK')
      .sort(
        (a, b) =>
          distanceXZ(a.x, a.z, spotX, spotZ) -
          distanceXZ(b.x, b.z, spotX, spotZ)
      );

    const perpX = -aimDir.z;
    const perpZ = aimDir.x;
    const wallCenterX = Math.max(
      world.fieldLeft + 38,
      Math.min(world.fieldRight - 38, spotX + aimDir.x * wallDist)
    );
    const wallCenterZ = Math.max(
      world.fieldTop + 48,
      Math.min(world.fieldBottom - 48, spotZ + aimDir.z * wallDist)
    );

    const wallSize = Math.min(3, defFieldPlayers.length);
    for (let i = 0; i < defFieldPlayers.length; i++) {
      const def = defFieldPlayers[i];
      if (i < wallSize) {
        const offset = (i - (wallSize - 1) * 0.5) * 26;
        def.x = wallCenterX + perpX * offset;
        def.z = wallCenterZ + perpZ * offset;
        def.facingX = -aimDir.x;
        def.facingZ = -aimDir.z;
      } else {
        const dist = distanceXZ(def.x, def.z, spotX, spotZ);
        if (dist < wallDist) {
          def.x = Math.max(
            world.fieldLeft + 35,
            Math.min(
              world.fieldRight - 35,
              spotX + aimDir.x * (wallDist + 35)
            )
          );
          def.z = Math.max(
            world.fieldTop + 45,
            Math.min(
              world.fieldBottom - 45,
              spotZ + (def.number % 2 === 0 ? 75 : -75)
            )
          );
        }
      }
    }

    world.outBannerText = 'FREE KICK';
    world.outBannerTimer = 1.6;
    world.matchPhase = 'FREE_KICK';
  }

  world.ball.x = spotX;
  world.ball.y = 0;
  world.ball.z = spotZ;
  world.ball.vx = 0;
  world.ball.vy = 0;
  world.ball.vz = 0;
  world.ball.spin = 0;
  world.ball.ownerId = taker.id;
  world.ball.lastTouchTeam = awardedTeam;
  world.ball.lastTouchPlayerName = taker.name;
  world.ball.lastTouchPlayerId = taker.id;
  world.possessionLockTimer = POSSESSION_LOCK_COOLDOWN;

  if (awardedTeam === 'home') {
    world.activePlayerId = taker.id;
    world.possessionShieldTimer = 0.85;
  }

  world.referee.actionState = 'follow';
  world.referee.cardShown = 'none';
  world.referee.vx = 0;
  world.referee.vz = 0;
  world.cameraX = spotX;
  world.cameraZ = spotZ;

  // AI team takes set piece after a realistic 1.5s setup pause; human kicker aims freely until pressing Pass/Lob/Shoot
  const setPieceWaitTimer = awardedTeam === 'away' ? 1.5 : 15.0;

  world.setPiece = {
    active: true,
    type: pieceType,
    team: awardedTeam,
    takerId: taker.id,
    x: spotX,
    z: spotZ,
    timer: setPieceWaitTimer,
    aimDirX: aimDir.x,
    aimDirZ: aimDir.z,
  };
}

/**
 * Evaluate Slide Tackle Contact -> Clean Tackle vs. Minor Foul vs. Yellow Card vs. Red Card
 */
export function evaluateSlideTackleCollision(
  world: WorldState,
  tackler: PlayerEntity,
  events?: SimulationEvents
): void {
  if (tackler.tackleResolved || world.ball.y >= 32) return;

  const distToBall = distanceXZ(
    tackler.x,
    tackler.z,
    world.ball.x,
    world.ball.z
  );

  // Find closest opponent within tackle reach
  let nearestVictim: PlayerEntity | null = null;
  let distToVictim = Infinity;
  for (const opp of world.players) {
    if (opp.team === tackler.team || opp.sentOff) continue;
    const d = distanceXZ(tackler.x, tackler.z, opp.x, opp.z);
    if (d < distToVictim) {
      distToVictim = d;
      nearestVictim = opp;
    }
  }

  const hitBallRange = distToBall < 44;
  const hitVictimRange = nearestVictim !== null && distToVictim < 46;

  if (!hitBallRange && !hitVictimRange) {
    return;
  }

  // Check if tackle came from behind the victim (dot product of tackle lunge and victim facing > 0.45)
  const dotFromBehind = nearestVictim
    ? tackler.tackleDirX * nearestVictim.facingX +
      tackler.tackleDirZ * nearestVictim.facingZ
    : -1;
  const isFromBehind = hitVictimRange && dotFromBehind > 0.45;

  // Clean Tackle Condition:
  // Contacts the ball first (distToBall <= distToVictim + 5) and is NOT a reckless lunge through the opponent's back
  if (
    hitBallRange &&
    (!hitVictimRange || distToBall <= distToVictim + 5) &&
    !isFromBehind
  ) {
    tackler.tackleResolved = true;
    const prevOwner = world.players.find((o) => o.id === world.ball.ownerId);
    if (prevOwner && prevOwner.id !== tackler.id) {
      prevOwner.stunTimer = 0.55;
      prevOwner.hitFlashTimer = 0.06;
      prevOwner.scaleX = 0.76;
      prevOwner.scaleY = 1.26;
    }
    world.ball.ownerId = tackler.id;
    world.ball.lastTouchTeam = tackler.team;
    world.ball.lastTouchPlayerName = tackler.name;
    world.ball.lastTouchPlayerId = tackler.id;
    world.possessionLockTimer = POSSESSION_LOCK_COOLDOWN;
    if (tackler.team === 'home') {
      world.stats.homeTacklesWon += 1;
      world.activePlayerId = tackler.id;
      world.possessionShieldTimer = 0.55;
    } else {
      world.stats.awayTacklesWon += 1;
    }
    world.hitstopTimer = 0.045;
    world.cameraTrauma = Math.min(1, world.cameraTrauma + 0.28);
    spawnParticles(world, world.ball.x, 4, world.ball.z, 14, {
      color: '#FBBF24',
      speedMin: 75,
      speedMax: 210,
      shape: 'spark',
    });
    events?.onTackleHit?.();
    return;
  }

  // Otherwise, the tackler clipped an opponent before the ball or lunged from behind -> FOUL!
  if (!nearestVictim) return;

  tackler.tackleResolved = true;
  tackler.foulsCommitted += 1;
  if (tackler.team === 'home') {
    world.stats.homeFouls += 1;
  } else {
    world.stats.awayFouls += 1;
  }

  const awardedTeam: TeamId = nearestVictim.team;
  const foulX = nearestVictim.x;
  const foulZ = nearestVictim.z;
  const isPenalty = isInsidePenaltyBox(world, tackler.team, foulX, foulZ);

  // Check if victim was a last-man attacker in a clear goalscoring opportunity
  const awardedAttackDir = getTeamAttackDir(world, awardedTeam);
  const inAttackingThird =
    awardedAttackDir === 1 ? foulX > 1580 : foulX < 820;
  const otherDefendersBehind = world.players.filter(
    (d) =>
      d.team === tackler.team &&
      !d.sentOff &&
      d.role !== 'GK' &&
      d.id !== tackler.id &&
      (awardedAttackDir === 1 ? d.x > foulX + 15 : d.x < foulX - 15)
  );
  const isLastManDenial = inAttackingThird && otherDefendersBehind.length === 0;
  const missedBallBadly = distToBall > 62;

  let cardToIssue: 'none' | 'yellow' | 'red' = 'none';
  let foulReason = 'Mistimed Slide Challenge';

  if (isFromBehind && isLastManDenial) {
    cardToIssue = 'red';
    foulReason = 'DOGSO · Last-Man Tackle From Behind';
  } else if (isFromBehind || missedBallBadly || tackler.foulsCommitted >= 2) {
    if (tackler.yellowCards >= 1) {
      cardToIssue = 'red';
      foulReason = 'Second Bookable Offense (2nd Yellow)';
    } else {
      cardToIssue = 'yellow';
      foulReason = isFromBehind
        ? 'Late Tackle From Behind'
        : missedBallBadly
          ? 'Reckless Lunge Missing Ball'
          : 'Persistent Foul Play';
    }
  }

  // Cleanly end the slide tackle pose on foul contact so tackler never freezes prone
  tackler.tackleState = 'none';
  tackler.tackleTimer = 0;
  world.passTargetId = null;
  world.passAssistTimer = 0;

  // Victim experiences a brief grounded stumble recoil (damped cleanly inside pitch bounds)
  nearestVictim.stunTimer = 1.25;
  nearestVictim.emotionState = 'foul_tumble';
  nearestVictim.emotionTimer = 2.0;
  nearestVictim.vx = tackler.tackleDirX * 52;
  nearestVictim.vz = tackler.tackleDirZ * 52;

  world.ball.ownerId = null;
  world.ball.vx *= 0.22;
  world.ball.vz *= 0.22;
  world.hitstopTimer = 0.055;
  world.cameraTrauma = Math.min(1, world.cameraTrauma + 0.34);

  events?.onFoulWhistle?.();

  if (cardToIssue === 'none') {
    // Check if this is a borderline penalty-box tackle eligible for a 3-second VAR Check Cutaway
    const defOwnGoalX = getTeamOwnGoalX(world, tackler.team);
    const boxEdgeX =
      defOwnGoalX === world.fieldLeft
        ? world.fieldLeft + 310
        : world.fieldRight - 310;
    const isBorderlineBoxChallenge =
      Math.abs(foulZ - 720) <= 325 &&
      Math.abs(foulX - boxEdgeX) <= 55 &&
      world.elapsedSeconds > 6 &&
      world.varCheckCount < 2;

    if (isBorderlineBoxChallenge) {
      triggerVarCheck(
        world,
        {
          checkType: 'borderline_penalty',
          decision: isPenalty ? 'penalty_awarded' : 'play_on',
          incidentX: foulX,
          incidentZ: foulZ,
          defenderLineX: boxEdgeX,
          attackerLineX: foulX,
          subjectPlayerId: nearestVictim.id,
          subjectPlayerName: nearestVictim.name,
          subjectTeam: awardedTeam,
        },
        events
      );
      return;
    }

    // Minor Foul: Referee blows whistle, points arm toward attacking direction, and awards Free Kick / Penalty
    world.referee.actionState = 'whistle_arm';
    world.referee.actionTimer = 1.6;
    world.referee.pointDirX = awardedAttackDir;
    world.referee.pointDirZ = 0;

    pushBroadcastPopup(world, {
      type: isPenalty ? 'penalty' : 'free_kick',
      title: isPenalty ? 'PENALTY KICK AWARDED' : 'FREE KICK AWARDED',
      subtitle: `Foul by #${tackler.number} ${tackler.name}`,
      detail: `${foulReason} on ${nearestVictim.name}`,
      team: awardedTeam,
      timer: 3.0,
    });

    if (isPenalty) {
      pushCommentary(
        world,
        `PENALTY AWARDED! Referee points straight to the spot after ${tackler.name} brings down ${nearestVictim.name}!`,
        'var_check',
        events
      );
    }

    setupSetPiece(world, awardedTeam, foulX, foulZ, isPenalty);
    return;
  }

  // Cardable Offense (Yellow or Red): Trigger 2.5s Referee Cutscene & Crowd Boo
  if (cardToIssue === 'yellow') {
    tackler.yellowCards += 1;
    if (tackler.team === 'home') world.stats.homeYellowCards += 1;
    else world.stats.awayYellowCards += 1;
  } else {
    tackler.redCard = true;
    if (tackler.team === 'home') world.stats.homeRedCards += 1;
    else world.stats.awayRedCards += 1;
  }

  // Clear active tackle/kick/telegraph states across all players entering the referee cutscene
  for (const pl of world.players) {
    if (pl.sentOff) continue;
    pl.tackleState = 'none';
    pl.tackleTimer = 0;
    pl.telegraphType = 'none';
    pl.telegraphTimer = 0;
    pl.kickSwingTimer = 0;
  }

  // Gently separate offender and victim if overlapping so card cutscene reads cleanly
  const sepDx = tackler.x - nearestVictim.x;
  const sepDz = tackler.z - nearestVictim.z;
  const sepDist = Math.hypot(sepDx, sepDz);
  if (sepDist < 32) {
    const pushDir =
      sepDist > 0.01
        ? { x: sepDx / sepDist, z: sepDz / sepDist }
        : { x: -tackler.tackleDirX || 1, z: -tackler.tackleDirZ || 0 };
    const halfPush = (34 - sepDist) * 0.5;
    tackler.x = Math.max(
      world.fieldLeft + 28,
      Math.min(world.fieldRight - 28, tackler.x + pushDir.x * halfPush)
    );
    tackler.z = Math.max(
      world.fieldTop + 28,
      Math.min(world.fieldBottom - 28, tackler.z + pushDir.z * halfPush)
    );
    nearestVictim.x = Math.max(
      world.fieldLeft + 28,
      Math.min(world.fieldRight - 28, nearestVictim.x - pushDir.x * halfPush)
    );
    nearestVictim.z = Math.max(
      world.fieldTop + 28,
      Math.min(world.fieldBottom - 28, nearestVictim.z - pushDir.z * halfPush)
    );
  }

  tackler.emotionState = 'card_protest';
  tackler.emotionTimer = 2.5;
  tackler.vx = 0;
  tackler.vz = 0;

  world.referee.actionState = 'card_cutscene';
  world.referee.actionTimer = 2.5;
  world.referee.cardShown = cardToIssue;
  world.referee.targetOffenderId = tackler.id;

  world.crowdEmotion = 'FOUL_BOO';
  world.crowdEmotionTimer = 3.2;
  world.ledBannerMode = cardToIssue === 'red' ? 'RED_CARD' : 'YELLOW_CARD';
  world.ledBannerTimer = 3.8;

  world.cardCutscene = {
    active: true,
    timer: 2.5,
    cardType: cardToIssue,
    offenderId: tackler.id,
    offenderName: tackler.name,
    offenderNumber: tackler.number,
    offenderTeam: tackler.team,
    victimId: nearestVictim.id,
    reason: foulReason,
    foulX,
    foulZ,
    isPenalty,
    awardedTeam,
  };

  pushBroadcastPopup(world, {
    type: cardToIssue === 'red' ? 'red_card' : 'yellow_card',
    title:
      cardToIssue === 'red'
        ? 'RED CARD · SENT OFF!'
        : 'YELLOW CARD · CAUTION',
    subtitle: `#${tackler.number} ${tackler.name} (${
      tackler.team === 'home'
        ? world.homeKit.shortName
        : world.awayKit.shortName
    })`,
    detail: foulReason,
    team: tackler.team,
    timer: 3.2,
  });

  const teamShort =
    tackler.team === 'home'
      ? world.homeKit.shortName
      : world.awayKit.shortName;
  if (cardToIssue === 'red') {
    pushCommentary(
      world,
      `RED CARD! ${tackler.name} is sent off for ${foulReason}—${teamShort} are down a player!`,
      'red_card',
      events
    );
  } else {
    pushCommentary(
      world,
      `YELLOW CARD! ${tackler.name} goes into the referee's book for ${foulReason}.`,
      'yellow_card',
      events
    );
  }

  events?.onCrowdBoo?.();
}

/**
 * Smart On-Field Referee Positioning AI:
 * Jogs to keep up with play on a diagonal offset while staying out of direct passing lanes
 */
function updateReferee(world: WorldState, dt: number): void {
  const ref = world.referee;

  if (world.cardCutscene.active) {
    const offender = world.players.find(
      (p) => p.id === world.cardCutscene.offenderId
    );
    const rawTargetX = offender
      ? offender.x + (offender.facingX || 1) * 34
      : world.cardCutscene.foulX + 34;
    const rawTargetZ = offender ? offender.z + 18 : world.cardCutscene.foulZ + 18;
    const targetX = Math.max(
      world.fieldLeft + 30,
      Math.min(world.fieldRight - 30, rawTargetX)
    );
    const targetZ = Math.max(
      world.fieldTop + 30,
      Math.min(world.fieldBottom - 30, rawTargetZ)
    );
    const dx = targetX - ref.x;
    const dz = targetZ - ref.z;
    const dist = Math.hypot(dx, dz);

    if (dist > 10) {
      const targetSpeed = Math.min(275, dist * 3.8);
      const blend = expLerpFactor(10.0, dt);
      ref.vx += ((dx / dist) * targetSpeed - ref.vx) * blend;
      ref.vz += ((dz / dist) * targetSpeed - ref.vz) * blend;
      ref.x += ref.vx * dt;
      ref.z += ref.vz * dt;
      ref.gaitPhase =
        (ref.gaitPhase + Math.hypot(ref.vx, ref.vz) * dt * 0.16) %
        (Math.PI * 2);
    } else {
      const stopDecay = expDecayFactor(14.0, dt);
      ref.vx *= stopDecay;
      ref.vz *= stopDecay;
      if (Math.hypot(ref.vx, ref.vz) < 4) {
        ref.vx = 0;
        ref.vz = 0;
      }
    }

    if (offender) {
      const toOff = normalizeXZ(offender.x - ref.x, offender.z - ref.z);
      if (toOff.x !== 0 || toOff.z !== 0) {
        const faceBlend = expLerpFactor(12.0, dt);
        const blended = normalizeXZ(
          ref.facingX + (toOff.x - ref.facingX) * faceBlend,
          ref.facingZ + (toOff.z - ref.facingZ) * faceBlend
        );
        ref.facingX = blended.x || toOff.x;
        ref.facingZ = blended.z || toOff.z;
        // Offender turns smoothly to face the referee during booking
        offender.facingX += (-toOff.x - offender.facingX) * faceBlend;
        offender.facingZ += (-toOff.z - offender.facingZ) * faceBlend;
        const offNorm = normalizeXZ(offender.facingX, offender.facingZ);
        if (offNorm.x !== 0 || offNorm.z !== 0) {
          offender.facingX = offNorm.x;
          offender.facingZ = offNorm.z;
        }
      }
    }
    return;
  }

  if (ref.actionTimer > 0) {
    ref.actionTimer = Math.max(0, ref.actionTimer - dt);
    if (ref.actionTimer === 0) {
      ref.actionState = 'follow';
      ref.cardShown = 'none';
    }
  }

  // Diagonal referee trail positioning relative to the ball, staying clear of center passing lane
  const ball = world.ball;
  const zOffset = ball.z > 720 ? -135 : 135;
  const xOffset = ball.x > 1200 ? -95 : 95;
  const desiredX = Math.max(
    world.fieldLeft + 110,
    Math.min(world.fieldRight - 110, ball.x + xOffset)
  );
  const desiredZ = Math.max(
    world.fieldTop + 80,
    Math.min(world.fieldBottom - 80, ball.z + zOffset)
  );

  const dx = desiredX - ref.x;
  const dz = desiredZ - ref.z;
  const dist = Math.hypot(dx, dz);

  if (dist > 14) {
    const speed = Math.min(175, Math.max(82, dist * 1.65));
    const blend = expLerpFactor(8.0, dt);
    ref.vx += ((dx / dist) * speed - ref.vx) * blend;
    ref.vz += ((dz / dist) * speed - ref.vz) * blend;
    ref.x += ref.vx * dt;
    ref.z += ref.vz * dt;
    ref.gaitPhase =
      (ref.gaitPhase + Math.hypot(ref.vx, ref.vz) * dt * 0.15) % (Math.PI * 2);
  } else {
    const refDecay = expDecayFactor(11.0, dt);
    ref.vx *= refDecay;
    ref.vz *= refDecay;
  }

  const toBall = normalizeXZ(ball.x - ref.x, ball.z - ref.z);
  if (toBall.x !== 0 || toBall.z !== 0) {
    const faceBlend = expLerpFactor(12.0, dt);
    const blended = normalizeXZ(
      ref.facingX + (toBall.x - ref.facingX) * faceBlend,
      ref.facingZ + (toBall.z - ref.facingZ) * faceBlend
    );
    ref.facingX = blended.x || toBall.x;
    ref.facingZ = blended.z || toBall.z;
  }
}

/**
 * Composed 9v9 / 11v11 AI Archetype Decision & Movement Engine:
 * - Strict Loose-Ball Urgency: When ball.ownerId === null, the designated closest player on
 *   each team sprints directly toward the predicted ball intercept point at 100% top speed.
 * - Dynamic Formation Shifting: Back line, midfield trio, and attacking three shift smoothly
 *   as a compact unit with the ball's X/Z position and react to [1] Defend / [2] Balanced / [3] Attack.
 */
function updateAIPlayer(
  world: WorldState,
  player: PlayerEntity,
  designatedPresserId: string | null,
  secondaryPresserId: string | null,
  dt: number,
  events?: SimulationEvents
): void {
  const ball = world.ball;
  const isHome = player.team === 'home';
  const attackDir = getTeamAttackDir(world, player.team);
  const ownGoalX = getTeamOwnGoalX(world, player.team);
  const oppGoalX = getTeamOppGoalX(world, player.team);
  const isDesignatedPresser = player.id === designatedPresserId;
  const isSecondaryPresser = player.id === secondaryPresserId;

  const difficultySpeedMult =
    player.team === 'away'
      ? world.difficulty === 'champion'
        ? 1.09
        : world.difficulty === 'pro'
          ? 1.0
          : 0.88
      : 1.0;

  const isAwayChampion = player.team === 'away' && world.difficulty === 'champion';
  const isAwayClub = player.team === 'away' && world.difficulty === 'club';

  const mentalityShiftX = isHome
    ? world.mentality === 'attacking'
      ? attackDir * 175
      : world.mentality === 'defensive'
        ? -attackDir * 155
        : 0
    : 0;

  if (!isHome && world.kickoffGraceTimer > 0) {
    const graceDecay = expDecayFactor(12.0, dt);
    player.vx *= graceDecay;
    player.vz *= graceDecay;
    updatePlayerStamina(player, false, false, dt);
    return;
  }

  // Tick any active windup telegraph or keeper dive
  if (player.telegraphType !== 'none') {
    player.telegraphTimer -= dt;
    if (player.telegraphType === 'keeper_dive') {
      // Propel goalkeeper laterally toward the predicted shot corner at responsive difficulty-scaled dive speed
      const diveSpeed = isAwayChampion ? 285 : isAwayClub ? 205 : 250;
      const dz = player.telegraphTargetZ - player.z;
      if (Math.abs(dz) > 4) {
        player.vz = Math.sign(dz) * diveSpeed;
      } else {
        player.vz *= expDecayFactor(10.0, dt);
      }
      if (player.telegraphTimer <= 0) {
        player.telegraphType = 'none';
      }
      return;
    }

    if (player.telegraphTimer <= 0) {
      const finishedType = player.telegraphType;
      player.telegraphType = 'none';
      if (finishedType === 'power_shot' && ball.ownerId === player.id) {
        const aim = normalizeXZ(
          player.telegraphTargetX - player.x,
          player.telegraphTargetZ - player.z
        );
        const shotCharge = isAwayChampion ? 0.92 : isAwayClub ? 0.68 : 0.84;
        executeShot(world, player, aim.x, aim.z, shotCharge, events);
        return;
      } else if (finishedType === 'slide_tackle') {
        const aim = normalizeXZ(
          player.telegraphTargetX - player.x,
          player.telegraphTargetZ - player.z
        );
        initiateSlideTackle(world, player, aim.x, aim.z, events);
        return;
      }
    } else {
      // Preserve natural stride momentum during short shot/tackle windups instead of freezing dead
      const teleDecay = expDecayFactor(
        player.telegraphType === 'power_shot' ? 3.4 : 7.0,
        dt
      );
      player.vx *= teleDecay;
      player.vz *= teleDecay;
      return;
    }
  }

  // Case 1: STRICT LOOSE-BALL URGENCY & INTENDED PASS RECEPTION
  // Whenever the ball has no owner, the intended pass receiver or closest outfield player on each team
  // sprints directly to the predicted ball intercept point at 100% full speed with zero arrival hesitation.
  if (ball.ownerId === null) {
    const intercept = predictLooseBallInterceptXZ(world, ball);
    const inOwnPenaltyBox = isInsidePenaltyBox(
      world,
      player.team,
      intercept.x,
      intercept.z
    );
    const ballSpeedXZ = Math.hypot(ball.vx, ball.vz);
    const gkShouldClaimLooseBall =
      player.role === 'GK' && inOwnPenaltyBox && ballSpeedXZ < 470;
    const isIntendedReceiver =
      world.passTargetId === player.id &&
      (world.passAssistTimer ?? 0) > 0 &&
      ball.lastTouchTeam === player.team;

    if (isDesignatedPresser || gkShouldClaimLooseBall || isIntendedReceiver) {
      const dx = intercept.x - player.x;
      const dz = intercept.z - player.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 2) {
        const dir = { x: dx / dist, z: dz / dist };
        updatePlayerStamina(player, true, true, dt);
        const speed =
          player.baseSpeed *
          difficultySpeedMult *
          (player.isSprinting ? 1.2 : 1.0);
        applyPlayerMomentumAndTurning(player, dir.x, dir.z, speed, false, dt);
      }
      return;
    }
  }

  // Case 2: This AI player currently owns the ball — clinical shoot, wide box cutback, progressive pass, or incisive dribble
  if (ball.ownerId === player.id) {
    const distToOppGoal = Math.hypot(oppGoalX - player.x, 720 - player.z);
    const oppTeam: TeamId = player.team === 'home' ? 'away' : 'home';
    const oppGk = world.players.find(
      (o) => o.team === oppTeam && o.role === 'GK' && !o.sentOff
    );

    const nearestOpp = world.players
      .filter((o) => o.team !== player.team && !o.sentOff && o.stunTimer <= 0)
      .reduce<{ p: PlayerEntity | null; d: number }>(
        (acc, o) => {
          const d = distanceXZ(player.x, player.z, o.x, o.z);
          return d < acc.d ? { p: o, d } : acc;
        },
        { p: null, d: Infinity }
      );

    // 2A. Clinical Shot Evaluation: decisively strike when in shooting range (prioritizing open corner opposite GK)
    const maxShotRange = isAwayChampion ? 665 : isAwayClub ? 510 : 610;
    const isGoodShootingAngle = Math.abs(player.z - 720) < 330;
    if (
      distToOppGoal < maxShotRange &&
      isGoodShootingAngle &&
      player.role !== 'GK'
    ) {
      const openCornerSign = oppGk && oppGk.z > 720 ? -1 : 1;
      const targetCornerZ = 720 + openCornerSign * (isAwayClub ? 44 : 74);
      const shotLane = evaluatePassLaneSafety(
        world,
        player.team,
        player.x,
        player.z,
        oppGoalX,
        targetCornerZ
      );
      const closeBoxRange = isAwayChampion ? 490 : isAwayClub ? 360 : 455;
      const hasOpenShot =
        distToOppGoal < closeBoxRange || shotLane.blockage < 0.72;
      if (hasOpenShot) {
        const windup = isAwayChampion ? 0.14 : isAwayClub ? 0.3 : 0.19;
        player.telegraphType = 'power_shot';
        player.telegraphMax = windup;
        player.telegraphTimer = windup;
        player.telegraphTargetX = oppGoalX;
        player.telegraphTargetZ = targetCornerZ;
        return;
      }
    }

    // 2B. Goalkeeper always distributes crisply to an open outfield teammate
    if (player.role === 'GK') {
      const safeOut = world.players
        .filter(
          (m) =>
            m.team === player.team &&
            m.id !== player.id &&
            !m.sentOff &&
            m.role !== 'GK'
        )
        .map((m) => {
          const lane = evaluatePassLaneSafety(
            world,
            player.team,
            player.x,
            player.z,
            m.x,
            m.z
          );
          const forwardProg = ((m.x - player.x) * attackDir) / 900;
          return {
            m,
            score:
              forwardProg * 0.75 +
              Math.min(1, lane.receiverSpace / 200) * 1.1 -
              lane.blockage * 1.8,
          };
        })
        .sort((a, b) => b.score - a.score)[0];

      const passAim = safeOut
        ? normalizeXZ(safeOut.m.x - player.x, safeOut.m.z - player.z)
        : { x: attackDir, z: 0 };
      executePass(world, player, passAim.x, passAim.z, false, events);
      return;
    }

    // 2C. Evaluate progressive passing options (wide box cutback, progressive vertical pass, or pressure release)
    const teammates = world.players.filter(
      (m) =>
        m.team === player.team &&
        m.id !== player.id &&
        !m.sentOff &&
        m.role !== 'GK'
    );
    let bestMate: PlayerEntity | null = null;
    let bestMateScore = -Infinity;
    let bestMateProgressGain = 0;
    let bestMateDistGoal = Infinity;
    let bestMateShouldLob = false;

    for (const m of teammates) {
      const dist = distanceXZ(player.x, player.z, m.x, m.z);
      if (dist < 130 || dist > 980) continue;
      const lane = evaluatePassLaneSafety(
        world,
        player.team,
        player.x,
        player.z,
        m.x,
        m.z
      );
      const mateDistGoal = Math.hypot(oppGoalX - m.x, 720 - m.z);
      const progressGain = (distToOppGoal - mateDistGoal) / 380;
      const spaceScore = Math.min(1.15, lane.receiverSpace / 170);
      const centralBoxBonus =
        mateDistGoal < 440 && Math.abs(m.z - 720) < 165 ? 0.95 : 0;
      const score =
        progressGain * 1.6 +
        spaceScore * 0.85 +
        centralBoxBonus -
        lane.blockage * 2.15;

      if (score > bestMateScore) {
        bestMateScore = score;
        bestMate = m;
        bestMateProgressGain = progressGain;
        bestMateDistGoal = mateDistGoal;
        bestMateShouldLob =
          dist > 340 &&
          lane.blockage > 0.35 &&
          (m.x - player.x) * attackDir > 180 &&
          lane.receiverSpace > 125;
      }
    }

    const pressThreshold = isAwayChampion ? 142 : isAwayClub ? 96 : 126;
    const underPressure = nearestOpp.d < pressThreshold;
    const isWideCutback =
      bestMate !== null &&
      Math.abs(player.z - 720) > 195 &&
      distToOppGoal < 700 &&
      bestMateDistGoal < 460 &&
      Math.abs(bestMate.z - 720) < 185 &&
      bestMateScore > 0.9;
    // Prevent sterile midfield ping-pong: only make unpressured passes that genuinely advance the attack!
    const progressivePassRate = isAwayChampion ? 1.65 : isAwayClub ? 0.85 : 1.35;
    const pressurePassRate = isAwayChampion ? 5.5 : isAwayClub ? 2.4 : 4.2;

    if (
      bestMate &&
      ((underPressure &&
        bestMateScore > 0.35 &&
        Math.random() < pressurePassRate * dt) ||
        (isWideCutback && Math.random() < 4.5 * dt) ||
        (bestMateProgressGain > 0.28 &&
          bestMateScore > 1.15 &&
          distToOppGoal > 460 &&
          Math.random() < progressivePassRate * dt))
    ) {
      const pDir = normalizeXZ(bestMate.x - player.x, bestMate.z - player.z);
      executePass(world, player, pDir.x, pDir.z, bestMateShouldLob, events);
      return;
    }

    // 2D. Direct, Incisive Evasive Dribbling toward the shooting corridor, sidestepping frontal defenders
    const targetX = oppGoalX - attackDir * 210;
    let targetZ = 720 + (player.z - 720) * 0.4;
    if (player.archetype === 'rapid_winger') {
      const nearBox = Math.abs(oppGoalX - player.x) < 620;
      targetZ = nearBox ? 720 + Math.sign(player.z - 720) * 85 : player.homeZ * 0.8 + 720 * 0.2;
    } else if (player.archetype === 'playmaker_orbit' && distToOppGoal > 720) {
      targetZ = 720 + Math.sin(world.elapsedSeconds * 1.4 + player.number) * 155;
    }

    let rawDirX = targetX - player.x;
    let rawDirZ = targetZ - player.z;

    // Lateral evasion around an approaching defender directly ahead
    if (nearestOpp.p && nearestOpp.d < 195) {
      const toOppX = nearestOpp.p.x - player.x;
      const toOppZ = nearestOpp.p.z - player.z;
      const inFront = toOppX * attackDir > -10;
      if (inFront) {
        const dodgeSign =
          Math.abs(toOppZ) < 12
            ? player.z > 720
              ? -1
              : 1
            : toOppZ > 0
              ? -1
              : 1;
        const evadeMult = isAwayChampion ? 295 : isAwayClub ? 160 : 215;
        const evadeWeight = (1 - nearestOpp.d / 195) * evadeMult;
        rawDirZ += dodgeSign * evadeWeight;
      }
    }

    const dir = normalizeXZ(rawDirX, rawDirZ);
    const wantsSprint =
      (player.archetype === 'rapid_winger' ||
        distToOppGoal < 900 ||
        nearestOpp.d > 145) &&
      player.stamina > 22;
    updatePlayerStamina(player, true, wantsSprint, dt);
    const dribbleSprintBoost = isAwayChampion ? 1.21 : isAwayClub ? 1.04 : 1.13;
    const speed =
      player.baseSpeed *
      difficultySpeedMult *
      (player.isSprinting ? dribbleSprintBoost : 0.96);
    applyPlayerMomentumAndTurning(player, dir.x, dir.z, speed, true, dt);
    return;
  }

  // Case 3: Off-ball movement — compact formation shifting, forward support runs & coordinated pressing
  const ballOwner = world.players.find((p) => p.id === ball.ownerId) ?? null;
  const teamHasBall = ballOwner?.team === player.team;
  const distToBall = distanceXZ(player.x, player.z, ball.x, ball.z);

  // Unit formation shift relative to ball X/Z so lines stay compact
  const ballShiftX = (ball.x - 1200) * 0.36;
  const ballShiftZ = (ball.z - 720) * 0.3;

  let desiredX = player.homeX + mentalityShiftX + ballShiftX;
  let desiredZ = player.homeZ + ballShiftZ;
  let wantsSprint = false;

  switch (player.archetype) {
    case 'sweeper_keeper': {
      // Responsive goalkeeper shot-stopping reaction zone (420 units on pro/champion, 350 on club)
      const gkReactDist = isAwayClub ? 350 : 420;
      if (
        ball.ownerId === null &&
        ((ownGoalX === world.fieldLeft &&
          ball.vx < -320 &&
          ball.x < world.fieldLeft + gkReactDist) ||
          (ownGoalX === world.fieldRight &&
            ball.vx > 320 &&
            ball.x > world.fieldRight - gkReactDist))
      ) {
        const tToLine = (player.x - ball.x) / ball.vx;
        if (tToLine > 0.03 && tToLine < 0.78) {
          const predZ = ball.z + ball.vz * tToLine;
          if (
            predZ >= world.goalTop - 36 &&
            predZ <= world.goalBottom + 36 &&
            Math.abs(predZ - player.z) > 12
          ) {
            const diveSpeed = isAwayChampion ? 282 : isAwayClub ? 215 : 255;
            player.telegraphType = 'keeper_dive';
            player.telegraphMax = 0.44;
            player.telegraphTimer = 0.44;
            player.telegraphTargetX = ownGoalX + attackDir * 24;
            player.telegraphTargetZ = Math.max(
              world.goalTop + 14,
              Math.min(world.goalBottom - 14, predZ)
            );
            player.vz = Math.sign(player.telegraphTargetZ - player.z) * diveSpeed;
            return;
          }
        }
      }

      // Narrow the shooting angle when an opposing carrier approaches the box
      const distBallToOwnGoal = Math.hypot(ball.x - ownGoalX, ball.z - 720);
      const stepOutDist =
        !teamHasBall && distBallToOwnGoal < 380
          ? 64
          : !teamHasBall && distBallToOwnGoal < 560
            ? 50
            : 40;
      desiredX = ownGoalX + attackDir * stepOutDist;
      const clampedBallZ = Math.max(
        world.goalTop + 20,
        Math.min(world.goalBottom - 20, ball.z)
      );
      desiredZ = 720 * 0.38 + clampedBallZ * 0.62;
      break;
    }

    case 'pressing_stopper': {
      const ballInDefZone =
        ownGoalX === world.fieldLeft ? ball.x < 1020 : ball.x > 1380;

      if (
        !teamHasBall &&
        ((isDesignatedPresser && distToBall < 620) ||
          (isSecondaryPresser && ballInDefZone && distToBall < 420))
      ) {
        // Approach from goal-side to cut off shots cleanly
        desiredX = ball.x - attackDir * 20;
        desiredZ = ball.z;
        wantsSprint = distToBall < 360 && player.stamina > 22;

        if (
          ballOwner &&
          ballOwner.team !== player.team &&
          distToBall < 115 &&
          player.tackleState === 'none'
        ) {
          // Only slide-tackle from frontal/side angles so AI defends cleanly instead of reckless fouls from behind
          const toCarrier = normalizeXZ(
            ballOwner.x - player.x,
            ballOwner.z - player.z
          );
          const behindDot =
            toCarrier.x * ballOwner.facingX + toCarrier.z * ballOwner.facingZ;
          const tackleChance = isAwayChampion ? 4.4 : isAwayClub ? 2.2 : 3.5;
          if (behindDot < 0.38 && Math.random() < tackleChance * dt) {
            const windup = isAwayChampion ? 0.16 : isAwayClub ? 0.28 : 0.2;
            player.telegraphType = 'slide_tackle';
            player.telegraphMax = windup;
            player.telegraphTimer = windup;
            player.telegraphTargetX = ball.x + ballOwner.vx * windup * 0.55;
            player.telegraphTargetZ = ball.z + ballOwner.vz * windup * 0.55;
            return;
          }
        }
      } else if (teamHasBall) {
        // Push defensive line up to support midfield possession while holding width
        desiredX = player.homeX + mentalityShiftX + (ball.x - 1200) * 0.4;
        desiredZ = player.homeZ + (ball.z - 720) * 0.22;
      } else {
        // Track dangerous opponent attackers near own penalty area, otherwise hold compact back line
        const threatAttacker = world.players
          .filter(
            (o) =>
              o.team !== player.team &&
              !o.sentOff &&
              o.role !== 'GK' &&
              Math.abs(o.x - ownGoalX) < 760
          )
          .sort(
            (a, b) =>
              distanceXZ(a.x, a.z, player.x, player.z) -
              distanceXZ(b.x, b.z, player.x, player.z)
          )[0];

        if (threatAttacker && distanceXZ(threatAttacker.x, threatAttacker.z, player.homeX, player.homeZ) < 420) {
          desiredX = threatAttacker.x - attackDir * 36;
          desiredZ = threatAttacker.z * 0.8 + 720 * 0.2;
          wantsSprint =
            distanceXZ(player.x, player.z, desiredX, desiredZ) > 90 &&
            player.stamina > 28;
        } else {
          desiredX = player.homeX + mentalityShiftX + (ball.x - 1200) * 0.34;
          desiredZ = player.homeZ * 0.65 + ball.z * 0.35;
        }
      }
      break;
    }

    case 'playmaker_orbit': {
      if (!teamHasBall && isDesignatedPresser) {
        desiredX = ball.x - attackDir * 14;
        desiredZ = ball.z;
        wantsSprint = distToBall < 360 && player.stamina > 24;
      } else if (!teamHasBall && isSecondaryPresser && distToBall < 460) {
        // Secondary presser cuts the central forward passing lane between ball and goal
        desiredX = ball.x - attackDir * 110;
        desiredZ = ball.z * 0.65 + 720 * 0.35;
        wantsSprint = distToBall > 140 && player.stamina > 30;
      } else if (teamHasBall) {
        // Dynamic midfield support run into open half-space pockets for 1-2 triangles
        desiredX = Math.max(
          world.fieldLeft + 180,
          Math.min(
            world.fieldRight - 180,
            ball.x + attackDir * 245 + mentalityShiftX * 0.5
          )
        );
        desiredZ =
          player.homeZ +
          Math.sin(world.elapsedSeconds * 1.4 + player.number) * 95;
        wantsSprint =
          player.stamina > 36 && Math.abs(desiredX - player.x) > 145;
      } else {
        desiredX = player.homeX + mentalityShiftX + (ball.x - 1200) * 0.38;
        desiredZ = player.homeZ * 0.7 + ball.z * 0.3;
      }
      break;
    }

    case 'rapid_winger': {
      if (teamHasBall) {
        // Explosive overlapping wing run into open channels behind the fullback
        desiredX = Math.max(
          world.fieldLeft + 185,
          Math.min(
            world.fieldRight - 185,
            ball.x + attackDir * 350 + mentalityShiftX * 0.6
          )
        );
        const cutInsideNearBox = Math.abs(oppGoalX - ball.x) < 520;
        desiredZ = cutInsideNearBox
          ? 720 + (player.homeZ - 720) * 0.48
          : player.homeZ;
        wantsSprint =
          player.stamina > 30 && Math.abs(desiredX - player.x) > 125;
      } else if (isDesignatedPresser) {
        desiredX = ball.x - attackDir * 14;
        desiredZ = ball.z;
        wantsSprint = distToBall < 340 && player.stamina > 24;
      } else if (isSecondaryPresser && distToBall < 420) {
        desiredX = ball.x - attackDir * 95;
        desiredZ = ball.z * 0.6 + player.homeZ * 0.4;
      } else {
        desiredX = player.homeX + mentalityShiftX + (ball.x - 1200) * 0.35;
        desiredZ = player.homeZ + (ball.z - 720) * 0.2;
      }
      break;
    }

    case 'clinical_striker': {
      if (!teamHasBall && isDesignatedPresser) {
        desiredX = ball.x;
        desiredZ = ball.z;
        wantsSprint = distToBall < 340 && player.stamina > 24;
      } else if (teamHasBall) {
        // Dart forward onto the shoulder of the last defender looking for through-balls & box cutbacks
        desiredX = Math.max(
          world.fieldLeft + 180,
          Math.min(
            world.fieldRight - 180,
            ball.x + attackDir * 330 + mentalityShiftX * 0.5
          )
        );
        desiredZ = 720 + Math.cos(world.elapsedSeconds * 1.35) * 135;
        wantsSprint =
          player.stamina > 30 && Math.abs(desiredX - player.x) > 120;
      } else {
        desiredX = player.homeX + mentalityShiftX + (ball.x - 1200) * 0.32;
        desiredZ = 720 + (ball.z - 720) * 0.3;
      }
      break;
    }
  }

  desiredX = Math.max(
    world.fieldLeft + 24,
    Math.min(world.fieldRight - 24, desiredX)
  );
  desiredZ = Math.max(
    world.fieldTop + 24,
    Math.min(world.fieldBottom - 24, desiredZ)
  );

  const dx = desiredX - player.x;
  const dz = desiredZ - player.z;
  const dist = Math.hypot(dx, dz);

  if (dist > 12) {
    const dir = { x: dx / dist, z: dz / dist };
    updatePlayerStamina(player, true, wantsSprint, dt);
    const arrivalScale = isDesignatedPresser ? 1.0 : Math.min(1, dist / 42);
    const speed =
      player.baseSpeed *
      difficultySpeedMult *
      (player.isSprinting ? 1.2 : 0.94) *
      arrivalScale;
    applyPlayerMomentumAndTurning(player, dir.x, dir.z, speed, false, dt);
  } else {
    updatePlayerStamina(player, false, false, dt);
    applyPlayerMomentumAndTurning(player, 0, 0, 0, false, dt);
    const toBall = normalizeXZ(ball.x - player.x, ball.z - player.z);
    if (toBall.x !== 0 || toBall.z !== 0) {
      const faceBlend = expLerpFactor(10.0, dt);
      const blended = normalizeXZ(
        player.facingX + (toBall.x - player.facingX) * faceBlend,
        player.facingZ + (toBall.z - player.facingZ) * faceBlend
      );
      player.facingX = blended.x || toBall.x;
      player.facingZ = blended.z || toBall.z;
    }
  }
}

/**
 * Smooths the world camera anchor (cameraX, cameraZ) toward a target position using
 * exponential damping, a small ball-movement deadzone, and a capped max pan speed so long
 * passes and slide tackles never cause jerky camera whips.
 */
export function updateBroadcastCameraAnchor(
  world: WorldState,
  rawTargetX: number,
  rawTargetZ: number,
  dt: number,
  useDeadzone = true
): void {
  const dx = rawTargetX - world.cameraX;
  const dz = rawTargetZ - world.cameraZ;
  const dist = Math.hypot(dx, dz);

  if (useDeadzone && dist <= CAMERA_DEADZONE_RADIUS) {
    return;
  }

  const effectiveDist = useDeadzone
    ? Math.max(0, dist - CAMERA_DEADZONE_RADIUS)
    : dist;
  const dirX = dist > 1e-5 ? dx / dist : 0;
  const dirZ = dist > 1e-5 ? dz / dist : 0;

  // Exponential damping step
  const dampFactor = expLerpFactor(5.8, dt);
  const desiredStep = effectiveDist * dampFactor;

  // Cap maximum pan speed (units/sec) to eliminate sudden camera whips on long passes
  const maxStep = CAMERA_MAX_PAN_SPEED * dt;
  const actualStep = Math.min(desiredStep, maxStep);

  world.cameraX += dirX * actualStep;
  world.cameraZ += dirZ * actualStep;
}

// Main 3D simulation tick (designed to be called at FIXED_DT = 1/60s inside an accumulator loop, or directly in tests)
export function stepWorld(
  world: WorldState,
  input: InputState,
  rawDt: number,
  events?: SimulationEvents
): { isMatchOver: boolean; isHalfTime?: boolean } {
  const dt = clampDt(rawDt);

  // Decay camera trauma, zoom boost, net ripples, LED banner override & Broadcast Popup in real dt
  world.cameraTrauma = Math.max(0, world.cameraTrauma - 1.9 * dt);
  world.cameraZoomBoost = Math.max(0, world.cameraZoomBoost - 1.4 * dt);
  world.netRippleLeft = Math.max(0, world.netRippleLeft - 2.4 * dt);
  world.netRippleRight = Math.max(0, world.netRippleRight - 2.4 * dt);

  if (world.outBannerTimer > 0) {
    world.outBannerTimer = Math.max(0, world.outBannerTimer - dt);
    if (world.outBannerTimer === 0) {
      world.outBannerText = null;
    }
  }

  if (world.ledBannerTimer > 0) {
    world.ledBannerTimer = Math.max(0, world.ledBannerTimer - dt);
    if (world.ledBannerTimer === 0) {
      world.ledBannerMode = 'DEFAULT';
    }
  }

  if (world.broadcastPopup) {
    world.broadcastPopup.timer -= dt;
    if (world.broadcastPopup.timer <= 0) {
      world.broadcastPopup = null;
    }
  }

  if (world.crowdEmotionTimer > 0) {
    world.crowdEmotionTimer = Math.max(0, world.crowdEmotionTimer - dt);
  } else {
    // Live dynamic crowd tension when ball enters either penalty area
    const inAnyBox =
      isInsidePenaltyBox(world, 'home', world.ball.x, world.ball.z) ||
      isInsidePenaltyBox(world, 'away', world.ball.x, world.ball.z);
    world.crowdEmotion = inAnyBox ? 'TENSE' : 'CALM';
  }

  // Update zero-GC 3D particles with time-based exponential drag
  const particleDrag = expDecayFactor(3.7, dt);
  for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
    const p = world.particles[i];
    if (!p.active) continue;
    p.life += dt;
    if (p.life >= p.maxLife) {
      p.active = false;
      continue;
    }
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.y = Math.max(0, p.y + p.vy * dt);
    p.vy -= 290 * dt;
    p.vx *= particleDrag;
    p.vz *= particleDrag;
    p.alpha = 1 - p.life / p.maxLife;
  }

  if (world.latestCommentary) {
    world.latestCommentary.timer = Math.max(
      0,
      world.latestCommentary.timer - dt
    );
  }

  // If currently paused at HALF_TIME or FULL_TIME, freeze simulation
  if (world.matchPhase === 'HALF_TIME') {
    return { isMatchOver: false, isHalfTime: true };
  }
  if (world.matchPhase === 'FULL_TIME') {
    return { isMatchOver: true };
  }

  // 0A. Handle 3.0-second VAR Check Cutaway (Suspenseful Crowd Hush -> Virtual Calibration Lines -> Referee Verdict)
  if (world.varCheck.active) {
    world.matchPhase = 'VAR_CHECK';
    world.varCheck.timer -= dt;
    world.crowdEmotion = 'TENSE';
    world.ledBannerMode = 'VAR_CHECK';

    // Decelerate all players & ball smoothly during VAR check pause
    const varDecay = expDecayFactor(10.0, dt);
    world.ball.vx *= varDecay;
    world.ball.vz *= varDecay;
    world.ball.vy = 0;
    for (const p of world.players) {
      if (p.sentOff) continue;
      p.vx *= varDecay;
      p.vz *= varDecay;
      const toRef = normalizeXZ(world.referee.x - p.x, world.referee.z - p.z);
      p.headLookX = toRef.x;
      p.headLookZ = toRef.z;
    }

    updateBroadcastCameraAnchor(
      world,
      world.varCheck.incidentX,
      world.varCheck.incidentZ,
      dt,
      false
    );

    if (!world.varCheck.decisionRevealed && world.varCheck.timer <= 0.95) {
      world.varCheck.decisionRevealed = true;
      const confirmed =
        world.varCheck.decision === 'goal_awarded' ||
        world.varCheck.decision === 'penalty_awarded';
      events?.onVarDecision?.(confirmed);

      if (world.varCheck.decision === 'goal_awarded') {
        pushCommentary(
          world,
          `VAR VERDICT: ONSIDE — GOAL STANDS! ${world.varCheck.subjectPlayerName} timed the run to perfection!`,
          'goal',
          events
        );
      } else if (world.varCheck.decision === 'no_goal_offside') {
        pushCommentary(
          world,
          `VAR VERDICT: NO GOAL — OFFSIDE! ${world.varCheck.subjectPlayerName} was a fraction beyond the last defender!`,
          'var_check',
          events
        );
      } else if (world.varCheck.decision === 'penalty_awarded') {
        pushCommentary(
          world,
          `VAR VERDICT: PENALTY KICK CONFIRMED! Contact was inside the 18-yard line!`,
          'var_check',
          events
        );
      } else {
        pushCommentary(
          world,
          `VAR VERDICT: OUTSIDE THE BOX! Free kick awarded right on the edge of the penalty area.`,
          'var_check',
          events
        );
      }
    }

    if (world.varCheck.timer <= 0) {
      world.varCheck.active = false;
      events?.onWhistle?.();
      if (world.varCheck.checkType === 'borderline_penalty') {
        const isPen = world.varCheck.decision === 'penalty_awarded';
        setupSetPiece(
          world,
          world.varCheck.subjectTeam,
          world.varCheck.incidentX,
          world.varCheck.incidentZ,
          isPen
        );
      } else if (world.varCheck.decision === 'no_goal_offside') {
        const defTeam: TeamId =
          world.varCheck.subjectTeam === 'home' ? 'away' : 'home';
        setupSetPiece(
          world,
          defTeam,
          world.varCheck.defenderLineX,
          world.varCheck.incidentZ,
          false
        );
      } else {
        // Goal stands -> transition to Goal Celebration or Kickoff
        world.matchPhase = 'GOAL_CELEBRATION';
        world.celebration.active = true;
        world.celebration.timer = 2.8;
        world.celebration.promptTimer =
          world.varCheck.subjectTeam === 'home' ? 2.0 : 0;
        world.celebration.choiceMade = world.varCheck.subjectTeam !== 'home';
        world.celebration.freeSprintActive = false;
        events?.onGoal?.(world.varCheck.subjectTeam);
      }
    }
    return { isMatchOver: false };
  }

  // 0B. Handle Multi-Angle 0.5x Slow-Motion Goal Replay (Skippable with Space / Enter, camera angle switch with V / C)
  if (world.goalReplay.active) {
    world.matchPhase = 'GOAL_REPLAY';
    if (
      input.justPressed.has('Space') ||
      input.justPressed.has('Enter') ||
      input.mouseJustPressed
    ) {
      skipGoalReplay(world, events);
      return { isMatchOver: false };
    }
    if (input.justPressed.has('KeyV') || input.justPressed.has('KeyC')) {
      toggleReplayCameraAngle(world);
    }

    const frames = world.goalReplay.frames;
    if (frames.length < 2) {
      skipGoalReplay(world, events);
      return { isMatchOver: false };
    }

    // Advance playhead in 0.5x slow motion (30 frames per second against 60Hz recorded buffer)
    world.goalReplay.playhead += dt * 60 * world.goalReplay.playbackRate;

    // Auto-switch from Touchline build-up camera to Behind-the-Net camera for the final 45% of the goal replay
    const progressRatio =
      world.goalReplay.playhead / Math.max(1, frames.length - 1);
    if (
      progressRatio >= 0.55 &&
      progressRatio - (dt * 60 * world.goalReplay.playbackRate) / Math.max(1, frames.length - 1) < 0.55
    ) {
      world.goalReplay.cameraAngle = 'behind_net';
    }

    if (world.goalReplay.playhead >= frames.length - 1) {
      skipGoalReplay(world, events);
      return { isMatchOver: false };
    }

    const idx0 = Math.max(
      0,
      Math.min(frames.length - 2, Math.floor(world.goalReplay.playhead))
    );
    const idx1 = Math.min(frames.length - 1, idx0 + 1);
    const frac = world.goalReplay.playhead - idx0;
    applyReplayFrameToWorld(world, frames[idx0], frames[idx1], frac);
    return { isMatchOver: false };
  }

  // 1. Handle Goal Celebration Cutscene (3.2s) with 2s Interactive Picker ([1]/[2]/[3] or Free Sprint to Corner Flag), Spaced Teammate Huddle, Settled Ball & Conceding Slump
  if (world.celebration.active) {
    world.matchPhase = 'GOAL_CELEBRATION';
    world.celebration.timer -= dt;
    world.celebration.promptTimer = Math.max(
      0,
      world.celebration.promptTimer - dt
    );

    // Interactive Celebration Picker during the 2-second window after a home goal
    if (
      world.celebration.scoringTeam === 'home' &&
      world.celebration.promptTimer > 0 &&
      !world.celebration.choiceMade
    ) {
      if (input.justPressed.has('Digit1')) {
        selectGoalCelebrationStyle(world, 'knee_slide');
      } else if (input.justPressed.has('Digit2')) {
        selectGoalCelebrationStyle(world, 'fist_pump');
      } else if (input.justPressed.has('Digit3')) {
        selectGoalCelebrationStyle(world, 'shush');
      }
    }

    // Check if the player wants to sprint freely toward the corner flag with WASD / Arrow keys
    let rawMoveX = 0;
    let rawMoveZ = 0;
    if (world.celebration.scoringTeam === 'home') {
      if (input.held.has('KeyA') || input.held.has('ArrowLeft')) rawMoveX -= 1;
      if (input.held.has('KeyD') || input.held.has('ArrowRight')) rawMoveX += 1;
      if (input.held.has('KeyW') || input.held.has('ArrowUp')) rawMoveZ -= 1;
      if (input.held.has('KeyS') || input.held.has('ArrowDown')) rawMoveZ += 1;
    }
    const freeMoveDir = mapInputToWorldDirection(
      rawMoveX,
      rawMoveZ,
      world.cameraMode
    );
    const hasFreeMoveInput = Math.hypot(freeMoveDir.x, freeMoveDir.z) > 0.15;
    if (hasFreeMoveInput && !world.celebration.choiceMade) {
      world.celebration.freeSprintActive = true;
      world.celebration.timer = Math.max(world.celebration.timer, 1.15);
    }

    // Allow quick-skipping celebration directly into the 0.5x slow-motion replay with Space / Enter (unless freely sprinting)
    if (
      !world.celebration.freeSprintActive &&
      world.celebration.timer < 2.5 &&
      (input.justPressed.has('Space') || input.justPressed.has('Enter'))
    ) {
      world.celebration.timer = 0;
    }

    // Settle the ball naturally onto the turf inside the goal net (never floating mid-air)
    const scoringGoalX = getTeamOppGoalX(world, world.celebration.scoringTeam);
    const netDamp = expDecayFactor(6.5, dt);
    world.ball.vx *= netDamp;
    world.ball.vz *= netDamp;
    world.ball.x += world.ball.vx * dt;
    world.ball.z += world.ball.vz * dt;
    if (world.ball.y > 0 || world.ball.vy !== 0) {
      world.ball.vy -= 520 * dt;
      world.ball.y += world.ball.vy * dt;
      if (world.ball.y <= 0) {
        world.ball.y = 0;
        world.ball.vy = Math.abs(world.ball.vy) > 35 ? -world.ball.vy * 0.24 : 0;
      }
    }
    if (scoringGoalX === world.fieldRight) {
      world.ball.x = Math.max(
        world.fieldRight + 8,
        Math.min(world.fieldRight + world.goalDepth - 8, world.ball.x)
      );
    } else {
      world.ball.x = Math.min(
        world.fieldLeft - 8,
        Math.max(world.fieldLeft - world.goalDepth + 8, world.ball.x)
      );
    }
    world.ball.z = Math.max(
      world.goalTop + 10,
      Math.min(world.goalBottom - 10, world.ball.z)
    );
    if (Math.hypot(world.ball.vx, world.ball.vz) < 4) {
      world.ball.vx = 0;
      world.ball.vz = 0;
    }

    // Smoothly bring referee to a standing stop observing the goal (no treadmill running in place)
    const refCelDecay = expDecayFactor(10.0, dt);
    world.referee.vx *= refCelDecay;
    world.referee.vz *= refCelDecay;
    world.referee.x += world.referee.vx * dt;
    world.referee.z += world.referee.vz * dt;
    if (Math.hypot(world.referee.vx, world.referee.vz) < 4) {
      world.referee.vx = 0;
      world.referee.vz = 0;
    }

    const scorer = world.players.find(
      (p) => p.id === world.celebration.scorerId
    );
    const celStopDecay = expDecayFactor(9.5, dt);
    const velBlend = expLerpFactor(9.5, dt);
    let teammateSlotIdx = 0;

    for (const p of world.players) {
      if (p.sentOff) continue;
      p.tackleState = 'none';
      p.telegraphType = 'none';
      p.kickSwingTimer = Math.max(0, p.kickSwingTimer - dt);

      if (p.id === scorer?.id) {
        if (world.celebration.freeSprintActive && !world.celebration.choiceMade) {
          // Player-controlled free celebration sprint toward the corner flag while camera zooms in
          p.emotionState = 'celebrate_airplane';
          if (hasFreeMoveInput) {
            const sprintBoost =
              input.held.has('ShiftLeft') || input.held.has('ShiftRight')
                ? 275
                : 232;
            p.isSprinting = true;
            p.vx += (freeMoveDir.x * sprintBoost - p.vx) * velBlend;
            p.vz += (freeMoveDir.z * sprintBoost - p.vz) * velBlend;
            const spd = Math.hypot(p.vx, p.vz);
            if (spd > 10) {
              p.facingX = p.vx / spd;
              p.facingZ = p.vz / spd;
            }
            p.x += p.vx * dt;
            p.z += p.vz * dt;
            p.gaitPhase = (p.gaitPhase + spd * dt * 0.15) % (Math.PI * 2);
          } else {
            p.isSprinting = false;
            p.vx *= celStopDecay;
            p.vz *= celStopDecay;
            p.x += p.vx * dt;
            p.z += p.vz * dt;
            if (Math.hypot(p.vx, p.vz) < 6) {
              p.vx = 0;
              p.vz = 0;
            }
          }
        } else if (world.celebration.style === 'celebrate_knee_slide') {
          // Decelerating knee slide across the turf inside safe pitch bounds
          const slideDecay = expDecayFactor(1.55, dt);
          p.vx *= slideDecay;
          p.vz *= slideDecay;
          p.x += p.vx * dt;
          p.z += p.vz * dt;
          if (Math.hypot(p.vx, p.vz) < 8) {
            p.vx = 0;
            p.vz = 0;
          }
          if (Math.hypot(p.vx, p.vz) > 45 && Math.random() < 0.65) {
            spawnParticles(world, p.x, 1, p.z, 2, {
              color: world.weather === 'rain' ? '#BAE6FD' : '#34D399',
              speedMin: 35,
              speedMax: 110,
              dirX: -p.facingX,
              dirZ: -p.facingZ,
              spread: 1.1,
              shape: world.weather === 'rain' ? 'circle' : 'blade',
            });
          }
        } else if (world.celebration.style === 'celebrate_airplane') {
          // Sprint smoothly toward nearest corner flag and decelerate cleanly on arrival (zero corner oscillation)
          const targetCornerX =
            scoringGoalX === world.fieldRight
              ? world.fieldRight - 82
              : world.fieldLeft + 82;
          const targetCornerZ =
            p.z < 720 ? world.fieldTop + 82 : world.fieldBottom - 82;
          const dxC = targetCornerX - p.x;
          const dzC = targetCornerZ - p.z;
          const distC = Math.hypot(dxC, dzC);
          if (distC > 48) {
            const dir = { x: dxC / distC, z: dzC / distC };
            const targetSpd = Math.min(215, distC * 3.1);
            p.vx += (dir.x * targetSpd - p.vx) * velBlend;
            p.vz += (dir.z * targetSpd - p.vz) * velBlend;
            const spd = Math.hypot(p.vx, p.vz);
            if (spd > 10) {
              p.facingX = p.vx / spd;
              p.facingZ = p.vz / spd;
            }
            p.x += p.vx * dt;
            p.z += p.vz * dt;
            p.gaitPhase = (p.gaitPhase + spd * dt * 0.15) % (Math.PI * 2);
          } else {
            p.vx *= celStopDecay;
            p.vz *= celStopDecay;
            p.x += p.vx * dt;
            p.z += p.vz * dt;
            if (Math.hypot(p.vx, p.vz) < 6) {
              p.vx = 0;
              p.vz = 0;
            }
          }
        } else if (world.celebration.style === 'celebrate_shush') {
          // Proud, calm crowd-facing shush stance gliding smoothly to a halt facing the stadium stands
          p.vx *= expDecayFactor(4.2, dt);
          p.vz *= expDecayFactor(4.2, dt);
          p.x += p.vx * dt;
          p.z += p.vz * dt;
          const spd = Math.hypot(p.vx, p.vz);
          if (spd < 5) {
            p.vx = 0;
            p.vz = 0;
          } else {
            p.gaitPhase = (p.gaitPhase + spd * dt * 0.12) % (Math.PI * 2);
          }
          // Turn smoothly toward the stadium stand (near touchline crowd)
          const standDir = normalizeXZ(0, p.z < 720 ? -1 : 1);
          p.facingX += (standDir.x - p.facingX) * Math.min(1, dt * 6);
          p.facingZ += (standDir.z - p.facingZ) * Math.min(1, dt * 6);
          const fNorm = normalizeXZ(p.facingX, p.facingZ);
          if (fNorm.x !== 0 || fNorm.z !== 0) {
            p.facingX = fNorm.x;
            p.facingZ = fNorm.z;
          }
          p.headLookX = p.facingX;
          p.headLookZ = p.facingZ;
        } else {
          // Jump & Fist-pump celebration
          p.vx *= celStopDecay;
          p.vz *= celStopDecay;
          p.x += p.vx * dt;
          p.z += p.vz * dt;
          if (Math.hypot(p.vx, p.vz) < 5) {
            p.vx = 0;
            p.vz = 0;
          }
        }
      } else if (
        p.team === world.celebration.scoringTeam &&
        scorer &&
        p.role !== 'GK'
      ) {
        // Assign each scoring teammate a distinct radial huddle slot around the scorer (no stacking or snapping)
        const slotIdx = teammateSlotIdx++;
        const ring = Math.floor(slotIdx / 5);
        const slotAngle = (slotIdx % 5) * ((Math.PI * 2) / 5) + ring * 0.55;
        const slotRadius = 54 + ring * 34;
        const slotX = Math.max(
          world.fieldLeft + 36,
          Math.min(
            world.fieldRight - 36,
            scorer.x + Math.cos(slotAngle) * slotRadius
          )
        );
        const slotZ = Math.max(
          world.fieldTop + 36,
          Math.min(
            world.fieldBottom - 36,
            scorer.z + Math.sin(slotAngle) * slotRadius
          )
        );
        const dx = slotX - p.x;
        const dz = slotZ - p.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 14) {
          const dir = { x: dx / dist, z: dz / dist };
          const targetSpd = Math.min(215, dist * 3.4);
          p.vx += (dir.x * targetSpd - p.vx) * velBlend;
          p.vz += (dir.z * targetSpd - p.vz) * velBlend;
          const spd = Math.hypot(p.vx, p.vz);
          if (spd > 12) {
            p.facingX = p.vx / spd;
            p.facingZ = p.vz / spd;
          }
          p.x += p.vx * dt;
          p.z += p.vz * dt;
          p.gaitPhase = (p.gaitPhase + spd * dt * 0.15) % (Math.PI * 2);
        } else {
          p.vx *= celStopDecay;
          p.vz *= celStopDecay;
          p.x += p.vx * dt;
          p.z += p.vz * dt;
          if (Math.hypot(p.vx, p.vz) < 5) {
            p.vx = 0;
            p.vz = 0;
          }
          const toScorer = normalizeXZ(scorer.x - p.x, scorer.z - p.z);
          if (toScorer.x !== 0 || toScorer.z !== 0) {
            p.facingX = toScorer.x;
            p.facingZ = toScorer.z;
          }
        }
        p.headLookX = scorer.x - p.x;
        p.headLookZ = scorer.z - p.z;
      } else {
        // Scoring GK and conceding team decelerate smoothly to rest
        p.vx *= celStopDecay;
        p.vz *= celStopDecay;
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        if (Math.hypot(p.vx, p.vz) < 4) {
          p.vx = 0;
          p.vz = 0;
        }
      }

      // Strictly clamp all celebrating players inside visible pitch bounds
      p.x = Math.max(
        world.fieldLeft + 24,
        Math.min(world.fieldRight - 24, p.x)
      );
      p.z = Math.max(
        world.fieldTop + 24,
        Math.min(world.fieldBottom - 24, p.z)
      );
      p.y = 0;
    }

    // Gentle player-to-player separation during celebration huddle so teammates never clip inside each other
    const celSep = expLerpFactor(14.0, dt);
    for (let i = 0; i < world.players.length; i++) {
      const a = world.players[i];
      if (a.sentOff) continue;
      for (let j = i + 1; j < world.players.length; j++) {
        const b = world.players[j];
        if (b.sentOff) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        const minSep = 28;
        if (dist > 0.01 && dist < minSep) {
          const push = Math.min((minSep - dist) * 0.4, (minSep - dist) * celSep * 1.4);
          const nx = dx / dist;
          const nz = dz / dist;
          a.x = Math.max(world.fieldLeft + 24, Math.min(world.fieldRight - 24, a.x - nx * push));
          a.z = Math.max(world.fieldTop + 24, Math.min(world.fieldBottom - 24, a.z - nz * push));
          b.x = Math.max(world.fieldLeft + 24, Math.min(world.fieldRight - 24, b.x + nx * push));
          b.z = Math.max(world.fieldTop + 24, Math.min(world.fieldBottom - 24, b.z + nz * push));
        }
      }
    }

    if (scorer) {
      updateBroadcastCameraAnchor(world, scorer.x, scorer.z, dt, false);
    }

    if (world.celebration.timer <= 0) {
      world.celebration.active = false;
      // Launch 0.5x slow-motion Multi-Angle Goal Replay from the 4.5s ring buffer!
      if (!startGoalReplay(world, 'touchline')) {
        const kickoffTeam: TeamId =
          world.celebration.scoringTeam === 'home' ? 'away' : 'home';
        resetKickoffPositions(world, kickoffTeam);
        events?.onWhistle?.();
      }
    }
    return { isMatchOver: false };
  }

  // 2. Handle 2.5s Referee Card Cutscene (Referee jogs up smoothly & raises 3D Yellow/Red card)
  if (world.cardCutscene.active) {
    world.cardCutscene.timer -= dt;
    updateReferee(world, dt);

    // Settle loose ball cleanly on grass during referee cutscene
    const cardDecay = expDecayFactor(9.5, dt);
    world.ball.vx *= cardDecay;
    world.ball.vz *= cardDecay;
    world.ball.x = Math.max(
      world.fieldLeft + 18,
      Math.min(world.fieldRight - 18, world.ball.x + world.ball.vx * dt)
    );
    world.ball.z = Math.max(
      world.fieldTop + 18,
      Math.min(world.fieldBottom - 18, world.ball.z + world.ball.vz * dt)
    );
    world.ball.y = Math.max(0, world.ball.y - 320 * dt);
    world.ball.vy = 0;

    const offender = world.players.find(
      (p) => p.id === world.cardCutscene.offenderId
    );
    for (const p of world.players) {
      if (p.sentOff) continue;
      p.tackleState = 'none';
      p.telegraphType = 'none';
      p.vx *= cardDecay;
      p.vz *= cardDecay;
      if (Math.hypot(p.vx, p.vz) < 4) {
        p.vx = 0;
        p.vz = 0;
      }
      p.x = Math.max(
        world.fieldLeft + 24,
        Math.min(world.fieldRight - 24, p.x + p.vx * dt)
      );
      p.z = Math.max(
        world.fieldTop + 24,
        Math.min(world.fieldBottom - 24, p.z + p.vz * dt)
      );
      p.y = 0;
      if (p.emotionTimer > 0) {
        p.emotionTimer = Math.max(0, p.emotionTimer - dt);
        if (p.emotionTimer === 0) p.emotionState = 'none';
      }
      const toRef = normalizeXZ(world.referee.x - p.x, world.referee.z - p.z);
      p.headLookX = toRef.x;
      p.headLookZ = toRef.z;
    }

    if (offender) {
      updateBroadcastCameraAnchor(world, offender.x, offender.z, dt, false);
    }

    if (world.cardCutscene.timer <= 0) {
      world.cardCutscene.active = false;
      if (world.cardCutscene.cardType === 'red' && offender) {
        offender.sentOff = true;
        offender.emotionState = 'concede_slump';
        if (world.activePlayerId === offender.id) {
          switchActivePlayer(world);
        }
      }
      setupSetPiece(
        world,
        world.cardCutscene.awardedTeam,
        world.cardCutscene.foulX,
        world.cardCutscene.foulZ,
        world.cardCutscene.isPenalty
      );
      events?.onWhistle?.();
    }
    return { isMatchOver: false };
  }

  // Sim-level hitstop freeze
  if (world.hitstopTimer > 0) {
    world.hitstopTimer = Math.max(0, world.hitstopTimer - dt);
    return { isMatchOver: false };
  }

  // Tactical mentality hotkeys (1, 2, 3) & Camera Toggle [C]
  if (input.justPressed.has('Digit1')) world.mentality = 'defensive';
  if (input.justPressed.has('Digit2')) world.mentality = 'balanced';
  if (input.justPressed.has('Digit3')) world.mentality = 'attacking';
  if (input.justPressed.has('KeyC')) {
    toggleCameraMode(world);
  }

  // 3. Handle Strict Set-Piece Aiming Window (FREE_KICK, PENALTY, GOAL_KICK, CORNER_KICK, THROW_IN)
  // Live physics stay frozen while the ball is stationary at the spot and players hold legal set-piece positions
  if (world.setPiece.active) {
    world.setPiece.timer -= dt;
    const taker = world.players.find((p) => p.id === world.setPiece.takerId);

    // Keep ball and all players strictly stationary at their set-piece spots
    world.ball.x = world.setPiece.x;
    world.ball.y = 0;
    world.ball.z = world.setPiece.z;
    world.ball.vx = 0;
    world.ball.vy = 0;
    world.ball.vz = 0;
    for (const p of world.players) {
      p.vx = 0;
      p.vy = 0;
      p.vz = 0;
    }

    if (taker) {
      let rawAimX = 0;
      let rawAimZ = 0;
      if (input.held.has('KeyW') || input.held.has('ArrowUp')) rawAimZ -= 1;
      if (input.held.has('KeyS') || input.held.has('ArrowDown')) rawAimZ += 1;
      if (input.held.has('KeyA') || input.held.has('ArrowLeft')) rawAimX -= 1;
      if (input.held.has('KeyD') || input.held.has('ArrowRight')) rawAimX += 1;

      if (world.setPiece.team === 'home') {
        if (rawAimX !== 0 || rawAimZ !== 0) {
          const mapped = mapInputToWorldDirection(
            rawAimX,
            rawAimZ,
            world.cameraMode
          );
          const blended = normalizeXZ(
            world.setPiece.aimDirX + mapped.x * 2.4 * dt,
            world.setPiece.aimDirZ + mapped.z * 2.4 * dt
          );
          world.setPiece.aimDirX = blended.x;
          world.setPiece.aimDirZ = blended.z;
        } else if (input.useMouseAim) {
          const toMouse = normalizeXZ(
            input.mouseWorldX - world.ball.x,
            input.mouseWorldZ - world.ball.z
          );
          if (toMouse.x !== 0 || toMouse.z !== 0) {
            world.setPiece.aimDirX = toMouse.x;
            world.setPiece.aimDirZ = toMouse.z;
          }
        }
      }

      const spFaceBlend = expLerpFactor(14.0, dt);
      const spPosBlend = expLerpFactor(10.0, dt);
      const nextFace = normalizeXZ(
        taker.facingX + (world.setPiece.aimDirX - taker.facingX) * spFaceBlend,
        taker.facingZ + (world.setPiece.aimDirZ - taker.facingZ) * spFaceBlend
      );
      taker.facingX = nextFace.x || world.setPiece.aimDirX;
      taker.facingZ = nextFace.z || world.setPiece.aimDirZ;
      const desiredTakerX = world.setPiece.x - world.setPiece.aimDirX * 16;
      const desiredTakerZ = world.setPiece.z - world.setPiece.aimDirZ * 16;
      taker.x += (desiredTakerX - taker.x) * spPosBlend;
      taker.z += (desiredTakerZ - taker.z) * spPosBlend;

      // Update highlighted target teammate for the aiming arrow
      const spTarget = findBestPassTarget(
        world,
        taker,
        world.setPiece.aimDirX,
        world.setPiece.aimDirZ
      );
      world.targetedTeammateId = spTarget ? spTarget.id : null;

      const isHumanTeam = world.setPiece.team === 'home';
      const wantsPass =
        isHumanTeam &&
        (input.justPressed.has('KeyJ') || input.justPressed.has('Space'));
      const wantsLob =
        isHumanTeam &&
        (input.justPressed.has('KeyU') || input.justPressed.has('KeyE'));
      const wantsShoot =
        isHumanTeam &&
        (input.justPressed.has('KeyK') || input.mouseJustPressed);
      const aiReadyToKick = !isHumanTeam && world.setPiece.timer <= 0;

      if (
        wantsShoot ||
        (aiReadyToKick && world.setPiece.type === 'penalty')
      ) {
        executeShot(
          world,
          taker,
          world.setPiece.aimDirX,
          world.setPiece.aimDirZ,
          0.78,
          events
        );
      } else if (
        wantsLob ||
        (aiReadyToKick &&
          (world.setPiece.type === 'corner_kick' ||
            world.setPiece.type === 'goal_kick'))
      ) {
        executePass(
          world,
          taker,
          world.setPiece.aimDirX,
          world.setPiece.aimDirZ,
          true,
          events
        );
      } else if (wantsPass || aiReadyToKick) {
        const oppGoalX = getTeamOppGoalX(world, taker.team);
        if (
          world.setPiece.type === 'free_kick' &&
          Math.abs(oppGoalX - taker.x) < 520
        ) {
          executeShot(
            world,
            taker,
            world.setPiece.aimDirX,
            world.setPiece.aimDirZ,
            0.76,
            events
          );
        } else {
          executePass(
            world,
            taker,
            world.setPiece.aimDirX,
            world.setPiece.aimDirZ,
            false,
            events
          );
        }
      }
    } else {
      world.setPiece.active = false;
      world.matchPhase = 'LIVE_PLAY';
    }

    updateBroadcastCameraAnchor(
      world,
      world.setPiece.x,
      world.setPiece.z,
      dt,
      false
    );
    return { isMatchOver: false };
  }

  // Advance match clock, grace timers, pass-assist window & 0.25s anti-jitter possession lock timer during LIVE_PLAY
  world.matchPhase = 'LIVE_PLAY';
  world.elapsedSeconds += dt;
  world.kickoffGraceTimer = Math.max(0, world.kickoffGraceTimer - dt);
  world.possessionShieldTimer = Math.max(0, world.possessionShieldTimer - dt);
  world.possessionLockTimer = Math.max(0, (world.possessionLockTimer ?? 0) - dt);
  if ((world.passAssistTimer ?? 0) > 0) {
    world.passAssistTimer = Math.max(0, (world.passAssistTimer ?? 0) - dt);
    if (world.passAssistTimer === 0) {
      world.passTargetId = null;
    }
  }

  // Check Half-Time whistle at 45:00 (50% of matchDurationSeconds)
  const halfDuration = world.matchDurationSeconds * 0.5;
  if (world.half === 1 && world.elapsedSeconds >= halfDuration) {
    world.elapsedSeconds = halfDuration;
    world.matchPhase = 'HALF_TIME';
    for (const p of world.players) {
      p.vx = 0;
      p.vy = 0;
      p.vz = 0;
    }
    world.ball.vx = 0;
    world.ball.vy = 0;
    world.ball.vz = 0;
    pushBroadcastPopup(world, {
      type: 'halftime',
      title: 'HALF TIME · 45:00',
      subtitle: `${world.homeKit.shortName} ${world.stats.homeScore} - ${world.stats.awayScore} ${world.awayKit.shortName}`,
      detail: 'Teams swap ends for the 2nd Half',
      team: 'home',
      timer: 4.0,
    });
    events?.onWhistle?.();
    events?.onHalfTime?.();
    return { isMatchOver: false, isHalfTime: true };
  }

  // Check Full-Time whistle at 90:00 (100% of matchDurationSeconds)
  if (world.elapsedSeconds >= world.matchDurationSeconds) {
    world.elapsedSeconds = world.matchDurationSeconds;
    world.matchPhase = 'FULL_TIME';
    events?.onWhistle?.();
    return { isMatchOver: true };
  }

  const ballOwner =
    world.players.find((p) => p.id === world.ball.ownerId && !p.sentOff) ??
    null;
  if (ballOwner && ballOwner.team === 'home') {
    world.activePlayerId = ballOwner.id;
  }

  if (
    (input.justPressed.has('KeyQ') || input.justPressed.has('Tab')) &&
    (!ballOwner || ballOwner.team !== 'home')
  ) {
    switchActivePlayer(world);
  }

  let activePlayer =
    world.players.find((p) => p.id === world.activePlayerId && !p.sentOff) ??
    world.players.find((p) => p.team === 'home' && !p.sentOff) ??
    world.players[0];
  world.activePlayerId = activePlayer.id;

  // Compute next [Q] switch candidate for the hollow triangle indicator
  const nextCandidate = findNextSwitchCandidate(world);
  world.nextSwitchTargetId = nextCandidate ? nextCandidate.id : null;

  if (
    world.kickoffGraceTimer > 0 &&
    distanceXZ(activePlayer.x, activePlayer.z, 1200, 720) > 120
  ) {
    world.kickoffGraceTimer = 0;
  }

  // Input buffering timers (generous 0.32s window so running passes, lobs, and shots never drop)
  world.passBufferTimer = Math.max(0, world.passBufferTimer - dt);
  world.throughBufferTimer = Math.max(0, world.throughBufferTimer - dt);
  world.shotBufferTimer = Math.max(0, (world.shotBufferTimer ?? 0) - dt);
  world.tackleBufferTimer = Math.max(0, world.tackleBufferTimer - dt);

  if (input.justPressed.has('KeyJ')) {
    world.passBufferTimer = 0.32;
  }
  if (input.justPressed.has('KeyU') || input.justPressed.has('KeyE')) {
    world.throughBufferTimer = 0.32;
  }
  if (
    input.justPressed.has('KeyK') ||
    input.justPressed.has('KeyF') ||
    input.mouseJustPressed
  ) {
    world.shotBufferTimer = 0.32;
    world.isChargingShot = true;
    world.shotCharge = Math.max(world.shotCharge, 0.24);
  }
  if (input.justPressed.has('KeyL')) {
    world.tackleBufferTimer = 0.25;
  }

  // Read player directional movement from WASD / Arrow keys and map relative to active camera orientation
  let rawMoveX = 0;
  let rawMoveZ = 0;
  if (input.held.has('KeyW') || input.held.has('ArrowUp')) rawMoveZ -= 1;
  if (input.held.has('KeyS') || input.held.has('ArrowDown')) rawMoveZ += 1;
  if (input.held.has('KeyA') || input.held.has('ArrowLeft')) rawMoveX -= 1;
  if (input.held.has('KeyD') || input.held.has('ArrowRight')) rawMoveX += 1;

  const moveNorm = mapInputToWorldDirection(
    rawMoveX,
    rawMoveZ,
    world.cameraMode
  );
  const isMoving = moveNorm.x !== 0 || moveNorm.z !== 0;
  // Support both Shift and Space for Sprint Boost (matching the [H] Controls guide) without hijacking pass
  const wantsSprint =
    input.held.has('ShiftLeft') ||
    input.held.has('ShiftRight') ||
    input.held.has('Space');

  // Determine aim vector on the 3D ground plane (X, Z)
  let aimDirX = activePlayer.facingX;
  let aimDirZ = activePlayer.facingZ;
  if (isMoving) {
    aimDirX = moveNorm.x;
    aimDirZ = moveNorm.z;
  } else if (input.useMouseAim) {
    const toMouse = normalizeXZ(
      input.mouseWorldX - activePlayer.x,
      input.mouseWorldZ - activePlayer.z
    );
    if (toMouse.x !== 0 || toMouse.z !== 0) {
      aimDirX = toMouse.x;
      aimDirZ = toMouse.z;
    }
  }

  // Update highlighted pass target for active player
  const bestTarget = findBestPassTarget(world, activePlayer, aimDirX, aimDirZ);
  world.targetedTeammateId = bestTarget ? bestTarget.id : null;

  // Handle active controlled player actions while running or standing:
  // Allow first-touch pass/shoot in stride if the ball is loose within 46 units of the running active player
  const distActiveToBall = distanceXZ(
    activePlayer.x,
    activePlayer.z,
    world.ball.x,
    world.ball.z
  );
  const holdingShoot =
    input.held.has('KeyK') || input.held.has('KeyF') || input.mouseDown;
  const releasedShoot =
    input.justReleased.has('KeyK') ||
    input.justReleased.has('KeyF') ||
    input.mouseJustReleased;
  const wantsAnyKickAction =
    world.passBufferTimer > 0 ||
    world.throughBufferTimer > 0 ||
    (world.shotBufferTimer ?? 0) > 0 ||
    holdingShoot ||
    world.isChargingShot;

  const justKickedByActive =
    (world.possessionLockTimer ?? 0) > 0 &&
    world.ball.lastTouchPlayerId === activePlayer.id;

  if (
    world.ball.ownerId === null &&
    wantsAnyKickAction &&
    !justKickedByActive &&
    activePlayer.stunTimer <= 0 &&
    world.ball.y <= 38 &&
    distActiveToBall <= 46
  ) {
    world.ball.ownerId = activePlayer.id;
    world.ball.lastTouchTeam = activePlayer.team;
    world.ball.lastTouchPlayerName = activePlayer.name;
    world.ball.lastTouchPlayerId = activePlayer.id;
  }

  const activeOwnsBall = world.ball.ownerId === activePlayer.id;

  if (activeOwnsBall && activePlayer.stunTimer <= 0) {
    if (world.passBufferTimer > 0) {
      world.passBufferTimer = 0;
      world.shotBufferTimer = 0;
      world.isChargingShot = false;
      world.shotCharge = 0;
      executePass(world, activePlayer, aimDirX, aimDirZ, false, events);
      activePlayer =
        world.players.find((p) => p.id === world.activePlayerId) ??
        activePlayer;
    } else if (world.throughBufferTimer > 0) {
      world.throughBufferTimer = 0;
      world.shotBufferTimer = 0;
      world.isChargingShot = false;
      world.shotCharge = 0;
      executePass(world, activePlayer, aimDirX, aimDirZ, true, events);
      activePlayer =
        world.players.find((p) => p.id === world.activePlayerId) ??
        activePlayer;
    } else {
      if (holdingShoot) {
        world.isChargingShot = true;
        world.shotCharge = Math.min(1, world.shotCharge + 2.05 * dt);
        // Protect active carrier briefly while winding up a shot in stride
        world.possessionShieldTimer = Math.max(
          world.possessionShieldTimer,
          0.18
        );
        // Auto-release strike once full 100% power is reached while running
        if (world.shotCharge >= 0.99) {
          world.isChargingShot = false;
          world.shotCharge = 0;
          world.shotBufferTimer = 0;
          executeShot(world, activePlayer, aimDirX, aimDirZ, 0.96, events);
        }
      } else if (
        world.isChargingShot ||
        releasedShoot ||
        (world.shotBufferTimer ?? 0) > 0
      ) {
        const finalCharge = Math.max(0.54, world.shotCharge);
        world.isChargingShot = false;
        world.shotCharge = 0;
        world.shotBufferTimer = 0;
        executeShot(
          world,
          activePlayer,
          aimDirX,
          aimDirZ,
          finalCharge,
          events
        );
      }
    }
  } else {
    if (!holdingShoot && (world.shotBufferTimer ?? 0) <= 0) {
      world.isChargingShot = false;
      world.shotCharge = 0;
    }

    if (world.tackleBufferTimer > 0 || input.justPressed.has('KeyL')) {
      world.tackleBufferTimer = 0;
      initiateSlideTackle(world, activePlayer, aimDirX, aimDirZ, events);
    }
  }

  // Update On-Field Referee positioning AI
  updateReferee(world, dt);

  // Assign primary & secondary pressers / loose-ball chasers per team (ranked by distance to ball intercept)
  const interceptPt =
    world.ball.ownerId === null
      ? predictLooseBallInterceptXZ(world, world.ball)
      : { x: world.ball.x, z: world.ball.z };

  const rankClosestFieldPlayerIds = (
    team: TeamId
  ): [string | null, string | null] => {
    const candidates = world.players
      .filter(
        (pl) =>
          pl.team === team &&
          !pl.sentOff &&
          pl.role !== 'GK' &&
          pl.stunTimer <= 0 &&
          !(team === 'home' && pl.id === world.activePlayerId)
      )
      .sort(
        (a, b) =>
          distanceXZ(a.x, a.z, interceptPt.x, interceptPt.z) -
          distanceXZ(b.x, b.z, interceptPt.x, interceptPt.z)
      );
    return [candidates[0]?.id ?? null, candidates[1]?.id ?? null];
  };

  const [homePresserId, homeSecondPresserId] =
    rankClosestFieldPlayerIds('home');
  const [awayPresserId, awaySecondPresserId] =
    rankClosestFieldPlayerIds('away');

  // Update all players
  for (const p of world.players) {
    // Red-carded players jog off toward the North tunnel (1200, fieldTop - 85) and stay excluded
    if (p.sentOff) {
      const tunnelX = 1200;
      const tunnelZ = world.fieldTop - 85;
      const dx = tunnelX - p.x;
      const dz = tunnelZ - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 8) {
        const dir = { x: dx / dist, z: dz / dist };
        p.vx = dir.x * 155;
        p.vz = dir.z * 155;
        p.facingX = dir.x;
        p.facingZ = dir.z;
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.gaitPhase = (p.gaitPhase + 155 * dt * 0.15) % (Math.PI * 2);
      } else {
        p.vx = 0;
        p.vz = 0;
      }
      continue;
    }

    const scaleBlend = expLerpFactor(14.0, dt);
    p.scaleX += (1 - p.scaleX) * scaleBlend;
    p.scaleY += (1 - p.scaleY) * scaleBlend;
    if (p.hitFlashTimer > 0) {
      p.hitFlashTimer = Math.max(0, p.hitFlashTimer - dt);
    }
    if (p.kickSwingTimer > 0) {
      p.kickSwingTimer = Math.max(0, p.kickSwingTimer - dt);
    }
    if (p.emotionTimer > 0) {
      p.emotionTimer = Math.max(0, p.emotionTimer - dt);
      if (p.emotionTimer === 0) {
        p.emotionState = 'none';
      }
    }
    if (p.stunTimer > 0) {
      p.stunTimer = Math.max(0, p.stunTimer - dt);
      const stunDecay = expDecayFactor(10.0, dt);
      p.vx *= stunDecay;
      p.vz *= stunDecay;
    }

    // Smoothly orient head toward the ball during live play
    const toBall = normalizeXZ(world.ball.x - p.x, world.ball.z - p.z);
    const headBlend = expLerpFactor(10.0, dt);
    p.headLookX += (toBall.x - p.headLookX) * headBlend;
    p.headLookZ += (toBall.z - p.headLookZ) * headBlend;

    // Slide tackle state machine
    if (p.tackleState !== 'none') {
      p.tackleTimer -= dt;
      if (p.tackleState === 'windup') {
        const windupDecay = expDecayFactor(18.0, dt);
        p.vx *= windupDecay;
        p.vz *= windupDecay;
        if (p.tackleTimer <= 0) {
          p.tackleState = 'active';
          p.tackleTimer = 0.24;
          p.vx = p.tackleDirX * 320;
          p.vz = p.tackleDirZ * 320;
          p.scaleX = 1.32;
          p.scaleY = 0.72;
          const isRainSlide = world.weather === 'rain';
          spawnParticles(world, p.x, 1, p.z, isRainSlide ? 16 : 8, {
            color: isRainSlide ? '#BAE6FD' : '#34D399',
            speedMin: isRainSlide ? 65 : 45,
            speedMax: isRainSlide ? 195 : 145,
            vyMin: isRainSlide ? 55 : 25,
            vyMax: isRainSlide ? 140 : 85,
            dirX: -p.tackleDirX,
            dirZ: -p.tackleDirZ,
            spread: isRainSlide ? 1.35 : 1.0,
            shape: isRainSlide ? 'circle' : 'blade',
          });
        }
      } else if (p.tackleState === 'active') {
        const slideFriction = expDecayFactor(
          world.weather === 'rain' ? 2.5 : 3.4,
          dt
        );
        p.vx *= slideFriction;
        p.vz *= slideFriction;
        if (world.weather === 'rain') {
          spawnParticles(world, p.x, 1.5, p.z, 3, {
            color: '#E0F2FE',
            speedMin: 40,
            speedMax: 130,
            vyMin: 40,
            vyMax: 105,
            dirX: -p.tackleDirX,
            dirZ: -p.tackleDirZ,
            spread: 1.4,
            shape: 'circle',
          });
        }
        evaluateSlideTackleCollision(world, p, events);
        if (world.cardCutscene.active || world.setPiece.active) {
          return { isMatchOver: false };
        }
        if (p.tackleTimer <= 0) {
          p.tackleState = 'recovery';
          p.tackleTimer = 0.22;
        }
      } else if (p.tackleState === 'recovery') {
        const recDecay = expDecayFactor(12.0, dt);
        p.vx *= recDecay;
        p.vz *= recDecay;
        if (p.tackleTimer <= 0) {
          p.tackleState = 'none';
          p.tackleResolved = false;
        }
      }
    } else if (p.stunTimer <= 0) {
      if (p.id === world.activePlayerId) {
        // Smart Friendly Pass Reception Assist: while a friendly pass is flying toward the active receiver,
        // guide them smoothly onto the incoming ball path so held pass-direction keys don't drag them away from the trap!
        const incomingFriendlyPass =
          world.ball.ownerId === null &&
          world.passTargetId === p.id &&
          (world.passAssistTimer ?? 0) > 0 &&
          world.ball.lastTouchTeam === p.team;

        if (incomingFriendlyPass) {
          const intercept = predictLooseBallInterceptXZ(world, world.ball);
          const toIntX = intercept.x - p.x;
          const toIntZ = intercept.z - p.z;
          const distToInt = Math.hypot(toIntX, toIntZ);
          const ballSpeedXZ = Math.hypot(world.ball.vx, world.ball.vz);
          const ballDir =
            ballSpeedXZ > 25
              ? { x: world.ball.vx / ballSpeedXZ, z: world.ball.vz / ballSpeedXZ }
              : { x: 0, z: 0 };
          // Detect whether the user is still holding the same direction they just passed in (continuation input)
          const inputMatchesPassDir =
            isMoving &&
            moveNorm.x * ballDir.x + moveNorm.z * ballDir.z > 0.35;
          const shouldAutoLock =
            !isMoving ||
            inputMatchesPassDir ||
            (world.passAssistTimer ?? 0) > 1.05;

          if (shouldAutoLock && distToInt > 8) {
            const intDir = { x: toIntX / distToInt, z: toIntZ / distToInt };
            const assistSprint = distToInt > 85 && p.stamina > 20;
            updatePlayerStamina(p, true, assistSprint, dt);
            const assistSpeed =
              p.baseSpeed * (p.isSprinting ? 1.18 : 0.96) * Math.min(1, distToInt / 26);
            applyPlayerMomentumAndTurning(
              p,
              intDir.x,
              intDir.z,
              assistSpeed,
              false,
              dt
            );
          } else if (shouldAutoLock) {
            // Already standing right on the reception spot — settle cleanly and face the incoming ball
            updatePlayerStamina(p, false, false, dt);
            applyPlayerMomentumAndTurning(p, 0, 0, 0, false, dt);
            const toBallDir = normalizeXZ(world.ball.x - p.x, world.ball.z - p.z);
            if (toBallDir.x !== 0 || toBallDir.z !== 0) {
              p.facingX = toBallDir.x;
              p.facingZ = toBallDir.z;
            }
          } else {
            // User deliberately steered strongly off-line: honor their control with subtle 25% magnet assist
            updatePlayerStamina(p, isMoving, wantsSprint, dt);
            const blendedDir =
              distToInt > 8
                ? normalizeXZ(
                    moveNorm.x * 0.78 + (toIntX / distToInt) * 0.22,
                    moveNorm.z * 0.78 + (toIntZ / distToInt) * 0.22
                  )
                : moveNorm;
            const targetSpeed = p.baseSpeed * (p.isSprinting ? 1.22 : 1.0);
            applyPlayerMomentumAndTurning(
              p,
              blendedDir.x,
              blendedDir.z,
              targetSpeed,
              false,
              dt
            );
          }
        } else {
          updatePlayerStamina(p, isMoving, wantsSprint, dt);
          if (isMoving) {
            const sprintMult = p.isSprinting ? 1.22 : 1.0;
            const targetSpeed = p.baseSpeed * sprintMult;
            const ownsBall = world.ball.ownerId === p.id;
            applyPlayerMomentumAndTurning(
              p,
              moveNorm.x,
              moveNorm.z,
              targetSpeed,
              ownsBall,
              dt
            );

            if (p.isSprinting && Math.random() < 0.35) {
              spawnParticles(world, p.x, 0, p.z, 1, {
                color: '#10B981',
                speedMin: 25,
                speedMax: 70,
                dirX: -p.facingX,
                dirZ: -p.facingZ,
                spread: 0.8,
                shape: 'blade',
              });
            }
          } else {
            applyPlayerMomentumAndTurning(p, 0, 0, 0, false, dt);
            if (input.useMouseAim) {
              const aimBlend = expLerpFactor(14.0, dt);
              const blended = normalizeXZ(
                p.facingX + (aimDirX - p.facingX) * aimBlend,
                p.facingZ + (aimDirZ - p.facingZ) * aimBlend
              );
              p.facingX = blended.x || aimDirX;
              p.facingZ = blended.z || aimDirZ;
            }
          }
        }
      } else {
        const designatedPresserId =
          p.team === 'home' ? homePresserId : awayPresserId;
        const secondaryPresserId =
          p.team === 'home' ? homeSecondPresserId : awaySecondPresserId;
        updateAIPlayer(
          world,
          p,
          designatedPresserId,
          secondaryPresserId,
          dt,
          events
        );
      }
    }

    // Integrate player 3D ground position (X, Z) and sync gait phase to distance traveled
    const prevX = p.x;
    const prevZ = p.z;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.y = 0;

    p.x = Math.max(world.fieldLeft - 24, Math.min(world.fieldRight + 24, p.x));
    p.z = Math.max(world.fieldTop - 24, Math.min(world.fieldBottom + 24, p.z));

    const movedDist = Math.hypot(p.x - prevX, p.z - prevZ);
    p.gaitPhase = (p.gaitPhase + movedDist * 0.14) % (Math.PI * 2);
  }

  // Gentle positional separation for player-to-player overlaps (no violent bounce impulses)
  const sepRate = expLerpFactor(16.0, dt);
  for (let i = 0; i < world.players.length; i++) {
    const a = world.players[i];
    if (a.sentOff) continue;
    for (let j = i + 1; j < world.players.length; j++) {
      const b = world.players[j];
      if (b.sentOff) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dz);
      const minSep = 26;
      if (dist > 0.01 && dist < minSep) {
        const overlap = minSep - dist;
        const gentlePush = Math.min(
          overlap * 0.35,
          overlap * 0.5 * sepRate * 3.2
        );
        const nx = dx / dist;
        const nz = dz / dist;
        a.x -= nx * gentlePush;
        a.z -= nz * gentlePush;
        b.x += nx * gentlePush;
        b.z += nz * gentlePush;
      }
    }
  }

  // Update 3D Ball Physics & Possession
  const currentOwner =
    world.players.find((p) => p.id === world.ball.ownerId && !p.sentOff) ??
    null;

  if (currentOwner) {
    if (currentOwner.team === 'home') {
      world.stats.homePossessionFrames += 1;
    } else {
      world.stats.awayPossessionFrames += 1;
    }

    const leadDist = currentOwner.isSprinting ? 19 : 15;
    const targetBallX = currentOwner.x + currentOwner.facingX * leadDist;
    const targetBallZ = currentOwner.z + currentOwner.facingZ * leadDist;
    const prevBallX = world.ball.x;
    const prevBallZ = world.ball.z;

    const dribbleFollow = expLerpFactor(20.0, dt);
    world.ball.x += (targetBallX - world.ball.x) * dribbleFollow;
    world.ball.z += (targetBallZ - world.ball.z) * dribbleFollow;
    world.ball.y = 0;
    world.ball.vx = currentOwner.vx;
    world.ball.vz = currentOwner.vz;
    world.ball.vy = 0;

    // 3D rolling rotation matching displacement on turf (scaled for realistic 6.2 ballRadius)
    const dbx = world.ball.x - prevBallX;
    const dbz = world.ball.z - prevBallZ;
    world.ball.rollZ -= dbx * 0.16;
    world.ball.rollX += dbz * 0.16;

    // Clear ball trail during dribbling so no muddy ribbon appears while carrying the ball
    if (world.ball.trail.length > 0) {
      world.ball.trail.length = 0;
    }

    // Standing tackle challenge (respects 0.25s possession-lock cooldown to prevent rapid jitter-swapping)
    if ((world.possessionLockTimer ?? 0) <= 0) {
      for (const challenger of world.players) {
        if (
          challenger.sentOff ||
          challenger.team === currentOwner.team ||
          challenger.stunTimer > 0 ||
          challenger.tackleState !== 'none'
        ) {
          continue;
        }
        if (
          currentOwner.team === 'home' &&
          (world.kickoffGraceTimer > 0 || world.possessionShieldTimer > 0)
        ) {
          continue;
        }
        const d = distanceXZ(
          challenger.x,
          challenger.z,
          world.ball.x,
          world.ball.z
        );
        if (d < 19.5) {
          const relSpeed = Math.hypot(
            challenger.vx - currentOwner.vx,
            challenger.vz - currentOwner.vz
          );
          currentOwner.stunTimer = 0.38;
          world.ball.ownerId = challenger.id;
          world.ball.lastTouchTeam = challenger.team;
          world.ball.lastTouchPlayerName = challenger.name;
          world.ball.lastTouchPlayerId = challenger.id;
          world.possessionLockTimer = POSSESSION_LOCK_COOLDOWN;
          if (challenger.team === 'home') {
            world.stats.homeTacklesWon += 1;
            world.activePlayerId = challenger.id;
            world.possessionShieldTimer = 0.22;
          } else {
            world.stats.awayTacklesWon += 1;
          }
          world.passTargetId = null;
          world.passAssistTimer = 0;
          events?.onKickLight?.(Math.max(220, relSpeed));
          break;
        }
      }
    }
  } else {
    // Free 3D ball trajectory: Magnus spin curve, gravity, air drag, grounded bounce restitution, heavy grass friction
    const speedXZ = Math.hypot(world.ball.vx, world.ball.vz);
    if (speedXZ > 20 && Math.abs(world.ball.spin) > 0.05) {
      const perpX = -world.ball.vz / speedXZ;
      const perpZ = world.ball.vx / speedXZ;
      world.ball.vx += perpX * world.ball.spin * 115 * dt;
      world.ball.vz += perpZ * world.ball.spin * 115 * dt;
      world.ball.spin *= expDecayFactor(1.4, dt);
    }

    world.ball.x += world.ball.vx * dt;
    world.ball.z += world.ball.vz * dt;
    world.ball.y += world.ball.vy * dt;

    if (world.ball.y > 0) {
      world.ball.vy -= 510 * dt;
      const airDrag = expDecayFactor(0.42, dt);
      world.ball.vx *= airDrag;
      world.ball.vz *= airDrag;
    } else {
      world.ball.y = 0;
      if (world.ball.vy < -48) {
        const impactVy = world.ball.vy;
        const isRain = world.weather === 'rain';
        // Lower ground bounce restitution (0.42) so the ball settles naturally on turf, with faster wet-turf skidding in rain
        world.ball.vy = -world.ball.vy * (isRain ? 0.36 : 0.42);
        const bounceFriction = isRain ? 0.91 : 0.82;
        world.ball.vx *= bounceFriction;
        world.ball.vz *= bounceFriction;
        spawnParticles(world, world.ball.x, 0, world.ball.z, isRain ? 8 : 4, {
          color: isRain ? '#BAE6FD' : '#10B981',
          speedMin: isRain ? 30 : 15,
          speedMax: isRain ? 95 : 50,
          shape: isRain ? 'circle' : 'blade',
        });
        events?.onTurfBounce?.(impactVy, isRain);
      } else {
        world.ball.vy = 0;
        // Calibrated turf rolling friction so passes glide crisply across short, medium, and long switches
        // (lowered further in rain so low passes & shots skid briskly on wet grass)
        const grassFriction = expDecayFactor(
          world.weather === 'rain' ? 0.86 : 1.22,
          dt
        );
        world.ball.vx *= grassFriction;
        world.ball.vz *= grassFriction;
        if (Math.hypot(world.ball.vx, world.ball.vz) < 4) {
          world.ball.vx = 0;
          world.ball.vz = 0;
        }
      }
    }

    world.ball.rollZ -= world.ball.vx * dt * 0.16;
    world.ball.rollX += world.ball.vz * dt * 0.16;

    // Only record air-streak trail on high-power shots (speed > 760)
    const speed3D = Math.hypot(world.ball.vx, world.ball.vy, world.ball.vz);
    if (speed3D > 760) {
      world.ball.trail.push({
        x: world.ball.x,
        y: world.ball.y,
        z: world.ball.z,
        alpha: 0.45,
      });
      if (world.ball.trail.length > 10) {
        world.ball.trail.shift();
      }
    } else if (world.ball.trail.length > 0) {
      world.ball.trail.shift();
    }

    // 3D Player Hitbox Interception (height check: field players reach y < 36, GK reaches y < 48)
    for (const p of world.players) {
      if (p.sentOff || p.stunTimer > 0) continue;
      // Prevent immediate re-capture by a player who just kicked or was dispossessed during the 0.25s lock
      if (
        (world.possessionLockTimer ?? 0) > 0 &&
        world.ball.lastTouchPlayerId === p.id
      ) {
        continue;
      }
      const maxReachHeight = p.role === 'GK' ? 48 : 34;
      if (world.ball.y > maxReachHeight) continue;

      const isDivingGk =
        p.role === 'GK' && p.telegraphType === 'keeper_dive';
      const isPowerShotAgainst =
        speedXZ > 620 && world.ball.lastTouchTeam !== p.team;
      const isCornerPlacement = Math.abs(world.ball.z - 720) > 48;

      const isIntendedFriendlyReceiver =
        world.passTargetId === p.id && world.ball.lastTouchTeam === p.team;

      // Realistic save & block radii so well-placed long-range power shots into the corners beat the keeper,
      // while intended friendly receivers trap passes cleanly on first touch
      let captureRadius = isDivingGk
        ? 26
        : p.role === 'GK'
          ? 21
          : isIntendedFriendlyReceiver
            ? 31
            : 22;
      if (isPowerShotAgainst) {
        if (p.role === 'GK') {
          captureRadius = isCornerPlacement ? (isDivingGk ? 15 : 12) : 22;
        } else {
          captureRadius = 12;
        }
      }

      const d = distanceXZ(p.x, p.z, world.ball.x, world.ball.z);
      if (d < captureRadius) {
        if (
          p.role === 'GK' &&
          speedXZ > 480 &&
          world.ball.lastTouchTeam !== p.team
        ) {
          events?.onSave?.(speedXZ);
          pushCommentary(
            world,
            `GREAT SAVE! ${p.name} dives full-stretch to palm away a fierce strike!`,
            'save',
            events
          );
          spawnParticles(world, world.ball.x, world.ball.y, world.ball.z, 12, {
            color: '#38BDF8',
            speedMin: 60,
            speedMax: 160,
            shape: 'spark',
          });
        }

        if (world.ball.lastTouchTeam === p.team) {
          if (p.team === 'home') world.stats.homePassesCompleted += 1;
          else world.stats.awayPassesCompleted += 1;
        }

        const firstTouchImpulse = speedXZ;
        const wasAerialHeaderContact =
          p.role !== 'GK' && world.ball.y >= 14;
        world.ball.ownerId = p.id;
        world.ball.lastTouchTeam = p.team;
        world.ball.lastTouchPlayerName = p.name;
        world.ball.lastTouchPlayerId = p.id;
        world.ball.vx = p.vx;
        world.ball.vz = p.vz;
        world.ball.vy = 0;
        world.ball.y = 0;
        world.passTargetId = null;
        world.passAssistTimer = 0;
        world.possessionLockTimer = POSSESSION_LOCK_COOLDOWN;
        if (wasAerialHeaderContact) {
          p.kickSwingTimer = Math.max(p.kickSwingTimer, 0.42);
        }
        p.scaleX = 1.14;
        p.scaleY = 0.88;
        if (p.team === 'home') {
          world.activePlayerId = p.id;
          world.possessionShieldTimer = 0.22;
        }
        // Only play soft first-touch sound if ball arrived with genuine velocity (never on stationary touches)
        if (firstTouchImpulse > 140) {
          events?.onKickLight?.(firstTouchImpulse);
        }
        break;
      }
    }
  }

  // 3D Goalpost & Crossbar Collisions (lowered post bounce restitution so ball doesn't pinball)
  const posts = [
    { x: world.fieldLeft, z: world.goalTop },
    { x: world.fieldLeft, z: world.goalBottom },
    { x: world.fieldRight, z: world.goalTop },
    { x: world.fieldRight, z: world.goalBottom },
  ];
  for (const post of posts) {
    const dist = distanceXZ(world.ball.x, world.ball.z, post.x, post.z);
    if (dist < 14 && world.ball.y <= world.goalHeight + 5) {
      const norm = normalizeXZ(world.ball.x - post.x, world.ball.z - post.z);
      const speed = Math.max(
        175,
        Math.hypot(world.ball.vx, world.ball.vz) * 0.56
      );
      world.ball.x = post.x + norm.x * 15;
      world.ball.z = post.z + norm.z * 15;
      world.ball.vx = norm.x * speed;
      world.ball.vz = norm.z * speed;
      world.ball.ownerId = null;
      world.hitstopTimer = 0.055;
      world.cameraTrauma = Math.min(1, world.cameraTrauma + 0.45);
      if (post.x === world.fieldLeft) {
        world.netRippleLeft = Math.max(world.netRippleLeft, 0.72);
        world.netImpactLeftY = Math.max(
          4,
          Math.min(world.goalHeight, world.ball.y)
        );
        world.netImpactLeftZ = post.z;
      } else {
        world.netRippleRight = Math.max(world.netRippleRight, 0.72);
        world.netImpactRightY = Math.max(
          4,
          Math.min(world.goalHeight, world.ball.y)
        );
        world.netImpactRightZ = post.z;
      }

      const shooter = world.players.find(
        (p) => p.id === world.ball.lastTouchPlayerId
      );
      if (shooter) {
        shooter.emotionState = 'missed_disbelief';
        shooter.emotionTimer = 1.6;
      }

      spawnParticles(
        world,
        post.x,
        Math.min(world.ball.y, world.goalHeight),
        post.z,
        18,
        {
          color: '#F8FAFC',
          speedMin: 90,
          speedMax: 250,
          shape: 'spark',
        }
      );
      events?.onPostHit?.();
      events?.onCrowdGasp?.();
      pushCommentary(
        world,
        `OFF THE POST! ${shooter?.name ?? 'The striker'} rattles the upright—inches away from a classic goal!`,
        'woodwork',
        events
      );
    }
  }

  // 3D Crossbar Collision (horizontal bar at y = world.goalHeight across z in [goalTop, goalBottom])
  const inGoalZ =
    world.ball.z > world.goalTop - 4 && world.ball.z < world.goalBottom + 4;
  if (inGoalZ) {
    const nearLeftBar =
      Math.abs(world.ball.x - world.fieldLeft) < 12 &&
      Math.abs(world.ball.y - world.goalHeight) < 9;
    const nearRightBar =
      Math.abs(world.ball.x - world.fieldRight) < 12 &&
      Math.abs(world.ball.y - world.goalHeight) < 9;

    if (nearLeftBar || nearRightBar) {
      world.ball.vx = -world.ball.vx * 0.54;
      world.ball.vy = Math.abs(world.ball.vy) * 0.48 + 68;
      world.ball.x += nearLeftBar ? 13 : -13;
      world.ball.ownerId = null;
      world.hitstopTimer = 0.055;
      world.cameraTrauma = Math.min(1, world.cameraTrauma + 0.45);
      if (nearLeftBar) {
        world.netRippleLeft = Math.max(world.netRippleLeft, 0.78);
        world.netImpactLeftY = world.goalHeight;
        world.netImpactLeftZ = world.ball.z;
      } else {
        world.netRippleRight = Math.max(world.netRippleRight, 0.78);
        world.netImpactRightY = world.goalHeight;
        world.netImpactRightZ = world.ball.z;
      }

      const shooter = world.players.find(
        (p) => p.id === world.ball.lastTouchPlayerId
      );
      if (shooter) {
        shooter.emotionState = 'missed_disbelief';
        shooter.emotionTimer = 1.6;
      }

      spawnParticles(
        world,
        nearLeftBar ? world.fieldLeft : world.fieldRight,
        world.goalHeight,
        world.ball.z,
        18,
        {
          color: '#F8FAFC',
          speedMin: 90,
          speedMax: 250,
          shape: 'spark',
        }
      );
      events?.onPostHit?.();
      events?.onCrowdGasp?.();
      pushCommentary(
        world,
        `OFF THE CROSSBAR! A thunderous effort from ${shooter?.name ?? 'range'} cannons off the woodwork!`,
        'woodwork',
        events
      );
    }
  }

  // Record current live tick into the 4.5-second (270-frame) replay ring buffer before checking goal line
  recordReplayFrame(world);

  // 3D Goal Detection (must pass inside goal mouth Z AND under crossbar height Y!)
  const insideGoalMouthZ =
    world.ball.z > world.goalTop + 6 && world.ball.z < world.goalBottom - 6;

  if (insideGoalMouthZ) {
    if (world.ball.x < world.fieldLeft - 6) {
      const scoringOnLeftTeam: TeamId = world.sidesSwapped ? 'home' : 'away';
      if (world.ball.y < world.goalHeight) {
        triggerGoal(world, scoringOnLeftTeam, events);
        return { isMatchOver: false };
      } else {
        const shooter = world.players.find(
          (p) => p.id === world.ball.lastTouchPlayerId
        );
        if (shooter) {
          shooter.emotionState = 'missed_disbelief';
          shooter.emotionTimer = 1.5;
        }
        events?.onCrowdGasp?.();
        handleEndlineRestart(
          world,
          'left',
          'OVER THE BAR · GOAL KICK',
          events
        );
        return { isMatchOver: false };
      }
    } else if (world.ball.x > world.fieldRight + 6) {
      const scoringOnRightTeam: TeamId = world.sidesSwapped ? 'away' : 'home';
      if (world.ball.y < world.goalHeight) {
        triggerGoal(world, scoringOnRightTeam, events);
        return { isMatchOver: false };
      } else {
        const shooter = world.players.find(
          (p) => p.id === world.ball.lastTouchPlayerId
        );
        if (shooter) {
          shooter.emotionState = 'missed_disbelief';
          shooter.emotionTimer = 1.5;
        }
        events?.onCrowdGasp?.();
        handleEndlineRestart(
          world,
          'right',
          'OVER THE BAR · GOAL KICK',
          events
        );
        return { isMatchOver: false };
      }
    }
  }

  // Out-of-bounds handling (Sidelines Z & Endlines X outside goal mouth)
  if (world.ball.z < world.fieldTop) {
    handleTouchlineRestart(world, world.ball.x, world.fieldTop + 16, events);
  } else if (world.ball.z > world.fieldBottom) {
    handleTouchlineRestart(world, world.ball.x, world.fieldBottom - 16, events);
  } else if (world.ball.x < world.fieldLeft && !insideGoalMouthZ) {
    if (Math.abs(world.ball.z - 720) < 160) {
      const shooter = world.players.find(
        (p) => p.id === world.ball.lastTouchPlayerId
      );
      if (shooter) {
        shooter.emotionState = 'missed_disbelief';
        shooter.emotionTimer = 1.4;
      }
      events?.onCrowdGasp?.();
    }
    handleEndlineRestart(world, 'left', 'GOAL KICK', events);
  } else if (world.ball.x > world.fieldRight && !insideGoalMouthZ) {
    if (Math.abs(world.ball.z - 720) < 160) {
      const shooter = world.players.find(
        (p) => p.id === world.ball.lastTouchPlayerId
      );
      if (shooter) {
        shooter.emotionState = 'missed_disbelief';
        shooter.emotionTimer = 1.4;
      }
      events?.onCrowdGasp?.();
    }
    handleEndlineRestart(world, 'right', 'GOAL KICK', events);
  }

  // Silky 3D Broadcast camera anchor tracking with ball-movement deadzone & capped max pan speed
  const targetCamX = world.ball.x * 0.72 + activePlayer.x * 0.28;
  const targetCamZ = world.ball.z * 0.72 + activePlayer.z * 0.28;
  updateBroadcastCameraAnchor(world, targetCamX, targetCamZ, dt, true);

  return { isMatchOver: false };
}

function triggerGoal(
  world: WorldState,
  scoringTeam: TeamId,
  events?: SimulationEvents
): void {
  const speed3D = Math.hypot(world.ball.vx, world.ball.vy, world.ball.vz);
  const kph = Math.min(144, Math.max(62, Math.round(speed3D * 0.118)));

  const clampedImpactY = Math.max(
    4,
    Math.min(world.goalHeight - 2, world.ball.y)
  );
  const clampedImpactZ = Math.max(
    world.goalTop + 4,
    Math.min(world.goalBottom - 4, world.ball.z)
  );

  const scoredOnRightGoal =
    getTeamOppGoalX(world, scoringTeam) === world.fieldRight;

  if (scoringTeam === 'home') {
    world.stats.homeScore += 1;
  } else {
    world.stats.awayScore += 1;
  }

  if (scoredOnRightGoal) {
    world.netRippleRight = 1.0;
    world.netImpactRightY = clampedImpactY;
    world.netImpactRightZ = clampedImpactZ;
  } else {
    world.netRippleLeft = 1.0;
    world.netImpactLeftY = clampedImpactY;
    world.netImpactLeftZ = clampedImpactZ;
  }

  // Play crisp goal net swish & taut nylon cord whip foley
  events?.onNetSwish?.(speed3D);

  // Record final net-impact frame into the 4.5s replay ring buffer
  recordReplayFrame(world);

  const margin = world.stats.homeScore - world.stats.awayScore;
  if (margin > world.stats.bestGoalMargin) {
    world.stats.bestGoalMargin = margin;
  }

  const scorer =
    world.players.find(
      (p) =>
        p.team === scoringTeam &&
        !p.sentOff &&
        (p.id === world.ball.lastTouchPlayerId ||
          p.name === world.ball.lastTouchPlayerName)
    ) ??
    world.players.find(
      (p) => p.team === scoringTeam && !p.sentOff && p.role === 'STR'
    ) ??
    world.players.find((p) => p.team === scoringTeam && !p.sentOff)!;

  scorer.goalsScored = (scorer.goalsScored ?? 0) + 1;

  // Cycle through the 3 signature FIFA goal celebration styles
  const styles: Array<
    'celebrate_knee_slide' | 'celebrate_airplane' | 'celebrate_fist_pump'
  > = [
    'celebrate_knee_slide',
    'celebrate_airplane',
    'celebrate_fist_pump',
  ];
  const totalGoals = world.stats.homeScore + world.stats.awayScore;
  const chosenStyle = styles[(totalGoals - 1) % styles.length];

  // Assign expressive emotion states to scorer, teammates, and conceding defenders/GK
  // while clearing any lingering tackle/telegraph/kick states cleanly
  world.passTargetId = null;
  world.passAssistTimer = 0;
  for (const p of world.players) {
    if (p.sentOff) continue;
    p.tackleState = 'none';
    p.tackleTimer = 0;
    p.telegraphType = 'none';
    p.telegraphTimer = 0;
    p.stunTimer = 0;
    if (p.id === scorer.id) {
      p.emotionState = chosenStyle as PlayerEmotionState;
      p.emotionTimer = 3.2;
      if (chosenStyle === 'celebrate_knee_slide') {
        // Aim knee slide safely toward open pitch space away from endlines/sidelines
        const awayFromGoalX = scoredOnRightGoal ? -0.45 : 0.45;
        const awayFromSideZ = p.z < 720 ? 0.65 : -0.65;
        const rawSlideX =
          p.x > world.fieldRight - 170 || p.x < world.fieldLeft + 170
            ? awayFromGoalX
            : p.facingX;
        const rawSlideZ =
          p.z < world.fieldTop + 170 || p.z > world.fieldBottom - 170
            ? awayFromSideZ
            : p.facingZ || awayFromSideZ;
        const slideDir = normalizeXZ(rawSlideX, rawSlideZ);
        p.facingX = slideDir.x;
        p.facingZ = slideDir.z;
        p.vx = slideDir.x * 235;
        p.vz = slideDir.z * 235;
      }
    } else if (p.team === scoringTeam) {
      p.emotionState = 'celebrate_huddle';
      p.emotionTimer = 3.2;
    } else {
      p.emotionState = 'concede_slump';
      p.emotionTimer = 3.2;
    }
  }

  world.ball.ownerId = null;
  world.ball.vx *= 0.18;
  world.ball.vz *= 0.18;
  world.ball.vy = Math.min(0, world.ball.vy);

  world.hitstopTimer = 0.065;
  world.cameraTrauma = 0.75;
  world.matchPhase = 'GOAL_CELEBRATION';
  world.celebration = {
    active: true,
    timer: 3.2,
    promptTimer: scoringTeam === 'home' ? 2.0 : 0,
    choiceMade: scoringTeam !== 'home',
    freeSprintActive: false,
    scoringTeam,
    scorerId: scorer.id,
    scorerName: scorer.name,
    scorerNumber: scorer.number,
    shotSpeedKph: kph,
    style: chosenStyle,
  };

  world.crowdEmotion = scoringTeam === 'home' ? 'GOAL_HOME' : 'GOAL_AWAY';
  world.crowdEmotionTimer = 3.5;
  world.ledBannerMode = scoringTeam === 'home' ? 'GOAL_HOME' : 'GOAL_AWAY';
  world.ledBannerTimer = 3.8;

  const kit = scoringTeam === 'home' ? world.homeKit : world.awayKit;
  const isHatTrick = scorer.goalsScored === 3;
  const matchMinute = getMatchMinuteNumber(world);
  const isLastMinuteWinner =
    matchMinute >= 78 &&
    ((scoringTeam === 'home' &&
      world.stats.homeScore === world.stats.awayScore + 1) ||
      (scoringTeam === 'away' &&
        world.stats.awayScore === world.stats.homeScore + 1));

  pushBroadcastPopup(world, {
    type: 'goal',
    title: isHatTrick
      ? `HAT-TRICK! ${kit.name.toUpperCase()}`
      : isLastMinuteWinner
        ? `LAST-MINUTE WINNER! ${kit.shortName}`
        : `GOAL! ${kit.name.toUpperCase()}`,
    subtitle: `#${scorer.number} ${scorer.name}`,
    detail: `Shot Velocity: ${kph} KM/H · Score ${world.stats.homeScore}-${world.stats.awayScore}`,
    team: scoringTeam,
    timer: 3.2,
  });

  if (isHatTrick) {
    pushCommentary(
      world,
      `HAT-TRICK HERO! ${scorer.name} fires home a ${kph} km/h strike to claim the match ball!`,
      'hat_trick',
      events
    );
  } else if (isLastMinuteWinner) {
    pushCommentary(
      world,
      `LAST-MINUTE WINNER! ${scorer.name} scores in the ${matchMinute}th minute—absolute pandemonium in the stadium!`,
      'last_minute_winner',
      events
    );
  } else {
    pushCommentary(
      world,
      `GOAL! ${scorer.name} unleashes a ${kph} km/h finish into the net for ${kit.name}!`,
      'goal',
      events
    );
  }

  // Launch team-colored celebratory confetti & smoke plumes behind the goal
  const goalBackX = scoredOnRightGoal
    ? world.fieldRight + world.goalDepth + 12
    : world.fieldLeft - world.goalDepth - 12;
  for (const offsetZ of [-90, -35, 35, 90]) {
    spawnParticles(world, goalBackX, 12, 720 + offsetZ, 12, {
      color: kit.primary,
      speedMin: 110,
      speedMax: 320,
      vyMin: 140,
      vyMax: 290,
      sizeMin: 4.5,
      sizeMax: 9.0,
      lifeMin: 0.9,
      lifeMax: 1.9,
      shape: 'spark',
    });
    spawnParticles(world, goalBackX, 18, 720 + offsetZ, 6, {
      color: kit.accent,
      speedMin: 80,
      speedMax: 240,
      vyMin: 120,
      vyMax: 260,
      sizeMin: 4.0,
      sizeMax: 7.5,
      lifeMin: 0.8,
      lifeMax: 1.7,
      shape: 'circle',
    });
  }

  // Occasional tight-offside VAR Check Cutaway on close-margin goals after 12s of play
  const defTeam: TeamId = scoringTeam === 'home' ? 'away' : 'home';
  const attackDir = getTeamAttackDir(world, scoringTeam);
  const outfieldDefenders = world.players
    .filter((d) => d.team === defTeam && !d.sentOff && d.role !== 'GK')
    .sort((a, b) => (attackDir === 1 ? b.x - a.x : a.x - b.x));
  const lastDef = outfieldDefenders[0];
  if (
    lastDef &&
    Math.abs(scorer.x - lastDef.x) < 42 &&
    world.elapsedSeconds > 12 &&
    world.varCheckCount < 2
  ) {
    triggerVarCheck(
      world,
      {
        checkType: 'tight_offside',
        decision: 'goal_awarded',
        incidentX: scorer.x,
        incidentZ: scorer.z,
        defenderLineX: lastDef.x,
        attackerLineX: scorer.x - attackDir * 6,
        subjectPlayerId: scorer.id,
        subjectPlayerName: scorer.name,
        subjectTeam: scoringTeam,
        pendingGoalSpeedKph: kph,
      },
      events
    );
    return;
  }

  events?.onGoal?.(scoringTeam);
}

function handleTouchlineRestart(
  world: WorldState,
  x: number,
  z: number,
  events?: SimulationEvents
): void {
  const receivingTeam: TeamId =
    world.ball.lastTouchTeam === 'home' ? 'away' : 'home';
  setupSetPiece(world, receivingTeam, x, z, 'throw_in');
  events?.onWhistle?.();
}

function handleEndlineRestart(
  world: WorldState,
  side: 'left' | 'right',
  banner = 'GOAL KICK',
  events?: SimulationEvents
): void {
  const isLeft = side === 'left';
  const defendingTeam: TeamId = isLeft
    ? world.sidesSwapped
      ? 'away'
      : 'home'
    : world.sidesSwapped
      ? 'home'
      : 'away';
  const attackingTeam: TeamId = defendingTeam === 'home' ? 'away' : 'home';

  const endlineX = isLeft ? world.fieldLeft : world.fieldRight;
  const outZ = world.ball.z;

  // If defending team last touched the ball before it crossed their own endline -> Corner Kick!
  if (
    world.ball.lastTouchTeam === defendingTeam &&
    !banner.includes('OVER THE BAR')
  ) {
    setupSetPiece(world, attackingTeam, endlineX, outZ, 'corner_kick');
    world.outBannerText = 'CORNER KICK';
    world.outBannerTimer = 1.5;
    pushBroadcastPopup(world, {
      type: 'corner_kick',
      title: 'CORNER KICK',
      subtitle: `Awarded to ${
        attackingTeam === 'home' ? world.homeKit.name : world.awayKit.name
      }`,
      detail: 'Deflected over endline by defender',
      team: attackingTeam,
      timer: 2.4,
    });
    events?.onWhistle?.();
    return;
  }

  // Otherwise -> Formal Goal Kick Set Piece (physics frozen, opponents cleared outside penalty area)
  setupSetPiece(world, defendingTeam, endlineX, 720, 'goal_kick');
  world.outBannerText = banner;
  world.outBannerTimer = 1.5;
  pushBroadcastPopup(world, {
    type: 'goal_kick',
    title: banner,
    subtitle: `${
      defendingTeam === 'home' ? world.homeKit.name : world.awayKit.name
    } restart`,
    detail: 'Opponents cleared outside 18-yard box',
    team: defendingTeam,
    timer: 2.4,
  });
  events?.onWhistle?.();
}

export function formatBroadcastClock(
  elapsedSeconds: number,
  matchDurationSeconds: number
): string {
  const ratio = Math.min(1, Math.max(0, elapsedSeconds / matchDurationSeconds));
  const totalMatchMinutes = ratio * 90;
  const mins = Math.floor(totalMatchMinutes);
  const secs = Math.floor((totalMatchMinutes - mins) * 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getPossessionPercentages(world: WorldState): {
  home: number;
  away: number;
} {
  const total =
    world.stats.homePossessionFrames + world.stats.awayPossessionFrames;
  if (total <= 0) return { home: 50, away: 50 };
  const home = Math.round((world.stats.homePossessionFrames / total) * 100);
  return { home, away: 100 - home };
}

/**
 * Runs physics, ball simulation, and AI updates inside a refresh-rate-independent
 * fixed-timestep accumulator loop (FIXED_DT = 1 / 60, max 4 substeps per frame)
 * so game speed is identical on 60Hz, 120Hz, and 144Hz monitors.
 */
export function stepWorldWithAccumulator(
  world: WorldState,
  input: InputState,
  rawDt: number,
  accumulatorRef: { current: number },
  events?: SimulationEvents
): { isMatchOver: boolean; isHalfTime: boolean; substepsRun: number } {
  const clampedFrameDt = clampDt(rawDt);
  accumulatorRef.current = Math.min(
    FIXED_DT * MAX_SUBSTEPS,
    accumulatorRef.current + clampedFrameDt
  );

  let substepsRun = 0;
  let isMatchOver = false;
  let isHalfTime = false;

  while (
    accumulatorRef.current >= FIXED_DT - 1e-7 &&
    substepsRun < MAX_SUBSTEPS
  ) {
    accumulatorRef.current = Math.max(0, accumulatorRef.current - FIXED_DT);
    substepsRun += 1;

    const res = stepWorld(world, input, FIXED_DT, events);

    // Clear one-shot edge triggers after the first fixed substep consumes them
    input.justPressed.clear();
    input.justReleased.clear();
    input.mouseJustPressed = false;
    input.mouseJustReleased = false;

    if (res.isHalfTime) {
      isHalfTime = true;
      break;
    }
    if (res.isMatchOver) {
      isMatchOver = true;
      break;
    }
  }

  return { isMatchOver, isHalfTime, substepsRun };
}
