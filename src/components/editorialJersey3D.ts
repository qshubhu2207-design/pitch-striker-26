import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { JERSEY_GLB } from './jerseyModel.js';
import { JerseyPattern, KitColors } from '../game/types';

export type TrimOptionId = 'white' | 'gold' | 'obsidian' | 'cyan';
export type CollarOptionId = 'crew' | 'vneck' | 'polo' | 'split';
export type ShortsOptionId = 'match' | 'white' | 'navy' | 'charcoal';

export interface ClubKitCustomConfig {
  pattern: JerseyPattern;
  trim: TrimOptionId;
  trimHex: string;
  collar: CollarOptionId;
  shorts: ShortsOptionId;
  shortsHex: string;
}

export interface EditorialClubSpec {
  index: number;
  presetId: string;
  code: string;
  firstWord: string;
  secondWord: string;
  fullName: string;
  ovr: number;
  primary: string;
  secondary: string;
  gkPrimary: string;
  panel: string;
  panelHi: string;
  plus: string;
  tint: string;
  on: string;
  accent: string;
  mark: string;
  squadNumber: string;
  defaultConfig: ClubKitCustomConfig;
}

export const TRIM_OPTIONS: ReadonlyArray<{
  id: TrimOptionId;
  label: string;
  hex: string;
}> = [
  { id: 'white', label: 'White', hex: '#F5F7FA' },
  { id: 'gold', label: 'Gold', hex: '#F0C04A' },
  { id: 'obsidian', label: 'Obsidian', hex: '#1B1E26' },
  { id: 'cyan', label: 'Cyan', hex: '#38BDF8' },
];

export const PATTERN_TILES: ReadonlyArray<{
  id: JerseyPattern;
  label: string;
  subtitle: string;
}> = [
  { id: 'solid', label: 'Solid', subtitle: 'Clean field block' },
  { id: 'vertical_stripes', label: 'Vertical Stripes', subtitle: 'Classic twin columns' },
  { id: 'diagonal_sash', label: 'Diagonal Sash', subtitle: 'Continental chest sash' },
  { id: 'hoops', label: 'Chest Hoop', subtitle: 'Bold horizontal band' },
];

export const COLLAR_TILES: ReadonlyArray<{
  id: CollarOptionId;
  label: string;
  subtitle: string;
}> = [
  { id: 'crew', label: 'Crew Neck', subtitle: 'Ribbed circular collar' },
  { id: 'vneck', label: 'V-Neck', subtitle: 'Tapered match cut' },
  { id: 'polo', label: 'Polo Fold', subtitle: 'Tailored heritage lapel' },
  { id: 'split', label: 'Split Trim', subtitle: 'Notched dual piping' },
];

export const SHORTS_TILES: ReadonlyArray<{
  id: ShortsOptionId;
  label: string;
  hex: string | null;
}> = [
  { id: 'match', label: 'Match Primary', hex: null },
  { id: 'white', label: 'White', hex: '#F4F6F9' },
  { id: 'navy', label: 'Navy', hex: '#1A2238' },
  { id: 'charcoal', label: 'Charcoal', hex: '#1E2128' },
];

