import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createRealSkinnedFPHand, type RealSkinnedFPHand } from './glbHandLoader';

export interface WristPoseAngles {
  /** Roll around forearm axis (0 = palm down/neutral, >0 rotates palm inward/toward face for right hand) */
  roll?: number;
  /** Pitch flexion/extension of wrist (+ tilts fingers up, - tilts fingers down) */
  pitch?: number;
  /** Yaw ulnar/radial deviation of wrist */
  yaw?: number;
  /** Optional custom elbow pole direction override */
  pole?: THREE.Vector3;
}

export interface IKArmRig {
  isLeft: boolean;
  shoulderLocal: THREE.Vector3;
  upperLen: number;
  lowerLen: number;
  shoulderCap: THREE.Mesh;
  upperArm: THREE.Group;
  elbowCap: THREE.Mesh;
  forearm: THREE.Group;
  wristCap: THREE.Mesh;
  hand: RealSkinnedFPHand;
  /** Current solved world positions (for debugging / VFX / prop sync) */
  shoulderWorld: THREE.Vector3;
  elbowWorld: THREE.Vector3;
  wristWorld: THREE.Vector3;
}

export interface PlayerBodyRig {
  root: THREE.Group;
  torsoAnchor: THREE.Group;
  leftArm: IKArmRig;
  rightArm: IKArmRig;
  /** Update torso breathing & forward lean (0 = seated upright, 1 = leaning forward over table) */
  updateTorso: (lean: number, t: number, dt: number) => void;
  /** Solve 2-Bone Analytical IK for left or right arm from torso shoulder -> elbow -> wrist -> 25-bone hand */
  solveArm: (side: 'left' | 'right', targetWristWorld: THREE.Vector3, angles?: WristPoseAngles) => void;
}

const _loader = new GLTFLoader();
const _vDir = new THREE.Vector3();
const _vBend = new THREE.Vector3();
const _vForearmDir = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _vUp = new THREE.Vector3(0, 1, 0);
const _vRight = new THREE.Vector3();
const _vTrueUp = new THREE.Vector3();
const _mBasis = new THREE.Matrix4();
const _qBase = new THREE.Quaternion();
const _qLocal = new THREE.Quaternion();
const _eLocal = new THREE.Euler();
const _qSeg = new THREE.Quaternion();
const _yAxis = new THREE.Vector3(0, 1, 0);

function createJacketMaterials() {
  const jacketMat = new THREE.MeshStandardMaterial({
    color: 0x161a24,
    roughness: 0.82,
    metalness: 0.04,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xc2c6d0,
    roughness: 0.65,
    metalness: 0.05,
  });
  const cuffMat = new THREE.MeshStandardMaterial({
    color: 0x0b0d12,
    roughness: 0.92,
    metalness: 0.02,
  });
  return { jacketMat, stripeMat, cuffMat };
}

function buildSleeveSegment(
  topRadius: number,
  botRadius: number,
  jacketMat: THREE.Material,
  stripeMat: THREE.Material,
  addStripe: boolean
): THREE.Group {
  const g = new THREE.Group();
  // Unit-length cylinder along +Y (from -0.5 to +0.5), scaled on Y dynamically to exact bone length!
  const cyl = new THREE.Mesh(
    new THREE.CylinderGeometry(topRadius, botRadius, 1.0, 18, 1),
    jacketMat
  );
  cyl.castShadow = true;
  cyl.receiveShadow = true;
  g.add(cyl);

  if (addStripe) {
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.024, 0.96, 0.018),
      stripeMat
    );
    stripe.position.set(0, 0, (topRadius + botRadius) * 0.48);
    g.add(stripe);
  }
  return g;
}

function alignSegment(seg: THREE.Group, start: THREE.Vector3, end: THREE.Vector3) {
  _vMid.addVectors(start, end).multiplyScalar(0.5);
  seg.position.copy(_vMid);
  _vDir.subVectors(end, start);
  const len = Math.max(0.001, _vDir.length());
  _vDir.divideScalar(len);
  _qSeg.setFromUnitVectors(_yAxis, _vDir);
  seg.quaternion.copy(_qSeg);
  seg.scale.set(1, len, 1);
}

