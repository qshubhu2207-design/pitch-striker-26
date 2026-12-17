import {
  createInitialWorld,
  evaluateSlideTackleCollision,
  executePass,
  executeShot,
  findBestPassTarget,
  FIXED_DT,
  skipGoalReplay,
  startGoalReplay,
  stepWorld,
} from './physics';
import { InputState, WorldState } from './types';
import { selectFootballerAnimationState } from '../components/footballerModelLoader';

export interface PassingJudgeReport {
  scoreOutOf10: number;
  shortPassCompleted: boolean;
  mediumPassCompleted: boolean;
  longPassCompleted: boolean;
  heldKeyReceptionCompleted: boolean;
  laneAvoidanceSelectedOpenMate: boolean;
  throughBallCompleted: boolean;
  mediumArrivalSpeed: number;
  longArrivalSpeed: number;
  breakdown: Record<string, number>;
  verdict: string;
}

export interface PostEventMovementJudgeReport {
  scoreOutOf10: number;
  airplaneCornerReversals: number;
  maxCelebrationOutOfBounds: number;
  minCelebrationHuddleSep: number;
  celebrationBallSettledY: number;
  celebrationRefSettledSpeed: number;
  runningTeammateUsesLocomotionClip: boolean;
  postReplayCameraResetDist: number;
  foulTacklerStateCleared: boolean;
  foulVictimOffenderSep: number;
  cardRefSettledCleanly: boolean;
  setPieceStatesClean: boolean;
  breakdown: Record<string, number>;
  verdict: string;
}

export interface CompetitivenessJudgeReport {
  scoreOutOf10: number;
  awayProPassCompletionPct: number;
  awayProPassesAttempted: number;
  awayProShots: number;
  awayProTacklesAndSteals: number;
  awayProStoppedStraightDribble: boolean;
  proAwayPossessionPct: number;
  gkSavedCentralShot: boolean;
  clubThreatScore: number;
  proThreatScore: number;
  championThreatScore: number;
  difficultyMonotonic: boolean;
  breakdown: Record<string, number>;
  verdict: string;
}

export interface GameplayQualityJudgeSummary {
  overallScoreOutOf10: number;
  passing: PassingJudgeReport;
  postEventMovement: PostEventMovementJudgeReport;
  competitiveness: CompetitivenessJudgeReport;
}

function emptyInput(): InputState {
  return {
    held: new Set<string>(),
    justPressed: new Set<string>(),
    justReleased: new Set<string>(),
    mouseX: 0,
    mouseY: 0,
    mouseWorldX: 1200,
    mouseWorldZ: 720,
    mouseDown: false,
    mouseJustPressed: false,
    mouseJustReleased: false,
    useMouseAim: false,
  };
}

function clearAwayOutfield(world: WorldState): void {
  for (const p of world.players) {
    if (p.team === 'away' && p.role !== 'GK') {
      p.x = 2120;
      p.z = 1220;
      p.vx = 0;
      p.vz = 0;
    }
  }
}