export const EDITORIAL_CLUBS: ReadonlyArray<EditorialClubSpec> = [
  {
    index: 0,
    presetId: 'cobalt-city',
    code: 'COB',
    firstWord: 'Cobalt',
    secondWord: 'City',
    fullName: 'Cobalt City SC',
    ovr: 88,
    primary: '#2E59D9',
    secondary: '#F4F8FF',
    gkPrimary: '#F97316',
    panel: '#102454',
    panelHi: '#1D3E8A',
    plus: '#2E59D9',
    tint: '#132347',
    on: '#F4F8FF',
    accent: '#3B82F6',
    mark: 'C',
    squadNumber: '10',
    defaultConfig: {
      pattern: 'solid',
      trim: 'white',
      trimHex: '#F4F8FF',
      collar: 'crew',
      shorts: 'match',
      shortsHex: '#2E59D9',
    },
  },
  {
    index: 1,
    presetId: 'emerald-royals',
    code: 'EMR',
    firstWord: 'Emerald',
    secondWord: 'Royals',
    fullName: 'Emerald Royals FC',
    ovr: 90,
    primary: '#F4FAF7',
    secondary: '#109868',
    gkPrimary: '#EC4899',
    panel: '#0C3D2D',
    panelHi: '#166048',
    plus: '#10B981',
    tint: '#0F2E24',
    on: '#F2FBF7',
    accent: '#10B981',
    mark: 'E',
    squadNumber: '9',
    defaultConfig: {
      pattern: 'vertical_stripes',
      trim: 'white',
      trimHex: '#109868',
      collar: 'vneck',
      shorts: 'navy',
      shortsHex: '#1A2238',
    },
  },
  {
    index: 2,
    presetId: 'crimson-united',
    code: 'CRM',
    firstWord: 'Crimson',
    secondWord: 'Athletic',
    fullName: 'Crimson Athletic',
    ovr: 89,
    primary: '#C8283B',
    secondary: '#F2C96B',
    gkPrimary: '#38BDF8',
    panel: '#4A101D',
    panelHi: '#721A2E',
    plus: '#E11D48',
    tint: '#36111B',
    on: '#FFF1F2',
    accent: '#F43F5E',
    mark: 'A',
    squadNumber: '7',
    defaultConfig: {
      pattern: 'hoops',
      trim: 'gold',
      trimHex: '#F2C96B',
      collar: 'polo',
      shorts: 'charcoal',
      shortsHex: '#1E2128',
    },
  },
  {
    index: 3,
    presetId: 'solar-vanguard',
    code: 'SOL',
    firstWord: 'Solar',
    secondWord: 'United',
    fullName: 'Solar United',
    ovr: 87,
    primary: '#F4BE42',
    secondary: '#1C1F26',
    gkPrimary: '#A855F7',
    panel: '#462E0B',
    panelHi: '#6B4812',
    plus: '#F59E0B',
    tint: '#33230C',
    on: '#FFFBEB',
    accent: '#F59E0B',
    mark: 'S',
    squadNumber: '11',
    defaultConfig: {
      pattern: 'diagonal_sash',
      trim: 'obsidian',
      trimHex: '#1C1F26',
      collar: 'split',
      shorts: 'charcoal',
      shortsHex: '#1E2128',
    },
  },
  {
    index: 4,
    presetId: 'onyx-wanderers',
    code: 'ONX',
    firstWord: 'Onyx',
    secondWord: 'Wanderers',
    fullName: 'Onyx Wanderers',
    ovr: 86,
    primary: '#1F232C',
    secondary: '#D8DCE4',
    gkPrimary: '#10B981',
    panel: '#181F2E',
    panelHi: '#2A354D',
    plus: '#475569',
    tint: '#1E2638',
    on: '#F8FAFC',
    accent: '#94A3B8',
    mark: 'O',
    squadNumber: '8',
    defaultConfig: {
      pattern: 'solid',
      trim: 'white',
      trimHex: '#D8DCE4',
      collar: 'crew',
      shorts: 'charcoal',
      shortsHex: '#1E2128',
    },
  },
];

export function buildMatchKitFromEditorial(
  club: EditorialClubSpec,
  config: ClubKitCustomConfig
): KitColors {
  const effectiveSecondary = config.trimHex || club.secondary;
  const effectiveShorts =
    config.shorts === 'match' ? club.primary : config.shortsHex;

  return {
    id: club.presetId,
    name: club.fullName,
    shortName: club.code,
    primary: club.primary,
    secondary: effectiveSecondary,
    shortsColor: effectiveShorts,
    accent: effectiveSecondary,
    gkPrimary: club.gkPrimary,
    pattern: config.pattern,
  };
}

/**
 * Generates a procedural micro-weave athletic fabric bump map (linear space)
 * so the PBR jersey material exhibits tactile woven pique texture under studio lighting.
 */
