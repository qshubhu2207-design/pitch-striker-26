import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceFramePacer,
  captureWorldSnapshot,
  computeSyncedAnimationDt,
  conditionFrameDt,
  createFramePacerState,
  createWorldInterpolationBuffer,
  evaluateFramePacingQuality,
  interpolateBallPose,
  interpolateCameraAnchor,
  interpolatePoseXZ,
  resetFramePacerState,
  TELEPORT_SNAP_DIST,
} from './framePacer';
import { createInitialWorld, FIXED_DT } from './physics';

test('Legacy un-interpolated loop reproduces 0-2-0-2 lurches and scores poorly on the Frame Pacing Judge', () => {
  const legacyReport = evaluateFramePacingQuality('legacy_uninterpolated');
  console.log(
    '[FramePacingJudge] LEGACY BASELINE:',
    legacyReport.totalScore,
    '/ 10',
    legacyReport.breakdown,
    'Defects:',
    legacyReport.defects
  );
  assert.ok(
    legacyReport.totalScore < 7.0,
    `Expected legacy un-interpolated loop to fail judge (<7.0), got ${legacyReport.totalScore}`
  );
  assert.ok(
    legacyReport.defects.length >= 2,
    'Legacy loop should surface clear 0-2-0-2 lurch & drift defects'
  );
});

test('New FramePacer + sub-frame interpolation achieves >= 9.6/10 across all refresh rates, jitter, and frame drops', () => {
  const report = evaluateFramePacingQuality('paced_interpolated');
  console.log(
    '[FramePacingJudge] PACED + INTERPOLATED:',
    report.totalScore,
    '/ 10',
    report.breakdown,
    'Defects:',
    report.defects
  );
  for (const sc of report.scenarios) {
    console.log(
      `  [${sc.name}] pace=${sc.avgPaceRatio.toFixed(4)}x p95Err=${(sc.p95VelocityError * 100).toFixed(2)}% lurch=${(sc.lurchFrameFraction * 100).toFixed(2)}% range=[${sc.minVelocityRatio.toFixed(2)}x..${sc.maxVelocityRatio.toFixed(2)}x] maxSub=${sc.maxSubstepsInFrame} animDrift=${(sc.animPhysicsDriftRatio * 100).toFixed(2)}%`
    );
  }
  assert.ok(
    report.totalScore >= 9.6,
    `Expected paced+interpolated score >= 9.6/10, got ${report.totalScore} (${report.defects.join('; ')})`
  );
  assert.equal(report.passed, true);
  assert.equal(report.defects.length, 0);
});

test('conditionFrameDt snaps ultra-close v-sync jitter (±0.22ms), preserves genuine variance for interpolation, and guards hitches', () => {
  assert.equal(conditionFrameDt(1 / 60 - 0.00015).dt, 1 / 60);
  assert.equal(conditionFrameDt(1 / 60 + 0.00018).dt, 1 / 60);
  assert.equal(conditionFrameDt(1 / 120 - 0.00012).dt, 1 / 120);
  assert.equal(conditionFrameDt(1 / 144 + 0.0001).dt, 1 / 144);

  // Genuine frame timing variance (e.g. 15.2ms) should NOT be distorted by aggressive snapping
  assert.ok(Math.abs(conditionFrameDt(0.0152).dt - 0.0152) < 1e-6);

  // Monotonic cliff-free check across 85ms..115ms (must NOT snap down to 16.67ms at 96ms!)
  const dt85 = conditionFrameDt(0.085);
  const dt96 = conditionFrameDt(0.096);
  const dt115 = conditionFrameDt(0.115);
  assert.equal(dt85.wasHitch, false);
  assert.equal(dt96.wasHitch, false);
  assert.equal(dt115.wasHitch, false);
  assert.equal(dt85.dt, 0.05);
  assert.equal(dt96.dt, 0.05);
  assert.equal(dt115.dt, 0.05);

  const hitch = conditionFrameDt(0.45);
  assert.equal(hitch.wasHitch, true);
  assert.equal(hitch.dt, FIXED_DT);
});

