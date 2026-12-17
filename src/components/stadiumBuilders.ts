import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  CrowdEmotionState,
  JerseyPattern,
  LedBannerMode,
  PlayerRole,
  TeamId,
  WorldState,
} from '../game/types';
import {
  enhanceJerseyBroadcastColor,
  resolveHighContrastAccent,
} from '../game/kitContrast';

export interface GoalNetSurface {
  mesh: THREE.Mesh;
  basePositions: Float32Array;
  normalX: number;
  normalY: number;
  normalZ: number;
  side: 'left' | 'right';
}

export interface CornerFlagSurface {
  mesh: THREE.Mesh;
  basePositions: Float32Array;
  phaseOffset: number;
}

export interface CrowdController {
  mesh: THREE.InstancedMesh;
  count: number;
  baseX: Float32Array;
  baseY: Float32Array;
  baseZ: Float32Array;
  baseYaw: Float32Array;
  cosYaw: Float32Array;
  sinYaw: Float32Array;
  phases: Float32Array;
  isHomeSection: Uint8Array;
  flashMesh: THREE.InstancedMesh;
  flashCount: number;
  lastUpdateTime: number;
  lastEmotion: CrowdEmotionState | null;
  flashesVisible: boolean;
}

export interface StadiumJumbotronController {
  group: THREE.Group;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  lastRenderKey: string;
}

export interface StadiumEnvironmentHandles {
  leftGoalNets: GoalNetSurface[];
  rightGoalNets: GoalNetSurface[];
  cornerFlags: CornerFlagSurface[];
  ledTexture: THREE.CanvasTexture;
  ledCanvas: HTMLCanvasElement;
  lastLedMode: LedBannerMode;
  lastLedKitKey: string;
  jumbotron: StadiumJumbotronController;
  goalSunShadows: THREE.Group;
  crowd: CrowdController;
  skyDomeMat: THREE.ShaderMaterial;
  pitchShaderUniforms: {
    uWetness: { value: number };
    uTime: { value: number };
    uSunStrength: { value: number };
  };
  softShadowTexture: THREE.CanvasTexture;
  sunShadowTexture: THREE.CanvasTexture;
}

export interface PlayerRig3D {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  torsoGroup: THREE.Group;
  torsoMesh: THREE.Mesh;
  stripeMesh: THREE.Mesh;
  collarMesh: THREE.Mesh;
  backNumberMesh: THREE.Mesh;
  shortsMesh: THREE.Mesh;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftSockMesh: THREE.Mesh;
  rightSockMesh: THREE.Mesh;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftSleeveMesh: THREE.Mesh;
  rightSleeveMesh: THREE.Mesh;
  headGroup: THREE.Group;
  numberSprite: THREE.Sprite;
  contactShadowMesh: THREE.Mesh;
  sunShadowMesh: THREE.Mesh;
  role: PlayerRole;
  lastPrimaryColor: string;
  lastSecondaryColor: string;
  lastShortsColor: string;
  lastPattern: JerseyPattern;
  lastNumber: number;
  lastYellowCards: number;
  lastRedCard: boolean;
  prevFacingX: number;
  prevFacingZ: number;
  turnLean: number;
}

export interface RefereeRig3D {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  torsoGroup: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  headGroup: THREE.Group;
  cardMesh: THREE.Mesh;
  cardMat: THREE.MeshBasicMaterial;
  whistleBadgeSprite: THREE.Sprite;
  contactShadowMesh: THREE.Mesh;
  sunShadowMesh: THREE.Mesh;
}

const _crowdDummy = new THREE.Object3D();
const _crowdColor = new THREE.Color();

// Afternoon sunlight cast angle constants (Sun positioned South-West -> shadows cast North-East: +X, -Z)
export const DAYLIGHT_SUN_SHADOW_YAW = 0.54; // ~31 degrees toward North-East (+X, -Z)
export const DAYLIGHT_SUN_SHADOW_OFFSET_X = 16.5;
export const DAYLIGHT_SUN_SHADOW_OFFSET_Z = -9.8;

/**
 * 1. Dynamic Weather & Time-of-Day Gradient Sky Dome Centered on the 2400x1440 FIFA Pitch
 *    uWeatherMode: 0 = Night Floodlights, 1 = Daylight, 2 = Sunset, 3 = Rain Overcast
 */