export function createMicroWeaveBumpTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  const imgData = ctx.getImageData(0, 0, size, size);
  const data = imgData.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const warp = Math.sin((x * Math.PI * 2) / 4);
      const weft = Math.cos((y * Math.PI * 2) / 4);
      const diag = Math.sin(((x + y) * Math.PI * 2) / 8) * 0.35;
      const val = Math.max(
        0,
        Math.min(255, Math.round(128 + (warp * weft * 26 + diag * 18)))
      );
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(18, 18);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a soft radial grounded shadow texture for the floor plane beneath each 3D jersey.
 */
export function createSoftGroundedShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.04,
    size * 0.5,
    size * 0.5,
    size * 0.48
  );
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.45, 'rgba(2, 4, 10, 0.36)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function getContrastInk(
  hex: string,
  fallbackLight = '#F8FAFC',
  fallbackDark = '#0E1426'
): string {
  const cleaned = hex.replace('#', '');
  if (cleaned.length < 6) return fallbackLight;
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.58 ? fallbackDark : fallbackLight;
}

/**
 * Paints the high-resolution 1024x1024 split Front/Back 2D CanvasTexture mapped
 * directly to the glTF UV layout of `JERSEY_GLB` (`Mat_Jersey`, with `flipY = false`):
 * - Front torso island: u in [0.12..0.38] (center u = 0.25 -> x = 256), v in [0.16..0.98]
 * - Back torso island:  u in [0.62..0.88] (center u = 0.75 -> x = 768), v in [0.06..0.98]
 */
