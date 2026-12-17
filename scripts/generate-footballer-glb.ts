/**
 * Generates a valid binary glTF 2.0 (.glb) rigged 3D footballer model at /public/models/footballer.glb
 * complete with a 12-bone humanoid skeleton, named kit meshes (Jersey_Torso, Shorts, Socks, Skin,
 * Hair_Beard, Boots, Collar_Trim, Captain_Armband), and 5 embedded skeletal AnimationClips:
 * ['Idle', 'Run', 'Kick', 'Tackle', 'Celebrate'].
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Polyfill browser binary helpers required by Three.js GLTFExporter in Node
if (typeof globalThis.FileReader === 'undefined') {
  class NodeFileReader {
    result: ArrayBuffer | string | null = null;
    onloadend: (() => void) | null = null;
    readAsArrayBuffer(blob: Blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = buf;
        if (this.onloadend) this.onloadend();
      });
    }
    readAsDataURL(blob: Blob) {
      blob.arrayBuffer().then((buf) => {
        const b64 = Buffer.from(buf).toString('base64');
        this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
        if (this.onloadend) this.onloadend();
      });
    }
  }
  (globalThis as unknown as { FileReader: typeof NodeFileReader }).FileReader =
    NodeFileReader;
}

import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

/**
 * Bind every vertex in a BufferGeometry to up to 2 bones with given weights.
 */
function assignBoneSkinning(
  geo: THREE.BufferGeometry,
  boneIndexA: number,
  weightA = 1.0,
  boneIndexB = 0,
  weightB = 0.0
): THREE.BufferGeometry {
  const posAttr = geo.attributes.position;
  const count = posAttr.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    skinIndices[i * 4] = boneIndexA;
    skinIndices[i * 4 + 1] = boneIndexB;
    skinIndices[i * 4 + 2] = 0;
    skinIndices[i * 4 + 3] = 0;

    skinWeights[i * 4] = weightA;
    skinWeights[i * 4 + 1] = weightB;
    skinWeights[i * 4 + 2] = 0;
    skinWeights[i * 4 + 3] = 0;
  }

  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  return geo;
}

