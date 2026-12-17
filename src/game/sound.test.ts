import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  computeSeamlessLoopPlan,
  evaluateSeamlessLoopQuality,
  LOCKER_ROOM_INTRO_START_SEC,
  LOCKER_ROOM_LOOP_END_SEC,
  LOCKER_ROOM_LOOP_START_SEC,
} from './audioLoopSeamless';
import {
  computeAudioLoopWindow,
  LOCKER_ROOM_AUDIO_SRC,
  LOCKER_ROOM_BGM_VOLUME,
  soundEngine,
} from './sound';

function decodeStereoPcmWindow(
  mp3Path: string,
  offsetSec: number,
  durationSec: number,
  sampleRate = 44100
): Float32Array[] {
  const buf = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-ss',
      String(offsetSec),
      '-t',
      String(durationSec),
      '-i',
      mp3Path,
      '-ac',
      '2',
      '-ar',
      String(sampleRate),
      '-f',
      'f32le',
      'pipe:1',
    ],
    { maxBuffer: 100 * 1024 * 1024 }
  );
  const interleaved = new Float32Array(
    buf.buffer,
    buf.byteOffset,
    buf.byteLength / 4
  );
  const frames = Math.floor(interleaved.length / 2);
  const chL = new Float32Array(frames);
  const chR = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    chL[i] = interleaved[i * 2];
    chR[i] = interleaved[i * 2 + 1];
  }
  return [chL, chR];
}

test('Locker Room audio configuration enters at 0:48 and loops across complete beat-locked A+B musical phrase', () => {
  assert.equal(
    LOCKER_ROOM_AUDIO_SRC,
    '/assets/aistudio/vidssave.com_Godzilla-0.0_Godzilla_Suite_128KBPS_4519b2d8.mp3'
  );
  assert.equal(LOCKER_ROOM_INTRO_START_SEC, 48.0);
  assert.ok(
    LOCKER_ROOM_LOOP_START_SEC >= 48.0 && LOCKER_ROOM_LOOP_START_SEC <= 50.0
  );
  assert.ok(
    LOCKER_ROOM_LOOP_END_SEC - LOCKER_ROOM_LOOP_START_SEC >= 14.0 &&
      LOCKER_ROOM_LOOP_END_SEC - LOCKER_ROOM_LOOP_START_SEC <= 15.0,
    'Loop cycle should span one complete musical phrase (~14.46s) rather than cutting mid-bar'
  );
  assert.ok(
    LOCKER_ROOM_BGM_VOLUME > 0.15 && LOCKER_ROOM_BGM_VOLUME <= 0.35,
    'Background locker room volume should be comfortably balanced'
  );
});

test('computeSeamlessLoopPlan and computeAudioLoopWindow preserve valid bounds and safely clamp short tracks', () => {
  const full = computeSeamlessLoopPlan(125.4);
  assert.equal(full.introStartSec, LOCKER_ROOM_INTRO_START_SEC);
  assert.equal(full.loopStartSec, LOCKER_ROOM_LOOP_START_SEC);
  assert.equal(full.loopEndSec, LOCKER_ROOM_LOOP_END_SEC);

  const shortWin = computeAudioLoopWindow(55, 48, 60);
  assert.equal(shortWin.loopStart, 48);
  assert.ok(shortWin.loopEnd <= 55);

  const invalid = computeSeamlessLoopPlan(0);
  assert.equal(invalid.introStartSec, LOCKER_ROOM_INTRO_START_SEC);
});