export function createTwilightSkyDome(): {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
} {
  const geo = new THREE.SphereGeometry(3600, 32, 20);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uWeatherMode: { value: 0 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uWeatherMode;
      varying vec3 vWorldPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      void main() {
        vec3 dir = normalize(vWorldPos - vec3(1200.0, 0.0, 720.0));
        float h = clamp(dir.y, 0.0, 1.0);

        // Mode 0: Night Floodlights
        vec3 nightHorizon = vec3(0.055, 0.145, 0.225);
        vec3 nightMid     = vec3(0.032, 0.072, 0.148);
        vec3 nightZenith  = vec3(0.012, 0.024, 0.055);
        vec3 nightCol = mix(nightHorizon, nightMid, smoothstep(0.0, 0.32, h));
        nightCol = mix(nightCol, nightZenith, smoothstep(0.28, 0.85, h));
        float cornerGlow = pow(1.0 - h, 4.0) * 0.14;
        nightCol += vec3(0.18, 0.42, 0.38) * cornerGlow;

        // Mode 1: Crisp Sunlit Match-Day Daylight with Golden Solar Disc & Atmospheric Scatter
        vec3 dayHorizon = vec3(0.66, 0.85, 0.99);
        vec3 dayMid     = vec3(0.26, 0.58, 0.92);
        vec3 dayZenith  = vec3(0.09, 0.33, 0.76);
        vec3 dayCol = mix(dayHorizon, dayMid, smoothstep(0.0, 0.34, h));
        dayCol = mix(dayCol, dayZenith, smoothstep(0.30, 0.88, h));
        vec3 daySunDir = normalize(vec3(-0.74, 0.36, 0.44));
        float daySunDot = max(0.0, dot(dir, daySunDir));
        float daySunHalo = pow(daySunDot, 7.0) * 0.42 + pow(daySunDot, 48.0) * 0.65;
        float daySunDisc = smoothstep(0.9965, 0.9992, daySunDot);
        // Subtle warm golden sunbeams across the northern stadium horizon
        float northSunWash = pow(1.0 - h, 3.2) * (0.14 + 0.16 * max(0.0, -dir.z));
        dayCol += vec3(1.0, 0.93, 0.72) * (daySunHalo + northSunWash);
        dayCol += vec3(1.0, 0.98, 0.88) * daySunDisc * 1.4;

        // Mode 2: Golden-Hour Sunset
        vec3 sunHorizon = vec3(0.94, 0.44, 0.18);
        vec3 sunMid     = vec3(0.42, 0.18, 0.38);
        vec3 sunZenith  = vec3(0.08, 0.07, 0.20);
        vec3 sunCol = mix(sunHorizon, sunMid, smoothstep(0.0, 0.35, h));
        sunCol = mix(sunCol, sunZenith, smoothstep(0.30, 0.86, h));
        float sunGlow = pow(max(0.0, dot(dir, normalize(vec3(-0.75, 0.18, -0.45)))), 10.0);
        sunCol += vec3(1.0, 0.65, 0.25) * sunGlow * 0.45;

        // Mode 3: Stormy Rain Overcast
        vec3 rainHorizon = vec3(0.075, 0.115, 0.165);
        vec3 rainMid     = vec3(0.045, 0.072, 0.110);
        vec3 rainZenith  = vec3(0.022, 0.036, 0.062);
        vec3 rainCol = mix(rainHorizon, rainMid, smoothstep(0.0, 0.35, h));
        rainCol = mix(rainCol, rainZenith, smoothstep(0.30, 0.88, h));

        vec3 col = nightCol;
        if (uWeatherMode > 0.5 && uWeatherMode < 1.5) {
          col = dayCol;
        } else if (uWeatherMode >= 1.5 && uWeatherMode < 2.5) {
          col = sunCol;
        } else if (uWeatherMode >= 2.5) {
          col = rainCol;
        }

        // Subtle high-altitude stars in Night or Sunset mode above h > 0.22
        if ((uWeatherMode < 0.5 || (uWeatherMode >= 1.5 && uWeatherMode < 2.5)) && h > 0.22) {
          vec2 starGrid = floor(dir.xz * 260.0);
          float rnd = hash(starGrid);
          if (rnd > 0.992) {
            float twinkle = 0.55 + 0.45 * sin(uTime * 2.5 + rnd * 100.0);
            float starMask = smoothstep(0.22, 0.5, h) * (uWeatherMode < 0.5 ? 1.0 : 0.45);
            col += vec3(0.75, 0.86, 1.0) * twinkle * starMask * 0.65;
          }
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(1200, 0, 720);
  return { mesh, material };
}

/**
 * 2. Soft Radial Contact Shadow Texture for Players, Referee & Ball
 */
export function createSoftShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(2, 6, 14, 0.88)');
  grad.addColorStop(0.55, 'rgba(2, 6, 14, 0.52)');
  grad.addColorStop(0.85, 'rgba(2, 6, 14, 0.16)');
  grad.addColorStop(1, 'rgba(2, 6, 14, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 2B. Crisp Angled Daylight Sun-Shadow Silhouette Texture (tapered athletic ground shadow)
 */
export function createSunCastShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);

  // Tapered directional human cast-shadow silhouette (feet anchor left, head/shoulders taper right)
  const bodyGrad = ctx.createLinearGradient(16, 64, 246, 64);
  bodyGrad.addColorStop(0.0, 'rgba(3, 14, 7, 0.84)');
  bodyGrad.addColorStop(0.42, 'rgba(3, 14, 7, 0.74)');
  bodyGrad.addColorStop(0.78, 'rgba(3, 14, 7, 0.46)');
  bodyGrad.addColorStop(1.0, 'rgba(3, 14, 7, 0.0)');

  ctx.save();
  ctx.filter = 'blur(5px)';
  ctx.fillStyle = bodyGrad;

  // Feet/legs shadow base
  ctx.beginPath();
  ctx.ellipse(62, 64, 48, 22, 0, 0, Math.PI * 2);
  ctx.fill();

  // Elongated torso & shoulders shadow projection
  ctx.beginPath();
  ctx.ellipse(142, 64, 72, 29, 0, 0, Math.PI * 2);
  ctx.fill();

  // Head silhouette tip at far end of cast shadow
  ctx.beginPath();
  ctx.ellipse(214, 64, 26, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const jerseyPatternTextureCache = new Map<string, THREE.CanvasTexture>();

/**
 * 2C. Procedural Fabric Jersey Pattern Texture Generator (Cached per pattern + color combo)
 * Supports: 'solid' | 'vertical_stripes' | 'hoops' | 'diagonal_sash'
 */
export function createJerseyPatternTexture(
  pattern: JerseyPattern,
  primaryHex: string,
  secondaryHex: string
): THREE.CanvasTexture {
  const key = `${pattern}|${primaryHex.toLowerCase()}|${secondaryHex.toLowerCase()}`;
  const cached = jerseyPatternTextureCache.get(key);
  if (cached) return cached;

  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const enhancedPrimary = enhanceJerseyBroadcastColor(primaryHex, 'jersey');
  const enhancedSecondary = resolveHighContrastAccent(primaryHex, secondaryHex);

  // Primary fabric fill
  ctx.fillStyle = enhancedPrimary;
  ctx.fillRect(0, 0, size, size);

  if (pattern === 'vertical_stripes') {
    ctx.fillStyle = enhancedSecondary;
    const stripeCount = 5;
    const stripeW = size / (stripeCount * 2);
    for (let i = 0; i < stripeCount; i++) {
      const sx = i * stripeW * 2 + stripeW * 0.45;
      ctx.fillRect(sx, 0, stripeW * 1.1, size);
    }
  } else if (pattern === 'hoops') {
    ctx.fillStyle = enhancedSecondary;
    const hoopCount = 5;
    const hoopH = size / (hoopCount * 2);
    for (let i = 0; i < hoopCount; i++) {
      ctx.fillRect(0, i * hoopH * 2 + hoopH * 0.45, size, hoopH * 1.1);
    }
  } else if (pattern === 'diagonal_sash') {
    ctx.fillStyle = enhancedSecondary;
    // Tile-friendly 45-degree bold sash band repeating cleanly across UV seams
    const bandWidth = size * 0.26;
    ctx.save();
    for (const offset of [-size, 0, size]) {
      ctx.beginPath();
      ctx.moveTo(offset - bandWidth * 0.7, size);
      ctx.lineTo(offset + bandWidth * 0.7, size);
      ctx.lineTo(offset + size + bandWidth * 0.7, 0);
      ctx.lineTo(offset + size - bandWidth * 0.7, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Subtle breathable mesh fabric micro-weave overlay
  ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
  for (let y = 0; y < size; y += 8) {
    ctx.fillRect(0, y, size, 1);
  }
  ctx.fillStyle = 'rgba(0, 0, 0, 0.04)';
  for (let x = 0; x < size; x += 8) {
    ctx.fillRect(x, 0, 1, size);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  jerseyPatternTextureCache.set(key, tex);
  return tex;
}

/**
 * Builds a seamless 512x512 high-density organic grass-blade micro-texture with multi-scale
 * turf clumping, root shadows, and directional mower grain.
 */
function createSeamlessGrassBladeTile(): {
  colorTile: HTMLCanvasElement;
  bumpTile: HTMLCanvasElement;
} {
  const size = 512;
  const colorTile = document.createElement('canvas');
  colorTile.width = size;
  colorTile.height = size;
  const cctx = colorTile.getContext('2d')!;

  const bumpTile = document.createElement('canvas');
  bumpTile.width = size;
  bumpTile.height = size;
  const bctx = bumpTile.getContext('2d')!;

  const cImg = cctx.createImageData(size, size);
  const bImg = bctx.createImageData(size, size);
  const cData = cImg.data;
  const bData = bImg.data;

  // Deterministic tileable value noise at multiple frequencies for natural turf clumping
  const hash2D = (ix: number, iy: number): number => {
    const wx = ((ix % 64) + 64) % 64;
    const wy = ((iy % 64) + 64) % 64;
    const n = Math.sin(wx * 127.1 + wy * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };

  const smoothNoise = (x: number, y: number, period: number): number => {
    const gx = (x / size) * period;
    const gy = (y / size) * period;
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const fx = gx - ix;
    const fy = gy - iy;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const n00 = hash2D(ix, iy);
    const n10 = hash2D((ix + 1) % period, iy);
    const n01 = hash2D(ix, (iy + 1) % period);
    const n11 = hash2D((ix + 1) % period, (iy + 1) % period);
    return (n00 * (1 - u) + n10 * u) * (1 - v) + (n01 * (1 - u) + n11 * u) * v;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const clumpCoarse = smoothNoise(x, y, 16);
      const clumpMedium = smoothNoise(x, y, 32);
      const bladeFine = hash2D(x * 3, y * 3);

      const turfVal =
        clumpCoarse * 0.42 + clumpMedium * 0.33 + bladeFine * 0.25;
      // Rich dark chlorophyll turf base anchored around #117c13 (rgb 17, 124, 19)
      const delta = (turfVal - 0.5) * 42;
      cData[idx] = Math.max(0, Math.min(255, Math.round(17 + delta * 0.28)));
      cData[idx + 1] = Math.max(
        0,
        Math.min(255, Math.round(124 + delta * 1.15))
      );
      cData[idx + 2] = Math.max(
        0,
        Math.min(255, Math.round(19 + delta * 0.32))
      );
      cData[idx + 3] = 52;

      // High-frequency grass-blade bump elevation
      const bumpVal = Math.max(
        0,
        Math.min(255, Math.round(70 + bladeFine * 135 + (clumpMedium - 0.5) * 50))
      );
      bData[idx] = bumpVal;
      bData[idx + 1] = bumpVal;
      bData[idx + 2] = bumpVal;
      bData[idx + 3] = 255;
    }
  }

  cctx.putImageData(cImg, 0, 0);
  bctx.putImageData(bImg, 0, 0);

  // Layer thousands of fine directional grass blades & soil root micro-shadows around #117c13
  let seed = 4219;
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const bladeColors = [
    'rgba(24, 152, 27, 0.30)',
    'rgba(17, 124, 19, 0.32)',
    'rgba(32, 168, 35, 0.24)',
    'rgba(10, 78, 12, 0.34)',
    'rgba(6, 52, 8, 0.32)',
  ];

  for (let i = 0; i < 16000; i++) {
    const bx = nextRand() * size;
    const by = nextRand() * size;
    const bw = 1.0 + nextRand() * 1.2;
    const bh = 2.4 + nextRand() * 3.2;
    cctx.fillStyle = bladeColors[i % bladeColors.length];
    cctx.fillRect(bx, by, bw, bh);
    if (bx + bw > size) cctx.fillRect(bx - size, by, bw, bh);
    if (by + bh > size) cctx.fillRect(bx, by - size, bw, bh);
  }

  return { colorTile, bumpTile };
}

/**
 * 3. Full-Scale 2400x1440 FIFA Pitch Diffuse, Specular-Sheen Roughness & Grass-Blade Bump Textures
 */
export function createPitchTextures(
  world: WorldState,
  maxAnisotropy: number
): {
  diffuseMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 1228;
  const ctx = c.getContext('2d')!;

  const { colorTile, bumpTile } = createSeamlessGrassBladeTile();

  const sx = c.width / world.pitchWidth;
  const sz = c.height / world.pitchDepth;
  const { fieldLeft, fieldRight, fieldTop, fieldBottom } = world;
  const fieldW = fieldRight - fieldLeft;
  const fieldD = fieldBottom - fieldTop;
  const centerX = (fieldLeft + fieldRight) * 0.5; // 1200
  const centerZ = (fieldTop + fieldBottom) * 0.5; // 720

  ctx.save();
  ctx.scale(sx, sz);

  // Dark stadium floor surround & outer synthetic track border
  ctx.fillStyle = '#0B160D';
  ctx.fillRect(0, 0, world.pitchWidth, world.pitchDepth);

  // Expanded 4.5m–5m natural deep-green turf run-off apron beyond all touchlines before LED boards
  ctx.fillStyle = '#084209';
  ctx.fillRect(fieldLeft - 102, fieldTop - 92, fieldW + 204, fieldD + 184);
  ctx.fillStyle = '#0b520c';
  ctx.fillRect(fieldLeft - 86, fieldTop - 78, fieldW + 172, fieldD + 156);

  // 18 Vibrant Dark Match-Day Mowed Grass Stripes anchored directly at #117c13 (light) and #0b580d (dark)
  const stripeCount = 18;
  const stripeW = fieldW / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    const x0 = fieldLeft + i * stripeW;
    const isLight = i % 2 === 0;
    const stripeGrad = ctx.createLinearGradient(x0, 0, x0 + stripeW, 0);
    if (isLight) {
      stripeGrad.addColorStop(0, '#0f7211');
      stripeGrad.addColorStop(0.15, '#117c13');
      stripeGrad.addColorStop(0.85, '#117c13');
      stripeGrad.addColorStop(1, '#0e6e10');
    } else {
      stripeGrad.addColorStop(0, '#094e0b');
      stripeGrad.addColorStop(0.15, '#0b580d');
      stripeGrad.addColorStop(0.85, '#0b580d');
      stripeGrad.addColorStop(1, '#094c0a');
    }
    ctx.fillStyle = stripeGrad;
    ctx.fillRect(x0, fieldTop, stripeW + 1.0, fieldD);
  }

  // Subtle cross-wise mower passes (10 horizontal bands)
  const hBands = 10;
  const hBandD = fieldD / hBands;
  for (let j = 0; j < hBands; j++) {
    ctx.fillStyle =
      j % 2 === 0
        ? 'rgba(30, 180, 34, 0.065)'
        : 'rgba(4, 24, 5, 0.075)';
    ctx.fillRect(fieldLeft, fieldTop + j * hBandD, fieldW, hBandD);
  }

  // Composite the high-density 512x512 fibrous grass-blade tile across the entire turf surface
  const grassPattern = ctx.createPattern(colorTile, 'repeat');
  if (grassPattern) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = grassPattern;
    ctx.fillRect(fieldLeft - 98, fieldTop - 88, fieldW + 196, fieldD + 176);
    ctx.restore();
  }

  // Stadium floodlight atmospheric turf shading (vibrant #117c13 center glow + deeper perimeter corners)
  const pitchLightGrad = ctx.createRadialGradient(
    centerX,
    centerZ,
    180,
    centerX,
    centerZ,
    fieldW * 0.62
  );
  pitchLightGrad.addColorStop(0, 'rgba(34, 196, 38, 0.09)');
  pitchLightGrad.addColorStop(0.65, 'rgba(17, 124, 19, 0.0)');
  pitchLightGrad.addColorStop(1, 'rgba(4, 20, 5, 0.24)');
  ctx.fillStyle = pitchLightGrad;
  ctx.fillRect(fieldLeft - 90, fieldTop - 80, fieldW + 180, fieldD + 160);

  // Subtle Turf Wear & Earth Divot Patches near Goalmouths, Penalty Spots & Kickoff Center
  const drawTurfWearPatch = (
    wx: number,
    wz: number,
    rx: number,
    rz: number,
    intensity: number
  ) => {
    ctx.save();
    ctx.translate(wx, wz);
    ctx.scale(1, rz / rx);
    const grad = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
    grad.addColorStop(0, `rgba(88, 68, 38, ${intensity})`);
    grad.addColorStop(0.55, `rgba(68, 56, 32, ${intensity * 0.55})`);
    grad.addColorStop(1, 'rgba(68, 56, 32, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  drawTurfWearPatch(fieldLeft + 44, centerZ, 78, 128, 0.36);
  drawTurfWearPatch(fieldRight - 44, centerZ, 78, 128, 0.36);
  drawTurfWearPatch(fieldLeft + 210, centerZ, 38, 38, 0.26);
  drawTurfWearPatch(fieldRight - 210, centerZ, 38, 38, 0.26);
  drawTurfWearPatch(centerX, centerZ, 64, 64, 0.2);

  // Fine organic blade-tip highlights & root-shadow speckles across the pitch
  let seed = 1337;
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  ctx.fillStyle = 'rgba(164, 214, 98, 0.075)';
  for (let n = 0; n < 9500; n++) {
    const gx = fieldLeft + nextRand() * fieldW;
    const gz = fieldTop + nextRand() * fieldD;
    ctx.fillRect(gx, gz, 2.2, 2.6);
  }
  ctx.fillStyle = 'rgba(8, 22, 6, 0.085)';
  for (let n = 0; n < 9500; n++) {
    const gx = fieldLeft + nextRand() * fieldW;
    const gz = fieldTop + nextRand() * fieldD;
    ctx.fillRect(gx, gz, 2.4, 2.8);
  }

  // Technical Area Dashed Coaching Boxes along Far Touchline (North Dugouts)
  ctx.save();
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.65)';
  ctx.lineWidth = 3.4;
  ctx.setLineDash([12, 12]);
  ctx.strokeRect(centerX - 390, fieldTop - 66, 190, 52);
  ctx.strokeRect(centerX + 200, fieldTop - 66, 190, 52);
  ctx.restore();

  // Sharp, high-contrast chalk-white FIFA regulation pitch lines
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.94)';
  ctx.lineWidth = 5.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Outer touchlines & goal lines
  ctx.strokeRect(fieldLeft, fieldTop, fieldW, fieldD);

  // Halfway line
  ctx.beginPath();
  ctx.moveTo(centerX, fieldTop);
  ctx.lineTo(centerX, fieldBottom);
  ctx.stroke();

  // Center circle (radius 155)
  ctx.beginPath();
  ctx.arc(centerX, centerZ, 155, 0, Math.PI * 2);
  ctx.stroke();

  // Left & Right 18-Yard Penalty Boxes (310x620) & 6-Yard Boxes (110x340) & Penalty Arcs ("The D")
  const boxW = 310;
  const boxD = 620;
  const sixW = 110;
  const sixD = 340;
  const penSpotOffset = 210;

  // Left Box
  ctx.strokeRect(fieldLeft, centerZ - boxD / 2, boxW, boxD);
  ctx.strokeRect(fieldLeft, centerZ - sixD / 2, sixW, sixD);
  ctx.beginPath();
  ctx.arc(fieldLeft + penSpotOffset, centerZ, 132, -0.72, 0.72);
  ctx.stroke();

  // Right Box
  ctx.strokeRect(fieldRight - boxW, centerZ - boxD / 2, boxW, boxD);
  ctx.strokeRect(fieldRight - sixW, centerZ - sixD / 2, sixW, sixD);
  ctx.beginPath();
  ctx.arc(
    fieldRight - penSpotOffset,
    centerZ,
    132,
    Math.PI - 0.72,
    Math.PI + 0.72
  );
  ctx.stroke();

  // Corner arcs
  const corners = [
    { x: fieldLeft, z: fieldTop, a0: 0, a1: Math.PI * 0.5 },
    { x: fieldRight, z: fieldTop, a0: Math.PI * 0.5, a1: Math.PI },
    { x: fieldRight, z: fieldBottom, a0: Math.PI, a1: Math.PI * 1.5 },
    { x: fieldLeft, z: fieldBottom, a0: Math.PI * 1.5, a1: Math.PI * 2 },
  ];
  for (const cc of corners) {
    ctx.beginPath();
    ctx.arc(cc.x, cc.z, 34, cc.a0, cc.a1);
    ctx.stroke();
  }

  // Penalty spots & Center kickoff spot
  ctx.fillStyle = '#F8FAFC';
  for (const spotX of [
    fieldLeft + penSpotOffset,
    centerX,
    fieldRight - penSpotOffset,
  ]) {
    ctx.beginPath();
    ctx.arc(spotX, centerZ, 8.2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  const diffuseMap = new THREE.CanvasTexture(c);
  diffuseMap.colorSpace = THREE.SRGBColorSpace;
  diffuseMap.anisotropy = maxAnisotropy;

  // B. Roughness Map (1024x614 Linear): Matte turf roughness so stripes reflect floodlights organically without plastic glare
  const rc = document.createElement('canvas');
  rc.width = 1024;
  rc.height = 614;
  const rctx = rc.getContext('2d')!;
  rctx.save();
  rctx.scale(rc.width / world.pitchWidth, rc.height / world.pitchDepth);

  rctx.fillStyle = 'rgb(232, 232, 232)';
  rctx.fillRect(0, 0, world.pitchWidth, world.pitchDepth);

  for (let i = 0; i < stripeCount; i++) {
    rctx.fillStyle = i % 2 === 0 ? 'rgb(194, 194, 194)' : 'rgb(236, 236, 236)';
    rctx.fillRect(fieldLeft + i * stripeW, fieldTop, stripeW + 1.0, fieldD);
  }
  for (let j = 0; j < hBands; j++) {
    rctx.fillStyle =
      j % 2 === 0 ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.05)';
    rctx.fillRect(fieldLeft, fieldTop + j * hBandD, fieldW, hBandD);
  }
  rctx.restore();

  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.anisotropy = maxAnisotropy;

  // C. Micro-Blade Grass Bump Map (512x512 tileable Linear)
  const bumpMap = new THREE.CanvasTexture(bumpTile);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(48, 30);
  bumpMap.anisotropy = maxAnisotropy;

  return { diffuseMap, roughnessMap, bumpMap };
}

/**
 * 4. Fine Diamond-Mesh Goal Net Procedural Texture
 */
export function createDiamondNetTexture(
  maxAnisotropy: number
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(241, 245, 249, 0.9)';
  ctx.lineWidth = 2.6;
  const step = 32;

  for (let i = -256; i <= 512; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i + 256, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
  }

  ctx.fillStyle = '#FFFFFF';
  for (let y = 0; y <= 256; y += step * 0.5) {
    for (let x = 0; x <= 256; x += step * 0.5) {
      if (((x / (step * 0.5) + y / (step * 0.5)) & 1) === 0) {
        ctx.beginPath();
        ctx.arc(x, y, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 2.4);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * 5. Reactive LED Perimeter Board Texture with Dynamic Event Modes:
 *    DEFAULT ("PITCH STRIKER '26 — CHAMPIONSHIP"), GOAL_HOME, GOAL_AWAY, YELLOW_CARD, RED_CARD, PENALTY
 */
export function paintLedBoardCanvas(
  c: HTMLCanvasElement,
  world: WorldState,
  mode: LedBannerMode
): void {
  const ctx = c.getContext('2d')!;

  let bgHex = '#050912';
  let topRail = '#10B981';
  let botRail = '#EF4444';
  let headline = "PITCH STRIKER '26 — CHAMPIONSHIP";
  let headlineColor = '#F8FAFC';

  if (mode === 'GOAL_HOME') {
    bgHex = '#042419';
    topRail = '#34D399';
    botRail = '#FBBF24';
    headline = `GOAL!  ${world.homeKit.name.toUpperCase()}  ·  ${world.homeKit.shortName} SCORES!`;
    headlineColor = '#34D399';
  } else if (mode === 'GOAL_AWAY') {
    bgHex = '#29080C';
    topRail = '#F87171';
    botRail = '#FBBF24';
    headline = `GOAL!  ${world.awayKit.name.toUpperCase()}  ·  ${world.awayKit.shortName} SCORES!`;
    headlineColor = '#FCA5A5';
  } else if (mode === 'YELLOW_CARD') {
    bgHex = '#241B04';
    topRail = '#FACC15';
    botRail = '#F59E0B';
    headline = 'YELLOW CARD  ·  REFEREE CAUTION ISSUED';
    headlineColor = '#FDE047';
  } else if (mode === 'RED_CARD') {
    bgHex = '#2D060A';
    topRail = '#EF4444';
    botRail = '#FACC15';
    headline = 'RED CARD  ·  PLAYER SENT OFF!';
    headlineColor = '#FCA5A5';
  } else if (mode === 'PENALTY') {
    bgHex = '#081C2E';
    topRail = '#38BDF8';
    botRail = '#FACC15';
    headline = 'PENALTY KICK AWARDED  ·  18-YARD BOX';
    headlineColor = '#7DD3FC';
  } else if (mode === 'VAR_CHECK') {
    bgHex = '#110B29';
    topRail = '#A855F7';
    botRail = '#38BDF8';
    headline = 'VAR CHECK IN PROGRESS  ·  REVIEWING INCIDENT';
    headlineColor = '#E9D5FF';
  }

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, c.width, c.height);

  ctx.fillStyle = topRail;
  ctx.fillRect(0, 0, c.width, 9);
  ctx.fillStyle = botRail;
  ctx.fillRect(0, c.height - 9, c.width, 9);

  for (let seg = 0; seg < 2; seg++) {
    const ox = seg * 1024;

    // Home team badge block
    ctx.fillStyle = world.homeKit.primary;
    ctx.beginPath();
    ctx.moveTo(ox + 22, 22);
    ctx.lineTo(ox + 162, 22);
    ctx.lineTo(ox + 144, 106);
    ctx.lineTo(ox + 22, 106);
    ctx.closePath();
    ctx.fill();

    ctx.font = '900 42px "Barlow Condensed", sans-serif';
    ctx.fillStyle = '#04120B';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(world.homeKit.shortName, ox + 88, 66);

    // VS badge
    ctx.font = '800 28px "JetBrains Mono", monospace';
    ctx.fillStyle = '#FBBF24';
    ctx.fillText('VS', ox + 190, 66);

    // Away team badge block
    ctx.fillStyle = world.awayKit.primary;
    ctx.beginPath();
    ctx.moveTo(ox + 236, 22);
    ctx.lineTo(ox + 372, 22);
    ctx.lineTo(ox + 372, 106);
    ctx.lineTo(ox + 218, 106);
    ctx.closePath();
    ctx.fill();

    ctx.font = '900 42px "Barlow Condensed", sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(world.awayKit.shortName, ox + 300, 66);

    // Broadcast Headline Text
    ctx.textAlign = 'left';
    ctx.font = '900 33px "Barlow Condensed", sans-serif';
    ctx.fillStyle = headlineColor;
    ctx.fillText(headline, ox + 402, 66);

    // Accent chevrons at end of segment
    ctx.fillStyle = topRail;
    ctx.fillRect(ox + 978, 28, 12, 72);
    ctx.fillStyle = botRail;
    ctx.fillRect(ox + 998, 28, 12, 72);
  }

  // Subtle horizontal LED matrix scanline overlay
  ctx.fillStyle = 'rgba(4, 8, 16, 0.34)';
  for (let y = 0; y < c.height; y += 4) {
    ctx.fillRect(0, y, c.width, 1.5);
  }
}

export function createScrollingLedTexture(
  world: WorldState,
  maxAnisotropy: number
): { texture: THREE.CanvasTexture; canvas: HTMLCanvasElement } {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 128;
  paintLedBoardCanvas(c, world, 'DEFAULT');

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3.2, 1);
  tex.anisotropy = maxAnisotropy;
  return { texture: tex, canvas: c };
}

/**
 * 6. Build Complete Full-Scale 2-Tier FIFA Stadium Environment (2400x1440 Pitch,
 *    Rippling Diamond Goals, 2-Tier Enclosed Bowl + Corner Stands + Overhead Roof Trusses,
 *    Instanced Crowd + Camera Flashes, Reactive LED Boards, Dugouts, Floodlights)
 */
export function buildStadiumEnvironment(
  scene: THREE.Scene,
  world: WorldState,
  maxAnisotropy: number,
  enableShadows: boolean
): StadiumEnvironmentHandles {
  const {
    pitchWidth,
    pitchDepth,
    fieldLeft,
    fieldRight,
    fieldTop,
    fieldBottom,
    goalTop,
    goalBottom,
    goalDepth,
    goalHeight,
  } = world;
  const centerX = (fieldLeft + fieldRight) * 0.5; // 1200
  const centerZ = (fieldTop + fieldBottom) * 0.5; // 720

  // 1. Deep Twilight Sky Dome
  const skyDome = createTwilightSkyDome();
  scene.add(skyDome.mesh);

  const softShadowTexture = createSoftShadowTexture();
  const sunShadowTexture = createSunCastShadowTexture();

  // 2. Outer Stadium Concourse Ground
  const outerGroundGeo = new THREE.PlaneGeometry(5400, 4200);
  outerGroundGeo.rotateX(-Math.PI / 2);
  const outerGroundMat = new THREE.MeshStandardMaterial({
    color: 0x060d18,
    roughness: 0.94,
    metalness: 0.06,
  });
  const outerGround = new THREE.Mesh(outerGroundGeo, outerGroundMat);
  outerGround.position.set(centerX, -0.5, centerZ);
  outerGround.matrixAutoUpdate = false;
  outerGround.updateMatrix();
  scene.add(outerGround);

  // 3. Full-Scale 2400x1440 Procedural Pitch Surface (Full PBR + multi-scale FBM grass & 6-bank floodlight sheen)
  const { diffuseMap, roughnessMap, bumpMap } = createPitchTextures(
    world,
    maxAnisotropy
  );
  const pitchGeo = new THREE.PlaneGeometry(pitchWidth, pitchDepth);
  pitchGeo.rotateX(-Math.PI / 2);
  const pitchMat = new THREE.MeshStandardMaterial({
    map: diffuseMap,
    roughnessMap,
    bumpMap,
    bumpScale: 0.48,
    color: 0xffffff,
    roughness: 0.8,
    metalness: 0.0,
    envMapIntensity: 0.08,
  });

  const pitchShaderUniforms = {
    uWetness: { value: world.weather === 'rain' ? 1.0 : 0.0 },
    uTime: { value: 0.0 },
    uSunStrength: { value: world.weather === 'daylight' ? 1.0 : 0.0 },
  };

  // Custom GLSL Pitch Grass Shader: Procedural noise-based alternating mow stripes (#117c13 / #0b580d)
  // + warm daylight sunlight directional sheen + uniform 6-bank heavy stadium floodlight wet-film reflection
  pitchMat.onBeforeCompile = (shader) => {
    shader.uniforms.uFieldBounds = {
      value: new THREE.Vector4(fieldLeft, fieldRight, fieldTop, fieldBottom),
    };
    shader.uniforms.uWetness = pitchShaderUniforms.uWetness;
    shader.uniforms.uTime = pitchShaderUniforms.uTime;
    shader.uniforms.uSunStrength = pitchShaderUniforms.uSunStrength;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vPitchWorldPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vPitchWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vPitchWorldPos;
uniform vec4 uFieldBounds;
uniform float uWetness;
uniform float uTime;
uniform float uSunStrength;

float grassHash2D(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float grassNoise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(grassHash2D(i), grassHash2D(i + vec2(1.0, 0.0)), u.x),
    mix(grassHash2D(i + vec2(0.0, 1.0)), grassHash2D(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float grassFbm2D(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    v += a * grassNoise2D(p);
    p = rot * p * 2.15 + vec2(17.3, 31.7);
    a *= 0.5;
  }
  return v;
}

// Procedural concentric raindrop impact ripples on wet grass
float rainRippleCell(vec2 uv, float timeVal, float seedOffset) {
  vec2 cellId = floor(uv);
  vec2 cellLocal = fract(uv) - 0.5;
  float h1 = grassHash2D(cellId + seedOffset);
  float h2 = grassHash2D(cellId * 1.73 + seedOffset + 19.1);
  vec2 dropCenter = (vec2(h1, h2) - 0.5) * 0.52;
  float phase = fract(timeVal * (1.55 + h1 * 0.75) + h2 * 6.2831);
  float dist = length(cellLocal - dropCenter);
  float ringRadius = phase * 0.44;
  float ringBand = exp(-pow((dist - ringRadius) * 26.0, 2.0));
  float fade = (1.0 - phase) * (1.0 - phase) * smoothstep(0.02, 0.12, phase);
  return ringBand * fade;
}`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
  // Preserve crisp chalk-white field markings where red & blue channels are elevated
  float pitchLineMask = smoothstep(0.18, 0.45, min(diffuseColor.r, diffuseColor.b));

  // Procedural multi-scale turf clumping & micro grass-blade noise in world space
  vec2 turfXZ = vPitchWorldPos.xz;
  float macroNoise = grassFbm2D(turfXZ * 0.014);
  float clumpNoise = grassFbm2D(turfXZ * 0.09);
  float microBlade = grassNoise2D(turfXZ * 0.85);
  float combinedTurfNoise = macroNoise * 0.45 + clumpNoise * 0.35 + microBlade * 0.20;

  // Procedural noise-modulated light/dark alternating mow stripes (18 vertical + 10 horizontal passes)
  float fieldW = max(1.0, uFieldBounds.y - uFieldBounds.x);
  float fieldD = max(1.0, uFieldBounds.w - uFieldBounds.z);
  float inFieldMask =
    step(uFieldBounds.x - 2.0, turfXZ.x) *
    step(turfXZ.x, uFieldBounds.y + 2.0) *
    step(uFieldBounds.z - 2.0, turfXZ.y) *
    step(turfXZ.y, uFieldBounds.w + 2.0);

  // Feather stripe boundaries organically with grass-blade noise
  float stripeCoordX = ((turfXZ.x - uFieldBounds.x) / fieldW) * 18.0 + (clumpNoise - 0.5) * 0.08 + (microBlade - 0.5) * 0.03;
  float stripeFractX = fract(stripeCoordX * 0.5) * 2.0;
  float vStripeLight = 1.0 - smoothstep(0.94, 1.06, stripeFractX) + smoothstep(1.94, 2.0, stripeFractX);
  vStripeLight = clamp(vStripeLight, 0.0, 1.0);

  // Anisotropic mower grain running along the mow direction inside each stripe
  float mowerGrain = grassNoise2D(vec2(turfXZ.x * 0.65, turfXZ.y * 0.09));

  // Cross-mow horizontal passes (10 bands) with organic noise edge feathering
  float stripeCoordZ = ((turfXZ.y - uFieldBounds.z) / fieldD) * 10.0 + (clumpNoise - 0.5) * 0.07;
  float stripeFractZ = fract(stripeCoordZ * 0.5) * 2.0;
  float hStripeLight = 1.0 - smoothstep(0.92, 1.08, stripeFractZ);
  hStripeLight = clamp(hStripeLight, 0.0, 1.0);

  float mowPattern = clamp(vStripeLight * 0.84 + hStripeLight * 0.16, 0.0, 1.0) * inFieldMask;

  // Target match-day colors in linear space calibrated for stadium lighting
  // so final tone-mapped screen output lands directly on dark vibrant #117c13 (light stripe) and #0a520c (dark stripe)
  vec3 darkStripeLinear = vec3(0.0013, 0.048, 0.0016);
  vec3 lightStripeLinear = vec3(0.0024, 0.094, 0.0028);
  vec3 apronLinear = vec3(0.0011, 0.041, 0.0014);

  vec3 proceduralTurf = mix(darkStripeLinear, lightStripeLinear, mowPattern);
  proceduralTurf = mix(apronLinear, proceduralTurf, inFieldMask);

  // Modulate turf richness by multi-scale procedural noise & mower blade grain;
  // in rain (uWetness = 1.0), rainwater forms a smooth continuous film that eliminates dry speckle spots
  float dryNoiseMod = 0.78 + combinedTurfNoise * 0.36 + (mowerGrain - 0.5) * 0.15;
  float wetSmoothMod = 0.94 + (mowerGrain - 0.5) * 0.05;
  proceduralTurf *= mix(dryNoiseMod, wetSmoothMod, uWetness);

  // In rain (uWetness = 1.0), water-soaked grass becomes deeper, darker, and richer (#0d610f / #073b08)
  vec3 wetTurfTone = proceduralTurf * vec3(0.68, 0.72, 0.78);
  proceduralTurf = mix(proceduralTurf, wetTurfTone, uWetness);

  // Blend procedural shader turf with canvas wear/shading (eliminating canvas speckle in rain so wet grass stays sleek and spot-free)
  vec3 modulatedTurf = mix(proceduralTurf, diffuseColor.rgb * 0.44, mix(0.22, 0.04, uWetness));
  diffuseColor.rgb = mix(modulatedTurf, diffuseColor.rgb, pitchLineMask);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
  // Keep Three.js base directional light roughness high and uniform so directional lights never create uneven hotspots or bumpy speckles
  float bladeSheenMask = (1.0 - pitchLineMask) * (0.45 + mowPattern * 0.55);
  float baseRough = clamp(mix(0.86, 0.66, bladeSheenMask) + (0.5 - microBlade) * 0.08, 0.60, 0.92);
  roughnessFactor = mix(baseRough, 0.88, uWetness);`
      )
      .replace(
        '#include <opaque_fragment>',
        `  // Smooth Anisotropic Heavy Stadium Floodlight Reflection & Wet Water-Film Glaze (Zero Spotted Noise)
  vec3 viewDirW = normalize(cameraPosition - vPitchWorldPos);
  float dryBladeLean = (mowPattern * 2.0 - 1.0) * 0.22 + (microBlade - 0.5) * 0.12;
  float wetSheetLean = (mowPattern * 2.0 - 1.0) * 0.06;
  vec3 dryBladeNormal = normalize(vec3(dryBladeLean, 1.0, (hStripeLight - 0.5) * 0.14));
  vec3 wetSheetNormal = normalize(vec3(wetSheetLean, 1.0, (hStripeLight - 0.5) * 0.03));
  vec3 surfNormal = normalize(mix(dryBladeNormal, wetSheetNormal, uWetness));

  // 6 evenly spaced overhead stadium floodlight banks spanning the full pitch (left, center, right on North & South roofs)
  vec3 fl0 = vec3(460.0, 520.0, -140.0);
  vec3 fl1 = vec3(1200.0, 540.0, -160.0);
  vec3 fl2 = vec3(1940.0, 520.0, -140.0);
  vec3 fl3 = vec3(460.0, 520.0, 1580.0);
  vec3 fl4 = vec3(1200.0, 540.0, 1600.0);
  vec3 fl5 = vec3(1940.0, 520.0, 1580.0);

  vec3 h0 = normalize(normalize(fl0 - vPitchWorldPos) + viewDirW);
  vec3 h1 = normalize(normalize(fl1 - vPitchWorldPos) + viewDirW);
  vec3 h2 = normalize(normalize(fl2 - vPitchWorldPos) + viewDirW);
  vec3 h3 = normalize(normalize(fl3 - vPitchWorldPos) + viewDirW);
  vec3 h4 = normalize(normalize(fl4 - vPitchWorldPos) + viewDirW);
  vec3 h5 = normalize(normalize(fl5 - vPitchWorldPos) + viewDirW);

  // Anisotropic wet-turf floodlight reflection: elongated along Z (camera-to-roof axis) and broad along X so the entire pitch has an even, glassy floodlight sheen
  float specExp = mix(18.0, 11.0, uWetness);
  float bankSpec =
    (pow(max(dot(surfNormal, h0), 0.0), specExp) +
     pow(max(dot(surfNormal, h1), 0.0), specExp) +
     pow(max(dot(surfNormal, h2), 0.0), specExp) +
     pow(max(dot(surfNormal, h3), 0.0), specExp) +
     pow(max(dot(surfNormal, h4), 0.0), specExp) +
     pow(max(dot(surfNormal, h5), 0.0), specExp)) / 6.0;

  // Grazing-angle wet water-film Fresnel reflection across the pitch under heavy floodlights
  float wetFresnel = pow(1.0 - max(dot(viewDirW, vec3(0.0, 1.0, 0.0)), 0.0), 2.4);
  // Smooth, broad standing-water glaze modulation (low-frequency only, zero small spots)
  float waterSheetGlaze = 0.78 + 0.22 * sin(turfXZ.x * 0.0055 + turfXZ.y * 0.004) * cos(turfXZ.y * 0.0065);
  // Moving wind-driven water-sheet shimmer waves across the wet pitch
  float windWaterWave = 0.5 + 0.5 * sin(turfXZ.x * 0.035 + turfXZ.y * 0.06 - uTime * 4.2);

  // Dry floodlight sheen vs sleek, dark-emerald + cool floodlit silver-blue wet water-film reflection
  vec3 drySpecContrib = vec3(0.004, 0.135, 0.006) * bankSpec * (0.55 + 0.45 * mowPattern) * 0.95;
  vec3 wetFloodlightSheen =
    (vec3(0.008, 0.068, 0.022) * (0.45 + 0.55 * mowPattern) * bankSpec * 1.65) +
    (vec3(0.022, 0.048, 0.068) * wetFresnel * waterSheetGlaze * (0.55 + 0.45 * mowPattern) * (0.85 + 0.15 * windWaterWave)) +
    (vec3(0.032, 0.062, 0.085) * pow(bankSpec, 1.6) * waterSheetGlaze);

  // Warm golden-white afternoon sunlight directional sheen across the alternating mow stripes in Daylight mode
  vec3 sunLightDir = normalize(vec3(-0.74, 0.48, 0.46));
  vec3 sunHalf = normalize(sunLightDir + viewDirW);
  float sunSpec = pow(max(dot(surfNormal, sunHalf), 0.0), 14.0);
  // Subtle warm stadium-roof sunlit gradient across the pitch so afternoon sun feels atmospheric
  float sunPitchGrad = clamp(0.78 + 0.28 * ((vPitchWorldPos.z - uFieldBounds.z) / max(1.0, uFieldBounds.w - uFieldBounds.z)), 0.72, 1.08);
  vec3 daylightSunSheen =
    (vec3(0.038, 0.082, 0.016) * (0.45 + 0.55 * mowPattern) * sunPitchGrad) +
    (vec3(0.065, 0.092, 0.022) * sunSpec * (0.5 + 0.5 * mowPattern));

  outgoingLight += (mix(drySpecContrib, wetFloodlightSheen, uWetness) + daylightSunSheen * uSunStrength) * (1.0 - pitchLineMask);

#include <opaque_fragment>`
      );
  };

  const pitchMesh = new THREE.Mesh(pitchGeo, pitchMat);
  pitchMesh.position.set(pitchWidth * 0.5, 0, pitchDepth * 0.5);
  pitchMesh.receiveShadow = enableShadows;
  pitchMesh.matrixAutoUpdate = false;
  pitchMesh.updateMatrix();
  scene.add(pitchMesh);

  // 4. Animated LED Perimeter Advertising Ribbon placed outside the 4.5-5m turf run-off apron
  const { texture: ledTexture, canvas: ledCanvas } = createScrollingLedTexture(
    world,
    maxAnisotropy
  );
  const ledFaceMat = new THREE.MeshStandardMaterial({
    map: ledTexture,
    roughness: 0.42,
    metalness: 0.12,
  });
  const boardBackingMat = new THREE.MeshStandardMaterial({
    color: 0x0b1322,
    roughness: 0.6,
    metalness: 0.4,
  });

  // North LED Board (along far touchline apron edge z = fieldTop - 80)
  const northLedLen = fieldRight - fieldLeft + 170;
  const northLedHousing = new THREE.Mesh(
    new THREE.BoxGeometry(northLedLen, 20, 6),
    boardBackingMat
  );
  northLedHousing.position.set(centerX, 10, fieldTop - 80);
  const northLedScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(northLedLen - 6, 18),
    ledFaceMat
  );
  northLedScreen.position.set(centerX, 10, fieldTop - 76.8);
  scene.add(northLedHousing, northLedScreen);

  // West & East Endline LED Boards (flanking the goal frames outside the 4.5-5m turf apron)
  const buildEndlineLedSegments = (xPos: number, faceDir: number) => {
    const segLen = 450;
    for (const zCenter of [fieldTop + 210, fieldBottom - 210]) {
      const housing = new THREE.Mesh(
        new THREE.BoxGeometry(6, 19, segLen),
        boardBackingMat
      );
      housing.position.set(xPos, 9.5, zCenter);
      const screenGeo = new THREE.PlaneGeometry(segLen - 6, 17);
      screenGeo.rotateY(faceDir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
      const screen = new THREE.Mesh(screenGeo, ledFaceMat);
      screen.position.set(xPos + faceDir * 3.2, 9.5, zCenter);
      scene.add(housing, screen);
    }
  };
  buildEndlineLedSegments(fieldLeft - 98, 1);
  buildEndlineLedSegments(fieldRight + 98, -1);

  // 5. Team Dugouts / Technical Benches along Far Touchline Apron (North)
  buildTeamDugout(scene, centerX - 295, fieldTop - 92, world.homeKit.primary);
  buildTeamDugout(scene, centerX + 295, fieldTop - 92, world.awayKit.primary);

  // 6. 2-Tier Enclosed FIFA Stadium Bowl with Curved Corner Seating, Roof Overhang & Overhead Trusses
  const crowd = buildStadiumStandsAndCrowd(scene, world);

  // 6B. Working Physical 3D Stadium Jumbotron mounted high behind the North Grandstand
  //     (+ synchronized West & East end-stand scoreboards sharing the exact same live CanvasTexture)
  const jumbotron = buildStadiumJumbotron(scene, world, maxAnisotropy);

  // 7. Four Corner Floodlight Towers
  buildCornerFloodlightTowers(scene, world);

  // 8. Four Corner Flags with Subdivided Vertex-Wave Cloths
  const cornerCoords = [
    { x: fieldLeft, z: fieldTop },
    { x: fieldRight, z: fieldTop },
    { x: fieldRight, z: fieldBottom },
    { x: fieldLeft, z: fieldBottom },
  ];
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.25,
    metalness: 0.3,
  });
  const flagMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.55,
    side: THREE.DoubleSide,
  });
  const cornerFlags: CornerFlagSurface[] = [];

  for (let i = 0; i < cornerCoords.length; i++) {
    const cc = cornerCoords[i];
    const flagGroup = new THREE.Group();
    flagGroup.position.set(cc.x, 0, cc.z);

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.2, 26, 10),
      poleMat
    );
    pole.position.y = 13;

    const clothGeo = new THREE.PlaneGeometry(13, 8, 12, 6);
    clothGeo.translate(6.5, 0, 0);
    const basePos = new Float32Array(
      (clothGeo.attributes.position.array as Float32Array).length
    );
    basePos.set(clothGeo.attributes.position.array as Float32Array);

    const cloth = new THREE.Mesh(clothGeo, flagMat);
    cloth.position.y = 21.5;
    cornerFlags.push({
      mesh: cloth,
      basePositions: basePos,
      phaseOffset: i * 1.57,
    });

    flagGroup.add(pole, cloth);
    scene.add(flagGroup);
  }

  // 9. Left & Right 3D Goals with Glossy Posts, Grounded Stanchions & Vertex-Ripple Diamond Nets
  const netTexture = createDiamondNetTexture(maxAnisotropy);
  const leftGoalNets = build3DGoal(
    scene,
    fieldLeft,
    goalTop,
    goalBottom,
    goalDepth,
    goalHeight,
    'left',
    netTexture,
    enableShadows
  );
  const rightGoalNets = build3DGoal(
    scene,
    fieldRight,
    goalTop,
    goalBottom,
    goalDepth,
    goalHeight,
    'right',
    netTexture,
    enableShadows
  );

  // 9B. Crisp Angled Daylight Ground Cast Shadows for both 3D Goal Frames (posts + crossbar)
  const goalSunShadows = buildGoalDaylightSunShadows(
    fieldLeft,
    fieldRight,
    goalTop,
    goalBottom,
    goalHeight
  );
  goalSunShadows.visible = world.weather === 'daylight';
  scene.add(goalSunShadows);

  return {
    leftGoalNets,
    rightGoalNets,
    cornerFlags,
    ledTexture,
    ledCanvas,
    lastLedMode: 'DEFAULT',
    lastLedKitKey: `${world.homeKit.shortName}|${world.homeKit.primary}|${world.awayKit.shortName}`,
    jumbotron,
    goalSunShadows,
    crowd,
    skyDomeMat: skyDome.material,
    pitchShaderUniforms,
    softShadowTexture,
    sunShadowTexture,
  };
}

/**
 * Build a Team Technical Dugout Shelter along the North Touchline
 */
function buildTeamDugout(
  scene: THREE.Scene,
  xCenter: number,
  zPos: number,
  teamColorHex: string
): void {
  const dugoutGroup = new THREE.Group();
  dugoutGroup.position.set(xCenter, 0, zPos);

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.4,
    metalness: 0.7,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.28,
    roughness: 0.15,
    metalness: 0.2,
  });
  const seatMat = new THREE.MeshStandardMaterial({
    color: teamColorHex,
    roughness: 0.45,
    metalness: 0.15,
  });

  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(126, 3.2, 26),
    frameMat
  );
  floor.position.y = 1.6;

  const backGlass = new THREE.Mesh(
    new THREE.BoxGeometry(122, 25, 2),
    glassMat
  );
  backGlass.position.set(0, 14, -11);

  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(128, 3, 28),
    frameMat
  );
  roof.position.set(0, 27, 0);
  roof.rotation.x = 0.08;

  const trim = new THREE.Mesh(
    new THREE.BoxGeometry(128.5, 3.2, 2.4),
    seatMat
  );
  trim.position.set(0, 28, 13);

  dugoutGroup.add(floor, backGlass, roof, trim);

  for (let i = 0; i < 7; i++) {
    const sx = -48 + i * 16;
    const seat = new THREE.Mesh(
      new THREE.BoxGeometry(10, 10, 9),
      seatMat
    );
    seat.position.set(sx, 8, -3.5);
    dugoutGroup.add(seat);
  }

  scene.add(dugoutGroup);
}