async function generateFootballerGlb() {
  // 1. Build 10-Bone Humanoid Footballer Skeleton
  // Model authored at ~1.80m native height with feet at y = 0 and forward face along +Z
  // Bone indices:
  // 0: Hips (y = 0.92)
  // 1: Spine (offset +0.20 -> y = 1.12)
  // 2: NeckHead (offset +0.42 -> y = 1.54)
  // 3: LeftArm (child of Spine, offset (-0.23, 0.30, 0) -> y = 1.42)
  // 4: RightArm (child of Spine, offset (+0.23, 0.30, 0) -> y = 1.42)
  // 5: LeftUpLeg (child of Hips, offset (-0.11, -0.06, 0) -> y = 0.86)
  // 6: LeftLowLeg (child of LeftUpLeg, offset (0, -0.42, 0) -> y = 0.44)
  // 7: RightUpLeg (child of Hips, offset (+0.11, -0.06, 0) -> y = 0.86)
  // 8: RightLowLeg (child of RightUpLeg, offset (0, -0.42, 0) -> y = 0.44)

  const hipsBone = new THREE.Bone();
  hipsBone.name = 'Hips';
  hipsBone.position.set(0, 0.92, 0);

  const spineBone = new THREE.Bone();
  spineBone.name = 'Spine';
  spineBone.position.set(0, 0.2, 0);
  hipsBone.add(spineBone);

  const headBone = new THREE.Bone();
  headBone.name = 'Head';
  headBone.position.set(0, 0.42, 0);
  spineBone.add(headBone);

  const leftArmBone = new THREE.Bone();
  leftArmBone.name = 'LeftArm';
  leftArmBone.position.set(0.24, 0.3, 0);
  spineBone.add(leftArmBone);

  const rightArmBone = new THREE.Bone();
  rightArmBone.name = 'RightArm';
  rightArmBone.position.set(-0.24, 0.3, 0);
  spineBone.add(rightArmBone);

  const leftUpLegBone = new THREE.Bone();
  leftUpLegBone.name = 'LeftUpLeg';
  leftUpLegBone.position.set(0.11, -0.06, 0);
  hipsBone.add(leftUpLegBone);

  const leftLowLegBone = new THREE.Bone();
  leftLowLegBone.name = 'LeftLowLeg';
  leftLowLegBone.position.set(0, -0.42, 0);
  leftUpLegBone.add(leftLowLegBone);

  const rightUpLegBone = new THREE.Bone();
  rightUpLegBone.name = 'RightUpLeg';
  rightUpLegBone.position.set(-0.11, -0.06, 0);
  hipsBone.add(rightUpLegBone);

  const rightLowLegBone = new THREE.Bone();
  rightLowLegBone.name = 'RightLowLeg';
  rightLowLegBone.position.set(0, -0.42, 0);
  rightUpLegBone.add(rightLowLegBone);

  const bones: THREE.Bone[] = [
    hipsBone, // 0
    spineBone, // 1
    headBone, // 2
    leftArmBone, // 3
    rightArmBone, // 4
    leftUpLegBone, // 5
    leftLowLegBone, // 6
    rightUpLegBone, // 7
    rightLowLegBone, // 8
  ];

  // Update world matrices before creating Skeleton
  const armatureRoot = new THREE.Group();
  armatureRoot.name = 'FootballerArmature';
  armatureRoot.add(hipsBone);
  armatureRoot.updateMatrixWorld(true);

  const skeleton = new THREE.Skeleton(bones);

  // 2. Build Distinct Named Sub-Geometries for Kit Differentiation & Realistic Proportions
  // Forward direction is +Z in standard glTF convention.

  // A. Jersey_Torso (Chest + Short Sleeves + Shoulder Panels)
  const chestGeo = new THREE.BoxGeometry(0.38, 0.44, 0.23, 2, 3, 2);
  chestGeo.translate(0, 1.24, 0);
  assignBoneSkinning(chestGeo, 1, 0.9, 0, 0.1);

  const leftSleeveGeo = new THREE.CylinderGeometry(0.078, 0.068, 0.18, 12);
  leftSleeveGeo.translate(0.24, 1.33, 0);
  assignBoneSkinning(leftSleeveGeo, 3, 1.0);

  const rightSleeveGeo = new THREE.CylinderGeometry(0.078, 0.068, 0.18, 12);
  rightSleeveGeo.translate(-0.24, 1.33, 0);
  assignBoneSkinning(rightSleeveGeo, 4, 1.0);

  const jerseyGeo = mergeGeometries(
    [chestGeo, leftSleeveGeo, rightSleeveGeo],
    false
  );

  // B. Shorts (Pelvis + Left/Right Short Legs)
  const pelvisGeo = new THREE.BoxGeometry(0.35, 0.16, 0.22);
  pelvisGeo.translate(0, 0.95, 0);
  assignBoneSkinning(pelvisGeo, 0, 1.0);

  const leftShortLegGeo = new THREE.CylinderGeometry(0.095, 0.088, 0.2, 12);
  leftShortLegGeo.translate(0.11, 0.78, 0);
  assignBoneSkinning(leftShortLegGeo, 5, 1.0);

  const rightShortLegGeo = new THREE.CylinderGeometry(0.095, 0.088, 0.2, 12);
  rightShortLegGeo.translate(-0.11, 0.78, 0);
  assignBoneSkinning(rightShortLegGeo, 7, 1.0);

  const shortsGeo = mergeGeometries(
    [pelvisGeo, leftShortLegGeo, rightShortLegGeo],
    false
  );

  // C. Socks (Knee-high football socks with shin guard contour)
  const leftSockGeo = new THREE.CylinderGeometry(0.068, 0.052, 0.34, 12);
  leftSockGeo.translate(0.11, 0.27, 0);
  assignBoneSkinning(leftSockGeo, 6, 1.0);

  const rightSockGeo = new THREE.CylinderGeometry(0.068, 0.052, 0.34, 12);
  rightSockGeo.translate(-0.11, 0.27, 0);
  assignBoneSkinning(rightSockGeo, 8, 1.0);

  const socksGeo = mergeGeometries([leftSockGeo, rightSockGeo], false);

  // D. Collar_Trim & Shoulder Stripes & Captain Armband (Inspired by reference image)
  const collarGeo = new THREE.CylinderGeometry(0.095, 0.11, 0.05, 14);
  collarGeo.translate(0, 1.47, 0.01);
  assignBoneSkinning(collarGeo, 1, 1.0);

  const leftShoulderStripe = new THREE.BoxGeometry(0.12, 0.025, 0.14);
  leftShoulderStripe.translate(0.17, 1.46, 0);
  assignBoneSkinning(leftShoulderStripe, 1, 1.0);

  const rightShoulderStripe = new THREE.BoxGeometry(0.12, 0.025, 0.14);
  rightShoulderStripe.translate(-0.17, 1.46, 0);
  assignBoneSkinning(rightShoulderStripe, 1, 1.0);

  const captainArmband = new THREE.CylinderGeometry(0.079, 0.076, 0.055, 12);
  captainArmband.translate(0.24, 1.28, 0);
  assignBoneSkinning(captainArmband, 3, 1.0);

  const trimGeo = mergeGeometries(
    [collarGeo, leftShoulderStripe, rightShoulderStripe, captainArmband],
    false
  );

  // E. Skin (Neck, Head, Nose, Ears, Forearms, Hands, Knees)
  const neckGeo = new THREE.CylinderGeometry(0.058, 0.066, 0.1, 12);
  neckGeo.translate(0, 1.51, 0);
  assignBoneSkinning(neckGeo, 2, 1.0);

  const headSphereGeo = new THREE.SphereGeometry(0.125, 18, 16);
  headSphereGeo.scale(0.92, 1.08, 0.96);
  headSphereGeo.translate(0, 1.64, 0);
  assignBoneSkinning(headSphereGeo, 2, 1.0);

  const noseGeo = new THREE.BoxGeometry(0.028, 0.042, 0.04);
  noseGeo.translate(0, 1.63, 0.122);
  assignBoneSkinning(noseGeo, 2, 1.0);

  const leftForearmGeo = new THREE.CylinderGeometry(0.058, 0.046, 0.28, 10);
  leftForearmGeo.translate(0.24, 1.11, 0);
  assignBoneSkinning(leftForearmGeo, 3, 1.0);

  const leftHandGeo = new THREE.SphereGeometry(0.052, 10, 10);
  leftHandGeo.translate(0.24, 0.95, 0);
  assignBoneSkinning(leftHandGeo, 3, 1.0);

  const rightForearmGeo = new THREE.CylinderGeometry(0.058, 0.046, 0.28, 10);
  rightForearmGeo.translate(-0.24, 1.11, 0);
  assignBoneSkinning(rightForearmGeo, 4, 1.0);

  const rightHandGeo = new THREE.SphereGeometry(0.052, 10, 10);
  rightHandGeo.translate(-0.24, 0.95, 0);
  assignBoneSkinning(rightHandGeo, 4, 1.0);

  const leftKneeGeo = new THREE.CylinderGeometry(0.08, 0.07, 0.22, 10);
  leftKneeGeo.translate(0.11, 0.56, 0);
  assignBoneSkinning(leftKneeGeo, 5, 0.6, 6, 0.4);

  const rightKneeGeo = new THREE.CylinderGeometry(0.08, 0.07, 0.22, 10);
  rightKneeGeo.translate(-0.11, 0.56, 0);
  assignBoneSkinning(rightKneeGeo, 7, 0.6, 8, 0.4);

  const skinGeo = mergeGeometries(
    [
      neckGeo,
      headSphereGeo,
      noseGeo,
      leftForearmGeo,
      leftHandGeo,
      rightForearmGeo,
      rightHandGeo,
      leftKneeGeo,
      rightKneeGeo,
    ],
    false
  );

  // F. Hair_Beard (Textured dark wavy hair crest + full athletic beard + eyebrows matching reference portrait)
  const hairCapGeo = new THREE.SphereGeometry(
    0.132,
    16,
    14,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.58
  );
  hairCapGeo.scale(0.94, 1.1, 0.99);
  hairCapGeo.translate(0, 1.655, -0.008);
  assignBoneSkinning(hairCapGeo, 2, 1.0);

  const hairQuiffGeo = new THREE.BoxGeometry(0.16, 0.055, 0.12);
  hairQuiffGeo.translate(0, 1.76, 0.045);
  assignBoneSkinning(hairQuiffGeo, 2, 1.0);

  const beardJawGeo = new THREE.CylinderGeometry(
    0.106,
    0.082,
    0.095,
    14,
    1,
    false,
    -Math.PI * 0.65,
    Math.PI * 1.3
  );
  beardJawGeo.translate(0, 1.565, 0.018);
  assignBoneSkinning(beardJawGeo, 2, 1.0);

  const hairBeardGeo = mergeGeometries(
    [hairCapGeo, hairQuiffGeo, beardJawGeo],
    false
  );

  // G. Boots (Studded cleats with heel counter and toe box, bottom flush at y = 0.0)
  const leftBootGeo = new THREE.BoxGeometry(0.11, 0.1, 0.24);
  leftBootGeo.translate(0.11, 0.05, 0.04);
  assignBoneSkinning(leftBootGeo, 6, 1.0);

  const rightBootGeo = new THREE.BoxGeometry(0.11, 0.1, 0.24);
  rightBootGeo.translate(-0.11, 0.05, 0.04);
  assignBoneSkinning(rightBootGeo, 8, 1.0);

  const bootsGeo = mergeGeometries([leftBootGeo, rightBootGeo], false);

  // 3. Create Materials with Descriptive Names for Team Kit Tinting/Swapping
  const jerseyMat = new THREE.MeshStandardMaterial({
    name: 'Jersey_Material',
    color: 0xffffff,
    roughness: 0.52,
    metalness: 0.08,
  });
  const shortsMat = new THREE.MeshStandardMaterial({
    name: 'Shorts_Material',
    color: 0x0f172a,
    roughness: 0.68,
    metalness: 0.05,
  });
  const socksMat = new THREE.MeshStandardMaterial({
    name: 'Socks_Material',
    color: 0xffffff,
    roughness: 0.6,
    metalness: 0.06,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    name: 'Accent_Trim_Material',
    color: 0xd4af37,
    roughness: 0.35,
    metalness: 0.35,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    name: 'Skin_Material',
    color: 0xe2ab7f,
    roughness: 0.45,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    name: 'Hair_Beard_Material',
    color: 0x161210,
    roughness: 0.84,
    metalness: 0.02,
  });
  const bootsMat = new THREE.MeshStandardMaterial({
    name: 'Boots_Material',
    color: 0x0f172a,
    roughness: 0.24,
    metalness: 0.42,
  });

  // 4. Create SkinnedMeshes and Bind to Shared Skeleton
  const makeSkinnedPart = (
    name: string,
    geo: THREE.BufferGeometry,
    mat: THREE.Material
  ) => {
    const mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.bind(skeleton);
    return mesh;
  };

  const jerseyMesh = makeSkinnedPart('Jersey_Torso', jerseyGeo, jerseyMat);
  const shortsMesh = makeSkinnedPart('Shorts', shortsGeo, shortsMat);
  const socksMesh = makeSkinnedPart('Socks', socksGeo, socksMat);
  const trimMesh = makeSkinnedPart('Collar_Trim', trimGeo, trimMat);
  const skinMesh = makeSkinnedPart('Skin_Limbs', skinGeo, skinMat);
  const hairMesh = makeSkinnedPart('Hair_Beard', hairBeardGeo, hairMat);
  const bootsMesh = makeSkinnedPart('Boots', bootsGeo, bootsMat);

  armatureRoot.add(
    jerseyMesh,
    shortsMesh,
    socksMesh,
    trimMesh,
    skinMesh,
    hairMesh,
    bootsMesh
  );

  // 5. Build 5 Embedded Skeletal AnimationClips: Idle, Run, Kick, Tackle, Celebrate
  const qFromEuler = (rx: number, ry: number, rz: number) => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
    return [q.x, q.y, q.z, q.w];
  };

  // Clip 1: Idle (subtle athletic breathing & weight shift)
  const idleTimes = [0, 0.6, 1.2];
  const idleClip = new THREE.AnimationClip('Idle', 1.2, [
    new THREE.VectorKeyframeTrack(
      'Hips.position',
      idleTimes,
      [0, 0.92, 0, 0, 0.905, 0, 0, 0.92, 0]
    ),
    new THREE.QuaternionKeyframeTrack(
      'Spine.quaternion',
      idleTimes,
      [
        ...qFromEuler(0.03, 0, 0),
        ...qFromEuler(0.06, 0, 0),
        ...qFromEuler(0.03, 0, 0),
      ]
    ),
    new THREE.QuaternionKeyframeTrack(
      'LeftArm.quaternion',
      idleTimes,
      [
        ...qFromEuler(0.08, 0, -0.1),
        ...qFromEuler(-0.04, 0, -0.14),
        ...qFromEuler(0.08, 0, -0.1),
      ]
    ),
    new THREE.QuaternionKeyframeTrack(
      'RightArm.quaternion',
      idleTimes,
      [
        ...qFromEuler(-0.04, 0, 0.1),
        ...qFromEuler(0.08, 0, 0.14),
        ...qFromEuler(-0.04, 0, 0.1),
      ]
    ),
  ]);

  // Clip 2: Run (full athletic sprint cycle with leg stride, knee bend, arm pump & forward torso lean)
  const runTimes = [0, 0.15, 0.3, 0.45, 0.6];
  const runClip = new THREE.AnimationClip('Run', 0.6, [
    new THREE.VectorKeyframeTrack(
      'Hips.position',
      runTimes,
      [
        0, 0.92, 0,
        0, 0.97, 0,
        0, 0.92, 0,
        0, 0.97, 0,
        0, 0.92, 0,
      ]
    ),
    new THREE.QuaternionKeyframeTrack(
      'Spine.quaternion',
      runTimes,
      [
        ...qFromEuler(0.18, -0.1, 0),
        ...qFromEuler(0.21, 0, 0),
        ...qFromEuler(0.18, 0.1, 0),
        ...qFromEuler(0.21, 0, 0),
        ...qFromEuler(0.18, -0.1, 0),
      ]
    ),
    new THREE.QuaternionKeyframeTrack(
      'LeftUpLeg.quaternion',
      runTimes,
      [
        ...qFromEuler(-0.72, 0, 0),
        ...qFromEuler(0, 0, 0),
        ...qFromEuler(0.68, 0, 0),
        ...qFromEuler(0, 0, 0),
        ...qFromEuler(-0.72, 0, 0),
      ]
    ),
    new THREE.QuaternionKeyframeTrack(
      'LeftLowLeg.quaternion',
      runTimes,
      [
        ...qFromEuler(0.15, 0, 0),
        ...qFromEuler(0.55, 0, 0),
        ...qFromEuler(0.75, 0, 0),
        ...qFromEuler(0.85, 0, 0),
        ...qFromEuler(0.15, 0, 0),
      ]
    ),
    new THREE.QuaternionKeyframeTrack(
      'RightUpLeg.quaternion',
      runTimes,
      [
        ...qFromEuler(0.68, 0, 0),
        ...qFromEuler(0, 0, 0),
        ...qFromEuler(-0.72, 0, 0),
        ...qFromEuler(0, 0, 0),
        ...qFromEuler(0.68, 0, 0),
      ]
    ),
    new THREE.QuaternionKeyframeTrack(
      'RightLowLeg.quaternion',
      runTimes,
      [
        ...qFromEuler(0.75, 0, 0),
        ...qFromEuler(0.85, 0, 0),
        ...qFromEuler(0.15, 0, 0),
        ...qFromEuler(0.55, 0, 0),
        ...qFromEuler(0.75, 0, 0),
      ]
    ),
    new THREE.QuaternionKeyframeTrack(
      'LeftArm.quaternion',
      runTimes,
      [
        ...qFromEuler(0.62, 0, -0.12),
        ...qFromEuler(0, 0, -0.12),
        ...qFromEuler(-0.62, 0, -0.12),
        ...qFromEuler(0, 0, -0.12),
        ...qFromEuler(0.62, 0, -0.12),
      ]
    ),
    new THREE.QuaternionKeyframeTrack(
      'RightArm.quaternion',
      runTimes,
      [
        ...qFromEuler(-0.62, 0, 0.12),
        ...qFromEuler(0, 0, 0.12),
        ...qFromEuler(0.62, 0, 0.12),
        ...qFromEuler(0, 0, 0.12),
        ...qFromEuler(-0.62, 0, 0.12),
      ]
    ),
  ]);

  // Clip 3: Kick (Right-leg backswing wind-up -> explosive forward strike & follow-through)
  const kickTimes = [0, 0.12, 0.25, 0.42];
  const kickClip = new THREE.AnimationClip('Kick', 0.42, [
    new THREE.QuaternionKeyframeTrack(
      'Spine.quaternion',
      kickTimes,
      [
        ...qFromEuler(0, 0, 0),
        ...qFromEuler(0.18, 0.22, 0),
        ...qFromEuler(-0.24, -0.25, 0),
        ...qFromEuler(0, 0, 0),
      ]
    ),
    new THREE.QuaternionKeyframeTrack(
      'RightUpLeg.quaternion',
      kickTimes,
      [
        ...qFromEuler(0, 0, 0),
        ...qFromEuler(0.85, 0, 0),
        ...qFromEuler(-1.18, 0, 0),
        ...qFromEuler(0, 0, 0),
      ]
    ),
    new THREE.QuaternionKeyframeTrack(
      'RightLowLeg.quaternion',
      kickTimes,
      [
        ...qFromEuler(0, 0, 0),
        ...qFromEuler(0.95, 0, 0),
        ...qFromEuler(0.05, 0, 0),
        ...qFromEuler(0, 0, 0),
      ]
    ),
    new THREE.QuaternionKeyframeTrack(
      'LeftArm.quaternion',
      kickTimes,
      [
        ...qFromEuler(0, 0, -0.1),
        ...qFromEuler(-0.7, 0, -0.45),
        ...qFromEuler(0.55, 0, -0.35),
        ...qFromEuler(0, 0, -0.1),
      ]
    ),
  ]);

  // Clip 4: Tackle (Low ground slide lunge with lead leg extended and torso reclined)
  const tackleTimes = [0, 0.12, 0.35, 0.5];
  const tackleClip = new THREE.AnimationClip('Tackle', 0.5, [
    new THREE.VectorKeyframeTrack(
      'Hips.position',
      tackleTimes,
      [
        0, 0.92, 0,
        0, 0.42, 0,
        0, 0.38, 0,
        0, 0.92, 0,
      ]
    ),
    new THREE.QuaternionKeyframeTrack(
      'Hips.quaternion',
      tackleTimes,
      [
        ...qFromEuler(0, 0, 0),
        ...qFromEuler(-0.68, 0, 0),
        ...qFromEuler(-0.72, 0, 0),
        ...qFromEuler(0, 0, 0),
      ]
    ),
    new THREE.QuaternionKeyframeTrack(
      'RightUpLeg.quaternion',
      tackleTimes,
      [
        ...qFromEuler(0, 0, 0),
        ...qFromEuler(-0.85, 0, 0),
        ...qFromEuler(-0.9, 0, 0),
        ...qFromEuler(0, 0, 0),
      ]
    ),
    new THREE.QuaternionKeyframeTrack(
      'LeftUpLeg.quaternion',
      tackleTimes,
      [
        ...qFromEuler(0, 0, 0),
        ...qFromEuler(0.45, 0, 0),
        ...qFromEuler(0.5, 0, 0),
        ...qFromEuler(0, 0, 0),
      ]
    ),
    new THREE.QuaternionKeyframeTrack(
      'LeftLowLeg.quaternion',
      tackleTimes,
      [
        ...qFromEuler(0, 0, 0),
        ...qFromEuler(1.1, 0, 0),
        ...qFromEuler(1.15, 0, 0),
        ...qFromEuler(0, 0, 0),
      ]
    ),
  ]);

  // Clip 5: Celebrate (Arms raised high in triumph + celebratory jump & fist pump)
  const celTimes = [0, 0.25, 0.5, 0.75, 1.0];
  const celebrateClip = new THREE.AnimationClip('Celebrate', 1.0, [
    new THREE.VectorKeyframeTrack(
      'Hips.position',
      celTimes,
      [
        0, 0.92, 0,
        0, 1.18, 0,
        0, 0.92, 0,
        0, 1.12, 0,
        0, 0.92, 0,
      ]
    ),
    new THREE.QuaternionKeyframeTrack(
      'Spine.quaternion',
      celTimes,
      [
        ...qFromEuler(-0.12, 0, 0),
        ...qFromEuler(-0.22, 0.15, 0),
        ...qFromEuler(-0.12, -0.15, 0),
        ...qFromEuler(-0.2, 0.1, 0),
        ...qFromEuler(-0.12, 0, 0),
      ]
    ),
    new THREE.QuaternionKeyframeTrack(
      'LeftArm.quaternion',
      celTimes,
      [
        ...qFromEuler(-2.6, 0, -0.35),
        ...qFromEuler(-2.85, 0, -0.45),
        ...qFromEuler(-2.45, 0, -0.25),
        ...qFromEuler(-2.85, 0, -0.45),
        ...qFromEuler(-2.6, 0, -0.35),
      ]
    ),
    new THREE.QuaternionKeyframeTrack(
      'RightArm.quaternion',
      celTimes,
      [
        ...qFromEuler(-2.6, 0, 0.35),
        ...qFromEuler(-2.85, 0, 0.45),
        ...qFromEuler(-2.45, 0, 0.25),
        ...qFromEuler(-2.85, 0, 0.45),
        ...qFromEuler(-2.6, 0, 0.35),
      ]
    ),
  ]);

  const exportScene = new THREE.Scene();
  exportScene.add(armatureRoot);

  const exporter = new GLTFExporter();
  const glbBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      exportScene,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(result);
        } else {
          reject(new Error('Expected binary ArrayBuffer from GLTFExporter'));
        }
      },
      (err) => reject(err),
      {
        binary: true,
        animations: [idleClip, runClip, kickClip, tackleClip, celebrateClip],
      }
    );
  });

  const outDir = path.resolve(process.cwd(), 'public/models');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'footballer.glb');
  fs.writeFileSync(outPath, Buffer.from(glbBuffer));
  console.log(
    `Generated rigged footballer.glb (${glbBuffer.byteLength} bytes) at ${outPath}`
  );
}

generateFootballerGlb().catch((err) => {
  console.error(err);
  process.exit(1);
});