function runGroundPassTrial(
  distance: number,
  holdDirectionDuringFlight: boolean
): { completed: boolean; arrivalSpeed: number; travelTime: number } {
  const world = createInitialWorld();
  world.kickoffGraceTimer = 0;
  clearAwayOutfield(world);

  // Move non-participating home players out of the corridor
  for (const p of world.players) {
    if (p.team === 'home' && p.id !== 'home-mid' && p.id !== 'home-str') {
      p.x = 400;
      p.z = 260;
      p.vx = 0;
      p.vz = 0;
    }
  }

  const passer = world.players.find((p) => p.id === 'home-mid')!;
  const receiver = world.players.find((p) => p.id === 'home-str')!;
  passer.x = 700;
  passer.z = 720;
  passer.vx = 0;
  passer.vz = 0;
  passer.facingX = 1;
  passer.facingZ = 0;

  receiver.x = 700 + distance;
  receiver.z = 720;
  receiver.vx = 0;
  receiver.vz = 0;
  receiver.facingX = 1;
  receiver.facingZ = 0;

  world.ball.x = passer.x + 14;
  world.ball.y = 0;
  world.ball.z = passer.z;
  world.ball.ownerId = passer.id;
  world.activePlayerId = passer.id;

  const target = executePass(world, passer, 1, 0, false);
  let arrivalSpeed = 0;
  let completed = false;
  let travelTime = 0;

  for (let i = 0; i < 150; i++) {
    const inp = emptyInput();
    if (holdDirectionDuringFlight) {
      inp.held.add('KeyD');
    }
    const prevSpeed = Math.hypot(world.ball.vx, world.ball.vz);
    stepWorld(world, inp, FIXED_DT);
    travelTime += FIXED_DT;
    if (world.ball.ownerId === (target?.id ?? receiver.id)) {
      completed = true;
      arrivalSpeed = prevSpeed;
      break;
    }
    if (world.ball.ownerId !== null && world.ball.ownerId !== passer.id) {
      break;
    }
  }

  return {
    completed,
    arrivalSpeed: Math.round(arrivalSpeed),
    travelTime: Number(travelTime.toFixed(2)),
  };
}

export function evaluatePassingQualityJudge(): PassingJudgeReport {
  const shortT = runGroundPassTrial(220, false);
  const medT = runGroundPassTrial(460, false);
  const longT = runGroundPassTrial(680, false);
  const heldKeyT = runGroundPassTrial(420, true);

  // Lane-avoidance test: two teammates forward at symmetric angles (±22 deg), one blocked by defender
  const laneWorld = createInitialWorld();
  laneWorld.kickoffGraceTimer = 0;
  for (const p of laneWorld.players) {
    if (p.id !== 'home-mid' && p.id !== 'home-str' && p.id !== 'home-wng' && p.id !== 'away-def') {
      p.x = p.team === 'home' ? 280 : 2150;
      p.z = 1220;
    }
  }
  const carrier = laneWorld.players.find((p) => p.id === 'home-mid')!;
  const blockedMate = laneWorld.players.find((p) => p.id === 'home-str')!;
  const openMate = laneWorld.players.find((p) => p.id === 'home-wng')!;
  const blocker = laneWorld.players.find((p) => p.id === 'away-def')!;

  carrier.x = 900;
  carrier.z = 720;
  blockedMate.x = 1280;
  blockedMate.z = 600;
  openMate.x = 1280;
  openMate.z = 840;
  // Place defender directly in the passing lane between carrier and blockedMate
  blocker.x = 1090;
  blocker.z = 660;

  const picked = findBestPassTarget(laneWorld, carrier, 1, 0);
  const laneAvoidanceSelectedOpenMate = picked?.id === openMate.id;

  // Lofted through-ball test
  const tbWorld = createInitialWorld();
  tbWorld.kickoffGraceTimer = 0;
  clearAwayOutfield(tbWorld);
  for (const p of tbWorld.players) {
    if (p.team === 'home' && p.id !== 'home-mid' && p.id !== 'home-str') {
      p.x = 400;
      p.z = 260;
    }
  }
  const tbPasser = tbWorld.players.find((p) => p.id === 'home-mid')!;
  const tbRunner = tbWorld.players.find((p) => p.id === 'home-str')!;
  tbPasser.x = 880;
  tbPasser.z = 720;
  tbRunner.x = 1220;
  tbRunner.z = 700;
  tbRunner.vx = 185;
  tbRunner.vz = 0;
  tbWorld.ball.x = tbPasser.x + 14;
  tbWorld.ball.z = tbPasser.z;
  tbWorld.ball.ownerId = tbPasser.id;
  tbWorld.activePlayerId = tbPasser.id;

  const tbTarget = executePass(tbWorld, tbPasser, 1, 0, true);
  let throughBallCompleted = false;
  for (let i = 0; i < 180; i++) {
    stepWorld(tbWorld, emptyInput(), FIXED_DT);
    if (tbWorld.ball.ownerId === (tbTarget?.id ?? tbRunner.id)) {
      throughBallCompleted = true;
      break;
    }
  }

  const breakdown = {
    shortPass: shortT.completed ? 1.5 : 0,
    mediumPass:
      medT.completed && medT.arrivalSpeed >= 130 && medT.arrivalSpeed <= 390
        ? 2.0
        : medT.completed
          ? 1.2
          : 0,
    longPass:
      longT.completed && longT.arrivalSpeed >= 110
        ? 2.0
        : longT.completed
          ? 1.2
          : 0,
    heldKeyReception: heldKeyT.completed ? 1.5 : 0,
    laneAvoidance: laneAvoidanceSelectedOpenMate ? 1.5 : 0,
    throughBall: throughBallCompleted ? 1.5 : 0,
  };

  const scoreOutOf10 = Number(
    Object.values(breakdown)
      .reduce((a, b) => a + b, 0)
      .toFixed(2)
  );

  return {
    scoreOutOf10,
    shortPassCompleted: shortT.completed,
    mediumPassCompleted: medT.completed,
    longPassCompleted: longT.completed,
    heldKeyReceptionCompleted: heldKeyT.completed,
    laneAvoidanceSelectedOpenMate,
    throughBallCompleted,
    mediumArrivalSpeed: medT.arrivalSpeed,
    longArrivalSpeed: longT.arrivalSpeed,
    breakdown,
    verdict:
      scoreOutOf10 >= 9.5
        ? 'EXCELLENT — crisp, friction-compensated passing with smart lane avoidance and reliable reception'
        : 'NEEDS TUNING',
  };
}