/**
 * Full-Body First-Person Player Character Rig:
 * - Seated torso in a dark garage track jacket (player_torso.glb) positioned right below the camera
 * - Anatomically anchored left & right shoulders (never detached, never floating!)
 * - Real-time 2-Bone Analytical IK (Shoulder -> Elbow -> Wrist) with natural downward/outward elbow pole
 * - Seamless Blender 5.3 25-bone skinned hands (fp_hand_left.glb / fp_hand_right.glb) locked to the wrists
 */
export function createPlayerBodyRig(): PlayerBodyRig {
  const root = new THREE.Group();
  root.name = 'PlayerFullBodyRig';

  const torsoAnchor = new THREE.Group();
  // Seated directly on the player's chair below the camera eyes (0, 1.68, 3.05)
  torsoAnchor.position.set(0, 0.56, 3.08);
  root.add(torsoAnchor);

  const { jacketMat, stripeMat, cuffMat } = createJacketMaterials();

  // Load Blender 5.3 headless FPS torso (jacket + stand-up collar + chest stripes + zipper)
  _loader.load(
    './assets/models/player_torso.glb',
    (gltf) => {
      const torso = gltf.scene;
      torso.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          obj.frustumCulled = false;
        }
      });
      torsoAnchor.add(torso);
    },
    undefined,
    (err) => {
      console.error('Failed to load player_torso.glb:', err);
    }
  );

  const makeArm = (isLeft: boolean): IKArmRig => {
    const sign = isLeft ? -1 : 1;
    const shoulderCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.145, 16, 12),
      jacketMat
    );
    shoulderCap.castShadow = true;
    root.add(shoulderCap);

    const upperArm = buildSleeveSegment(0.116, 0.142, jacketMat, stripeMat, true);
    root.add(upperArm);

    const elbowCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.116, 16, 12),
      jacketMat
    );
    elbowCap.castShadow = true;
    root.add(elbowCap);

    const forearm = buildSleeveSegment(0.088, 0.114, jacketMat, stripeMat, true);
    root.add(forearm);

    const wristCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.090, 16, 12),
      cuffMat
    );
    wristCap.castShadow = true;
    root.add(wristCap);

    const hand = createRealSkinnedFPHand(isLeft);
    root.add(hand.root);

    return {
      isLeft,
      shoulderLocal: new THREE.Vector3(sign * 0.62, 0.72, -0.06),
      upperLen: 1.24,
      lowerLen: 1.20,
      shoulderCap,
      upperArm,
      elbowCap,
      forearm,
      wristCap,
      hand,
      shoulderWorld: new THREE.Vector3(sign * 0.62, 1.28, 3.02),
      elbowWorld: new THREE.Vector3(sign * 0.92, 0.55, 2.55),
      wristWorld: new THREE.Vector3(sign * 0.72, 0.95, 2.25),
    };
  };

  const leftArm = makeArm(true);
  const rightArm = makeArm(false);

  let currentLean = 0;

  const updateTorso = (lean: number, t: number, dt: number) => {
    const k = 1 - Math.exp(-8 * dt);
    currentLean += (lean - currentLean) * k;
    const breathY = Math.sin(t * 1.55) * 0.012;
    torsoAnchor.position.set(0, 0.56 + breathY - currentLean * 0.06, 3.08 - currentLean * 0.36);
    torsoAnchor.rotation.set(-currentLean * 0.24, 0, Math.sin(t * 0.8) * 0.008);
    torsoAnchor.updateMatrixWorld(true);
  };

  const solveArm = (
    side: 'left' | 'right',
    targetWristWorld: THREE.Vector3,
    angles: WristPoseAngles = {}
  ) => {
    const arm = side === 'left' ? leftArm : rightArm;
    const sign = arm.isLeft ? -1 : 1;

    // 1. Compute live world shoulder position attached to the player's torso!
    arm.shoulderWorld.copy(arm.shoulderLocal).applyMatrix4(torsoAnchor.matrixWorld);

    // 2. 2-Bone Analytical IK (Law of Cosines) — GUARANTEED watertight shoulder -> elbow -> wrist!
    _vDir.subVectors(targetWristWorld, arm.shoulderWorld);
    const rawDist = _vDir.length();
    const minDist = Math.abs(arm.upperLen - arm.lowerLen) + 0.14;
    const maxDist = arm.upperLen + arm.lowerLen - 0.025;
    const d = THREE.MathUtils.clamp(rawDist, minDist, maxDist);

    if (rawDist > 1e-5) {
      _vDir.divideScalar(rawDist);
    } else {
      _vDir.set(0, -1, 0);
    }

    // Clamp actual wrist so arm never stretches past physical bone length
    arm.wristWorld.copy(arm.shoulderWorld).addScaledVector(_vDir, d);

    // Pole vector: elbow ALWAYS bends naturally DOWN and OUTWARD (never into ceiling!)
    if (angles.pole) {
      _vBend.copy(angles.pole);
    } else {
      _vBend.set(sign * 0.62, -0.88, 0.28);
    }
    // Project pole orthogonal to shoulder->wrist axis
    _vBend.addScaledVector(_vDir, -_vBend.dot(_vDir));
    if (_vBend.lengthSq() < 1e-5) {
      _vBend.set(sign * 0.6, -0.8, 0);
      _vBend.addScaledVector(_vDir, -_vBend.dot(_vDir));
    }
    _vBend.normalize();

    const L1 = arm.upperLen;
    const L2 = arm.lowerLen;
    const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));

    arm.elbowWorld
      .copy(arm.shoulderWorld)
      .addScaledVector(_vDir, a)
      .addScaledVector(_vBend, h);

    // 3. Position seamless shoulder cap, upper arm sleeve, elbow cap, forearm sleeve, and wrist cuff joint!
    arm.shoulderCap.position.copy(arm.shoulderWorld);
    alignSegment(arm.upperArm, arm.shoulderWorld, arm.elbowWorld);
    arm.elbowCap.position.copy(arm.elbowWorld);
    alignSegment(arm.forearm, arm.elbowWorld, arm.wristWorld);
    arm.wristCap.position.copy(arm.wristWorld);

    // 4. Lock the 25-bone Blender hand cleanly onto wristWorld, naturally aligned along the forearm!
    // In WebXR GLB hands, fingertips point along local -Z and back-of-hand faces local +Y.
    _vForearmDir.subVectors(arm.wristWorld, arm.elbowWorld).normalize();

    // Build orthonormal basis where -Z = forearmDir (wrist -> fingertips) and +Y ≈ world up
    _vRight.crossVectors(_vForearmDir, _vUp);
    if (_vRight.lengthSq() < 1e-4) {
      _vRight.set(1, 0, 0);
    } else {
      _vRight.normalize();
    }
    _vTrueUp.crossVectors(_vRight, _vForearmDir).normalize();

    // Matrix4.makeBasis(X, Y, Z) -> Z = -forearmDir so -Z points from elbow through wrist to fingertips!
    _mBasis.makeBasis(_vRight, _vTrueUp, _vForearmDir.clone().negate());
    _qBase.setFromRotationMatrix(_mBasis);

    // Apply natural human wrist rotation (roll around forearm, pitch, yaw)
    const roll = angles.roll ?? 0;
    const pitch = angles.pitch ?? 0;
    const yaw = angles.yaw ?? 0;
    _eLocal.set(pitch, yaw, roll, 'ZXY');
    _qLocal.setFromEuler(_eLocal);

    arm.hand.root.position.copy(arm.wristWorld);
    arm.hand.root.quaternion.copy(_qBase).multiply(_qLocal);
  };

  return {
    root,
    torsoAnchor,
    leftArm,
    rightArm,
    updateTorso,
    solveArm,
  };
}
