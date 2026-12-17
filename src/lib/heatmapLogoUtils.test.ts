import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildClubHeatmapColors,
  PITCH_STRIKER_CREST_DATA_URI,
  PITCH_STRIKER_CREST_SILHOUETTE_SVG,
} from './heatmapLogoUtils';
import { getRelativeLuminance } from '../game/kitContrast';

test('buildClubHeatmapColors returns a 7-stop monotonic luminance heat ramp ending in white', () => {
  const stops = buildClubHeatmapColors('#059669');
  assert.equal(stops.length, 7);
  assert.equal(stops[6], '#ffffff');

  for (let i = 1; i < stops.length; i++) {
    const prevLum = getRelativeLuminance(stops[i - 1]);
    const currLum = getRelativeLuminance(stops[i]);
    assert.ok(
      currLum >= prevLum,
      `expected stop ${i} (${stops[i]}) luminance ${currLum.toFixed(3)} >= stop ${i - 1} (${stops[i - 1]}) ${prevLum.toFixed(3)}`
    );
  }
});

test('buildClubHeatmapColors provides crisp cool steel-ice ramp for low-chroma dark/white kits', () => {
  const onyxStops = buildClubHeatmapColors('#111827');
  assert.equal(onyxStops.length, 7);
  assert.equal(onyxStops[6], '#ffffff');
  assert.ok(getRelativeLuminance(onyxStops[4]) > 0.4);
});

test('PITCH_STRIKER_CREST_DATA_URI encodes a solid black silhouette SVG for toProcessedHeatmap', () => {
  assert.ok(PITCH_STRIKER_CREST_DATA_URI.startsWith('data:image/svg+xml;utf8,'));
  assert.ok(PITCH_STRIKER_CREST_SILHOUETTE_SVG.includes('fill="#000000"'));
  assert.ok(PITCH_STRIKER_CREST_SILHOUETTE_SVG.includes('viewBox="0 0 120 120"'));
});
