/**
 * Pure, framework-agnostic broadcast jersey color contrast utilities.
 *
 * Calibrates football kit colors for high-irradiance stadium lighting
 * (floodlights / afternoon sun) under ACESFilmic tone mapping so jerseys,
 * patterns, trim, shorts, and socks stay deep, saturated, and unmistakably
 * distinct both against the green broadcast turf and against the opposing team.
 */

export type KitColorSlot = 'jersey' | 'pattern' | 'trim' | 'shorts' | 'socks';

interface RgbColor {
  r: number; // 0..255
  g: number; // 0..255
  b: number; // 0..255
}

interface HslColor {
  h: number; // 0..360
  s: number; // 0..1
  l: number; // 0..1
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function parseHexColor(hex: string): RgbColor {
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

export function rgbToHex({ r, g, b }: RgbColor): string {
  const toByte = (v: number) =>
    clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`.toUpperCase();
}

export function rgbToHsl({ r, g, b }: RgbColor): HslColor {
  const rf = clamp(r / 255, 0, 1);
  const gf = clamp(g / 255, 0, 1);
  const bf = clamp(b / 255, 0, 1);

  const max = Math.max(rf, gf, bf);
  const min = Math.min(rf, gf, bf);
  const l = (max + min) * 0.5;
  const d = max - min;

  if (d < 1e-5) {
    return { h: 0, s: 0, l };
  }

  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rf) {
    h = (gf - bf) / d + (gf < bf ? 6 : 0);
  } else if (max === gf) {
    h = (bf - rf) / d + 2;
  } else {
    h = (rf - gf) / d + 4;
  }
  return { h: (h * 60 + 360) % 360, s, l };
}

export function hslToRgb({ h, s, l }: HslColor): RgbColor {
  const hn = ((h % 360) + 360) % 360;
  const sn = clamp(s, 0, 1);
  const ln = clamp(l, 0, 1);

  if (sn < 1e-5) {
    const v = Math.round(ln * 255);
    return { r: v, g: v, b: v };
  }

  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  const hk = hn / 360;

  const hue2rgb = (tRaw: number): number => {
    let t = tRaw;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };

  return {
    r: Math.round(hue2rgb(hk + 1 / 3) * 255),
    g: Math.round(hue2rgb(hk) * 255),
    b: Math.round(hue2rgb(hk - 1 / 3) * 255),
  };
}

export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = parseHexColor(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/**
 * Redmean perceptual RGB distance between two hex colors (0 .. ~765).
 */
export function getPerceptualColorDistance(hexA: string, hexB: string): number {
  const a = parseHexColor(hexA);
  const b = parseHexColor(hexB);
  const rMean = (a.r + b.r) * 0.5;
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(
    (2 + rMean / 256) * dr * dr +
      4 * dg * dg +
      (2 + (255 - rMean) / 256) * db * db
  );
}

/**
 * Enhances a kit color for high-contrast 3D broadcast readability under
 * bright stadium floodlights and ACESFilmic tone mapping:
 * - Preserves crisp bright whites cleanly without muddy greying.
 * - Deepens dark/onyx/navy fabrics so they stay razor-sharp dark ink instead of washed-out slate.
 * - Boosts chromatic saturation and pulls midtone luminance into the vivid ACESFilmic sweet spot
 *   so team colors pop intensely against the lush green grass turf.
 */
export function enhanceJerseyBroadcastColor(
  hex: string,
  slot: KitColorSlot = 'jersey'
): string {
  const rgb = parseHexColor(hex);
  const { h, s, l } = rgbToHsl(rgb);
  const chroma =
    (Math.max(rgb.r, rgb.g, rgb.b) - Math.min(rgb.r, rgb.g, rgb.b)) / 255;

  // 1. Crisp athletic white / near-white kits & trim (use RGB chroma since HSL saturation inflates near l = 1)
  if ((l >= 0.84 && chroma < 0.14) || l >= 0.92) {
    const targetL = slot === 'shorts' ? 0.94 : 0.98;
    return rgbToHex(hslToRgb({ h, s: Math.min(s, 0.08), l: targetL }));
  }

  // 2. Deep dark / obsidian / onyx / navy fabrics — prevent floodlight grey-wash
  if (l <= 0.22) {
    const darkenedL = clamp(l * 0.64, 0.035, 0.14);
    const boostedS = chroma > 0.04 ? clamp(s * 1.24 + 0.06, 0, 1) : s;
    return rgbToHex(hslToRgb({ h, s: boostedS, l: darkenedL }));
  }

  // 3. Neutral mid-greys / silver trims — push slightly darker & crisper
  if (chroma < 0.1) {
    const adjustedL = l > 0.55 ? clamp(l * 0.94, 0.52, 0.88) : clamp(l * 0.78, 0.16, 0.48);
    return rgbToHex(hslToRgb({ h, s, l: adjustedL }));
  }

  // 4. Saturated chromatic team colors (Cobalt, Crimson, Emerald, Solar Gold, GK Neon)
  const isWarmYellowGold = h >= 36 && h <= 66;
  const isPitchGreenFamily = h >= 112 && h <= 168;

  let nextH = h;
  let nextS = clamp(s * 1.28 + 0.12, 0, 1);
  let nextL = l;

  if (isWarmYellowGold) {
    // Keep gold/yellow electric and bright (avoid muddy olive) while maximizing saturation
    nextS = clamp(s * 1.26 + 0.14, 0.88, 1);
    nextL = clamp(l * 0.9, 0.43, 0.56);
  } else if (isPitchGreenFamily) {
    // Shift green kits toward rich, vivid teal-emerald (cooler hue than warm grass, deep enough to resist floodlight washout)
    nextH = Math.max((h + 14) % 360, 168);
    nextS = clamp(s * 1.32 + 0.16, 0.92, 1);
    nextL = clamp(l * 0.94, 0.24, 0.34);
  } else {
    // Blues, reds, purples, oranges, pinks — pull into rich, deep broadcast sweet spot
    const darkenFactor = slot === 'shorts' ? 0.72 : 0.76;
    nextL = clamp(l * darkenFactor, 0.18, 0.48);
  }

  return rgbToHex(hslToRgb({ h: nextH, s: nextS, l: nextL }));
}

/**
 * Picks a high-contrast ink (light or dark) against the given background color.
 */
export function getHighContrastInk(
  backgroundHex: string,
  lightInk = '#FFFFFF',
  darkInk = '#070B14'
): string {
  return getRelativeLuminance(backgroundHex) > 0.54 ? darkInk : lightInk;
}

/**
 * Ensures jersey pattern/trim accents maintain unmistakable separation from the primary fabric.
 */
export function resolveHighContrastAccent(
  primaryHex: string,
  secondaryHex: string
): string {
  const enhancedPrimary = enhanceJerseyBroadcastColor(primaryHex, 'jersey');
  const enhancedSecondary = enhanceJerseyBroadcastColor(secondaryHex, 'pattern');
  if (getPerceptualColorDistance(enhancedPrimary, enhancedSecondary) < 110) {
    return getHighContrastInk(enhancedPrimary, '#F8FAFC', '#090E1A');
  }
  return enhancedSecondary;
}
