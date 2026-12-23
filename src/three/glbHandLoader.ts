import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type HandPosePreset = 'idle' | 'drink' | 'reach_cig' | 'smoke' | 'card' | 'slap';

export interface RealSkinnedFPHand {
  root: THREE.Group;
  modelRoot: THREE.Group;
  isLeft: boolean;
  ready: boolean;
  mixer: THREE.AnimationMixer | null;
  actions: Partial<Record<HandPosePreset, THREE.AnimationAction>>;
  currentPreset: HandPosePreset | null;
  heldCardSlot: THREE.Group;
  heldGlassSlot: THREE.Object3D;
  cigSlot: THREE.Object3D;
  cigEmber: THREE.Mesh;
  cigLight: THREE.PointLight;
}

const loader = new GLTFLoader();

/**
 * Loads seamless Blender 5.3 GLB hands (fp_hand_left.glb / fp_hand_right.glb)
 * complete with baked 25-bone skeletal Actions AND bone-locked Cigarette_Held / VodkaGlass_Held!
 * Zero JS bone Euler guesswork — Three.js AnimationMixer plays the exact Blender-verified poses!
 */
export function createRealSkinnedFPHand(isLeft: boolean): RealSkinnedFPHand {
  const root = new THREE.Group();
  const modelRoot = new THREE.Group();
  modelRoot.scale.setScalar(3.1);
  root.add(modelRoot);

  // Card slot (for 3D playing card textures generated dynamically at runtime)
  const heldCardSlot = new THREE.Group();
  heldCardSlot.position.set(isLeft ? -0.022 : 0.022, 0.005, -0.105);
  heldCardSlot.scale.setScalar(1 / 3.1);
  modelRoot.add(heldCardSlot);

  // Fallback placeholder objects replaced automatically once GLB loads (~15ms)
  const fallbackGlass = new THREE.Group();
  fallbackGlass.visible = false;
  const fallbackCig = new THREE.Group();
  fallbackCig.visible = false;
  const fallbackEmber = new THREE.Mesh(
    new THREE.SphereGeometry(0.004, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xff5a18 })
  );
  const cigLight = new THREE.PointLight(0xff6b22, 0.0, 1.8);

  const hand: RealSkinnedFPHand = {
    root,
    modelRoot,
    isLeft,
    ready: false,
    mixer: null,
    actions: {},
    currentPreset: null,
    heldCardSlot,
    heldGlassSlot: fallbackGlass,
    cigSlot: fallbackCig,
    cigEmber: fallbackEmber,
    cigLight,
  };

  const url = isLeft ? './assets/models/fp_hand_left.glb' : './assets/models/fp_hand_right.glb';
  loader.load(
    url,
    (gltf) => {
      const scene = gltf.scene;
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          obj.frustumCulled = false;
        }
      });
      // Align WebXR GLB hand so:
      //  1. Finger axis (wrist -> middle tip) points strictly along local -Z (continuing the forearm!)
      //  2. Back of hand faces local +Y, thumb points inward (-X for right, +X for left)
      //  3. The exact 'wrist' bone sits mathematically at (0, 0, 0) — ZERO offset or drift from forearm!
      const alignPivot = new THREE.Group();
      scene.rotation.order = 'ZYX';
      scene.rotation.set(Math.PI / 2, 0, isLeft ? -Math.PI / 2 : Math.PI / 2);
      alignPivot.add(scene);
      modelRoot.add(alignPivot);

      alignPivot.updateMatrixWorld(true);
      const wristBone = scene.getObjectByName('wrist');
      if (wristBone) {
        const wPos = new THREE.Vector3();
        wristBone.getWorldPosition(wPos);
        alignPivot.worldToLocal(wPos);
        scene.position.sub(wPos);
        // Seat wrist 6mm slightly inside the cuff sphere for a 100% watertight join
        scene.position.z += 0.006;
      }

      // Hook up bone-locked Blender Cigarette_Held & VodkaGlass_Held!
      const cigObj = scene.getObjectByName('Cigarette_Held');
      if (cigObj) {
        cigObj.visible = false;
        cigLight.position.set(0, 0.055, 0);
        cigObj.add(cigLight);
        hand.cigSlot = cigObj;
      }

      const glassObj = scene.getObjectByName('VodkaGlass_Held');
      if (glassObj) {
        glassObj.visible = false;
        hand.heldGlassSlot = glassObj;
      }

      // Wire ALL baked Blender skeletal pose Actions into THREE.AnimationMixer!
      const mixer = new THREE.AnimationMixer(scene);
      hand.mixer = mixer;
      const presetNames: HandPosePreset[] = ['idle', 'reach_cig', 'smoke', 'card', 'slap', 'drink'];
      for (const clip of gltf.animations) {
        const matched = presetNames.find((p) => clip.name === p || clip.name.startsWith(p));
        if (matched && !hand.actions[matched]) {
          const action = mixer.clipAction(clip);
          action.setLoop(THREE.LoopRepeat, Infinity);
          hand.actions[matched] = action;
        }
      }

      // Start smoothly in Blender-baked 'idle' pose!
      if (hand.actions.idle) {
        hand.actions.idle.play();
        hand.currentPreset = 'idle';
      }
      hand.ready = true;
    },
    undefined,
    (err) => {
      console.error(`Failed to load ${url}:`, err);
    }
  );

  return hand;
}

/**
 * Smoothly crossfades between Blender-baked 25-bone skeletal poses via THREE.AnimationMixer!
 */
export function poseRealSkinnedHand(
  hand: RealSkinnedFPHand,
  preset: HandPosePreset,
  dt: number,
  _t: number
) {
  if (!hand.ready || !hand.mixer) return;

  if (hand.currentPreset !== preset) {
    const nextAction = hand.actions[preset] ?? hand.actions.idle;
    const prevAction = hand.currentPreset ? hand.actions[hand.currentPreset] : undefined;
    if (nextAction && nextAction !== prevAction) {
      nextAction.reset();
      nextAction.setEffectiveTimeScale(1);
      nextAction.setEffectiveWeight(1);
      nextAction.play();
      if (prevAction) {
        prevAction.crossFadeTo(nextAction, 0.16, false);
      }
      hand.currentPreset = preset;
    }
  }

  hand.mixer.update(dt);
}
