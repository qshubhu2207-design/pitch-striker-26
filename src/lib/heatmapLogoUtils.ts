import {
  hslToRgb,
  parseHexColor,
  rgbToHex,
  rgbToHsl,
} from '../game/kitContrast';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Generates a 7-stop radiant heat ramp tailored to the active club kit primary color
 * for `@componentry/heatmap-logo` (coolest deep outer shadow -> incandescent white core).
 */
export function buildClubHeatmapColors(clubHex: string): string[] {
  const rgb = parseHexColor(clubHex);
  const { h, s, l } = rgbToHsl(rgb);
  const chroma =
    (Math.max(rgb.r, rgb.g, rgb.b) - Math.min(rgb.r, rgb.g, rgb.b)) / 255;

  // Low-chroma neutral / onyx / white kits get a crisp cool steel-ice heat ramp
  if (chroma < 0.14) {
    return [
      '#050b1a',
      '#111c33',
      '#243b61',
      '#4d73ad',
      '#8fb8f2',
      '#dbeafe',
      '#ffffff',
    ];
  }

  const baseSat = clamp(Math.max(s, 0.72), 0.72, 1);
  const baseLight = clamp(l, 0.34, 0.56);

  const stop = (hueOffset: number, sat: number, light: number) =>
    rgbToHex(
      hslToRgb({
        h: (h + hueOffset + 360) % 360,
        s: clamp(sat, 0, 1),
        l: clamp(light, 0, 1),
      })
    ).toLowerCase();

  return [
    stop(-14, baseSat * 0.78, 0.06),
    stop(-8, baseSat * 0.88, 0.16),
    stop(-3, baseSat * 0.96, baseLight * 0.72),
    stop(0, baseSat, baseLight),
    stop(6, Math.min(1, baseSat * 0.95), Math.min(0.76, baseLight + 0.22)),
    stop(10, Math.min(1, baseSat * 0.82), 0.89),
    '#ffffff',
  ];
}

/**
 * High-contrast black (#000000) silhouette SVG data URI of the Pitch Striker '26
 * Championship Shield Crest, optimized for `@paper-design/shaders-react`'s `toProcessedHeatmap`.
 * White interior cutouts carve the crown star, chevron wing, and classic football seams
 * so the heatmap shader illuminates every contour edge.
 */
export const PITCH_STRIKER_CREST_SILHOUETTE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">
  <path d="M60 8L104 22.5V58C104 85.2 85.4 103.8 60 112.5C34.6 103.8 16 85.2 16 58V22.5L60 8Z" fill="#000000"/>
  <path d="M60 14L98 26.5V57.5C98 81.2 81.8 97.6 60 105.5C38.2 97.6 22 81.2 22 57.5V26.5L60 14Z" fill="none" stroke="#FFFFFF" stroke-width="2.5"/>
  <polygon points="60,21 62.6,26.6 68.8,27.2 64.1,31.3 65.5,37.4 60,34.1 54.5,37.4 55.9,31.3 51.2,27.2 57.4,26.6" fill="#FFFFFF"/>
  <path d="M23 48L60 66L97 48V56L60 74L23 56Z" fill="#FFFFFF" opacity="0.92"/>
  <circle cx="60" cy="64" r="19" fill="#000000" stroke="#FFFFFF" stroke-width="3.2"/>
  <polygon points="60,53 69,59.5 65.5,70 54.5,70 51,59.5" fill="#FFFFFF"/>
  <path d="M60 53V45M69 59.5L77 55M65.5 70L71.5 77.5M54.5 70L48.5 77.5M51 59.5L43 55" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round"/>
</svg>`;

export const PITCH_STRIKER_CREST_DATA_URI = `data:image/svg+xml;utf8,${encodeURIComponent(
  PITCH_STRIKER_CREST_SILHOUETTE_SVG
)}`;