/**
 * Build 2-Tier Enclosed FIFA Stadium Bowl (Lower Tier + Concourse + Upper Tier + Curved Corner Sections
 * + Cantilevered Roof Overhang with Overhead Trusses) & ~2,600 Stylized Spectators + Camera Flash Pool
 */
function buildStadiumStandsAndCrowd(
  scene: THREE.Scene,
  world: WorldState
): CrowdController {
  const { fieldLeft, fieldRight, fieldTop } = world;
  const centerX = (fieldLeft + fieldRight) * 0.5; // 1200
  const centerZ = 720;

  // Full PBR materials for the merged static stadium bowl (zero visual compromise, ~160 fewer draw calls via merging)
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x162238,
    roughness: 0.9,
    metalness: 0.08,
  });
  const riserMat = new THREE.MeshStandardMaterial({
    color: 0x20304a,
    roughness: 0.85,
    metalness: 0.1,
  });
  const stairMat = new THREE.MeshStandardMaterial({
    color: 0x3b4d63,
    roughness: 0.85,
    metalness: 0.1,
  });
  const stairTrimMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    roughness: 0.55,
    metalness: 0.1,
  });
  const railingMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.35,
    metalness: 0.72,
  });
  const fasciaMat = new THREE.MeshStandardMaterial({
    color: 0x131e33,
    roughness: 0.55,
    metalness: 0.35,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x0f192d,
    roughness: 0.75,
    metalness: 0.25,
  });
  const trussMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.45,
    metalness: 0.65,
  });
  const roofFloodlightMat = new THREE.MeshBasicMaterial({ color: 0xf0f9ff });

  // Merge all static stadium bowl boxes by material (~164 individual draw calls -> 9 single static draw calls!)
  const geoBuckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const _boxMatrix = new THREE.Matrix4();
  const _boxQuat = new THREE.Quaternion();
  const _boxEuler = new THREE.Euler();
  const _boxPos = new THREE.Vector3();
  const _boxScale = new THREE.Vector3(1, 1, 1);

  const pushStaticBox = (
    mat: THREE.Material,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0
  ) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    _boxPos.set(x, y, z);
    _boxEuler.set(rx, ry, rz);
    _boxQuat.setFromEuler(_boxEuler);
    _boxMatrix.compose(_boxPos, _boxQuat, _boxScale);
    geo.applyMatrix4(_boxMatrix);
    let list = geoBuckets.get(mat);
    if (!list) {
      list = [];
      geoBuckets.set(mat, list);
    }
    list.push(geo);
  };

  const seatSlots: Array<{
    x: number;
    y: number;
    z: number;
    yaw: number;
    zone: 'north' | 'west' | 'east' | 'nw_corner' | 'ne_corner';
  }> = [];

  // A. 2-Tier North Grandstand (Lower Tier: 6 rows, Upper Tier: 6 rows across 2240 width)
  const northStartZ = fieldTop - 98;
  const northWidth = 2240;
  const lowerRows = 6;
  const upperRows = 6;

  // Front structural barrier wall & railing
  pushStaticBox(concreteMat, northWidth, 14, 6, centerX, 7, northStartZ + 14);
  pushStaticBox(railingMat, northWidth, 1.8, 1.8, centerX, 16, northStartZ + 14);

  const aisleXs = [280, 590, 900, 1200, 1500, 1810, 2120];

  // Lower Tier North
  for (let r = 0; r < lowerRows; r++) {
    const stepY = 13 + r * 11.5;
    const stepZ = northStartZ - r * 18;

    pushStaticBox(
      r % 2 === 0 ? concreteMat : riserMat,
      northWidth + r * 24,
      stepY,
      19,
      centerX,
      stepY * 0.5,
      stepZ
    );

    for (const ax of aisleXs) {
      pushStaticBox(stairMat, 22, 2.6, 18, ax, stepY + 1.3, stepZ);
      pushStaticBox(stairTrimMat, 22, 1.0, 1.8, ax, stepY + 2.5, stepZ + 8.5);
    }

    for (let sx = 110; sx <= 2290; sx += 22) {
      if (aisleXs.some((ax) => Math.abs(sx - ax) < 16)) continue;
      const hash = Math.sin(sx * 12.9898 + r * 78.233) * 43758.5453;
      if (hash - Math.floor(hash) > 0.12) {
        seatSlots.push({
          x: sx + ((r % 2) * 3 - 1.5),
          y: stepY + 0.5,
          z: stepZ + 2,
          yaw: Math.PI * 0.5,
          zone: 'north',
        });
      }
    }
  }

  // Mid-Tier VIP Fascia Balcony separating Lower and Upper Tiers
  const midFasciaZ = northStartZ - lowerRows * 18 - 10;
  const midFasciaY = 13 + lowerRows * 11.5 + 10;
  pushStaticBox(fasciaMat, northWidth + 160, 14, 24, centerX, midFasciaY, midFasciaZ);

  // Upper Tier North
  const upperStartZ = midFasciaZ - 16;
  const upperStartY = midFasciaY + 8;
  for (let r = 0; r < upperRows; r++) {
    const stepY = upperStartY + r * 13.5;
    const stepZ = upperStartZ - r * 19;

    pushStaticBox(
      r % 2 === 0 ? riserMat : concreteMat,
      northWidth + 180 + r * 28,
      stepY,
      20,
      centerX,
      stepY * 0.5,
      stepZ
    );

    for (let sx = 70; sx <= 2330; sx += 24) {
      if (aisleXs.some((ax) => Math.abs(sx - ax) < 16)) continue;
      const hash = Math.sin(sx * 17.31 + (r + 6) * 53.7) * 43758.5453;
      if (hash - Math.floor(hash) > 0.14) {
        seatSlots.push({
          x: sx,
          y: stepY + 0.5,
          z: stepZ + 2,
          yaw: Math.PI * 0.5,
          zone: 'north',
        });
      }
    }
  }

  // Cantilevered FIFA Stadium Roof Overhang & Overhead Steel Trusses over North Bowl
  const roofHeight = upperStartY + upperRows * 13.5 + 34;
  const roofDepth = 275;
  const northRoofZ = northStartZ - 115;
  pushStaticBox(
    roofMat,
    northWidth + 380,
    6,
    roofDepth,
    centerX,
    roofHeight,
    northRoofZ,
    0.08,
    0,
    0
  );
  pushStaticBox(
    concreteMat,
    northWidth + 380,
    roofHeight + 10,
    12,
    centerX,
    roofHeight * 0.5,
    upperStartZ - upperRows * 19 - 10
  );

  for (let tx = 80; tx <= 2320; tx += 180) {
    pushStaticBox(
      trussMat,
      6,
      7,
      roofDepth - 10,
      tx,
      roofHeight - 4.5,
      northRoofZ,
      0.08,
      0,
      0
    );
  }

  // Heavy Stadium Roof-Edge Floodlight LED Array along the North Grandstand Canopy
  pushStaticBox(
    roofFloodlightMat,
    northWidth + 240,
    3.8,
    5.5,
    centerX,
    roofHeight - 12.5,
    northRoofZ + roofDepth * 0.46
  );

  // B. 2-Tier West & East Goal-End Stands (Lower Tier: 5 rows, Upper Tier: 5 rows)
  const buildGoalEndBowl = (side: 'west' | 'east') => {
    const isWest = side === 'west';
    const dir = isWest ? -1 : 1;
    const baseX = isWest ? fieldLeft - 115 : fieldRight + 115;
    const standLenZ = 1260;

    pushStaticBox(railingMat, 2, 14, standLenZ, baseX - dir * 10, 7, centerZ);

    for (let r = 0; r < 9; r++) {
      const isUpper = r >= 5;
      const stepY = 13 + r * 12.5 + (isUpper ? 12 : 0);
      const stepX = baseX + dir * (r * 18 + (isUpper ? 14 : 0));
      pushStaticBox(
        r % 2 === 0 ? concreteMat : riserMat,
        19,
        stepY,
        standLenZ + r * 24,
        stepX,
        stepY * 0.5,
        centerZ
      );

      for (let sz = 130; sz <= 1310; sz += 24) {
        if (Math.abs(sz - centerZ) < 28) continue;
        const hash = Math.sin(sz * 19.13 + r * 43.7) * 43758.5453;
        if (hash - Math.floor(hash) > 0.15) {
          seatSlots.push({
            x: stepX - dir * 2,
            y: stepY + 0.5,
            z: sz,
            yaw: isWest ? 0 : Math.PI,
            zone: side,
          });
        }
      }
    }

    const endRoofHeight = 158;
    const endTiltZ = isWest ? -0.07 : 0.07;
    pushStaticBox(
      roofMat,
      185,
      5.5,
      standLenZ + 220,
      baseX + dir * 75,
      endRoofHeight,
      centerZ,
      0,
      0,
      endTiltZ
    );

    for (let tz = 180; tz <= 1260; tz += 180) {
      pushStaticBox(
        trussMat,
        175,
        6,
        5.5,
        baseX + dir * 75,
        endRoofHeight - 4,
        tz,
        0,
        0,
        endTiltZ
      );
    }
  };

  buildGoalEndBowl('west');
  buildGoalEndBowl('east');

  // C. Diagonal Enclosed NW & NE Corner Bowl Wedges
  const buildCornerWedge = (isWest: boolean) => {
    const cornerX = isWest ? fieldLeft - 85 : fieldRight + 85;
    const cornerZ = fieldTop - 75;
    const yaw = isWest ? Math.PI * 0.25 : Math.PI * 0.75;
    const dirX = isWest ? -0.707 : 0.707;
    const dirZ = -0.707;

    for (let r = 0; r < 8; r++) {
      const stepY = 14 + r * 12.5;
      const cx = cornerX + dirX * r * 18;
      const cz = cornerZ + dirZ * r * 18;
      const wedgeLen = 190 + r * 18;

      pushStaticBox(
        r % 2 === 0 ? concreteMat : riserMat,
        wedgeLen,
        stepY,
        19,
        cx,
        stepY * 0.5,
        cz,
        0,
        isWest ? Math.PI * 0.25 : -Math.PI * 0.25,
        0
      );

      const tangentX = 0.707;
      const tangentZ = isWest ? -0.707 : 0.707;
      for (let offset = -wedgeLen * 0.42; offset <= wedgeLen * 0.42; offset += 24) {
        seatSlots.push({
          x: cx + tangentX * offset,
          y: stepY + 0.5,
          z: cz + tangentZ * offset,
          yaw,
          zone: isWest ? 'nw_corner' : 'ne_corner',
        });
      }
    }
  };

  buildCornerWedge(true);
  buildCornerWedge(false);

  // Flush each material bucket into a single merged static mesh
  for (const [mat, geos] of geoBuckets.entries()) {
    if (geos.length === 0) continue;
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (merged) {
      const staticMesh = new THREE.Mesh(merged, mat);
      staticMesh.matrixAutoUpdate = false;
      staticMesh.updateMatrix();
      scene.add(staticMesh);
    }
  }

  // D. Full Stylized Rounded Spectator Geometry & PBR Material
  const torsoGeo = new THREE.BoxGeometry(6.8, 8.6, 4.8);
  torsoGeo.translate(0, 4.3, 0);
  const headGeo = new THREE.SphereGeometry(2.5, 8, 6);
  headGeo.translate(0, 10.9, 0);
  const spectatorGeo = mergeGeometries([torsoGeo, headGeo], false);
  torsoGeo.dispose();
  headGeo.dispose();

  const spectatorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.05,
  });

  const count = seatSlots.length;
  const crowdMesh = new THREE.InstancedMesh(spectatorGeo, spectatorMat, count);
  crowdMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  crowdMesh.frustumCulled = false;

  const baseX = new Float32Array(count);
  const baseY = new Float32Array(count);
  const baseZ = new Float32Array(count);
  const baseYaw = new Float32Array(count);
  const phases = new Float32Array(count);
  const isHomeSection = new Uint8Array(count);

  const homePalettes = [
    world.homeKit.primary,
    world.homeKit.secondary,
    world.homeKit.accent,
    '#10B981',
    '#059669',
  ];
  const awayPalettes = [
    world.awayKit.primary,
    world.awayKit.secondary,
    world.awayKit.accent,
    '#EF4444',
    '#DC2626',
  ];
  const neutralPalettes = ['#F8FAFC', '#38BDF8', '#FBBF24', '#334155'];

  for (let i = 0; i < count; i++) {
    const slot = seatSlots[i];
    baseX[i] = slot.x;
    baseY[i] = slot.y;
    baseZ[i] = slot.z;
    baseYaw[i] = slot.yaw;
    phases[i] = (i * 1.6180339) % (Math.PI * 2);

    const homeSec =
      slot.zone === 'west' ||
      slot.zone === 'nw_corner' ||
      (slot.zone === 'north' && slot.x < centerX);
    isHomeSection[i] = homeSec ? 1 : 0;

    _crowdDummy.position.set(slot.x, slot.y, slot.z);
    _crowdDummy.rotation.set(0, slot.yaw, 0);
    _crowdDummy.scale.set(1, 1, 1);
    _crowdDummy.updateMatrix();
    crowdMesh.setMatrixAt(i, _crowdDummy.matrix);

    const rVal = (i * 37) % 100;
    let hex: string;
    if (rVal < 70) {
      const pal = homeSec ? homePalettes : awayPalettes;
      hex = pal[i % pal.length];
    } else if (rVal < 85) {
      const pal = homeSec ? awayPalettes : homePalettes;
      hex = pal[i % pal.length];
    } else {
      hex = neutralPalettes[i % neutralPalettes.length];
    }
    _crowdColor.set(hex);
    crowdMesh.setColorAt(i, _crowdColor);
  }

  crowdMesh.instanceMatrix.needsUpdate = true;
  if (crowdMesh.instanceColor) {
    crowdMesh.instanceColor.needsUpdate = true;
  }
  scene.add(crowdMesh);

  // E. Instanced Camera Flash Sparkles in the Stadium Bowl during Goals
  const flashCount = 90;
  const flashGeo = new THREE.OctahedronGeometry(3.8, 0);
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
  });
  const flashMesh = new THREE.InstancedMesh(flashGeo, flashMat, flashCount);
  flashMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  flashMesh.frustumCulled = false;
  for (let i = 0; i < flashCount; i++) {
    _crowdDummy.position.set(0, -100, 0);
    _crowdDummy.scale.set(0, 0, 0);
    _crowdDummy.updateMatrix();
    flashMesh.setMatrixAt(i, _crowdDummy.matrix);
  }
  flashMesh.instanceMatrix.needsUpdate = true;
  scene.add(flashMesh);

  const cosYaw = new Float32Array(count);
  const sinYaw = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    cosYaw[i] = Math.cos(baseYaw[i]);
    sinYaw[i] = Math.sin(baseYaw[i]);
  }

  return {
    mesh: crowdMesh,
    count,
    baseX,
    baseY,
    baseZ,
    baseYaw,
    cosYaw,
    sinYaw,
    phases,
    isHomeSection,
    flashMesh,
    flashCount,
    lastUpdateTime: -1,
    lastEmotion: null,
    flashesVisible: false,
  };
}

