/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { HudSnapshot, MatchHud } from './components/MatchHud';
import { LockerRoomModal } from './components/LockerRoomModal';
import { PitchCanvas } from './components/PitchCanvas';
import { StatusModal } from './components/StatusModal';
import { TitleScreen } from './components/TitleScreen';
import { preloadFootballerModel } from './components/footballerModelLoader';
import {
  createInitialWorld,
  executePass,
  executeShot,
  getPossessionPercentages,
  initiateSlideTackle,
  KIT_PRESETS,
  pickHighContrastOpponentKit,
  selectGoalCelebrationStyle,
  startSecondHalf,
  switchActivePlayer,
  toggleCameraMode,
  toggleReplayCameraAngle,
} from './game/physics';
import {
  captureWorldSnapshot,
  createFramePacerState,
  createWorldInterpolationBuffer,
  evaluateFramePacingQuality,
  resetFramePacerState,
  stepWorldWithPacer,
  type FramePacerState,
  type PacedStepResult,
  type WorldInterpolationBuffer,
} from './game/framePacer';
import { evaluateGameplayQualityJudge } from './game/gameplayJudge';
import { soundEngine } from './game/sound';
import {
  GameState,
  InputState,
  KitColors,
  MatchBallPreset,
  SimulationEvents,
  TeamMentality,
  WeatherPreset,
  WorldState,
} from './game/types';

function createHudSnapshot(world: WorldState): HudSnapshot {
  const active =
    world.players.find((p) => p.id === world.activePlayerId && !p.sentOff) ??
    world.players.find((p) => !p.sentOff) ??
    world.players[0];
  const owner =
    world.players.find((p) => p.id === world.ball.ownerId) ?? null;
  const possession = getPossessionPercentages(world);

  return {
    homeScore: world.stats.homeScore,
    awayScore: world.stats.awayScore,
    homeYellowCards: world.stats.homeYellowCards,
    awayYellowCards: world.stats.awayYellowCards,
    homeRedCards: world.stats.homeRedCards,
    awayRedCards: world.stats.awayRedCards,
    elapsedSeconds: world.elapsedSeconds,
    matchDurationSeconds: world.matchDurationSeconds,
    half: world.half,
    matchPhase: world.matchPhase,
    weather: world.weather,
    activePlayerName: active.name,
    activePlayerNumber: active.number,
    activePlayerRole: active.role,
    stamina: active.stamina,
    ghostStamina: active.ghostStamina,
    isSprinting: active.isSprinting,
    shotCharge: world.shotCharge,
    isChargingShot: world.isChargingShot,
    cameraMode: world.cameraMode,
    teamHasBall: owner?.team === 'home',
    mentality: world.mentality,
    homePossession: possession.home,
    celebration: { ...world.celebration },
    cardCutscene: { ...world.cardCutscene },
    goalReplay: { ...world.goalReplay },
    varCheck: { ...world.varCheck },
    latestCommentary: world.latestCommentary
      ? { ...world.latestCommentary }
      : null,
    broadcastPopup: world.broadcastPopup ? { ...world.broadcastPopup } : null,
    outBannerText: world.outBannerText,
  };
}