export function renderJerseyKitCanvas(
  canvas: HTMLCanvasElement,
  club: EditorialClubSpec,
  config: ClubKitCustomConfig
): void {
  const w = 1024;
  const h = 1024;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d')!;
  ctx.save();

  const primary = club.primary;
  const trim = config.trimHex || club.secondary;
  const patternColor =
    trim.toLowerCase() === primary.toLowerCase() ? club.secondary : trim;

  // Base primary fabric fill across entire UV space (torso + sleeves)
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, w, h);

  // Paint Front Half (x: 0..512, torso centered at 256) and Back Half (x: 512..1024, torso centered at 768)
  const paintHalfPattern = (offsetX: number, isFront: boolean) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(offsetX, 0, 512, h);
    ctx.clip();

    if (config.pattern === 'vertical_stripes') {
      // Clip vertical stripes cleanly to the torso UV column [offsetX + 122 .. offsetX + 390]
      ctx.save();
      ctx.beginPath();
      ctx.rect(offsetX + 122, 0, 268, h);
      ctx.clip();

      ctx.fillStyle = patternColor;
      const stripeW = 36;
      const centers = [188, 256, 324];
      for (const cx of centers) {
        ctx.fillRect(offsetX + cx - stripeW * 0.5, 0, stripeW, h);
      }
      // Crisp thin pinstripes flanking each main stripe
      ctx.fillStyle = trim;
      ctx.globalAlpha = 0.65;
      for (const cx of centers) {
        ctx.fillRect(offsetX + cx - stripeW * 0.5 - 3, 0, 1.5, h);
        ctx.fillRect(offsetX + cx + stripeW * 0.5 + 1.5, 0, 1.5, h);
      }
      ctx.restore();
    } else if (config.pattern === 'hoops') {
      // Bold chest hoop band across the chest UV region (v = 0.30..0.48 -> y = 308..492)
      ctx.fillStyle = patternColor;
      ctx.fillRect(offsetX + 120, 308, 272, 178);
      ctx.fillStyle = getContrastInk(patternColor, '#FFFFFF', '#0E1426');
      ctx.globalAlpha = 0.38;
      ctx.fillRect(offsetX + 120, 300, 272, 5);
      ctx.fillRect(offsetX + 120, 489, 272, 5);
      ctx.globalAlpha = 1;
    } else if (config.pattern === 'diagonal_sash') {
      ctx.save();
      ctx.beginPath();
      ctx.rect(offsetX + 122, 0, 268, h);
      ctx.clip();
      ctx.fillStyle = patternColor;
      ctx.beginPath();
      if (isFront) {
        ctx.moveTo(offsetX + 330, 140);
        ctx.lineTo(offsetX + 388, 140);
        ctx.lineTo(offsetX + 186, 970);
        ctx.lineTo(offsetX + 128, 970);
      } else {
        ctx.moveTo(offsetX + 128, 140);
        ctx.lineTo(offsetX + 186, 140);
        ctx.lineTo(offsetX + 388, 970);
        ctx.lineTo(offsetX + 330, 970);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Subtle tonal watermark letter embossed into the lower torso weave (0.66x aspect-corrected for GLB UVs)
    ctx.save();
    ctx.translate(offsetX + 256, 745);
    ctx.scale(0.66, 1);
    ctx.font = '800 220px "Inter Tight", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = getContrastInk(
      primary,
      'rgba(255,255,255,0.07)',
      'rgba(14,20,38,0.065)'
    );
    ctx.fillText(club.mark, 0, 0);
    ctx.restore();

    // Bottom hem trim band + shorts preview accent line (v ≈ 0.94..0.98)
    ctx.fillStyle = trim;
    ctx.fillRect(offsetX, h - 56, 512, 16);
    ctx.fillStyle = config.shorts === 'match' ? club.primary : config.shortsHex;
    ctx.fillRect(offsetX, h - 40, 512, 40);

    ctx.restore();
  };

  paintHalfPattern(0, true);
  paintHalfPattern(512, false);

  // === FRONT COLLAR STYLE ACCENT AT NECKLINE (center x = 256, y = 210..275) ===
  ctx.save();
  ctx.fillStyle = trim;
  if (config.collar === 'vneck') {
    ctx.beginPath();
    ctx.moveTo(240, 212);
    ctx.lineTo(272, 212);
    ctx.lineTo(256, 268);
    ctx.closePath();
    ctx.fill();
  } else if (config.collar === 'polo') {
    ctx.fillRect(250, 212, 12, 74);
    ctx.fillStyle = getContrastInk(trim, '#FFFFFF', '#0E1426');
    ctx.beginPath();
    ctx.arc(256, 238, 2.2, 0, Math.PI * 2);
    ctx.arc(256, 264, 2.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (config.collar === 'split') {
    ctx.fillRect(247, 210, 6, 32);
    ctx.fillRect(259, 210, 6, 32);
  }
  ctx.restore();

  // === FRONT DETAILS (Left Half: center = 256, wearer's right chest = 182, wearer's left chest = 330) ===
  // Note: JERSEY_GLB torso UV has a 0.66:1 horizontal-to-vertical pixel aspect ratio,
  // so we apply ctx.scale(0.66, 1) around each element's center to keep shields and numbers crisp.
  const chestInk = getContrastInk(
    config.pattern === 'hoops' ? patternColor : primary,
    '#F8FAFC',
    '#0E1426'
  );

  // 1. Manufacturer Geometric Mark on Wearer's Right Chest (viewer's left: x = 182, y = 328)
  ctx.save();
  ctx.translate(182, 328);
  ctx.scale(0.66, 1);
  ctx.fillStyle = trim;
  ctx.beginPath();
  ctx.moveTo(-18, 11);
  ctx.lineTo(4, -14);
  ctx.lineTo(18, 11);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 2. Woven Club Shield Crest on Wearer's Left Chest (viewer's right: x = 330, y = 328)
  ctx.save();
  ctx.translate(330, 328);
  ctx.scale(0.66 * 0.84, 0.84);
  ctx.beginPath();
  ctx.moveTo(0, -36);
  ctx.lineTo(30, -25);
  ctx.lineTo(30, 6);
  ctx.quadraticCurveTo(30, 28, 0, 38);
  ctx.quadraticCurveTo(-30, 28, -30, 6);
  ctx.lineTo(-30, -25);
  ctx.closePath();
  ctx.fillStyle = '#0E1426';
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = trim;
  ctx.stroke();

  // Inner shield accent
  ctx.beginPath();
  ctx.moveTo(0, -28);
  ctx.lineTo(22, -19);
  ctx.lineTo(22, 4);
  ctx.quadraticCurveTo(22, 21, 0, 29);
  ctx.quadraticCurveTo(-22, 21, -22, 4);
  ctx.lineTo(-22, -19);
  ctx.closePath();
  ctx.fillStyle = club.accent;
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 26px "Inter Tight", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(club.mark, 0, 2);
  ctx.restore();

  // 3. Center Chest Squad Number & Editorial Club Wordmark (x = 256, y = 468)
  const numFill = getContrastInk(primary, '#FFFFFF', '#0E1426');
  const numStroke = getContrastInk(numFill, '#0E1426', '#FFFFFF');

  ctx.save();
  ctx.translate(256, 468);
  ctx.scale(0.66, 1);
  ctx.font = '800 138px "Inter Tight", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 9;
  ctx.strokeStyle = numStroke;
  ctx.strokeText(club.squadNumber, 0, 0);
  ctx.fillStyle = numFill;
  ctx.fillText(club.squadNumber, 0, 0);

  ctx.lineWidth = 2.2;
  ctx.strokeStyle = trim;
  ctx.strokeText(club.squadNumber, 0, 0);

  // Club Code Tag below front number
  ctx.font = '700 22px "Inter Tight", sans-serif';
  ctx.fillStyle = chestInk;
  ctx.letterSpacing = '4px';
  ctx.fillText(`${club.code} · ${club.ovr}`, 0, 96);
  ctx.restore();

  // === BACK DETAILS (Right Half: center = 768) ===
  ctx.save();
  ctx.translate(768, 305);
  ctx.scale(0.66, 1);
  ctx.font = '800 36px "Inter Tight", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = numFill;
  ctx.strokeStyle = numStroke;
  ctx.lineWidth = 4.5;
  const upperClub = club.secondWord.toUpperCase();
  ctx.strokeText(upperClub, 0, 0);
  ctx.fillText(upperClub, 0, 0);
  ctx.restore();

  ctx.save();
  ctx.translate(768, 480);
  ctx.scale(0.66, 1);
  ctx.font = '800 184px "Inter Tight", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 10;
  ctx.strokeStyle = numStroke;
  ctx.strokeText(club.squadNumber, 0, 0);
  ctx.fillStyle = numFill;
  ctx.fillText(club.squadNumber, 0, 0);
  ctx.restore();

  ctx.restore();
}

