import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { PLAYER_GLB } from './playerModel.js';
import {
  JerseyPattern,
  PlayerEntity,
  RefereeEntity,
  TeamId,
} from '../game/types';
import {
  DAYLIGHT_SUN_SHADOW_OFFSET_X,
  DAYLIGHT_SUN_SHADOW_OFFSET_Z,
  DAYLIGHT_SUN_SHADOW_YAW,
  paintJerseyNumberSpriteCanvas,
} from './stadiumBuilders';
import {
  enhanceJerseyBroadcastColor,
  getHighContrastInk,
  getRelativeLuminance,
  resolveHighContrastAccent,
} from '../game/kitContrast';

export const DEFAULT_FOOTBALLER_MODEL_URL = PLAYER_GLB;
export const FALLBACK_FOOTBALLER_MODEL_URL = '/models/footballer.glb';

// Canonical footballer height in meters (~1.8m) and pitch world-unit conversion (20.5 units/m => 36.9 world units)
export const NORMALIZED_PLAYER_HEIGHT_METERS = 1.8;
export const WORLD_UNITS_PER_METER = 20.5;
export const TARGET_PLAYER_WORLD_HEIGHT =
  NORMALIZED_PLAYER_HEIGHT_METERS * WORLD_UNITS_PER_METER;

export const REFEREE_NEON_YELLOW = '#EAB308';
export const REFEREE_BLACK = '#0F172A';

export const SQUAD_SKIN_TONES: ReadonlyArray<string> = [
  '#F2C29B',
  '#E0A176',
  '#C88455',
  '#9C5E37',
  '#6C3D22',
  '#E8B68E',
];

export const SQUAD_HAIR_SHADES: ReadonlyArray<string> = [
  '#141210',
  '#2B1C11',
  '#4A311E',
  '#755130',
  '#C69B3E',
  '#1D2026',
];

export const SQUAD_BOOT_COLORS: ReadonlyArray<string> = [
  '#38BDF8',
  '#F43F5E',
  '#10B981',
  '#F59E0B',
  '#A855F7',
  '#EC4899',
  '#84CC16',
];

export type FootballerClipKind =
  | 'Idle'
  | 'Jog'
  | 'Sprint'
  | 'Dribble'
  | 'Pass'
  | 'Shoot'
  | 'Header'
  | 'SlideTackle'
  | 'ThrowIn'
  | 'Celebrate'
  | 'GK_Ready'
  | 'GK_Dive_L'
  | 'GK_Dive_R';

export type FootballerAnimSubState = FootballerClipKind;

export const ALL_FOOTBALLER_CLIPS: ReadonlyArray<FootballerClipKind> = [
  'Idle',
  'Jog',
  'Sprint',
  'Dribble',
  'Pass',
  'Shoot',
  'Header',
  'SlideTackle',
  'ThrowIn',
  'Celebrate',
  'GK_Ready',
  'GK_Dive_L',
  'GK_Dive_R',
];

export const ONE_SHOT_FOOTBALLER_CLIPS: ReadonlySet<FootballerClipKind> =
  new Set<FootballerClipKind>([
    'Pass',
    'Shoot',
    'Header',
    'SlideTackle',
    'ThrowIn',
    'GK_Dive_L',
    'GK_Dive_R',
  ]);

export function isLocomotionOrStanceClip(clip: FootballerClipKind): boolean {
  return !ONE_SHOT_FOOTBALLER_CLIPS.has(clip);
}

export interface ModelBoxNormalizationResult {
  normalizedHeightMeters: number;
  worldHeightUnits: number;
  scaleFactor: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
}

export interface SquadAppearanceVariant {
  skinHex: string;
  hairHex: string;
  bootHex: string;
}

/**
 * Pure helper (unit-testable in Node) that assigns natural varied skin tones,
 * hair shades, and bright boot colors across squad members (and black boots for the referee).
 */
export function getSquadAppearanceVariant(params: {
  id: string;
  number?: number;
  team?: TeamId;
  isReferee?: boolean;
}): SquadAppearanceVariant {
  const { id, number = 1, team = 'home', isReferee = false } = params;
  if (isReferee) {
    return {
      skinHex: SQUAD_SKIN_TONES[1],
      hairHex: SQUAD_HAIR_SHADES[0],
      bootHex: REFEREE_BLACK,
    };
  }

  let hash = number * 7 + (team === 'away' ? 13 : 3);
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }

  return {
    skinHex: SQUAD_SKIN_TONES[hash % SQUAD_SKIN_TONES.length],
    hairHex: SQUAD_HAIR_SHADES[(hash * 3 + number) % SQUAD_HAIR_SHADES.length],
    bootHex: SQUAD_BOOT_COLORS[(hash * 5 + number) % SQUAD_BOOT_COLORS.length],
  };
}

// Pre-allocated scratch Euler and Quaternion for zero-GC post-mixer additive bone poses
const _scratchEuler = new THREE.Euler();
const _scratchQuat = new THREE.Quaternion();

function multiplyBoneEuler(
  bone: THREE.Bone | null,
  rx: number,
  ry: number,
  rz: number
): void {
  if (!bone) return;
  _scratchEuler.set(rx, ry, rz, 'XYZ');
  _scratchQuat.setFromEuler(_scratchEuler);
  bone.quaternion.multiply(_scratchQuat);
}

