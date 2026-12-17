export type GameState = 'title' | 'playing' | 'paused' | 'halftime' | 'gameover';

export type MatchPhase =
  | 'LIVE_PLAY'
  | 'FREE_KICK'
  | 'GOAL_KICK'
  | 'CORNER_KICK'
  | 'THROW_IN'
  | 'PENALTY'
  | 'VAR_CHECK'
  | 'GOAL_CELEBRATION'
  | 'GOAL_REPLAY'
  | 'HALF_TIME'
  | 'FULL_TIME';

export type WeatherPreset = 'daylight' | 'sunset' | 'night' | 'rain';

export type MatchBallPreset = 'classic' | 'champions' | 'hivis_winter';

export type ReplayCameraAngle = 'behind_net' | 'touchline';

export type CommentaryCategory =
  | 'general'
  | 'goal'
  | 'hat_trick'
  | 'woodwork'
  | 'last_minute_winner'
  | 'red_card'
  | 'yellow_card'
  | 'var_check'
  | 'save';

export interface CommentaryEntry {
  id: number;
  minuteText: string;
  text: string;
  category: CommentaryCategory;
  accentColor: string;
  timer: number;
}

export interface ReplayPlayerTransform {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  facingX: number;
  facingZ: number;
  gaitPhase: number;
  kickSwingTimer: number;
  tackleState: 'none' | 'windup' | 'active' | 'recovery';
  emotionState: PlayerEmotionState;
  telegraphType: 'none' | 'power_shot' | 'slide_tackle' | 'keeper_dive';
  telegraphTargetZ: number;
}

export interface ReplayFrame {
  ballX: number;
  ballY: number;
  ballZ: number;
  ballVx: number;
  ballVy: number;
  ballVz: number;
  ballRollX: number;
  ballRollZ: number;
  ballOwnerId: string | null;
  netRippleLeft: number;
  netRippleRight: number;
  netImpactLeftY: number;
  netImpactLeftZ: number;
  netImpactRightY: number;
  netImpactRightZ: number;
  players: ReplayPlayerTransform[];
  refX: number;
  refY: number;
  refZ: number;
  refFacingX: number;
  refFacingZ: number;
  refGaitPhase: number;
}

export interface GoalReplayState {
  active: boolean;
  frames: ReplayFrame[];
  playhead: number;
  playbackRate: number; // 0.5x slow motion
  cameraAngle: ReplayCameraAngle;
  scoringTeam: TeamId;
  scorerName: string;
  scorerNumber: number;
  shotSpeedKph: number;
  targetGoalX: number;
  minuteText: string;
}

export interface VarCheckState {
  active: boolean;
  timer: number;
  duration: number; // 3.0s suspense check
  checkType: 'tight_offside' | 'borderline_penalty';
  decision: 'goal_awarded' | 'no_goal_offside' | 'penalty_awarded' | 'play_on';
  decisionRevealed: boolean;
  incidentX: number;
  incidentZ: number;
  defenderLineX: number;
  attackerLineX: number;
  subjectPlayerId: string;
  subjectPlayerName: string;
  subjectTeam: TeamId;
  pendingGoalSpeedKph: number;
}

export type TeamId = 'home' | 'away';

export type PlayerRole = 'GK' | 'DEF' | 'MID' | 'WNG' | 'STR';

export type AIArchetype =
  | 'sweeper_keeper'
  | 'pressing_stopper'
  | 'playmaker_orbit'
  | 'rapid_winger'
  | 'clinical_striker';

export type TeamMentality = 'defensive' | 'balanced' | 'attacking';

export type CameraMode = 'broadcast' | 'player';

export type PlayerEmotionState =
  | 'none'
  | 'celebrate_knee_slide'
  | 'celebrate_airplane'
  | 'celebrate_fist_pump'
  | 'celebrate_shush'
  | 'celebrate_huddle'
  | 'concede_slump'
  | 'missed_disbelief'
  | 'foul_tumble'
  | 'card_protest';

export type CrowdEmotionState =
  | 'CALM'
  | 'TENSE'
  | 'GOAL_HOME'
  | 'GOAL_AWAY'
  | 'FOUL_BOO';

export type LedBannerMode =
  | 'DEFAULT'
  | 'GOAL_HOME'
  | 'GOAL_AWAY'
  | 'YELLOW_CARD'
  | 'RED_CARD'
  | 'PENALTY'
  | 'VAR_CHECK';

export type JerseyPattern =
  | 'solid'
  | 'vertical_stripes'
  | 'hoops'
  | 'diagonal_sash';