/**
 * Update Instanced Crowd Bobbing, Leaning & Goal/Foul Reactions + Stadium Camera Flashes
 */
export function updateInstancedCrowd(
  crowd: CrowdController,
  elapsedSeconds: number,
  emotion: CrowdEmotionState,
  excitement: number
): void {
  // Throttle distant spectator matrix animation to ~20Hz (immediate refresh on emotion transitions)
  // Cuts CPU + PCIe GPU instanceMatrix upload bandwidth by ~67% with zero visual loss.
  const emotionChanged = crowd.lastEmotion !== emotion;
  if (
    !emotionChanged &&
    crowd.lastUpdateTime >= 0 &&
    Math.abs(elapsedSeconds - crowd.lastUpdateTime) < 0.048
  ) {
    return;
  }
  crowd.lastUpdateTime = elapsedSeconds;
  crowd.lastEmotion = emotion;

  const {
    mesh,
    count,
    baseX,
    baseY,
    baseZ,
    baseYaw,
    cosYaw,
    sinYaw,
    phases,
    isHomeSection,
    flashMesh,
    flashCount,
  } = crowd;

  const isGoalHome = emotion === 'GOAL_HOME';
  const isGoalAway = emotion === 'GOAL_AWAY';
  const isFoulBoo = emotion === 'FOUL_BOO';
  const isTense = emotion === 'TENSE';

  // Direct column-major 4x4 matrix writes into instanceMatrix buffer (bypasses Euler->Quaternion->Matrix4 overhead)
  const matArr = mesh.instanceMatrix.array as Float32Array;
  const baseFreq = 3.2 + excitement * 6.0;
  const baseAmp = 0.8 + excitement * 2.5;
  const cosPitchTense = Math.cos(0.14);
  const sinPitchTense = Math.sin(0.14);

  for (let i = 0; i < count; i++) {
    const phase = phases[i];
    const homeSec = isHomeSection[i] === 1;

    let freq = baseFreq;
    let amp = baseAmp;
    let cy = cosYaw[i];
    let sy = sinYaw[i];
    let hasPitch = false;

    if (isGoalHome) {
      if (homeSec) {
        freq = 13.5;
        amp = 7.2;
      } else {
        freq = 1.8;
        amp = 0.25;
      }
    } else if (isGoalAway) {
      if (!homeSec) {
        freq = 13.5;
        amp = 7.2;
      } else {
        freq = 1.8;
        amp = 0.25;
      }
    } else if (isFoulBoo) {
      freq = 10.5;
      amp = 2.8;
      const yaw = baseYaw[i] + Math.sin(elapsedSeconds * 14 + phase) * 0.32;
      cy = Math.cos(yaw);
      sy = Math.sin(yaw);
    } else if (isTense) {
      freq = 6.8;
      amp = 2.4;
      hasPitch = true;
    }

    const wave = Math.sin(elapsedSeconds * freq + phase);
    const hop = amp > 1.5 ? Math.abs(wave) * amp : Math.max(0, wave) * amp;
    const stretch = 1 + hop * 0.032;

    const o = i * 16;
    if (!hasPitch) {
      // Pure Ry(yaw) * S(1, stretch, 1) + T(bx, by+hop, bz)
      matArr[o] = cy;
      matArr[o + 1] = 0;
      matArr[o + 2] = -sy;
      matArr[o + 3] = 0;
      matArr[o + 4] = 0;
      matArr[o + 5] = stretch;
      matArr[o + 6] = 0;
      matArr[o + 7] = 0;
      matArr[o + 8] = sy;
      matArr[o + 9] = 0;
      matArr[o + 10] = cy;
      matArr[o + 11] = 0;
    } else {
      // Ry(yaw) * Rx(0.14) * S(1, stretch, 1)
      matArr[o] = cy;
      matArr[o + 1] = 0;
      matArr[o + 2] = -sy;
      matArr[o + 3] = 0;
      matArr[o + 4] = sy * sinPitchTense * stretch;
      matArr[o + 5] = cosPitchTense * stretch;
      matArr[o + 6] = cy * sinPitchTense * stretch;
      matArr[o + 7] = 0;
      matArr[o + 8] = sy * cosPitchTense;
      matArr[o + 9] = -sinPitchTense;
      matArr[o + 10] = cy * cosPitchTense;
      matArr[o + 11] = 0;
    }
    matArr[o + 12] = baseX[i];
    matArr[o + 13] = baseY[i] + hop;
    matArr[o + 14] = baseZ[i];
    matArr[o + 15] = 1;
  }
  mesh.instanceMatrix.needsUpdate = true;

  // Trigger randomized stadium camera flashes across the stands ONLY during Goal Celebrations / High Excitement
  const showFlashes = isGoalHome || isGoalAway || excitement > 0.65;
  if (showFlashes) {
    flashMesh.visible = true;
    crowd.flashesVisible = true;
    const flashTick = Math.floor(elapsedSeconds * 18);
    for (let f = 0; f < flashCount; f++) {
      const idx = ((f * 29 + flashTick) * 17) % count;
      const pulse = Math.sin(elapsedSeconds * 28 + f * 3.7);
      const s = pulse > 0.45 ? (pulse - 0.45) * 3.6 : 0;
      _crowdDummy.position.set(baseX[idx], baseY[idx] + 12, baseZ[idx]);
      _crowdDummy.rotation.set(elapsedSeconds * 5, f, 0);
      _crowdDummy.scale.set(s, s, s);
      _crowdDummy.updateMatrix();
      flashMesh.setMatrixAt(f, _crowdDummy.matrix);
    }
    flashMesh.instanceMatrix.needsUpdate = true;
  } else if (crowd.flashesVisible) {
    crowd.flashesVisible = false;
    flashMesh.visible = false;
  }
}

