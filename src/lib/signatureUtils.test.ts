import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import opentype from 'opentype.js';
import { computeSignatureLayout } from './signatureUtils';

const FONT_PATH = path.resolve('public/fonts/LastoriaBoldRegular.otf');

function loadLocalFontForTest() {
  const buf = fs.readFileSync(FONT_PATH);
  return opentype.parse(
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  );
}

test('computeSignatureLayout generates tight SVG glyph paths for Pitch and Striker 26', () => {
  const font = loadLocalFontForTest();

  const pitchLayout = computeSignatureLayout(
    font,
    [{ text: 'Pitch', color: '#F8FAFC' }],
    40
  );
  assert.equal(pitchLayout.glyphs.length, 5);
  assert.ok(pitchLayout.width > 180 && pitchLayout.width < 320);
  assert.ok(pitchLayout.height > 110 && pitchLayout.height < 210);
  assert.ok(pitchLayout.glyphs.every((g) => !g.isSpace && g.d.length > 20));

  const strikerLayout = computeSignatureLayout(
    font,
    [
      { text: 'Striker ', color: '#F8FAFC' },
      { text: "'26", color: '#34D399' },
    ],
    40
  );
  assert.equal(strikerLayout.glyphs.length, 11);
  assert.equal(strikerLayout.glyphs[7].isSpace, true);
  assert.equal(strikerLayout.glyphs[8].color, '#34D399');
  assert.equal(strikerLayout.glyphs[10].color, '#34D399');
  assert.ok(strikerLayout.width > pitchLayout.width);
});
