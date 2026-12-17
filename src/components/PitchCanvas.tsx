import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  getTeamAttackDir,
  PARTICLE_POOL_SIZE,
  predictBallLandingXZ,
} from '../game/physics';
import {
  computeSyncedAnimationDt,
  interpolateBallPose,
  interpolateCameraAnchor,
  interpolatePoseXZ,
  type BallPoseSnapshot,
  type PacedStepResult,
  type Pose3Snapshot,
  type WorldInterpolationBuffer,
} from '../game/framePacer';
import {
  InputState,
  MatchBallPreset,
  PlayerEntity,
  WorldState,
} from '../game/types';
import {
  enhanceJerseyBroadcastColor,
  resolveHighContrastAccent,
} from '../game/kitContrast';
import {
  buildStadiumEnvironment,
  createJerseyBackNumberTexture,
  createJerseyPatternTexture,
  createPlayerRig3D,
  createRefereeRig3D,
  DAYLIGHT_SUN_SHADOW_YAW,
  paintJerseyNumberSpriteCanvas,
  paintLedBoardCanvas,
  PlayerRig3D,
  updateCornerFlagVertices,
  updateGoalNetVertexRipple,
  updateInstancedCrowd,
  updateStadiumJumbotron,
} from './stadiumBuilders';
import {
  ClonedFootballerActor3D,
  cloneFootballerActor,
  disposeClonedFootballerActor,
  getCachedFootballerAsset,
  LoadedFootballerAsset,
  preloadFootballerModel,
  updateClonedPlayerActor,
  updateClonedRefereeActor,
} from './footballerModelLoader';

interface PitchCanvasProps {
  worldRef: React.MutableRefObject<WorldState>;
  inputRef: React.MutableRefObject<InputState>;
  interpBufRef: React.MutableRefObject<WorldInterpolationBuffer>;
  onStepFrame: (rawDt: number) => PacedStepResult | null;
}

const MAX_RIBBON_POINTS = 16;

// Module-scope reusable scratch objects (Zero GC in 60fps render loop)
const _raycaster = new THREE.Raycaster();
const _ndcPointer = new THREE.Vector2();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hitPoint = new THREE.Vector3();
const _dummyObj = new THREE.Object3D();
const _scratchColor = new THREE.Color();
const _ribbonTangent = new THREE.Vector3();
const _ribbonViewDir = new THREE.Vector3();
const _ribbonSide = new THREE.Vector3();
const _interpBallPose: BallPoseSnapshot = {
  x: 1200,
  y: 0,
  z: 720,
  rollX: 0,
  rollZ: 0,
};
const _interpRefPose: Pose3Snapshot = { x: 1200, y: 0, z: 620 };
const _interpPlayerPose: Pose3Snapshot = { x: 1200, y: 0, z: 720 };
const _interpActivePose: Pose3Snapshot = { x: 1200, y: 0, z: 720 };
const _interpTargetPose: Pose3Snapshot = { x: 1200, y: 0, z: 720 };
const _interpSwitchPose: Pose3Snapshot = { x: 1200, y: 0, z: 720 };
const _interpCamAnchor = { x: 1200, z: 720 };