export interface KitColors {
  id: string;
  name: string;
  shortName: string;
  primary: string;
  secondary: string;
  shortsColor: string;
  accent: string;
  gkPrimary: string;
  pattern: JerseyPattern;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * Full-Scale FIFA 3D Coordinate System (~2.0x expanded arena):
 * - x: Pitch length (left goal at fieldLeft=140, right goal at fieldRight=2260, center=1200, total pitchWidth=2400)
 * - y: Vertical height above the turf (ground = 0, crossbar = goalHeight = 60)
 * - z: Pitch width / depth (far touchline at fieldTop=110, near touchline at fieldBottom=1330, center=720, total pitchDepth=1440)
 */
export interface PlayerEntity {
  id: string;
  team: TeamId;
  number: number;
  name: string;
  role: PlayerRole;
  archetype: AIArchetype;
  x: number;
  y: number; // Vertical height (jump / hop / keeper dive off turf)
  z: number; // Ground plane depth coordinate
  vx: number;
  vy: number;
  vz: number;
  facingX: number;
  facingZ: number;
  headLookX: number;
  headLookZ: number;
  homeX: number;
  homeZ: number;
  baseSpeed: number;
  stamina: number;
  ghostStamina: number;
  isSprinting: boolean;
  // Gait, kick swing & squash-and-stretch animation
  gaitPhase: number;
  kickSwingTimer: number;
  scaleX: number;
  scaleY: number;
  hitFlashTimer: number;
  // Slide tackle state machine (windup -> active -> recovery)
  tackleState: 'none' | 'windup' | 'active' | 'recovery';
  tackleTimer: number;
  tackleDirX: number;
  tackleDirZ: number;
  tackleResolved: boolean;
  // AI attack/shot windup telegraph & reactive goalkeeper dive state
  telegraphType: 'none' | 'power_shot' | 'slide_tackle' | 'keeper_dive';
  telegraphTimer: number;
  telegraphMax: number;
  telegraphTargetX: number;
  telegraphTargetZ: number;
  // Stun / stumble timer when dispossessed
  stunTimer: number;
  // Expressive emotion & celebration state machine
  emotionState: PlayerEmotionState;
  emotionTimer: number;
  // Discipline, Goals & Card status
  goalsScored: number;
  foulsCommitted: number;
  yellowCards: number;
  redCard: boolean;
  sentOff: boolean; // True when red-carded and excluded from active play
}

export interface RefereeEntity {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  facingX: number;
  facingZ: number;
  gaitPhase: number;
  actionState: 'follow' | 'whistle_arm' | 'card_cutscene';
  actionTimer: number;
  cardShown: 'none' | 'yellow' | 'red';
  targetOffenderId: string | null;
  pointDirX: number;
  pointDirZ: number;
}

export interface CardCutsceneState {
  active: boolean;
  timer: number;
  cardType: 'yellow' | 'red';
  offenderId: string;
  offenderName: string;
  offenderNumber: number;
  offenderTeam: TeamId;
  victimId: string;
  reason: string;
  foulX: number;
  foulZ: number;
  isPenalty: boolean;
  awardedTeam: TeamId;
}

export interface SetPieceState {
  active: boolean;
  type:
    | 'free_kick'
    | 'penalty'
    | 'goal_kick'
    | 'corner_kick'
    | 'throw_in';
  team: TeamId;
  takerId: string;
  x: number;
  z: number;
  timer: number;
  aimDirX: number;
  aimDirZ: number;
}

export interface BroadcastPopup {
  id: number;
  type:
    | 'goal'
    | 'yellow_card'
    | 'red_card'
    | 'free_kick'
    | 'penalty'
    | 'goal_kick'
    | 'corner_kick'
    | 'halftime'
    | 'var_check';
  title: string;
  subtitle: string;
  detail: string;
  minuteText: string;
  team: TeamId;
  timer: number;
}

export interface BallEntity {
  x: number;
  y: number; // Vertical height above turf (y >= 0)
  z: number; // Ground plane Z coordinate
  vx: number;
  vy: number; // Vertical velocity
  vz: number; // Ground plane Z velocity
  spin: number; // Magnus curve spin around Y axis
  rollX: number; // 3D rolling rotation angle around X axis
  rollZ: number; // 3D rolling rotation angle around Z axis
  ownerId: string | null;
  lastTouchTeam: TeamId | null;
  lastTouchPlayerName: string;
  lastTouchPlayerId: string | null;
  trail: { x: number; y: number; z: number; alpha: number }[];
}

export interface Particle {
  active: boolean;
  x: number;
  y: number; // Vertical height
  z: number; // Ground plane Z
  vx: number;
  vy: number;
  vz: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  shape: 'circle' | 'blade' | 'spark';
}

export interface MatchStats {
  homeScore: number;
  awayScore: number;
  homeShots: number;
  awayShots: number;
  homeShotsOnTarget: number;
  awayShotsOnTarget: number;
  homePassesCompleted: number;
  homePassesAttempted: number;
  awayPassesCompleted: number;
  awayPassesAttempted: number;
  homeTacklesWon: number;
  awayTacklesWon: number;
  homePossessionFrames: number;
  awayPossessionFrames: number;
  bestGoalMargin: number;
  homeFouls: number;
  awayFouls: number;
  homeYellowCards: number;
  awayYellowCards: number;
  homeRedCards: number;
  awayRedCards: number;
}

export interface GoalCelebration {
  active: boolean;
  timer: number;
  promptTimer: number; // 2.0s interactive picker window right after a home goal
  choiceMade: boolean;
  freeSprintActive: boolean;
  scoringTeam: TeamId;
  scorerId: string;
  scorerName: string;
  scorerNumber: number;
  shotSpeedKph: number;
  style:
    | 'celebrate_knee_slide'
    | 'celebrate_airplane'
    | 'celebrate_fist_pump'
    | 'celebrate_shush';
}

export interface InputState {
  held: Set<string>;
  justPressed: Set<string>;
  justReleased: Set<string>;
  mouseX: number;
  mouseY: number;
  mouseWorldX: number;
  mouseWorldZ: number;
  mouseDown: boolean;
  mouseJustPressed: boolean;
  mouseJustReleased: boolean;
  useMouseAim: boolean;
}

export interface SimulationEvents {
  onKickLight?: (impulseSpeed?: number) => void;
  onPass?: (impulseSpeed?: number) => void;
  onPowerShot?: (powerRatio: number) => void;
  onPostHit?: () => void;
  onNetSwish?: (impactSpeed?: number) => void;
  onTurfBounce?: (impactVy: number, isRain: boolean) => void;
  onTackle?: (isRain?: boolean) => void;
  onTackleHit?: (impulseSpeed?: number) => void;
  onGoal?: (team: TeamId) => void;
  onWhistle?: () => void;
  onHalfTime?: () => void;
  onFoulWhistle?: () => void;
  onCrowdBoo?: () => void;
  onCrowdGasp?: () => void;
  onSave?: (impulseSpeed?: number) => void;
  onVarCheckStart?: () => void;
  onVarDecision?: (confirmed: boolean) => void;
  onCommentary?: (text: string, category: CommentaryCategory) => void;
}

export interface WorldState {
  pitchWidth: number; // X dimension (2400)
  pitchDepth: number; // Z dimension (1440)
  fieldLeft: number; // 140
  fieldRight: number; // 2260
  fieldTop: number; // Z min (110)
  fieldBottom: number; // Z max (1330)
  goalTop: number; // Z top post (620)
  goalBottom: number; // Z bottom post (820)
  goalDepth: number; // 56
  goalHeight: number; // Crossbar height Y (60)
  players: PlayerEntity[];
  referee: RefereeEntity;
  ball: BallEntity;
  activePlayerId: string;
  nextSwitchTargetId: string | null;
  targetedTeammateId: string | null;
  passTargetId?: string | null;
  passAssistTimer?: number;
  mentality: TeamMentality;
  cameraMode: CameraMode;
  weather: WeatherPreset;
  ballPreset: MatchBallPreset;
  // Strict Match State Machine & Halves
  matchPhase: MatchPhase;
  half: 1 | 2;
  sidesSwapped: boolean;
  // Shot charging
  isChargingShot: boolean;
  shotCharge: number; // 0 to 1
  shotBufferTimer: number;
  passBufferTimer: number;
  throughBufferTimer: number;
  tackleBufferTimer: number;
  // Match clock
  matchDurationSeconds: number;
  elapsedSeconds: number;
  stoppageSeconds: number;
  kickoffGraceTimer: number;
  possessionShieldTimer: number;
  possessionLockTimer: number;
  // Juice & feel
  hitstopTimer: number;
  cameraTrauma: number;
  cameraX: number;
  cameraZ: number;
  cameraZoomBoost: number;
  netRippleLeft: number;
  netRippleRight: number;
  netImpactLeftY: number;
  netImpactLeftZ: number;
  netImpactRightY: number;
  netImpactRightZ: number;
  // Celebrations, Replays, VAR Checks, Fouls, Cards, Set Pieces & Audience Emotions
  celebration: GoalCelebration;
  replayBuffer: ReplayFrame[];
  goalReplay: GoalReplayState;
  varCheck: VarCheckState;
  varCheckCount: number;
  cardCutscene: CardCutsceneState;
  setPiece: SetPieceState;
  crowdEmotion: CrowdEmotionState;
  crowdEmotionTimer: number;
  ledBannerMode: LedBannerMode;
  ledBannerTimer: number;
  broadcastPopup: BroadcastPopup | null;
  popupSeq: number;
  commentaryLog: CommentaryEntry[];
  latestCommentary: CommentaryEntry | null;
  commentarySeq: number;
  outBannerText: string | null;
  outBannerTimer: number;
  stats: MatchStats;
  particles: Particle[];
  particleCursor: number;
  difficulty: 'club' | 'pro' | 'champion';
  homeKit: KitColors;
  awayKit: KitColors;
}