test('advanceFramePacer never bursts 2X after a 350ms tab stall and resets cleanly', () => {
  const state = createFramePacerState();
  for (let i = 0; i < 10; i++) {
    advanceFramePacer(state, 1 / 60);
  }
  const hitchPlan = advanceFramePacer(state, 0.35);
  assert.equal(hitchPlan.wasHitch, true);
  assert.equal(hitchPlan.substepsToRun, 1);
  assert.equal(hitchPlan.visualSimDt, FIXED_DT);

  const nextPlan = advanceFramePacer(state, 1 / 60);
  assert.equal(nextPlan.wasHitch, false);
  assert.equal(nextPlan.substepsToRun, 1);

  resetFramePacerState(state);
  assert.equal(state.initialized, false);
  assert.equal(state.accumulator, 0);
});

test('WorldInterpolationBuffer interpolates ball, players, and camera anchor smoothly and snaps teleports cleanly', () => {
  const world = createInitialWorld();
  const buf = createWorldInterpolationBuffer();
  world.ball.x = 1200;
  world.ball.y = 0;
  world.ball.z = 720;
  world.cameraX = 1180;
  world.cameraZ = 700;
  captureWorldSnapshot(buf, world);

  // Small normal movement -> exact midpoint at alpha = 0.5
  const outBall = { x: 0, y: 0, z: 0, rollX: 0, rollZ: 0 };
  interpolateBallPose(buf.ball, 1210, 4, 726, 0.4, -0.2, 0.5, buf.valid, outBall);
  assert.ok(Math.abs(outBall.x - 1205) < 1e-6);
  assert.ok(Math.abs(outBall.y - 2) < 1e-6);
  assert.ok(Math.abs(outBall.z - 723) < 1e-6);

  // Camera anchor interpolation -> coherent midpoint at alpha = 0.5
  const outCam = { x: 0, z: 0 };
  interpolateCameraAnchor(buf, 1200, 720, 0.5, buf.valid, outCam);
  assert.ok(Math.abs(outCam.x - 1190) < 1e-6);
  assert.ok(Math.abs(outCam.z - 710) < 1e-6);

  // Large kickoff teleport (> TELEPORT_SNAP_DIST) -> snaps cleanly without rubber-banding
  interpolateBallPose(
    buf.ball,
    1200 + TELEPORT_SNAP_DIST + 50,
    0,
    720,
    0,
    0,
    0.25,
    buf.valid,
    outBall
  );
  assert.equal(outBall.x, 1200 + TELEPORT_SNAP_DIST + 50);

  // Player pose interpolation
  const p = world.players[0];
  const prevP = buf.players.get(p.id);
  const outP = { x: 0, y: 0, z: 0 };
  interpolatePoseXZ(prevP, p.x + 8, p.y, p.z - 4, 0.25, outP);
  assert.ok(Math.abs(outP.x - (p.x + 2)) < 1e-6);
  assert.ok(Math.abs(outP.z - (p.z - 1)) < 1e-6);
});

test('computeSyncedAnimationDt applies gentle 0.35x hitstop punch without freezing all players and scales cleanly during 0.5x goal replay', () => {
  const world = createInitialWorld();
  assert.equal(computeSyncedAnimationDt(FIXED_DT, world), FIXED_DT);

  world.hitstopTimer = 0.05;
  assert.ok(
    Math.abs(computeSyncedAnimationDt(FIXED_DT, world) - FIXED_DT * 0.35) < 1e-6
  );

  world.hitstopTimer = 0;
  world.goalReplay.active = true;
  world.goalReplay.playbackRate = 0.5;
  assert.ok(Math.abs(computeSyncedAnimationDt(FIXED_DT, world) - FIXED_DT * 0.5) < 1e-6);
});
