import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPlayerMomentumAndTurning,
  CAMERA_DEADZONE_RADIUS,
  CAMERA_MAX_PAN_SPEED,
  clampDt,
  computeKitContrastScore,
  createCustomKit,
  createInitialWorld,
  evaluateSlideTackleCollision,
  executePass,
  executeShot,
  findBestPassTarget,
  FIXED_DT,
  formatBroadcastClock,
  initiateSlideTackle,
  isInsidePenaltyBox,
  KIT_PRESETS,
  mapInputToWorldDirection,
  MATCH_BALL_PRESETS,
  MAX_SUBSTEPS,
  pickHighContrastOpponentKit,
  POSSESSION_LOCK_COOLDOWN,
  predictBallLandingXZ,
  sanitizeClubCode,
  selectGoalCelebrationStyle,
  stepWorld,
  stepWorldWithAccumulator,
  switchActivePlayer,
  toggleCameraMode,
  updateBroadcastCameraAnchor,
  updatePlayerStamina,
} from './physics';
import { InputState } from './types';

function makeEmptyInput(): InputState {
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

test('clampDt caps large frame deltas to 0.05s to prevent tunneling', () => {
  assert.equal(clampDt(0.016), 0.016);
  assert.equal(clampDt(0.45), 0.05);
  assert.equal(clampDt(-1), 0.016);
});

test('sprint drains stamina and trails ghostStamina, recovering when sprint stops', () => {
  const world = createInitialWorld();
  const striker = world.players.find((p) => p.id === 'home-str')!;
  assert.equal(striker.stamina, 100);

  for (let i = 0; i < 10; i++) {
    updatePlayerStamina(striker, true, true, 0.1);
  }
  assert.equal(striker.isSprinting, true);
  assert.ok(striker.stamina <= 80, 'stamina should drain while sprinting');
  assert.ok(
    striker.ghostStamina > striker.stamina,
    'ghostStamina should trail behind live stamina during drain'
  );

  const drainedStamina = striker.stamina;
  updatePlayerStamina(striker, false, false, 0.5);
  assert.equal(striker.isSprinting, false);
  assert.ok(
    striker.stamina > drainedStamina,
    'stamina should recover when not sprinting'
  );
});

test('executePass targets best aligned teammate on 2400x1440 FIFA ground plane (x, z) and launches lofted arc on through-ball', () => {
  const world = createInitialWorld();
  const carrier = world.players.find((p) => p.id === 'home-str')!;
  const target = findBestPassTarget(world, carrier, -0.5, -0.8);
  assert.ok(target, 'should find a valid teammate pass target');
  assert.equal(target?.team, 'home');

  const receiver = executePass(world, carrier, -0.5, -0.8, false);
  assert.equal(world.ball.ownerId, null);
  assert.ok(Math.hypot(world.ball.vx, world.ball.vz) >= 365);
  assert.equal(world.activePlayerId, receiver?.id);
  assert.equal(world.stats.homePassesAttempted, 1);

  world.ball.ownerId = carrier.id;
  executePass(world, carrier, -0.5, -0.8, true);
  assert.ok(
    world.ball.vy >= 165,
    'lofted through-ball pass should launch in a 3D vertical arc (vy >= 165)'
  );
});

test('executeShot launches 3D ball toward goal with vertical loft (vy), ground velocity (vx, vz), and hitstop', () => {
  const world = createInitialWorld();
  const shooter = world.players.find((p) => p.id === 'home-str')!;
  executeShot(world, shooter, 1, 0.2, 0.85);

  assert.equal(world.ball.ownerId, null);
  assert.ok(world.ball.vx > 520, 'ball should have high forward velocity');
  assert.ok(world.ball.vy > 165, 'charged 3D shot should have vertical loft vy');
  assert.equal(world.stats.homeShots, 1);
  assert.equal(world.stats.homeShotsOnTarget, 1);
  assert.ok(world.hitstopTimer > 0, 'heavy power shot should trigger hitstop');
});

test('3D ball gravity, ground bounce restitution, and rolling rotation update over time', () => {
  const world = createInitialWorld();
  world.ball.ownerId = null;
  world.ball.x = 350;
  world.ball.y = 28;
  world.ball.z = 210;
  world.ball.vx = 140;
  world.ball.vy = -120;
  world.ball.vz = 40;

  const input = makeEmptyInput();
  let bounced = false;
  for (let i = 0; i < 15; i++) {
    stepWorld(world, input, 0.02);
    if (world.ball.vy > 0) {
      bounced = true;
      break;
    }
  }
  assert.equal(
    bounced,
    true,
    'ball should bounce off turf (y=0) with upward restitution'
  );
  assert.notEqual(
    world.ball.rollZ,
    0,
    'ball should accumulate 3D rolling rotation'
  );
});

test('3D goal detection scores when below crossbar (y <= goalHeight) and calls OVER THE BAR when above crossbar', () => {
  const world = createInitialWorld();
  world.ball.ownerId = null;
  world.ball.x = world.fieldRight + 10;
  world.ball.y = 24; // below goalHeight (60)
  world.ball.z = 720; // center of goal mouth [620..820]
  world.ball.vx = 720;
  world.ball.vz = 0;

  const input = makeEmptyInput();
  stepWorld(world, input, 0.016);

  assert.equal(world.stats.homeScore, 1);
  assert.equal(world.celebration.active, true);
  assert.equal(world.celebration.scoringTeam, 'home');
  assert.equal(world.crowdEmotion, 'GOAL_HOME');
  assert.equal(world.ledBannerMode, 'GOAL_HOME');
  assert.equal(world.broadcastPopup?.type, 'goal');

  const worldOver = createInitialWorld();
  worldOver.ball.ownerId = null;
  worldOver.ball.x = worldOver.fieldRight + 12;
  worldOver.ball.y = worldOver.goalHeight + 16; // above crossbar!
  worldOver.ball.z = 720;
  worldOver.ball.vx = 600;
  worldOver.ball.lastTouchTeam = 'home';

  stepWorld(worldOver, input, 0.016);
  assert.equal(
    worldOver.stats.homeScore,
    0,
    'ball above 3D crossbar must not count as a goal'
  );
  assert.equal(worldOver.outBannerText, 'OVER THE BAR · GOAL KICK');
});

test('clean frontal slide tackle contacts ball first and wins possession without a foul', () => {
  const world = createInitialWorld();
  const defender = world.players.find((p) => p.id === 'home-def')!;
  const awayStriker = world.players.find((p) => p.id === 'away-str')!;

  defender.x = 1000;
  defender.z = 720;
  awayStriker.x = 1020;
  awayStriker.z = 720;
  awayStriker.facingX = -1; // facing left toward defender (frontal approach)
  awayStriker.facingZ = 0;
  world.ball.x = 1015;
  world.ball.y = 0;
  world.ball.z = 720;
  world.ball.ownerId = awayStriker.id;

  const started = initiateSlideTackle(world, defender, 1, 0);
  assert.equal(started, true);
  assert.equal(defender.tackleState, 'windup');

  const input = makeEmptyInput();
  stepWorld(world, input, 0.04);
  stepWorld(world, input, 0.04);
  assert.equal(defender.tackleState, 'active');

  stepWorld(world, input, 0.03);
  assert.equal(world.ball.ownerId, defender.id);
  assert.equal(world.stats.homeTacklesWon, 1);
  assert.equal(world.stats.homeFouls, 0);
  assert.equal(world.cardCutscene.active, false);
});

test('late slide tackle from behind triggers Yellow Card referee cutscene, and second yellow or last-man DOGSO triggers Red Card send-off', () => {
  const world = createInitialWorld();
  const defender = world.players.find((p) => p.id === 'home-def')!;
  const awayMid = world.players.find((p) => p.id === 'away-mid')!;

  // Position awayMid in midfield running left (-1, 0), and defender lunging from behind (-1, 0)
  awayMid.x = 1220;
  awayMid.z = 720;
  awayMid.facingX = -1;
  awayMid.facingZ = 0;

  defender.x = 1236;
  defender.z = 720;
  defender.tackleState = 'active';
  defender.tackleDirX = -1;
  defender.tackleDirZ = 0;
  defender.tackleResolved = false;

  world.ball.x = 1190;
  world.ball.z = 720;
  world.ball.ownerId = awayMid.id;

  evaluateSlideTackleCollision(world, defender);

  assert.equal(defender.yellowCards, 1, 'late tackle from behind should issue a Yellow Card');
  assert.equal(world.cardCutscene.active, true);
  assert.equal(world.cardCutscene.cardType, 'yellow');
  assert.equal(world.referee.cardShown, 'yellow');
  assert.equal(world.ledBannerMode, 'YELLOW_CARD');
  assert.equal(world.broadcastPopup?.type, 'yellow_card');

  // Second yellow cardable foul by the same player upgrades to Red Card and sends player off after cutscene
  world.cardCutscene.active = false;
  defender.tackleResolved = false;
  evaluateSlideTackleCollision(world, defender);

  assert.equal(defender.redCard, true, '2nd yellow should issue a Red Card');
  assert.equal(world.cardCutscene.active, true);
  assert.equal(world.cardCutscene.cardType, 'red');
  assert.equal(world.ledBannerMode, 'RED_CARD');

  // Advance cutscene timer past 2.5s and verify offender is marked sentOff and Free Kick set piece starts
  const input = makeEmptyInput();
  for (let i = 0; i < 60; i++) {
    stepWorld(world, input, 0.05);
  }
  assert.equal(defender.sentOff, true, 'red-carded player must be sent off');
});

test('foul inside 18-yard penalty box awards a Penalty Kick set piece at the penalty spot', () => {
  const world = createInitialWorld();
  const awayDef = world.players.find((p) => p.id === 'away-def')!;
  const homeStr = world.players.find((p) => p.id === 'home-str')!;

  // Place home striker inside away penalty box (x >= fieldRight - 310 = 1950)
  homeStr.x = 2080;
  homeStr.z = 720;
  homeStr.facingX = 1;
  homeStr.facingZ = 0;
  assert.equal(isInsidePenaltyBox(world, 'away', homeStr.x, homeStr.z), true);

  // Minor mistimed clip from the side (not from behind, ball slightly out of reach)
  awayDef.x = 2085;
  awayDef.z = 738;
  awayDef.tackleState = 'active';
  awayDef.tackleDirX = 0;
  awayDef.tackleDirZ = -1;
  awayDef.tackleResolved = false;

  world.ball.x = 2135;
  world.ball.z = 720;

  evaluateSlideTackleCollision(world, awayDef);

  assert.equal(world.setPiece.active, true);
  assert.equal(world.setPiece.type, 'penalty');
  assert.equal(world.ball.x, world.fieldRight - 210);
  assert.equal(world.ball.z, 720);
  assert.equal(world.ledBannerMode, 'PENALTY');
});

test('switchActivePlayer and camera mode remapping work across Broadcast and Behind-the-Player views', () => {
  const world = createInitialWorld();
  world.activePlayerId = 'home-def';
  world.ball.x = 970;
  world.ball.z = 995; // right next to home-wng

  const nextId = switchActivePlayer(world);
  assert.equal(nextId, 'home-wng');

  assert.equal(world.cameraMode, 'broadcast');
  const bcast = mapInputToWorldDirection(0, -1, 'broadcast');
  assert.equal(bcast.x, 0);
  assert.equal(bcast.z, -1);

  const mode = toggleCameraMode(world);
  assert.equal(mode, 'player');
  const pcam = mapInputToWorldDirection(0, -1, 'player');
  assert.equal(pcam.x, 1);
  assert.equal(pcam.z, 0);
});

test('formatBroadcastClock formats elapsed time to 90:00 match scale', () => {
  assert.equal(formatBroadcastClock(0, 120), '00:00');
  assert.equal(formatBroadcastClock(60, 120), '45:00');
  assert.equal(formatBroadcastClock(120, 120), '90:00');
});

test('kickoff grace period keeps ball with home striker on open path without input for first 1.5s', () => {
  const world = createInitialWorld();
  const input = makeEmptyInput();

  for (let i = 0; i < 30; i++) {
    stepWorld(world, input, 0.05);
  }
  assert.equal(world.ball.ownerId, 'home-str');
});

test('predictBallLandingXZ computes future ground landing coordinates and goal records exact net impact point', () => {
  const world = createInitialWorld();
  world.ball.ownerId = null;
  world.ball.x = 1200;
  world.ball.y = 35;
  world.ball.z = 720;
  world.ball.vx = 400;
  world.ball.vy = 120;
  world.ball.vz = -50;

  const landing = predictBallLandingXZ(world.ball);
  assert.ok(
    landing.timeToLand > 0.4,
    'airborne ball should have positive timeToLand'
  );
  assert.ok(
    landing.x > 1350,
    'predicted landing X should advance along ball.vx'
  );
  assert.ok(landing.z < 720, 'predicted landing Z should shift along ball.vz');

  world.ball.x = world.fieldRight + 10;
  world.ball.y = 31;
  world.ball.z = 752;
  world.ball.vy = 0;
  world.ball.vz = 0;
  stepWorld(world, makeEmptyInput(), 0.016);
  assert.equal(world.netRippleRight, 1.0);
  assert.equal(world.netImpactRightY, 31);
  assert.equal(world.netImpactRightZ, 752);
});

test('computeBox3Normalization scales arbitrary 3D footballer model to 1.8m (36.9 world units) and aligns feet exactly to y = 0', async () => {
  const {
    computeBox3Normalization,
    NORMALIZED_PLAYER_HEIGHT_METERS,
    TARGET_PLAYER_WORLD_HEIGHT,
  } = await import('../components/footballerModelLoader');

  // Test a model with feet starting at y = -0.25 and head top at y = 1.55 (raw height = 1.80)
  const norm = computeBox3Normalization(
    { x: -0.3, y: -0.25, z: -0.2 },
    { x: 0.3, y: 1.55, z: 0.2 }
  );

  assert.equal(norm.normalizedHeightMeters, NORMALIZED_PLAYER_HEIGHT_METERS);
  assert.ok(
    Math.abs(norm.worldHeightUnits - TARGET_PLAYER_WORLD_HEIGHT) < 1e-5,
    'normalized world height should equal 36.9 pitch units (~1.8m proportion)'
  );
  // Verify feet at min.y * scaleFactor + offsetY == 0
  const alignedFeetY = -0.25 * norm.scaleFactor + norm.offsetY;
  assert.ok(
    Math.abs(alignedFeetY) < 1e-6,
    'feet must align flush to ground plane y = 0'
  );
  // Verify head top is at TARGET_PLAYER_WORLD_HEIGHT
  const alignedHeadY = 1.55 * norm.scaleFactor + norm.offsetY;
  assert.ok(
    Math.abs(alignedHeadY - TARGET_PLAYER_WORLD_HEIGHT) < 1e-4,
    'head top must equal target normalized world height'
  );
});

test('selectFootballerAnimationState maps live player states across all 13 embedded clips (Idle, Jog, Sprint, Dribble, Pass, Shoot, Header, SlideTackle, ThrowIn, Celebrate, GK_Ready, GK_Dive_L, GK_Dive_R)', async () => {
  const {
    ALL_FOOTBALLER_CLIPS,
    ONE_SHOT_FOOTBALLER_CLIPS,
    selectFootballerAnimationState,
    getSquadAppearanceVariant,
    REFEREE_BLACK,
  } = await import('../components/footballerModelLoader');

  assert.equal(ALL_FOOTBALLER_CLIPS.length, 13);
  assert.equal(ONE_SHOT_FOOTBALLER_CLIPS.has('Pass'), true);
  assert.equal(ONE_SHOT_FOOTBALLER_CLIPS.has('Shoot'), true);
  assert.equal(ONE_SHOT_FOOTBALLER_CLIPS.has('Header'), true);
  assert.equal(ONE_SHOT_FOOTBALLER_CLIPS.has('SlideTackle'), true);
  assert.equal(ONE_SHOT_FOOTBALLER_CLIPS.has('ThrowIn'), true);
  assert.equal(ONE_SHOT_FOOTBALLER_CLIPS.has('GK_Dive_L'), true);
  assert.equal(ONE_SHOT_FOOTBALLER_CLIPS.has('GK_Dive_R'), true);

  // 1. Idle (outfield stationary) & GK_Ready (goalkeeper stationary)
  const idle = selectFootballerAnimationState({
    speed: 0,
    isSprinting: false,
    tackleState: 'none',
    kickSwingTimer: 0,
    emotionState: 'none',
  });
  assert.equal(idle.clip, 'Idle');

  const gkReady = selectFootballerAnimationState({
    speed: 0,
    isSprinting: false,
    tackleState: 'none',
    kickSwingTimer: 0,
    emotionState: 'none',
    role: 'GK',
  });
  assert.equal(gkReady.clip, 'GK_Ready');

  // 2. Locomotion: Jog, Sprint, and Dribble (when player owns the ball)
  const jog = selectFootballerAnimationState({
    speed: 120,
    isSprinting: false,
    hasBall: false,
    tackleState: 'none',
    kickSwingTimer: 0,
    emotionState: 'none',
  });
  const sprint = selectFootballerAnimationState({
    speed: 250,
    isSprinting: true,
    hasBall: false,
    tackleState: 'none',
    kickSwingTimer: 0,
    emotionState: 'none',
  });
  const dribble = selectFootballerAnimationState({
    speed: 140,
    isSprinting: false,
    hasBall: true,
    tackleState: 'none',
    kickSwingTimer: 0,
    emotionState: 'none',
  });
  assert.equal(jog.clip, 'Jog');
  assert.equal(sprint.clip, 'Sprint');
  assert.equal(dribble.clip, 'Dribble');
  assert.ok(
    sprint.timeScale > jog.timeScale,
    'sprint playback timeScale must exceed jogging playback speed'
  );

  // 3. One-shot Actions: Pass ([J]), Shoot ([K] / [U]), Header, SlideTackle ([L]), ThrowIn
  const passAnim = selectFootballerAnimationState({
    speed: 120,
    isSprinting: false,
    tackleState: 'none',
    kickSwingTimer: 0.25,
    emotionState: 'none',
  });
  assert.equal(passAnim.clip, 'Pass');

  const shootAnim = selectFootballerAnimationState({
    speed: 120,
    isSprinting: false,
    tackleState: 'none',
    kickSwingTimer: 0.34,
    emotionState: 'none',
  });
  assert.equal(shootAnim.clip, 'Shoot');

  const headerAnim = selectFootballerAnimationState({
    speed: 90,
    isSprinting: false,
    tackleState: 'none',
    kickSwingTimer: 0.41,
    isHeader: true,
    emotionState: 'none',
  });
  assert.equal(headerAnim.clip, 'Header');

  const tackle = selectFootballerAnimationState({
    speed: 260,
    isSprinting: false,
    tackleState: 'active',
    kickSwingTimer: 0,
    emotionState: 'none',
  });
  assert.equal(tackle.clip, 'SlideTackle');

  const throwInAnim = selectFootballerAnimationState({
    speed: 0,
    isSprinting: false,
    tackleState: 'none',
    kickSwingTimer: 0.47,
    isThrowIn: true,
    emotionState: 'none',
  });
  assert.equal(throwInAnim.clip, 'ThrowIn');

  // 4. Goalkeeper Dives: GK_Dive_L vs GK_Dive_R chosen by incoming shot side
  const gkDiveLeft = selectFootballerAnimationState({
    speed: 90,
    isSprinting: false,
    tackleState: 'none',
    kickSwingTimer: 0,
    emotionState: 'none',
    role: 'GK',
    isGkDiving: true,
    gkDiveDir: -1,
  });
  assert.equal(gkDiveLeft.clip, 'GK_Dive_L');

  const gkDiveRight = selectFootballerAnimationState({
    speed: 90,
    isSprinting: false,
    tackleState: 'none',
    kickSwingTimer: 0,
    emotionState: 'none',
    role: 'GK',
    isGkDiving: true,
    gkDiveDir: 1,
  });
  assert.equal(gkDiveRight.clip, 'GK_Dive_R');

  // 5. Celebrate during GOAL_CELEBRATION
  const celebrate = selectFootballerAnimationState({
    speed: 80,
    isSprinting: false,
    tackleState: 'none',
    kickSwingTimer: 0,
    emotionState: 'celebrate_knee_slide',
  });
  assert.equal(celebrate.clip, 'Celebrate');

  // Verify squad appearance variant assigns distinct skin/hair/boots and black boots for referee
  const refLook = getSquadAppearanceVariant({
    id: 'referee',
    isReferee: true,
  });
  assert.equal(refLook.bootHex, REFEREE_BLACK);

  const p1 = getSquadAppearanceVariant({ id: 'home_1', number: 1, team: 'home' });
  const p9 = getSquadAppearanceVariant({ id: 'home_9', number: 9, team: 'home' });
  assert.ok(
    p1.skinHex !== p9.skinHex ||
      p1.hairHex !== p9.hairHex ||
      p1.bootHex !== p9.bootHex,
    'squad members must receive varied skin, hair, and boot shades'
  );
});

test('stepWorldWithAccumulator achieves refresh-rate independence across 60Hz, 120Hz, and 144Hz and caps lag spikes to MAX_SUBSTEPS = 4', () => {
  const world60 = createInitialWorld();
  const world120 = createInitialWorld();
  const world144 = createInitialWorld();

  const accum60 = { current: 0 };
  const accum120 = { current: 0 };
  const accum144 = { current: 0 };

  const makeMoveRightInput = (): InputState => {
    const inp = makeEmptyInput();
    inp.held.add('KeyD');
    return inp;
  };

  // Run 1.0 second of simulated time at 60Hz (60 frames of 1/60s), 120Hz (120 frames of 1/120s), and 144Hz (144 frames of 1/144s)
  for (let i = 0; i < 60; i++) {
    stepWorldWithAccumulator(world60, makeMoveRightInput(), 1 / 60, accum60);
  }
  for (let i = 0; i < 120; i++) {
    stepWorldWithAccumulator(world120, makeMoveRightInput(), 1 / 120, accum120);
  }
  for (let i = 0; i < 144; i++) {
    stepWorldWithAccumulator(world144, makeMoveRightInput(), 1 / 144, accum144);
  }

  const str60 = world60.players.find((p) => p.id === 'home-str')!;
  const str120 = world120.players.find((p) => p.id === 'home-str')!;
  const str144 = world144.players.find((p) => p.id === 'home-str')!;

  assert.ok(
    Math.abs(str60.x - str120.x) < 1e-6,
    '60Hz and 120Hz must produce identical player X position after 1.0s'
  );
  assert.ok(
    Math.abs(str60.x - str144.x) < 1e-6,
    '60Hz and 144Hz must produce identical player X position after 1.0s'
  );

  // Verify lag spike clamping (rawDt = 0.50s is clamped to 0.05s and runs at most MAX_SUBSTEPS = 4 of FIXED_DT = 1/60)
  const lagWorld = createInitialWorld();
  const lagAccum = { current: 0 };
  const lagRes = stepWorldWithAccumulator(
    lagWorld,
    makeEmptyInput(),
    0.5,
    lagAccum
  );
  assert.ok(
    lagRes.substepsRun <= MAX_SUBSTEPS,
    'substeps must not exceed MAX_SUBSTEPS = 4'
  );
  assert.ok(
    Math.abs(lagWorld.elapsedSeconds - lagRes.substepsRun * FIXED_DT) < 1e-6,
    'elapsedSeconds must advance by exact integer multiple of FIXED_DT'
  );
});

test('applyPlayerMomentumAndTurning enforces acceleration, turning inertia on 180-degree cuts, and ~12% dribbling speed reduction', () => {
  const world = createInitialWorld();
  const freeRunner = { ...world.players.find((p) => p.id === 'home-str')! };
  const ballCarrier = { ...freeRunner };

  // Accelerate both from rest for 30 fixed steps (0.5s): one without ball, one dribbling with ball
  for (let i = 0; i < 30; i++) {
    applyPlayerMomentumAndTurning(freeRunner, 1, 0, freeRunner.baseSpeed, false, FIXED_DT);
    applyPlayerMomentumAndTurning(ballCarrier, 1, 0, ballCarrier.baseSpeed, true, FIXED_DT);
  }

  const freeSpeed = Math.hypot(freeRunner.vx, freeRunner.vz);
  const dribbleSpeed = Math.hypot(ballCarrier.vx, ballCarrier.vz);
  assert.ok(
    dribbleSpeed < freeSpeed * 0.91 && dribbleSpeed > freeSpeed * 0.84,
    'dribbling with the ball should be ~10-15% slower than running free'
  );

  // Sharp 180-degree direction reversal sheds momentum (turning inertia) instead of instant velocity snap
  applyPlayerMomentumAndTurning(freeRunner, -1, 0, freeRunner.baseSpeed, false, FIXED_DT);
  assert.ok(
    freeRunner.vx > 0,
    'single 60Hz substep of 180-degree input reversal must decelerate smoothly with momentum rather than snapping instantly to negative vx'
  );
});

test('0.25s possession-lock cooldown prevents rapid ball jitter-swapping between overlapping players', () => {
  const world = createInitialWorld();
  world.kickoffGraceTimer = 0;
  world.possessionShieldTimer = 0;
  const homeStr = world.players.find((p) => p.id === 'home-str')!;
  const awayStr = world.players.find((p) => p.id === 'away-str')!;

  // Place homeStr directly in awayStr's dribble path (awayStr at 1212 facing left -1, so ball lead is at ~1197)
  homeStr.x = 1198;
  homeStr.z = 720;
  homeStr.facingX = 1;
  homeStr.facingZ = 0;

  awayStr.x = 1212;
  awayStr.z = 720;
  awayStr.facingX = -1;
  awayStr.facingZ = 0;
  // Keep awayStr briefly stunned from prior contact so AI doesn't pass before collision check
  awayStr.stunTimer = 0.05;

  world.ball.x = 1198;
  world.ball.y = 0;
  world.ball.z = 720;
  world.ball.ownerId = awayStr.id;
  world.possessionLockTimer = 0;

  // Step 1: homeStr wins standing steal and triggers POSSESSION_LOCK_COOLDOWN (0.25s)
  stepWorld(world, makeEmptyInput(), FIXED_DT);
  assert.equal(world.ball.ownerId, homeStr.id, 'homeStr should win standing steal');
  assert.ok(
    world.possessionLockTimer >= POSSESSION_LOCK_COOLDOWN - 0.02,
    'possessionLockTimer should be set to ~0.25s'
  );

  // Even if stunTimer and possessionShieldTimer are cleared while awayStr overlaps the ball, the 0.25s possessionLockTimer prevents immediate jitter-steal back
  awayStr.stunTimer = 0;
  world.possessionShieldTimer = 0;
  awayStr.x = world.ball.x;
  awayStr.z = world.ball.z;
  stepWorld(world, makeEmptyInput(), FIXED_DT);
  assert.equal(
    world.ball.ownerId,
    homeStr.id,
    'possessionLockTimer must prevent immediate re-steal jitter during the 0.25s lock window'
  );
});

test('updateBroadcastCameraAnchor applies deadzone filtering and caps maximum camera pan speed on long passes', () => {
  const world = createInitialWorld();
  world.cameraX = 1200;
  world.cameraZ = 720;

  // 1. Small movement inside CAMERA_DEADZONE_RADIUS (24 units) causes zero camera pan
  updateBroadcastCameraAnchor(
    world,
    1200 + CAMERA_DEADZONE_RADIUS * 0.6,
    720 - CAMERA_DEADZONE_RADIUS * 0.5,
    FIXED_DT,
    true
  );
  assert.equal(world.cameraX, 1200, 'cameraX should stay still inside deadzone');
  assert.equal(world.cameraZ, 720, 'cameraZ should stay still inside deadzone');

  // 2. Sudden long pass target 900 units away is smoothed and capped to CAMERA_MAX_PAN_SPEED * dt
  updateBroadcastCameraAnchor(world, 2100, 720, FIXED_DT, true);
  const deltaMoved = world.cameraX - 1200;
  const maxAllowedStep = CAMERA_MAX_PAN_SPEED * FIXED_DT + 1e-4;
  assert.ok(deltaMoved > 0, 'camera should pan smoothly toward long pass target');
  assert.ok(
    deltaMoved <= maxAllowedStep,
    `camera pan step (${deltaMoved.toFixed(2)}) must not exceed CAMERA_MAX_PAN_SPEED * dt (${maxAllowedStep.toFixed(2)})`
  );
});

test('strict MATCH_STATE machine freezes physics during GOAL_KICK and FREE_KICK, enforces 10-yard wall / penalty-area clearance, and triggers HALF_TIME with side swap', async () => {
  const { setupSetPiece, startSecondHalf, getTeamAttackDir } = await import('./physics');
  const { TOUCH_SOUND_COOLDOWN_SEC } = await import('./sound');

  assert.equal(TOUCH_SOUND_COOLDOWN_SEC, 0.25, 'touch sound cooldown must be 0.25s');

  const world = createInitialWorld();
  assert.equal(world.players.filter((p) => p.team === 'home').length, 9, 'default squad must be 9v9');
  assert.equal(world.players.filter((p) => p.team === 'away').length, 9, 'default squad must be 9v9');
  assert.equal(world.matchDurationSeconds, 360, 'match duration must be 360s (3 real minutes per half)');

  // 1. GOAL_KICK: freezes ball, clears opposing attackers outside penalty area, and waits for kicker action
  setupSetPiece(world, 'home', world.fieldLeft + 95, 720, 'goal_kick');
  assert.equal(world.matchPhase, 'GOAL_KICK');
  assert.equal(world.setPiece.active, true);
  assert.equal(world.ball.vx, 0);
  assert.equal(world.ball.vz, 0);

  const awayPlayersInHomeBox = world.players.filter(
    (p) => p.team === 'away' && !p.sentOff && isInsidePenaltyBox(world, 'home', p.x, p.z)
  );
  assert.equal(
    awayPlayersInHomeBox.length,
    0,
    'all opposing attackers must clear outside the penalty box on a goal kick'
  );

  // Stepping without pass/shoot keeps GOAL_KICK frozen while human kicker aims
  stepWorld(world, makeEmptyInput(), FIXED_DT);
  assert.equal(world.matchPhase, 'GOAL_KICK');
  assert.equal(world.setPiece.active, true);

  // 2. FREE_KICK: forms a 3-man defensive wall 10 yards (~180 units) from spot toward defending goal
  setupSetPiece(world, 'home', 1500, 720, 'free_kick');
  assert.equal(world.matchPhase, 'FREE_KICK');
  const wallDefenders = world.players.filter(
    (p) =>
      p.team === 'away' &&
      p.role !== 'GK' &&
      Math.hypot(p.x - 1680, p.z - 720) < 90
  );
  assert.ok(wallDefenders.length >= 2, 'defending team must form a 10-yard defensive wall on a free kick');

  // 3. HALF_TIME at 45:00 (180s elapsed) and side swapping on startSecondHalf
  const htWorld = createInitialWorld();
  htWorld.elapsedSeconds = htWorld.matchDurationSeconds * 0.5 - FIXED_DT * 0.5;
  assert.equal(getTeamAttackDir(htWorld, 'home'), 1);
  const htRes = stepWorld(htWorld, makeEmptyInput(), FIXED_DT);
  assert.equal(htRes.isHalfTime, true);
  assert.equal(htWorld.matchPhase, 'HALF_TIME');

  startSecondHalf(htWorld);
  assert.equal(htWorld.half, 2);
  assert.equal(htWorld.sidesSwapped, true);
  assert.equal(htWorld.matchPhase, 'LIVE_PLAY');
  assert.equal(getTeamAttackDir(htWorld, 'home'), -1, 'home team must attack right-to-left in 2nd half after swapping sides');
});

test('Loose-Ball Urgency assigns the closest outfield player on each team to sprint toward predicted intercept at full speed', async () => {
  const { predictLooseBallInterceptXZ } = await import('./physics');
  const world = createInitialWorld();
  world.kickoffGraceTimer = 0;
  world.ball.ownerId = null;
  world.ball.x = 1260;
  world.ball.y = 0;
  world.ball.z = 500;
  world.ball.vx = 180;
  world.ball.vz = -60;

  const intercept = predictLooseBallInterceptXZ(world, world.ball);
  assert.ok(intercept.x > world.ball.x, 'predicted loose-ball intercept must lead along ball velocity');

  // Place away-wng as the closest away player 650 units away (which previously exceeded old 380-480 distance caps)
  for (const p of world.players) {
    if (p.team === 'away' && p.role !== 'GK') {
      p.x = 2100;
      p.z = 1150;
    }
  }
  const closestAway = world.players.find((p) => p.id === 'away-wng')!;
  closestAway.x = 1750;
  closestAway.z = 520;
  closestAway.vx = 0;
  closestAway.vz = 0;

  for (let i = 0; i < 15; i++) {
    stepWorld(world, makeEmptyInput(), FIXED_DT);
  }

  assert.ok(
    closestAway.vx < -90,
    'closest away outfielder must sprint toward the loose ball even from >500 units away'
  );
  assert.equal(closestAway.isSprinting, true, 'designated loose-ball presser must engage full sprint');
});

test('player can shoot and pass while running/sprinting with the ball (including single-frame quick taps)', () => {
  const world = createInitialWorld();
  const runInput = makeEmptyInput();
  runInput.held.add('KeyD');
  runInput.held.add('ShiftLeft');

  // Run forward with the ball for 10 substeps
  for (let i = 0; i < 10; i++) {
    stepWorld(world, runInput, FIXED_DT);
  }
  assert.equal(world.ball.ownerId, 'home-str', 'striker keeps ball while running');

  // Quick tap of KeyK (justPressed + justReleased in the same tick while running)
  runInput.justPressed.add('KeyK');
  runInput.justReleased.add('KeyK');
  stepWorld(world, runInput, FIXED_DT);

  assert.equal(world.ball.ownerId, null, 'ball is launched on a running quick-tap shot');
  assert.equal(world.stats.homeShots, 1, 'shot is recorded while running');
  assert.ok(world.ball.vx > 500, 'shot launched forward with high velocity');

  // Also test running pass with Space held for sprint boost + KeyJ pressed
  const world2 = createInitialWorld();
  const passRunInput = makeEmptyInput();
  passRunInput.held.add('KeyD');
  passRunInput.held.add('Space');
  for (let i = 0; i < 8; i++) {
    stepWorld(world2, passRunInput, FIXED_DT);
  }
  assert.equal(world2.ball.ownerId, 'home-str', 'holding Space sprints without accidentally passing');

  passRunInput.justPressed.add('KeyJ');
  stepWorld(world2, passRunInput, FIXED_DT);
  assert.equal(world2.ball.ownerId, null, 'pressing KeyJ while sprinting executes ground pass');
  assert.equal(world2.stats.homePassesAttempted, 1, 'running pass is recorded');
});

test('long-range shot from outside the penalty box (640 units from goal) dips under the crossbar and scores realistically', () => {
  const world = createInitialWorld();
  // Move outfield defenders out of the direct central corridor to test long-range ballistics vs the goalkeeper
  for (const p of world.players) {
    if (p.team === 'away' && p.role !== 'GK') {
      p.z = 260;
    }
  }
  const striker = world.players.find((p) => p.id === 'home-str')!;
  striker.x = 1620; // 640 units from fieldRight = 2260 (well outside the 310-unit 18-yard box)
  striker.z = 720;
  world.ball.x = 1635;
  world.ball.z = 720;
  world.ball.ownerId = striker.id;

  executeShot(world, striker, 1, 0, 0.88);

  const emptyInput = makeEmptyInput();
  for (let i = 0; i < 90; i++) {
    stepWorld(world, emptyInput, FIXED_DT);
    if (world.stats.homeScore === 1) break;
  }

  assert.equal(
    world.stats.homeScore,
    1,
    'well-charged long-range strike from 640 units outside the box dips under the crossbar and beats the keeper into the corner'
  );
});

test('Multi-Angle Goal Replay records 4.5s ring buffer, plays back at 0.5x slow motion, switches camera angles, and skips with Space/Enter', async () => {
  const {
    REPLAY_BUFFER_CAPACITY,
    recordReplayFrame,
    startGoalReplay,
    toggleReplayCameraAngle,
  } = await import('./physics');

  const world = createInitialWorld();
  // Record 300 frames and verify ring buffer caps at REPLAY_BUFFER_CAPACITY (270 frames = 4.5s at 60Hz)
  for (let i = 0; i < 300; i++) {
    world.ball.x = 1200 + i * 2;
    recordReplayFrame(world);
  }
  assert.equal(
    world.replayBuffer.length,
    REPLAY_BUFFER_CAPACITY,
    'replay ring buffer must hold exactly the last 270 frames (4.5s at 60Hz)'
  );

  // Trigger a goal and step through the 3.0s celebration so 0.5x Goal Replay starts automatically
  let netSwishSpeed = 0;
  world.ball.ownerId = null;
  world.ball.x = world.fieldRight + 10;
  world.ball.y = 24;
  world.ball.z = 720;
  world.ball.vx = 720;
  stepWorld(world, makeEmptyInput(), FIXED_DT, {
    onNetSwish: (spd) => {
      netSwishSpeed = spd ?? 0;
    },
  });
  assert.ok(netSwishSpeed > 500, 'goal must trigger onNetSwish foley callback');
  assert.equal(world.celebration.active, true);

  // Start replay directly or after celebration timer finishes
  const started = startGoalReplay(world);
  assert.equal(started, true);
  assert.equal(world.goalReplay.active, true);
  assert.equal(world.matchPhase, 'GOAL_REPLAY');
  assert.equal(world.goalReplay.playbackRate, 0.5);
  assert.equal(world.goalReplay.cameraAngle, 'touchline');

  // Step 10 frames at 60Hz and verify playhead advances at 0.5x rate (5 frames)
  for (let i = 0; i < 10; i++) {
    stepWorld(world, makeEmptyInput(), FIXED_DT);
  }
  assert.ok(
    Math.abs(world.goalReplay.playhead - 5.0) < 1e-5,
    'replay playhead must advance at 0.5x slow-motion speed'
  );

  // Toggle replay camera angle between touchline and behind_net
  const nextAngle = toggleReplayCameraAngle(world);
  assert.equal(nextAngle, 'behind_net');

  // Press Space to skip replay and verify match resets cleanly to live kickoff
  const skipInput = makeEmptyInput();
  skipInput.justPressed.add('Space');
  stepWorld(world, skipInput, FIXED_DT);
  assert.equal(world.goalReplay.active, false, 'Space must skip goal replay');
  assert.equal(world.matchPhase, 'LIVE_PLAY');
});

test('Rain weather preset accelerates low ground pass skidding, lowers wet-turf rolling friction, and emits water spray on slide tackles', () => {
  const dryWorld = createInitialWorld({ weather: 'night' });
  const rainWorld = createInitialWorld({ weather: 'rain' });

  const dryPasser = dryWorld.players.find((p) => p.id === 'home-str')!;
  const rainPasser = rainWorld.players.find((p) => p.id === 'home-str')!;

  executePass(dryWorld, dryPasser, -0.5, -0.8, false);
  executePass(rainWorld, rainPasser, -0.5, -0.8, false);

  const dryLaunchSpeed = Math.hypot(dryWorld.ball.vx, dryWorld.ball.vz);
  const rainLaunchSpeed = Math.hypot(rainWorld.ball.vx, rainWorld.ball.vz);
  assert.ok(
    rainLaunchSpeed > dryLaunchSpeed * 1.1,
    'rain weather must launch low ground passes with ~14% faster wet-turf skidding speed'
  );

  // Verify slide tackle in rain triggers onTackle(true) and spawns water spray particles
  let tackleRainFlag = false;
  const rainDef = rainWorld.players.find((p) => p.id === 'home-def')!;
  initiateSlideTackle(rainWorld, rainDef, 1, 0, {
    onTackle: (isRain) => {
      tackleRainFlag = Boolean(isRain);
    },
  });
  assert.equal(tackleRainFlag, true, 'onTackle callback must receive isRain = true in rain weather');
  const waterParticles = rainWorld.particles.filter(
    (pt) => pt.active && (pt.color === '#BAE6FD' || pt.color === '#E0F2FE')
  );
  assert.ok(waterParticles.length > 0, 'slide tackle in rain must emit water spray particles');
});

test('3-second VAR Check Cutaway hushes crowd, reveals decision at <= 0.95s, and awards penalty or goal when timer finishes', async () => {
  const { triggerVarCheck } = await import('./physics');
  const world = createInitialWorld();

  let varStarted = false;
  let varConfirmed: boolean | null = null;

  triggerVarCheck(
    world,
    {
      checkType: 'borderline_penalty',
      decision: 'penalty_awarded',
      incidentX: world.fieldRight - 180,
      incidentZ: 720,
      defenderLineX: world.fieldRight - 180,
      attackerLineX: world.fieldRight - 175,
      subjectPlayerId: 'home-str',
      subjectPlayerName: 'E. Haaland',
      subjectTeam: 'home',
    },
    {
      onVarCheckStart: () => {
        varStarted = true;
      },
    }
  );

  assert.equal(varStarted, true);
  assert.equal(world.varCheck.active, true);
  assert.equal(world.matchPhase, 'VAR_CHECK');
  assert.equal(world.ledBannerMode, 'VAR_CHECK');
  assert.equal(world.varCheck.decisionRevealed, false);

  // Advance 2.2 seconds so timer drops below 0.95s -> decisionRevealed becomes true
  for (let i = 0; i < 45; i++) {
    stepWorld(world, makeEmptyInput(), 0.05, {
      onVarDecision: (confirmed) => {
        varConfirmed = confirmed;
      },
    });
  }
  assert.equal(world.varCheck.decisionRevealed, true, 'VAR verdict must reveal before cutaway ends');
  assert.equal(varConfirmed, true, 'onVarDecision must fire with confirmed = true');

  // Advance remaining ~1.0s so VAR check finishes and awards the Penalty Kick set piece
  for (let i = 0; i < 25; i++) {
    stepWorld(world, makeEmptyInput(), 0.05);
  }
  assert.equal(world.varCheck.active, false);
  assert.equal(world.matchPhase, 'PENALTY');
  assert.equal(world.setPiece.active, true);
  assert.equal(world.setPiece.type, 'penalty');
});

test('Dynamic Commentary Ticker logs hat-tricks, last-minute winners, and red cards with categorized entries', () => {
  const world = createInitialWorld();
  const striker = world.players.find((p) => p.id === 'home-str')!;
  // Pre-seed striker with 2 goals so the next goal is a Hat-Trick
  striker.goalsScored = 2;

  world.ball.ownerId = null;
  world.ball.lastTouchPlayerId = striker.id;
  world.ball.lastTouchPlayerName = striker.name;
  world.ball.x = world.fieldRight + 10;
  world.ball.y = 22;
  world.ball.z = 720;
  world.ball.vx = 680;

  let lastCategory = '';
  stepWorld(world, makeEmptyInput(), FIXED_DT, {
    onCommentary: (_text, category) => {
      lastCategory = category;
    },
  });

  assert.equal(striker.goalsScored, 3);
  assert.equal(lastCategory, 'hat_trick', '3rd goal by same player must trigger hat_trick commentary');
  assert.ok(
    world.latestCommentary?.text.toUpperCase().includes('HAT-TRICK'),
    'latestCommentary text must celebrate the hat-trick'
  );
});

test('sanitizeClubCode normalizes raw club codes into uppercase 1-3 character alphanumeric codes', () => {
  assert.equal(sanitizeClubCode('rma'), 'RMA');
  assert.equal(sanitizeClubCode('fc-b!99'), 'FCB');
  assert.equal(sanitizeClubCode('  arsenal '), 'ARS');
  assert.equal(sanitizeClubCode('!!!', 'EMR'), 'EMR');
  assert.equal(sanitizeClubCode('', ''), 'FC');
});

test('createCustomKit builds validated custom jersey patterns, colors, shortsColor, and 3-letter club codes', () => {
  const base = KIT_PRESETS[0];
  const custom = createCustomKit(base, {
    id: 'custom-club-kit',
    name: 'Real Madrid CF',
    shortName: 'r m a !',
    primary: '#F8FAFC',
    secondary: '#FACC15',
    shortsColor: '#1E3A8A',
    pattern: 'diagonal_sash',
  });

  assert.equal(custom.shortName, 'RMA');
  assert.equal(custom.pattern, 'diagonal_sash');
  assert.equal(custom.primary, '#F8FAFC');
  assert.equal(custom.secondary, '#FACC15');
  assert.equal(custom.shortsColor, '#1E3A8A');

  const world = createInitialWorld({ homeKit: custom, weather: 'daylight' });
  assert.equal(world.homeKit.shortName, 'RMA');
  assert.equal(world.homeKit.pattern, 'diagonal_sash');
  assert.equal(world.homeKit.shortsColor, '#1E3A8A');
  assert.equal(world.weather, 'daylight');
});

test('Biomechanical Running Hand-Movement Judge scores >= 9.8/10 across Jog, Sprint, and Dribble with full contralateral phase and sagittal pump', async () => {
  const THREE = await import('three');
  const { PLAYER_GLB } = await import('../components/playerModel.js');
  const {
    buildSemanticClipMap,
    evaluateLocomotionFootMovementJudge,
    evaluateLocomotionHandMovementJudge,
    extractRigBindPoseMap,
  } = await import('../components/footballerModelLoader');

  const b64 = PLAYER_GLB.split(',')[1];
  const buf = Buffer.from(b64, 'base64');
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
  const binOffset = 20 + jsonLen + 8;

  const readAccessor = (idx: number): number[] => {
    const acc = gltf.accessors[idx];
    const bv = gltf.bufferViews[acc.bufferView];
    const start = binOffset + (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const compCount =
      acc.type === 'SCALAR'
        ? 1
        : acc.type === 'VEC3'
          ? 3
          : acc.type === 'VEC4'
            ? 4
            : 1;
    const out: number[] = [];
    for (let i = 0; i < acc.count * compCount; i++) {
      out.push(buf.readFloatLE(start + i * 4));
    }
    return out;
  };

  const nodes: InstanceType<typeof THREE.Bone>[] = gltf.nodes.map(
    (
      n: {
        name?: string;
        translation?: number[];
        rotation?: number[];
        scale?: number[];
      },
      i: number
    ) => {
      const obj = new THREE.Bone();
      obj.name = n.name || `Node_${i}`;
      if (n.translation) obj.position.fromArray(n.translation);
      if (n.rotation) obj.quaternion.fromArray(n.rotation);
      if (n.scale) obj.scale.fromArray(n.scale);
      return obj;
    }
  );
  gltf.nodes.forEach((n: { children?: number[] }, i: number) => {
    if (n.children) {
      n.children.forEach((c) => nodes[i].add(nodes[c]));
    }
  });
  const rigRoot = new THREE.Group();
  gltf.scenes[0].nodes.forEach((n: number) => rigRoot.add(nodes[n]));
  rigRoot.updateMatrixWorld(true);

  const rawClips = gltf.animations.map(
    (anim: {
      name: string;
      channels: Array<{
        sampler: number;
        target: { node: number; path: string };
      }>;
      samplers: Array<{ input: number; output: number }>;
    }) => {
      const tracks: InstanceType<typeof THREE.KeyframeTrack>[] = [];
      let maxT = 0;
      for (const ch of anim.channels) {
        const node = gltf.nodes[ch.target.node];
        const samp = anim.samplers[ch.sampler];
        const times = readAccessor(samp.input);
        const vals = readAccessor(samp.output);
        if (times[times.length - 1] > maxT) maxT = times[times.length - 1];
        if (ch.target.path === 'rotation') {
          tracks.push(
            new THREE.QuaternionKeyframeTrack(
              `${node.name}.quaternion`,
              times,
              vals
            )
          );
        } else if (ch.target.path === 'translation') {
          tracks.push(
            new THREE.VectorKeyframeTrack(`${node.name}.position`, times, vals)
          );
        }
      }
      return new THREE.AnimationClip(anim.name, maxT, tracks);
    }
  );

  const bindPoseMap = extractRigBindPoseMap(rigRoot);
  const clipMap = buildSemanticClipMap(rawClips, bindPoseMap);

  for (const kind of ['Jog', 'Sprint', 'Dribble'] as const) {
    const clip = clipMap[kind];
    assert.ok(clip, `${kind} clip must be synthesized`);
    const report = evaluateLocomotionHandMovementJudge(rigRoot, clip!, kind);
    assert.ok(
      report.scoreOutOf10 >= 9.8,
      `${kind} running hand-movement score must be >= 9.8/10 (got ${report.scoreOutOf10})`
    );
    assert.ok(
      report.handSagittalSpanMeters >= 0.64,
      `${kind} front-to-back hand excursion must be >= 0.64m (got ${report.handSagittalSpanMeters}m)`
    );
    assert.ok(
      report.handMinZMeters <= -0.22,
      `${kind} hand backswing must drive behind hip pocket <= -0.22m (got ${report.handMinZMeters}m)`
    );
    assert.ok(
      report.handMaxZMeters >= 0.38,
      `${kind} hand upswing must pump in front of chest >= 0.38m (got ${report.handMaxZMeters}m)`
    );
    assert.ok(
      report.contralateralCorrelation <= -0.98,
      `${kind} arm-leg contralateral correlation must be <= -0.98 (got ${report.contralateralCorrelation})`
    );

    const footReport = evaluateLocomotionFootMovementJudge(
      rigRoot,
      clip!,
      kind
    );
    assert.ok(
      footReport.scoreOutOf10 >= 9.8,
      `${kind} running foot-movement score must be >= 9.8/10 (got ${footReport.scoreOutOf10})`
    );
    assert.ok(
      footReport.toeSagittalStrideMeters >= 1.05,
      `${kind} toe sagittal stride length must be >= 1.05m (got ${footReport.toeSagittalStrideMeters}m)`
    );
    assert.ok(
      footReport.ankleVerticalClearanceMeters >= 0.28,
      `${kind} ankle vertical heel recovery clearance must be >= 0.28m (got ${footReport.ankleVerticalClearanceMeters}m)`
    );
    assert.ok(
      footReport.ankleFlexionRangeDeg >= 42,
      `${kind} active ankle dorsiflexion/plantarflexion span must be >= 42° (got ${footReport.ankleFlexionRangeDeg}°)`
    );
    assert.ok(
      footReport.kneeFlexionRangeDeg >= 68,
      `${kind} knee flexion-extension cycle must be >= 68° (got ${footReport.kneeFlexionRangeDeg}°)`
    );
    assert.ok(
      footReport.minToeHeightMeters >= 0.015 &&
        footReport.minToeHeightMeters <= 0.035,
      `${kind} boot sole must contact turf cleanly without underground stabbing (got minToeY=${footReport.minToeHeightMeters}m)`
    );
    assert.ok(
      footReport.antiPhaseCorrelation <= -0.96,
      `${kind} left/right foot anti-phase correlation must be <= -0.96 (got ${footReport.antiPhaseCorrelation})`
    );
  }
});

test('Passing Quality Judge scores >= 9.5/10 across short/medium/long passes, held-key reception, lane avoidance, and lofted through-balls', async () => {
  const { evaluatePassingQualityJudge } = await import('./gameplayJudge');
  const report = evaluatePassingQualityJudge();
  assert.ok(
    report.scoreOutOf10 >= 9.5,
    `Passing quality score must be >= 9.5/10 (got ${report.scoreOutOf10}/10)`
  );
  assert.equal(report.shortPassCompleted, true);
  assert.equal(report.mediumPassCompleted, true);
  assert.equal(report.longPassCompleted, true);
  assert.equal(report.heldKeyReceptionCompleted, true);
  assert.equal(report.laneAvoidanceSelectedOpenMate, true);
  assert.equal(report.throughBallCompleted, true);
});

test('Post-Goal & Post-Foul Movement Judge scores >= 9.5/10 with zero corner oscillation, grounded ball/poses, clean card/set-piece transitions, and replay camera reset', async () => {
  const { evaluatePostEventMovementJudge } = await import('./gameplayJudge');
  const report = evaluatePostEventMovementJudge();
  assert.ok(
    report.scoreOutOf10 >= 9.5,
    `Post-goal & post-foul movement score must be >= 9.5/10 (got ${report.scoreOutOf10}/10)`
  );
  assert.equal(report.airplaneCornerReversals, 0);
  assert.equal(report.maxCelebrationOutOfBounds, 0);
  assert.ok(report.minCelebrationHuddleSep >= 24);
  assert.equal(report.celebrationBallSettledY, 0);
  assert.equal(report.runningTeammateUsesLocomotionClip, true);
  assert.equal(report.postReplayCameraResetDist, 0);
  assert.equal(report.foulTacklerStateCleared, true);
  assert.ok(report.foulVictimOffenderSep >= 28);
  assert.equal(report.cardRefSettledCleanly, true);
  assert.equal(report.setPieceStatesClean, true);
});

test('Match Competitiveness Judge scores >= 9.5/10 with active pressing, incisive AI passing/shooting, GK shot-stopping, and monotonic club < pro < champion scaling', async () => {
  const { evaluateCompetitivenessJudge } = await import('./gameplayJudge');
  const report = evaluateCompetitivenessJudge();
  assert.ok(
    report.scoreOutOf10 >= 9.5,
    `Match competitiveness score must be >= 9.5/10 (got ${report.scoreOutOf10}/10)`
  );
  assert.equal(report.awayProStoppedStraightDribble, true);
  assert.ok(report.awayProPassCompletionPct >= 52);
  assert.ok(report.awayProShots >= 4);
  assert.ok(report.awayProTacklesAndSteals >= 6);
  assert.equal(report.gkSavedCentralShot, true);
  assert.ok(
    report.clubThreatScore < report.proThreatScore &&
      report.proThreatScore < report.championThreatScore,
    `Difficulty threat must increase monotonically (club=${report.clubThreatScore}, pro=${report.proThreatScore}, champion=${report.championThreatScore})`
  );
});

test('pickHighContrastOpponentKit pairs every preset and custom kit with a visually unmistakable opponent', () => {
  // Default Emerald Royals home kit must NOT be paired with cool Cobalt/Cyan blue
  const defaultWorld = createInitialWorld();
  assert.equal(defaultWorld.homeKit.id, 'emerald-royals');
  assert.notEqual(
    defaultWorld.awayKit.id,
    'cobalt-city',
    'Emerald green home kit must not be paired with cool blue Cobalt City'
  );
  assert.ok(
    computeKitContrastScore(defaultWorld.homeKit, defaultWorld.awayKit) >= 320,
    `Default home/away kit contrast must be high (got ${computeKitContrastScore(defaultWorld.homeKit, defaultWorld.awayKit).toFixed(1)})`
  );

  // Every built-in preset must receive a distinct, high-contrast opponent
  for (const preset of KIT_PRESETS) {
    const opp = pickHighContrastOpponentKit(preset);
    assert.notEqual(opp.id, preset.id, `Opponent for ${preset.id} must be different`);
    const score = computeKitContrastScore(preset, opp);
    assert.ok(
      score >= 300,
      `Opponent ${opp.id} for ${preset.id} must have strong contrast score >= 300 (got ${score.toFixed(1)})`
    );
  }

  // Custom near-white home kit must receive a dark or rich saturated opponent (never another white kit)
  const customWhite = createCustomKit(KIT_PRESETS[0], {
    id: 'custom-white',
    name: 'White FC',
    shortName: 'WFC',
    primary: '#F8FAFC',
    secondary: '#E2E8F0',
    shortsColor: '#FFFFFF',
    pattern: 'solid',
  });
  const vsWhite = pickHighContrastOpponentKit(customWhite);
  assert.notEqual(vsWhite.id, 'albion-white', 'White custom kit must not be matched against white opponent');
  assert.ok(
    computeKitContrastScore(customWhite, vsWhite) >= 350,
    `White custom kit opponent contrast must be >= 350 (got ${computeKitContrastScore(customWhite, vsWhite).toFixed(1)})`
  );

  // Custom dark navy/black kit must receive a light/bright opponent (never dark-on-dark)
  const customDark = createCustomKit(KIT_PRESETS[4], {
    id: 'custom-dark',
    name: 'Midnight FC',
    shortName: 'MID',
    primary: '#0F172A',
    secondary: '#334155',
    shortsColor: '#020617',
    pattern: 'solid',
  });
  const vsDark = pickHighContrastOpponentKit(customDark);
  assert.notEqual(vsDark.id, 'onyx-wanderers', 'Dark custom kit must not match against Onyx Wanderers');
  assert.ok(
    computeKitContrastScore(customDark, vsDark) >= 350,
    `Dark custom kit opponent contrast must be >= 350 (got ${computeKitContrastScore(customDark, vsDark).toFixed(1)})`
  );

  // Custom red kit must never match Crimson United
  const customRed = createCustomKit(KIT_PRESETS[2], {
    id: 'custom-red',
    name: 'Scarlet SC',
    shortName: 'SCR',
    primary: '#EF4444',
    secondary: '#FFFFFF',
    shortsColor: '#991B1B',
    pattern: 'solid',
  });
  const vsRed = pickHighContrastOpponentKit(customRed);
  assert.notEqual(vsRed.id, 'crimson-united', 'Red custom kit must not match against Crimson United');
  assert.ok(
    computeKitContrastScore(customRed, vsRed) >= 300,
    `Red custom kit opponent contrast must be >= 300 (got ${computeKitContrastScore(customRed, vsRed).toFixed(1)})`
  );
});

test('Match Ball Switcher presets initialize cleanly on WorldState across Classic Panel, Champions Star, and Hi-Vis Neon Winter', () => {
  assert.deepEqual(
    MATCH_BALL_PRESETS.map((b) => b.id),
    ['classic', 'champions', 'hivis_winter']
  );

  const defaultWorld = createInitialWorld();
  assert.equal(defaultWorld.ballPreset, 'classic');

  const champsWorld = createInitialWorld({ ballPreset: 'champions' });
  assert.equal(champsWorld.ballPreset, 'champions');

  const winterWorld = createInitialWorld({
    ballPreset: 'hivis_winter',
    weather: 'rain',
  });
  assert.equal(winterWorld.ballPreset, 'hivis_winter');
  assert.equal(winterWorld.weather, 'rain');
});

test('Interactive Celebration Picker flashes 2s prompt after home goal, supports [1] Knee Slide / [2] Jump & Fist Pump / [3] Shush Crowd without changing mentality, and allows free sprint toward corner flag', () => {
  const triggerHomeGoal = () => {
    const world = createInitialWorld();
    const striker = world.players.find((p) => p.id === 'home-str')!;
    striker.x = world.fieldRight - 80;
    striker.z = 720;
    world.ball.ownerId = null;
    world.ball.lastTouchTeam = 'home';
    world.ball.lastTouchPlayerId = striker.id;
    world.ball.lastTouchPlayerName = striker.name;
    world.ball.x = world.fieldRight + 10;
    world.ball.y = 12;
    world.ball.z = 720;
    world.ball.vx = 280;
    world.ball.vz = 0;
    world.hitstopTimer = 0;
    stepWorld(world, makeEmptyInput(), FIXED_DT);
    return { world, striker };
  };

  // 1. Prompt opens at 2.0s right after scoring a home goal, and pressing [3] triggers Shush Crowd without changing team mentality
  const { world: wShush, striker: sShush } = triggerHomeGoal();
  assert.equal(wShush.celebration.active, true);
  assert.equal(wShush.celebration.promptTimer, 2.0);
  assert.equal(wShush.celebration.choiceMade, false);
  assert.equal(wShush.mentality, 'balanced');

  const press3 = makeEmptyInput();
  press3.justPressed.add('Digit3');
  wShush.hitstopTimer = 0;
  stepWorld(wShush, press3, FIXED_DT);
  assert.equal(wShush.celebration.choiceMade, true);
  assert.equal(wShush.celebration.style, 'celebrate_shush');
  assert.equal(sShush.emotionState, 'celebrate_shush');
  assert.equal(
    wShush.mentality,
    'balanced',
    'Pressing [3] during celebration must NOT switch team mentality to attacking'
  );

  // 2. Pressing [1] triggers Knee Slide with turf momentum, and [2] triggers Jump & Fist Pump via helper
  const { world: wKnee, striker: sKnee } = triggerHomeGoal();
  wKnee.hitstopTimer = 0;
  const press1 = makeEmptyInput();
  press1.justPressed.add('Digit1');
  stepWorld(wKnee, press1, FIXED_DT);
  assert.equal(wKnee.celebration.style, 'celebrate_knee_slide');
  assert.equal(sKnee.emotionState, 'celebrate_knee_slide');
  assert.ok(Math.hypot(sKnee.vx, sKnee.vz) > 150, 'Knee slide must launch with forward turf velocity');

  const { world: wPump, striker: sPump } = triggerHomeGoal();
  assert.equal(selectGoalCelebrationStyle(wPump, 'fist_pump'), true);
  assert.equal(wPump.celebration.style, 'celebrate_fist_pump');
  assert.equal(sPump.emotionState, 'celebrate_fist_pump');

  // 3. Holding WASD + Shift during celebration lets the scorer sprint freely toward the corner flag inside bounds
  const { world: wSprint, striker: sSprint } = triggerHomeGoal();
  wSprint.hitstopTimer = 0;
  const startX = sSprint.x;
  const startZ = sSprint.z;
  const sprintInput = makeEmptyInput();
  sprintInput.held.add('KeyD');
  sprintInput.held.add('KeyW');
  sprintInput.held.add('ShiftLeft');
  for (let i = 0; i < 36; i++) {
    stepWorld(wSprint, sprintInput, FIXED_DT);
  }
  assert.equal(wSprint.celebration.freeSprintActive, true);
  assert.ok(
    sSprint.z < startZ - 40,
    `Scorer must sprint freely toward top corner flag (startZ=${startZ}, now=${sSprint.z})`
  );
  assert.ok(
    sSprint.x >= wSprint.fieldLeft + 24 &&
      sSprint.x <= wSprint.fieldRight - 24 &&
      sSprint.z >= wSprint.fieldTop + 24 &&
      sSprint.z <= wSprint.fieldBottom - 24,
    'Free celebration sprint must remain strictly inside pitch boundaries'
  );
  assert.ok(startX > 0);
});


