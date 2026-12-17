import opentype, { type Font } from 'opentype.js';

export interface SignatureSegment {
  text: string;
  color?: string;
}

export interface SignatureGlyphPath {
  d: string;
  color?: string;
  isSpace: boolean;
}

export interface SignatureLayoutResult {
  glyphs: SignatureGlyphPath[];
  viewBox: string;
  width: number;
  height: number;
  minX: number;
  minY: number;
}

const fontPromiseCache = new Map<string, Promise<Font>>();

const DEFAULT_FONT_PATHS = [
  '/fonts/LastoriaBoldRegular.otf',
  '/LastoriaBoldRegular.otf',
  './LastoriaBoldRegular.otf',
];

/**
 * Loads and caches an OpenType font from local/public paths using fetch + opentype.parse.
 */
export async function loadSignatureFont(fontUrl?: string): Promise<Font> {
  const candidates = fontUrl ? [fontUrl] : DEFAULT_FONT_PATHS;
  const cacheKey = candidates.join('|');
  const existing = fontPromiseCache.get(cacheKey);
  if (existing) return existing;

  const promise = (async () => {
    let lastErr: unknown = null;
    for (const url of candidates) {
      try {
        const res = await fetch(url);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} fetching ${url}`);
        }
        const buf = await res.arrayBuffer();
        return opentype.parse(buf);
      } catch (err) {
        lastErr = err;
      }
    }
    fontPromiseCache.delete(cacheKey);
    throw lastErr instanceof Error
      ? lastErr
      : new Error('Signature font could not be loaded from any path');
  })();

  fontPromiseCache.set(cacheKey, promise);
  return promise;
}

/**
 * Pure helper (unit-testable in Node) that converts one or more text segments into
 * per-glyph SVG path data plus a tight bounding box that preserves full calligraphic ascenders/descenders.
 */
export function computeSignatureLayout(
  font: Font,
  segments: SignatureSegment[],
  fontSize = 32
): SignatureLayoutResult {
  const scale = fontSize / Math.max(1, font.unitsPerEm);
  const padX = fontSize * 0.14;
  const padY = fontSize * 0.12;
  const glyphs: SignatureGlyphPath[] = [];

  let cursorX = 0;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let prevGlyph: opentype.Glyph | null = null;

  for (const segment of segments) {
    for (const char of segment.text) {
      const glyph = font.charToGlyph(char);
      if (prevGlyph) {
        cursorX += font.getKerningValue(prevGlyph, glyph) * scale;
      }

      const path = glyph.getPath(cursorX, 0, fontSize);
      const d = path.toPathData(3);
      const isSpace = char.trim().length === 0 || path.commands.length === 0;

      if (!isSpace) {
        const bbox = path.getBoundingBox();
        if (Number.isFinite(bbox.x1) && Number.isFinite(bbox.x2)) {
          minX = Math.min(minX, bbox.x1);
          maxX = Math.max(maxX, bbox.x2);
        }
        if (Number.isFinite(bbox.y1) && Number.isFinite(bbox.y2)) {
          minY = Math.min(minY, bbox.y1);
          maxY = Math.max(maxY, bbox.y2);
        }
      }

      glyphs.push({
        d,
        color: segment.color,
        isSpace,
      });

      const advanceWidth = glyph.advanceWidth ?? font.unitsPerEm;
      cursorX += advanceWidth * scale;
      prevGlyph = glyph;
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    const fallbackW = Math.max(fontSize, cursorX) + padX * 2;
    const fallbackH = fontSize * 1.6;
    return {
      glyphs,
      minX: -padX,
      minY: -fontSize,
      width: fallbackW,
      height: fallbackH,
      viewBox: `${(-padX).toFixed(2)} ${(-fontSize).toFixed(2)} ${fallbackW.toFixed(2)} ${fallbackH.toFixed(2)}`,
    };
  }

  const boxMinX = minX - padX;
  const boxMinY = minY - padY;
  const width = Math.max(1, maxX - minX + padX * 2);
  const height = Math.max(1, maxY - minY + padY * 2);

  return {
    glyphs,
    minX: boxMinX,
    minY: boxMinY,
    width,
    height,
    viewBox: `${boxMinX.toFixed(2)} ${boxMinY.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)}`,
  };
}