/**
 * 4 Corner Stadium Floodlight Towers Scaled for the 2400x1440 FIFA Bowl
 */
function buildCornerFloodlightTowers(
  scene: THREE.Scene,
  world: WorldState
): void {
  const { fieldLeft, fieldRight, fieldTop, fieldBottom } = world;
  const centerX = (fieldLeft + fieldRight) * 0.5;
  const centerZ = (fieldTop + fieldBottom) * 0.5;

  const towerPositions = [
    { x: fieldLeft - 140, z: fieldTop - 140 },
    { x: fieldRight + 140, z: fieldTop - 140 },
    { x: fieldLeft - 140, z: fieldBottom + 140 },
    { x: fieldRight + 140, z: fieldBottom + 140 },
  ];

  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x111a2b,
    roughness: 0.8,
  });
  const mastMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.42,
    metalness: 0.72,
  });
  const lampMat = new THREE.MeshBasicMaterial({
    color: 0xf0f9ff,
  });
  const beamConeMat = new THREE.MeshBasicMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.055,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  for (const tp of towerPositions) {
    const towerGroup = new THREE.Group();
    towerGroup.position.set(tp.x, 0, tp.z);

    const basePedestal = new THREE.Mesh(
      new THREE.BoxGeometry(30, 36, 30),
      baseMat
    );
    basePedestal.position.y = 18;

    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(5.2, 8.8, 320, 12),
      mastMat
    );
    mast.position.y = 160;

    const crossArm = new THREE.Mesh(
      new THREE.BoxGeometry(72, 7, 8),
      mastMat
    );
    crossArm.position.set(0, 310, 0);
    crossArm.lookAt(centerX, 310, centerZ);

    const headFrame = new THREE.Mesh(
      new THREE.BoxGeometry(70, 38, 12),
      mastMat
    );
    headFrame.position.set(0, 324, 0);
    headFrame.lookAt(centerX - tp.x, -60, centerZ - tp.z);

    const lampPanel = new THREE.Mesh(
      new THREE.BoxGeometry(64, 32, 13),
      lampMat
    );
    lampPanel.position.copy(headFrame.position);
    lampPanel.rotation.copy(headFrame.rotation);

    // Subtle volumetric floodlight beam cutting through night & rain atmosphere
    const beamConeGeo = new THREE.ConeGeometry(165, 440, 16, 1, true);
    beamConeGeo.translate(0, -220, 0);
    beamConeGeo.rotateX(Math.PI * 0.5);
    const beamCone = new THREE.Mesh(beamConeGeo, beamConeMat);
    beamCone.position.copy(headFrame.position);
    beamCone.lookAt(centerX - tp.x, -40, centerZ - tp.z);

    towerGroup.add(basePedestal, mast, crossArm, headFrame, lampPanel, beamCone);
    scene.add(towerGroup);
  }
}