export const PitchCanvas: React.FC<PitchCanvasProps> = React.memo(({
  worldRef,
  inputRef,
  interpBufRef,
  onStepFrame,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stepCallbackRef = useRef(onStepFrame);
  stepCallbackRef.current = onStepFrame;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // 1. Detect software WebGL (SwiftShader / llvmpipe) from GPU renderer string
    const isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = Math.max(320, container.clientWidth || window.innerWidth);
    const height = Math.max(240, container.clientHeight || window.innerHeight);

    // 2. Initialize WebGLRenderer with ACESFilmicToneMapping, SRGBColorSpace & PCFSoftShadowMap
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = renderer.domElement;
    canvas.dataset.testid = 'football-pitch-canvas';
    canvas.setAttribute('aria-label', 'Interactive 3D 5v5 Football Pitch');
    canvas.className = 'block h-full w-full cursor-crosshair';
    container.innerHTML = '';
    container.appendChild(canvas);

    // 3. Scene, Exponential Night-Match Stadium Fog & PBR Studio Environment
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050b16);
    scene.fog = new THREE.FogExp2(0x06101e, 0.00024);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(
      new RoomEnvironment(),
      0.04
    ).texture;
    pmremGenerator.dispose();

    // 4. Telephoto Broadcast Perspective Camera (~36° FOV, ~26° pitch angle) framing the 2400x1440 FIFA Pitch & North Stadium Jumbotron
    const camera = new THREE.PerspectiveCamera(36, width / height, 5, 5200);
    camera.position.set(1200, 346, 1355);
    camera.lookAt(1200, 35, 692);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    // 5. Night-Match Stadium Lighting Rig Centered at (1200, 0, 720)
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1b3b16, 0.62);
    hemiLight.position.set(1200, 620, 720);
    scene.add(hemiLight);

    // Primary West-South Floodlight Directional Bank (Single crisp 1024x1024 shadow caster)
    const stadiumLightWest = new THREE.DirectionalLight(0xfff4d6, 1.28);
    stadiumLightWest.position.set(480, 640, 1220);
    stadiumLightWest.target.position.set(1200, 0, 720);
    scene.add(stadiumLightWest.target);

    if (!isSoftwareGl) {
      stadiumLightWest.castShadow = true;
      stadiumLightWest.shadow.mapSize.width = 1024;
      stadiumLightWest.shadow.mapSize.height = 1024;
      stadiumLightWest.shadow.camera.near = 140;
      stadiumLightWest.shadow.camera.far = 2300;
      stadiumLightWest.shadow.camera.left = -1080;
      stadiumLightWest.shadow.camera.right = 1080;
      stadiumLightWest.shadow.camera.top = 720;
      stadiumLightWest.shadow.camera.bottom = -720;
      stadiumLightWest.shadow.bias = -0.00045;
      stadiumLightWest.shadow.normalBias = 0.025;
    }
    scene.add(stadiumLightWest);

    // Secondary East-North Floodlight Fill Bank
    const stadiumLightEast = new THREE.DirectionalLight(0xdbeafe, 0.86);
    stadiumLightEast.position.set(1920, 600, 180);
    stadiumLightEast.target.position.set(1200, 0, 720);
    stadiumLightEast.castShadow = false;
    scene.add(stadiumLightEast.target);
    scene.add(stadiumLightEast);

    // 7. Build Full-Scale 2-Tier FIFA Stadium Environment
    const world = worldRef.current;
    const env = buildStadiumEnvironment(
      scene,
      world,
      maxAnisotropy,
      !isSoftwareGl
    );

    // 8. Build Custom 3D Footballer Cloned Actors (via GLTFLoader + SkeletonUtils.clone())
    //    with Seamless Procedural Rig Fallback if GLB is still loading or fails
    const playerRigs = new Map<string, PlayerRig3D>();
    const clonedPlayerActors = new Map<string, ClonedFootballerActor3D>();
    let clonedRefereeActor: ClonedFootballerActor3D | null = null;

    for (const p of world.players) {
      const kit = p.team === 'home' ? world.homeKit : world.awayKit;
      const primary = p.role === 'GK' ? kit.gkPrimary : kit.primary;
      const rig = createPlayerRig3D(
        p.id,
        p.team,
        p.role,
        p.number,
        primary,
        kit.secondary,
        env.softShadowTexture,
        !isSoftwareGl,
        kit.shortsColor,
        p.role === 'GK' ? 'solid' : kit.pattern,
        env.sunShadowTexture
      );
      scene.add(rig.root);
      playerRigs.set(p.id, rig);
    }

    const refereeRig = createRefereeRig3D(
      env.softShadowTexture,
      !isSoftwareGl,
      env.sunShadowTexture
    );
    scene.add(refereeRig.root);

    const mountClonedGlbActors = (asset: LoadedFootballerAsset) => {
      if (disposed || clonedPlayerActors.size > 0) return;
      const liveWorld = worldRef.current;
      for (const p of liveWorld.players) {
        const kit = p.team === 'home' ? liveWorld.homeKit : liveWorld.awayKit;
        const primary = p.role === 'GK' ? kit.gkPrimary : kit.primary;
        const actor = cloneFootballerActor(asset, {
          id: p.id,
          team: p.team,
          role: p.role,
          number: p.number,
          clubCode: kit.shortName,
          isReferee: false,
          primaryColor: primary,
          secondaryColor: kit.secondary,
          shortsColor: kit.shortsColor,
          pattern: p.role === 'GK' ? 'solid' : kit.pattern,
          softShadowTexture: env.softShadowTexture,
          sunShadowTexture: env.sunShadowTexture,
          enableShadows: !isSoftwareGl,
          lod: 'match',
        });
        scene.add(actor.root);
        clonedPlayerActors.set(p.id, actor);

        // Detach procedural fallback rig from scene graph once GLB actor is live (saves ~340 dead mesh traversals/frame)
        const fallbackRig = playerRigs.get(p.id);
        if (fallbackRig) {
          scene.remove(fallbackRig.root);
          playerRigs.delete(p.id);
        }
      }

      clonedRefereeActor = cloneFootballerActor(asset, {
        id: 'referee',
        isReferee: true,
        primaryColor: '#EAB308',
        secondaryColor: '#0F172A',
        shortsColor: '#0F172A',
        accentColor: '#0F172A',
        softShadowTexture: env.softShadowTexture,
        sunShadowTexture: env.sunShadowTexture,
        enableShadows: !isSoftwareGl,
        lod: 'match',
      });
      scene.add(clonedRefereeActor.root);
      scene.remove(refereeRig.root);
      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }
      canvas.dataset.modelLoaded = 'true';
    };

    const existingAsset = getCachedFootballerAsset();
    if (existingAsset) {
      mountClonedGlbActors(existingAsset);
    } else {
      canvas.dataset.modelLoaded = 'fallback';
      preloadFootballerModel().then((loadedAsset) => {
        if (loadedAsset) {
          mountClonedGlbActors(loadedAsset);
          resizeDirty = true;
        }
      });
    }

    // 9. Build 3D Match Ball (~25% smaller realistic FIFA proportion: radius 6.2) with Switchable Skins + Soft Radial Contact Shadow
    const ballRadius = 6.2;
    const ballTextures: Record<MatchBallPreset, THREE.CanvasTexture> = {
      classic: createFootballTexture('classic', maxAnisotropy),
      champions: createFootballTexture('champions', maxAnisotropy),
      hivis_winter: createFootballTexture('hivis_winter', maxAnisotropy),
    };
    let activeBallPreset: MatchBallPreset =
      worldRef.current.ballPreset ?? 'classic';
    let lastBallWeather = worldRef.current.weather;
    const ballMat = new THREE.MeshStandardMaterial({
      map: ballTextures[activeBallPreset],
      color: 0xffffff,
      roughness: 0.26,
      metalness: 0.1,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0,
    });
    const applyBallPresetAppearance = (
      preset: MatchBallPreset,
      weather: WorldState['weather']
    ) => {
      ballMat.map = ballTextures[preset];
      if (preset === 'hivis_winter') {
        ballMat.roughness = 0.22;
        ballMat.metalness = 0.06;
        ballMat.emissive.set('#C8E800');
        ballMat.emissiveIntensity =
          weather === 'night' || weather === 'rain' ? 0.28 : 0.12;
      } else if (preset === 'champions') {
        ballMat.roughness = 0.2;
        ballMat.metalness = 0.16;
        ballMat.emissive.set('#1E3A8A');
        ballMat.emissiveIntensity = weather === 'night' ? 0.06 : 0.02;
      } else {
        ballMat.roughness = 0.28;
        ballMat.metalness = 0.08;
        ballMat.emissive.set('#000000');
        ballMat.emissiveIntensity = 0;
      }
      ballMat.needsUpdate = true;
    };
    applyBallPresetAppearance(activeBallPreset, lastBallWeather);
    const ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(ballRadius, 28, 20),
      ballMat
    );
    ballMesh.castShadow = !isSoftwareGl;
    ballMesh.receiveShadow = !isSoftwareGl;
    scene.add(ballMesh);

    const ballShadowGeo = new THREE.PlaneGeometry(
      ballRadius * 2.65,
      ballRadius * 2.65
    );
    ballShadowGeo.rotateX(-Math.PI / 2);
    const ballShadowMat = new THREE.MeshBasicMaterial({
      map: env.softShadowTexture,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const ballShadowMesh = new THREE.Mesh(ballShadowGeo, ballShadowMat);
    ballShadowMesh.position.y = 0.45;
    scene.add(ballShadowMesh);

    // Angled Daylight Sun Shadow for the Match Ball (shifts dynamically along sun angle with height)
    const ballSunShadowGeo = new THREE.PlaneGeometry(
      ballRadius * 3.1,
      ballRadius * 1.95
    );
    ballSunShadowGeo.rotateX(-Math.PI / 2);
    const ballSunShadowMat = new THREE.MeshBasicMaterial({
      map: env.softShadowTexture,
      transparent: true,
      opacity: isSoftwareGl ? 0.65 : 0.28,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const ballSunShadowMesh = new THREE.Mesh(ballSunShadowGeo, ballSunShadowMat);
    ballSunShadowMesh.position.y = 0.43;
    ballSunShadowMesh.rotation.y = DAYLIGHT_SUN_SHADOW_YAW;
    ballSunShadowMesh.visible = world.weather === 'daylight';
    scene.add(ballSunShadowMesh);

    // Subtle crisp white air-streak on max-power shots only (no muddy ribbon trail)
    const ribbonVertexCount = MAX_RIBBON_POINTS * 2;
    const ribbonPositions = new Float32Array(ribbonVertexCount * 3);
    const ribbonColors = new Float32Array(ribbonVertexCount * 3);
    const ribbonIndices: number[] = [];
    for (let i = 0; i < MAX_RIBBON_POINTS - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      ribbonIndices.push(a, b, c, b, d, c);
    }
    const ribbonGeo = new THREE.BufferGeometry();
    ribbonGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(ribbonPositions, 3)
    );
    ribbonGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(ribbonColors, 3)
    );
    ribbonGeo.setIndex(ribbonIndices);

    const ribbonMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.22,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
    ribbonMesh.frustumCulled = false;
    ribbonMesh.visible = false;
    scene.add(ribbonMesh);

    // Crisp Ballistic Landing-Zone Target Reticle on the pitch when the ball is airborne
    const landingReticleGroup = new THREE.Group();
    landingReticleGroup.position.y = 0.52;
    landingReticleGroup.visible = false;

    const outerLandingRingGeo = new THREE.RingGeometry(15, 18.5, 32);
    outerLandingRingGeo.rotateX(-Math.PI / 2);
    const outerLandingRingMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const outerLandingRing = new THREE.Mesh(
      outerLandingRingGeo,
      outerLandingRingMat
    );

    const innerLandingRingGeo = new THREE.RingGeometry(5, 7.5, 24);
    innerLandingRingGeo.rotateX(-Math.PI / 2);
    const innerLandingRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const innerLandingRing = new THREE.Mesh(
      innerLandingRingGeo,
      innerLandingRingMat
    );
    landingReticleGroup.add(outerLandingRing, innerLandingRing);
    scene.add(landingReticleGroup);

    // 10. Sleek On-Pitch Tactical Indicators (Active Player Ring + Directional Arrow, Pass Target Ring, Set-Piece Aim Arrow)
    const activeRingGeo = new THREE.RingGeometry(17.5, 20.5, 36);
    activeRingGeo.rotateX(-Math.PI / 2);
    const activeRingMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const activeRingMesh = new THREE.Mesh(activeRingGeo, activeRingMat);
    activeRingMesh.position.y = 0.55;
    scene.add(activeRingMesh);

    const chevronShape = new THREE.Shape();
    chevronShape.moveTo(28.5, 0);
    chevronShape.lineTo(21.0, -6.2);
    chevronShape.lineTo(22.8, 0);
    chevronShape.lineTo(21.0, 6.2);
    chevronShape.closePath();
    const chevronGeo = new THREE.ShapeGeometry(chevronShape);
    chevronGeo.rotateX(Math.PI / 2);
    const chevronMesh = new THREE.Mesh(
      chevronGeo,
      new THREE.MeshBasicMaterial({
        color: 0x6ee7b7,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    chevronMesh.position.y = 0.05;
    activeRingMesh.add(chevronMesh);

    // Set-Piece Aiming Arrow on the Turf for Free Kicks & Penalty Kicks
    const setPieceArrowShape = new THREE.Shape();
    setPieceArrowShape.moveTo(18, -3.5);
    setPieceArrowShape.lineTo(92, -3.5);
    setPieceArrowShape.lineTo(92, -11);
    setPieceArrowShape.lineTo(116, 0);
    setPieceArrowShape.lineTo(92, 11);
    setPieceArrowShape.lineTo(92, 3.5);
    setPieceArrowShape.lineTo(18, 3.5);
    setPieceArrowShape.closePath();
    const setPieceArrowGeo = new THREE.ShapeGeometry(setPieceArrowShape);
    setPieceArrowGeo.rotateX(Math.PI / 2);
    const setPieceArrowMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const setPieceArrowMesh = new THREE.Mesh(
      setPieceArrowGeo,
      setPieceArrowMat
    );
    setPieceArrowMesh.position.y = 0.65;
    setPieceArrowMesh.visible = false;
    scene.add(setPieceArrowMesh);

    // Targeted Teammate Pass Ring
    const targetRingGeo = new THREE.RingGeometry(16, 19, 32);
    targetRingGeo.rotateX(-Math.PI / 2);
    const targetRingMat = new THREE.MeshBasicMaterial({
      color: 0x6ee7b7,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.76,
      depthWrite: false,
    });
    const targetRingMesh = new THREE.Mesh(targetRingGeo, targetRingMat);
    targetRingMesh.position.y = 0.52;
    scene.add(targetRingMesh);

    // Pass lane guide line on turf
    const passLinePositions = new Float32Array(6);
    const passLineGeo = new THREE.BufferGeometry();
    passLineGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(passLinePositions, 3)
    );
    const passLineMat = new THREE.LineBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.52,
    });
    const passLine = new THREE.Line(passLineGeo, passLineMat);
    scene.add(passLine);

    // 10. Overhead Active Player Filled Triangle + Next-Switch Hollow Triangle + Curved Under-Foot Shot Power Arc
    const activeTriangleShape = new THREE.Shape();
    activeTriangleShape.moveTo(0, -4.4);
    activeTriangleShape.lineTo(-4.2, 3.6);
    activeTriangleShape.lineTo(4.2, 3.6);
    activeTriangleShape.closePath();
    const activeTriangleGeo = new THREE.ShapeGeometry(activeTriangleShape);
    const activeTriangleMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      side: THREE.DoubleSide,
      depthTest: false,
    });
    const activeTriangleMesh = new THREE.Mesh(
      activeTriangleGeo,
      activeTriangleMat
    );
    activeTriangleMesh.renderOrder = 18;
    scene.add(activeTriangleMesh);

    // Hollow triangle outline above ONLY the next [Q] switch candidate
    const hollowTriPts = [
      new THREE.Vector3(0, -4.0, 0),
      new THREE.Vector3(-3.8, 3.3, 0),
      new THREE.Vector3(3.8, 3.3, 0),
    ];
    const nextSwitchTriGeo = new THREE.BufferGeometry().setFromPoints(
      hollowTriPts
    );
    const nextSwitchTriMat = new THREE.LineBasicMaterial({
      color: 0xa7f3d0,
      transparent: true,
      opacity: 0.82,
      depthTest: false,
    });
    const nextSwitchTriLoop = new THREE.LineLoop(
      nextSwitchTriGeo,
      nextSwitchTriMat
    );
    nextSwitchTriLoop.renderOrder = 17;
    nextSwitchTriLoop.visible = false;
    scene.add(nextSwitchTriLoop);

    // Curved Under-Foot Shot/Pass Power Bar directly beneath the active player's feet while charging
    const powerArcGroup = new THREE.Group();
    powerArcGroup.position.y = 0.62;
    powerArcGroup.visible = false;

    const ARC_SEGMENTS = 18;
    const arcSpan = Math.PI * 0.86; // 155-degree curved gauge around forward facing direction
    const arcStart = -arcSpan * 0.5;
    const arcBgGeo = new THREE.RingGeometry(
      21.0,
      25.8,
      36,
      1,
      arcStart - 0.04,
      arcSpan + 0.08
    );
    arcBgGeo.rotateX(-Math.PI / 2);
    const arcBgMesh = new THREE.Mesh(
      arcBgGeo,
      new THREE.MeshBasicMaterial({
        color: 0x050914,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
      })
    );
    powerArcGroup.add(arcBgMesh);

    const powerArcSegments: Array<{
      mesh: THREE.Mesh;
      mat: THREE.MeshBasicMaterial;
    }> = [];
    const segAngle = arcSpan / ARC_SEGMENTS;
    for (let i = 0; i < ARC_SEGMENTS; i++) {
      const sGeo = new THREE.RingGeometry(
        21.6,
        25.2,
        4,
        1,
        arcStart + i * segAngle + 0.012,
        segAngle - 0.024
      );
      sGeo.rotateX(-Math.PI / 2);
      const sMat = new THREE.MeshBasicMaterial({
        color: 0x10b981,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const sMesh = new THREE.Mesh(sGeo, sMat);
      sMesh.position.y = 0.03;
      sMesh.visible = false;
      powerArcGroup.add(sMesh);
      powerArcSegments.push({ mesh: sMesh, mat: sMat });
    }
    scene.add(powerArcGroup);

    // AI Telegraph Ring on turf
    const telegraphRingGeo = new THREE.RingGeometry(19, 23, 28);
    telegraphRingGeo.rotateX(-Math.PI / 2);
    const telegraphRingMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const telegraphRingMesh = new THREE.Mesh(
      telegraphRingGeo,
      telegraphRingMat
    );
    telegraphRingMesh.position.y = 0.6;
    telegraphRingMesh.visible = false;
    scene.add(telegraphRingMesh);

    // 11. Zero-GC Pooled 3D Turf & Spark Particle InstancedMesh
    const particleGeo = new THREE.BoxGeometry(2.5, 1.4, 2.5);
    const particleMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
    });
    const particleInstanced = new THREE.InstancedMesh(
      particleGeo,
      particleMat,
      PARTICLE_POOL_SIZE
    );
    particleInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    particleInstanced.frustumCulled = false;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      _dummyObj.position.set(0, -100, 0);
      _dummyObj.scale.setScalar(0.001);
      _dummyObj.updateMatrix();
      particleInstanced.setMatrixAt(i, _dummyObj.matrix);
      particleInstanced.setColorAt(i, _scratchColor.setHex(0x10b981));
    }
    scene.add(particleInstanced);

    // 11B. Zero-GC High-Detail Multi-Layer 3D Raindrops (1,500 Vertex-Colored Streaks)
    //      + 320 3D Ground Raindrop Splash Crowns dancing on the wet turf under heavy floodlights
    const RAIN_STREAK_COUNT = 1500;
    const rainPositions = new Float32Array(RAIN_STREAK_COUNT * 6);
    const rainColors = new Float32Array(RAIN_STREAK_COUNT * 6);
    const rainSeedsX = new Float32Array(RAIN_STREAK_COUNT);
    const rainSeedsY = new Float32Array(RAIN_STREAK_COUNT);
    const rainSeedsZ = new Float32Array(RAIN_STREAK_COUNT);
    const rainSpeeds = new Float32Array(RAIN_STREAK_COUNT);
    const rainLengths = new Float32Array(RAIN_STREAK_COUNT);

    let rSeed = 9182;
    const nextRainRand = () => {
      rSeed = (rSeed * 16807) % 2147483647;
      return (rSeed - 1) / 2147483646;
    };

    for (let i = 0; i < RAIN_STREAK_COUNT; i++) {
      rainSeedsX[i] = 40 + nextRainRand() * 2320;
      rainSeedsY[i] = nextRainRand() * 440;
      rainSeedsZ[i] = 30 + nextRainRand() * 1380;
      rainSpeeds[i] = 560 + nextRainRand() * 280;
      rainLengths[i] = 20 + nextRainRand() * 22;

      // Per-vertex color gradient: translucent sky-blue upper tail -> bright floodlit silver-white droplet tip
      const cIdx = i * 6;
      const glint = 0.86 + nextRainRand() * 0.14;
      // Top tail vertex
      rainColors[cIdx] = 0.34 * glint;
      rainColors[cIdx + 1] = 0.54 * glint;
      rainColors[cIdx + 2] = 0.72 * glint;
      // Bottom droplet head vertex catching heavy floodlights
      rainColors[cIdx + 3] = 0.90 * glint;
      rainColors[cIdx + 4] = 0.97 * glint;
      rainColors[cIdx + 5] = 1.0 * glint;
    }

    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(rainPositions, 3)
    );
    rainGeo.setAttribute('color', new THREE.BufferAttribute(rainColors, 3));
    const rainMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const rainLines = new THREE.LineSegments(rainGeo, rainMat);
    rainLines.frustumCulled = false;
    rainLines.visible = world.weather === 'rain';
    scene.add(rainLines);

    // 320 3D Ground Raindrop Splash Crowns (2 V-angled micro-splash prongs per impact = 640 segments)
    const RAIN_SPLASH_COUNT = 320;
    const splashPositions = new Float32Array(RAIN_SPLASH_COUNT * 12);
    const splashSeedsX = new Float32Array(RAIN_SPLASH_COUNT);
    const splashSeedsZ = new Float32Array(RAIN_SPLASH_COUNT);
    const splashPhases = new Float32Array(RAIN_SPLASH_COUNT);
    const splashRates = new Float32Array(RAIN_SPLASH_COUNT);

    for (let i = 0; i < RAIN_SPLASH_COUNT; i++) {
      splashSeedsX[i] = 140 + nextRainRand() * 2120;
      splashSeedsZ[i] = 100 + nextRainRand() * 1240;
      splashPhases[i] = nextRainRand() * 10.0;
      splashRates[i] = 3.6 + nextRainRand() * 2.4;
    }

    const splashGeo = new THREE.BufferGeometry();
    splashGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(splashPositions, 3)
    );
    const splashMat = new THREE.LineBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const rainSplashLines = new THREE.LineSegments(splashGeo, splashMat);
    rainSplashLines.frustumCulled = false;
    rainSplashLines.visible = world.weather === 'rain';
    scene.add(rainSplashLines);

    // 11C. 3D VAR Virtual Laser Calibration Lines & Incident Spot Ring on the Turf
    const varLinesGroup = new THREE.Group();
    varLinesGroup.position.y = 0.68;
    varLinesGroup.visible = false;

    const varDefLineGeo = new THREE.PlaneGeometry(4.2, world.fieldBottom - world.fieldTop);
    varDefLineGeo.rotateX(-Math.PI / 2);
    const varDefLineMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const varDefLineMesh = new THREE.Mesh(varDefLineGeo, varDefLineMat);
    varDefLineMesh.position.z = 720;

    const varAttLineGeo = new THREE.PlaneGeometry(4.2, world.fieldBottom - world.fieldTop);
    varAttLineGeo.rotateX(-Math.PI / 2);
    const varAttLineMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const varAttLineMesh = new THREE.Mesh(varAttLineGeo, varAttLineMat);
    varAttLineMesh.position.z = 720;

    const varSpotRingGeo = new THREE.RingGeometry(24, 30, 36);
    varSpotRingGeo.rotateX(-Math.PI / 2);
    const varSpotRingMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const varSpotRingMesh = new THREE.Mesh(varSpotRingGeo, varSpotRingMat);

    varLinesGroup.add(varDefLineMesh, varAttLineMesh, varSpotRingMesh);
    scene.add(varLinesGroup);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // 12. Pointer Raycasting onto 3D Ground Plane (y = 0)
    const projectPointerToGround = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      _ndcPointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _ndcPointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_ndcPointer, camera);
      if (_raycaster.ray.intersectPlane(_groundPlane, _hitPoint)) {
        const input = inputRef.current;
        input.mouseWorldX = _hitPoint.x;
        input.mouseWorldZ = _hitPoint.z;
        input.useMouseAim = true;
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      inputRef.current.mouseX = e.clientX;
      inputRef.current.mouseY = e.clientY;
      projectPointerToGround(e.clientX, e.clientY);
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      projectPointerToGround(e.clientX, e.clientY);
      inputRef.current.mouseDown = true;
      inputRef.current.mouseJustPressed = true;
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (e.button !== 0) return;
      inputRef.current.mouseDown = false;
      inputRef.current.mouseJustReleased = true;
    };

    canvas.addEventListener('pointermove', handlePointerMove);
    canvas.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointerup', handlePointerUp);

    // Responsive ResizeObserver
    let resizeDirty = false;
    const resizeObserver = new ResizeObserver(() => {
      const rect = container.getBoundingClientRect();
      const nw = Math.max(320, rect.width);
      const nh = Math.max(240, rect.height);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
      resizeDirty = true;
    });
    resizeObserver.observe(container);

    // 13. Damped 3D Camera State & Crowd Excitement Smoothing
    const camPos = new THREE.Vector3(1200, 346, 1355);
    const camLook = new THREE.Vector3(1200, 35, 692);
    const targetCamPos = new THREE.Vector3(1200, 346, 1355);
    const targetCamLook = new THREE.Vector3(1200, 35, 692);

    let crowdExcitement = 0;
    let lastLeftRippleNonZero = false;
    let lastRightRippleNonZero = false;
    let lastWeatherApplied = '';
    let lastTime = performance.now();
    let frameId = 0;
    let disposed = false;
    let lastStateRendered = '';
    let titleOrbitAngle = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 18);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 4);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 18);
        }
      };
      frameId = window.setTimeout(poll, 4);
    }

    function updateBallRibbonTrail(
      w: WorldState,
      ballTip: BallPoseSnapshot
    ) {
      const trail = w.ball.trail;
      const speed3D = Math.hypot(w.ball.vx, w.ball.vy, w.ball.vz);
      if (trail.length < 2 || speed3D < 760 || w.ball.ownerId !== null) {
        ribbonMesh.visible = false;
        return;
      }
      ribbonMesh.visible = true;

      // Crisp, subtle white air-streak on high-power shots only
      const baseR = 0.96;
      const baseG = 0.99;
      const baseB = 1.0;

      const count = Math.min(MAX_RIBBON_POINTS, trail.length);
      for (let i = 0; i < MAX_RIBBON_POINTS; i++) {
        const sampleIdx = Math.min(i, count - 1);
        const pt =
          sampleIdx === count - 1
            ? ballTip
            : trail[trail.length - count + sampleIdx];
        const nextPt =
          sampleIdx < count - 1
            ? trail[trail.length - count + sampleIdx + 1]
            : ballTip;

        _ribbonTangent.set(
          nextPt.x - pt.x,
          nextPt.y - pt.y,
          nextPt.z - pt.z
        );
        if (_ribbonTangent.lengthSq() < 0.001) {
          _ribbonTangent.set(1, 0, 0);
        } else {
          _ribbonTangent.normalize();
        }

        _ribbonViewDir
          .set(
            camera.position.x - pt.x,
            camera.position.y - (ballRadius + pt.y),
            camera.position.z - pt.z
          )
          .normalize();

        _ribbonSide.crossVectors(_ribbonTangent, _ribbonViewDir).normalize();

        const progress = count > 1 ? sampleIdx / (count - 1) : 0;
        const halfWidth =
          i < count ? ballRadius * (0.08 + 0.45 * progress) : 0;
        const py = ballRadius + pt.y;

        const v0 = i * 6;
        const v1 = v0 + 3;
        ribbonPositions[v0] = pt.x + _ribbonSide.x * halfWidth;
        ribbonPositions[v0 + 1] = py + _ribbonSide.y * halfWidth;
        ribbonPositions[v0 + 2] = pt.z + _ribbonSide.z * halfWidth;

        ribbonPositions[v1] = pt.x - _ribbonSide.x * halfWidth;
        ribbonPositions[v1 + 1] = py - _ribbonSide.y * halfWidth;
        ribbonPositions[v1 + 2] = pt.z - _ribbonSide.z * halfWidth;

        const fade = i < count ? progress * progress : 0;
        ribbonColors[v0] = baseR * fade;
        ribbonColors[v0 + 1] = baseG * fade;
        ribbonColors[v0 + 2] = baseB * fade;
        ribbonColors[v1] = baseR * fade;
        ribbonColors[v1 + 1] = baseG * fade;
        ribbonColors[v1 + 2] = baseB * fade;
      }

      ribbonGeo.attributes.position.needsUpdate = true;
      ribbonGeo.attributes.color.needsUpdate = true;
    }

    function applyWeatherLighting(weather: WorldState['weather']) {
      if (lastWeatherApplied === weather) return;
      lastWeatherApplied = weather;

      const fog = scene.fog as THREE.FogExp2;
      if (weather === 'daylight') {
        env.skyDomeMat.uniforms.uWeatherMode.value = 1.0;
        env.pitchShaderUniforms.uWetness.value = 0.0;
        env.pitchShaderUniforms.uSunStrength.value = 1.0;
        scene.background = new THREE.Color(0x5296dc);
        fog.color.setHex(0x8bc2f0);
        fog.density = 0.00011;
        // Crisp single-source warm afternoon sun from South-West casting clear high-contrast shadows
        hemiLight.color.setHex(0xe0f2fe);
        hemiLight.groundColor.setHex(0x163b14);
        hemiLight.intensity = 0.56;
        stadiumLightWest.position.set(260, 460, 1280);
        stadiumLightWest.color.setHex(0xfff4d4);
        stadiumLightWest.intensity = 1.95;
        stadiumLightWest.castShadow = !isSoftwareGl;
        stadiumLightEast.position.set(1920, 600, 180);
        stadiumLightEast.color.setHex(0xbae6fd);
        stadiumLightEast.intensity = 0.40;
        stadiumLightEast.castShadow = false;
        renderer.toneMappingExposure = 1.06;
      } else if (weather === 'sunset') {
        env.skyDomeMat.uniforms.uWeatherMode.value = 2.0;
        env.pitchShaderUniforms.uWetness.value = 0.0;
        env.pitchShaderUniforms.uSunStrength.value = 0.35;
        scene.background = new THREE.Color(0x2d162c);
        fog.color.setHex(0x3b1c2e);
        fog.density = 0.00021;
        hemiLight.color.setHex(0xfed7aa);
        hemiLight.groundColor.setHex(0x1c3515);
        hemiLight.intensity = 0.72;
        stadiumLightWest.position.set(480, 640, 1220);
        stadiumLightWest.color.setHex(0xffb454);
        stadiumLightWest.intensity = 1.48;
        stadiumLightWest.castShadow = !isSoftwareGl;
        stadiumLightEast.color.setHex(0xc084fc);
        stadiumLightEast.intensity = 0.78;
        stadiumLightEast.castShadow = false;
        renderer.toneMappingExposure = 1.0;
      } else if (weather === 'rain') {
        env.skyDomeMat.uniforms.uWeatherMode.value = 3.0;
        env.pitchShaderUniforms.uWetness.value = 1.0;
        env.pitchShaderUniforms.uSunStrength.value = 0.0;
        scene.background = new THREE.Color(0x060d18);
        fog.color.setHex(0x0b1829);
        fog.density = 0.00028;
        // Symmetrical, heavy stadium floodlight rig cutting through the downpour rain
        hemiLight.color.setHex(0xd8f0ff);
        hemiLight.groundColor.setHex(0x163a19);
        hemiLight.intensity = 0.82;
        stadiumLightWest.position.set(480, 640, 1220);
        stadiumLightWest.color.setHex(0xf0f9ff);
        stadiumLightWest.intensity = 1.36;
        stadiumLightWest.castShadow = !isSoftwareGl;
        stadiumLightEast.color.setHex(0xe0f2fe);
        stadiumLightEast.intensity = 1.26;
        stadiumLightEast.castShadow = false;
        renderer.toneMappingExposure = 1.04;
      } else {
        // Default: 'night' floodlights
        env.skyDomeMat.uniforms.uWeatherMode.value = 0.0;
        env.pitchShaderUniforms.uWetness.value = 0.0;
        env.pitchShaderUniforms.uSunStrength.value = 0.0;
        scene.background = new THREE.Color(0x050b16);
        fog.color.setHex(0x06101e);
        fog.density = 0.00024;
        hemiLight.color.setHex(0xdbeafe);
        hemiLight.groundColor.setHex(0x1b3b16);
        hemiLight.intensity = 0.62;
        stadiumLightWest.position.set(480, 640, 1220);
        stadiumLightWest.color.setHex(0xfff4d6);
        stadiumLightWest.intensity = 1.28;
        stadiumLightWest.castShadow = !isSoftwareGl;
        stadiumLightEast.color.setHex(0xdbeafe);
        stadiumLightEast.intensity = 0.86;
        stadiumLightEast.castShadow = false;
        renderer.toneMappingExposure = 0.98;
      }
      env.goalSunShadows.visible = weather === 'daylight';
      ballSunShadowMesh.visible = weather === 'daylight';
      rainLines.visible = weather === 'rain';
      rainSplashLines.visible = weather === 'rain';
    }

    let hadActiveParticles = true;

    function syncSceneFromWorld(
      w: WorldState,
      dt: number,
      state: string,
      interpAlpha = 1,
      visualSimDt = dt
    ) {
      const interpBuf = interpBufRef.current;
      const useInterp = state === 'playing' && interpBuf.valid;
      const effAlpha = useInterp ? interpAlpha : 1;
      const interpElapsed =
        useInterp && Math.abs(w.elapsedSeconds - interpBuf.elapsedSeconds) < 1.0
          ? interpBuf.elapsedSeconds +
            (w.elapsedSeconds - interpBuf.elapsedSeconds) * effAlpha
          : w.elapsedSeconds;
      // 1. Update Weather Preset Lighting, Sky Dome, Wet-Grass Ripple Clock, 3D Stadium Jumbotron & LED Perimeter Boards
      applyWeatherLighting(w.weather);
      const isDaylight = w.weather === 'daylight';
      env.skyDomeMat.uniforms.uTime.value = interpElapsed;
      env.pitchShaderUniforms.uTime.value = interpElapsed;
      updateStadiumJumbotron(env.jumbotron, w);
      const ledKitKey = `${w.homeKit.shortName}|${w.homeKit.primary}|${w.awayKit.shortName}`;
      if (env.lastLedMode !== w.ledBannerMode || env.lastLedKitKey !== ledKitKey) {
        paintLedBoardCanvas(env.ledCanvas, w, w.ledBannerMode);
        env.ledTexture.needsUpdate = true;
        env.lastLedMode = w.ledBannerMode;
        env.lastLedKitKey = ledKitKey;
      }
      env.ledTexture.offset.x = (interpElapsed * 0.048) % 1;

      // 1B. Update High-Detail 3D Falling Raindrops & Ground Splash Crowns when weather === 'rain'
      if (w.weather === 'rain') {
        rainLines.visible = true;
        rainSplashLines.visible = true;
        const windDriftX = -7.8;
        const windDriftZ = 3.4;
        for (let i = 0; i < RAIN_STREAK_COUNT; i++) {
          let ry =
            (rainSeedsY[i] - interpElapsed * rainSpeeds[i]) % 440;
          if (ry < 0) ry += 440;
          const rx =
            40 +
            (((rainSeedsX[i] + interpElapsed * -88) % 2320 + 2320) % 2320);
          const rz = rainSeedsZ[i];
          const sLen = rainLengths[i];
          const idx = i * 6;
          // Top tail vertex
          rainPositions[idx] = rx - windDriftX;
          rainPositions[idx + 1] = ry + sLen;
          rainPositions[idx + 2] = rz - windDriftZ;
          // Bottom floodlit raindrop head vertex
          rainPositions[idx + 3] = rx;
          rainPositions[idx + 4] = Math.max(0.4, ry);
          rainPositions[idx + 5] = rz;
        }
        rainGeo.attributes.position.needsUpdate = true;

        // Animate 320 3D Ground Raindrop Splash Crowns across the wet turf
        for (let i = 0; i < RAIN_SPLASH_COUNT; i++) {
          const cycle =
            (interpElapsed * splashRates[i] + splashPhases[i]) % 1.0;
          // Rapidly pop up and settle on impact (active during first 55% of cycle)
          const activeSplash =
            cycle < 0.55 ? Math.sin((cycle / 0.55) * Math.PI) : 0;
          const sx = splashSeedsX[i];
          const sz = splashSeedsZ[i];
          const spread = 2.6 * activeSplash;
          const heightY = 3.4 * activeSplash;
          const baseIdx = i * 12;

          // Left V-prong of raindrop splash crown
          splashPositions[baseIdx] = sx;
          splashPositions[baseIdx + 1] = 0.25;
          splashPositions[baseIdx + 2] = sz;
          splashPositions[baseIdx + 3] = sx - spread;
          splashPositions[baseIdx + 4] = 0.25 + heightY;
          splashPositions[baseIdx + 5] = sz - spread * 0.4;

          // Right V-prong of raindrop splash crown
          splashPositions[baseIdx + 6] = sx;
          splashPositions[baseIdx + 7] = 0.25;
          splashPositions[baseIdx + 8] = sz;
          splashPositions[baseIdx + 9] = sx + spread;
          splashPositions[baseIdx + 10] = 0.25 + heightY;
          splashPositions[baseIdx + 11] = sz + spread * 0.4;
        }
        splashGeo.attributes.position.needsUpdate = true;
      } else {
        rainLines.visible = false;
        rainSplashLines.visible = false;
      }

      // 1C. Update 3D VAR Virtual Laser Lines on the Turf when varCheck.active
      if (w.varCheck.active) {
        varLinesGroup.visible = true;
        varDefLineMesh.position.x = w.varCheck.defenderLineX;
        varAttLineMesh.position.x = w.varCheck.attackerLineX;
        varAttLineMesh.visible = w.varCheck.checkType === 'tight_offside';
        varSpotRingMesh.position.set(
          w.varCheck.incidentX,
          0.05,
          w.varCheck.incidentZ
        );
        const pulse = 0.85 + Math.sin(interpElapsed * 9.5) * 0.22;
        varSpotRingMesh.scale.setScalar(pulse);
        if (w.varCheck.decisionRevealed) {
          const isDisallowed =
            w.varCheck.decision === 'no_goal_offside' ||
            w.varCheck.decision === 'play_on';
          const confirmedHex = isDisallowed ? 0xef4444 : 0x10b981;
          varDefLineMat.color.setHex(confirmedHex);
          varSpotRingMat.color.setHex(confirmedHex);
        } else {
          varDefLineMat.color.setHex(0x38bdf8);
          varSpotRingMat.color.setHex(0xa855f7);
        }
      } else {
        varLinesGroup.visible = false;
      }

      // 2. Update Instanced Stadium Crowd Emotion & Camera Flashes
      const targetExcitement =
        w.celebration.active || w.goalReplay.active
          ? 1.0
          : w.varCheck.active
            ? 0.08
            : w.cardCutscene.active
              ? 0.72
              : w.cameraZoomBoost > 0.25 ||
                  w.isChargingShot ||
                  w.crowdEmotion === 'TENSE'
                ? 0.52
                : 0.0;
      crowdExcitement +=
        (targetExcitement - crowdExcitement) * (1 - Math.exp(-5.5 * dt));
      updateInstancedCrowd(
        env.crowd,
        interpElapsed,
        w.crowdEmotion,
        crowdExcitement
      );

      // 3. Update 3D On-Field Referee Actor (Cloned GLB with AnimationMixer or Procedural Fallback)
      //    AnimationMixer dt is strictly locked to continuous interpolated physics time (freezes on hitstop, 0.5x on replay)
      const animDt =
        state === 'playing' ? computeSyncedAnimationDt(visualSimDt, w) : dt;
      const ref = w.referee;
      interpolatePoseXZ(
        useInterp ? interpBuf.referee : undefined,
        ref.x,
        ref.y,
        ref.z,
        effAlpha,
        _interpRefPose
      );
      if (clonedRefereeActor) {
        refereeRig.root.visible = false;
        clonedRefereeActor.root.visible = true;
        updateClonedRefereeActor(
          clonedRefereeActor,
          ref,
          animDt,
          isDaylight,
          _interpRefPose.x,
          _interpRefPose.y,
          _interpRefPose.z
        );
      } else {
        const refSpeed = Math.hypot(ref.vx, ref.vz);
        const refHop =
          refSpeed > 12 ? Math.abs(Math.sin(ref.gaitPhase)) * 1.1 : 0;
        refereeRig.root.position.set(
          _interpRefPose.x,
          _interpRefPose.y,
          _interpRefPose.z
        );
        refereeRig.sunShadowMesh.visible = isDaylight;
        refereeRig.bodyGroup.position.y = refHop;
        const refYaw = Math.atan2(-ref.facingZ, ref.facingX);
        refereeRig.bodyGroup.rotation.y = refYaw;

        const refWalkSwing =
          refSpeed > 10 ? Math.sin(ref.gaitPhase) * 0.62 : 0;
        refereeRig.leftLegPivot.rotation.z = refWalkSwing;
        refereeRig.rightLegPivot.rotation.z = -refWalkSwing;

        if (ref.actionState === 'card_cutscene' && ref.cardShown !== 'none') {
          refereeRig.cardMesh.visible = true;
          refereeRig.cardMat.color.setHex(
            ref.cardShown === 'red' ? 0xef4444 : 0xfacc15
          );
          refereeRig.rightArmPivot.rotation.z = 2.75;
          refereeRig.rightArmPivot.rotation.x = -0.15;
          refereeRig.leftArmPivot.rotation.z = 1.35;
          refereeRig.leftArmPivot.rotation.x = 0.45;
        } else if (ref.actionState === 'whistle_arm') {
          refereeRig.cardMesh.visible = false;
          refereeRig.rightArmPivot.rotation.z = 1.55;
          refereeRig.rightArmPivot.rotation.x = 0;
          refereeRig.leftArmPivot.rotation.z = 1.35;
          refereeRig.leftArmPivot.rotation.x = 0.45;
        } else {
          refereeRig.cardMesh.visible = false;
          refereeRig.leftArmPivot.rotation.z = -refWalkSwing * 0.8;
          refereeRig.rightArmPivot.rotation.z = refWalkSwing * 0.8;
          refereeRig.leftArmPivot.rotation.x = 0.08;
          refereeRig.rightArmPivot.rotation.x = -0.08;
        }
      }

      // 4. Update 3D Player Actors (Cloned GLB with AnimationMixer + Kit Swapping, or Procedural Fallback)
      let telegraphActor: PlayerEntity | null = null;

      for (const p of w.players) {
        const isSentOffHidden = p.sentOff && p.z <= w.fieldTop - 75;
        const kit = p.team === 'home' ? w.homeKit : w.awayKit;
        // Never mutate primary jersey color for hitFlashTimer (use zero-allocation emissive pulse instead!)
        const primary = p.role === 'GK' ? kit.gkPrimary : kit.primary;
        const isHitFlashing = p.hitFlashTimer > 0;

        interpolatePoseXZ(
          useInterp ? interpBuf.players.get(p.id) : undefined,
          p.x,
          p.y,
          p.z,
          effAlpha,
          _interpPlayerPose
        );

        const isActiveCharging =
          p.id === w.activePlayerId &&
          w.isChargingShot &&
          w.ball.ownerId === p.id;
        const chargeAmt = isActiveCharging ? w.shotCharge : 0;

        const isGkDiving =
          p.role === 'GK' &&
          (p.telegraphType === 'keeper_dive' ||
            (w.ball.ownerId === null &&
              Math.hypot(w.ball.vx, w.ball.vz) > 420 &&
              Math.abs(w.ball.x - p.x) < 280));
        const rawDiveZSign =
          p.telegraphType === 'keeper_dive'
            ? p.telegraphTargetZ >= p.z
              ? 1
              : -1
            : w.ball.z >= p.z
              ? 1
              : -1;
        const gkFacingSign = p.facingX >= 0 ? 1 : -1;
        const gkDiveDir = rawDiveZSign * gkFacingSign;

        const hasBall = w.ball.ownerId === p.id;
        const isThrowIn =
          (w.matchPhase === 'THROW_IN' &&
            w.setPiece.active &&
            w.setPiece.takerId === p.id) ||
          p.kickSwingTimer > 0.44;
        const isHeader =
          p.kickSwingTimer > 0.38 && p.kickSwingTimer <= 0.44;
        const pGroundSpeed = Math.hypot(p.vx, p.vz);
        const isCelebrating =
          w.celebration.active &&
          p.team === w.celebration.scoringTeam &&
          (pGroundSpeed < 45 ||
            p.emotionState === 'celebrate_knee_slide' ||
            p.emotionState === 'celebrate_fist_pump' ||
            p.emotionState === 'celebrate_shush');

        const clonedActor = clonedPlayerActors.get(p.id);
        const rig = playerRigs.get(p.id);

        const activePattern = p.role === 'GK' ? 'solid' : kit.pattern;
        if (clonedActor) {
          if (rig) rig.root.visible = false;
          clonedActor.root.visible = !isSentOffHidden;
          updateClonedPlayerActor(clonedActor, p, {
            primaryColor: primary,
            secondaryColor: kit.secondary,
            shortsColor: kit.shortsColor,
            pattern: activePattern,
            clubCode: kit.shortName,
            isDaylight,
            hasBall,
            isThrowIn,
            isHeader,
            isCelebrating,
            chargeAmt,
            elapsedSeconds: interpElapsed,
            isGkDiving,
            gkDiveDir,
            dt: animDt,
            isHitFlashing,
            renderX: _interpPlayerPose.x,
            renderY: _interpPlayerPose.y,
            renderZ: _interpPlayerPose.z,
          });

          if (p.telegraphType !== 'none') {
            telegraphActor = p;
          }
          continue;
        }

        if (!rig) continue;

        // Hide sent-off players once they reach the tunnel off-pitch
        rig.root.visible = !isSentOffHidden;
        rig.sunShadowMesh.visible = isDaylight;

        if (
          rig.lastPrimaryColor !== primary ||
          rig.lastSecondaryColor !== kit.secondary ||
          rig.lastShortsColor !== kit.shortsColor ||
          rig.lastPattern !== activePattern
        ) {
          const enhancedPrimary = enhanceJerseyBroadcastColor(primary, 'jersey');
          const enhancedSecondary = resolveHighContrastAccent(
            primary,
            kit.secondary
          );
          const enhancedShorts = enhanceJerseyBroadcastColor(
            kit.shortsColor,
            'shorts'
          );
          const torsoMat = rig.torsoMesh.material as THREE.MeshStandardMaterial;
          const patternTex =
            activePattern !== 'solid'
              ? createJerseyPatternTexture(activePattern, primary, kit.secondary)
              : null;
          torsoMat.map = patternTex;
          torsoMat.color.set(patternTex ? '#e2e2e2' : enhancedPrimary);
          torsoMat.roughness = 0.92;
          torsoMat.envMapIntensity = 0.035;
          torsoMat.needsUpdate = true;

          (rig.leftSockMesh.material as THREE.MeshStandardMaterial).color.set(
            enhancedPrimary
          );
          (rig.rightSockMesh.material as THREE.MeshStandardMaterial).color.set(
            enhancedPrimary
          );
          (
            rig.leftSleeveMesh.material as THREE.MeshStandardMaterial
          ).color.set(enhancedPrimary);
          (
            rig.rightSleeveMesh.material as THREE.MeshStandardMaterial
          ).color.set(enhancedPrimary);
          (rig.stripeMesh.material as THREE.MeshStandardMaterial).color.set(
            enhancedSecondary
          );
          rig.stripeMesh.visible = activePattern === 'solid';
          (rig.collarMesh.material as THREE.MeshStandardMaterial).color.set(
            enhancedSecondary
          );
          (rig.shortsMesh.material as THREE.MeshStandardMaterial).color.set(
            enhancedShorts
          );

          const backMat = rig.backNumberMesh
            .material as THREE.MeshStandardMaterial;
          if (backMat.map) backMat.map.dispose();
          backMat.map = createJerseyBackNumberTexture(
            p.number,
            enhancedPrimary,
            enhancedSecondary
          );
          backMat.needsUpdate = true;

          rig.lastPrimaryColor = primary;
          rig.lastSecondaryColor = kit.secondary;
          rig.lastShortsColor = kit.shortsColor;
          rig.lastPattern = activePattern;
        }

        // Only show floating card sprite when booked with a Yellow or Red card
        const hasCard = p.yellowCards > 0 || p.redCard;
        rig.numberSprite.visible = hasCard;
        if (
          hasCard &&
          (rig.lastYellowCards !== p.yellowCards ||
            rig.lastRedCard !== p.redCard)
        ) {
          const spriteMat = rig.numberSprite.material as THREE.SpriteMaterial;
          if (spriteMat.map && spriteMat.map.image instanceof HTMLCanvasElement) {
            paintJerseyNumberSpriteCanvas(
              spriteMat.map.image,
              p.number,
              p.yellowCards,
              p.redCard
            );
            spriteMat.map.needsUpdate = true;
          }
          rig.lastYellowCards = p.yellowCards;
          rig.lastRedCard = p.redCard;
        }

        const speed = Math.hypot(p.vx, p.vz);
        const speedRatio = Math.min(1, speed / 260);

        const strideHop =
          speed > 12 && p.tackleState === 'none'
            ? Math.abs(Math.sin(p.gaitPhase)) * (0.85 + speedRatio * 1.15)
            : 0;

        const torsoEmissiveMat = rig.torsoMesh
          .material as THREE.MeshStandardMaterial;
        torsoEmissiveMat.emissive.setHex(isHitFlashing ? 0xffffff : 0x000000);
        torsoEmissiveMat.emissiveIntensity = isHitFlashing ? 0.55 : 0;

        rig.root.position.set(
          _interpPlayerPose.x,
          _interpPlayerPose.y,
          _interpPlayerPose.z
        );
        rig.contactShadowMesh.position.y = 0.35;
        const shadowScale = 1 - Math.min(0.25, strideHop * 0.08);
        rig.contactShadowMesh.scale.setScalar(shadowScale);

        // Directional yaw in 3D ground plane
        const yaw = Math.atan2(-p.facingZ, p.facingX);
        rig.bodyGroup.rotation.y = yaw;

        // Animated Head Orientation toward ball, scorer, or referee (clamped +/- 0.65 rad)
        const headWorldYaw = Math.atan2(-p.headLookZ, p.headLookX);
        let relHeadYaw = headWorldYaw - yaw;
        while (relHeadYaw > Math.PI) relHeadYaw -= Math.PI * 2;
        while (relHeadYaw < -Math.PI) relHeadYaw += Math.PI * 2;
        rig.headGroup.rotation.y = Math.max(-0.65, Math.min(0.65, relHeadYaw));
        rig.headGroup.rotation.z = 0;

        // Lateral turn banking
        const crossTurn =
          rig.prevFacingX * p.facingZ - rig.prevFacingZ * p.facingX;
        rig.prevFacingX = p.facingX;
        rig.prevFacingZ = p.facingZ;
        const targetTurnLean = Math.max(
          -0.28,
          Math.min(0.28, crossTurn * speedRatio * 3.2)
        );
        rig.turnLean +=
          (targetTurnLean - rig.turnLean) * (1 - Math.exp(-12 * dt));

        // Reset leg X rotations before applying state poses
        rig.leftLegPivot.rotation.x = 0;
        rig.rightLegPivot.rotation.x = 0;

        // State-driven Procedural Poses & Match Emotion Animations:
        if (p.tackleState === 'active') {
          rig.bodyGroup.position.y = -5.5;
          rig.bodyGroup.rotation.z = 0.72;
          rig.bodyGroup.rotation.x = rig.turnLean * 0.5;
          rig.torsoGroup.rotation.y = -0.25;
          rig.rightLegPivot.rotation.z = 1.25;
          rig.leftLegPivot.rotation.z = -0.55;
          rig.leftArmPivot.rotation.z = -0.9;
          rig.rightArmPivot.rotation.z = -0.6;
          rig.leftArmPivot.rotation.x = 0.45;
          rig.rightArmPivot.rotation.x = -0.45;
        } else if (p.emotionState === 'celebrate_knee_slide') {
          rig.bodyGroup.position.y = -5.2;
          rig.bodyGroup.rotation.z = 0.34;
          rig.bodyGroup.rotation.x = 0;
          rig.torsoGroup.rotation.y = Math.sin(w.elapsedSeconds * 7) * 0.18;
          rig.leftLegPivot.rotation.z = -1.25;
          rig.rightLegPivot.rotation.z = -1.25;
          rig.leftArmPivot.rotation.z = 1.75;
          rig.rightArmPivot.rotation.z = 1.75;
          rig.leftArmPivot.rotation.x = 0.75;
          rig.rightArmPivot.rotation.x = -0.75;
          rig.headGroup.rotation.z = 0.25;
        } else if (p.emotionState === 'celebrate_airplane') {
          const bankWave = Math.sin(w.elapsedSeconds * 6.5) * 0.32;
          rig.bodyGroup.position.y = strideHop;
          rig.bodyGroup.rotation.z = -0.18;
          rig.bodyGroup.rotation.x = bankWave;
          rig.torsoGroup.rotation.y = 0;
          const walkSwing = Math.sin(p.gaitPhase) * 0.85;
          rig.leftLegPivot.rotation.z = walkSwing;
          rig.rightLegPivot.rotation.z = -walkSwing;
          rig.leftArmPivot.rotation.z = 0.15;
          rig.rightArmPivot.rotation.z = 0.15;
          rig.leftArmPivot.rotation.x = 1.48;
          rig.rightArmPivot.rotation.x = -1.48;
        } else if (
          p.emotionState === 'celebrate_fist_pump' ||
          (p.emotionState === 'celebrate_huddle' && speed < 20)
        ) {
          const jumpHop = Math.max(0, Math.sin(w.elapsedSeconds * 11)) * 6.5;
          rig.bodyGroup.position.y = jumpHop;
          rig.bodyGroup.rotation.z = 0.12;
          rig.bodyGroup.rotation.x = 0;
          rig.torsoGroup.rotation.y = Math.sin(w.elapsedSeconds * 9) * 0.25;
          rig.leftLegPivot.rotation.z = jumpHop > 1 ? -0.35 : 0;
          rig.rightLegPivot.rotation.z = jumpHop > 1 ? 0.35 : 0;
          rig.leftArmPivot.rotation.z = 2.65;
          rig.rightArmPivot.rotation.z =
            2.45 + Math.sin(w.elapsedSeconds * 14) * 0.35;
          rig.leftArmPivot.rotation.x = 0.3;
          rig.rightArmPivot.rotation.x = -0.3;
        } else if (p.emotionState === 'celebrate_shush') {
          rig.bodyGroup.position.y = strideHop * 0.5;
          rig.bodyGroup.rotation.z = 0.05;
          rig.bodyGroup.rotation.x = 0;
          rig.torsoGroup.rotation.y = Math.sin(w.elapsedSeconds * 3.5) * 0.12;
          rig.leftLegPivot.rotation.z = 0;
          rig.rightLegPivot.rotation.z = 0;
          rig.leftArmPivot.rotation.z = 0.15;
          rig.rightArmPivot.rotation.z = 2.15;
          rig.leftArmPivot.rotation.x = 0.18;
          rig.rightArmPivot.rotation.x = 0.52;
        } else if (p.emotionState === 'concede_slump') {
          rig.bodyGroup.position.y = -1.2;
          rig.bodyGroup.rotation.z = -0.28;
          rig.bodyGroup.rotation.x = 0;
          rig.torsoGroup.rotation.y = 0;
          rig.leftLegPivot.rotation.z = 0.1;
          rig.rightLegPivot.rotation.z = -0.1;
          rig.leftArmPivot.rotation.z = 0.35;
          rig.rightArmPivot.rotation.z = 0.35;
          rig.leftArmPivot.rotation.x = 0.65;
          rig.rightArmPivot.rotation.x = -0.65;
          rig.headGroup.rotation.z = -0.45;
        } else if (p.emotionState === 'missed_disbelief') {
          rig.bodyGroup.position.y = strideHop * 0.5;
          rig.bodyGroup.rotation.z = 0.14;
          rig.bodyGroup.rotation.x = 0;
          rig.torsoGroup.rotation.y = Math.sin(w.elapsedSeconds * 8) * 0.18;
          rig.leftLegPivot.rotation.z = 0;
          rig.rightLegPivot.rotation.z = 0;
          rig.leftArmPivot.rotation.z = 2.45;
          rig.rightArmPivot.rotation.z = 2.45;
          rig.leftArmPivot.rotation.x = -0.45;
          rig.rightArmPivot.rotation.x = 0.45;
          rig.headGroup.rotation.z = 0.22;
        } else if (p.emotionState === 'foul_tumble') {
          rig.bodyGroup.position.y = -7.8;
          rig.bodyGroup.rotation.z = 1.05;
          rig.bodyGroup.rotation.x = Math.sin(w.elapsedSeconds * 8) * 0.25;
          rig.torsoGroup.rotation.y = 0;
          rig.leftLegPivot.rotation.z = 0.85;
          rig.rightLegPivot.rotation.z = -0.45;
          rig.leftArmPivot.rotation.z = 1.1;
          rig.rightArmPivot.rotation.z = 1.1;
          rig.leftArmPivot.rotation.x = 0.25;
          rig.rightArmPivot.rotation.x = -0.25;
        } else if (p.emotionState === 'card_protest') {
          rig.bodyGroup.position.y = 0;
          rig.bodyGroup.rotation.z = -0.1;
          rig.bodyGroup.rotation.x = 0;
          rig.torsoGroup.rotation.y = Math.sin(w.elapsedSeconds * 11) * 0.22;
          rig.leftLegPivot.rotation.z = 0.08;
          rig.rightLegPivot.rotation.z = -0.08;
          const armWave = Math.sin(w.elapsedSeconds * 12) * 0.25;
          rig.leftArmPivot.rotation.z = 1.35 + armWave;
          rig.rightArmPivot.rotation.z = 1.35 - armWave;
          rig.leftArmPivot.rotation.x = 0.85;
          rig.rightArmPivot.rotation.x = -0.85;
          rig.headGroup.rotation.y = Math.sin(w.elapsedSeconds * 16) * 0.42;
        } else if (isGkDiving) {
          rig.bodyGroup.position.y = 2.6;
          rig.bodyGroup.rotation.z = -0.15;
          rig.bodyGroup.rotation.x = gkDiveDir * 1.15;
          rig.torsoGroup.rotation.y = 0;
          rig.leftLegPivot.rotation.z = 0.25;
          rig.rightLegPivot.rotation.z = -0.25;
          rig.leftArmPivot.rotation.z = 2.65;
          rig.rightArmPivot.rotation.z = 2.65;
          rig.leftArmPivot.rotation.x = 0.25;
          rig.rightArmPivot.rotation.x = -0.25;
        } else {
          const gkReadyCrouch =
            p.role === 'GK' && Math.abs(w.ball.x - p.x) < 420 ? -1.4 : 0;
          rig.bodyGroup.position.y = strideHop + gkReadyCrouch;

          const forwardLean = -speedRatio * (p.isSprinting ? 0.24 : 0.14);
          const kickFollowLean =
            p.kickSwingTimer > 0
              ? Math.sin((p.kickSwingTimer / 0.35) * Math.PI) * 0.22
              : -chargeAmt * 0.16;

          rig.bodyGroup.rotation.z = forwardLean + kickFollowLean;
          rig.bodyGroup.rotation.x = rig.turnLean;

          const walkSwing =
            speed > 8
              ? Math.sin(p.gaitPhase) * (0.58 + speedRatio * 0.34)
              : 0;
          const kickWindup = -chargeAmt * 0.95;
          const kickWhip =
            p.kickSwingTimer > 0
              ? Math.sin((p.kickSwingTimer / 0.35) * Math.PI) * 1.42
              : 0;

          rig.leftLegPivot.rotation.z = walkSwing - kickWhip * 0.25;
          rig.rightLegPivot.rotation.z =
            -walkSwing + kickWindup + kickWhip;

          const gkArmOut = p.role === 'GK' ? 0.38 : 0.08;
          rig.leftArmPivot.rotation.z =
            -walkSwing * 0.85 + chargeAmt * 0.65 + (p.role === 'GK' ? 0.45 : 0);
          rig.rightArmPivot.rotation.z =
            walkSwing * 0.85 - kickWhip * 0.7 + (p.role === 'GK' ? 0.45 : 0);
          rig.leftArmPivot.rotation.x = gkArmOut;
          rig.rightArmPivot.rotation.x = -gkArmOut;

          rig.torsoGroup.rotation.y =
            -walkSwing * 0.18 + kickWhip * 0.28 - chargeAmt * 0.22;
        }

        rig.bodyGroup.scale.set(1, 1, 1);

        if (p.telegraphType !== 'none') {
          telegraphActor = p;
        }
      }

      // 5. Update AI Telegraph Ring & Set-Piece Aiming Arrow
      if (telegraphActor) {
        telegraphRingMesh.visible = true;
        telegraphRingMesh.position.set(
          telegraphActor.x,
          0.6,
          telegraphActor.z
        );
        const s =
          0.7 +
          0.4 *
            (telegraphActor.telegraphTimer /
              Math.max(0.1, telegraphActor.telegraphMax));
        telegraphRingMesh.scale.setScalar(s);
        telegraphRingMat.color.setHex(
          telegraphActor.telegraphType === 'power_shot' ? 0xef4444 : 0xf59e0b
        );
      } else {
        telegraphRingMesh.visible = false;
      }

      if (w.setPiece.active) {
        setPieceArrowMesh.visible = true;
        setPieceArrowMesh.position.set(w.setPiece.x, 0.65, w.setPiece.z);
        setPieceArrowMesh.rotation.y = Math.atan2(
          -w.setPiece.aimDirZ,
          w.setPiece.aimDirX
        );
        setPieceArrowMat.color.setHex(
          w.setPiece.type === 'penalty' ? 0x38bdf8 : 0xfacc15
        );
      } else {
        setPieceArrowMesh.visible = false;
      }

      // 6. Update 3D Ball Skin/Material, Position, Contact Shadow, Ribbon Trail & Ballistic Landing Reticle
      const desiredBallPreset = w.ballPreset ?? 'classic';
      if (
        desiredBallPreset !== activeBallPreset ||
        w.weather !== lastBallWeather
      ) {
        activeBallPreset = desiredBallPreset;
        lastBallWeather = w.weather;
        applyBallPresetAppearance(activeBallPreset, lastBallWeather);
      }
      interpolateBallPose(
        interpBuf.ball,
        w.ball.x,
        w.ball.y,
        w.ball.z,
        w.ball.rollX,
        w.ball.rollZ,
        effAlpha,
        useInterp,
        _interpBallPose
      );
      ballMesh.position.set(
        _interpBallPose.x,
        ballRadius + _interpBallPose.y,
        _interpBallPose.z
      );
      ballMesh.rotation.set(_interpBallPose.rollX, 0, _interpBallPose.rollZ);

      ballShadowMesh.position.set(_interpBallPose.x, 0.45, _interpBallPose.z);
      const heightRatio = Math.min(1, _interpBallPose.y / 140);
      const shadowScale = 1 - heightRatio * 0.42;
      ballShadowMesh.scale.setScalar(shadowScale);
      ballShadowMat.opacity = 0.88 - heightRatio * 0.42;

      if (isDaylight) {
        ballSunShadowMesh.visible = true;
        const sunCastDist = 7.2 + _interpBallPose.y * 0.92;
        ballSunShadowMesh.position.set(
          _interpBallPose.x + sunCastDist * 0.85,
          0.43,
          _interpBallPose.z - sunCastDist * 0.51
        );
        ballSunShadowMesh.scale.setScalar(Math.max(0.58, 1 - heightRatio * 0.34));
      } else {
        ballSunShadowMesh.visible = false;
      }

      updateBallRibbonTrail(w, _interpBallPose);

      if (w.ball.y > 9 && w.ball.ownerId === null && !w.goalReplay.active) {
        const landing = predictBallLandingXZ(w.ball);
        const clampedLandX = Math.max(
          w.fieldLeft - 25,
          Math.min(w.fieldRight + 25, landing.x)
        );
        const clampedLandZ = Math.max(
          w.fieldTop - 20,
          Math.min(w.fieldBottom + 20, landing.z)
        );
        landingReticleGroup.visible = true;
        landingReticleGroup.position.set(clampedLandX, 0.52, clampedLandZ);
        const pulseScale =
          0.65 + Math.min(1.1, landing.timeToLand * 0.95);
        outerLandingRing.scale.setScalar(pulseScale);
        innerLandingRing.rotation.z = interpElapsed * 4.5;
        outerLandingRingMat.opacity = Math.min(0.88, (w.ball.y - 8) / 36);
        innerLandingRingMat.opacity = outerLandingRingMat.opacity;
      } else {
        landingReticleGroup.visible = false;
      }

      // 7. Update Active Player Ring, Overhead Triangles, Pass Target Ring & Curved Under-Foot Power Bar
      const activePlayer =
        w.players.find((p) => p.id === w.activePlayerId && !p.sentOff) ??
        w.players.find((p) => !p.sentOff) ??
        w.players[0];
      const targetedMate = w.players.find(
        (p) => p.id === w.targetedTeammateId && !p.sentOff
      );
      const nextSwitchMate = w.players.find(
        (p) => p.id === w.nextSwitchTargetId && !p.sentOff
      );

      if (activePlayer) {
        interpolatePoseXZ(
          useInterp ? interpBuf.players.get(activePlayer.id) : undefined,
          activePlayer.x,
          activePlayer.y,
          activePlayer.z,
          effAlpha,
          _interpActivePose
        );
      }

      if (activePlayer && !w.goalReplay.active && !w.varCheck.active) {
        activeRingMesh.visible = true;
        activeRingMesh.position.set(
          _interpActivePose.x,
          0.55,
          _interpActivePose.z
        );
        const aimAngle = Math.atan2(
          -activePlayer.facingZ,
          activePlayer.facingX
        );
        activeRingMesh.rotation.y = aimAngle;

        // Filled colored triangle floating above ONLY the active player
        const bobY = 44.0 + Math.sin(interpElapsed * 6.5) * 1.1;
        activeTriangleMesh.visible = true;
        activeTriangleMesh.position.set(
          _interpActivePose.x,
          bobY,
          _interpActivePose.z
        );
        activeTriangleMesh.quaternion.copy(camera.quaternion);
        activeTriangleMat.color.set(w.homeKit.primary);
      } else {
        activeRingMesh.visible = false;
        activeTriangleMesh.visible = false;
      }

      // Hollow triangle floating above ONLY the next [Q] switch target when off-ball
      if (
        nextSwitchMate &&
        nextSwitchMate.id !== activePlayer?.id &&
        w.ball.ownerId !== activePlayer?.id &&
        !w.setPiece.active &&
        !w.goalReplay.active &&
        !w.varCheck.active
      ) {
        interpolatePoseXZ(
          useInterp ? interpBuf.players.get(nextSwitchMate.id) : undefined,
          nextSwitchMate.x,
          nextSwitchMate.y,
          nextSwitchMate.z,
          effAlpha,
          _interpSwitchPose
        );
        nextSwitchTriLoop.visible = true;
        nextSwitchTriLoop.position.set(
          _interpSwitchPose.x,
          43.0 + Math.sin(interpElapsed * 5.0) * 0.8,
          _interpSwitchPose.z
        );
        nextSwitchTriLoop.quaternion.copy(camera.quaternion);
      } else {
        nextSwitchTriLoop.visible = false;
      }

      if (
        activePlayer &&
        targetedMate &&
        w.ball.ownerId === activePlayer.id &&
        !w.setPiece.active &&
        !w.goalReplay.active &&
        !w.varCheck.active
      ) {
        interpolatePoseXZ(
          useInterp ? interpBuf.players.get(targetedMate.id) : undefined,
          targetedMate.x,
          targetedMate.y,
          targetedMate.z,
          effAlpha,
          _interpTargetPose
        );
        targetRingMesh.visible = true;
        targetRingMesh.position.set(
          _interpTargetPose.x,
          0.52,
          _interpTargetPose.z
        );

        passLine.visible = true;
        passLinePositions[0] = _interpActivePose.x;
        passLinePositions[1] = 0.7;
        passLinePositions[2] = _interpActivePose.z;
        passLinePositions[3] = _interpTargetPose.x;
        passLinePositions[4] = 0.7;
        passLinePositions[5] = _interpTargetPose.z;
        passLineGeo.attributes.position.needsUpdate = true;
      } else {
        targetRingMesh.visible = false;
        passLine.visible = false;
      }

      // 8. Update Curved Shot/Pass Power Bar directly beneath the active player's feet while charging
      if (
        activePlayer &&
        w.isChargingShot &&
        w.shotCharge > 0.02 &&
        !w.goalReplay.active
      ) {
        powerArcGroup.visible = true;
        powerArcGroup.position.set(
          _interpActivePose.x,
          0.62,
          _interpActivePose.z
        );
        powerArcGroup.rotation.y = Math.atan2(
          -activePlayer.facingZ,
          activePlayer.facingX
        );
        const ratio = Math.max(0.05, Math.min(1, w.shotCharge));
        const activeCount = Math.max(1, Math.ceil(ratio * ARC_SEGMENTS));
        const barHex =
          ratio > 0.82 ? 0xef4444 : ratio > 0.52 ? 0xf59e0b : 0x10b981;
        for (let i = 0; i < ARC_SEGMENTS; i++) {
          const seg = powerArcSegments[i];
          seg.mesh.visible = i < activeCount;
          if (i < activeCount) {
            seg.mat.color.setHex(barHex);
          }
        }
      } else {
        powerArcGroup.visible = false;
      }

      // 9. Update Localized Vertex-Displacement Goal Net Ripples & Wind-Waving Corner Flags
      if (w.netRippleLeft > 0.002 || lastLeftRippleNonZero) {
        updateGoalNetVertexRipple(
          env.leftGoalNets,
          w.netRippleLeft,
          w.fieldLeft - w.goalDepth * 0.65,
          w.netImpactLeftY,
          w.netImpactLeftZ,
          w.fieldLeft
        );
        lastLeftRippleNonZero = w.netRippleLeft > 0.002;
      }
      if (w.netRippleRight > 0.002 || lastRightRippleNonZero) {
        updateGoalNetVertexRipple(
          env.rightGoalNets,
          w.netRippleRight,
          w.fieldRight + w.goalDepth * 0.65,
          w.netImpactRightY,
          w.netImpactRightZ,
          w.fieldRight
        );
        lastRightRippleNonZero = w.netRippleRight > 0.002;
      }

      updateCornerFlagVertices(env.cornerFlags, interpElapsed);

      // 10. Update Pooled 3D Turf & Spark Particles with Tumbling 3D Rotation (skip idle GPU uploads!)
      let anyParticleActive = false;
      for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
        if (w.particles[i].active) {
          anyParticleActive = true;
          break;
        }
      }

      if (anyParticleActive || hadActiveParticles) {
        for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
          const p = w.particles[i];
          if (!p.active) {
            _dummyObj.position.set(0, -100, 0);
            _dummyObj.scale.setScalar(0.001);
            _dummyObj.updateMatrix();
            particleInstanced.setMatrixAt(i, _dummyObj.matrix);
            continue;
          }
          _dummyObj.position.set(p.x, p.y + 0.8, p.z);
          _dummyObj.rotation.set(p.life * 9, p.life * 6 + i, p.life * 11);
          const s = Math.max(0.2, (p.size / 3.2) * p.alpha);
          if (p.shape === 'blade') {
            _dummyObj.scale.set(s * 0.6, s * 1.4, s * 0.6);
          } else {
            _dummyObj.scale.setScalar(s);
          }
          _dummyObj.updateMatrix();
          particleInstanced.setMatrixAt(i, _dummyObj.matrix);
          _scratchColor.set(p.color);
          particleInstanced.setColorAt(i, _scratchColor);
        }
        particleInstanced.visible = anyParticleActive;
        particleInstanced.instanceMatrix.needsUpdate = true;
        if (anyParticleActive && particleInstanced.instanceColor) {
          particleInstanced.instanceColor.needsUpdate = true;
        }
        hadActiveParticles = anyParticleActive;
      }

      // 11. Dynamic 3D Camera Polish — fully synchronized with interpolated ball, player & camera anchor poses (zero camera-vs-player judder)
      interpolateCameraAnchor(
        interpBuf,
        w.cameraX,
        w.cameraZ,
        effAlpha,
        useInterp,
        _interpCamAnchor
      );
      const distFromMidfield = Math.abs(_interpBallPose.x - 1200);
      const penaltyBoxFactor = Math.max(
        0,
        Math.min(1, (distFromMidfield - 580) / 420)
      );
      const combinedZoom = Math.min(
        1.15,
        w.cameraZoomBoost * 0.85 + penaltyBoxFactor * 0.42
      );

      if (
        state === 'title' ||
        state === 'halftime' ||
        state === 'gameover'
      ) {
        titleOrbitAngle += dt * 0.22;
        const radiusX = state === 'title' ? 460 : 540;
        const radiusZ = state === 'title' ? 680 : 620;
        const camY = state === 'title' ? 380 : 340;
        targetCamPos.set(
          1200 + Math.sin(titleOrbitAngle) * radiusX,
          camY,
          720 + Math.cos(titleOrbitAngle) * radiusZ
        );
        targetCamLook.set(1200, 16, 720);
      } else if (w.goalReplay.active) {
        // Multi-Angle 0.5x Slow-Motion Goal Replay Camera ('behind_net' or 'touchline')
        const goalX = w.goalReplay.targetGoalX;
        const isRightGoal = goalX > 1200;
        if (w.goalReplay.cameraAngle === 'behind_net') {
          const behindOffset = isRightGoal ? 128 : -128;
          const lateralPan = Math.sin(interpElapsed * 1.4) * 52;
          targetCamPos.set(goalX + behindOffset, 46, 720 + lateralPan);
          targetCamLook.set(
            _interpBallPose.x * 0.72 + (isRightGoal ? 1960 : 440) * 0.28,
            Math.max(16, _interpBallPose.y * 0.8 + 12),
            _interpBallPose.z * 0.75 + 720 * 0.25
          );
        } else {
          // Touchline Action Camera: low sideline tracking shot from near touchline
          const trackX = Math.max(
            w.fieldLeft + 180,
            Math.min(w.fieldRight - 180, _interpBallPose.x * 0.65 + goalX * 0.35)
          );
          targetCamPos.set(trackX, 86, w.fieldBottom + 96);
          targetCamLook.set(
            _interpBallPose.x * 0.8 + goalX * 0.2,
            Math.max(18, _interpBallPose.y * 0.85 + 12),
            _interpBallPose.z * 0.82 + 720 * 0.18
          );
        }
      } else if (w.varCheck.active) {
        // 3-Second VAR Check Cutaway Camera framing the incident & virtual laser calibration lines
        const focusX = w.varCheck.incidentX;
        const focusZ = w.varCheck.incidentZ;
        const orbitSweep = Math.sin(interpElapsed * 1.8) * 45;
        targetCamPos.set(focusX + orbitSweep, 168, focusZ + 235);
        targetCamLook.set(focusX, 18, focusZ - 12);
      } else if (w.cardCutscene.active) {
        // Dramatic FIFA Referee Card Booking Cutscene Zoom
        const offender = w.players.find(
          (p) => p.id === w.cardCutscene.offenderId
        );
        if (offender) {
          interpolatePoseXZ(
            useInterp ? interpBuf.players.get(offender.id) : undefined,
            offender.x,
            offender.y,
            offender.z,
            effAlpha,
            _interpTargetPose
          );
        }
        const focusX = offender
          ? (_interpTargetPose.x + _interpRefPose.x) * 0.5
          : w.cardCutscene.foulX;
        const focusZ = offender
          ? (_interpTargetPose.z + _interpRefPose.z) * 0.5
          : w.cardCutscene.foulZ;
        targetCamPos.set(focusX, 138, focusZ + 195);
        targetCamLook.set(focusX, 24, focusZ - 10);
      } else if (w.celebration.active) {
        // Dynamic Zoom-In Celebratory Camera following the Goalscorer (zooms tighter during free corner sprint or chosen move)
        const scorer = w.players.find(
          (p) => p.id === w.celebration.scorerId
        );
        if (scorer) {
          interpolatePoseXZ(
            useInterp ? interpBuf.players.get(scorer.id) : undefined,
            scorer.x,
            scorer.y,
            scorer.z,
            effAlpha,
            _interpTargetPose
          );
        }
        const focusX = scorer ? _interpTargetPose.x : _interpCamAnchor.x;
        const focusZ = scorer ? _interpTargetPose.z : _interpCamAnchor.z;
        const elapsedProgress = Math.max(
          0,
          Math.min(1, (3.2 - w.celebration.timer) / 2.2)
        );
        const zoomStrength = w.celebration.choiceMade
          ? Math.max(0.72, elapsedProgress)
          : w.celebration.freeSprintActive
            ? Math.max(0.55, elapsedProgress)
            : elapsedProgress * 0.65;
        const camY = 172 - zoomStrength * 64;
        const camZOffset = 248 - zoomStrength * 92;
        targetCamPos.set(focusX, camY, focusZ + camZOffset);
        targetCamLook.set(focusX, 24, focusZ - 8);
      } else if (w.cameraMode === 'player' && activePlayer) {
        // Behind-the-Player Third-Person View looking toward opponent goal (+X)
        const zoomIn = combinedZoom * 34;
        targetCamPos.set(
          Math.max(25, _interpActivePose.x - 245 + zoomIn),
          136 - zoomIn * 0.38,
          _interpActivePose.z * 0.86 + 720 * 0.14
        );
        targetCamLook.set(
          Math.min(2375, _interpActivePose.x + 280),
          20,
          _interpActivePose.z * 0.68 + 720 * 0.32
        );
      } else {
        // Lowered ~29.5° Telephoto Broadcast 3D Camera with subtle forward attack-lead pan
        const owner = w.players.find((p) => p.id === w.ball.ownerId);
        const attackTeam = owner ? owner.team : (w.ball.lastTouchTeam ?? 'home');
        const attackLeadX = getTeamAttackDir(w, attackTeam) * 65;

        const clampedAnchorX = Math.max(
          420,
          Math.min(1980, _interpCamAnchor.x + attackLeadX)
        );
        const clampedAnchorZ = Math.max(360, Math.min(1080, _interpCamAnchor.z));
        const zoomIn = combinedZoom * 58;

        targetCamPos.set(
          clampedAnchorX,
          346 - zoomIn * 0.52,
          clampedAnchorZ + 635 - zoomIn * 0.86
        );
        targetCamLook.set(clampedAnchorX, 35, clampedAnchorZ - 28);
      }

      const camJumpDist = camPos.distanceTo(targetCamPos);
      const isBroadcastCut =
        (w.goalReplay.active && w.goalReplay.playhead < 1.5) ||
        (w.matchPhase === 'LIVE_PLAY' && w.kickoffGraceTimer > 1.65) ||
        (w.setPiece.active && camJumpDist > 480);
      if (isBroadcastCut) {
        camPos.copy(targetCamPos);
        camLook.copy(targetCamLook);
      } else {
        const dampSpeed = w.goalReplay.active ? 11.5 : 7.5;
        const camDt = state === 'playing' ? Math.max(0.001, visualSimDt) : dt;
        const dampFactor = 1 - Math.exp(-dampSpeed * camDt);
        camPos.lerp(targetCamPos, dampFactor);
        camLook.lerp(targetCamLook, dampFactor);
      }

      const shakeMag = w.cameraTrauma * w.cameraTrauma * 9.5;
      const sx = (Math.random() * 2 - 1) * shakeMag;
      const sy = (Math.random() * 2 - 1) * shakeMag;

      camera.position.set(camPos.x + sx, camPos.y + sy, camPos.z);
      camera.lookAt(camLook.x, camLook.y, camLook.z);
    }

    // Rolling frame-pacing & GPU draw-call telemetry for live verification (zero visible UI clutter)
    const paceMetrics = {
      frames: 0,
      playingFrames: 0,
      hitchCount: 0,
      maxSubsteps: 0,
      drawCalls: 0,
      triangles: 0,
      totalWallSec: 0,
      totalVisualSimSec: 0,
      recentFrameMs: [] as number[],
      recentPaceRatios: [] as number[],
    };
    (
      window as unknown as {
        __PITCH_PACE_METRICS__?: typeof paceMetrics;
      }
    ).__PITCH_PACE_METRICS__ = paceMetrics;

    function renderFrame() {
      renderer.render(scene, camera);
      paceMetrics.drawCalls = renderer.info.render.calls;
      paceMetrics.triangles = renderer.info.render.triangles;
    }

    let titleRenderAccum = 0;

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const rawWallDt = Math.max(0.0005, (now - lastTime) / 1000);
      lastTime = now;

      const currentState = document.body.dataset.state || 'title';
      const isLockerOpen = document.body.dataset.lockerOpen === 'true';

      paceMetrics.frames += 1;

      if (isLockerOpen) {
        // Yield 100% of GPU to LockerRoomModal's 3D showcase WebGLRenderer when open
        lastStateRendered = 'locker';
        frameId = window.setTimeout(tick, 120);
        return;
      } else if (currentState === 'playing') {
        // On the exact transition frame entering/resuming match play, feed a clean 1/60s step so there is zero pause-resume jump
        const stepInputDt =
          lastStateRendered !== 'playing' ? 1 / 60 : rawWallDt;
        const stepPlan = stepCallbackRef.current(stepInputDt);
        const alpha = stepPlan ? stepPlan.alpha : 1;
        const visualSimDt = stepPlan
          ? stepPlan.visualSimDt
          : Math.min(0.05, stepInputDt);
        const condDt = stepPlan
          ? stepPlan.conditionedDt
          : Math.min(0.05, stepInputDt);

        syncSceneFromWorld(
          worldRef.current,
          condDt,
          currentState,
          alpha,
          visualSimDt
        );
        renderFrame();
        lastStateRendered = currentState;

        if (stepPlan) {
          paceMetrics.playingFrames += 1;
          if (stepPlan.wasHitch) paceMetrics.hitchCount += 1;
          if (stepPlan.substepsToRun > paceMetrics.maxSubsteps) {
            paceMetrics.maxSubsteps = stepPlan.substepsToRun;
          }
          if (!stepPlan.wasHitch) {
            const effWall = Math.min(0.05, stepInputDt);
            paceMetrics.totalWallSec += effWall;
            paceMetrics.totalVisualSimSec += visualSimDt;
            const ratio = visualSimDt / effWall;
            paceMetrics.recentPaceRatios.push(Number(ratio.toFixed(4)));
            if (paceMetrics.recentPaceRatios.length > 180) {
              paceMetrics.recentPaceRatios.shift();
            }
          }
          paceMetrics.recentFrameMs.push(Number((stepInputDt * 1000).toFixed(2)));
          if (paceMetrics.recentFrameMs.length > 180) {
            paceMetrics.recentFrameMs.shift();
          }
        }
      } else if (currentState === 'halftime' || currentState === 'gameover') {
        const clampedDt = Math.min(0.05, rawWallDt);
        env.ledTexture.offset.x =
          (env.ledTexture.offset.x + clampedDt * 0.048) % 1;
        syncSceneFromWorld(worldRef.current, clampedDt, currentState, 1, clampedDt);
        renderFrame();
        lastStateRendered = currentState;
      } else if (currentState === 'title') {
        // TitleScreen displays an opaque stadium photo backdrop; throttle background 3D orbit to ~12fps to keep GPU cool
        titleRenderAccum += rawWallDt;
        if (lastStateRendered !== currentState || resizeDirty || titleRenderAccum >= 0.083) {
          const clampedDt = Math.min(0.083, titleRenderAccum || 0.016);
          titleRenderAccum = 0;
          resizeDirty = false;
          env.ledTexture.offset.x =
            (env.ledTexture.offset.x + clampedDt * 0.048) % 1;
          syncSceneFromWorld(worldRef.current, clampedDt, currentState, 1, clampedDt);
          renderFrame();
          lastStateRendered = currentState;
        }
      } else if (lastStateRendered !== currentState || resizeDirty) {
        const clampedDt = Math.min(0.05, rawWallDt);
        resizeDirty = false;
        syncSceneFromWorld(worldRef.current, clampedDt, currentState, 1, clampedDt);
        renderFrame();
        lastStateRendered = currentState;
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    // Render initial frame immediately
    syncSceneFromWorld(
      worldRef.current,
      0.016,
      document.body.dataset.state || 'title',
      1,
      0.016
    );
    renderFrame();
    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointerup', handlePointerUp);
      for (const actor of clonedPlayerActors.values()) {
        disposeClonedFootballerActor(actor);
      }
      if (clonedRefereeActor) {
        disposeClonedFootballerActor(clonedRefereeActor);
      }
      ballTextures.classic.dispose();
      ballTextures.champions.dispose();
      ballTextures.hivis_winter.dispose();
      ballMat.dispose();
      renderer.dispose();
    };
  }, [worldRef, inputRef, interpBufRef]);

  return (
    <div
      ref={mountRef}
      className="fixed inset-0 z-10 overflow-hidden bg-[#050B16]"
    />
  );
});