export function evaluatePostEventMovementJudge(): PostEventMovementJudgeReport {
  // 1. Test Goal Celebration across all 3 styles (knee_slide, airplane, fist_pump)
  let airplaneCornerReversals = 0;
  let maxCelebrationOutOfBounds = 0;
  let minCelebrationHuddleSep = Infinity;
  let celebrationBallSettledY = 0;
  let celebrationRefSettledSpeed = 0;
  let runningTeammateUsesLocomotionClip = true;
  let postReplayCameraResetDist = 0;

  for (let goalIdx = 0; goalIdx < 3; goalIdx++) {
    const w = createInitialWorld();
    // Pre-seed score so goalIdx=0 -> knee_slide, goalIdx=1 -> airplane, goalIdx=2 -> fist_pump
    w.stats.homeScore = goalIdx;
    const scorer = w.players.find((p) => p.id === 'home-str')!;
    scorer.x = w.fieldRight - 110;
    scorer.z = 260; // near top-right corner to stress corner arrival & bounds clamping!
    scorer.facingX = 1;
    scorer.facingZ = -0.3;
    w.referee.vx = 175;
    w.referee.vz = 60;

    // Score a high-elevation goal (ball.y = 48) to test net ball settling
    w.ball.ownerId = null;
    w.ball.lastTouchTeam = 'home';
    w.ball.lastTouchPlayerId = scorer.id;
    w.ball.lastTouchPlayerName = scorer.name;
    w.ball.x = w.fieldRight + 10;
    w.ball.y = 48;
    w.ball.z = 720;
    w.ball.vx = 640;
    w.ball.vy = 20;
    w.ball.vz = 0;

    // Record a few replay frames first
    stepWorld(w, emptyInput(), FIXED_DT);
    let prevFacingX = scorer.facingX;
    let prevFacingZ = scorer.facingZ;

    for (let step = 0; step < 175; step++) {
      stepWorld(w, emptyInput(), FIXED_DT);
      if (!w.celebration.active) break;

      if (w.celebration.style === 'celebrate_airplane') {
        const dot = prevFacingX * scorer.facingX + prevFacingZ * scorer.facingZ;
        if (dot < -0.5) {
          airplaneCornerReversals += 1;
        }
        prevFacingX = scorer.facingX;
        prevFacingZ = scorer.facingZ;
      }

      for (const p of w.players) {
        if (p.sentOff) continue;
        const oobX = Math.max(0, w.fieldLeft - p.x, p.x - w.fieldRight);
        const oobZ = Math.max(0, w.fieldTop - p.z, p.z - w.fieldBottom);
        maxCelebrationOutOfBounds = Math.max(
          maxCelebrationOutOfBounds,
          oobX,
          oobZ
        );

        // Verify running huddle teammates do not play stationary Celebrate clip
        const spd = Math.hypot(p.vx, p.vz);
        if (
          p.team === 'home' &&
          p.id !== scorer.id &&
          spd > 95
        ) {
          const anim = selectFootballerAnimationState({
            speed: spd,
            isSprinting: spd > 165,
            tackleState: p.tackleState,
            kickSwingTimer: p.kickSwingTimer,
            isCelebrating: false,
            emotionState: p.emotionState,
            role: p.role,
          });
          if (anim.clip === 'Celebrate') {
            runningTeammateUsesLocomotionClip = false;
          }
        }
      }

      if (step === 150) {
        celebrationBallSettledY = Math.max(celebrationBallSettledY, w.ball.y);
        celebrationRefSettledSpeed = Math.max(
          celebrationRefSettledSpeed,
          Math.hypot(w.referee.vx, w.referee.vz)
        );
        // Check inter-player separation in huddle
        const scoringOutfield = w.players.filter(
          (p) => p.team === 'home' && !p.sentOff && p.role !== 'GK'
        );
        for (let i = 0; i < scoringOutfield.length; i++) {
          for (let j = i + 1; j < scoringOutfield.length; j++) {
            const d = Math.hypot(
              scoringOutfield[i].x - scoringOutfield[j].x,
              scoringOutfield[i].z - scoringOutfield[j].z
            );
            if (d < minCelebrationHuddleSep) minCelebrationHuddleSep = d;
          }
        }
      }
    }

    if (goalIdx === 0) {
      // Seed replay buffer and test replay -> kickoff camera reset
      w.replayBuffer = [];
      for (let r = 0; r < 10; r++) {
        w.replayBuffer.push({
          ballX: w.fieldRight,
          ballY: 20,
          ballZ: 720,
          ballVx: 300,
          ballVy: 0,
          ballVz: 0,
          ballRollX: 0,
          ballRollZ: 0,
          ballOwnerId: null,
          netRippleLeft: 0,
          netRippleRight: 1,
          netImpactLeftY: 24,
          netImpactLeftZ: 720,
          netImpactRightY: 24,
          netImpactRightZ: 720,
          players: w.players.map((p) => ({
            id: p.id,
            x: p.x,
            y: p.y,
            z: p.z,
            vx: p.vx,
            vz: p.vz,
            facingX: p.facingX,
            facingZ: p.facingZ,
            gaitPhase: p.gaitPhase,
            kickSwingTimer: p.kickSwingTimer,
            tackleState: p.tackleState,
            emotionState: p.emotionState,
            telegraphType: p.telegraphType,
            telegraphTargetZ: p.telegraphTargetZ,
          })),
          refX: w.referee.x,
          refY: w.referee.y,
          refZ: w.referee.z,
          refFacingX: w.referee.facingX,
          refFacingZ: w.referee.facingZ,
          refGaitPhase: w.referee.gaitPhase,
        });
      }
      w.cameraX = w.fieldRight - 80;
      w.cameraZ = 280;
      startGoalReplay(w, 'touchline');
      skipGoalReplay(w);
      postReplayCameraResetDist = Math.hypot(
        w.cameraX - 1200,
        w.cameraZ - 720
      );
    }
  }

  // 2. Test Foul -> Yellow Card Cutscene -> Free Kick Set Piece
  const fw = createInitialWorld();
  const defender = fw.players.find((p) => p.id === 'home-def')!;
  const victim = fw.players.find((p) => p.id === 'away-mid')!;
  victim.x = 1220;
  victim.z = 720;
  victim.facingX = -1;
  victim.facingZ = 0;
  defender.x = 1234;
  defender.z = 720;
  defender.tackleState = 'active';
  defender.tackleDirX = -1;
  defender.tackleDirZ = 0;
  defender.tackleResolved = false;
  fw.ball.x = 1188;
  fw.ball.z = 720;
  fw.ball.ownerId = victim.id;

  evaluateSlideTackleCollision(fw, defender);
  const tacklerStateAfterFoul: string = defender.tackleState;
  const foulTacklerStateCleared =
    tacklerStateAfterFoul === 'none' &&
    fw.players.every((p) => p.tackleState === 'none');
  const foulVictimOffenderSep = Math.hypot(
    defender.x - victim.x,
    defender.z - victim.z
  );

  // Step through 2.4s of card cutscene and verify referee settles cleanly near offender
  for (let i = 0; i < 142; i++) {
    stepWorld(fw, emptyInput(), FIXED_DT);
  }
  const refSpeedAtCardEnd = Math.hypot(fw.referee.vx, fw.referee.vz);
  const refDistToOffender = Math.hypot(
    fw.referee.x - defender.x,
    fw.referee.z - defender.z
  );
  const cardRefSettledCleanly =
    refSpeedAtCardEnd < 25 && refDistToOffender <= 70;

  // Finish card cutscene into setPiece and verify clean state
  for (let i = 0; i < 20; i++) {
    stepWorld(fw, emptyInput(), FIXED_DT);
  }
  const setPieceStatesClean =
    fw.setPiece.active &&
    fw.players.every(
      (p) =>
        p.tackleState === 'none' &&
        p.kickSwingTimer === 0 &&
        p.vx === 0 &&
        p.vz === 0
    );

  const breakdown = {
    zeroCornerOscillation: airplaneCornerReversals === 0 ? 1.5 : 0,
    celebrationBounds: maxCelebrationOutOfBounds === 0 ? 1.0 : 0,
    huddleSeparation: minCelebrationHuddleSep >= 24 ? 1.5 : minCelebrationHuddleSep >= 18 ? 0.8 : 0,
    ballAndRefSettled:
      celebrationBallSettledY <= 0.5 && celebrationRefSettledSpeed < 8 ? 1.2 : 0,
    noIceSkatingCelebrate: runningTeammateUsesLocomotionClip ? 1.0 : 0,
    postReplayCameraReset: postReplayCameraResetDist < 1 ? 1.0 : 0,
    foulTacklerCleared: foulTacklerStateCleared ? 1.0 : 0,
    foulSeparation: foulVictimOffenderSep >= 28 ? 0.8 : 0,
    cardRefSmoothArrival: cardRefSettledCleanly ? 0.5 : 0,
    setPieceClean: setPieceStatesClean ? 0.5 : 0,
  };

  const scoreOutOf10 = Number(
    Object.values(breakdown)
      .reduce((a, b) => a + b, 0)
      .toFixed(2)
  );

  return {
    scoreOutOf10,
    airplaneCornerReversals,
    maxCelebrationOutOfBounds: Number(maxCelebrationOutOfBounds.toFixed(2)),
    minCelebrationHuddleSep: Number(minCelebrationHuddleSep.toFixed(1)),
    celebrationBallSettledY: Number(celebrationBallSettledY.toFixed(2)),
    celebrationRefSettledSpeed: Number(celebrationRefSettledSpeed.toFixed(2)),
    runningTeammateUsesLocomotionClip,
    postReplayCameraResetDist: Number(postReplayCameraResetDist.toFixed(2)),
    foulTacklerStateCleared,
    foulVictimOffenderSep: Number(foulVictimOffenderSep.toFixed(1)),
    cardRefSettledCleanly,
    setPieceStatesClean,
    breakdown,
    verdict:
      scoreOutOf10 >= 9.5
        ? 'EXCELLENT — zero goal/replay/foul movement glitches, grounded poses, smooth transitions'
        : 'NEEDS TUNING',
  };
}

