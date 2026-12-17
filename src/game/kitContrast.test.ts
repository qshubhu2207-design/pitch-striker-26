import assert from 'node:assert/strict';
import test from 'node:test';
import {
  enhanceJerseyBroadcastColor,
  getHighContrastInk,
  getPerceptualColorDistance,
  getRelativeLuminance,
  parseHexColor,
  resolveHighContrastAccent,
  rgbToHsl,
} from './kitContrast';

test('enhanceJerseyBroadcastColor deepens and saturates chromatic kits against ACESFilmic washout', () => {
  const cobalt = enhanceJerseyBroadcastColor('#2E59D9', 'jersey');
  const crimson = enhanceJerseyBroadcastColor('#C8283B', 'jersey');
  const solar = enhanceJerseyBroadcastColor('#F4BE42', 'jersey');

  const rawCobaltHsl = rgbToHsl(parseHexColor('#2E59D9'));
  const enhCobaltHsl = rgbToHsl(parseHexColor(cobalt));
  assert.ok(
    enhCobaltHsl.s > rawCobaltHsl.s,
    `expected Cobalt saturation to increase (${rawCobaltHsl.s.toFixed(2)} -> ${enhCobaltHsl.s.toFixed(2)})`
  );
  assert.ok(
    enhCobaltHsl.l < rawCobaltHsl.l,
    `expected Cobalt lightness to deepen for floodlight headroom (${rawCobaltHsl.l.toFixed(2)} -> ${enhCobaltHsl.l.toFixed(2)})`
  );

  const rawCrimsonHsl = rgbToHsl(parseHexColor('#C8283B'));
  const enhCrimsonHsl = rgbToHsl(parseHexColor(crimson));
  assert.ok(enhCrimsonHsl.s > rawCrimsonHsl.s);
  assert.ok(enhCrimsonHsl.l < rawCrimsonHsl.l);

  const enhSolarHsl = rgbToHsl(parseHexColor(solar));
  assert.ok(enhSolarHsl.s >= 0.88, 'expected Solar Gold to remain electric gold');
  assert.ok(enhSolarHsl.l >= 0.42 && enhSolarHsl.l <= 0.58);
});

test('enhanceJerseyBroadcastColor keeps white kits clean and deepens onyx/navy kits cleanly', () => {
  const white = enhanceJerseyBroadcastColor('#F4FAF7', 'jersey');
  assert.ok(
    getRelativeLuminance(white) > 0.92,
    `expected white jersey to stay crisp bright white, got ${white}`
  );

  const onyx = enhanceJerseyBroadcastColor('#1F232C', 'jersey');
  assert.ok(
    getRelativeLuminance(onyx) < getRelativeLuminance('#1F232C'),
    `expected onyx jersey to deepen against floodlight grey-wash (${onyx})`
  );
  assert.ok(
    getRelativeLuminance(onyx) >= 0.03,
    'expected onyx jersey to remain non-black-crushed'
  );
});

test('enhanceJerseyBroadcastColor improves emerald kit separation from warm broadcast turf', () => {
  const warmTurf = '#1A6B1E';
  const rawEmerald = '#059669';
  const enhEmerald = enhanceJerseyBroadcastColor(rawEmerald, 'jersey');

  const rawHsl = rgbToHsl(parseHexColor(rawEmerald));
  const enhHsl = rgbToHsl(parseHexColor(enhEmerald));
  assert.ok(enhHsl.h > rawHsl.h, 'expected emerald to shift cooler toward crisp teal-emerald');
  assert.ok(
    getPerceptualColorDistance(enhEmerald, warmTurf) >
      getPerceptualColorDistance(rawEmerald, warmTurf),
    `expected strictly stronger separation from warm green grass (${rawEmerald} -> ${enhEmerald})`
  );
  assert.ok(enhHsl.s >= 0.88, 'expected emerald to stay intensely saturated');
});

test('resolveHighContrastAccent falls back to high-contrast ink when primary and secondary clash', () => {
  const sameColorFallback = resolveHighContrastAccent('#1D4ED8', '#2563EB');
  assert.ok(
    getPerceptualColorDistance(
      enhanceJerseyBroadcastColor('#1D4ED8', 'jersey'),
      sameColorFallback
    ) > 250
  );

  const distinctAccent = resolveHighContrastAccent('#F4FAF7', '#109868');
  assert.ok(
    getPerceptualColorDistance(
      enhanceJerseyBroadcastColor('#F4FAF7', 'jersey'),
      distinctAccent
    ) > 250
  );

  assert.equal(getHighContrastInk('#FFFFFF'), '#070B14');
  assert.equal(getHighContrastInk('#111827'), '#FFFFFF');
});