// Procedural 512x256 Match Ball Textures (Classic Panel, Champions Star, Hi-Vis Neon Winter)
function createFootballTexture(
  preset: MatchBallPreset,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const drawPolygon = (
    cx: number,
    cy: number,
    r: number,
    sides: number,
    rot = -Math.PI / 2
  ) => {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rot + (i * Math.PI * 2) / sides;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  const drawFivePointStar = (
    cx: number,
    cy: number,
    outerR: number,
    innerR: number,
    rot = -Math.PI / 2
  ) => {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = rot + (i * Math.PI) / 5;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  if (preset === 'champions') {
    // Champions Star: Pearl white panels with interlocking midnight-navy & electric-cobalt stars + metallic gold accents
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, 512, 256);

    // Subtle hexagonal sheen grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 2;
    for (let x = 0; x <= 512; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }

    // Diagonal metallic silver/gold trim arcs
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
    ctx.lineWidth = 3;
    for (let x = -128; x < 640; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 128, 256);
      ctx.stroke();
    }

    const starCenters: Array<[number, number, number]> = [
      [64, 58, 36],
      [192, 58, 36],
      [320, 58, 36],
      [448, 58, 36],
      [0, 128, 38],
      [128, 128, 38],
      [256, 128, 38],
      [384, 128, 38],
      [512, 128, 38],
      [64, 198, 36],
      [192, 198, 36],
      [320, 198, 36],
      [448, 198, 36],
    ];
    for (const [sx, sy, rad] of starCenters) {
      drawFivePointStar(sx, sy, rad, rad * 0.44);
      const grad = ctx.createRadialGradient(sx - 4, sy - 4, 2, sx, sy, rad);
      grad.addColorStop(0, '#2563EB');
      grad.addColorStop(0.65, '#0F256E');
      grad.addColorStop(1, '#091542');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = '#93C5FD';
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }
  } else if (preset === 'hivis_winter') {
    // Hi-Vis Neon Winter: High-contrast optic fluorescent yellow-lime with blaze-orange & deep carbon winter tracking bands
    ctx.fillStyle = '#E5FF00';
    ctx.fillRect(0, 0, 512, 256);

    // High-contrast blaze-orange aerodynamic chevron bands (built for instant tracking in Night & Rain)
    ctx.fillStyle = '#FF4500';
    for (let x = -64; x < 576; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 34, 0);
      ctx.lineTo(x + 74, 128);
      ctx.lineTo(x + 34, 256);
      ctx.lineTo(x, 256);
      ctx.lineTo(x + 40, 128);
      ctx.closePath();
      ctx.fill();
    }

    // Dark carbon-navy precision graphic accents & equatorial ring
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 118, 512, 20);

    const nodes: Array<[number, number]> = [
      [64, 62],
      [192, 62],
      [320, 62],
      [448, 62],
      [128, 194],
      [256, 194],
      [384, 194],
      [0, 194],
      [512, 194],
    ];
    for (const [nx, ny] of nodes) {
      drawPolygon(nx, ny, 24, 6, Math.PI / 6);
      ctx.fillStyle = '#0F172A';
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3;
      ctx.stroke();

      drawPolygon(nx, ny, 10, 6, Math.PI / 6);
      ctx.fillStyle = '#FF4500';
      ctx.fill();
    }
  } else {
    // Classic Panel: Traditional white stitched leather with iconic matte-black pentagons
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, 512, 256);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.52)';
    ctx.lineWidth = 2.6;
    for (let x = 32; x < 512; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    for (let y = 64; y < 256; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }

    const spots: Array<[number, number]> = [
      [64, 64],
      [192, 64],
      [320, 64],
      [448, 64],
      [0, 186],
      [128, 186],
      [256, 186],
      [384, 186],
      [512, 186],
    ];
    for (const [x, y] of spots) {
      drawPolygon(x, y, 31, 5);
      ctx.fillStyle = '#0F172A';
      ctx.fill();
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}