/**
 * Deterministic seeded PRNG override helper for reproducible match competitiveness simulations
 */
function withSeededRandom<T>(seed: number, fn: () => T): T {
  const origRandom = Math.random;
  let state = seed >>> 0;
  Math.random = () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
  try {
    return fn();
  } finally {
    Math.random = origRandom;
  }
}

/**
 * Simulates a 60-second competitive match slice where the human side is played by a simple
 * active player bot (dribble toward goal, pass when pressed, shoot near box) against the AI difficulty tier.
 */
function simulateCompetitiveMatchSlice(
  difficulty: 'club' | 'pro' | 'champion',
  durationSeconds: number,
  seed: number
): {
  awayPassesAttempted: number;
  awayPassesCompleted: number;
  awayShots: number;
  awayShotsOnTarget: number;
  awayTacklesWon: number;
  awayScore: number;
  homeScore: number;
  awayPossessionPct: number;
  threatScore: number;
} {
  return withSeededRandom(seed, () => {
    const world = createInitialWorld({ difficulty });
    world.kickoffGraceTimer = 0;
    const totalSteps = Math.round(durationSeconds / FIXED_DT);

    for (let step = 0; step < totalSteps; step++) {
      const inp = emptyInput();
      // Skip celebrations/replays quickly so full match slice measures live play
      if (world.celebration.active && world.celebration.timer < 2.4) {
        inp.justPressed.add('Space');
      } else if (world.goalReplay.active) {
        inp.justPressed.add('Space');
      } else if (world.setPiece.active && world.setPiece.team === 'home') {
        inp.justPressed.add('KeyJ');
      } else if (world.matchPhase === 'LIVE_PLAY') {
        const active = world.players.find((p) => p.id === world.activePlayerId);
        if (active) {
          const ownsBall = world.ball.ownerId === active.id;
          if (ownsBall) {
            const distGoal = Math.hypot(world.fieldRight - active.x, 720 - active.z);
            inp.held.add('KeyD');
            if (active.z < 640) inp.held.add('KeyS');
            if (active.z > 800) inp.held.add('KeyW');
            if (active.stamina > 35) inp.held.add('ShiftLeft');

            const nearestAway = world.players
              .filter((o) => o.team === 'away' && !o.sentOff)
              .reduce(
                (minD, o) =>
                  Math.min(minD, Math.hypot(o.x - active.x, o.z - active.z)),
                Infinity
              );
            if (distGoal < 460 && step % 15 === 0) {
              inp.justPressed.add('KeyK');
              inp.justReleased.add('KeyK');
            } else if (nearestAway < 110 && step % 20 === 0) {
              inp.justPressed.add('KeyJ');
            }
          } else {
            // Switch to closest defender like a real player when far from the ball, then close down carrier
            const dx = world.ball.x - active.x;
            const dz = world.ball.z - active.z;
            const distBall = Math.hypot(dx, dz);
            if (distBall > 240 && step % 20 === 0) {
              inp.justPressed.add('KeyQ');
            }
            if (dx > 18) inp.held.add('KeyD');
            if (dx < -18) inp.held.add('KeyA');
            if (dz > 18) inp.held.add('KeyS');
            if (dz < -18) inp.held.add('KeyW');
            if (distBall > 75 && active.stamina > 30) {
              inp.held.add('ShiftLeft');
            }
          }
        }
      }

      stepWorld(world, inp, FIXED_DT);
      if (world.matchPhase === 'HALF_TIME' || world.matchPhase === 'FULL_TIME') {
        break;
      }
    }

    const totalPoss = Math.max(
      1,
      world.stats.homePossessionFrames + world.stats.awayPossessionFrames
    );
    const awayPossessionPct = Math.round(
      (world.stats.awayPossessionFrames / totalPoss) * 100
    );
    const threatScore = Number(
      (
        world.stats.awayScore * 4 +
        world.stats.awayShotsOnTarget * 1.6 +
        world.stats.awayShots * 0.8 +
        world.stats.awayTacklesWon * 1.1 +
        world.stats.awayPassesCompleted * 0.35 +
        awayPossessionPct * 0.12
      ).toFixed(2)
    );

    return {
      awayPassesAttempted: world.stats.awayPassesAttempted,
      awayPassesCompleted: world.stats.awayPassesCompleted,
      awayShots: world.stats.awayShots,
      awayShotsOnTarget: world.stats.awayShotsOnTarget,
      awayTacklesWon: world.stats.awayTacklesWon,
      awayScore: world.stats.awayScore,
      homeScore: world.stats.homeScore,
      awayPossessionPct,
      threatScore,
    };
  });
}