export default function App() {
  const initialAutostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const [gameState, setGameState] = useState<GameState>(
    initialAutostart ? 'playing' : 'title'
  );
  const gameStateRef = useRef<GameState>(
    initialAutostart ? 'playing' : 'title'
  );

  const [homeKit, setHomeKit] = useState<KitColors>(KIT_PRESETS[0]);
  const [awayKit, setAwayKit] = useState<KitColors>(() =>
    pickHighContrastOpponentKit(KIT_PRESETS[0])
  );
  const [difficulty, setDifficulty] =
    useState<WorldState['difficulty']>('pro');
  const [weather, setWeather] = useState<WeatherPreset>('night');
  const [ballPreset, setBallPreset] = useState<MatchBallPreset>('classic');
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isLockerRoomOpen, setIsLockerRoomOpen] = useState<boolean>(false);
  const isLockerRoomOpenRef = useRef<boolean>(false);
  isLockerRoomOpenRef.current = isLockerRoomOpen;

  const [isTitleControlsOpen, setIsTitleControlsOpen] =
    useState<boolean>(false);
  const isTitleControlsOpenRef = useRef<boolean>(false);
  isTitleControlsOpenRef.current = isTitleControlsOpen;

  const [isLaunchingMatch, setIsLaunchingMatch] = useState<boolean>(false);
  const isLaunchingMatchRef = useRef<boolean>(false);
  const launchTimeoutRef = useRef<number | null>(null);

  const [modelLoadState, setModelLoadState] = useState<
    'loading' | 'ready' | 'fallback'
  >('loading');
  const [modelLoadProgress, setModelLoadProgress] = useState<number>(0);
  const [modelClipNames, setModelClipNames] = useState<string[]>([]);

  useEffect(() => {
    let mounted = true;
    preloadFootballerModel(undefined, (pct) => {
      if (mounted) setModelLoadProgress(pct);
    }).then((asset) => {
      if (!mounted) return;
      if (asset) {
        setModelLoadState('ready');
        setModelLoadProgress(100);
        setModelClipNames(asset.clipNames);
      } else {
        setModelLoadState('fallback');
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const worldRef = useRef<WorldState>(
    createInitialWorld({
      homeKit: KIT_PRESETS[0],
      awayKit: pickHighContrastOpponentKit(KIT_PRESETS[0]),
      difficulty: 'pro',
      weather: 'night',
      ballPreset: 'classic',
    })
  );

  const inputRef = useRef<InputState>({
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
  });

  const [hud, setHud] = useState<HudSnapshot>(() =>
    createHudSnapshot(worldRef.current)
  );
  const hudRef = useRef<HudSnapshot>(hud);
  hudRef.current = hud;
  const hudSyncAccumRef = useRef<number>(0);
  const framePacerRef = useRef<FramePacerState>(createFramePacerState());
  const interpBufRef = useRef<WorldInterpolationBuffer>(
    createWorldInterpolationBuffer()
  );

  // Sync Locker Room open state to document.body.dataset so PitchCanvas yields 100% of GPU when Locker Room is open
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.body.dataset.lockerOpen =
        gameState === 'title' && isLockerRoomOpen ? 'true' : 'false';
    }
  }, [gameState, isLockerRoomOpen]);

  // Wire Simulation Events to Procedural Web Audio Engine (with micro-detail foley, VAR sonar, & voice commentary)
  const simEventsRef = useRef<SimulationEvents>({
    onKickLight: (speed) => soundEngine.playPassKick(speed),
    onPass: (speed) => soundEngine.playPassKick(speed),
    onPowerShot: (ratio) => soundEngine.playPowerShot(ratio),
    onPostHit: () => soundEngine.playPostClang(),
    onNetSwish: (speed) => soundEngine.playNetSwish(speed),
    onTurfBounce: (vy, isRain) => soundEngine.playTurfBounce(vy, isRain),
    onTackle: (isRain) => soundEngine.playSlideTackle(isRain),
    onTackleHit: (speed) => soundEngine.playPassKick(speed ?? 480),
    onGoal: (team) => soundEngine.playGoalRoar(team === 'home'),
    onWhistle: () => soundEngine.playWhistle(false),
    onFoulWhistle: () => soundEngine.playFoulWhistle(),
    onCrowdBoo: () => soundEngine.playCrowdBoo(),
    onCrowdGasp: () => soundEngine.playCrowdGasp(),
    onSave: (speed) => soundEngine.playGloveSave(speed ?? 520),
    onVarCheckStart: () => soundEngine.playVarCheckStart(),
    onVarDecision: (confirmed) => soundEngine.playVarDecision(confirmed),
  });

  // Sync game state to document.body.dataset.state immediately
  const updateGameState = useCallback((nextState: GameState) => {
    gameStateRef.current = nextState;
    if (typeof document !== 'undefined') {
      document.body.dataset.state = nextState;
    }
    if (nextState !== 'playing') {
      soundEngine.syncAmbience(false, 0, false);
    }
    setGameState(nextState);
  }, []);

  useEffect(() => {
    document.body.dataset.state = gameStateRef.current;
    if (typeof window !== 'undefined') {
      (
        window as unknown as {
          __gameplayQualityJudge?: typeof evaluateGameplayQualityJudge;
          __framePacingJudge?: typeof evaluateFramePacingQuality;
          __getLockerRoomMusicState?: () => ReturnType<
            typeof soundEngine.getLockerRoomMusicState
          >;
        }
      ).__gameplayQualityJudge = evaluateGameplayQualityJudge;
      (
        window as unknown as {
          __framePacingJudge?: typeof evaluateFramePacingQuality;
        }
      ).__framePacingJudge = evaluateFramePacingQuality;
      (
        window as unknown as {
          __getLockerRoomMusicState?: () => ReturnType<
            typeof soundEngine.getLockerRoomMusicState
          >;
        }
      ).__getLockerRoomMusicState = () => soundEngine.getLockerRoomMusicState();
    }
  }, []);

  const clearInputs = useCallback(() => {
    const inp = inputRef.current;
    inp.held.clear();
    inp.justPressed.clear();
    inp.justReleased.clear();
    inp.mouseDown = false;
    inp.mouseJustPressed = false;
    inp.mouseJustReleased = false;
  }, []);

  const handleStartNewMatch = useCallback(
    (overrideHomeKit?: KitColors) => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      clearInputs();
      resetFramePacerState(framePacerRef.current);
      const activeHome =
        overrideHomeKit && typeof overrideHomeKit.primary === 'string'
          ? overrideHomeKit
          : homeKit;
      const chosenAway = pickHighContrastOpponentKit(activeHome, KIT_PRESETS);
      setAwayKit(chosenAway);

      const prevCamera = worldRef.current.cameraMode;
      worldRef.current = createInitialWorld({
        homeKit: activeHome,
        awayKit: chosenAway,
        difficulty,
        weather,
        ballPreset,
      });
      worldRef.current.cameraMode = prevCamera;
      captureWorldSnapshot(interpBufRef.current, worldRef.current);
      setHud(createHudSnapshot(worldRef.current));
      updateGameState('playing');
      soundEngine.playWhistle(false);
      soundEngine.syncAmbience(true, 0.25, weather === 'rain');
    },
    [homeKit, difficulty, weather, ballPreset, clearInputs, updateGameState]
  );

  const handleKickOffFromTitle = useCallback(() => {
    if (isLaunchingMatchRef.current || gameStateRef.current !== 'title') {
      return;
    }
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    soundEngine.unlockFromUserGesture();
    setIsTitleControlsOpen(false);
    setIsLockerRoomOpen(true);
  }, []);

  useEffect(() => {
    return () => {
      if (launchTimeoutRef.current !== null) {
        window.clearTimeout(launchTimeoutRef.current);
      }
    };
  }, []);

  const handleResumeMatch = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    clearInputs();
    resetFramePacerState(framePacerRef.current);
    captureWorldSnapshot(interpBufRef.current, worldRef.current);
    updateGameState('playing');
    soundEngine.syncAmbience(
      true,
      0.25,
      worldRef.current.weather === 'rain'
    );
  }, [clearInputs, updateGameState]);

  const handleStartSecondHalf = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    clearInputs();
    resetFramePacerState(framePacerRef.current);
    startSecondHalf(worldRef.current, simEventsRef.current);
    captureWorldSnapshot(interpBufRef.current, worldRef.current);
    setHud(createHudSnapshot(worldRef.current));
    updateGameState('playing');
    soundEngine.syncAmbience(
      true,
      0.3,
      worldRef.current.weather === 'rain'
    );
  }, [clearInputs, updateGameState]);

  const handlePauseMatch = useCallback(() => {
    clearInputs();
    resetFramePacerState(framePacerRef.current);
    updateGameState('paused');
  }, [clearInputs, updateGameState]);

  const handleReturnTitle = useCallback(() => {
    clearInputs();
    resetFramePacerState(framePacerRef.current);
    updateGameState('title');
  }, [clearInputs, updateGameState]);

  const handleToggleMute = useCallback(() => {
    const nextMuted = soundEngine.toggleMute();
    setIsMuted(nextMuted);
  }, []);

  const handleSelectHomeKit = useCallback((kit: KitColors) => {
    setHomeKit(kit);
    const contrastingAway = pickHighContrastOpponentKit(kit, KIT_PRESETS);
    setAwayKit(contrastingAway);
    worldRef.current.homeKit = kit;
    worldRef.current.awayKit = contrastingAway;
    setHud(createHudSnapshot(worldRef.current));
  }, []);

  const handleSaveCustomKit = useCallback(
    (customKit: KitColors) => {
      handleSelectHomeKit(customKit);
      setIsLockerRoomOpen(false);
    },
    [handleSelectHomeKit]
  );

  const handlePlayWithCustomKit = useCallback(
    (customKit: KitColors) => {
      handleSelectHomeKit(customKit);
      setIsLockerRoomOpen(false);
      setIsTitleControlsOpen(false);
      handleStartNewMatch(customKit);
    },
    [handleSelectHomeKit, handleStartNewMatch]
  );

  const handleSelectDifficulty = useCallback(
    (diff: WorldState['difficulty']) => {
      setDifficulty(diff);
      worldRef.current.difficulty = diff;
    },
    []
  );

  const handleSelectWeather = useCallback((nextWeather: WeatherPreset) => {
    setWeather(nextWeather);
    worldRef.current.weather = nextWeather;
    setHud(createHudSnapshot(worldRef.current));
  }, []);

  const handleSelectBallPreset = useCallback((nextBall: MatchBallPreset) => {
    setBallPreset(nextBall);
    worldRef.current.ballPreset = nextBall;
  }, []);

  const handleCycleWeather = useCallback(() => {
    const order: WeatherPreset[] = ['daylight', 'sunset', 'night', 'rain'];
    const currentIdx = order.indexOf(worldRef.current.weather);
    const nextWeather = order[(currentIdx + 1) % order.length];
    setWeather(nextWeather);
    worldRef.current.weather = nextWeather;
    setHud(createHudSnapshot(worldRef.current));
    if (gameStateRef.current === 'playing') {
      soundEngine.syncAmbience(true, 0.28, nextWeather === 'rain');
    }
  }, []);

  const handleSetMentality = useCallback((mentality: TeamMentality) => {
    worldRef.current.mentality = mentality;
    setHud(createHudSnapshot(worldRef.current));
  }, []);

  const handleSelectCelebration = useCallback(
    (choice: 'knee_slide' | 'fist_pump' | 'shush') => {
      if (selectGoalCelebrationStyle(worldRef.current, choice)) {
        setHud(createHudSnapshot(worldRef.current));
      }
    },
    []
  );

  // Trigger on-screen HUD action buttons (Pass, Through/Lob, Shoot, Tackle, Switch, Camera)
  const handleTriggerAction = useCallback(
    (
      action:
        | 'pass'
        | 'through'
        | 'shoot'
        | 'tackle'
        | 'switch'
        | 'sprint'
        | 'camera'
    ) => {
      if (gameStateRef.current !== 'playing') return;
      const world = worldRef.current;
      const active =
        world.players.find((p) => p.id === world.activePlayerId && !p.sentOff) ??
        world.players.find((p) => !p.sentOff) ??
        world.players[0];

      if (action === 'camera') {
        if (world.goalReplay.active) {
          toggleReplayCameraAngle(world);
        } else {
          toggleCameraMode(world);
        }
        setHud(createHudSnapshot(world));
        return;
      }

      if (action === 'switch') {
        switchActivePlayer(world);
        setHud(createHudSnapshot(world));
        return;
      }

      const aimX = world.setPiece.active
        ? world.setPiece.aimDirX
        : active.facingX;
      const aimZ = world.setPiece.active
        ? world.setPiece.aimDirZ
        : active.facingZ;

      const distToBall = Math.hypot(
        active.x - world.ball.x,
        active.z - world.ball.z
      );
      if (
        world.ball.ownerId === null &&
        active.stunTimer <= 0 &&
        world.ball.y <= 38 &&
        distToBall <= 48 &&
        (action === 'pass' || action === 'through' || action === 'shoot')
      ) {
        world.ball.ownerId = active.id;
        world.ball.lastTouchTeam = active.team;
        world.ball.lastTouchPlayerName = active.name;
        world.ball.lastTouchPlayerId = active.id;
      }

      if (action === 'pass') {
        if (world.ball.ownerId === active.id) {
          executePass(
            world,
            active,
            aimX,
            aimZ,
            false,
            simEventsRef.current
          );
          if (world.setPiece.active) {
            world.setPiece.active = false;
            world.matchPhase = 'LIVE_PLAY';
          }
        } else {
          switchActivePlayer(world);
        }
      } else if (action === 'through') {
        if (world.ball.ownerId === active.id) {
          executePass(
            world,
            active,
            aimX,
            aimZ,
            true,
            simEventsRef.current
          );
          if (world.setPiece.active) {
            world.setPiece.active = false;
            world.matchPhase = 'LIVE_PLAY';
          }
        }
      } else if (action === 'shoot') {
        if (world.ball.ownerId === active.id) {
          executeShot(
            world,
            active,
            aimX,
            aimZ,
            0.78,
            simEventsRef.current
          );
          if (world.setPiece.active) {
            world.setPiece.active = false;
            world.matchPhase = 'LIVE_PLAY';
          }
        }
      } else if (action === 'tackle') {
        if (!world.setPiece.active) {
          initiateSlideTackle(
            world,
            active,
            active.facingX,
            active.facingZ,
            simEventsRef.current
          );
        }
      }
      setHud(createHudSnapshot(world));
    },
    []
  );

  // Unified Window Keyboard & Blur Event Hub (supports Shift+Key combinations cleanly while running)
  useEffect(() => {
    const resolveCanonicalKeyCode = (e: KeyboardEvent): string => {
      if (e.code) return e.code;
      const k = (e.key || '').toLowerCase();
      const map: Record<string, string> = {
        w: 'KeyW',
        a: 'KeyA',
        s: 'KeyS',
        d: 'KeyD',
        j: 'KeyJ',
        u: 'KeyU',
        k: 'KeyK',
        l: 'KeyL',
        q: 'KeyQ',
        e: 'KeyE',
        f: 'KeyF',
        c: 'KeyC',
        v: 'KeyV',
        m: 'KeyM',
        p: 'KeyP',
        ' ': 'Space',
        '1': 'Digit1',
        '2': 'Digit2',
        '3': 'Digit3',
      };
      return map[k] || e.code;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      const code = resolveCanonicalKeyCode(e);

      if (code === 'KeyM') {
        e.preventDefault();
        handleToggleMute();
        return;
      }

      if (isLockerRoomOpenRef.current) {
        return;
      }

      if (gameStateRef.current === 'title') {
        if (isTitleControlsOpenRef.current) {
          if (code === 'Escape' || code === 'KeyH') {
            e.preventDefault();
            setIsTitleControlsOpen(false);
          }
          return;
        }
        if (code === 'KeyH') {
          e.preventDefault();
          setIsTitleControlsOpen(true);
          return;
        }
        if (code === 'Enter' || code === 'Space') {
          e.preventDefault();
          handleKickOffFromTitle();
        }
        return;
      }

      if (gameStateRef.current === 'halftime') {
        if (code === 'Enter' || code === 'Space') {
          e.preventDefault();
          handleStartSecondHalf();
        }
        return;
      }

      if (gameStateRef.current === 'gameover') {
        if (code === 'Enter' || code === 'Space') {
          e.preventDefault();
          handleStartNewMatch();
        }
        return;
      }

      if (code === 'Escape' || code === 'KeyP') {
        e.preventDefault();
        if (gameStateRef.current === 'playing') {
          handlePauseMatch();
        } else if (gameStateRef.current === 'paused') {
          handleResumeMatch();
        }
        return;
      }

      if (gameStateRef.current !== 'playing') return;

      if (
        code === 'Space' ||
        code === 'Enter' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Tab' ||
        code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD' ||
        code === 'KeyJ' ||
        code === 'KeyU' ||
        code === 'KeyK' ||
        code === 'KeyL' ||
        code === 'KeyQ' ||
        code === 'KeyE' ||
        code === 'KeyF' ||
        code === 'KeyC' ||
        code === 'KeyV'
      ) {
        e.preventDefault();
      }

      const inp = inputRef.current;
      if (!inp.held.has(code)) {
        inp.justPressed.add(code);
      }
      inp.held.add(code);
      if (
        code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD' ||
        code.startsWith('Arrow')
      ) {
        inp.useMouseAim = false;
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const code = resolveCanonicalKeyCode(e);
      const inp = inputRef.current;
      inp.held.delete(code);
      inp.justReleased.add(code);
    };

    const handleWindowBlur = () => {
      clearInputs();
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        clearInputs();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [
    clearInputs,
    handleKickOffFromTitle,
    handlePauseMatch,
    handleResumeMatch,
    handleStartNewMatch,
    handleStartSecondHalf,
    handleToggleMute,
  ]);

  // Frame Step Callback from isolated 3D WebGL PitchCanvas (runs FramePacer with sub-frame render interpolation & anti-2X hitch protection)
  const handleStepFrame = useCallback(
    (rawDt: number): PacedStepResult | null => {
      if (gameStateRef.current !== 'playing') {
        return null;
      }

      const world = worldRef.current;
      const input = inputRef.current;

      const result = stepWorldWithPacer(
        world,
        input,
        rawDt,
        framePacerRef.current,
        interpBufRef.current,
        simEventsRef.current
      );

      // Sync continuous procedural Web Audio stadium murmur + rain downpour layer (and suspenseful hush during VAR checks)
      const excitementLevel = world.varCheck.active
        ? 0.05
        : world.celebration.active ||
            world.goalReplay.active ||
            world.cardCutscene.active
          ? 1.0
          : world.crowdEmotion === 'TENSE'
            ? 0.75
            : 0.25;
      soundEngine.syncAmbience(
        true,
        excitementLevel,
        world.weather === 'rain'
      );

      if (result.isHalfTime) {
        setHud(createHudSnapshot(world));
        updateGameState('halftime');
        return result;
      }

      if (result.isMatchOver) {
        soundEngine.playWhistle(true);
        setHud(createHudSnapshot(world));
        updateGameState('gameover');
        return result;
      }

      const prevHud = hudRef.current;
      hudSyncAccumRef.current += result.conditionedDt;
      if (
        hudSyncAccumRef.current >= 0.14 ||
        world.celebration.active !== prevHud.celebration.active ||
        world.cardCutscene.active !== prevHud.cardCutscene.active ||
        world.goalReplay.active !== prevHud.goalReplay.active ||
        world.goalReplay.cameraAngle !== prevHud.goalReplay.cameraAngle ||
        world.varCheck.active !== prevHud.varCheck.active ||
        world.varCheck.decisionRevealed !== prevHud.varCheck.decisionRevealed ||
        (world.latestCommentary?.id ?? 0) !== (prevHud.latestCommentary?.id ?? 0) ||
        world.matchPhase !== prevHud.matchPhase ||
        world.half !== prevHud.half ||
        (world.broadcastPopup?.id ?? 0) !== (prevHud.broadcastPopup?.id ?? 0) ||
        world.stats.homeScore !== prevHud.homeScore ||
        world.stats.awayScore !== prevHud.awayScore ||
        world.cameraMode !== prevHud.cameraMode ||
        world.isChargingShot !== prevHud.isChargingShot ||
        Math.abs(world.shotCharge - prevHud.shotCharge) > 0.05
      ) {
        hudSyncAccumRef.current = 0;
        const nextHud = createHudSnapshot(world);
        hudRef.current = nextHud;
        setHud(nextHud);
      }

      return result;
    },
    [updateGameState]
  );

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#060A12] select-none font-sans">
      {/* Isolated 3D Three.js WebGL Stadium & Pitch Surface */}
      <PitchCanvas
        worldRef={worldRef}
        inputRef={inputRef}
        interpBufRef={interpBufRef}
        onStepFrame={handleStepFrame}
      />

      {/* Title Screen Overlay */}
      {gameState === 'title' && (
        <TitleScreen
          homeKit={homeKit}
          awayKit={awayKit}
          difficulty={difficulty}
          weather={weather}
          ballPreset={ballPreset}
          modelLoadState={modelLoadState}
          modelLoadProgress={modelLoadProgress}
          modelClipNames={modelClipNames}
          isLaunching={isLaunchingMatch}
          isControlsOpen={isTitleControlsOpen}
          onToggleControls={() => setIsTitleControlsOpen((prev) => !prev)}
          onCloseControls={() => setIsTitleControlsOpen(false)}
          onSelectHomeKit={handleSelectHomeKit}
          onOpenLockerRoom={() => setIsLockerRoomOpen(true)}
          onSelectDifficulty={handleSelectDifficulty}
          onSelectWeather={handleSelectWeather}
          onSelectBallPreset={handleSelectBallPreset}
          onStartMatch={handleKickOffFromTitle}
        />
      )}

      {/* Pre-Match Locker Room Kit & Club Customizer */}
      {gameState === 'title' && isLockerRoomOpen && (
        <LockerRoomModal
          initialKit={homeKit}
          awayKit={awayKit}
          onSaveKit={handleSaveCustomKit}
          onEquipKit={handleSelectHomeKit}
          onPlayWithKit={handlePlayWithCustomKit}
          onClose={() => setIsLockerRoomOpen(false)}
        />
      )}

      {/* World-Matched Broadcast HUD (Visible during active play) */}
      {gameState !== 'title' && (
        <MatchHud
          hud={hud}
          world={worldRef.current}
          isMuted={isMuted}
          onToggleMute={handleToggleMute}
          onCycleWeather={handleCycleWeather}
          onPause={handlePauseMatch}
          onSetMentality={handleSetMentality}
          onSelectCelebration={handleSelectCelebration}
          onTriggerAction={handleTriggerAction}
        />
      )}

      {/* Pause, Half-Time & Full-Time Game Over Status Modals */}
      <StatusModal
        gameState={gameState}
        world={worldRef.current}
        onResume={handleResumeMatch}
        onStartSecondHalf={handleStartSecondHalf}
        onRestart={handleStartNewMatch}
        onReturnTitle={handleReturnTitle}
      />
    </main>
  );
}