/**
 * Build Upgraded 3D Goal with Glossy Cylindrical Posts, Grounded Stanchions & Subdivided Rippling Net
 */
function build3DGoal(
  scene: THREE.Scene,
  goalLineX: number,
  goalTopZ: number,
  goalBottomZ: number,
  goalDepth: number,
  goalHeight: number,
  side: 'left' | 'right',
  netTexture: THREE.CanvasTexture,
  enableShadows: boolean
): GoalNetSurface[] {
  const dir = side === 'left' ? -1 : 1;
  const goalWidthZ = goalBottomZ - goalTopZ;
  const centerZ = (goalTopZ + goalBottomZ) * 0.5;
  const backX = goalLineX + dir * goalDepth;

  const goalGroup = new THREE.Group();

  const postMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.14,
    metalness: 0.45,
  });
  const stanchionMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.38,
    metalness: 0.72,
  });

  const postRadius = 3.1;

  const topPost = new THREE.Mesh(
    new THREE.CylinderGeometry(postRadius, postRadius, goalHeight, 16),
    postMat
  );
  topPost.position.set(goalLineX, goalHeight * 0.5, goalTopZ);
  topPost.castShadow = enableShadows;

  const bottomPost = new THREE.Mesh(
    new THREE.CylinderGeometry(postRadius, postRadius, goalHeight, 16),
    postMat
  );
  bottomPost.position.set(goalLineX, goalHeight * 0.5, goalBottomZ);
  bottomPost.castShadow = enableShadows;

  const jointGeo = new THREE.SphereGeometry(postRadius * 1.05, 14, 12);
  const topJoint = new THREE.Mesh(jointGeo, postMat);
  topJoint.position.set(goalLineX, goalHeight, goalTopZ);
  const bottomJoint = new THREE.Mesh(jointGeo, postMat);
  bottomJoint.position.set(goalLineX, goalHeight, goalBottomZ);

  const crossbarGeo = new THREE.CylinderGeometry(
    postRadius,
    postRadius,
    goalWidthZ,
    16
  );
  crossbarGeo.rotateX(Math.PI / 2);
  const crossbar = new THREE.Mesh(crossbarGeo, postMat);
  crossbar.position.set(goalLineX, goalHeight, centerZ);
  crossbar.castShadow = enableShadows;

  const rearBarGeo = new THREE.CylinderGeometry(1.6, 1.6, goalWidthZ, 12);
  rearBarGeo.rotateX(Math.PI / 2);
  const rearGroundBar = new THREE.Mesh(rearBarGeo, stanchionMat);
  rearGroundBar.position.set(backX, 1.6, centerZ);

  const rearTopBar = new THREE.Mesh(rearBarGeo, stanchionMat);
  rearTopBar.position.set(backX, goalHeight, centerZ);

  for (const zSide of [goalTopZ, goalBottomZ]) {
    const sideGroundGeo = new THREE.CylinderGeometry(1.5, 1.5, goalDepth, 10);
    sideGroundGeo.rotateZ(Math.PI / 2);
    const sideGroundBar = new THREE.Mesh(sideGroundGeo, stanchionMat);
    sideGroundBar.position.set(goalLineX + dir * goalDepth * 0.5, 1.6, zSide);

    const sideTopBar = new THREE.Mesh(sideGroundGeo, stanchionMat);
    sideTopBar.position.set(
      goalLineX + dir * goalDepth * 0.5,
      goalHeight,
      zSide
    );

    const rearPost = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.5, goalHeight, 10),
      stanchionMat
    );
    rearPost.position.set(backX, goalHeight * 0.5, zSide);

    goalGroup.add(sideGroundBar, sideTopBar, rearPost);
  }

  goalGroup.add(
    topPost,
    bottomPost,
    topJoint,
    bottomJoint,
    crossbar,
    rearGroundBar,
    rearTopBar
  );

  const netMat = new THREE.MeshStandardMaterial({
    map: netTexture,
    color: 0xf8fafc,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
    roughness: 0.52,
    depthWrite: false,
  });

  const surfaces: GoalNetSurface[] = [];
  const registerNetSurface = (
    geo: THREE.PlaneGeometry,
    px: number,
    py: number,
    pz: number,
    nx: number,
    ny: number,
    nz: number
  ) => {
    const mesh = new THREE.Mesh(geo, netMat);
    mesh.position.set(px, py, pz);
    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const basePositions = new Float32Array(posAttr.array.length);
    basePositions.set(posAttr.array as Float32Array);
    goalGroup.add(mesh);
    surfaces.push({
      mesh,
      basePositions,
      normalX: nx,
      normalY: ny,
      normalZ: nz,
      side,
    });
  };

  const backNetGeo = new THREE.PlaneGeometry(goalWidthZ, goalHeight, 24, 14);
  backNetGeo.rotateY(Math.PI / 2);
  registerNetSurface(
    backNetGeo,
    backX,
    goalHeight * 0.5,
    centerZ,
    dir,
    0,
    0
  );

  const roofNetGeo = new THREE.PlaneGeometry(goalDepth, goalWidthZ, 10, 24);
  roofNetGeo.rotateX(Math.PI / 2);
  registerNetSurface(
    roofNetGeo,
    goalLineX + dir * goalDepth * 0.5,
    goalHeight,
    centerZ,
    0,
    1,
    0
  );

  const sideNetTopGeo = new THREE.PlaneGeometry(goalDepth, goalHeight, 10, 12);
  registerNetSurface(
    sideNetTopGeo,
    goalLineX + dir * goalDepth * 0.5,
    goalHeight * 0.5,
    goalTopZ,
    0,
    0,
    -1
  );

  const sideNetBotGeo = new THREE.PlaneGeometry(goalDepth, goalHeight, 10, 12);
  registerNetSurface(
    sideNetBotGeo,
    goalLineX + dir * goalDepth * 0.5,
    goalHeight * 0.5,
    goalBottomZ,
    0,
    0,
    1
  );

  scene.add(goalGroup);
  return surfaces;
}

/**
 * Displace Goal Net Vertices in a Damped Radial Ripple Centered at the Exact Ball Impact Point
 */
export function updateGoalNetVertexRipple(
  surfaces: GoalNetSurface[],
  rippleStrength: number,
  impactX: number,
  impactY: number,
  impactZ: number,
  goalLineX: number
): void {
  for (const surf of surfaces) {
    const posAttr = surf.mesh.geometry.attributes
      .position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const base = surf.basePositions;

    if (rippleStrength <= 0.002) {
      arr.set(base);
      posAttr.needsUpdate = true;
      continue;
    }

    const phase = (1 - rippleStrength) * 24.0;
    const mx = surf.mesh.position.x;
    const my = surf.mesh.position.y;
    const mz = surf.mesh.position.z;

    for (let i = 0; i < arr.length; i += 3) {
      const bx = base[i];
      const by = base[i + 1];
      const bz = base[i + 2];

      const wx = mx + bx;
      const wy = my + by;
      const wz = mz + bz;

      const distFromGoalLine = Math.abs(wx - goalLineX);
      const frontPin = Math.min(1, distFromGoalLine / 8);
      const groundPin = Math.min(1, wy / 5);
      const edgePin = frontPin * groundPin;

      const distToImpact = Math.hypot(
        wx - impactX,
        wy - impactY,
        wz - impactZ
      );
      const radialDecay = Math.exp(-distToImpact * 0.017);
      const wave =
        Math.sin(distToImpact * 0.22 - phase) *
        radialDecay *
        rippleStrength *
        15.0 *
        edgePin;

      arr[i] = bx + surf.normalX * wave;
      arr[i + 1] = by + surf.normalY * wave;
      arr[i + 2] = bz + surf.normalZ * wave;
    }
    posAttr.needsUpdate = true;
  }
}

/**
 * Animate Corner Flag Cloth Vertices with a Travelling Wind Wave
 */
let _lastCornerFlagUpdateTime = -1;

export function updateCornerFlagVertices(
  flags: CornerFlagSurface[],
  elapsedSeconds: number
): void {
  // Throttle distant corner-flag cloth vertex buffer uploads to ~24Hz
  if (
    _lastCornerFlagUpdateTime >= 0 &&
    Math.abs(elapsedSeconds - _lastCornerFlagUpdateTime) < 0.04
  ) {
    return;
  }
  _lastCornerFlagUpdateTime = elapsedSeconds;

  for (const flag of flags) {
    const posAttr = flag.mesh.geometry.attributes
      .position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const base = flag.basePositions;

    for (let i = 0; i < arr.length; i += 3) {
      const bx = base[i];
      const by = base[i + 1];
      const pinFactor = Math.max(0, Math.min(1, bx / 13.0));
      const windWave =
        Math.sin(bx * 0.58 - elapsedSeconds * 7.2 + flag.phaseOffset) *
          1.85 *
          pinFactor +
        Math.cos(by * 0.5 + elapsedSeconds * 4.8) * 0.45 * pinFactor;
      arr[i + 2] = base[i + 2] + windWave;
    }
    posAttr.needsUpdate = true;
  }
}

/**
 * 7. Stylized Athletic 3D Player Model with Sculpted Proportions,
 *    Printed Back Jersey Number Texture, Socks, Boots, Varied Skin/Hair, GK Gloves & Card Badge Support
 */