test('Seamless Loop Continuity Judge scores >= 9.5/10 on real stereo Godzilla Suite MP3 and holds across decoder offsets', () => {
  const sr = 44100;
  const rawOffset = 46.0;
  const channels = decodeStereoPcmWindow(
    'public/assets/aistudio/vidssave.com_Godzilla-0.0_Godzilla_Suite_128KBPS_4519b2d8.mp3',
    rawOffset,
    20.0,
    sr
  );

  // Compare old naive 48s -> 60s 25ms-cut baseline vs new beat-locked seamless loop
  const baseline = evaluateSeamlessLoopQuality(
    channels,
    sr,
    {
      introStartSec: 48.0 - rawOffset,
      loopStartSec: 48.0 - rawOffset,
      loopEndSec: 60.0 - rawOffset,
      xfadeSec: 0.025,
    },
    true
  );

  const seamless = evaluateSeamlessLoopQuality(channels, sr, {
    introStartSec: LOCKER_ROOM_INTRO_START_SEC - rawOffset,
    loopStartSec: LOCKER_ROOM_LOOP_START_SEC - rawOffset,
    loopEndSec: LOCKER_ROOM_LOOP_END_SEC - rawOffset,
  });

  assert.ok(
    seamless.scoreOutOf10 >= 9.5,
    `Expected seamless loop judge >= 9.5/10, got ${seamless.scoreOutOf10.toFixed(2)}/10 (dip=${seamless.maxChannelDipPct.toFixed(2)}%, r=${seamless.stereoCorrelation.toFixed(3)}, rhythm=${seamless.rhythmEnvelopeCorr.toFixed(4)}, chroma=${seamless.avgChromaSimilarity.toFixed(4)})`
  );
  assert.ok(
    seamless.scoreOutOf10 - baseline.scoreOutOf10 >= 3.0,
    `Expected >= +3.0 improvement over naive 48-60s cut (baseline=${baseline.scoreOutOf10.toFixed(2)}, seamless=${seamless.scoreOutOf10.toFixed(2)})`
  );
  assert.ok(
    seamless.maxChannelDipPct < 3.0,
    `Expected <3% loudness dip across crossfade, got ${seamless.maxChannelDipPct.toFixed(2)}%`
  );
  assert.ok(
    seamless.stereoCorrelation >= 0.4,
    `Expected constructive stereo phase lock >= 0.40, got ${seamless.stereoCorrelation.toFixed(3)}`
  );

  // Also verify robustness under simulated +/-26.1ms browser MP3 encoder priming offsets
  for (const offsetSec of [0.0261, -0.0261]) {
    const shifted = evaluateSeamlessLoopQuality(channels, sr, {
      introStartSec: LOCKER_ROOM_INTRO_START_SEC + offsetSec - rawOffset,
      loopStartSec: LOCKER_ROOM_LOOP_START_SEC + offsetSec - rawOffset,
      loopEndSec: LOCKER_ROOM_LOOP_END_SEC + offsetSec - rawOffset,
    });
    assert.ok(
      shifted.scoreOutOf10 >= 9.4,
      `Expected >= 9.4/10 under ${(offsetSec * 1000).toFixed(1)}ms decoder offset, got ${shifted.scoreOutOf10.toFixed(2)}/10`
    );
  }
});

test('soundEngine tracks Locker Room soundtrack active/stopped and mute state cleanly', () => {
  soundEngine.stopLockerRoomMusic();
  soundEngine.setMuted(false);

  assert.equal(soundEngine.getLockerRoomMusicState().active, false);

  soundEngine.startLockerRoomMusic();
  const activeState = soundEngine.getLockerRoomMusicState();
  assert.equal(activeState.active, true);
  assert.equal(activeState.introStart, LOCKER_ROOM_INTRO_START_SEC);
  assert.equal(activeState.loopStart, LOCKER_ROOM_LOOP_START_SEC);
  assert.equal(activeState.loopEnd, LOCKER_ROOM_LOOP_END_SEC);
  assert.equal(activeState.volume, LOCKER_ROOM_BGM_VOLUME);
  assert.equal(activeState.muted, false);

  soundEngine.setMuted(true);
  assert.equal(soundEngine.getLockerRoomMusicState().muted, true);
  assert.equal(soundEngine.getLockerRoomMusicState().playing, false);

  soundEngine.setMuted(false);
  soundEngine.stopLockerRoomMusic();
  const stoppedState = soundEngine.getLockerRoomMusicState();
  assert.equal(stoppedState.active, false);
  assert.equal(stoppedState.playing, false);
});