export function evaluateCompetitivenessJudge(): CompetitivenessJudgeReport {
  // 1. Test straight-line dribble defense: can a human sprint straight down the middle uncontested on 'pro'?
  const awayProStoppedStraightDribble = withSeededRandom(101, () => {
    const w = createInitialWorld({ difficulty: 'pro' });
    w.kickoffGraceTimer = 0;
    let homeDispossessed = false;
    for (let i = 0; i < 600; i++) {
      const inp = emptyInput();
      inp.held.add('KeyD');
      inp.held.add('ShiftLeft');
      stepWorld(w, inp, FIXED_DT);
      if (
        w.stats.awayTacklesWon > 0 ||
        (w.ball.ownerId && w.ball.ownerId.startsWith('away'))
      ) {
        homeDispossessed = true;
        break;
      }
      if (w.stats.homeScore > 0) break;
    }
    return homeDispossessed;
  });

  // 2. Test GK shot-stopping on a central mid-range strike (pro)
  const gkSavedCentralShot = withSeededRandom(202, () => {
    const w = createInitialWorld({ difficulty: 'pro' });
    w.kickoffGraceTimer = 0;
    for (const p of w.players) {
      if (p.team === 'away' && p.role !== 'GK') {
        p.z = 240;
      }
    }
    const shooter = w.players.find((p) => p.id === 'home-str')!;
    const gk = w.players.find((p) => p.id === 'away-gk')!;
    shooter.x = 1860;
    shooter.z = 720;
    gk.x = w.fieldRight - 42;
    gk.z = 720;
    w.ball.x = shooter.x + 14;
    w.ball.z = 720;
    w.ball.ownerId = shooter.id;

    let saved = false;
    // Shoot moderately charged central strike
    executeShot(w, shooter, 1, 0.04, 0.42, {
      onSave: () => {
        saved = true;
      },
    });
    for (let i = 0; i < 90; i++) {
      stepWorld(w, emptyInput(), FIXED_DT, {
        onSave: () => {
          saved = true;
        },
      });
      if (w.ball.ownerId === gk.id) {
        saved = true;
        break;
      }
      if (w.stats.homeScore > 0) break;
    }
    return saved;
  });

  // 3. Simulate competitive 75-second matches across club, pro, and champion (averaging 2 seeds for stability)
  const clubA = simulateCompetitiveMatchSlice('club', 75, 11);
  const clubB = simulateCompetitiveMatchSlice('club', 75, 29);
  const proA = simulateCompetitiveMatchSlice('pro', 75, 11);
  const proB = simulateCompetitiveMatchSlice('pro', 75, 29);
  const champA = simulateCompetitiveMatchSlice('champion', 75, 11);
  const champB = simulateCompetitiveMatchSlice('champion', 75, 29);

  const clubThreatScore = Number(
    ((clubA.threatScore + clubB.threatScore) * 0.5).toFixed(2)
  );
  const proThreatScore = Number(
    ((proA.threatScore + proB.threatScore) * 0.5).toFixed(2)
  );
  const championThreatScore = Number(
    ((champA.threatScore + champB.threatScore) * 0.5).toFixed(2)
  );

  const awayProPassesAttempted = proA.awayPassesAttempted + proB.awayPassesAttempted;
  const awayProPassesCompleted = proA.awayPassesCompleted + proB.awayPassesCompleted;
  const awayProPassCompletionPct =
    awayProPassesAttempted > 0
      ? Math.round((awayProPassesCompleted / awayProPassesAttempted) * 100)
      : 0;
  const awayProShots = proA.awayShots + proB.awayShots;
  const awayProTacklesAndSteals = proA.awayTacklesWon + proB.awayTacklesWon;
  const proAwayPossessionPct = Math.round(
    (proA.awayPossessionPct + proB.awayPossessionPct) * 0.5
  );
  const difficultyMonotonic =
    clubThreatScore < proThreatScore && proThreatScore <= championThreatScore + 0.5;

  const breakdown = {
    stopsStraightDribble: awayProStoppedStraightDribble ? 1.8 : 0,
    aiPassVolumeAndAccuracy:
      awayProPassesAttempted >= 10 && awayProPassCompletionPct >= 52
        ? 1.8
        : awayProPassesAttempted >= 6 && awayProPassCompletionPct >= 40
          ? 1.1
          : 0.4,
    aiAttackingShots:
      awayProShots >= 4 ? 1.8 : awayProShots >= 2 ? 1.1 : 0.3,
    aiTacklesAndPressing:
      awayProTacklesAndSteals >= 6
        ? 1.4
        : awayProTacklesAndSteals >= 3
          ? 0.9
          : 0.2,
    balancedPossession:
      proAwayPossessionPct >= 34 && proAwayPossessionPct <= 68
        ? 1.2
        : proAwayPossessionPct >= 25
          ? 0.7
          : 0.2,
    gkShotStopping: gkSavedCentralShot ? 1.0 : 0,
    difficultyScaling:
      clubThreatScore < proThreatScore && proThreatScore < championThreatScore
        ? 1.0
        : difficultyMonotonic
          ? 0.7
          : 0.2,
  };

  const scoreOutOf10 = Number(
    Object.values(breakdown)
      .reduce((a, b) => a + b, 0)
      .toFixed(2)
  );

  return {
    scoreOutOf10,
    awayProPassCompletionPct,
    awayProPassesAttempted,
    awayProShots,
    awayProTacklesAndSteals,
    awayProStoppedStraightDribble,
    proAwayPossessionPct,
    gkSavedCentralShot,
    clubThreatScore,
    proThreatScore,
    championThreatScore,
    difficultyMonotonic,
    breakdown,
    verdict:
      scoreOutOf10 >= 9.5
        ? 'EXCELLENT — competitive AI pressing, incisive passing & shooting, strong GK saves, clear difficulty curve'
        : 'NEEDS TUNING',
  };
}

export function evaluateGameplayQualityJudge(): GameplayQualityJudgeSummary {
  const passing = evaluatePassingQualityJudge();
  const postEventMovement = evaluatePostEventMovementJudge();
  const competitiveness = evaluateCompetitivenessJudge();
  const overallScoreOutOf10 = Number(
    (
      (passing.scoreOutOf10 +
        postEventMovement.scoreOutOf10 +
        competitiveness.scoreOutOf10) /
      3
    ).toFixed(2)
  );
  return {
    overallScoreOutOf10,
    passing,
    postEventMovement,
    competitiveness,
  };
}