export function createPlayerRig3D(
  playerId: string,
  team: TeamId,
  role: PlayerRole,
  jerseyNumber: number,
  primaryColor: string,
  secondaryColor: string,
  softShadowTex: THREE.CanvasTexture,
  enableShadows: boolean,
  shortsColor = secondaryColor,
  pattern: JerseyPattern = 'solid',
  sunShadowTex?: THREE.CanvasTexture
): PlayerRig3D {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const skinTones = [0xf5cba7, 0xe0ac69, 0xc68642, 0x8d5524, 0xf1c27d];
  const hairColors = [0x0f172a, 0x291d12, 0x451a03, 0xb45309, 0x1e293b];
  const hashIdx =
    (playerId.charCodeAt(playerId.length - 1) + jerseyNumber * 3) %
    skinTones.length;

  const shadowGeo = new THREE.PlaneGeometry(26, 26);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: softShadowTex,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  const contactShadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadowMesh.position.y = 0.35;
  root.add(contactShadowMesh);

  // Angled Daylight Sun Cast Shadow Silhouette
  const sunShadowGeo = new THREE.PlaneGeometry(46, 20);
  sunShadowGeo.rotateX(-Math.PI / 2);
  const sunShadowMat = new THREE.MeshBasicMaterial({
    map: sunShadowTex ?? softShadowTex,
    transparent: true,
    opacity: enableShadows ? 0.24 : 0.56,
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

  const patternTex =
    pattern !== 'solid'
      ? createJerseyPatternTexture(pattern, primaryColor, secondaryColor)
      : null;
  const jerseyMat = new THREE.MeshStandardMaterial({
    color: patternTex ? '#ffffff' : primaryColor,
    map: patternTex,
    roughness: 0.56,
    metalness: 0.08,
  });
  const secondaryMat = new THREE.MeshStandardMaterial({
    color: secondaryColor,
    roughness: 0.72,
    metalness: 0.05,
  });
  const shortsMat = new THREE.MeshStandardMaterial({
    color: shortsColor,
    roughness: 0.72,
    metalness: 0.05,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: skinTones[hashIdx],
    roughness: 0.46,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: hairColors[(hashIdx + 1) % hairColors.length],
    roughness: 0.82,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: role === 'GK' ? 0xfbbf24 : team === 'home' ? 0x0f172a : 0x1e293b,
    roughness: 0.22,
    metalness: 0.42,
  });
  const bootAccentMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.3,
  });
  const gkGloveMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.42,
  });

  const makeLeg = (zOffset: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(0, 12.6, zOffset);

    const thigh = new THREE.Mesh(
      new THREE.CylinderGeometry(2.35, 2.05, 4.8, 10),
      skinMat
    );
    thigh.position.y = -2.4;
    thigh.castShadow = enableShadows;

    const sock = new THREE.Mesh(
      new THREE.CylinderGeometry(2.1, 1.75, 6.2, 10),
      jerseyMat
    );
    sock.position.y = -7.2;
    sock.castShadow = enableShadows;

    const sockCuff = new THREE.Mesh(
      new THREE.CylinderGeometry(2.16, 2.14, 1.1, 10),
      secondaryMat
    );
    sockCuff.position.y = -4.6;

    const boot = new THREE.Mesh(
      new THREE.BoxGeometry(6.0, 2.7, 3.5),
      bootMat
    );
    boot.position.set(1.15, -10.8, 0);
    boot.castShadow = enableShadows;

    const bootStripe = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 1.2, 3.65),
      bootAccentMat
    );
    bootStripe.position.set(0.8, -10.6, 0);

    pivot.add(thigh, sock, sockCuff, boot, bootStripe);
    return { pivot, sock };
  };

  const leftLeg = makeLeg(-3.4);
  const rightLeg = makeLeg(3.4);
  const leftLegPivot = leftLeg.pivot;
  const rightLegPivot = rightLeg.pivot;
  const leftSockMesh = leftLeg.sock;
  const rightSockMesh = rightLeg.sock;
  bodyGroup.add(leftLegPivot, rightLegPivot);

  const shortsMesh = new THREE.Mesh(
    new THREE.BoxGeometry(7.4, 5.4, 11.2),
    shortsMat
  );
  shortsMesh.position.set(0, 13.8, 0);
  shortsMesh.castShadow = enableShadows;
  bodyGroup.add(shortsMesh);

  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 21.8, 0);
  bodyGroup.add(torsoGroup);

  const torsoMesh = new THREE.Mesh(
    new THREE.BoxGeometry(8.2, 12.6, 12.8),
    jerseyMat
  );
  torsoMesh.castShadow = enableShadows;

  const stripeMesh = new THREE.Mesh(
    new THREE.BoxGeometry(8.45, 3.0, 13.05),
    secondaryMat
  );
  stripeMesh.position.set(0, 1.6, 0);

  const collarMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(2.8, 3.2, 1.6, 12),
    secondaryMat
  );
  collarMesh.position.set(0, 6.5, 0);

  const backNumTex = createJerseyBackNumberTexture(
    jerseyNumber,
    primaryColor,
    secondaryColor
  );
  const backNumberMat = new THREE.MeshStandardMaterial({
    map: backNumTex,
    roughness: 0.5,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const backNumberGeo = new THREE.PlaneGeometry(8.8, 9.6);
  backNumberGeo.rotateY(-Math.PI / 2);
  const backNumberMesh = new THREE.Mesh(backNumberGeo, backNumberMat);
  backNumberMesh.position.set(-4.16, 0.4, 0);

  torsoGroup.add(torsoMesh, stripeMesh, collarMesh, backNumberMesh);

  const makeArm = (zOffset: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(0, 26.5, zOffset);

    const sleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(2.15, 1.95, 4.8, 10),
      jerseyMat
    );
    sleeve.position.y = -2.1;
    sleeve.castShadow = enableShadows;

    const forearm = new THREE.Mesh(
      new THREE.CylinderGeometry(1.75, 1.5, 6.2, 10),
      skinMat
    );
    forearm.position.y = -6.4;

    const handMesh =
      role === 'GK'
        ? new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.6, 2.8), gkGloveMat)
        : new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 8), skinMat);
    handMesh.position.y = -9.8;

    pivot.add(sleeve, forearm, handMesh);
    return { pivot, sleeve };
  };

  const leftArm = makeArm(-7.7);
  const rightArm = makeArm(7.7);
  const leftArmPivot = leftArm.pivot;
  const rightArmPivot = rightArm.pivot;
  const leftSleeveMesh = leftArm.sleeve;
  const rightSleeveMesh = rightArm.sleeve;
  bodyGroup.add(leftArmPivot, rightArmPivot);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 32.5, 0);
  bodyGroup.add(headGroup);

  const neckMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(1.85, 2.1, 2.6, 10),
    skinMat
  );
  neckMesh.position.set(0, -3.2, 0);

  const headMesh = new THREE.Mesh(
    new THREE.SphereGeometry(4.55, 16, 14),
    skinMat
  );
  headMesh.castShadow = enableShadows;

  const hairMesh = new THREE.Mesh(
    new THREE.SphereGeometry(
      4.75,
      14,
      12,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.56
    ),
    hairMat
  );
  hairMesh.position.set(-0.25, 0.35, 0);
  hairMesh.rotation.z = 0.12;

  const noseMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 1.2, 1.1),
    skinMat
  );
  noseMesh.position.set(4.3, -0.2, 0);

  headGroup.add(neckMesh, headMesh, hairMesh, noseMesh);

  const numberSprite = createJerseyNumberSprite(jerseyNumber, 0, false);
  numberSprite.position.set(0, 42.5, 0);
  numberSprite.visible = false;
  root.add(numberSprite);

  return {
    root,
    bodyGroup,
    torsoGroup,
    torsoMesh,
    stripeMesh,
    collarMesh,
    backNumberMesh,
    shortsMesh,
    leftLegPivot,
    rightLegPivot,
    leftSockMesh,
    rightSockMesh,
    leftArmPivot,
    rightArmPivot,
    leftSleeveMesh,
    rightSleeveMesh,
    headGroup,
    numberSprite,
    contactShadowMesh,
    sunShadowMesh,
    role,
    lastPrimaryColor: primaryColor,
    lastSecondaryColor: secondaryColor,
    lastShortsColor: shortsColor,
    lastPattern: pattern,
    lastNumber: jerseyNumber,
    lastYellowCards: 0,
    lastRedCard: false,
    prevFacingX: 1,
    prevFacingZ: 0,
    turnLean: 0,
  };
}

/**
 * 8. Active On-Field 3D Referee Rig in Black & Neon-Yellow Official Kit with 3D Yellow/Red Card in Right Hand
 */
export function createRefereeRig3D(
  softShadowTex: THREE.CanvasTexture,
  enableShadows: boolean,
  sunShadowTex?: THREE.CanvasTexture
): RefereeRig3D {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const shadowGeo = new THREE.PlaneGeometry(25, 25);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: softShadowTex,
    transparent: true,
    opacity: 0.76,
    depthWrite: false,
  });
  const contactShadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadowMesh.position.y = 0.35;
  root.add(contactShadowMesh);

  const sunShadowGeo = new THREE.PlaneGeometry(45, 19);
  sunShadowGeo.rotateX(-Math.PI / 2);
  const sunShadowMat = new THREE.MeshBasicMaterial({
    map: sunShadowTex ?? softShadowTex,
    transparent: true,
    opacity: enableShadows ? 0.24 : 0.56,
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

  const refBlackMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.55,
    metalness: 0.12,
  });
  const refNeonMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xfacc15,
    emissiveIntensity: 0.16,
    roughness: 0.42,
    metalness: 0.06,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xe0ac69,
    roughness: 0.46,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.8,
  });

  const makeRefLeg = (zOffset: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(0, 12.6, zOffset);

    const thigh = new THREE.Mesh(
      new THREE.CylinderGeometry(2.25, 1.95, 4.8, 10),
      skinMat
    );
    thigh.position.y = -2.4;

    const sock = new THREE.Mesh(
      new THREE.CylinderGeometry(2.0, 1.7, 6.2, 10),
      refBlackMat
    );
    sock.position.y = -7.2;

    const cuff = new THREE.Mesh(
      new THREE.CylinderGeometry(2.08, 2.06, 1.1, 10),
      refNeonMat
    );
    cuff.position.y = -4.6;

    const boot = new THREE.Mesh(
      new THREE.BoxGeometry(5.8, 2.6, 3.4),
      refBlackMat
    );
    boot.position.set(1.1, -10.8, 0);

    pivot.add(thigh, sock, cuff, boot);
    return pivot;
  };

  const leftLegPivot = makeRefLeg(-3.3);
  const rightLegPivot = makeRefLeg(3.3);
  bodyGroup.add(leftLegPivot, rightLegPivot);

  const shortsMesh = new THREE.Mesh(
    new THREE.BoxGeometry(7.2, 5.2, 10.8),
    refBlackMat
  );
  shortsMesh.position.set(0, 13.8, 0);
  bodyGroup.add(shortsMesh);

  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 21.8, 0);
  bodyGroup.add(torsoGroup);

  const torsoMesh = new THREE.Mesh(
    new THREE.BoxGeometry(8.0, 12.4, 12.4),
    refNeonMat
  );
  torsoMesh.castShadow = enableShadows;

  const neonTrimMesh = new THREE.Mesh(
    new THREE.BoxGeometry(8.2, 2.2, 12.6),
    refBlackMat
  );
  neonTrimMesh.position.set(0, 3.2, 0);

  const pocketBadge = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 2.4, 2.2),
    refBlackMat
  );
  pocketBadge.position.set(4.1, 2.2, -2.6);

  torsoGroup.add(torsoMesh, neonTrimMesh, pocketBadge);

  const makeRefArm = (zOffset: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(0, 26.5, zOffset);

    const sleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(2.05, 1.85, 4.6, 10),
      refNeonMat
    );
    sleeve.position.y = -2.1;

    const cuff = new THREE.Mesh(
      new THREE.CylinderGeometry(1.9, 1.88, 0.9, 10),
      refBlackMat
    );
    cuff.position.y = -4.2;

    const forearm = new THREE.Mesh(
      new THREE.CylinderGeometry(1.65, 1.45, 6.0, 10),
      skinMat
    );
    forearm.position.y = -6.4;

    const hand = new THREE.Mesh(
      new THREE.SphereGeometry(1.55, 8, 8),
      skinMat
    );
    hand.position.y = -9.6;

    pivot.add(sleeve, cuff, forearm, hand);
    return pivot;
  };

  const leftArmPivot = makeRefArm(-7.4);
  const rightArmPivot = makeRefArm(7.4);
  bodyGroup.add(leftArmPivot, rightArmPivot);

  // 3D Yellow / Red Card Mesh mounted in the Referee's Right Hand
  const cardMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    side: THREE.DoubleSide,
  });
  const cardMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 6.4, 4.4),
    cardMat
  );
  cardMesh.position.set(0, -13.2, 0);
  cardMesh.visible = false;
  rightArmPivot.add(cardMesh);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 32.5, 0);
  bodyGroup.add(headGroup);

  const neckMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(1.8, 2.0, 2.5, 10),
    skinMat
  );
  neckMesh.position.set(0, -3.2, 0);

  const headMesh = new THREE.Mesh(
    new THREE.SphereGeometry(4.4, 16, 14),
    skinMat
  );
  headMesh.castShadow = enableShadows;

  const hairMesh = new THREE.Mesh(
    new THREE.SphereGeometry(
      4.6,
      14,
      12,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.54
    ),
    hairMat
  );
  hairMesh.position.set(-0.2, 0.35, 0);

  headGroup.add(neckMesh, headMesh, hairMesh);

  const whistleBadgeSprite = createRefereeLabelSprite();
  whistleBadgeSprite.position.set(0, 42.5, 0);
  whistleBadgeSprite.visible = false;
  root.add(whistleBadgeSprite);

  return {
    root,
    bodyGroup,
    torsoGroup,
    leftLegPivot,
    rightLegPivot,
    leftArmPivot,
    rightArmPivot,
    headGroup,
    cardMesh,
    cardMat,
    whistleBadgeSprite,
    contactShadowMesh,
    sunShadowMesh,
  };
}

function createRefereeLabelSprite(): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 72;
  c.height = 48;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.beginPath();
  ctx.roundRect(4, 6, 64, 34, 8);
  ctx.fill();
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.font = '800 19px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FACC15';
  ctx.fillText('REF', 36, 24);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(11, 7.5, 1);
  return sprite;
}

/**
 * Crisp Printed T-Shirt Jersey Number Decal Texture (256x256 high-contrast athletic numerals)
 */
export function createJerseyBackNumberTexture(
  num: number,
  _primaryHex: string,
  secondaryHex: string
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.clearRect(0, 0, 256, 256);

  // Subtle dark badge shield backing so the jersey number pops against any kit color
  ctx.fillStyle = 'rgba(4, 9, 20, 0.36)';
  ctx.beginPath();
  ctx.roundRect(24, 24, 208, 208, 36);
  ctx.fill();

  ctx.strokeStyle = secondaryHex;
  ctx.lineWidth = 6;
  ctx.stroke();

  // Ultra-bold athletic jersey numeral with thick dark outline & crisp white fill
  ctx.font = '900 168px "Barlow Condensed", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  ctx.lineWidth = 22;
  ctx.strokeStyle = '#030712';
  ctx.strokeText(String(num), 128, 136);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(String(num), 128, 136);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function paintJerseyNumberSpriteCanvas(
  c: HTMLCanvasElement,
  _num: number,
  yellowCards: number,
  redCard: boolean
): void {
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);

  // Only render a compact floating Yellow/Red card badge when booked (no floating black number boxes)
  if (redCard || yellowCards > 0) {
    ctx.fillStyle = redCard ? '#EF4444' : '#FACC15';
    ctx.beginPath();
    ctx.roundRect(c.width * 0.5 - 11, c.height * 0.5 - 15, 22, 30, 4);
    ctx.fill();
    ctx.strokeStyle = '#050811';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
}

function createJerseyNumberSprite(
  num: number,
  yellowCards: number,
  redCard: boolean
): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 68;
  c.height = 64;
  paintJerseyNumberSpriteCanvas(c, num, yellowCards, redCard);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(11.5, 10.5, 1);
  return sprite;
}

/**
 * 9. Working 3D Physical Stadium Jumbotron mounted high behind the North Grandstand
 *    (plus synchronized West & East end-stand LED scoreboards sharing the exact same live CanvasTexture)
 */