function shortestAngleDiff(fromRad: number, toRad: number): number {
  let diff = toRad - fromRad;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * Paints the team's dynamic 2D canvas kit texture for `Mat_Jersey`:
 * - Left half U `0–0.5` (`x: 0..256`, center `x = 128`) = front chest, pattern, manufacturer mark, woven club crest, and front chest number.
 * - Right half U `0.5–1.0` (`x: 256..512`, center `x = 384`) = back pattern, club/player name banner, and large bold back number.
 */
export function renderPlayerKitCanvas(
  canvas: HTMLCanvasElement,
  opts: {
    primaryColor: string;
    secondaryColor: string;
    pattern: JerseyPattern;
    number: number;
    clubCode?: string;
    role?: PlayerEntity['role'];
    isReferee?: boolean;
  }
): void {
  const w = 512;
  const h = 512;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const {
    primaryColor,
    secondaryColor,
    pattern,
    number,
    clubCode = 'FC',
    role,
    isReferee = false,
  } = opts;

  const primary = isReferee
    ? enhanceJerseyBroadcastColor(REFEREE_NEON_YELLOW, 'jersey')
    : enhanceJerseyBroadcastColor(primaryColor, 'jersey');
  const trim = isReferee
    ? enhanceJerseyBroadcastColor(REFEREE_BLACK, 'trim')
    : resolveHighContrastAccent(primaryColor, secondaryColor);
  const patternColor = isReferee
    ? trim
    : resolveHighContrastAccent(primaryColor, secondaryColor);
  const keylineInk = getHighContrastInk(primary, '#FFFFFF', '#070B14');

  const isLightPrimary = getRelativeLuminance(primary) > 0.75;

  ctx.save();
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, w, h);

  const paintHalfPattern = (offsetX: number, isFront: boolean) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(offsetX, 0, 256, h);
    ctx.clip();

    if (!isReferee) {
      if (pattern === 'vertical_stripes') {
        // On white/light jerseys, paint bold wide colored stripes so club color pops vividly;
        // on rich colored jerseys, paint balanced torso stripes while keeping shoulders/sleeves rich primary color
        if (isLightPrimary) {
          const stripeW = 28;
          const centers = [46, 100, 156, 210];
          for (const cx of centers) {
            const sx = offsetX + cx - stripeW * 0.5;
            ctx.fillStyle = patternColor;
            ctx.fillRect(sx, 0, stripeW, h);
            ctx.fillStyle = 'rgba(7, 11, 20, 0.18)';
            ctx.fillRect(sx - 1.5, 0, 1.5, h);
            ctx.fillRect(sx + stripeW, 0, 1.5, h);
          }
        } else {
          const stripeW = 19;
          const centers = [72, 128, 184];
          for (const cx of centers) {
            const sx = offsetX + cx - stripeW * 0.5;
            ctx.fillStyle = patternColor;
            ctx.fillRect(sx, 0, stripeW, h);
            ctx.fillStyle = 'rgba(7, 11, 20, 0.24)';
            ctx.fillRect(sx - 1.5, 0, 1.5, h);
            ctx.fillRect(sx + stripeW, 0, 1.5, h);
          }
        }
      } else if (pattern === 'hoops') {
        // Two crisp chest & lower-torso hoops leaving shoulders, upper back, and sleeves 100% rich primary team color
        const hoops = isLightPrimary
          ? [
              { y: 120, h: 52 },
              { y: 236, h: 52 },
              { y: 356, h: 46 },
            ]
          : [
              { y: 184, h: 36 },
              { y: 332, h: 28 },
            ];
        for (const band of hoops) {
          ctx.fillStyle = patternColor;
          ctx.fillRect(offsetX + 18, band.y, 220, band.h);
          ctx.fillStyle = 'rgba(7, 11, 20, 0.26)';
          ctx.fillRect(offsetX + 18, band.y - 2, 220, 2);
          ctx.fillRect(offsetX + 18, band.y + band.h, 220, 2);
        }
      } else if (pattern === 'diagonal_sash') {
        // Bold chest/back diagonal sash with crisp contrasting border piping while keeping sleeves pure primary
        ctx.save();
        ctx.beginPath();
        if (isFront) {
          ctx.moveTo(offsetX + 178, 34);
          ctx.lineTo(offsetX + 236, 34);
          ctx.lineTo(offsetX + 82, 476);
          ctx.lineTo(offsetX + 24, 476);
        } else {
          ctx.moveTo(offsetX + 24, 34);
          ctx.lineTo(offsetX + 82, 34);
          ctx.lineTo(offsetX + 236, 476);
          ctx.lineTo(offsetX + 178, 476);
        }
        ctx.closePath();
        ctx.fillStyle = patternColor;
        ctx.fill();
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = keylineInk;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Subtle athletic torso side-contour shading to accentuate 3D jersey silhouette against green pitch
    const leftContour = ctx.createLinearGradient(offsetX, 0, offsetX + 36, 0);
    leftContour.addColorStop(0, 'rgba(4, 8, 16, 0.2)');
    leftContour.addColorStop(1, 'rgba(4, 8, 16, 0)');
    ctx.fillStyle = leftContour;
    ctx.fillRect(offsetX, 0, 36, h);

    const rightContour = ctx.createLinearGradient(
      offsetX + 220,
      0,
      offsetX + 256,
      0
    );
    rightContour.addColorStop(0, 'rgba(4, 8, 16, 0)');
    rightContour.addColorStop(1, 'rgba(4, 8, 16, 0.2)');
    ctx.fillStyle = rightContour;
    ctx.fillRect(offsetX + 220, 0, 36, h);

    // Crisp slim bottom hem piping separating jersey cleanly from shorts without diluting primary torso color
    ctx.fillStyle = trim;
    ctx.fillRect(offsetX, h - 14, 256, 14);
    ctx.fillStyle = 'rgba(7, 11, 20, 0.28)';
    ctx.fillRect(offsetX, h - 17, 256, 3);
    ctx.restore();
  };

  // Left half (U 0–0.5): Front chest/crest
  paintHalfPattern(0, true);
  // Right half (U 0.5–1.0): Back number/name
  paintHalfPattern(256, false);

  const numFill = getHighContrastInk(primary, '#FFFFFF', '#070B14');
  const numStroke = getHighContrastInk(numFill, '#070B14', '#FFFFFF');

  if (isReferee) {
    // Referee front chest pocket & FIFA official badge on left half (U 0–0.5)
    ctx.fillStyle = REFEREE_BLACK;
    ctx.fillRect(82, 138, 28, 34);
    ctx.beginPath();
    ctx.arc(166, 154, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  } else {
    // 1. Front Half (U 0–0.5, center x = 128): Manufacturer mark + Woven Club Shield Crest + Front Number
    ctx.fillStyle = trim;
    ctx.beginPath();
    ctx.moveTo(82, 155);
    ctx.lineTo(95, 138);
    ctx.lineTo(104, 155);
    ctx.closePath();
    ctx.fill();

    // Woven Club Shield Crest on left chest (x = 166, y = 148)
    ctx.save();
    ctx.translate(166, 148);
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(18, -15);
    ctx.lineTo(18, 4);
    ctx.quadraticCurveTo(18, 17, 0, 23);
    ctx.quadraticCurveTo(-18, 17, -18, 4);
    ctx.lineTo(-18, -15);
    ctx.closePath();
    ctx.fillStyle = '#070B14';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = trim;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 15px "Inter Tight", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(clubCode.slice(0, 1) || 'F', 0, 1);
    ctx.restore();

    // Front chest squad number (x = 128, y = 250) with heavy broadcast outline
    ctx.save();
    ctx.translate(128, 250);
    ctx.font = '900 94px "Inter Tight", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 10;
    ctx.strokeStyle = numStroke;
    ctx.strokeText(String(number), 0, 0);
    ctx.fillStyle = numFill;
    ctx.fillText(String(number), 0, 0);
    ctx.restore();

    // 2. Back Half (U 0.5–1.0, center x = 384): Upper-back name + Large Back Squad Number
    const backLabel = role === 'GK' ? `${clubCode} GK` : clubCode;
    ctx.save();
    ctx.translate(384, 134);
    ctx.font = '800 30px "Inter Tight", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 6.5;
    ctx.strokeStyle = numStroke;
    ctx.strokeText(backLabel, 0, 0);
    ctx.fillStyle = numFill;
    ctx.fillText(backLabel, 0, 0);
    ctx.restore();

    ctx.save();
    ctx.translate(384, 264);
    ctx.font = '900 160px "Inter Tight", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 14;
    ctx.strokeStyle = numStroke;
    ctx.strokeText(String(number), 0, 0);
    ctx.fillStyle = numFill;
    ctx.fillText(String(number), 0, 0);
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Pure helper (unit-testable in Node) that computes the scale factor and ground-alignment
 * translation from a raw model's Box3 min/max bounds so that:
 *   1. Normalized height matches ~1.8m (36.9 world units on the pitch)
 *   2. Feet sit flush at y = 0
 *   3. Model is centered horizontally on (x = 0, z = 0)
 */
export function computeBox3Normalization(
  min: { x: number; y: number; z: number },
  max: { x: number; y: number; z: number },
  targetHeightMeters = NORMALIZED_PLAYER_HEIGHT_METERS,
  worldUnitsPerMeter = WORLD_UNITS_PER_METER
): ModelBoxNormalizationResult {
  const rawHeight = Math.max(0.001, max.y - min.y);
  const worldHeightUnits = targetHeightMeters * worldUnitsPerMeter;
  const scaleFactor = worldHeightUnits / rawHeight;

  const centerX = (min.x + max.x) * 0.5;
  const centerZ = (min.z + max.z) * 0.5;

  return {
    normalizedHeightMeters: targetHeightMeters,
    worldHeightUnits,
    scaleFactor,
    offsetX: -centerX * scaleFactor,
    offsetY: -min.y * scaleFactor,
    offsetZ: -centerZ * scaleFactor,
  };
}

/**
 * Pure helper (unit-testable in Node) that maps a player's live gameplay state
 * across all 13 embedded skeletal animation clips:
 * - Locomotion: `Idle`, `Jog`, `Sprint`, `Dribble` (when player owns the ball), `GK_Ready`
 * - One-shot Actions: `Pass` ([J]), `Shoot` ([K] / [U]), `Header` (aerial contact), `SlideTackle` ([L]), `ThrowIn`
 * - Celebration & Goalkeeper Dives: `Celebrate`, `GK_Dive_L`, `GK_Dive_R`
 */
export function selectFootballerAnimationState(params: {
  speed: number;
  isSprinting: boolean;
  hasBall?: boolean;
  tackleState: PlayerEntity['tackleState'];
  kickSwingTimer: number;
  kickType?: 'pass' | 'shoot' | 'header' | 'throw_in';
  isHeader?: boolean;
  isThrowIn?: boolean;
  isCelebrating?: boolean;
  emotionState: PlayerEntity['emotionState'];
  role?: PlayerEntity['role'];
  isGkDiving?: boolean;
  gkDiveDir?: number;
}): {
  clip: FootballerClipKind;
  state: FootballerAnimSubState;
  timeScale: number;
} {
  const {
    speed,
    isSprinting,
    hasBall = false,
    tackleState,
    kickSwingTimer,
    kickType,
    isHeader = false,
    isThrowIn = false,
    isCelebrating = false,
    emotionState,
    role,
    isGkDiving = false,
    gkDiveDir = 1,
  } = params;

  // 1. Goalkeeper Dive (chosen by incoming shot side: negative -> GK_Dive_L, positive -> GK_Dive_R)
  if (isGkDiving) {
    const diveClip: FootballerClipKind =
      gkDiveDir < 0 ? 'GK_Dive_L' : 'GK_Dive_R';
    return { clip: diveClip, state: diveClip, timeScale: 1.15 };
  }

  // 2. Throw-In set piece action
  if (isThrowIn || kickType === 'throw_in' || kickSwingTimer > 0.44) {
    return { clip: 'ThrowIn', state: 'ThrowIn', timeScale: 1.1 };
  }

  // 3. Aerial ball contact Header
  if (
    isHeader ||
    kickType === 'header' ||
    (kickSwingTimer > 0.38 && kickSwingTimer <= 0.44)
  ) {
    return { clip: 'Header', state: 'Header', timeScale: 1.15 };
  }

  // 4. Goal Celebration (`GOAL_CELEBRATION`)
  // 4. Celebrate during GOAL_CELEBRATION (running teammates/airplane/free-sprint runners use Sprint/Jog until slowing into huddle)
  const isStationaryCelebrate =
    emotionState === 'celebrate_knee_slide' ||
    emotionState === 'celebrate_fist_pump' ||
    emotionState === 'celebrate_shush' ||
    ((isCelebrating ||
      emotionState === 'celebrate_airplane' ||
      emotionState === 'celebrate_huddle') &&
      speed < 45);
  if (isStationaryCelebrate) {
    return { clip: 'Celebrate', state: 'Celebrate', timeScale: 1.05 };
  }

  // 5. Slide Tackle on [L]
  if (tackleState === 'active' || tackleState === 'windup') {
    return { clip: 'SlideTackle', state: 'SlideTackle', timeScale: 1.15 };
  }

  // 6. Pass on [J] vs Shoot on [K] / [U]
  if (kickSwingTimer > 0.01) {
    const isShoot =
      kickType === 'shoot' || (kickType !== 'pass' && kickSwingTimer > 0.285);
    const clip: FootballerClipKind = isShoot ? 'Shoot' : 'Pass';
    return {
      clip,
      state: clip,
      timeScale: isShoot ? 1.25 : 1.18,
    };
  }

  // 7. Locomotion (looping, timeScale matched to ground speed): Dribble, Sprint, Jog
  if (speed > 8) {
    if (hasBall) {
      const timeScale = Math.max(1.05, Math.min(1.88, speed / 102));
      return {
        clip: 'Dribble',
        state: 'Dribble',
        timeScale,
      };
    }

    const isSprintMode = isSprinting || speed > 165;
    if (isSprintMode) {
      const timeScale = Math.max(1.22, Math.min(2.05, speed / 128));
      return {
        clip: 'Sprint',
        state: 'Sprint',
        timeScale,
      };
    } else {
      const timeScale = Math.max(0.92, Math.min(1.62, speed / 98));
      return {
        clip: 'Jog',
        state: 'Jog',
        timeScale,
      };
    }
  }

  // 8. Goalkeeper Ready stance vs Outfield Idle
  if (role === 'GK') {
    return { clip: 'GK_Ready', state: 'GK_Ready', timeScale: 1.0 };
  }

  return { clip: 'Idle', state: 'Idle', timeScale: 1.0 };
}

export interface BoneBindPoseData {
  position: [number, number, number];
  quaternion: [number, number, number, number];
}

export type FootballerKitMaterial =
  | THREE.MeshStandardMaterial
  | THREE.MeshLambertMaterial;

export interface LoadedFootballerAsset {
  url: string;
  templateScene: THREE.Group;
  matchTemplateScene?: THREE.Group;
  animations: THREE.AnimationClip[];
  clipNames: string[];
  clipMap: Partial<Record<FootballerClipKind, THREE.AnimationClip>>;
  bindPoseMap: Map<string, BoneBindPoseData>;
  normalization: ModelBoxNormalizationResult;
}

export interface BoneBindTransformEntry {
  bone: THREE.Bone;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
}

export interface ClonedFootballerActor3D {
  id: string;
  isReferee: boolean;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  modelRoot: THREE.Object3D;
  contactShadowMesh: THREE.Mesh;
  sunShadowMesh: THREE.Mesh;
  kitCanvas: HTMLCanvasElement;
  kitTexture: THREE.CanvasTexture;
  jerseyMaterials: FootballerKitMaterial[];
  trimMaterials: FootballerKitMaterial[];
  shortsMaterials: FootballerKitMaterial[];
  socksMaterials: FootballerKitMaterial[];
  skinMaterials: FootballerKitMaterial[];
  hairMaterials: FootballerKitMaterial[];
  bootsMaterials: FootballerKitMaterial[];
  otherClonedMaterials: FootballerKitMaterial[];
  numberSprite: THREE.Sprite | null;
  cardMesh: THREE.Mesh | null;
  cardMat: THREE.MeshStandardMaterial | null;
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<FootballerClipKind, THREE.AnimationAction>>;
  activeClip: FootballerClipKind | null;
  activeSubState: FootballerAnimSubState;
  desiredLocomotionClip: FootballerClipKind;
  desiredLocomotionTimeScale: number;
  latchedKickClip: 'Pass' | 'Shoot' | 'Header' | 'ThrowIn' | null;
  prevKickSwingTimer: number;
  hipsBone: THREE.Bone | null;
  headBone: THREE.Bone | null;
  spineBone: THREE.Bone | null;
  leftArmBone: THREE.Bone | null;
  rightArmBone: THREE.Bone | null;
  leftLegBone: THREE.Bone | null;
  rightLegBone: THREE.Bone | null;
  leftKneeBone: THREE.Bone | null;
  rightKneeBone: THREE.Bone | null;
  allRigBones: THREE.Bone[];
  boneBindPoses: BoneBindTransformEntry[];
  lastPrimaryColor: string;
  lastSecondaryColor: string;
  lastShortsColor: string;
  lastPattern: JerseyPattern;
  lastClubCode: string;
  lastHitFlashing: boolean;
  lastYellowCards: number;
  lastRedCard: boolean;
  visualYaw: number;
  visualYawInitialized: boolean;
  prevFacingX: number;
  prevFacingZ: number;
  turnLean: number;
}

let cachedAssetPromise: Promise<LoadedFootballerAsset | null> | null = null;
let cachedAssetUrl = '';
let cachedLoadedAsset: LoadedFootballerAsset | null = null;

/**
 * Extracts the exact rest-pose position and quaternion for every bone in the loaded rig hierarchy.
 * Crucial because `Player_Rig` has non-identity bone rest rotations (e.g., `Thigh_L`/`Thigh_R` z=0.9999,
 * `Shoulder_L`/`Shoulder_R` z=±0.7927, `Foot_L`/`Foot_R` x=0.5455).
 */
export function extractRigBindPoseMap(
  root: THREE.Object3D
): Map<string, BoneBindPoseData> {
  const map = new Map<string, BoneBindPoseData>();
  root.traverse((node) => {
    if ((node as THREE.Bone).isBone) {
      const bone = node as THREE.Bone;
      map.set(bone.name, {
        position: [bone.position.x, bone.position.y, bone.position.z],
        quaternion: [
          bone.quaternion.x,
          bone.quaternion.y,
          bone.quaternion.z,
          bone.quaternion.w,
        ],
      });
    }
  });
  return map;
}

/**
 * Returns the compact upper-arm adduction and natural forearm elbow-flex Euler offsets
 * for each of the 13 clips so hands and elbows stay tucked naturally close to the torso
 * instead of flaring out wide.
 */
export interface LocomotionArmSwingProfile {
  upperAdductZ: number;
  upperBasePitch: number;
  upperFwdAmp: number;
  upperBackAmp: number;
  upperInwardYaw: number;
  foreBaseFlex: number;
  foreFwdPump: number;
  foreBackExtend: number;
  foreTuckZ: number;
}

export const LOCOMOTION_ARM_SWING_PROFILES: Record<
  'Jog' | 'Sprint' | 'Dribble',
  LocomotionArmSwingProfile
> = {
  Jog: {
    upperAdductZ: 1.02,
    upperBasePitch: 0.04,
    upperFwdAmp: 0.66,
    upperBackAmp: 0.6,
    upperInwardYaw: 0.1,
    foreBaseFlex: 1.06,
    foreFwdPump: 0.44,
    foreBackExtend: 0.48,
    foreTuckZ: 0.14,
  },
  Sprint: {
    upperAdductZ: 1.0,
    upperBasePitch: 0.06,
    upperFwdAmp: 0.9,
    upperBackAmp: 0.8,
    upperInwardYaw: 0.12,
    foreBaseFlex: 1.14,
    foreFwdPump: 0.5,
    foreBackExtend: 0.56,
    foreTuckZ: 0.15,
  },
  Dribble: {
    upperAdductZ: 1.04,
    upperBasePitch: 0.24,
    upperFwdAmp: 0.72,
    upperBackAmp: 0.68,
    upperInwardYaw: 0.1,
    foreBaseFlex: 1.14,
    foreFwdPump: 0.48,
    foreBackExtend: 0.52,
    foreTuckZ: 0.15,
  },
};

export interface RunningHandMovementJudgeReport {
  clipKind: 'Jog' | 'Sprint' | 'Dribble';
  scoreOutOf10: number;
  handSagittalSpanMeters: number;
  handMinZMeters: number;
  handMaxZMeters: number;
  handVerticalPumpMeters: number;
  handMinXMeters: number;
  handMaxXMeters: number;
  elbowMinXMeters: number;
  contralateralCorrelation: number;
  breakdown: {
    sagittalExcursion: number;
    verticalElbowPump: number;
    contralateralPhase: number;
    compactLateralCorridor: number;
    velocityContinuity: number;
  };
}

/**
 * Evaluates a running AnimationClip (`Jog`, `Sprint`, or `Dribble`) on the 3D footballer rig
 * and returns a strict 10-point biomechanical score judging:
 *  1. Sagittal front-to-back hand excursion (`ΔZ` from behind hip pocket `Z < -0.22m` to in front of chest `Z > +0.38m`) [2.5 pts]
 *  2. Dynamic elbow flexion/extension & vertical hand pump (`ΔY >= 0.34m..0.46m`) [2.0 pts]
 *  3. Contralateral arm-leg phase synchronization (`Pearson r <= -0.95` against foot stride) [2.5 pts]
 *  4. Compact lateral corridor (no wide A-pose flare `X >= -0.34m` and no chest over-crossing `X <= -0.11m`) [1.5 pts]
 *  5. Smooth continuous velocity across the full stride loop (no flat/frozen dead zones) [1.5 pts]
 */
export function evaluateLocomotionHandMovementJudge(
  rigTemplateRoot: THREE.Object3D,
  clip: THREE.AnimationClip,
  clipKind: 'Jog' | 'Sprint' | 'Dribble'
): RunningHandMovementJudgeReport {
  const cloned = SkeletonUtils.clone(rigTemplateRoot);
  cloned.scale.setScalar(1);
  cloned.position.set(0, 0, 0);
  cloned.rotation.set(0, 0, 0);
  cloned.updateMatrixWorld(true);

  const byName = new Map<string, THREE.Object3D>();
  cloned.traverse((node) => {
    if (node.name) byName.set(node.name, node);
  });

  const foreL = byName.get('ForeArm_L');
  const foreR = byName.get('ForeArm_R');
  const footL = byName.get('Foot_L');
  const footR = byName.get('Foot_R');

  const handTipL = new THREE.Object3D();
  handTipL.position.set(0, 0.25, 0);
  foreL?.add(handTipL);

  const handTipR = new THREE.Object3D();
  handTipR.position.set(0, 0.25, 0);
  foreR?.add(handTipR);

  const mixer = new THREE.AnimationMixer(cloned);
  const action = mixer.clipAction(clip);
  action.play();

  const N = 24;
  const handLZ: number[] = [];
  const handLY: number[] = [];
  const handLX: number[] = [];
  const handRZ: number[] = [];
  const elbowLX: number[] = [];
  const footLZ: number[] = [];
  const footRZ: number[] = [];

  const vHL = new THREE.Vector3();
  const vHR = new THREE.Vector3();
  const vEL = new THREE.Vector3();
  const vFL = new THREE.Vector3();
  const vFR = new THREE.Vector3();

  for (let i = 0; i < N; i++) {
    const t = (i / N) * clip.duration;
    mixer.setTime(t);
    cloned.updateMatrixWorld(true);

    handTipL.getWorldPosition(vHL);
    handTipR.getWorldPosition(vHR);
    foreL?.getWorldPosition(vEL);
    footL?.getWorldPosition(vFL);
    footR?.getWorldPosition(vFR);

    handLZ.push(vHL.z);
    handLY.push(vHL.y);
    handLX.push(vHL.x);
    handRZ.push(vHR.z);
    elbowLX.push(vEL.x);
    footLZ.push(vFL.z);
    footRZ.push(vFR.z);
  }

  const minZ = Math.min(...handLZ);
  const maxZ = Math.max(...handLZ);
  const spanZ = maxZ - minZ;
  const minY = Math.min(...handLY);
  const maxY = Math.max(...handLY);
  const spanY = maxY - minY;
  const minX = Math.min(...handLX);
  const maxX = Math.max(...handLX);
  const minElbowX = Math.min(...elbowLX);

  // 1. Sagittal Front-to-Back Excursion Score (2.5 pts)
  const targetSpanZ = clipKind === 'Sprint' ? 0.82 : 0.64;
  const targetBackZ = clipKind === 'Sprint' ? -0.32 : -0.22;
  const targetFwdZ = clipKind === 'Sprint' ? 0.44 : 0.38;
  const sSpanZ = Math.min(1, spanZ / targetSpanZ);
  const sBackZ =
    minZ <= targetBackZ ? 1 : Math.max(0, 1 - (minZ - targetBackZ) * 4);
  const sFwdZ =
    maxZ >= targetFwdZ ? 1 : Math.max(0, 1 - (targetFwdZ - maxZ) * 4);
  const sagittalExcursion = 2.5 * (0.4 * sSpanZ + 0.3 * sBackZ + 0.3 * sFwdZ);

  // 2. Dynamic Vertical Hand Pump & Elbow Flexion Score (2.0 pts)
  const targetSpanY = clipKind === 'Sprint' ? 0.46 : 0.34;
  const verticalElbowPump = 2.0 * Math.min(1, spanY / targetSpanY);

  // 3. Contralateral Phase Opposition Score (2.5 pts)
  let num = 0;
  let d1 = 0;
  let d2 = 0;
  for (let i = 0; i < N; i++) {
    const fDiff = footLZ[i] - footRZ[i];
    const hDiff = handLZ[i] - handRZ[i];
    num += fDiff * hDiff;
    d1 += fDiff * fDiff;
    d2 += hDiff * hDiff;
  }
  const corr = d1 > 0 && d2 > 0 ? num / Math.sqrt(d1 * d2) : 0;
  const contralateralPhase =
    2.5 * Math.max(0, Math.min(1, (-corr - 0.5) / 0.48));

  // 4. Compact Lateral Corridor Score (1.5 pts)
  const flarePenalty =
    Math.max(0, -0.34 - minX) * 6 + Math.max(0, -0.3 - minElbowX) * 6;
  const crossPenalty = Math.max(0, maxX - -0.11) * 6;
  const compactLateralCorridor =
    1.5 * Math.max(0, 1 - flarePenalty - crossPenalty);

  // 5. Continuous Velocity Smoothness (1.5 pts)
  let activeFrames = 0;
  for (let i = 0; i < N; i++) {
    const next = (i + 1) % N;
    const dz = Math.abs(handLZ[next] - handLZ[i]);
    const dy = Math.abs(handLY[next] - handLY[i]);
    if (Math.hypot(dz, dy) > 0.012) activeFrames++;
  }
  const velocityContinuity = 1.5 * Math.min(1, activeFrames / (N * 0.82));

  const scoreOutOf10 = Number(
    (
      sagittalExcursion +
      verticalElbowPump +
      contralateralPhase +
      compactLateralCorridor +
      velocityContinuity
    ).toFixed(2)
  );

  return {
    clipKind,
    scoreOutOf10,
    handSagittalSpanMeters: Number(spanZ.toFixed(3)),
    handMinZMeters: Number(minZ.toFixed(2)),
    handMaxZMeters: Number(maxZ.toFixed(2)),
    handVerticalPumpMeters: Number(spanY.toFixed(3)),
    handMinXMeters: Number(minX.toFixed(2)),
    handMaxXMeters: Number(maxX.toFixed(2)),
    elbowMinXMeters: Number(minElbowX.toFixed(2)),
    contralateralCorrelation: Number(corr.toFixed(4)),
    breakdown: {
      sagittalExcursion: Number(sagittalExcursion.toFixed(2)),
      verticalElbowPump: Number(verticalElbowPump.toFixed(2)),
      contralateralPhase: Number(contralateralPhase.toFixed(2)),
      compactLateralCorridor: Number(compactLateralCorridor.toFixed(2)),
      velocityContinuity: Number(velocityContinuity.toFixed(2)),
    },
  };
}

export interface LocomotionFootGaitKnot {
  /** Normalized cycle progress [0..1] (0 = Left forward heel-strike, 0.50 = Left rear recovery) */
  u: number;
  /** Thigh local rx in degrees (negative = forward hip flexion, positive = rear hip extension) */
  hipDeg: number;
  /** Shin local rx in degrees (negative = knee flexion/heel-to-butt fold) */
  kneeDeg: number;
  /** Foot local rx in degrees (~66.1° neutral flat, >75° dorsiflexion toe-up, <40° plantarflexion toe-off) */
  ankleDeg: number;
}

export interface LocomotionFootGaitProfile {
  hipsBaseY: number;
  hipsBounceAmp: number;
  hipsForwardZ: number;
  hipsSwayX: number;
  thighAbductZDeg: number;
  knots: LocomotionFootGaitKnot[];
}

export const LOCOMOTION_FOOT_GAIT_PROFILES: Record<
  'Jog' | 'Sprint' | 'Dribble',
  LocomotionFootGaitProfile
> = {
  Jog: {
    hipsBaseY: 0.9,
    hipsBounceAmp: 0.032,
    hipsForwardZ: 0.0,
    hipsSwayX: 0.012,
    thighAbductZDeg: 179.4,
    knots: [
      { u: 0.0, hipDeg: -37, kneeDeg: -7, ankleDeg: 80 }, // Forward heel-strike (extended knee + active dorsiflexion)
      { u: 0.14, hipDeg: -14, kneeDeg: -22, ankleDeg: 61 }, // Loading response / flat boot roll-over
      { u: 0.27, hipDeg: 14, kneeDeg: -15, ankleDeg: 54 }, // Mid-stance support
      { u: 0.4, hipDeg: 35, kneeDeg: -14, ankleDeg: 31 }, // Toe-off push-off (-35° plantarflexion snap)
      { u: 0.56, hipDeg: 14, kneeDeg: -74, ankleDeg: 46 }, // Initial swing / heel kick-up launch
      { u: 0.72, hipDeg: -18, kneeDeg: -86, ankleDeg: 68 }, // High hamstring recovery fold (Ankle Y ~0.39m)
      { u: 0.87, hipDeg: -39, kneeDeg: -42, ankleDeg: 77 }, // Terminal swing shin whip
      { u: 1.0, hipDeg: -37, kneeDeg: -7, ankleDeg: 80 },
    ],
  },
  Sprint: {
    hipsBaseY: 0.885,
    hipsBounceAmp: 0.044,
    hipsForwardZ: 0.02,
    hipsSwayX: 0.015,
    thighAbductZDeg: 179.2,
    knots: [
      { u: 0.0, hipDeg: -48, kneeDeg: -8, ankleDeg: 82 }, // Aggressive forward reach & dorsiflexed strike
      { u: 0.13, hipDeg: -16, kneeDeg: -23, ankleDeg: 61 }, // Ground contact roll-over
      { u: 0.26, hipDeg: 18, kneeDeg: -15, ankleDeg: 52 }, // Stance drive
      { u: 0.39, hipDeg: 43, kneeDeg: -12, ankleDeg: 28 }, // Explosive toe-off (-38° plantarflexion)
      { u: 0.55, hipDeg: 15, kneeDeg: -86, ankleDeg: 42 }, // Rapid heel lift
      { u: 0.71, hipDeg: -25, kneeDeg: -106, ankleDeg: 70 }, // High rear heel-to-glute sprint recovery (Ankle Y ~0.49m)
      { u: 0.86, hipDeg: -50, kneeDeg: -48, ankleDeg: 79 }, // High-knee drive & shin whip
      { u: 1.0, hipDeg: -48, kneeDeg: -8, ankleDeg: 82 },
    ],
  },
  Dribble: {
    hipsBaseY: 0.885,
    hipsBounceAmp: 0.028,
    hipsForwardZ: 0.015,
    hipsSwayX: 0.016,
    thighAbductZDeg: 178.8,
    knots: [
      { u: 0.0, hipDeg: -35, kneeDeg: -8, ankleDeg: 79 }, // Controlled close-touch forward reach
      { u: 0.14, hipDeg: -12, kneeDeg: -24, ankleDeg: 61 }, // Athletic stance absorption
      { u: 0.27, hipDeg: 13, kneeDeg: -16, ankleDeg: 54 }, // Roll-over support
      { u: 0.4, hipDeg: 32, kneeDeg: -15, ankleDeg: 33 }, // Quick ball-touch push-off (-33° plantarflexion)
      { u: 0.56, hipDeg: 12, kneeDeg: -70, ankleDeg: 48 }, // Quick heel recovery lift
      { u: 0.72, hipDeg: -17, kneeDeg: -82, ankleDeg: 67 }, // Mid-swing knee fold
      { u: 0.87, hipDeg: -37, kneeDeg: -38, ankleDeg: 76 }, // Forward touch preparation
      { u: 1.0, hipDeg: -35, kneeDeg: -8, ankleDeg: 79 },
    ],
  },
};

export interface RunningFootMovementJudgeReport {
  clipKind: 'Jog' | 'Sprint' | 'Dribble';
  scoreOutOf10: number;
  toeSagittalStrideMeters: number;
  ankleSagittalStrideMeters: number;
  ankleVerticalClearanceMeters: number;
  ankleFlexionRangeDeg: number;
  kneeFlexionRangeDeg: number;
  minToeHeightMeters: number;
  antiPhaseCorrelation: number;
  breakdown: {
    sagittalStrideExcursion: number;
    verticalHeelRecovery: number;
    ankleArticulation: number;
    kneeDriveCycle: number;
    groundClearanceAndAntiPhase: number;
  };
}

/**
 * Evaluates a running AnimationClip (`Jog`, `Sprint`, or `Dribble`) on the 3D footballer rig
 * and returns a strict 10-point biomechanical score judging lower-body and foot movement:
 *  1. Sagittal Stride Length (`Toe ΔZ >= 1.05m..1.35m` from full forward reach to rear push-off) [2.5 pts]
 *  2. Vertical Heel Recovery Clearance (`Ankle ΔY >= 0.28m..0.42m` hamstring fold off the turf) [2.0 pts]
 *  3. Active Ankle Dorsiflexion & Plantarflexion (`Foot_L/R Δrx >= 42°..52°`, never frozen at 0°) [2.5 pts]
 *  4. Knee Flexion–Extension Cycle (`Shin_L/R Δrx >= 68°..88°`, straight reach to folded recovery) [1.5 pts]
 *  5. Ground Contact Integrity (`minToeY in [0.00m, 0.035m]`, zero underground stabbing) & 180° Left/Right Anti-Phase Symmetry (`r <= -0.95`) [1.5 pts]
 */
export function evaluateLocomotionFootMovementJudge(
  rigTemplateRoot: THREE.Object3D,
  clip: THREE.AnimationClip,
  clipKind: 'Jog' | 'Sprint' | 'Dribble'
): RunningFootMovementJudgeReport {
  const cloned = SkeletonUtils.clone(rigTemplateRoot);
  cloned.scale.setScalar(1);
  cloned.position.set(0, 0, 0);
  cloned.rotation.set(0, 0, 0);
  cloned.updateMatrixWorld(true);

  const byName = new Map<string, THREE.Object3D>();
  cloned.traverse((node) => {
    if (node.name) byName.set(node.name, node);
  });

  const shinL = byName.get('Shin_L');
  const footL = byName.get('Foot_L');
  const footR = byName.get('Foot_R');

  const toeTipL = new THREE.Object3D();
  toeTipL.position.set(0, 0.16, 0);
  footL?.add(toeTipL);

  const toeTipR = new THREE.Object3D();
  toeTipR.position.set(0, 0.16, 0);
  footR?.add(toeTipR);

  const mixer = new THREE.AnimationMixer(cloned);
  const action = mixer.clipAction(clip);
  action.play();

  const N = 24;
  const ankleLZ: number[] = [];
  const ankleLY: number[] = [];
  const ankleRZ: number[] = [];
  const toeLZ: number[] = [];
  const toeLY: number[] = [];
  const toeRY: number[] = [];
  const shinRxDeg: number[] = [];
  const footRxDeg: number[] = [];

  const vAL = new THREE.Vector3();
  const vAR = new THREE.Vector3();
  const vTL = new THREE.Vector3();
  const vTR = new THREE.Vector3();
  const e = new THREE.Euler();

  for (let i = 0; i < N; i++) {
    const t = (i / N) * clip.duration;
    mixer.setTime(t);
    cloned.updateMatrixWorld(true);

    footL?.getWorldPosition(vAL);
    footR?.getWorldPosition(vAR);
    toeTipL.getWorldPosition(vTL);
    toeTipR.getWorldPosition(vTR);

    ankleLZ.push(vAL.z);
    ankleLY.push(vAL.y);
    ankleRZ.push(vAR.z);
    toeLZ.push(vTL.z);
    toeLY.push(vTL.y);
    toeRY.push(vTR.y);

    if (shinL) {
      e.setFromQuaternion(shinL.quaternion, 'XYZ');
      shinRxDeg.push((e.x * 180) / Math.PI);
    }
    if (footL) {
      e.setFromQuaternion(footL.quaternion, 'XYZ');
      footRxDeg.push((e.x * 180) / Math.PI);
    }
  }

  const spanToeZ = Math.max(...toeLZ) - Math.min(...toeLZ);
  const spanAnkleZ = Math.max(...ankleLZ) - Math.min(...ankleLZ);
  const spanAnkleY = Math.max(...ankleLY) - Math.min(...ankleLY);
  const spanAnkleDeg = Math.max(...footRxDeg) - Math.min(...footRxDeg);
  const spanKneeDeg = Math.max(...shinRxDeg) - Math.min(...shinRxDeg);
  const minToeY = Math.min(...toeLY, ...toeRY);

  // 1. Sagittal Stride Length Score (2.5 pts)
  const targetToeZ =
    clipKind === 'Sprint' ? 1.32 : clipKind === 'Jog' ? 1.12 : 1.05;
  const sagittalStrideExcursion = 2.5 * Math.min(1, spanToeZ / targetToeZ);

  // 2. Vertical Heel Recovery Clearance Score (2.0 pts)
  const targetAnkleY =
    clipKind === 'Sprint' ? 0.42 : clipKind === 'Jog' ? 0.32 : 0.28;
  const verticalHeelRecovery = 2.0 * Math.min(1, spanAnkleY / targetAnkleY);

  // 3. Active Ankle Dorsiflexion & Plantarflexion Score (2.5 pts)
  const targetAnkleDeg = clipKind === 'Sprint' ? 50 : 42;
  const ankleArticulation = 2.5 * Math.min(1, spanAnkleDeg / targetAnkleDeg);

  // 4. Knee Flexion-Extension Drive Cycle Score (1.5 pts)
  const targetKneeDeg =
    clipKind === 'Sprint' ? 88 : clipKind === 'Jog' ? 72 : 68;
  const kneeDriveCycle = 1.5 * Math.min(1, spanKneeDeg / targetKneeDeg);

  // 5. Ground Contact Integrity & Left/Right Anti-Phase Symmetry (1.5 pts)
  const sinkPenalty = Math.max(0, -0.002 - minToeY) * 28;
  const floatPenalty = Math.max(0, minToeY - 0.045) * 18;
  const groundScore = Math.max(0, 1 - sinkPenalty - floatPenalty);

  const meanL = ankleLZ.reduce((a, b) => a + b, 0) / N;
  const meanR = ankleRZ.reduce((a, b) => a + b, 0) / N;
  let numInst = 0;
  let numHalf = 0;
  let d1 = 0;
  let d2 = 0;
  const halfN = Math.floor(N / 2);
  for (let i = 0; i < N; i++) {
    const dl = ankleLZ[i] - meanL;
    const dr = ankleRZ[i] - meanR;
    const drHalf = ankleRZ[(i + halfN) % N] - meanR;
    numInst += dl * dr;
    numHalf += dl * drHalf;
    d1 += dl * dl;
    d2 += dr * dr;
  }
  const denom = d1 > 0 && d2 > 0 ? Math.sqrt(d1 * d2) : 1;
  const corrInstant = numInst / denom;
  const corrHalfShift = numHalf / denom;
  const antiPhaseCorr = 0.5 * corrInstant - 0.5 * corrHalfShift;
  const symScore = Math.max(0, Math.min(1, (-antiPhaseCorr - 0.7) / 0.25));
  const groundClearanceAndAntiPhase =
    1.5 * (0.55 * groundScore + 0.45 * symScore);

  const scoreOutOf10 = Number(
    (
      sagittalStrideExcursion +
      verticalHeelRecovery +
      ankleArticulation +
      kneeDriveCycle +
      groundClearanceAndAntiPhase
    ).toFixed(2)
  );

  return {
    clipKind,
    scoreOutOf10,
    toeSagittalStrideMeters: Number(spanToeZ.toFixed(3)),
    ankleSagittalStrideMeters: Number(spanAnkleZ.toFixed(3)),
    ankleVerticalClearanceMeters: Number(spanAnkleY.toFixed(3)),
    ankleFlexionRangeDeg: Number(spanAnkleDeg.toFixed(1)),
    kneeFlexionRangeDeg: Number(spanKneeDeg.toFixed(1)),
    minToeHeightMeters: Number(minToeY.toFixed(3)),
    antiPhaseCorrelation: Number(antiPhaseCorr.toFixed(4)),
    breakdown: {
      sagittalStrideExcursion: Number(sagittalStrideExcursion.toFixed(2)),
      verticalHeelRecovery: Number(verticalHeelRecovery.toFixed(2)),
      ankleArticulation: Number(ankleArticulation.toFixed(2)),
      kneeDriveCycle: Number(kneeDriveCycle.toFixed(2)),
      groundClearanceAndAntiPhase: Number(
        groundClearanceAndAntiPhase.toFixed(2)
      ),
    },
  };
}

/**
 * Smoothly interpolates a periodic [0..1] gait knot curve using cosine easing
 * between adjacent biomechanical gait phases.
 */
function samplePeriodicGaitKnots(
  knots: LocomotionFootGaitKnot[],
  uRaw: number
): { hipDeg: number; kneeDeg: number; ankleDeg: number } {
  const u = ((uRaw % 1) + 1) % 1;
  for (let i = 0; i < knots.length - 1; i++) {
    const k0 = knots[i];
    const k1 = knots[i + 1];
    if (u >= k0.u && u <= k1.u) {
      const span = Math.max(1e-6, k1.u - k0.u);
      const localT = (u - k0.u) / span;
      const s = 0.5 - 0.5 * Math.cos(localT * Math.PI);
      return {
        hipDeg: k0.hipDeg + (k1.hipDeg - k0.hipDeg) * s,
        kneeDeg: k0.kneeDeg + (k1.kneeDeg - k0.kneeDeg) * s,
        ankleDeg: k0.ankleDeg + (k1.ankleDeg - k0.ankleDeg) * s,
      };
    }
  }
  const last = knots[knots.length - 1];
  return {
    hipDeg: last.hipDeg,
    kneeDeg: last.kneeDeg,
    ankleDeg: last.ankleDeg,
  };
}

/**
 * Returns the compact upper-arm adduction and natural forearm elbow-flex Euler offsets
 * for non-running stance and one-shot clips (`Idle`, `Pass`, `Shoot`, `Header`, `SlideTackle`,
 * `GK_Ready`, `Celebrate`).
 */
function getClipArmTuckAdjustments(kind: FootballerClipKind): {
  upperAdductZ: number;
  upperPitchX: number;
  foreFlexX: number;
  foreTuckZ: number;
  counterSwingAmpX: number;
} | null {
  switch (kind) {
    case 'Idle':
      return {
        upperAdductZ: 0.44,
        upperPitchX: 0.05,
        foreFlexX: 0.38,
        foreTuckZ: 0.14,
        counterSwingAmpX: 0,
      };
    case 'Pass':
      return {
        upperAdductZ: 0.88,
        upperPitchX: 0.08,
        foreFlexX: 0.78,
        foreTuckZ: 0.16,
        counterSwingAmpX: 0.48,
      };
    case 'SlideTackle':
      return {
        upperAdductZ: 0.76,
        upperPitchX: 0.12,
        foreFlexX: 0.72,
        foreTuckZ: 0.16,
        counterSwingAmpX: 0.42,
      };
    case 'Shoot':
      return {
        upperAdductZ: 0.72,
        upperPitchX: 0.08,
        foreFlexX: 0.78,
        foreTuckZ: 0.16,
        counterSwingAmpX: 0.25,
      };
    case 'Header':
      return {
        upperAdductZ: 0.78,
        upperPitchX: 0.12,
        foreFlexX: 0.74,
        foreTuckZ: 0.16,
        counterSwingAmpX: 0,
      };
    case 'GK_Ready':
      return {
        upperAdductZ: 0.62,
        upperPitchX: 0.16,
        foreFlexX: 0.82,
        foreTuckZ: 0.18,
        counterSwingAmpX: 0,
      };
    case 'Celebrate':
      return {
        upperAdductZ: 0.22,
        upperPitchX: 0,
        foreFlexX: 0.35,
        foreTuckZ: 0.1,
        counterSwingAmpX: 0,
      };
    default:
      // ThrowIn, GK_Dive_L, GK_Dive_R keep their full overhead/extension reach
      return null;
  }
}

/**
 * Synthesizes a complete 25-keyframe 4-phase biomechanical lower-body & ankle gait cycle
 * (`Hips.position`, `Thigh_L/R`, `Shin_L/R`, `Foot_L/R`) together with contralateral phase-locked
 * `ZYX` arm & forearm swing tracks (`UpperArm_L/R`, `ForeArm_L/R`) for `Jog`, `Sprint`, and `Dribble`.
 *
 * Includes an analytical inverse-kinematic turf-contact clamp on `Foot_L/R` during mid-stance
 * roll-over so the boot sole stays flush on the pitch (`Toe.y >= 0.022m`) without ever digging
 * underground, then snaps through `-33°..-38°` plantarflexion at toe-off and `+13°..+16°`
 * dorsiflexion at heel-strike.
 */
function buildBiomechanicalLocomotionGaitTracks(
  rawClip: THREE.AnimationClip,
  clipKind: 'Jog' | 'Sprint' | 'Dribble',
  baseTracks: THREE.KeyframeTrack[]
): THREE.KeyframeTrack[] {
  const armProfile = LOCOMOTION_ARM_SWING_PROFILES[clipKind];
  const footProfile = LOCOMOTION_FOOT_GAIT_PROFILES[clipKind];
  const dur = Math.max(0.1, rawClip.duration || 0.8);

  const steps = 24;
  const count = steps + 1;
  const times = new Float32Array(count);

  const hipsPos = new Float32Array(count * 3);
  const thighL = new Float32Array(count * 4);
  const thighR = new Float32Array(count * 4);
  const shinL = new Float32Array(count * 4);
  const shinR = new Float32Array(count * 4);
  const footL = new Float32Array(count * 4);
  const footR = new Float32Array(count * 4);
  const uL = new Float32Array(count * 4);
  const uR = new Float32Array(count * 4);
  const fL = new Float32Array(count * 4);
  const fR = new Float32Array(count * 4);

  const e = new THREE.Euler();
  const q = new THREE.Quaternion();
  const deg2rad = Math.PI / 180;
  const rad2deg = 180 / Math.PI;

  const armWaveRaw: number[] = [];

  // Phase-lock gait cycle to the raw clip's pelvic & torso counter-rotation (Left heel-strike at u = 0.25)
  const phaseOffset = -0.25;

  for (let i = 0; i < count; i++) {
    const u = i / steps;
    const gaitU = ((u + phaseOffset) % 1 + 1) % 1;
    times[i] = u * dur;

    // Double-frequency vertical flight bounce (peaks during push-off flight at gaitU=0.40 and gaitU=0.90)
    const bounce =
      -Math.cos((gaitU - 0.14) * 4 * Math.PI) * footProfile.hipsBounceAmp;
    const sway = Math.sin(gaitU * 2 * Math.PI) * footProfile.hipsSwayX;
    const hipsY = footProfile.hipsBaseY + bounce;
    hipsPos.set([sway, hipsY, footProfile.hipsForwardZ], i * 3);

    const kL = samplePeriodicGaitKnots(footProfile.knots, gaitU);
    const kR = samplePeriodicGaitKnots(footProfile.knots, (gaitU + 0.5) % 1);

    // Analytical sagittal ankle height & inverse-kinematic turf-contact clamp (Toe.y >= 0.022m)
    const hipLRad = -kL.hipDeg * deg2rad;
    const shinLRad = (-kL.hipDeg + kL.kneeDeg) * deg2rad;
    const ankleLY =
      hipsY - 0.02 - 0.44 * Math.cos(hipLRad) - 0.386 * Math.cos(shinLRad);
    let ankleLDeg = kL.ankleDeg;
    if (ankleLY < 0.182) {
      const cosFloorL = Math.max(-1, Math.min(1, (ankleLY - 0.022) / 0.16));
      const minGlobalFootLDeg = Math.acos(cosFloorL) * rad2deg;
      ankleLDeg = Math.max(ankleLDeg, minGlobalFootLDeg + kL.hipDeg - kL.kneeDeg);
    }

    const hipRRad = -kR.hipDeg * deg2rad;
    const shinRRad = (-kR.hipDeg + kR.kneeDeg) * deg2rad;
    const ankleRY =
      hipsY - 0.02 - 0.44 * Math.cos(hipRRad) - 0.386 * Math.cos(shinRRad);
    let ankleRDeg = kR.ankleDeg;
    if (ankleRY < 0.182) {
      const cosFloorR = Math.max(-1, Math.min(1, (ankleRY - 0.022) / 0.16));
      const minGlobalFootRDeg = Math.acos(cosFloorR) * rad2deg;
      ankleRDeg = Math.max(ankleRDeg, minGlobalFootRDeg + kR.hipDeg - kR.kneeDeg);
    }

    // Thigh_L & Thigh_R (bind pose rz = ±180°, local X pitch swings along world -X)
    e.set(
      kL.hipDeg * deg2rad,
      0,
      footProfile.thighAbductZDeg * deg2rad,
      'XYZ'
    );
    q.setFromEuler(e);
    thighL.set([q.x, q.y, q.z, q.w], i * 4);

    e.set(
      kR.hipDeg * deg2rad,
      0,
      -footProfile.thighAbductZDeg * deg2rad,
      'XYZ'
    );
    q.setFromEuler(e);
    thighR.set([q.x, q.y, q.z, q.w], i * 4);

    // Shin_L & Shin_R (local rx < 0 folds heel backward toward hamstring)
    e.set(kL.kneeDeg * deg2rad, 0, 0, 'XYZ');
    q.setFromEuler(e);
    shinL.set([q.x, q.y, q.z, q.w], i * 4);

    e.set(kR.kneeDeg * deg2rad, 0, 0, 'XYZ');
    q.setFromEuler(e);
    shinR.set([q.x, q.y, q.z, q.w], i * 4);

    // Foot_L & Foot_R (dorsiflexed at heel-strike, turf-clamped at mid-stance, plantarflexed at toe-off)
    e.set(ankleLDeg * deg2rad, 0, 0, 'XYZ');
    q.setFromEuler(e);
    footL.set([q.x, q.y, q.z, q.w], i * 4);

    e.set(ankleRDeg * deg2rad, 0, 0, 'XYZ');
    q.setFromEuler(e);
    footR.set([q.x, q.y, q.z, q.w], i * 4);

    // Analytical sagittal ankle difference (zL - zR) to phase-lock contralateral arm pump
    const zL = 0.44 * Math.sin(hipLRad) + 0.386 * Math.sin(shinLRad);
    const zR = 0.44 * Math.sin(hipRRad) + 0.386 * Math.sin(shinRRad);
    armWaveRaw.push(-(zL - zR));
  }

  const maxArmWave = Math.max(...armWaveRaw.map((v) => Math.abs(v)), 0.001);

  for (let i = 0; i < count; i++) {
    const sL = armWaveRaw[i] / maxArmWave;
    const sR = -sL;

    // 1. UpperArm_L (ZYX: Z adduction in shoulder frame first, then sagittal X swing)
    const pitchL =
      armProfile.upperBasePitch +
      (sL >= 0 ? sL * armProfile.upperFwdAmp : sL * armProfile.upperBackAmp);
    const yawL = sL * armProfile.upperInwardYaw;
    const adductL = armProfile.upperAdductZ - Math.max(0, sL) * 0.05;
    e.set(pitchL, yawL, adductL, 'ZYX');
    q.setFromEuler(e);
    uL.set([q.x, q.y, q.z, q.w], i * 4);

    // 2. UpperArm_R (contralateral opposite phase)
    const pitchR =
      armProfile.upperBasePitch +
      (sR >= 0 ? sR * armProfile.upperFwdAmp : sR * armProfile.upperBackAmp);
    const yawR = -sR * armProfile.upperInwardYaw;
    const adductR = -(armProfile.upperAdductZ - Math.max(0, sR) * 0.05);
    e.set(pitchR, yawR, adductR, 'ZYX');
    q.setFromEuler(e);
    uR.set([q.x, q.y, q.z, q.w], i * 4);

    // 3. ForeArm_L (dynamic elbow pump: flexes up on forward swing, extends back on downswing)
    const flexL =
      armProfile.foreBaseFlex +
      (sL >= 0 ? sL * armProfile.foreFwdPump : sL * armProfile.foreBackExtend);
    const tuckL = armProfile.foreTuckZ + Math.max(0, sL) * 0.14;
    e.set(flexL, 0, tuckL, 'ZYX');
    q.setFromEuler(e);
    fL.set([q.x, q.y, q.z, q.w], i * 4);

    // 4. ForeArm_R (contralateral dynamic elbow pump)
    const flexR =
      armProfile.foreBaseFlex +
      (sR >= 0 ? sR * armProfile.foreFwdPump : sR * armProfile.foreBackExtend);
    const tuckR = -(armProfile.foreTuckZ + Math.max(0, sR) * 0.14);
    e.set(flexR, 0, tuckR, 'ZYX');
    q.setFromEuler(e);
    fR.set([q.x, q.y, q.z, q.w], i * 4);
  }

  const replacedNames = new Set([
    'Hips.position',
    'Thigh_L.quaternion',
    'Thigh_R.quaternion',
    'Shin_L.quaternion',
    'Shin_R.quaternion',
    'Foot_L.quaternion',
    'Foot_R.quaternion',
    'UpperArm_L.quaternion',
    'UpperArm_R.quaternion',
    'ForeArm_L.quaternion',
    'ForeArm_R.quaternion',
  ]);

  const filtered = baseTracks
    .filter((t) => !replacedNames.has(t.name))
    .map((t) => {
      // Fix homolateral Chest Y/Z twist in Dribble so upper torso counter-rotates with shoulders & hips
      if (clipKind === 'Dribble' && t.name === 'Chest.quaternion') {
        const vals = Float32Array.from(t.values);
        for (let k = 0; k < t.times.length; k++) {
          vals[k * 4 + 1] = -vals[k * 4 + 1];
          vals[k * 4 + 2] = -vals[k * 4 + 2];
        }
        return new THREE.QuaternionKeyframeTrack(
          t.name,
          Float32Array.from(t.times),
          vals
        );
      }
      return t;
    });

  filtered.push(
    new THREE.VectorKeyframeTrack('Hips.position', times, hipsPos),
    new THREE.QuaternionKeyframeTrack('Thigh_L.quaternion', times, thighL),
    new THREE.QuaternionKeyframeTrack('Thigh_R.quaternion', times, thighR),
    new THREE.QuaternionKeyframeTrack('Shin_L.quaternion', times, shinL),
    new THREE.QuaternionKeyframeTrack('Shin_R.quaternion', times, shinR),
    new THREE.QuaternionKeyframeTrack('Foot_L.quaternion', times, footL),
    new THREE.QuaternionKeyframeTrack('Foot_R.quaternion', times, footR),
    new THREE.QuaternionKeyframeTrack('UpperArm_L.quaternion', times, uL),
    new THREE.QuaternionKeyframeTrack('UpperArm_R.quaternion', times, uR),
    new THREE.QuaternionKeyframeTrack('ForeArm_L.quaternion', times, fL),
    new THREE.QuaternionKeyframeTrack('ForeArm_R.quaternion', times, fR)
  );

  return filtered;
}

/**
 * Ensures every AnimationClip has complete rest-pose tracks for all bones in the rig using
 * their true bind-pose quaternions and Hips position, synthesizes full 4-phase lower-body,
 * ankle, and contralateral arm gait tracks for `Jog`, `Sprint`, and `Dribble`, and bakes
 * `ZYX` arm adduction + instep plantarflexion (`Foot_R`) into one-shot action clips
 * (`Pass`, `Shoot`, `SlideTackle`, etc.).
 */
function ensureCompleteClipTracks(
  clip: THREE.AnimationClip,
  bindPoseMap: Map<string, BoneBindPoseData>,
  clipKind: FootballerClipKind
): THREE.AnimationClip {
  const existingNames = new Set(clip.tracks.map((t) => t.name));
  const dur = Math.max(0.1, clip.duration || 0.8);
  const extraTracks: THREE.KeyframeTrack[] = [];

  const hipsBind = bindPoseMap.get('Hips');
  if (hipsBind && !existingNames.has('Hips.position')) {
    const [hx, hy, hz] = hipsBind.position;
    extraTracks.push(
      new THREE.VectorKeyframeTrack(
        'Hips.position',
        [0, dur],
        [hx, hy, hz, hx, hy, hz]
      )
    );
  }

  for (const [boneName, bindData] of bindPoseMap.entries()) {
    const trackName = `${boneName}.quaternion`;
    if (!existingNames.has(trackName)) {
      const [qx, qy, qz, qw] = bindData.quaternion;
      extraTracks.push(
        new THREE.QuaternionKeyframeTrack(
          trackName,
          [0, dur],
          [qx, qy, qz, qw, qx, qy, qz, qw]
        )
      );
    }
  }

  const allTracks = [...clip.tracks, ...extraTracks];

  // For running locomotion clips (Jog, Sprint, Dribble), synthesize full 4-phase foot/leg gait + contralateral arm tracks
  if (clipKind === 'Jog' || clipKind === 'Sprint' || clipKind === 'Dribble') {
    const locoTracks = buildBiomechanicalLocomotionGaitTracks(
      clip,
      clipKind,
      allTracks
    );
    return new THREE.AnimationClip(clip.name, dur, locoTracks);
  }

  const armAdj = getClipArmTuckAdjustments(clipKind);
  if (!armAdj) {
    return new THREE.AnimationClip(clip.name, dur, allTracks);
  }

  const qBase = new THREE.Quaternion();
  const eZyx = new THREE.Euler();

  const adjustedTracks = allTracks.map((track) => {
    // Add dynamic laces-down instep plantarflexion to Foot_R during Shoot and SlideTackle
    if (
      track.name === 'Foot_R.quaternion' &&
      (clipKind === 'Shoot' || clipKind === 'SlideTackle')
    ) {
      const steps = 12;
      const newTimes = new Float32Array(steps + 1);
      const newValues = new Float32Array((steps + 1) * 4);
      const plantarAmp = clipKind === 'Shoot' ? 0.58 : 0.5;
      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        newTimes[s] = u * dur;
        const pulse = Math.sin(u * Math.PI);
        qBase.set(
          track.values[0],
          track.values[1],
          track.values[2],
          track.values[3]
        );
        eZyx.setFromQuaternion(qBase, 'XYZ');
        eZyx.set(eZyx.x - pulse * plantarAmp, eZyx.y, eZyx.z, 'XYZ');
        qBase.setFromEuler(eZyx).normalize();
        newValues.set([qBase.x, qBase.y, qBase.z, qBase.w], s * 4);
      }
      return new THREE.QuaternionKeyframeTrack(track.name, newTimes, newValues);
    }

    if (
      track.name !== 'UpperArm_L.quaternion' &&
      track.name !== 'UpperArm_R.quaternion' &&
      track.name !== 'ForeArm_L.quaternion' &&
      track.name !== 'ForeArm_R.quaternion'
    ) {
      return track;
    }

    const isUpper = track.name.startsWith('UpperArm_');
    const isLeft = track.name.includes('_L.');
    const signZ = isLeft ? 1 : -1;
    const signSwing = isLeft ? 1 : -1;

    // If a track only has 2 static bind-pose endpoints (e.g. Pass or SlideTackle), resample to 13 keyframes so counter-swing animates smoothly
    let times = Float32Array.from(track.times);
    let values = Float32Array.from(track.values);
    if (times.length <= 2 && armAdj.counterSwingAmpX !== 0) {
      const steps = 12;
      const newTimes = new Float32Array(steps + 1);
      const newValues = new Float32Array((steps + 1) * 4);
      for (let s = 0; s <= steps; s++) {
        newTimes[s] = (s / steps) * dur;
        newValues.set(
          [values[0], values[1], values[2], values[3]],
          s * 4
        );
      }
      times = newTimes;
      values = newValues;
    }

    const count = times.length;
    for (let i = 0; i < count; i++) {
      const idx = i * 4;
      qBase.set(values[idx], values[idx + 1], values[idx + 2], values[idx + 3]);
      eZyx.setFromQuaternion(qBase, 'ZYX');

      const phase = dur > 0 ? (times[i] / dur) * Math.PI : 0;
      const swingPulse = Math.sin(phase);

      if (isUpper) {
        const extraSwing =
          armAdj.counterSwingAmpX !== 0
            ? swingPulse * armAdj.counterSwingAmpX * signSwing
            : 0;
        eZyx.set(
          eZyx.x + armAdj.upperPitchX + extraSwing,
          eZyx.y,
          eZyx.z + armAdj.upperAdductZ * signZ,
          'ZYX'
        );
      } else {
        const extraFlex =
          armAdj.counterSwingAmpX !== 0
            ? Math.max(0, swingPulse * signSwing) * 0.28
            : 0;
        eZyx.set(
          armAdj.foreFlexX + extraFlex,
          0,
          armAdj.foreTuckZ * signZ,
          'ZYX'
        );
      }

      qBase.setFromEuler(eZyx).normalize();
      values[idx] = qBase.x;
      values[idx + 1] = qBase.y;
      values[idx + 2] = qBase.z;
      values[idx + 3] = qBase.w;
    }

    return new THREE.QuaternionKeyframeTrack(track.name, times, values);
  });

  return new THREE.AnimationClip(clip.name, dur, adjustedTracks);
}

/**
 * Matches all 13 embedded AnimationClips (`Idle`, `Jog`, `Sprint`, `Dribble`, `Pass`, `Shoot`,
 * `Header`, `SlideTackle`, `ThrowIn`, `Celebrate`, `GK_Ready`, `GK_Dive_L`, `GK_Dive_R`)
 * and completes their bone tracks with true bind-pose transforms and compact arm posture.
 */
export function buildSemanticClipMap(
  animations: THREE.AnimationClip[],
  bindPoseMap: Map<string, BoneBindPoseData>
): Partial<Record<FootballerClipKind, THREE.AnimationClip>> {
  const map: Partial<Record<FootballerClipKind, THREE.AnimationClip>> = {};

  const findClip = (regex: RegExp) =>
    animations.find((clip) => regex.test(clip.name));

  const rawIdle =
    findClip(/^idle$|idle|stand|breath|wait|rest/i) ?? animations[0];
  const rawJog =
    findClip(/^jog$|jog|walk/i) ?? findClip(/run|sprint|locomotion|move/i);
  const rawSprint =
    findClip(/^sprint$|sprint|run|locomotion|move/i) ?? rawJog;
  const rawDribble = findClip(/^dribble$|dribble|carry/i) ?? rawJog;
  const rawPass =
    findClip(/^pass$|pass/i) ?? findClip(/^kick$|kick|shoot/i);
  const rawShoot =
    findClip(/^shoot$|shoot|shot|strike|^kick$/i) ?? rawPass;
  const rawHeader = findClip(/^header$|header|head|jump/i) ?? rawShoot;
  const rawSlideTackle = findClip(
    /^slidetackle$|slidetackle|tackle|slide|lunge|defend/i
  );
  const rawThrowIn = findClip(/^throwin$|throwin|throw_in|throw/i) ?? rawPass;
  const rawCelebrate = findClip(
    /^celebrate$|celebrat|cheer|victory|goal|win/i
  );
  const rawGkReady =
    findClip(/^gk_ready$|gk_ready|ready|stance/i) ?? rawIdle;
  const rawGkDiveR =
    findClip(/^gk_dive_r$|gk_dive_r|dive_r|dive_right|^gk_dive$/i) ??
    rawSlideTackle;
  const rawGkDiveL =
    findClip(/^gk_dive_l$|gk_dive_l|dive_l|dive_left/i) ?? rawGkDiveR;

  if (rawIdle) map.Idle = ensureCompleteClipTracks(rawIdle, bindPoseMap, 'Idle');
  if (rawJog) map.Jog = ensureCompleteClipTracks(rawJog, bindPoseMap, 'Jog');
  if (rawSprint)
    map.Sprint = ensureCompleteClipTracks(rawSprint, bindPoseMap, 'Sprint');
  if (rawDribble)
    map.Dribble = ensureCompleteClipTracks(rawDribble, bindPoseMap, 'Dribble');
  if (rawPass) map.Pass = ensureCompleteClipTracks(rawPass, bindPoseMap, 'Pass');
  if (rawShoot)
    map.Shoot = ensureCompleteClipTracks(rawShoot, bindPoseMap, 'Shoot');
  if (rawHeader)
    map.Header = ensureCompleteClipTracks(rawHeader, bindPoseMap, 'Header');
  if (rawSlideTackle)
    map.SlideTackle = ensureCompleteClipTracks(
      rawSlideTackle,
      bindPoseMap,
      'SlideTackle'
    );
  if (rawThrowIn)
    map.ThrowIn = ensureCompleteClipTracks(rawThrowIn, bindPoseMap, 'ThrowIn');
  if (rawCelebrate)
    map.Celebrate = ensureCompleteClipTracks(
      rawCelebrate,
      bindPoseMap,
      'Celebrate'
    );
  if (rawGkReady)
    map.GK_Ready = ensureCompleteClipTracks(
      rawGkReady,
      bindPoseMap,
      'GK_Ready'
    );
  if (rawGkDiveL)
    map.GK_Dive_L = ensureCompleteClipTracks(
      rawGkDiveL,
      bindPoseMap,
      'GK_Dive_L'
    );
  if (rawGkDiveR)
    map.GK_Dive_R = ensureCompleteClipTracks(
      rawGkDiveR,
      bindPoseMap,
      'GK_Dive_R'
    );

  return map;
}

function neutralizeWhiteFabricSheen(mat: THREE.MeshStandardMaterial): void {
  const phys = mat as THREE.MeshPhysicalMaterial;
  if (typeof phys.sheen === 'number') {
    phys.sheen = 0;
    phys.sheenRoughness = 1.0;
    if (phys.sheenColor) {
      phys.sheenColor.set('#000000');
    }
  }
}

/**
 * Configures a cloned MeshStandardMaterial for rich, non-washed-out broadcast rendering.
 * Strips GLB KHR_materials_sheen white grazing glow and lowers envMapIntensity so
 * vibrant team jerseys, shorts, and socks read richly from the broadcast camera.
 */
function applySolidMaterialColor(
  mat: FootballerKitMaterial,
  hexColor: string,
  roughness = 0.82,
  metalness = 0.0,
  emissiveIntensity = 0.03,
  envMapIntensity = 0.16
): void {
  if (mat.map) {
    mat.map = null;
  }
  if ('roughness' in mat) {
    neutralizeWhiteFabricSheen(mat);
    mat.roughness = roughness;
    mat.metalness = metalness;
    mat.envMapIntensity = envMapIntensity;
  }
  mat.color.set(hexColor);
  mat.emissive.set(hexColor);
  mat.emissiveIntensity = emissiveIntensity;
  mat.needsUpdate = true;
}

function applyJerseyTextureMaterial(
  mat: FootballerKitMaterial,
  kitTexture: THREE.CanvasTexture,
  baseHex: string,
  emissiveIntensity = 0.014
): void {
  const enhancedBase = enhanceJerseyBroadcastColor(baseHex, 'jersey');
  if ('roughness' in mat) {
    neutralizeWhiteFabricSheen(mat);
    // Matte pro-knit athletic fabric with minimal white RoomEnvironment IBL glaze so colors stay punchy under stadium floodlights
    mat.roughness = 0.92;
    mat.metalness = 0.0;
    mat.envMapIntensity = 0.035;
  }
  mat.map = kitTexture;
  // Calibrated albedo headroom keeps saturated jerseys rich & vibrant under 2.2x+ floodlights & daylight sun while keeping white kits luminous
  mat.color.set('#d8d8d8');
  mat.emissive.set(enhancedBase);
  mat.emissiveIntensity = emissiveIntensity;
  mat.needsUpdate = true;
}

/**
 * Precomputes generous bounding spheres on the loaded template meshes so Three.js can safely
 * frustum-cull offscreen players on the match pitch without ever clipping dives, tackles, or visual detail.
 */
function prepareTemplateBoundingSpheres(template: THREE.Group): void {
  template.traverse((node) => {
    if ((node as THREE.Mesh).isMesh) {
      const geo = (node as THREE.Mesh).geometry;
      if (geo) {
        geo.computeBoundingSphere();
        if (geo.boundingSphere) {
          geo.boundingSphere.radius = Math.max(
            geo.boundingSphere.radius * 1.9,
            3.2
          );
        }
      }
    }
  });
}

/**
 * Loads `PLAYER_GLB` from `./playerModel.js` once via `GLTFLoader` with `DRACOLoader`
 * (`https://www.gstatic.com/draco/versioned/decoders/1.5.7/`), enabling `castShadow` and `receiveShadow`.
 */
export function preloadFootballerModel(
  url = DEFAULT_FOOTBALLER_MODEL_URL,
  onProgress?: (percent: number) => void
): Promise<LoadedFootballerAsset | null> {
  if (cachedAssetPromise && cachedAssetUrl === url) {
    if (cachedLoadedAsset && onProgress) {
      onProgress(100);
    }
    return cachedAssetPromise;
  }

  cachedAssetUrl = url;
  cachedAssetPromise = new Promise<LoadedFootballerAsset | null>((resolve) => {
    const isFbx =
      !url.startsWith('data:') && url.toLowerCase().endsWith('.fbx');

    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(
      'https://www.gstatic.com/draco/versioned/decoders/1.5.7/'
    );

    const gltfLoader = new GLTFLoader();
    gltfLoader.setDRACOLoader(dracoLoader);

    const handleLoadedScene = async (
      rawRoot: THREE.Object3D,
      animations: THREE.AnimationClip[],
      sourceLabel: string
    ) => {
      try {
        let meshCount = 0;
        rawRoot.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            meshCount++;
            const mesh = child as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            mesh.frustumCulled = false;
          }
        });

        if (meshCount === 0 && sourceLabel !== FALLBACK_FOOTBALLER_MODEL_URL) {
          gltfLoader.load(
            FALLBACK_FOOTBALLER_MODEL_URL,
            (fallbackGltf) => {
              void handleLoadedScene(
                fallbackGltf.scene,
                fallbackGltf.animations ?? [],
                FALLBACK_FOOTBALLER_MODEL_URL
              );
            },
            undefined,
            () => {
              dracoLoader.dispose();
              resolve(null);
            }
          );
          return;
        }

        dracoLoader.dispose();
        rawRoot.updateMatrixWorld(true);
        const rawBox = new THREE.Box3().setFromObject(rawRoot);
        const norm = computeBox3Normalization(rawBox.min, rawBox.max);
        const bindPoseMap = extractRigBindPoseMap(rawRoot);

        const clipNames = animations.map((c) => c.name);
        console.info(
          `[FootballerModel] Loaded 3D PLAYER_GLB — Normalized height: ${norm.normalizedHeightMeters.toFixed(2)}m (${norm.worldHeightUnits.toFixed(1)} pitch units), feet aligned to y=0. Embedded animation clips (${clipNames.length}):`,
          clipNames
        );

        const templateScene = new THREE.Group();
        templateScene.name = 'FootballerNormalizedTemplate';
        templateScene.add(rawRoot);
        prepareTemplateBoundingSpheres(templateScene);

        const clipMap = buildSemanticClipMap(animations, bindPoseMap);
        if (typeof window !== 'undefined') {
          const handReports: Partial<
            Record<'Jog' | 'Sprint' | 'Dribble', RunningHandMovementJudgeReport>
          > = {};
          const footReports: Partial<
            Record<'Jog' | 'Sprint' | 'Dribble', RunningFootMovementJudgeReport>
          > = {};
          for (const k of ['Jog', 'Sprint', 'Dribble'] as const) {
            if (clipMap[k]) {
              handReports[k] = evaluateLocomotionHandMovementJudge(
                rawRoot,
                clipMap[k]!,
                k
              );
              footReports[k] = evaluateLocomotionFootMovementJudge(
                rawRoot,
                clipMap[k]!,
                k
              );
            }
          }
          const win = window as unknown as {
            __runningHandMovementJudge?: typeof handReports;
            __runningFootMovementJudge?: typeof footReports;
          };
          win.__runningHandMovementJudge = handReports;
          win.__runningFootMovementJudge = footReports;
        }

        const asset: LoadedFootballerAsset = {
          url,
          templateScene,
          animations,
          clipNames,
          clipMap,
          bindPoseMap,
          normalization: norm,
        };
        cachedLoadedAsset = asset;
        if (onProgress) onProgress(100);
        resolve(asset);
      } catch (err) {
        dracoLoader.dispose();
        console.warn(
          '[FootballerModel] Failed to normalize loaded model, falling back to procedural mesh:',
          err
        );
        resolve(null);
      }
    };

    const handleProgress = (evt: ProgressEvent) => {
      if (!onProgress) return;
      if (evt.lengthComputable && evt.total > 0) {
        onProgress(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    const handleError = (err: unknown) => {
      dracoLoader.dispose();
      console.warn(
        '[FootballerModel] Could not load PLAYER_GLB, falling back gracefully to procedural footballer rigs:',
        err
      );
      resolve(null);
    };

    if (isFbx) {
      const fbxLoader = new FBXLoader();
      fbxLoader.load(
        url,
        (fbxGroup) => {
          handleLoadedScene(fbxGroup, fbxGroup.animations ?? [], url);
        },
        handleProgress,
        handleError
      );
    } else {
      gltfLoader.load(
        url,
        (gltf) => {
          handleLoadedScene(gltf.scene, gltf.animations ?? [], url);
        },
        handleProgress,
        handleError
      );
    }
  });

  return cachedAssetPromise;
}

export function getCachedFootballerAsset(): LoadedFootballerAsset | null {
  return cachedLoadedAsset;
}

/**
 * Helper to crossfade an actor to a target clip over `fadeSeconds` (default `0.15s`).
 */
function crossfadeActorToClip(
  actor: ClonedFootballerActor3D,
  nextClip: FootballerClipKind,
  timeScale: number,
  fadeSeconds = 0.15,
  forceRestart = false
): void {
  const targetAction = actor.actions[nextClip] ?? actor.actions.Idle ?? null;
  if (!targetAction) return;

  const isOneShot = ONE_SHOT_FOOTBALLER_CLIPS.has(nextClip);
  if (actor.activeClip === nextClip && !forceRestart) {
    targetAction.setEffectiveTimeScale(timeScale);
    return;
  }

  const prevAction = actor.activeClip ? actor.actions[actor.activeClip] : null;
  targetAction.enabled = true;
  targetAction.setEffectiveTimeScale(timeScale);
  targetAction.setEffectiveWeight(1);

  if (isOneShot || forceRestart || nextClip === 'Celebrate') {
    targetAction.reset();
  }
  targetAction.play();

  if (prevAction && prevAction !== targetAction) {
    prevAction.crossFadeTo(targetAction, fadeSeconds, false);
  }
  actor.activeClip = nextClip;
}

/**
 * Clones the loaded 3D footballer model for an outfield player, goalkeeper, or referee
 * using SkeletonUtils.clone(gltf.scene) so each player animates independently,
 * styles all 9 multi-primitive material slots (`Mat_Jersey`, `Mat_Trim`, `Mat_Shorts`, `Mat_Socks`,
 * `Mat_Skin`, `Mat_Hair`, `Mat_Boots`, `Mat_Sole`, `Mat_Eyes`), and wires all 13 AnimationMixer clips.
 */
export function cloneFootballerActor(
  asset: LoadedFootballerAsset,
  options: {
    id: string;
    team?: TeamId;
    role?: PlayerEntity['role'];
    number?: number;
    clubCode?: string;
    isReferee?: boolean;
    primaryColor: string;
    secondaryColor: string;
    shortsColor?: string;
    pattern?: JerseyPattern;
    accentColor?: string;
    softShadowTexture: THREE.Texture;
    sunShadowTexture?: THREE.Texture;
    enableShadows: boolean;
    lod?: 'match' | 'showcase';
  }
): ClonedFootballerActor3D {
  const {
    id,
    team = 'home',
    role,
    number = 0,
    clubCode = team === 'home' ? 'HOM' : 'AWY',
    isReferee = false,
    primaryColor,
    secondaryColor,
    shortsColor = secondaryColor,
    pattern = 'solid',
    softShadowTexture,
    sunShadowTexture,
    enableShadows,
    lod = 'showcase',
  } = options;
  const isMatchLod = lod === 'match';

  const effectivePrimary = isReferee ? REFEREE_NEON_YELLOW : primaryColor;
  const effectiveTrim = isReferee ? REFEREE_BLACK : secondaryColor;
  const effectiveShorts = isReferee
    ? REFEREE_BLACK
    : role === 'GK'
      ? '#141824'
      : shortsColor;
  const effectiveSocks = isReferee ? REFEREE_BLACK : effectivePrimary;

  const appearance = getSquadAppearanceVariant({
    id,
    number,
    team,
    isReferee,
  });

  const root = new THREE.Group();
  root.name = `FootballerActor_${id}`;

  // 1. Soft Radial Contact Shadow on Turf (y = 0.35)
  const shadowGeo = new THREE.PlaneGeometry(32, 32);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: softShadowTexture,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const contactShadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadowMesh.position.y = 0.35;
  root.add(contactShadowMesh);

  // 1B. Crisp Angled Daylight Sun Cast Shadow Silhouette (visible in Daylight mode)
  const sunShadowGeo = new THREE.PlaneGeometry(48, 21);
  sunShadowGeo.rotateX(-Math.PI / 2);
  const sunShadowMat = new THREE.MeshBasicMaterial({
    map: sunShadowTexture ?? softShadowTexture,
    transparent: true,
    opacity: enableShadows ? 0.24 : 0.58,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const sunShadowMesh = new THREE.Mesh(sunShadowGeo, sunShadowMat);
  sunShadowMesh.position.set(
    DAYLIGHT_SUN_SHADOW_OFFSET_X,
    0.34,
    DAYLIGHT_SUN_SHADOW_OFFSET_Z
  );
  sunShadowMesh.rotation.y = DAYLIGHT_SUN_SHADOW_YAW;
  sunShadowMesh.visible = false;
  root.add(sunShadowMesh);

  // 2. Body Container (handles yaw facing and grounded root pose)
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // 3. Clone Rigged Skeleton Hierarchy via SkeletonUtils.clone()
  const sourceTemplate =
    isMatchLod && asset.matchTemplateScene
      ? asset.matchTemplateScene
      : asset.templateScene;
  const clonedModelRoot = SkeletonUtils.clone(sourceTemplate);
  const norm = asset.normalization;

  clonedModelRoot.scale.setScalar(norm.scaleFactor);
  clonedModelRoot.position.set(norm.offsetX, norm.offsetY, norm.offsetZ);
  clonedModelRoot.rotation.y = Math.PI * 0.5;
  bodyGroup.add(clonedModelRoot);

  // 4. Create Dynamic 2D Canvas Kit Texture for `Mat_Jersey` (U 0–0.5 = front chest/crest, U 0.5–1.0 = back number/name)
  const kitCanvas = document.createElement('canvas');
  renderPlayerKitCanvas(kitCanvas, {
    primaryColor: effectivePrimary,
    secondaryColor: effectiveTrim,
    pattern: role === 'GK' ? 'solid' : pattern,
    number,
    clubCode,
    role,
    isReferee,
  });
  const kitTexture = new THREE.CanvasTexture(kitCanvas);
  kitTexture.flipY = false;
  kitTexture.colorSpace = THREE.SRGBColorSpace;
  kitTexture.anisotropy = 4;
  kitTexture.needsUpdate = true;

  // 5. Style Cloned Material Slots across Single or Multi-Primitive SkinnedMeshes:
  // Mat_Jersey, Mat_Trim, Mat_Shorts, Mat_Socks, Mat_Skin, Mat_Hair, Mat_Boots, Mat_Sole, Mat_Eyes
  const jerseyMaterials: FootballerKitMaterial[] = [];
  const trimMaterials: FootballerKitMaterial[] = [];
  const shortsMaterials: FootballerKitMaterial[] = [];
  const socksMaterials: FootballerKitMaterial[] = [];
  const skinMaterials: FootballerKitMaterial[] = [];
  const hairMaterials: FootballerKitMaterial[] = [];
  const bootsMaterials: FootballerKitMaterial[] = [];
  const otherClonedMaterials: FootballerKitMaterial[] = [];

  let hipsBone = null as THREE.Bone | null;
  let headBone = null as THREE.Bone | null;
  let spineBone = null as THREE.Bone | null;
  let leftArmBone = null as THREE.Bone | null;
  let rightArmBone = null as THREE.Bone | null;
  let leftLegBone = null as THREE.Bone | null;
  let rightLegBone = null as THREE.Bone | null;
  let leftKneeBone = null as THREE.Bone | null;
  let rightKneeBone = null as THREE.Bone | null;
  const allRigBones: THREE.Bone[] = [];
  const boneBindPoses: BoneBindTransformEntry[] = [];

  clonedModelRoot.traverse((node) => {
    if ((node as THREE.Bone).isBone) {
      const bone = node as THREE.Bone;
      allRigBones.push(bone);
      boneBindPoses.push({
        bone,
        position: bone.position.clone(),
        quaternion: bone.quaternion.clone(),
      });
      const bName = bone.name.toLowerCase();
      if (!hipsBone && /hips|pelvis/i.test(bName)) hipsBone = bone;
      if (!headBone && /head|neck/i.test(bName)) headBone = bone;
      if (!spineBone && /spine|chest|torso/i.test(bName)) spineBone = bone;
      if (
        !leftArmBone &&
        /upperarm_l|leftarm|arm_l|l_arm|leftupperarm/i.test(bName)
      )
        leftArmBone = bone;
      if (
        !rightArmBone &&
        /upperarm_r|rightarm|arm_r|r_arm|rightupperarm/i.test(bName)
      )
        rightArmBone = bone;
      if (
        !leftLegBone &&
        /thigh_l|leftupleg|upleg_l|l_thigh|l_upleg/i.test(bName)
      )
        leftLegBone = bone;
      if (
        !rightLegBone &&
        /thigh_r|rightupleg|upleg_r|r_thigh|r_upleg/i.test(bName)
      )
        rightLegBone = bone;
      if (
        !leftKneeBone &&
        /shin_l|leftlowleg|leftleg|calf_l|lowleg_l|l_calf/i.test(bName) &&
        bone !== leftLegBone
      )
        leftKneeBone = bone;
      if (
        !rightKneeBone &&
        /shin_r|rightlowleg|rightleg|calf_r|lowleg_r|r_calf/i.test(bName) &&
        bone !== rightLegBone
      )
        rightKneeBone = bone;
    }

    if ((node as THREE.Mesh).isMesh) {
      const mesh = node as THREE.Mesh;
      mesh.castShadow = enableShadows;
      mesh.receiveShadow = enableShadows;
      // Enable frustum culling on match-pitch LOD (bounding spheres are generously expanded to 3.2m so dives never clip!)
      mesh.frustumCulled = isMatchLod;

      const origMaterials = Array.isArray(mesh.material)
        ? mesh.material
        : mesh.material
          ? [mesh.material]
          : [];
      if (origMaterials.length === 0) return;

      const clonedMatArray = origMaterials.map((origMat) => {
        const matName = origMat?.name || '';
        const combinedName = `${mesh.name} ${matName}`.toLowerCase();
        const clonedMat: FootballerKitMaterial = (
          origMat as THREE.MeshStandardMaterial
        ).clone();

        if (
          matName === 'Mat_Jersey' ||
          /mat_jersey|jersey|shirt|torso|top|kit/i.test(combinedName)
        ) {
          applyJerseyTextureMaterial(
            clonedMat,
            kitTexture,
            effectivePrimary,
            isReferee ? 0.09 : 0.014
          );
          jerseyMaterials.push(clonedMat);
        } else if (
          matName === 'Mat_Trim' ||
          /mat_trim|trim|collar|cuff|accent|armband/i.test(combinedName)
        ) {
          applySolidMaterialColor(
            clonedMat,
            isReferee
              ? enhanceJerseyBroadcastColor(effectiveTrim, 'trim')
              : resolveHighContrastAccent(effectivePrimary, effectiveTrim),
            0.88,
            0.0,
            0.015,
            0.045
          );
          trimMaterials.push(clonedMat);
        } else if (
          matName === 'Mat_Shorts' ||
          /mat_shorts|short|pant|trunk|pelvis/i.test(combinedName)
        ) {
          applySolidMaterialColor(
            clonedMat,
            enhanceJerseyBroadcastColor(effectiveShorts, 'shorts'),
            0.92,
            0.0,
            0.01,
            0.035
          );
          shortsMaterials.push(clonedMat);
        } else if (
          matName === 'Mat_Socks' ||
          /mat_socks|sock/i.test(combinedName)
        ) {
          applySolidMaterialColor(
            clonedMat,
            enhanceJerseyBroadcastColor(effectiveSocks, 'socks'),
            0.92,
            0.0,
            0.012,
            0.035
          );
          socksMaterials.push(clonedMat);
        } else if (
          matName === 'Mat_Skin' ||
          /mat_skin|skin|face|head|hand|limb/i.test(combinedName)
        ) {
          applySolidMaterialColor(
            clonedMat,
            appearance.skinHex,
            0.68,
            0.0,
            0.02,
            0.28
          );
          skinMaterials.push(clonedMat);
        } else if (
          matName === 'Mat_Hair' ||
          /mat_hair|hair|beard/i.test(combinedName)
        ) {
          applySolidMaterialColor(
            clonedMat,
            appearance.hairHex,
            0.84,
            0.0,
            0.01,
            0.22
          );
          hairMaterials.push(clonedMat);
        } else if (
          matName === 'Mat_Boots' ||
          /mat_boots|boot|cleat|shoe/i.test(combinedName)
        ) {
          applySolidMaterialColor(
            clonedMat,
            appearance.bootHex,
            0.35,
            0.12,
            isReferee ? 0.02 : 0.06,
            0.45
          );
          bootsMaterials.push(clonedMat);
        } else {
          otherClonedMaterials.push(clonedMat);
        }

        return clonedMat;
      });

      mesh.material = Array.isArray(mesh.material)
        ? clonedMatArray
        : clonedMatArray[0];
    }
  });

  // 6. Booked-Card Badge Sprite (hidden unless booked) & Referee 3D Card Mesh
  let numberSprite: THREE.Sprite | null = null;
  let cardMesh: THREE.Mesh | null = null;
  let cardMat: THREE.MeshStandardMaterial | null = null;

  if (!isReferee) {
    const spriteCanvas = document.createElement('canvas');
    spriteCanvas.width = 96;
    spriteCanvas.height = 64;
    paintJerseyNumberSpriteCanvas(spriteCanvas, number, 0, false);

    const numTex = new THREE.CanvasTexture(spriteCanvas);
    numTex.colorSpace = THREE.SRGBColorSpace;
    const spriteMat = new THREE.SpriteMaterial({
      map: numTex,
      transparent: true,
      depthTest: false,
    });
    numberSprite = new THREE.Sprite(spriteMat);
    numberSprite.position.set(0, 42.5, 0);
    numberSprite.scale.set(11, 7.5, 1);
    numberSprite.renderOrder = 10;
    numberSprite.visible = false;
    root.add(numberSprite);
  } else {
    cardMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.25,
      metalness: 0.1,
    });
    cardMesh = new THREE.Mesh(new THREE.BoxGeometry(0.9, 4.6, 3.2), cardMat);
    cardMesh.position.set(2.5, 41.5, -4.5);
    cardMesh.visible = false;
    bodyGroup.add(cardMesh);
  }

  // 7. Initialize THREE.AnimationMixer & Prepare All 13 Embedded Clip Actions
  const mixer = new THREE.AnimationMixer(clonedModelRoot);
  const actions: Partial<Record<FootballerClipKind, THREE.AnimationAction>> =
    {};

  for (const kind of ALL_FOOTBALLER_CLIPS) {
    const clip = asset.clipMap[kind];
    if (!clip) continue;
    const action = mixer.clipAction(clip);
    if (ONE_SHOT_FOOTBALLER_CLIPS.has(kind)) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    } else {
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.clampWhenFinished = false;
    }
    actions[kind] = action;
  }

  const initialClip: FootballerClipKind =
    role === 'GK' && actions.GK_Ready ? 'GK_Ready' : 'Idle';
  let activeClip: FootballerClipKind | null = null;
  if (actions[initialClip]) {
    actions[initialClip]!.reset().play();
    activeClip = initialClip;
  } else if (actions.Idle) {
    actions.Idle.reset().play();
    activeClip = 'Idle';
  }

  const actor: ClonedFootballerActor3D = {
    id,
    isReferee,
    root,
    bodyGroup,
    modelRoot: clonedModelRoot,
    contactShadowMesh,
    sunShadowMesh,
    kitCanvas,
    kitTexture,
    jerseyMaterials,
    trimMaterials,
    shortsMaterials,
    socksMaterials,
    skinMaterials,
    hairMaterials,
    bootsMaterials,
    otherClonedMaterials,
    numberSprite,
    cardMesh,
    cardMat,
    mixer,
    actions,
    activeClip,
    activeSubState: activeClip ?? 'Idle',
    desiredLocomotionClip: initialClip,
    desiredLocomotionTimeScale: 1.0,
    latchedKickClip: null,
    prevKickSwingTimer: 0,
    hipsBone,
    headBone,
    spineBone,
    leftArmBone,
    rightArmBone,
    leftLegBone,
    rightLegBone,
    leftKneeBone,
    rightKneeBone,
    allRigBones,
    boneBindPoses,
    lastPrimaryColor: effectivePrimary,
    lastSecondaryColor: effectiveTrim,
    lastShortsColor: effectiveShorts,
    lastPattern: pattern,
    lastClubCode: clubCode,
    lastHitFlashing: false,
    lastYellowCards: 0,
    lastRedCard: false,
    visualYaw: 0,
    visualYawInitialized: false,
    prevFacingX: 1,
    prevFacingZ: 0,
    turnLean: 0,
  };

  // Auto-blend one-shot LoopOnce actions back to the live locomotion clip (0.15s crossfade) on finish
  mixer.addEventListener('finished', () => {
    if (actor.activeClip && ONE_SHOT_FOOTBALLER_CLIPS.has(actor.activeClip)) {
      actor.latchedKickClip = null;
      crossfadeActorToClip(
        actor,
        actor.desiredLocomotionClip,
        actor.desiredLocomotionTimeScale,
        0.15
      );
    }
  });

  return actor;
}

/**
 * Restores all rig bones to their true glTF bind-pose position and quaternion prior to
 * AnimationMixer evaluation so post-mixer additive rotations never accumulate across frames.
 */
function resetRigBonesToBindPose(actor: ClonedFootballerActor3D): void {
  for (const entry of actor.boneBindPoses) {
    entry.bone.position.copy(entry.position);
    entry.bone.quaternion.copy(entry.quaternion);
  }
}

/**
 * Connects THREE.AnimationMixer with 0.15s smooth crossfades across all 13 clips:
 * - Locomotion (looping, timeScale matched to ground speed): Idle, Jog, Sprint, Dribble (when player owns ball)
 * - Actions (one-shot LoopOnce, auto-blend back to locomotion): Pass ([J]), Shoot ([K]/[U]), Header, SlideTackle ([L]), ThrowIn, Celebrate
 * - Goalkeeper: GK_Ready when guarding goal, GK_Dive_L / GK_Dive_R chosen by incoming shot side when diving.
 */
export function updateClonedPlayerActor(
  actor: ClonedFootballerActor3D,
  p: PlayerEntity,
  opts: {
    primaryColor: string;
    secondaryColor: string;
    shortsColor: string;
    pattern: JerseyPattern;
    clubCode?: string;
    isDaylight: boolean;
    hasBall?: boolean;
    isThrowIn?: boolean;
    isHeader?: boolean;
    isCelebrating?: boolean;
    chargeAmt: number;
    elapsedSeconds: number;
    isGkDiving: boolean;
    gkDiveDir: number;
    dt: number;
    isHitFlashing?: boolean;
    renderX?: number;
    renderY?: number;
    renderZ?: number;
  }
): void {
  const {
    primaryColor,
    secondaryColor,
    shortsColor,
    pattern,
    clubCode = p.team === 'home' ? 'HOM' : 'AWY',
    isDaylight,
    hasBall = false,
    isThrowIn = false,
    isHeader = false,
    isCelebrating = false,
    chargeAmt,
    elapsedSeconds,
    isGkDiving,
    gkDiveDir,
    dt,
    isHitFlashing = false,
    renderX = p.x,
    renderY = p.y,
    renderZ = p.z,
  } = opts;

  const effectiveShorts = p.role === 'GK' ? '#141824' : shortsColor;
  const effectiveSocks = primaryColor;

  // 1. Update Team Kit Material Slots (`Mat_Jersey` 2D canvas kit texture, `Mat_Trim`, `Mat_Shorts`, `Mat_Socks`)
  if (
    actor.lastPrimaryColor !== primaryColor ||
    actor.lastSecondaryColor !== secondaryColor ||
    actor.lastShortsColor !== effectiveShorts ||
    actor.lastPattern !== pattern ||
    actor.lastClubCode !== clubCode
  ) {
    renderPlayerKitCanvas(actor.kitCanvas, {
      primaryColor,
      secondaryColor,
      pattern: p.role === 'GK' ? 'solid' : pattern,
      number: p.number,
      clubCode,
      role: p.role,
      isReferee: false,
    });
    actor.kitTexture.needsUpdate = true;

    const enhancedTrim = resolveHighContrastAccent(primaryColor, secondaryColor);
    const enhancedShorts = enhanceJerseyBroadcastColor(effectiveShorts, 'shorts');
    const enhancedSocks = enhanceJerseyBroadcastColor(effectiveSocks, 'socks');

    for (const mat of actor.jerseyMaterials) {
      applyJerseyTextureMaterial(mat, actor.kitTexture, primaryColor, 0.014);
    }
    for (const mat of actor.trimMaterials) {
      applySolidMaterialColor(mat, enhancedTrim, 0.88, 0.0, 0.015, 0.045);
    }
    for (const mat of actor.shortsMaterials) {
      applySolidMaterialColor(mat, enhancedShorts, 0.92, 0.0, 0.01, 0.035);
    }
    for (const mat of actor.socksMaterials) {
      applySolidMaterialColor(mat, enhancedSocks, 0.92, 0.0, 0.012, 0.035);
    }

    actor.lastPrimaryColor = primaryColor;
    actor.lastSecondaryColor = secondaryColor;
    actor.lastShortsColor = effectiveShorts;
    actor.lastPattern = pattern;
    actor.lastClubCode = clubCode;
    actor.lastHitFlashing = false;
  }

  // Zero-allocation GPU emissive pulse for tackle/collision hit-flash (avoids 2D canvas redraw + texture upload stutters!)
  if (actor.lastHitFlashing !== isHitFlashing) {
    actor.lastHitFlashing = isHitFlashing;
    const enhancedPrimary = enhanceJerseyBroadcastColor(primaryColor, 'jersey');
    for (const mat of actor.jerseyMaterials) {
      if (isHitFlashing) {
        mat.emissive.setHex(0xffffff);
        mat.emissiveIntensity = 0.55;
      } else {
        mat.emissive.set(enhancedPrimary);
        mat.emissiveIntensity = 0.014;
      }
    }
  }

  actor.sunShadowMesh.visible = isDaylight;
  if (isDaylight) {
    const hopScale = Math.max(0.72, 1 - renderY * 0.014);
    actor.sunShadowMesh.position.set(
      DAYLIGHT_SUN_SHADOW_OFFSET_X + renderY * 0.72,
      0.34,
      DAYLIGHT_SUN_SHADOW_OFFSET_Z - renderY * 0.42
    );
    actor.sunShadowMesh.scale.setScalar(hopScale);
  }

  // 2. Only show overhead card sprite if the player has a Yellow or Red card
  if (actor.numberSprite) {
    const hasCard = p.yellowCards > 0 || p.redCard;
    actor.numberSprite.visible = hasCard;
    if (
      hasCard &&
      (actor.lastYellowCards !== p.yellowCards ||
        actor.lastRedCard !== p.redCard)
    ) {
      const spriteMat = actor.numberSprite.material as THREE.SpriteMaterial;
      if (spriteMat.map && spriteMat.map.image instanceof HTMLCanvasElement) {
        paintJerseyNumberSpriteCanvas(
          spriteMat.map.image,
          p.number,
          p.yellowCards,
          p.redCard
        );
        spriteMat.map.needsUpdate = true;
      }
      actor.lastYellowCards = p.yellowCards;
      actor.lastRedCard = p.redCard;
    }
  }

  // 3. Position, Smooth Directional Facing Yaw, Contact Shadow & Subtle Turn Banking
  const speed = Math.hypot(p.vx, p.vz);
  const speedRatio = Math.min(1, speed / 215);

  actor.root.position.set(renderX, renderY, renderZ);
  actor.contactShadowMesh.position.y = 0.35;

  const targetYaw = Math.atan2(-p.facingZ, p.facingX);
  if (!actor.visualYawInitialized) {
    actor.visualYaw = targetYaw;
    actor.visualYawInitialized = true;
  } else {
    const yawDiff = shortestAngleDiff(actor.visualYaw, targetYaw);
    const yawBlend = 1 - Math.exp(-34 * dt);
    actor.visualYaw += yawDiff * yawBlend;
  }
  actor.bodyGroup.rotation.y = actor.visualYaw;

  const crossTurn =
    actor.prevFacingX * p.facingZ - actor.prevFacingZ * p.facingX;
  actor.prevFacingX = p.facingX;
  actor.prevFacingZ = p.facingZ;
  const targetTurnLean = Math.max(
    -0.08,
    Math.min(0.08, crossTurn * speedRatio * 1.4)
  );
  actor.turnLean +=
    (targetTurnLean - actor.turnLean) * (1 - Math.exp(-16 * dt));

  // 4. Latch one-shot kick type (`Pass`, `Shoot`, `Header`, `ThrowIn`) when kickSwingTimer triggers
  if (p.kickSwingTimer > actor.prevKickSwingTimer + 0.02) {
    if (isThrowIn || p.kickSwingTimer > 0.44) {
      actor.latchedKickClip = 'ThrowIn';
    } else if (isHeader || (p.kickSwingTimer > 0.38 && p.kickSwingTimer <= 0.44)) {
      actor.latchedKickClip = 'Header';
    } else if (p.kickSwingTimer > 0.285) {
      actor.latchedKickClip = 'Shoot';
    } else {
      actor.latchedKickClip = 'Pass';
    }
  } else if (p.kickSwingTimer <= 0.01) {
    actor.latchedKickClip = null;
  }
  actor.prevKickSwingTimer = p.kickSwingTimer;

  const kickTypeParam =
    actor.latchedKickClip === 'ThrowIn'
      ? 'throw_in'
      : actor.latchedKickClip === 'Header'
        ? 'header'
        : actor.latchedKickClip === 'Shoot'
          ? 'shoot'
          : actor.latchedKickClip === 'Pass'
            ? 'pass'
            : undefined;

  // Always compute underlying locomotion/stance state for auto-blend on LoopOnce finish
  const locoState = selectFootballerAnimationState({
    speed,
    isSprinting: p.isSprinting,
    hasBall,
    tackleState: 'none',
    kickSwingTimer: 0,
    emotionState: 'none',
    role: p.role,
    isGkDiving: false,
  });
  actor.desiredLocomotionClip = locoState.clip;
  actor.desiredLocomotionTimeScale = locoState.timeScale;

  // Select target animation state across all 13 clips
  const animState = selectFootballerAnimationState({
    speed,
    isSprinting: p.isSprinting,
    hasBall,
    tackleState: p.tackleState,
    kickSwingTimer: p.kickSwingTimer,
    kickType: kickTypeParam,
    isHeader,
    isThrowIn,
    isCelebrating,
    emotionState: p.emotionState,
    role: p.role,
    isGkDiving,
    gkDiveDir,
  });
  actor.activeSubState = animState.state;

  // Crossfade directly to animState.clip (0.12s for snappy locomotion transitions, 0.15s for actions)
  const fadeDur = ONE_SHOT_FOOTBALLER_CLIPS.has(animState.clip) ? 0.12 : 0.15;
  crossfadeActorToClip(actor, animState.clip, animState.timeScale, fadeDur);

  // Restore true bind pose prior to AnimationMixer evaluation so additive head look-at never accumulates
  resetRigBonesToBindPose(actor);
  actor.mixer.update(dt);

  // 5. Subtle Shot-Charge Windup & Head Look-At toward Ball/Target
  if (chargeAmt > 0.04 && isLocomotionOrStanceClip(actor.activeClip ?? 'Idle')) {
    multiplyBoneEuler(actor.rightLegBone, -chargeAmt * 0.45, 0, 0);
    multiplyBoneEuler(actor.rightKneeBone, chargeAmt * 0.45, 0, 0);
  }

  if (actor.headBone && actor.activeClip !== 'Header') {
    const headWorldYaw = Math.atan2(-p.headLookZ, p.headLookX);
    const relHeadYaw = shortestAngleDiff(actor.visualYaw, headWorldYaw);
    const clampedYaw = Math.max(-0.5, Math.min(0.5, relHeadYaw));
    multiplyBoneEuler(actor.headBone, 0, clampedYaw, 0);
  }

  // 6. Grounded Root Pose & Expressive Interactive Celebration Poses
  if (p.emotionState === 'foul_tumble') {
    // Keep boots planted cleanly on the turf with a natural damped stumble recoil (no underground sinking or sideways tipping)
    const recoilPulse = Math.max(0, Math.min(1, p.emotionTimer / 2.4));
    actor.bodyGroup.position.y = 0;
    actor.bodyGroup.rotation.z = -0.14 * recoilPulse;
    actor.bodyGroup.rotation.x = Math.sin(elapsedSeconds * 5.5) * 0.03 * recoilPulse;
  } else if (p.emotionState === 'celebrate_knee_slide') {
    // Dramatic turf knee-slide posture: drop onto knees, lean chest back triumphantly, throw arms wide
    const slideFactor = Math.min(1, 0.55 + (speed / 240) * 0.45);
    actor.bodyGroup.position.y = -4.2 * slideFactor;
    actor.bodyGroup.rotation.z = 0.24 * slideFactor;
    actor.bodyGroup.rotation.x = 0;
    multiplyBoneEuler(actor.leftLegBone, 0.72 * slideFactor, 0, 0);
    multiplyBoneEuler(actor.rightLegBone, 0.72 * slideFactor, 0, 0);
    multiplyBoneEuler(actor.leftKneeBone, -1.25 * slideFactor, 0, 0);
    multiplyBoneEuler(actor.rightKneeBone, -1.25 * slideFactor, 0, 0);
    multiplyBoneEuler(actor.leftArmBone, -0.55, 0, -0.75);
    multiplyBoneEuler(actor.rightArmBone, -0.55, 0, 0.75);
  } else if (p.emotionState === 'celebrate_fist_pump') {
    // Energetic Jump & Fist Pump: rhythmic celebratory leap + skyward arm pump
    const jumpArc = Math.max(0, Math.sin(elapsedSeconds * 10.5));
    const jumpHop = jumpArc * jumpArc * 8.2;
    actor.bodyGroup.position.y = jumpHop;
    actor.bodyGroup.rotation.z = 0.08;
    actor.bodyGroup.rotation.x = 0;
    const pumpWave = Math.sin(elapsedSeconds * 13.0) * 0.32;
    multiplyBoneEuler(actor.rightArmBone, -1.15 + pumpWave, 0, 0.25);
    multiplyBoneEuler(actor.leftArmBone, -0.85 - pumpWave * 0.6, 0, -0.22);
  } else if (p.emotionState === 'celebrate_shush') {
    // Iconic Shush Crowd pose: tall grounded stride, right arm raised cleanly to lips, left arm relaxed
    actor.bodyGroup.position.y = 0;
    actor.bodyGroup.rotation.z = 0.04;
    actor.bodyGroup.rotation.x = 0;
    multiplyBoneEuler(actor.rightArmBone, -1.42, 0.35, -0.45);
    multiplyBoneEuler(actor.leftArmBone, 0.16, 0, 0.18);
    if (actor.headBone) {
      multiplyBoneEuler(actor.headBone, -0.06, Math.sin(elapsedSeconds * 2.8) * 0.18, 0);
    }
  } else {
    const forwardLean =
      isLocomotionOrStanceClip(actor.activeClip ?? 'Idle')
        ? -speedRatio * (p.isSprinting ? 0.05 : 0.025)
        : 0;
    actor.bodyGroup.position.y = 0;
    actor.bodyGroup.rotation.z = forwardLean;
    actor.bodyGroup.rotation.x = actor.turnLean;
  }

  const shadowScale =
    1 - Math.min(0.25, Math.max(0, actor.bodyGroup.position.y) * 0.04);
  actor.contactShadowMesh.scale.setScalar(shadowScale);
  actor.bodyGroup.scale.set(1, 1, 1);
}

/**
 * Updates the cloned 3D Referee actor's AnimationMixer (`Idle`, `Jog`, `Sprint` with 0.15s crossfades),
 * smooth yaw facing, and raised 3D Yellow/Red Card pose.
 */
export function updateClonedRefereeActor(
  actor: ClonedFootballerActor3D,
  ref: RefereeEntity,
  dt: number,
  isDaylight = false,
  renderX = ref.x,
  renderY = ref.y,
  renderZ = ref.z
): void {
  const refSpeed = Math.hypot(ref.vx, ref.vz);
  actor.root.position.set(renderX, renderY, renderZ);
  actor.sunShadowMesh.visible = isDaylight;

  const targetYaw = Math.atan2(-ref.facingZ, ref.facingX);
  if (!actor.visualYawInitialized) {
    actor.visualYaw = targetYaw;
    actor.visualYawInitialized = true;
  } else {
    const yawDiff = shortestAngleDiff(actor.visualYaw, targetYaw);
    actor.visualYaw += yawDiff * (1 - Math.exp(-16 * dt));
  }
  actor.bodyGroup.rotation.y = actor.visualYaw;

  const targetClip: FootballerClipKind =
    refSpeed > 165 ? 'Sprint' : refSpeed > 10 ? 'Jog' : 'Idle';
  const targetTimeScale =
    targetClip === 'Sprint'
      ? Math.max(0.76, Math.min(1.52, refSpeed / 182))
      : targetClip === 'Jog'
        ? Math.max(0.62, Math.min(1.32, refSpeed / 125))
        : 1.0;

  crossfadeActorToClip(actor, targetClip, targetTimeScale, 0.15);

  resetRigBonesToBindPose(actor);
  actor.mixer.update(dt);

  if (ref.actionState === 'card_cutscene' && ref.cardShown !== 'none') {
    if (actor.cardMesh && actor.cardMat) {
      actor.cardMesh.visible = true;
      actor.cardMat.color.setHex(
        ref.cardShown === 'red' ? 0xef4444 : 0xfacc15
      );
    }
    multiplyBoneEuler(actor.rightArmBone, -2.1, 0, 0.18);
  } else if (ref.actionState === 'whistle_arm') {
    if (actor.cardMesh) actor.cardMesh.visible = false;
    multiplyBoneEuler(actor.rightArmBone, -1.25, 0, 0.18);
  } else {
    if (actor.cardMesh) actor.cardMesh.visible = false;
  }
}

export function disposeClonedFootballerActor(
  actor: ClonedFootballerActor3D
): void {
  actor.mixer.stopAllAction();
  actor.kitTexture.dispose();
  for (const mat of actor.jerseyMaterials) mat.dispose();
  for (const mat of actor.trimMaterials) mat.dispose();
  for (const mat of actor.shortsMaterials) mat.dispose();
  for (const mat of actor.socksMaterials) mat.dispose();
  for (const mat of actor.skinMaterials) mat.dispose();
  for (const mat of actor.hairMaterials) mat.dispose();
  for (const mat of actor.bootsMaterials) mat.dispose();
  for (const mat of actor.otherClonedMaterials) mat.dispose();
  if (actor.numberSprite) {
    const mat = actor.numberSprite.material as THREE.SpriteMaterial;
    mat.map?.dispose();
    mat.dispose();
  }
  if (actor.cardMesh && actor.cardMat) {
    actor.cardMat.dispose();
    actor.cardMesh.geometry.dispose();
  }
  actor.contactShadowMesh.geometry.dispose();
  (actor.contactShadowMesh.material as THREE.Material).dispose();
  actor.sunShadowMesh.geometry.dispose();
  (actor.sunShadowMesh.material as THREE.Material).dispose();
}