// Singleton cached GLB template + Draco loader so we load JERSEY_GLB once and clone across all 5 slots
let cachedJerseyTemplatePromise: Promise<THREE.Group> | null = null;
let cachedJerseyTemplateScene: THREE.Group | null = null;

export function getCachedJerseyGlbTemplate(): THREE.Group | null {
  return cachedJerseyTemplateScene;
}

/**
 * Loads `JERSEY_GLB` from `./jerseyModel.js` using `GLTFLoader` configured with `DRACOLoader`
 * (`https://www.gstatic.com/draco/versioned/decoders/1.5.7/`).
 */
export function loadJerseyGlbTemplate(): Promise<THREE.Group> {
  if (cachedJerseyTemplatePromise) {
    return cachedJerseyTemplatePromise;
  }

  cachedJerseyTemplatePromise = new Promise<THREE.Group>((resolve, reject) => {
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(
      'https://www.gstatic.com/draco/versioned/decoders/1.5.7/'
    );

    const gltfLoader = new GLTFLoader();
    gltfLoader.setDRACOLoader(dracoLoader);

    gltfLoader.load(
      JERSEY_GLB,
      (gltf) => {
        dracoLoader.dispose();
        cachedJerseyTemplateScene = gltf.scene;
        resolve(gltf.scene);
      },
      undefined,
      (err) => {
        dracoLoader.dispose();
        reject(err);
      }
    );
  });

  return cachedJerseyTemplatePromise;
}