function buildStadiumJumbotron(
  scene: THREE.Scene,
  world: WorldState,
  maxAnisotropy: number
): StadiumJumbotronController {
  const group = new THREE.Group();
  group.name = 'StadiumJumbotronGroup';

  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 288;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;

  const screenMat = new THREE.MeshBasicMaterial({
    map: texture,
    toneMapped: false,
  });

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x0b1220,
    roughness: 0.42,
    metalness: 0.72,
  });
  const trussMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.46,
    metalness: 0.78,
  });
  const trimAccentMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
  });

  const buildJumbotronUnit = (
    width: number,
    height: number,
    depth: number,
    withPylons: boolean
  ): THREE.Group => {
    const unit = new THREE.Group();

    // Main heavy dark-carbon steel enclosure
    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(width + 18, height + 16, depth),
      frameMat
    );
    unit.add(housing);

    // Recessed perimeter steel bezel bars (top, bottom, left, right)
    const topBezel = new THREE.Mesh(
      new THREE.BoxGeometry(width + 22, 5.5, depth + 4),
      trussMat
    );
    topBezel.position.set(0, height * 0.5 + 8.5, 1);

    const botBezel = new THREE.Mesh(
      new THREE.BoxGeometry(width + 22, 5.5, depth + 4),
      trussMat
    );
    botBezel.position.set(0, -height * 0.5 - 8.5, 1);

    const topAccent = new THREE.Mesh(
      new THREE.BoxGeometry(width + 10, 2.2, 2.5),
      trimAccentMat
    );
    topAccent.position.set(0, height * 0.5 + 11.8, depth * 0.5 + 1.2);

    // Side structural fins
    const leftFin = new THREE.Mesh(
      new THREE.BoxGeometry(6, height + 20, depth + 4),
      trussMat
    );
    leftFin.position.set(-width * 0.5 - 9, 0, 1);

    const rightFin = new THREE.Mesh(
      new THREE.BoxGeometry(6, height + 20, depth + 4),
      trussMat
    );
    rightFin.position.set(width * 0.5 + 9, 0, 1);

    // Self-lit high-res physical LED screen face
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      screenMat
    );
    screen.position.set(0, 0, depth * 0.5 + 0.8);

    unit.add(topBezel, botBezel, topAccent, leftFin, rightFin, screen);

    if (withPylons) {
      // Twin structural steel gantry columns anchoring down into the grandstand concrete + top roof hangers
      for (const side of [-1, 1]) {
        const pylonX = side * (width * 0.36);
        const leg = new THREE.Mesh(
          new THREE.BoxGeometry(8, 86, 8),
          trussMat
        );
        leg.position.set(pylonX, -height * 0.5 - 44, -2);

        const hanger = new THREE.Mesh(
          new THREE.BoxGeometry(6, 76, 6),
          trussMat
        );
        hanger.position.set(pylonX, height * 0.5 + 42, -2);

        const brace = new THREE.Mesh(
          new THREE.BoxGeometry(5, 5, 34),
          trussMat
        );
        brace.position.set(pylonX, 0, -depth * 0.5 - 16);

        unit.add(leg, hanger, brace);
      }
    }

    return unit;
  };

  const centerX = (world.fieldLeft + world.fieldRight) * 0.5;
  const centerZ = (world.fieldTop + world.fieldBottom) * 0.5;

  // Primary Massive North Grandstand Jumbotron (high behind North Lower Tier, 100% framed in Broadcast 3D)
  const northJumbotron = buildJumbotronUnit(278, 68, 12, true);
  northJumbotron.position.set(centerX, 98, world.fieldTop - 206); // x=1200, y=98, z=-96
  northJumbotron.rotation.x = 0.08;
  group.add(northJumbotron);

  // Synchronized West & East End-Stand Jumbotrons (visible in Behind-the-Player & Replay views)
  const westJumbotron = buildJumbotronUnit(248, 66, 10, false);
  westJumbotron.position.set(world.fieldLeft - 248, 116, centerZ);
  westJumbotron.rotation.y = Math.PI * 0.5;
  westJumbotron.rotation.z = -0.07;
  group.add(westJumbotron);

  const eastJumbotron = buildJumbotronUnit(248, 66, 10, false);
  eastJumbotron.position.set(world.fieldRight + 248, 116, centerZ);
  eastJumbotron.rotation.y = -Math.PI * 0.5;
  eastJumbotron.rotation.z = 0.07;
  group.add(eastJumbotron);

  scene.add(group);

  const controller: StadiumJumbotronController = {
    group,
    canvas,
    texture,
    lastRenderKey: '',
  };
  updateStadiumJumbotron(controller, world);
  return controller;
}

function formatJumbotronClock(
  elapsedSeconds: number,
  matchDurationSeconds: number,
  half: 1 | 2
): string {
  const halfRealSeconds = Math.max(1, matchDurationSeconds / 2);
  const clamped = Math.max(0, Math.min(halfRealSeconds, elapsedSeconds));
  const halfMatchSeconds = Math.floor((clamped / halfRealSeconds) * (45 * 60));
  const totalMatchSeconds =
    half === 1 ? halfMatchSeconds : 45 * 60 + halfMatchSeconds;
  const mins = Math.floor(totalMatchSeconds / 60);
  const secs = totalMatchSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Redraws the live 3D Stadium Jumbotron CanvasTexture cleanly whenever score, club code,
 * match clock second, half, or animated event banner (GOAL!, VAR, CARD, PENALTY) updates.
 */
export function updateStadiumJumbotron(
  jumbotron: StadiumJumbotronController,
  world: WorldState
): void {
  const clockText = formatJumbotronClock(
    world.elapsedSeconds,
    world.matchDurationSeconds,
    world.half
  );

  const isGoalFlash =
    world.celebration.active ||
    world.goalReplay.active ||
    world.ledBannerMode === 'GOAL_HOME' ||
    world.ledBannerMode === 'GOAL_AWAY';
  const isVar = world.varCheck.active || world.ledBannerMode === 'VAR_CHECK';
  const isCard =
    world.cardCutscene.active ||
    world.ledBannerMode === 'YELLOW_CARD' ||
    world.ledBannerMode === 'RED_CARD';
  const isPenalty =
    world.matchPhase === 'PENALTY' || world.ledBannerMode === 'PENALTY';

  const pulseTick =
    isGoalFlash || isVar || isCard || isPenalty
      ? Math.floor(world.elapsedSeconds * 8)
      : 0;

  const renderKey = [
    world.homeKit.shortName,
    world.homeKit.primary,
    world.homeKit.secondary,
    world.awayKit.shortName,
    world.awayKit.primary,
    world.stats.homeScore,
    world.stats.awayScore,
    clockText,
    world.half,
    world.matchPhase,
    world.ledBannerMode,
    isGoalFlash ? 'G' : '',
    isVar ? (world.varCheck.decisionRevealed ? world.varCheck.decision : 'V') : '',
    isCard ? (world.cardCutscene.cardType || world.ledBannerMode) : '',
    pulseTick,
  ].join('|');

  if (jumbotron.lastRenderKey === renderKey) return;
  jumbotron.lastRenderKey = renderKey;

  const c = jumbotron.canvas;
  const ctx = c.getContext('2d');
  if (!ctx) return;

  const w = c.width;
  const h = c.height;

  // Base carbon LED matrix screen background
  ctx.fillStyle = '#050A14';
  ctx.fillRect(0, 0, w, h);

  if (isGoalFlash) {
    const scoringTeam = world.celebration.active
      ? world.celebration.scoringTeam
      : world.goalReplay.active
        ? world.goalReplay.scoringTeam
        : world.ledBannerMode === 'GOAL_AWAY'
          ? 'away'
          : 'home';
    const kit = scoringTeam === 'home' ? world.homeKit : world.awayKit;
    const scorerName = world.celebration.active
      ? world.celebration.scorerName
      : world.goalReplay.active
        ? world.goalReplay.scorerName
        : kit.name;
    const scorerNum = world.celebration.active
      ? world.celebration.scorerNumber
      : world.goalReplay.active
        ? world.goalReplay.scorerNumber
        : 9;
    const strobe = pulseTick % 2 === 0;

    // Animated stadium light sweep background in scoring team's primary color
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, strobe ? kit.primary : '#091121');
    grad.addColorStop(0.5, strobe ? '#0B1324' : kit.primary);
    grad.addColorStop(1, strobe ? kit.primary : '#091121');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Animated diagonal light beams
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    const offset = ((pulseTick * 58) % 240) - 120;
    for (let x = -240; x < w + 240; x += 180) {
      ctx.beginPath();
      ctx.moveTo(x + offset, h);
      ctx.lineTo(x + offset + 54, h);
      ctx.lineTo(x + offset + 150, 0);
      ctx.lineTo(x + offset + 96, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Inner dark contrast plate
    ctx.fillStyle = 'rgba(5, 10, 20, 0.78)';
    ctx.fillRect(24, 22, w - 48, h - 44);
    ctx.strokeStyle = strobe ? '#FACC15' : kit.primary;
    ctx.lineWidth = 8;
    ctx.strokeRect(24, 22, w - 48, h - 44);

    // Flashing giant "GOAL!" headline
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 124px "Barlow Condensed", "Arial Black", sans-serif';
    ctx.fillStyle = strobe ? '#FFFFFF' : '#FACC15';
    ctx.fillText('GOAL!', w * 0.5, 118);

    // Scorer & live scoreline ticker
    ctx.font = '800 38px "JetBrains Mono", monospace';
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText(
      `${kit.shortName}  #${scorerNum} ${scorerName.toUpperCase()}  ·  ${world.homeKit.shortName} ${world.stats.homeScore} - ${world.stats.awayScore} ${world.awayKit.shortName}`,
      w * 0.5,
      218
    );
  } else if (isVar) {
    const strobe = pulseTick % 2 === 0;
    ctx.fillStyle = strobe ? '#1E1036' : '#0B1224';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = world.varCheck.decisionRevealed ? '#10B981' : '#A855F7';
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, w - 28, h - 28);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 84px "Barlow Condensed", "Arial Black", sans-serif';
    ctx.fillStyle = '#F8FAFC';
    const varTitle = world.varCheck.decisionRevealed
      ? world.varCheck.decision === 'no_goal_offside'
        ? 'VAR: NO GOAL · OFFSIDE'
        : world.varCheck.decision === 'penalty_awarded'
          ? 'VAR: PENALTY AWARDED'
          : world.varCheck.decision === 'play_on'
            ? 'VAR: PLAY ON'
            : 'VAR: GOAL AWARDED'
      : 'VAR CHECK IN PROGRESS';
    ctx.fillText(varTitle, w * 0.5, 122);

    ctx.font = '700 34px "JetBrains Mono", monospace';
    ctx.fillStyle = '#38BDF8';
    ctx.fillText(
      `${world.homeKit.shortName} ${world.stats.homeScore} - ${world.stats.awayScore} ${world.awayKit.shortName}  ·  ${clockText}`,
      w * 0.5,
      216
    );
  } else if (isCard) {
    const isRed =
      world.cardCutscene.cardType === 'red' ||
      world.ledBannerMode === 'RED_CARD';
    const strobe = pulseTick % 2 === 0;
    ctx.fillStyle = isRed
      ? strobe
        ? '#7F1D1D'
        : '#450A0A'
      : strobe
        ? '#78350F'
        : '#451A03';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = isRed ? '#EF4444' : '#FACC15';
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, w - 28, h - 28);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 94px "Barlow Condensed", "Arial Black", sans-serif';
    ctx.fillStyle = isRed ? '#FCA5A5' : '#FEF08A';
    ctx.fillText(isRed ? 'RED CARD · SENT OFF' : 'YELLOW CARD', w * 0.5, 122);

    ctx.font = '700 34px "JetBrains Mono", monospace';
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(
      `${world.homeKit.shortName} ${world.stats.homeScore} - ${world.stats.awayScore} ${world.awayKit.shortName}  ·  ${clockText}`,
      w * 0.5,
      216
    );
  } else {
    // Standard Broadcast Live Stadium Scoreboard Layout
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#0D1729');
    bgGrad.addColorStop(1, '#050A14');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Top Stadium Header Strip
    ctx.fillStyle = '#0B1322';
    ctx.fillRect(0, 0, w, 58);
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(0, 56, w, 3);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '800 24px "JetBrains Mono", monospace';
    ctx.fillStyle = '#10B981';
    ctx.fillText('● LIVE', 34, 30);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#94A3B8';
    ctx.fillText('PITCH STRIKER ARENA', w * 0.5, 30);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#FACC15';
    const phaseLabel =
      world.matchPhase === 'HALF_TIME'
        ? 'HALF TIME'
        : world.matchPhase === 'FULL_TIME'
          ? 'FULL TIME'
          : isPenalty
            ? 'PENALTY'
            : world.half === 1
              ? '1ST HALF'
              : '2ND HALF';
    ctx.fillText(phaseLabel, w - 34, 30);

    // Home Club Wing (Left)
    ctx.fillStyle = world.homeKit.primary;
    ctx.fillRect(28, 80, 18, 174);
    ctx.fillStyle = world.homeKit.secondary;
    ctx.fillRect(46, 80, 7, 174);

    ctx.textAlign = 'left';
    ctx.font = '900 76px "Barlow Condensed", "Arial Black", sans-serif';
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(world.homeKit.shortName.toUpperCase(), 72, 168);

    // Home Score Digit Box
    ctx.fillStyle = '#0F1C33';
    ctx.fillRect(264, 84, 114, 164);
    ctx.strokeStyle = world.homeKit.primary;
    ctx.lineWidth = 4;
    ctx.strokeRect(264, 84, 114, 164);

    ctx.textAlign = 'center';
    ctx.font = '900 118px "JetBrains Mono", monospace';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(String(world.stats.homeScore), 321, 172);

    // Center Digital Match Clock Module
    ctx.fillStyle = '#070D19';
    ctx.fillRect(398, 84, 228, 164);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.strokeRect(398, 84, 228, 164);

    ctx.font = '800 68px "JetBrains Mono", monospace';
    ctx.fillStyle = '#FACC15';
    ctx.fillText(clockText, w * 0.5, 152);

    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(
      isPenalty ? 'PENALTY KICK' : 'MATCH CLOCK',
      w * 0.5,
      216
    );

    // Away Score Digit Box
    ctx.fillStyle = '#0F1C33';
    ctx.fillRect(646, 84, 114, 164);
    ctx.strokeStyle = world.awayKit.primary;
    ctx.lineWidth = 4;
    ctx.strokeRect(646, 84, 114, 164);

    ctx.textAlign = 'center';
    ctx.font = '900 118px "JetBrains Mono", monospace';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(String(world.stats.awayScore), 703, 172);

    // Away Club Wing (Right)
    ctx.textAlign = 'right';
    ctx.font = '900 76px "Barlow Condensed", "Arial Black", sans-serif';
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(world.awayKit.shortName.toUpperCase(), w - 72, 168);

    ctx.fillStyle = world.awayKit.secondary;
    ctx.fillRect(w - 53, 80, 7, 174);
    ctx.fillStyle = world.awayKit.primary;
    ctx.fillRect(w - 46, 80, 18, 174);
  }

  // Subtle physical LED scanline matrix texture so the Jumbotron reads as a real stadium display
  ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
  for (let y = 0; y < h; y += 6) {
    ctx.fillRect(0, y, w, 2);
  }

  jumbotron.texture.needsUpdate = true;
}

/**
 * 10. Crisp Angled Daylight Sun Ground Shadows for Left & Right 3D Goal Frames
 *     (casts parallel post + crossbar shadows along the North-East afternoon sun direction)
 */
function buildGoalDaylightSunShadows(
  fieldLeft: number,
  fieldRight: number,
  goalTop: number,
  goalBottom: number,
  goalHeight: number
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'GoalDaylightSunShadows';

  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x031107,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  // Sun cast displacement for goalHeight (60 units): cast along (+X, -Z) at ~31 deg
  const castDx = goalHeight * 1.05;
  const castDz = -goalHeight * 0.62;
  const postShadowLen = Math.hypot(castDx, castDz);
  const postShadowYaw = Math.atan2(-castDz, castDx);
  const goalWidth = goalBottom - goalTop;

  const addGoalFrameShadow = (goalX: number) => {
    // Top post shadow strip
    const postGeo = new THREE.PlaneGeometry(postShadowLen, 4.4);
    postGeo.rotateX(-Math.PI / 2);

    const topPostShadow = new THREE.Mesh(postGeo, shadowMat);
    topPostShadow.position.set(
      goalX + castDx * 0.5,
      0.32,
      goalTop + castDz * 0.5
    );
    topPostShadow.rotation.y = postShadowYaw;

    const botPostShadow = new THREE.Mesh(postGeo, shadowMat);
    botPostShadow.position.set(
      goalX + castDx * 0.5,
      0.32,
      goalBottom + castDz * 0.5
    );
    botPostShadow.rotation.y = postShadowYaw;

    // Crossbar shadow connecting the far tips of both post shadows
    const barGeo = new THREE.PlaneGeometry(4.6, goalWidth + 2);
    barGeo.rotateX(-Math.PI / 2);
    const barShadow = new THREE.Mesh(barGeo, shadowMat);
    barShadow.position.set(
      goalX + castDx,
      0.32,
      (goalTop + goalBottom) * 0.5 + castDz
    );

    group.add(topPostShadow, botPostShadow, barShadow);
  };

  addGoalFrameShadow(fieldLeft);
  addGoalFrameShadow(fieldRight);
  return group;
}