if (typeof window !== 'undefined') {
  loadJerseyGlbTemplate().catch(() => {
    // Handled gracefully on modal open
  });
}

export interface JerseyRig3D {
  clubIndex: number;
  root: THREE.Group;
  jerseyGroup: THREE.Group;
  modelClone: THREE.Group | null;
  shadowCatcherMesh: THREE.Mesh;
  groundShadowMesh: THREE.Mesh;
  fabricMat: THREE.MeshStandardMaterial;
  trimMat: THREE.MeshStandardMaterial;
  insideMat: THREE.MeshStandardMaterial;
  kitCanvas: HTMLCanvasElement;
  kitTexture: THREE.CanvasTexture;
}

export interface SharedJerseyGeometries {
  shadowCatcherGeo: THREE.BufferGeometry;
  groundShadowGeo: THREE.BufferGeometry;
  insideMat: THREE.MeshStandardMaterial;
  shadowCatcherMat: THREE.ShadowMaterial;
  groundShadowMat: THREE.MeshBasicMaterial;
  bumpTex: THREE.CanvasTexture;
  groundShadowTex: THREE.CanvasTexture;
}

export function createSharedJerseyAssets(
  maxAnisotropy: number
): SharedJerseyGeometries {
  const shadowCatcherGeo = new THREE.PlaneGeometry(2.6, 2.7);
  const groundShadowGeo = new THREE.PlaneGeometry(1.75, 0.62);
  groundShadowGeo.rotateX(-Math.PI / 2);

  const bumpTex = createMicroWeaveBumpTexture(maxAnisotropy);
  const groundShadowTex = createSoftGroundedShadowTexture();

  // Dark matte grey material for `Mat_Inside` (collar/sleeve/hem interior)
  const insideMat = new THREE.MeshStandardMaterial({
    name: 'Mat_Inside',
    color: 0x22262e,
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  const shadowCatcherMat = new THREE.ShadowMaterial({
    color: 0x0e1426,
    opacity: 0.15,
  });

  const groundShadowMat = new THREE.MeshBasicMaterial({
    map: groundShadowTex,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });

  return {
    shadowCatcherGeo,
    groundShadowGeo,
    insideMat,
    shadowCatcherMat,
    groundShadowMat,
    bumpTex,
    groundShadowTex,
  };
}

/**
 * Attaches a clone of the loaded `JERSEY_GLB` scene into `rig.jerseyGroup`,
 * applying `rig.fabricMat` (dynamic kit canvas texture) to `Mat_Jersey`,
 * `rig.trimMat` (team trim color) to `Mat_Trim`, and keeping `Mat_Inside` dark matte grey.
 */
export function attachClonedJerseyModelToRig(
  rig: JerseyRig3D,
  templateScene: THREE.Group,
  enableShadows: boolean
): void {
  // Remove any previous model clone inside jerseyGroup
  while (rig.jerseyGroup.children.length > 0) {
    rig.jerseyGroup.remove(rig.jerseyGroup.children[0]);
  }

  const clone = templateScene.clone(true);

  // Normalize clone bounding box so height = 1.76 units and centered at (0, 0, 0)
  const box = new THREE.Box3().setFromObject(clone);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const targetHeight = 1.76;
  const scaleFactor = size.y > 0.0001 ? targetHeight / size.y : 2.48;
  clone.scale.setScalar(scaleFactor);
  clone.position.set(
    -center.x * scaleFactor,
    -center.y * scaleFactor,
    -center.z * scaleFactor
  );

  clone.traverse((node) => {
    if (!(node as THREE.Mesh).isMesh) return;
    const mesh = node as THREE.Mesh;
    mesh.castShadow = enableShadows;
    mesh.receiveShadow = enableShadows;

    const mapMaterial = (mat: THREE.Material): THREE.Material => {
      if (mat.name === 'Mat_Jersey') {
        return rig.fabricMat;
      }
      if (mat.name === 'Mat_Trim') {
        return rig.trimMat;
      }
      if (mat.name === 'Mat_Inside') {
        return rig.insideMat;
      }
      return mat;
    };

    const origMat = mesh.material;
    if (Array.isArray(origMat)) {
      mesh.material = origMat.map(mapMaterial);
    } else if (origMat) {
      mesh.material = mapMaterial(origMat);
    }
  });

  rig.modelClone = clone;
  rig.jerseyGroup.add(clone);
}

export function createJerseyRig3D(
  club: EditorialClubSpec,
  config: ClubKitCustomConfig,
  shared: SharedJerseyGeometries,
  maxAnisotropy: number,
  enableShadows: boolean,
  loadedTemplate?: THREE.Group | null
): JerseyRig3D {
  const root = new THREE.Group();
  const jerseyGroup = new THREE.Group();

  const kitCanvas = document.createElement('canvas');
  renderJerseyKitCanvas(kitCanvas, club, config);

  const kitTexture = new THREE.CanvasTexture(kitCanvas);
  // glTF 2.0 UV convention requires flipY = false
  kitTexture.flipY = false;
  kitTexture.colorSpace = THREE.SRGBColorSpace;
  kitTexture.anisotropy = maxAnisotropy;
  kitTexture.needsUpdate = true;

  // `Mat_Jersey`: dynamic kit canvas texture + subtle athletic pique micro-weave bump
  const fabricMat = new THREE.MeshStandardMaterial({
    name: 'Mat_Jersey',
    map: kitTexture,
    bumpMap: shared.bumpTex,
    bumpScale: 0.015,
    roughness: 0.82,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  // `Mat_Trim`: team trim color
  const trimMat = new THREE.MeshStandardMaterial({
    name: 'Mat_Trim',
    color: new THREE.Color(config.trimHex || club.secondary),
    bumpMap: shared.bumpTex,
    bumpScale: 0.012,
    roughness: 0.78,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  // `Mat_Inside`: dark matte grey
  const insideMat = shared.insideMat;

  // Vertical PCF soft-shadow catcher plane directly behind the jersey
  const shadowCatcherMesh = new THREE.Mesh(
    shared.shadowCatcherGeo,
    shared.shadowCatcherMat
  );
  shadowCatcherMesh.position.set(0.06, -0.04, -0.34);
  shadowCatcherMesh.receiveShadow = enableShadows;

  // Grounded soft contact shadow plane directly beneath the jersey hem
  const groundShadowMesh = new THREE.Mesh(
    shared.groundShadowGeo,
    shared.groundShadowMat
  );
  groundShadowMesh.position.set(0, -1.03, -0.02);

  root.add(shadowCatcherMesh, groundShadowMesh, jerseyGroup);

  const rig: JerseyRig3D = {
    clubIndex: club.index,
    root,
    jerseyGroup,
    modelClone: null,
    shadowCatcherMesh,
    groundShadowMesh,
    fabricMat,
    trimMat,
    insideMat,
    kitCanvas,
    kitTexture,
  };

  if (loadedTemplate) {
    attachClonedJerseyModelToRig(rig, loadedTemplate, enableShadows);
  }

  return rig;
}

export function updateJerseyRigAppearance(
  rig: JerseyRig3D,
  club: EditorialClubSpec,
  config: ClubKitCustomConfig
): void {
  renderJerseyKitCanvas(rig.kitCanvas, club, config);
  rig.kitTexture.needsUpdate = true;

  rig.trimMat.color.set(config.trimHex || club.secondary);
  rig.insideMat.color.set(0x22262e);
}

export function disposeSharedJerseyAssets(
  shared: SharedJerseyGeometries,
  rigs: JerseyRig3D[]
): void {
  for (const rig of rigs) {
    rig.kitTexture.dispose();
    rig.fabricMat.dispose();
    rig.trimMat.dispose();
  }
  shared.shadowCatcherGeo.dispose();
  shared.groundShadowGeo.dispose();
  shared.insideMat.dispose();
  shared.shadowCatcherMat.dispose();
  shared.groundShadowMat.dispose();
  shared.bumpTex.dispose();
  shared.groundShadowTex.dispose();
}
