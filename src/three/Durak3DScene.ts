import * as THREE from 'three';
import { soundManager } from '../audio/soundManager';
import { voiceManager } from '../audio/voiceManager';
import { Card, CardSkinId, RoundState, SeatPosition } from '../engine/types';
import {
  createBrickTexture,
  createFeltTexture,
  createWoodTexture,
  getCardBackTexture,
  getCardFaceTexture,
} from './cardTexture';
import {
  buildKolyaV2Rig,
  buildUnifiedCigarette,
  KolyaV2Rig,
} from './kolyaRig';
import {
  poseRealSkinnedHand,
  RealSkinnedFPHand,
} from './glbHandLoader';
import { createPlayerBodyRig, type PlayerBodyRig } from './playerBodyRig';

interface FlyingCardAnim {
  mesh: THREE.Mesh;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startRot: THREE.Euler;
  endRot: THREE.Euler;
  progress: number;
  duration: number;
  arcHeight: number;
}

interface SmokePuff {
  sprite: THREE.Sprite;
  age: number;
  maxAge: number;
  vel: THREE.Vector3;
  baseScale: number;
  maxOpacity: number;
}

function createSoftSmokeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  g.addColorStop(0, 'rgba(235, 242, 250, 0.72)');
  g.addColorStop(0.35, 'rgba(215, 226, 238, 0.36)');
  g.addColorStop(0.7, 'rgba(195, 210, 224, 0.10)');
  g.addColorStop(1, 'rgba(195, 210, 224, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface HoverHint {
  kind: 'vodka' | 'cigarette' | 'scattered_card';
  label: string;
  x: number;
  y: number;
}

export interface SceneCallbacks {
  onSelectSeat: (seat: SeatPosition) => void;
  onSelectTablePair: (pairIdx: number) => void;
  onDrinkVodka: () => void;
  onSmokeCigarette: () => void;
  onStealScatteredCard: (cardId: string) => void;
  onHoverHint: (hint: HoverHint | null) => void;
}

function easeInOutCubic(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeOutCubic(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return 1 - Math.pow(1 - c, 3);
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

/**
 * Real-time 3D First-Person 1-on-1 Underground Card Table (Three.js / WebGL) — v3:
 * - Interactive 3D hover+click props directly on the table:
 *   - Left Vodka Glass (hover glow + click to lift & drink shot at mouth level!)
 *   - Right Cigarette Ashtray (hover glow + click to lift & smoke at mouth level — NOT forehead!)
 *   - Scattered face-up 3D cards when Kolya falls (hover lift + click to stealth-swap or get slapped!)
 * - Kolya v3 with leather card-shark gloves, non-clipping high-arc card-placing arm,
 *   unmistakably distinct `bent_down` (leans forward-right on upright chair) vs `fallen`
 *   (chair + body topple sideways together — zero chair clipping!), and smooth cap landing/return!
 */
export class Durak3DScene {
  private container: HTMLElement;
  private callbacks: SceneCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private rafId = 0;
  private clock = new THREE.Clock();
  private disposed = false;

  // Environment & Interactive Table Props
  private lampGroup!: THREE.Group;
  private glassGroup!: THREE.Group;
  private glassGlowRing!: THREE.Mesh;
  private glassLiquidMesh!: THREE.Mesh;
  private ashtrayGroup!: THREE.Group;
  private ashtrayCigGroup!: THREE.Group;
  private ashtrayGlowRing!: THREE.Mesh;
  private propBounceTimer = 0;
  private smokePuffs: SmokePuff[] = [];
  private smokeTexture = createSoftSmokeTexture();

  // Hover state for interactive 3D objects
  private hoveredKind: 'none' | 'vodka' | 'cigarette' | 'scattered_card' = 'none';
  private hoveredScatteredCardId: string | null = null;

  // Living 3D Kolya-Kepka v3
  private kolya!: KolyaV2Rig;
  private blinkTimer = 2.6;
  private blinkAmount = 0;
  private kolyaSmokeCycle = 3.2;
  private kolyaSmokeExhaled = false;
  private kolyaImpatient = false;
  private kolyaBotSlapTimer = 0; // When Kolya catches you stealing his scattered card and slaps YOU!
  private kolyaPlayAnim: {
    active: boolean;
    t: number;
    targetPos: THREE.Vector3;
    released: boolean;
    targetMesh: THREE.Mesh | null;
  } = { active: false, t: 0, targetPos: new THREE.Vector3(), released: false, targetMesh: null };

  // Smooth cap settling & return helpers
  private capReturnStartPos = new THREE.Vector3();
  private capReturnStartQuat = new THREE.Quaternion();
  private capSettleStartQuat = new THREE.Quaternion();
  private capSettleTargetQuat = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(Math.PI, 0.55, 0.08)
  );

  // 3D Cards & Deck
  private deckGroup = new THREE.Group();
  private tableCardsGroup = new THREE.Group();
  private scatteredCardsGroup = new THREE.Group();
  private flyingCards: FlyingCardAnim[] = [];
  private lastTableSig = '';
  private lastTablePairs: string[] = [];
  private lastScatterSignature = '';

  // 3D Tossed Coin
  private coinMesh!: THREE.Mesh;
  private coinAnim = { active: false, t: 0, start: new THREE.Vector3(), end: new THREE.Vector3() };

  // Full-body First-Person Player Rig (torso + 2-Bone IK shoulders/elbows/forearms + 25-bone Blender GLB hands!)
  private playerBody!: PlayerBodyRig;
  private fpLeftHand!: RealSkinnedFPHand;
  private fpRightHand!: RealSkinnedFPHand;
  private fpLeftPos = new THREE.Vector3(-1.02, 0.62, 2.46);
  private fpRightPos = new THREE.Vector3(1.02, 0.62, 2.46);
  private fpLeftAction:
    | { kind: 'idle' }
    | { kind: 'drink'; t: number; picked: boolean; gulped: boolean; placed: boolean } = { kind: 'idle' };
  private fpHandAction:
    | { kind: 'idle' }
    | { kind: 'slap'; t: number; impacted: boolean }
    | {
        kind: 'place_card';
        t: number;
        targetPos: THREE.Vector3;
        released: boolean;
        targetMesh: THREE.Mesh | null;
      }
    | { kind: 'smoke'; t: number; picked: boolean; puffed: boolean; exhaled: boolean; stubbed: boolean } = { kind: 'idle' };

  // Camera
  private mouseNorm = { x: 0, y: 0 };
  private camMode:
    | 'idle'
    | 'lean_left'
    | 'lean_center'
    | 'lean_right'
    | 'slap_left'
    | 'slap_center'
    | 'slap_right'
    | 'bend_down' = 'idle';
  private shakeTimer = 0;
  private currentState: RoundState | null = null;
  private raycaster = new THREE.Raycaster();

  constructor(container: HTMLElement, callbacks: SceneCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0807);
    this.scene.fog = new THREE.FogExp2(0x0b0807, 0.085);

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(w < 640 ? 64 : 46, w / h, 0.1, 45);
    this.camera.position.set(0, 1.94, 3.16);
    this.camera.lookAt(0, 0.25, -0.68);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.buildLights();
    this.buildRoomAndTable();
    this.buildProps();
    this.kolya = buildKolyaV2Rig(this.scene);
    this.buildFirstPersonHands();
    this.buildTossedCoin();

    this.scene.add(this.deckGroup);
    this.scene.add(this.tableCardsGroup);
    this.scene.add(this.scatteredCardsGroup);

    window.addEventListener('resize', this.handleResize);
    this.container.addEventListener('pointermove', this.handlePointerMove);
    this.container.addEventListener('pointerleave', this.handlePointerLeave);
    this.container.addEventListener('click', this.handleClick);

    this.animate();
  }

  private buildLights() {
    this.scene.add(new THREE.AmbientLight(0x523f32, 1.25));

    const spot = new THREE.SpotLight(0xffddb0, 5.5, 15, Math.PI * 0.43, 0.6, 1.12);
    spot.position.set(0, 3.65, -0.15);
    spot.target.position.set(0, 0, -0.45);
    spot.castShadow = true;
    spot.shadow.mapSize.set(1024, 1024);
    spot.shadow.bias = -0.0005;
    this.scene.add(spot);
    this.scene.add(spot.target);

    const faceFill = new THREE.PointLight(0xffcba0, 1.75, 7);
    faceFill.position.set(0.55, 1.85, -1.05);
    this.scene.add(faceFill);

    const rim = new THREE.PointLight(0x4b749f, 1.15, 8);
    rim.position.set(-2.1, 2.2, -3.1);
    this.scene.add(rim);

    const handFill = new THREE.PointLight(0xffdfb8, 1.05, 4.6);
    handFill.position.set(0, 1.72, 2.65);
    this.scene.add(handFill);

    this.lampGroup = new THREE.Group();
    this.lampGroup.position.set(0, 3.9, -0.2);
    const cord = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 1.1, 6),
      new THREE.MeshBasicMaterial({ color: 0x111111 })
    );
    cord.position.y = -0.55;
    const shade = new THREE.Mesh(
      new THREE.ConeGeometry(0.48, 0.28, 12, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0x3b2c23,
        roughness: 0.78,
        metalness: 0.4,
        side: THREE.DoubleSide,
      })
    );
    shade.position.y = -1.15;
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xfff4d0 })
    );
    bulb.position.y = -1.24;
    this.lampGroup.add(cord, shade, bulb);
    this.scene.add(this.lampGroup);
  }

  private buildRoomAndTable() {
    const brickTex = createBrickTexture();
    const wallMat = new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.94 });

    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(14, 7), wallMat);
    backWall.position.set(0, 2.2, -4.4);
    this.scene.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(10, 7), wallMat);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-5.2, 2.2, -0.2);
    this.scene.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(10, 7), wallMat);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(5.2, 2.2, -0.2);
    this.scene.add(rightWall);

    const feltMat = new THREE.MeshStandardMaterial({
      map: createFeltTexture(),
      roughness: 0.9,
      metalness: 0.02,
    });
    const felt = new THREE.Mesh(new THREE.CylinderGeometry(2.38, 2.38, 0.08, 12), feltMat);
    felt.position.set(0, -0.04, -0.08);
    felt.receiveShadow = true;
    this.scene.add(felt);

    const woodMat = new THREE.MeshStandardMaterial({
      map: createWoodTexture(),
      roughness: 0.65,
      metalness: 0.08,
    });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(2.44, 0.17, 10, 12), woodMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, 0.03, -0.08);
    rim.receiveShadow = true;
    rim.castShadow = true;
    this.scene.add(rim);

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(2.2, 2.1, 1.3, 12),
      new THREE.MeshStandardMaterial({ color: 0x160d08, roughness: 0.9 })
    );
    base.position.set(0, -0.7, -0.08);
    this.scene.add(base);
  }

  private buildProps() {
    // 1. INTERACTIVE 3D VODKA SHOT GLASS (LEFT — hover to glow, click to drink!)
    this.glassGroup = new THREE.Group();
    this.glassGroup.position.set(-1.58, 0.02, 0.56);
    this.glassGroup.userData = { propKind: 'vodka' };

    // Invisible slightly wider hit cylinder so hovering/clicking the glass feels effortless
    const glassHit = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.42, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    glassHit.position.y = 0.2;
    glassHit.userData = { propKind: 'vodka' };
    this.glassGroup.add(glassHit);

    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.125, 0.092, 0.32, 12, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.42,
        roughness: 0.12,
        metalness: 0.15,
        side: THREE.DoubleSide,
      })
    );
    glass.position.y = 0.16;
    glass.userData = { propKind: 'vodka' };

    const glassBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.092, 0.04, 12),
      new THREE.MeshStandardMaterial({ color: 0xcbe7ff, transparent: true, opacity: 0.55, roughness: 0.1 })
    );
    glassBase.position.y = 0.02;

    this.glassLiquidMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.106, 0.084, 0.19, 12),
      new THREE.MeshStandardMaterial({
        color: 0xd8f3ff,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.12,
        transparent: true,
        opacity: 0.62,
        roughness: 0.08,
      })
    );
    this.glassLiquidMesh.position.y = 0.12;
    this.glassLiquidMesh.userData = { propKind: 'vodka' };

    this.glassGlowRing = new THREE.Mesh(
      new THREE.RingGeometry(0.13, 0.22, 24),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
      })
    );
    this.glassGlowRing.rotation.x = -Math.PI / 2;
    this.glassGlowRing.position.y = 0.008;

    this.glassGroup.add(glass, glassBase, this.glassLiquidMesh, this.glassGlowRing);
    this.scene.add(this.glassGroup);

    // 2. INTERACTIVE 3D SMOKING ASHTRAY + CIGARETTE (RIGHT — hover to glow, click to smoke!)
    this.ashtrayGroup = new THREE.Group();
    this.ashtrayGroup.position.set(1.56, 0.02, 0.58);
    this.ashtrayGroup.userData = { propKind: 'cigarette' };

    const ashtrayHit = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.34, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    ashtrayHit.position.y = 0.14;
    ashtrayHit.userData = { propKind: 'cigarette' };
    this.ashtrayGroup.add(ashtrayHit);

    const tray = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.2, 0.058, 14),
      new THREE.MeshStandardMaterial({ color: 0x5b616b, roughness: 0.48, metalness: 0.68 })
    );
    tray.position.y = 0.03;
    tray.castShadow = true;
    tray.userData = { propKind: 'cigarette' };
    this.ashtrayGroup.add(tray);

    this.ashtrayCigGroup = new THREE.Group();
    const aCig = buildUnifiedCigarette(0.24);
    aCig.group.rotation.z = Math.PI / 2 - 0.14;
    aCig.group.position.set(0.05, 0.085, 0);
    aCig.group.traverse((obj) => {
      obj.userData = { propKind: 'cigarette' };
    });
    this.ashtrayCigGroup.add(aCig.group);
    this.ashtrayGroup.add(this.ashtrayCigGroup);

    this.ashtrayGlowRing = new THREE.Mesh(
      new THREE.RingGeometry(0.21, 0.29, 24),
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
      })
    );
    this.ashtrayGlowRing.rotation.x = -Math.PI / 2;
    this.ashtrayGlowRing.position.y = 0.008;
    this.ashtrayGroup.add(this.ashtrayGlowRing);

    this.scene.add(this.ashtrayGroup);
  }

  private buildFirstPersonHands() {
    this.playerBody = createPlayerBodyRig();
    this.fpLeftHand = this.playerBody.leftArm.hand;
    this.fpRightHand = this.playerBody.rightArm.hand;
    this.scene.add(this.playerBody.root);
    this.playerBody.updateTorso(0, 0, 0.016);
    this.playerBody.solveArm('left', this.fpLeftPos, { roll: 0.48, pitch: 0.08, yaw: 0.18 });
    this.playerBody.solveArm('right', this.fpRightPos, { roll: -0.48, pitch: 0.08, yaw: -0.18 });
  }

  private buildTossedCoin() {
    this.coinMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, 0.022, 16),
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0x92400e,
        emissiveIntensity: 0.35,
        metalness: 0.85,
        roughness: 0.25,
      })
    );
    this.coinMesh.visible = false;
    this.coinMesh.castShadow = true;
    this.scene.add(this.coinMesh);
  }

  private create3DCardMesh(
    card: Card | null,
    trumpSuit: RoundState['trumpSuit'],
    skinId: CardSkinId,
    faceUp: boolean
  ): THREE.Mesh {
    const geo = new THREE.BoxGeometry(0.42, 0.008, 0.58);
    const sideMat = new THREE.MeshStandardMaterial({ color: 0xe2dccb, roughness: 0.8 });
    const backTex = getCardBackTexture(skinId);
    const backMat = new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.6 });
    const faceMat = card
      ? new THREE.MeshStandardMaterial({ map: getCardFaceTexture(card, trumpSuit), roughness: 0.52 })
      : backMat;

    const materials = faceUp
      ? [sideMat, sideMat, faceMat, backMat, sideMat, sideMat]
      : [sideMat, sideMat, backMat, faceMat, sideMat, sideMat];

    const mesh = new THREE.Mesh(geo, materials);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  private spawnSmokeCloud(
    origin: THREE.Vector3,
    count: number,
    towardPlayer = false,
    large = false
  ) {
    for (let i = 0; i < count; i++) {
      const baseScale = large ? 0.34 + Math.random() * 0.18 : 0.16 + Math.random() * 0.1;
      const mat = new THREE.SpriteMaterial({
        map: this.smokeTexture,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(baseScale, baseScale, 1);
      sprite.position.copy(origin).add(
        new THREE.Vector3(
          (Math.random() - 0.5) * (large ? 0.24 : 0.08),
          (Math.random() - 0.5) * 0.08,
          (Math.random() - 0.5) * 0.14
        )
      );
      this.scene.add(sprite);
      this.smokePuffs.push({
        sprite,
        age: 0,
        maxAge: (large ? 2.6 : 1.9) + Math.random() * 0.8,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * (large ? 0.28 : 0.16),
          (large ? 0.2 : 0.26) + Math.random() * 0.12,
          towardPlayer ? 0.45 : large ? -0.82 : -0.25
        ),
        baseScale,
        maxOpacity: large ? 0.34 : 0.22,
      });
    }
  }

  private clearSlot(slot: THREE.Group) {
    while (slot.children.length > 0) {
      slot.remove(slot.children[0]);
    }
  }

  public setImpatient(impatient: boolean) {
    this.kolyaImpatient = impatient;
  }

  public setCameraMode(mode: typeof this.camMode) {
    this.camMode = mode;
  }

  public triggerSlap3D() {
    this.fpRightHand.cigSlot.visible = false;
    this.fpRightHand.cigLight.intensity = 0;
    this.ashtrayCigGroup.visible = true;
    this.clearSlot(this.fpRightHand.heldCardSlot);

    this.fpHandAction = { kind: 'slap', t: 0, impacted: false };
  }

  public triggerBotSlapPlayer3D() {
    // Kolya catches you stealing a scattered card, jumps up & SLAPS YOU right in the camera!
    this.kolyaBotSlapTimer = 0.72;
    this.shakeTimer = 0.62;
    this.propBounceTimer = 0.55;
  }

  public triggerSmokePuff3D() {
    this.clearSlot(this.fpRightHand.heldCardSlot);
    // Start with EMPTY hand! Cigarette stays in ashtray until fingers actually reach & pick it up at t=0.22!
    this.fpRightHand.cigSlot.visible = false;
    this.fpRightHand.cigLight.intensity = 0;
    this.ashtrayCigGroup.visible = true;
    this.fpHandAction = { kind: 'smoke', t: 0, picked: false, puffed: false, exhaled: false, stubbed: false };
  }

  public triggerDrinkVodka3D() {
    // LEFT HAND reaches empty to the glass, picks it up physically, drinks, and sets it back!
    this.fpLeftHand.heldGlassSlot.visible = false;
    this.fpLeftAction = { kind: 'drink', t: 0, picked: false, gulped: false, placed: false };
  }

  public triggerCoinToss3D() {
    this.coinAnim = {
      active: true,
      t: 0,
      start: new THREE.Vector3(0.45, 0.78, 2.28),
      end: new THREE.Vector3(0, 0.05, -1.32),
    };
    this.coinMesh.visible = true;
  }

  public syncState(round: RoundState, skinId: CardSkinId) {
    const prevSlapId = this.currentState?.lastSlapEventId ?? 0;
    const prevDistractId = this.currentState?.lastDistractEventId ?? 0;
    const prevSmokeId = this.currentState?.lastSmokeEventId ?? 0;
    const prevDrinkId = this.currentState?.lastDrinkEventId ?? 0;
    const prevBotSlapId = this.currentState?.lastBotSlapEventId ?? 0;

    this.currentState = round;

    // Update liquid level in the 3D vodka glass based on shots remaining (2 -> full, 1 -> half, 0 -> empty)
    const shotScale = round.vodkaShotsLeft === 2 ? 1 : round.vodkaShotsLeft === 1 ? 0.52 : 0.01;
    this.glassLiquidMesh.visible = round.vodkaShotsLeft > 0;
    this.glassLiquidMesh.scale.y = shotScale;
    this.glassLiquidMesh.position.y = 0.04 + 0.08 * shotScale;

    if (round.lastSlapEventId > prevSlapId) {
      this.triggerSlap3D();
    }
    if (round.lastDistractEventId > prevDistractId) {
      this.triggerCoinToss3D();
    }
    if (round.lastSmokeEventId > prevSmokeId) {
      this.triggerSmokePuff3D();
    }
    if (round.lastDrinkEventId > prevDrinkId) {
      this.triggerDrinkVodka3D();
    }
    if (round.lastBotSlapEventId > prevBotSlapId) {
      this.triggerBotSlapPlayer3D();
    }

    // Smoothly return Kolya's cap to his head once he recovers from stun!
    const kState = round.seats[0];
    if (
      kState &&
      kState.mood !== 'stunned' &&
      (this.kolya.capState === 'on_table' || this.kolya.capState === 'settling')
    ) {
      this.capReturnStartPos.copy(this.kolya.cap.position);
      this.capReturnStartQuat.copy(this.kolya.cap.quaternion);
      this.kolya.capSettleT = 0;
      this.kolya.capState = 'returning';
    }

    this.rebuildDeck3D(round, skinId);
    this.rebuildTableCards3D(round, skinId);
    this.rebuildKolyaHandAndScattered3D(round, skinId);
  }

  private rebuildDeck3D(round: RoundState, skinId: CardSkinId) {
    while (this.deckGroup.children.length > 0) {
      this.deckGroup.remove(this.deckGroup.children[0]);
    }
    if (round.deck.length === 0) return;

    const trumpMesh = this.create3DCardMesh(round.trumpCard, round.trumpSuit, skinId, true);
    trumpMesh.position.set(-1.26, 0.018, -0.04);
    trumpMesh.rotation.y = Math.PI / 2 - 0.12;
    this.deckGroup.add(trumpMesh);

    if (round.deck.length > 1) {
      const layers = Math.min(8, Math.ceil(round.deck.length / 3));
      for (let i = 0; i < layers; i++) {
        const cMesh = this.create3DCardMesh(null, round.trumpSuit, skinId, false);
        cMesh.position.set(-1.48, 0.028 + i * 0.012, -0.04);
        cMesh.rotation.y = 0.05 + (i % 2) * 0.02;
        this.deckGroup.add(cMesh);
      }
    }
  }

  private rebuildTableCards3D(round: RoundState, skinId: CardSkinId) {
    const pairKeys = round.table.map((p) => `${p.attack.id}:${p.defense?.id ?? ''}`);
    const sig = `${pairKeys.join('|')}#${round.selectedTargetIndex}#${skinId}`;
    if (sig === this.lastTableSig) return;

    const prevPairs = this.lastTablePairs;
    this.lastTableSig = sig;
    this.lastTablePairs = pairKeys;

    while (this.tableCardsGroup.children.length > 0) {
      this.tableCardsGroup.remove(this.tableCardsGroup.children[0]);
    }
    this.flyingCards = [];

    const total = round.table.length;
    round.table.forEach((pair, idx) => {
      const cols = Math.min(total, 3);
      const row = Math.floor(idx / 3);
      const col = idx % 3;
      const x = (col - (cols - 1) / 2) * 0.64;
      const z = (row - (total > 3 ? 0.5 : 0)) * 0.72 + 0.05;

      const atkMesh = this.create3DCardMesh(pair.attack, round.trumpSuit, skinId, true);
      atkMesh.userData = { tablePairIndex: idx };
      const endPos = new THREE.Vector3(x, 0.022 + idx * 0.002, z);
      const endRot = new THREE.Euler(0, ((idx % 3) - 1) * 0.08, 0);

      const prevEntry = prevPairs[idx] ?? '';
      const isNewAttack = !prevEntry.startsWith(`${pair.attack.id}:`);

      if (isNewAttack && !pair.defense) {
        const fromPlayer = round.attacker === 'player';
        atkMesh.position.copy(endPos);
        atkMesh.rotation.copy(endRot);

        if (fromPlayer) {
          if (this.fpHandAction.kind === 'idle' || this.fpHandAction.kind === 'place_card') {
            this.clearSlot(this.fpRightHand.heldCardSlot);
            const heldClone = this.create3DCardMesh(pair.attack, round.trumpSuit, skinId, true);
            heldClone.rotation.set(0.18, 0, 0);
            this.fpRightHand.heldCardSlot.add(heldClone);
            atkMesh.visible = false;
            this.fpHandAction = {
              kind: 'place_card',
              t: 0,
              targetPos: endPos.clone(),
              released: false,
              targetMesh: atkMesh,
            };
          }
        } else {
          this.clearSlot(this.kolya.heldCardSlot);
          const heldClone = this.create3DCardMesh(pair.attack, round.trumpSuit, skinId, true);
          heldClone.rotation.set(0.22, Math.PI, 0);
          this.kolya.heldCardSlot.add(heldClone);
          atkMesh.visible = false;
          this.kolyaPlayAnim = {
            active: true,
            t: 0,
            targetPos: endPos.clone(),
            released: false,
            targetMesh: atkMesh,
          };
        }
      } else {
        atkMesh.position.copy(endPos);
        atkMesh.rotation.copy(endRot);
      }
      this.tableCardsGroup.add(atkMesh);

      if (pair.defense) {
        const defMesh = this.create3DCardMesh(pair.defense, round.trumpSuit, skinId, true);
        const defEnd = new THREE.Vector3(x + 0.11, 0.044 + idx * 0.002, z + 0.1);
        const defRot = new THREE.Euler(0, 0.16, 0);
        const isNewDef = !prevEntry.endsWith(`:${pair.defense.id}`);

        if (isNewDef) {
          defMesh.position.copy(defEnd);
          defMesh.rotation.copy(defRot);
          const defenderIsPlayer = round.attacker === 'bot';

          if (defenderIsPlayer) {
            if (this.fpHandAction.kind === 'idle' || this.fpHandAction.kind === 'place_card') {
              this.clearSlot(this.fpRightHand.heldCardSlot);
              const heldClone = this.create3DCardMesh(pair.defense, round.trumpSuit, skinId, true);
              heldClone.rotation.set(0.18, 0.12, 0);
              this.fpRightHand.heldCardSlot.add(heldClone);
              defMesh.visible = false;
              this.fpHandAction = {
                kind: 'place_card',
                t: 0,
                targetPos: defEnd.clone(),
                released: false,
                targetMesh: defMesh,
              };
            }
          } else {
            this.clearSlot(this.kolya.heldCardSlot);
            const heldClone = this.create3DCardMesh(pair.defense, round.trumpSuit, skinId, true);
            heldClone.rotation.set(0.22, Math.PI, 0);
            this.kolya.heldCardSlot.add(heldClone);
            defMesh.visible = false;
            this.kolyaPlayAnim = {
              active: true,
              t: 0,
              targetPos: defEnd.clone(),
              released: false,
              targetMesh: defMesh,
            };
          }
        } else {
          defMesh.position.copy(defEnd);
          defMesh.rotation.copy(defRot);
        }
        this.tableCardsGroup.add(defMesh);
      }
    });
  }

  private rebuildKolyaHandAndScattered3D(round: RoundState, skinId: CardSkinId) {
    const kState = round.seats[0];
    if (!kState) return;

    this.kolya.starsGroup.visible = kState.mood === 'stunned';
    this.kolya.phoneMesh.visible = kState.mood === 'on_phone';

    while (this.kolya.handCardsGroup.children.length > 0) {
      this.kolya.handCardsGroup.remove(this.kolya.handCardsGroup.children[0]);
    }

    if (kState.mood !== 'fallen') {
      const cardsToShow = round.botHand.slice(0, 6);
      const anyRevealed = cardsToShow.some((c) => round.peekCardIds.includes(c.id));
      const spacing = anyRevealed ? 0.46 : 0.24;

      cardsToShow.forEach((c, idx) => {
        const revealed = round.peekCardIds.includes(c.id);
        const mesh = this.create3DCardMesh(c, round.trumpSuit, skinId, revealed);
        const spread = (idx - (cardsToShow.length - 1) / 2) * spacing;
        // Clean staggered Z-depth so overlapping cards NEVER Z-fight or intersect through each other!
        const zStagger = idx * (anyRevealed ? 0.016 : 0.026);
        const yArch = (revealed ? 0.28 : 0.14) - Math.abs(spread) * 0.05;
        mesh.position.set(spread, yArch, (revealed ? 0.12 : 0) + zStagger);
        mesh.rotation.x = revealed ? 0.92 : 1.24;
        mesh.rotation.z = anyRevealed ? 0 : -spread * 0.14;
        this.kolya.handCardsGroup.add(mesh);
      });
    }

    // Scattered face-up 3D cards when Kolya falls off his chair — CLICKABLE to stealth-swap!
    const scatterSig =
      kState.mood === 'fallen'
        ? `fallen|${round.peekCardIds.join(',')}|${round.botHand.map((c) => c.id).join(',')}|${skinId}`
        : 'none';
    if (scatterSig === this.lastScatterSignature) return;
    this.lastScatterSignature = scatterSig;

    while (this.scatteredCardsGroup.children.length > 0) {
      this.scatteredCardsGroup.remove(this.scatteredCardsGroup.children[0]);
    }

    if (kState.mood === 'fallen') {
      const scatteredCards = round.botHand
        .filter((c) => round.peekCardIds.includes(c.id))
        .slice(0, 4);
      scatteredCards.forEach((card, idx) => {
        const mesh = this.create3DCardMesh(card, round.trumpSuit, skinId, true);
        const offsetX = (idx - (scatteredCards.length - 1) / 2) * 0.56;
        const offsetZ = (idx % 2) * 0.18 - 0.1;
        const baseY = 0.028 + idx * 0.002;
        mesh.position.set(offsetX, baseY, -0.92 + offsetZ);
        mesh.rotation.y = (idx - 1.5) * 0.25;
        mesh.userData = { scatteredCardId: card.id, baseY };
        this.scatteredCardsGroup.add(mesh);
      });
    }
  }

  private handleResize = () => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.fov = w < 640 ? 64 : 46;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handlePointerLeave = () => {
    this.hoveredKind = 'none';
    this.hoveredScatteredCardId = null;
    this.container.style.cursor = 'default';
    this.callbacks.onHoverHint(null);
  };

  private handlePointerMove = (e: PointerEvent) => {
    const rect = this.container.getBoundingClientRect();
    this.mouseNorm.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouseNorm.y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);

    const isPlayerTurn =
      this.currentState?.phase === 'player_attack' ||
      this.currentState?.phase === 'player_defend';

    if (!isPlayerTurn) {
      if (this.hoveredKind !== 'none') {
        this.hoveredKind = 'none';
        this.hoveredScatteredCardId = null;
        this.container.style.cursor = 'default';
        this.callbacks.onHoverHint(null);
      }
      return;
    }

    this.raycaster.setFromCamera(new THREE.Vector2(this.mouseNorm.x, this.mouseNorm.y), this.camera);

    // 1. Check scattered face-up cards (when Kolya fell!)
    if (this.scatteredCardsGroup.children.length > 0) {
      const sHits = this.raycaster.intersectObjects(this.scatteredCardsGroup.children, true);
      if (sHits.length > 0) {
        const cardId = sHits[0].object.userData?.scatteredCardId as string | undefined;
        if (cardId) {
          this.hoveredKind = 'scattered_card';
          this.hoveredScatteredCardId = cardId;
          this.container.style.cursor = 'pointer';
          this.callbacks.onHoverHint({
            kind: 'scattered_card',
            label: '🃏 Подменить карту (65% шанс / риск подзатыльника!)',
            x: e.clientX - rect.left,
            y: e.clientY - rect.top,
          });
          return;
        }
      }
    }

    // 2. Check 3D Vodka Glass (left)
    const vodkaShots = this.currentState?.vodkaShotsLeft ?? 0;
    if (this.glassGroup.visible && vodkaShots > 0) {
      const gHits = this.raycaster.intersectObjects([this.glassGroup], true);
      if (gHits.length > 0) {
        this.hoveredKind = 'vodka';
        this.hoveredScatteredCardId = null;
        this.container.style.cursor = 'pointer';
        this.callbacks.onHoverHint({
          kind: 'vodka',
          label: `🥃 Выпить стопку (${vodkaShots} ост. · +45% Кураж)`,
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
        });
        return;
      }
    }

    // 3. Check 3D Cigarette Ashtray (right)
    const smokeCharges = this.currentState?.trickCharges.smoke_puff ?? 0;
    if (this.ashtrayCigGroup.visible && smokeCharges > 0) {
      const aHits = this.raycaster.intersectObjects([this.ashtrayGroup], true);
      if (aHits.length > 0) {
        this.hoveredKind = 'cigarette';
        this.hoveredScatteredCardId = null;
        this.container.style.cursor = 'pointer';
        this.callbacks.onHoverHint({
          kind: 'cigarette',
          label: `🚬 Затянуться (${smokeCharges} ост. · +40% Кураж, +20% подсмотр)`,
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
        });
        return;
      }
    }

    if (this.hoveredKind !== 'none') {
      this.hoveredKind = 'none';
      this.hoveredScatteredCardId = null;
      this.container.style.cursor = 'default';
      this.callbacks.onHoverHint(null);
    }
  };

  private handleClick = (e: MouseEvent) => {
    const rect = this.container.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -(((e.clientY - rect.top) / rect.height) * 2 - 1)
    );
    this.raycaster.setFromCamera(ndc, this.camera);

    // 1. Click scattered face-up card -> stealth swap (65%) or get slapped by Kolya (35%)!
    if (this.scatteredCardsGroup.children.length > 0) {
      const sHits = this.raycaster.intersectObjects(this.scatteredCardsGroup.children, true);
      if (sHits.length > 0) {
        const cardId = sHits[0].object.userData?.scatteredCardId as string | undefined;
        if (cardId) {
          this.callbacks.onStealScatteredCard(cardId);
          return;
        }
      }
    }

    // 2. Click 3D Vodka Glass -> drink shot!
    if (this.glassGroup.visible && (this.currentState?.vodkaShotsLeft ?? 0) > 0) {
      const gHits = this.raycaster.intersectObjects([this.glassGroup], true);
      if (gHits.length > 0) {
        this.callbacks.onDrinkVodka();
        return;
      }
    }

    // 3. Click 3D Cigarette Ashtray -> take a puff!
    if (this.ashtrayCigGroup.visible && (this.currentState?.trickCharges.smoke_puff ?? 0) > 0) {
      const aHits = this.raycaster.intersectObjects([this.ashtrayGroup], true);
      if (aHits.length > 0) {
        this.callbacks.onSmokeCigarette();
        return;
      }
    }

    // 4. Click table defense pair
    const cardHits = this.raycaster.intersectObjects(this.tableCardsGroup.children, true);
    if (cardHits.length > 0) {
      const idx = cardHits[0].object.userData?.tablePairIndex;
      if (typeof idx === 'number') {
        this.callbacks.onSelectTablePair(idx);
        return;
      }
    }

    // 5. Click Kolya
    const seatHits = this.raycaster.intersectObjects([this.kolya.root], true);
    if (seatHits.length > 0) {
      this.callbacks.onSelectSeat('center');
    }
  };

  private animate = () => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;

    // 1. Hanging lamp sway
    this.lampGroup.rotation.z = Math.sin(t * 1.1) * 0.05;
    this.lampGroup.rotation.x = Math.cos(t * 0.8) * 0.022;

    // 2. Interactive Prop Hover Glow Rings & Scattered Card Lift!
    const isPlayerTurn =
      this.currentState?.phase === 'player_attack' ||
      this.currentState?.phase === 'player_defend';

    const vodkaReady = isPlayerTurn && (this.currentState?.vodkaShotsLeft ?? 0) > 0;
    const vodkaGlowMat = this.glassGlowRing.material as THREE.MeshBasicMaterial;
    const vodkaTargetOp =
      this.hoveredKind === 'vodka'
        ? 0.85
        : vodkaReady
          ? 0.14 + Math.sin(t * 3.0) * 0.06
          : 0.0;
    vodkaGlowMat.opacity = damp(vodkaGlowMat.opacity, vodkaTargetOp, 10, dt);
    const glassScale = this.hoveredKind === 'vodka' ? 1.1 : 1.0;
    this.glassGroup.scale.setScalar(damp(this.glassGroup.scale.x, glassScale, 12, dt));

    const cigReady = isPlayerTurn && (this.currentState?.trickCharges.smoke_puff ?? 0) > 0;
    const cigGlowMat = this.ashtrayGlowRing.material as THREE.MeshBasicMaterial;
    const cigTargetOp =
      this.hoveredKind === 'cigarette'
        ? 0.85
        : cigReady
          ? 0.14 + Math.sin(t * 3.0 + 1.5) * 0.06
          : 0.0;
    cigGlowMat.opacity = damp(cigGlowMat.opacity, cigTargetOp, 10, dt);
    const ashtrayScale = this.hoveredKind === 'cigarette' ? 1.08 : 1.0;
    this.ashtrayGroup.scale.setScalar(damp(this.ashtrayGroup.scale.x, ashtrayScale, 12, dt));

    // Lift hovered scattered card slightly so player knows it's clickable!
    for (const child of this.scatteredCardsGroup.children) {
      const id = child.userData?.scatteredCardId as string | undefined;
      const baseY = (child.userData?.baseY as number | undefined) ?? 0.03;
      const isHov = id && id === this.hoveredScatteredCardId;
      child.position.y = damp(child.position.y, isHov ? baseY + 0.085 : baseY, 14, dt);
      child.scale.setScalar(damp(child.scale.x, isHov ? 1.12 : 1.0, 14, dt));
    }

    // 3. Soft wispy billboard smoke puffs (ZERO blocky polygons!)
    if (this.ashtrayCigGroup.visible && Math.random() < dt * 2.2 && this.smokePuffs.length < 26) {
      this.spawnSmokeCloud(new THREE.Vector3(1.5, 0.13, 0.58), 1, false, false);
    }
    for (let i = this.smokePuffs.length - 1; i >= 0; i--) {
      const p = this.smokePuffs[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.scene.remove(p.sprite);
        p.sprite.material.dispose();
        this.smokePuffs.splice(i, 1);
      } else {
        const k = p.age / p.maxAge;
        p.sprite.position.addScaledVector(p.vel, dt);
        p.sprite.position.x += Math.sin(t * 2.0 + i) * 0.09 * dt;
        const sc = p.baseScale * (1 + easeOutCubic(k) * 2.4);
        p.sprite.scale.set(sc, sc, 1);
        const fade = k < 0.18 ? k / 0.18 : 1 - (k - 0.18) / 0.82;
        p.sprite.material.opacity = Math.max(0, fade * p.maxOpacity);
      }
    }

    // 4. Table props bounce on heavy slap
    if (this.propBounceTimer > 0) {
      this.propBounceTimer = Math.max(0, this.propBounceTimer - dt);
      const b = Math.abs(Math.sin(this.propBounceTimer * 20)) * (this.propBounceTimer / 0.65) * 0.16;
      this.glassGroup.position.y = 0.02 + b;
      this.glassGroup.rotation.z = Math.sin(this.propBounceTimer * 28) * 0.14;
      this.ashtrayGroup.position.y = 0.02 + b * 0.75;
    } else {
      this.glassGroup.position.y = damp(this.glassGroup.position.y, 0.02, 12, dt);
      this.glassGroup.rotation.z = damp(this.glassGroup.rotation.z, 0, 12, dt);
      this.ashtrayGroup.position.y = damp(this.ashtrayGroup.position.y, 0.02, 12, dt);
    }

    // 5. Smooth settling for released 3D cards
    for (let i = this.flyingCards.length - 1; i >= 0; i--) {
      const fc = this.flyingCards[i];
      fc.progress = Math.min(1, fc.progress + dt / fc.duration);
      const k = easeOutCubic(fc.progress);
      fc.mesh.position.lerpVectors(fc.startPos, fc.endPos, k);
      fc.mesh.position.y += Math.sin(fc.progress * Math.PI) * fc.arcHeight;
      fc.mesh.rotation.x = THREE.MathUtils.lerp(fc.startRot.x, fc.endRot.x, k);
      fc.mesh.rotation.y = THREE.MathUtils.lerp(fc.startRot.y, fc.endRot.y, k);
      if (fc.progress >= 1) this.flyingCards.splice(i, 1);
    }

    // 6. Tossed 3D coin
    if (this.coinAnim.active) {
      this.coinAnim.t += dt * 2.1;
      if (this.coinAnim.t >= 1) {
        this.coinAnim.active = false;
        this.coinMesh.visible = false;
      } else {
        const k = this.coinAnim.t;
        this.coinMesh.position.lerpVectors(this.coinAnim.start, this.coinAnim.end, k);
        this.coinMesh.position.y += Math.sin(k * Math.PI) * 0.74;
        this.coinMesh.rotation.x += dt * 18;
      }
    }

    // 7. SMOOTH FIRST-PERSON 3D BLACK-GLOVED HANDS (Cards / Mouth-Level Smoking / Mouth-Level Vodka Shot / Slap!)
    this.animateFirstPersonHands(dt, t);

    // 8. LIVING ORGANIC 3D KOLYA v3
    this.animateKolyaV3(dt, t);

    // 9. Smooth First-Person Camera
    const targetCamPos = new THREE.Vector3(
      this.mouseNorm.x * 0.2,
      1.94 + this.mouseNorm.y * 0.09,
      3.16
    );
    const targetLook = new THREE.Vector3(this.mouseNorm.x * 0.14, 0.25, -0.68);

    if (this.camMode.startsWith('lean_') || this.camMode.startsWith('slap_')) {
      targetCamPos.set(0, 2.02, 2.28);
      targetLook.set(0, 0.65, -2.05);
    } else if (this.camMode === 'bend_down') {
      targetCamPos.set(0, 1.18, 2.95);
      targetLook.set(0, -0.42, 0.4);
    } else if (this.fpLeftAction.kind === 'drink' && this.fpLeftAction.t > 0.35 && this.fpLeftAction.t < 0.72) {
      // Subtle head tilt back while throwing back a shot of vodka with left hand!
      targetLook.y += 0.34;
      targetCamPos.z += 0.08;
    } else if (this.fpHandAction.kind === 'smoke' && this.fpHandAction.t > 0.35 && this.fpHandAction.t < 0.75) {
      targetCamPos.z += 0.1;
    }

    const camAlpha = 1 - Math.exp(-6.2 * dt);
    this.camera.position.lerp(targetCamPos, camAlpha);
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const amp = this.shakeTimer * 0.22;
      this.camera.position.x += (Math.random() - 0.5) * amp;
      this.camera.position.y += (Math.random() - 0.5) * amp;
    }
    this.camera.lookAt(targetLook);

    this.renderer.render(this.scene, this.camera);
  };

  private animateFirstPersonHands(dt: number, t: number) {
    // 0. FULL-BODY TORSO BREATHING & NATURAL FORWARD LEAN (shoulders stay anchored to player's body!)
    let desiredLean = 0;
    if (this.camMode.startsWith('lean_') || this.camMode === 'bend_down') {
      desiredLean = 0.42;
    } else if (this.fpHandAction.kind === 'slap') {
      desiredLean = 0.56;
    } else if (this.fpHandAction.kind === 'place_card') {
      desiredLean = 0.34;
    } else if (this.fpHandAction.kind === 'smoke') {
      const k = this.fpHandAction.t;
      if (k < 0.30 || (k > 0.72 && k < 0.94)) desiredLean = 0.28;
    } else if (this.fpLeftAction.kind === 'drink') {
      const k = this.fpLeftAction.t;
      if (k < 0.28 || k > 0.74) desiredLean = 0.24;
    }
    this.playerBody.updateTorso(desiredLean, t, dt);

    // 1. FULL-BODY 2-BONE IK LEFT ARM (idle breathing OR reach -> grab -> drink -> set down vodka!)
    const lh = this.fpLeftHand;
    if (this.fpLeftAction.kind === 'idle') {
      const leftTarget = new THREE.Vector3(
        -1.02 + this.mouseNorm.x * 0.04,
        0.62 + Math.sin(t * 1.9) * 0.014,
        2.46
      );
      this.fpLeftPos.lerp(leftTarget, 1 - Math.exp(-7 * dt));
      this.playerBody.solveArm('left', this.fpLeftPos, {
        roll: -0.35 + Math.sin(t * 1.3) * 0.03,
        pitch: 0.06 + Math.sin(t * 1.5) * 0.02,
        yaw: 0.08,
      });
      poseRealSkinnedHand(lh, 'idle', dt, t);
    } else {
      this.fpLeftAction.t += dt / 2.6;
      const k = this.fpLeftAction.t;
      if (k >= 1) {
        lh.heldGlassSlot.visible = false;
        this.glassGroup.visible = true;
        this.fpLeftAction = { kind: 'idle' };
      } else {
        const restPos = new THREE.Vector3(-1.02, 0.62, 2.46);
        const pickLeftPos = new THREE.Vector3(-1.32, 0.30, 1.24);
        const mouthLeftPos = new THREE.Vector3(-0.22, 1.10, 2.34);

        let roll = 1.55;
        let pitch = 0.06;
        let yaw = 0.06;

        if (k < 0.24) {
          // Reach empty left hand to glass with thumb UP (+1.55 rad) & palm facing right toward the glass!
          poseRealSkinnedHand(lh, 'idle', dt, t);
          const u = easeInOutCubic(k / 0.24);
          this.fpLeftPos.lerpVectors(restPos, pickLeftPos, u);
          this.fpLeftPos.y += Math.sin(u * Math.PI) * 0.06;
          roll = THREE.MathUtils.lerp(-0.35, 1.55, u);
          pitch = THREE.MathUtils.lerp(0.06, -0.05, u);
          yaw = THREE.MathUtils.lerp(0.08, 0.04, u);
          if (k >= 0.21 && !this.fpLeftAction.picked) {
            this.fpLeftAction.picked = true;
            this.glassGroup.visible = false;
            lh.heldGlassSlot.visible = true;
          }
        } else if (k < 0.56) {
          // Fingers curl tightly around upright glass and lift cleanly to mouth!
          poseRealSkinnedHand(lh, 'drink', dt, t);
          const u = easeInOutCubic((k - 0.24) / 0.32);
          this.fpLeftPos.lerpVectors(pickLeftPos, mouthLeftPos, u);
          this.fpLeftPos.y += Math.sin(u * Math.PI) * 0.09;
          roll = 1.55;
          pitch = THREE.MathUtils.lerp(-0.05, 0.10, u);
          yaw = THREE.MathUtils.lerp(0.04, 0.12, u);
        } else if (k < 0.74) {
          // Tilt glass rim inward toward lips & play gulp SFX right on contact!
          poseRealSkinnedHand(lh, 'drink', dt, t);
          if (!this.fpLeftAction.gulped) {
            this.fpLeftAction.gulped = true;
            soundManager.play('vodka_gulp');
          }
          const p = easeInOutCubic((k - 0.56) / 0.18);
          this.fpLeftPos.copy(mouthLeftPos).add(new THREE.Vector3(0.04 * p, 0.03 * p, 0.04 * p));
          roll = 1.55 - 0.85 * p;
          pitch = 0.10 + 0.14 * p;
          yaw = 0.12;
        } else if (k < 0.90) {
          // Lower glass smoothly back onto the table
          poseRealSkinnedHand(lh, 'drink', dt, t);
          const u = easeInOutCubic((k - 0.74) / 0.16);
          this.fpLeftPos.lerpVectors(mouthLeftPos, pickLeftPos, u);
          this.fpLeftPos.y += Math.sin(u * Math.PI) * 0.06;
          roll = THREE.MathUtils.lerp(0.70, 1.55, u);
          pitch = THREE.MathUtils.lerp(0.24, -0.05, u);
          yaw = THREE.MathUtils.lerp(0.12, 0.04, u);
          if (k >= 0.87 && !this.fpLeftAction.placed) {
            this.fpLeftAction.placed = true;
            lh.heldGlassSlot.visible = false;
            this.glassGroup.visible = true;
          }
        } else {
          // Empty relaxed hand glides back to idle
          poseRealSkinnedHand(lh, 'idle', dt, t);
          const u = easeInOutCubic((k - 0.90) / 0.10);
          this.fpLeftPos.lerpVectors(pickLeftPos, restPos, u);
          roll = THREE.MathUtils.lerp(1.55, -0.35, u);
          pitch = THREE.MathUtils.lerp(-0.05, 0.06, u);
          yaw = THREE.MathUtils.lerp(0.04, 0.08, u);
        }

        this.playerBody.solveArm('left', this.fpLeftPos, { roll, pitch, yaw });
      }
    }

    // 2. FULL-BODY 2-BONE IK RIGHT ARM (idle / place_card / 7-phase smoke / slap)
    const rh = this.fpRightHand;

    if (this.fpHandAction.kind === 'idle') {
      const idlePos = new THREE.Vector3(
        1.02 + this.mouseNorm.x * 0.05,
        0.62 + Math.sin(t * 2.0 + 1.1) * 0.014,
        2.46
      );
      this.fpRightPos.lerp(idlePos, 1 - Math.exp(-7 * dt));
      this.playerBody.solveArm('right', this.fpRightPos, {
        roll: 0.35 + Math.sin(t * 1.2) * 0.03,
        pitch: 0.06 + Math.cos(t * 1.4) * 0.02,
        yaw: -0.08,
      });
      poseRealSkinnedHand(rh, 'idle', dt, t);
      return;
    }

    if (this.fpHandAction.kind === 'place_card') {
      this.fpHandAction.t += dt / 0.56;
      const k = this.fpHandAction.t;

      if (k >= 1) {
        if (!this.fpHandAction.released && this.fpHandAction.targetMesh) {
          this.fpHandAction.targetMesh.visible = true;
        }
        this.clearSlot(rh.heldCardSlot);
        this.fpHandAction = { kind: 'idle' };
        return;
      }

      poseRealSkinnedHand(rh, 'card', dt, t);

      const startPos = new THREE.Vector3(0.45, 0.94, 2.22);
      const placePos = this.fpHandAction.targetPos.clone().add(new THREE.Vector3(0.08, 0.24, 0.42));
      const restPos = new THREE.Vector3(0.78, 0.88, 2.28);

      if (k < 0.54) {
        const u = easeInOutCubic(k / 0.54);
        this.fpRightPos.lerpVectors(startPos, placePos, u);
        this.fpRightPos.y += Math.sin(u * Math.PI) * 0.20;
        this.playerBody.solveArm('right', this.fpRightPos, {
          roll: THREE.MathUtils.lerp(-0.48, -1.05, u),
          pitch: THREE.MathUtils.lerp(0.08, -0.22, u),
          yaw: THREE.MathUtils.lerp(-0.18, -0.05, u),
        });
      } else {
        if (!this.fpHandAction.released) {
          this.fpHandAction.released = true;
          this.clearSlot(rh.heldCardSlot);
          if (this.fpHandAction.targetMesh) {
            const tm = this.fpHandAction.targetMesh;
            const endPos = tm.position.clone();
            const endRot = tm.rotation.clone();
            tm.position.copy(endPos).add(new THREE.Vector3(0, 0.14, 0.06));
            tm.visible = true;
            this.flyingCards.push({
              mesh: tm,
              startPos: tm.position.clone(),
              endPos,
              startRot: new THREE.Euler(0.15, endRot.y, 0),
              endRot,
              progress: 0,
              duration: 0.12,
              arcHeight: 0.04,
            });
          }
        }
        const u = easeInOutCubic((k - 0.54) / 0.46);
        this.fpRightPos.lerpVectors(placePos, restPos, u);
        this.fpRightPos.y += Math.sin(u * Math.PI) * 0.12;
        this.playerBody.solveArm('right', this.fpRightPos, {
          roll: THREE.MathUtils.lerp(-1.05, -0.48, u),
          pitch: THREE.MathUtils.lerp(-0.22, 0.08, u),
          yaw: THREE.MathUtils.lerp(-0.05, -0.18, u),
        });
      }
      return;
    }

    if (this.fpHandAction.kind === 'smoke') {
      // 7-PHASE FULL-BODY 2-BONE IK CIGARETTE RITUAL (3.8s):
      // Shoulder stays locked on torso, elbow ALWAYS bends naturally down-right!
      this.fpHandAction.t += dt / 3.8;
      const k = this.fpHandAction.t;

      if (k >= 1) {
        rh.cigSlot.visible = false;
        rh.cigLight.intensity = 0;
        const chargesLeft = this.currentState?.trickCharges.smoke_puff ?? 1;
        this.ashtrayCigGroup.visible = chargesLeft > 0;
        this.fpHandAction = { kind: 'idle' };
        return;
      }

      const restPos = new THREE.Vector3(1.02, 0.62, 2.46);
      const ashtrayPickPos = new THREE.Vector3(1.36, 0.34, 1.02);
      // True lip level (well below camera eyes, never blocking Kolya's face!)
      const mouthPos = new THREE.Vector3(0.24, 1.06, 2.28);
      const stubPos = new THREE.Vector3(1.38, 0.28, 1.00);

      let roll = 0.35;
      let pitch = 0.06;
      let yaw = -0.08;

      if (k < 0.2) {
        // Phase 1: Reach empty hand to ashtray tilted at the exact angle of the resting cigarette (ZERO teleport!)
        poseRealSkinnedHand(rh, 'reach_cig', dt, t);
        const u = easeInOutCubic(k / 0.2);
        this.fpRightPos.lerpVectors(restPos, ashtrayPickPos, u);
        this.fpRightPos.y += Math.sin(u * Math.PI) * 0.08;
        roll = THREE.MathUtils.lerp(0.35, 0.95, u);
        pitch = THREE.MathUtils.lerp(0.06, -0.22, u);
        yaw = THREE.MathUtils.lerp(-0.08, -0.04, u);
      } else if (k < 0.28) {
        // Phase 2: Pinch & lift the cigarette smoothly off the ashtray rim!
        poseRealSkinnedHand(rh, 'smoke', dt, t);
        const u = easeInOutCubic((k - 0.2) / 0.08);
        this.fpRightPos.copy(ashtrayPickPos).add(new THREE.Vector3(0, -0.025 * Math.sin(u * Math.PI), 0));
        roll = 0.95;
        pitch = -0.22;
        yaw = -0.04;
        if (k >= 0.23 && !this.fpHandAction.picked) {
          this.fpHandAction.picked = true;
          this.ashtrayCigGroup.visible = false;
          rh.cigSlot.visible = true;
          rh.cigLight.intensity = 0.55;
        }
      } else if (k < 0.5) {
        // Phase 3: Bend elbow naturally down-right, bringing pinched cigarette smoothly to MOUTH!
        poseRealSkinnedHand(rh, 'smoke', dt, t);
        const u = easeInOutCubic((k - 0.28) / 0.22);
        this.fpRightPos.lerpVectors(ashtrayPickPos, mouthPos, u);
        this.fpRightPos.y += Math.sin(u * Math.PI) * 0.08;
        roll = THREE.MathUtils.lerp(0.95, 1.05, u);
        pitch = THREE.MathUtils.lerp(-0.22, 0.08, u);
        yaw = THREE.MathUtils.lerp(-0.04, -0.06, u);
        rh.cigLight.intensity = 0.6 + u * 0.65;
      } else if (k < 0.65) {
        // Phase 4: Slow deep inhale at lips — play smoke_puff SFX right as you inhale!
        poseRealSkinnedHand(rh, 'smoke', dt, t);
        if (!this.fpHandAction.puffed) {
          this.fpHandAction.puffed = true;
          soundManager.play('smoke_puff');
        }
        const p = (k - 0.5) / 0.15;
        this.fpRightPos.copy(mouthPos).add(new THREE.Vector3(-0.02 * Math.sin(p * Math.PI), Math.sin(p * Math.PI) * 0.02, 0.03 * p));
        roll = 1.05;
        pitch = 0.08;
        yaw = -0.06;
        rh.cigLight.intensity = 1.15 + Math.sin(p * Math.PI) * 1.45;
        (rh.cigEmber.material as THREE.MeshBasicMaterial).color.setHex(
          p > 0.15 && p < 0.85 ? 0xffc63d : 0xff5a18
        );
      } else if (k < 0.8) {
        // Phase 5: Exhale lush rolling smoke cloud & lower hand back down to ashtray!
        poseRealSkinnedHand(rh, 'smoke', dt, t);
        if (!this.fpHandAction.exhaled) {
          this.fpHandAction.exhaled = true;
          this.spawnSmokeCloud(new THREE.Vector3(0, 1.34, 2.26), 10, false, true);
        }
        const u = easeInOutCubic((k - 0.65) / 0.15);
        this.fpRightPos.lerpVectors(mouthPos, stubPos, u);
        this.fpRightPos.y += Math.sin(u * Math.PI) * 0.06;
        roll = THREE.MathUtils.lerp(1.05, 0.92, u);
        pitch = THREE.MathUtils.lerp(0.08, -0.22, u);
        yaw = THREE.MathUtils.lerp(-0.06, -0.04, u);
        rh.cigLight.intensity = (1 - u) * 0.85;
        (rh.cigEmber.material as THREE.MeshBasicMaterial).color.setHex(0xff5a18);
      } else if (k < 0.92) {
        // Phase 6: Tap / stub cigarette gently against ashtray rim with realistic twist + ash puff!
        poseRealSkinnedHand(rh, 'smoke', dt, t);
        const p = (k - 0.8) / 0.12;
        const twist = Math.sin(p * Math.PI * 2.5) * 0.22;
        const press = Math.sin(p * Math.PI) * 0.04;
        this.fpRightPos.copy(stubPos).add(new THREE.Vector3(0, -press, 0));
        roll = 0.92 + twist;
        pitch = -0.22 - press * 1.2;
        yaw = -0.04 + twist * 0.3;
        if (p > 0.55 && !this.fpHandAction.stubbed) {
          this.fpHandAction.stubbed = true;
          this.spawnSmokeCloud(new THREE.Vector3(1.52, 0.14, 0.58), 3, false, false);
          rh.cigSlot.visible = false;
          rh.cigLight.intensity = 0;
          const chargesLeft = this.currentState?.trickCharges.smoke_puff ?? 1;
          this.ashtrayCigGroup.visible = chargesLeft > 0;
        }
      } else {
        // Phase 7: Empty relaxed hand glides cleanly back to idle rest!
        poseRealSkinnedHand(rh, 'idle', dt, t);
        const u = easeInOutCubic((k - 0.92) / 0.08);
        this.fpRightPos.lerpVectors(stubPos, restPos, u);
        this.fpRightPos.y += Math.sin(u * Math.PI) * 0.06;
        roll = THREE.MathUtils.lerp(0.92, 0.35, u);
        pitch = THREE.MathUtils.lerp(-0.22, 0.06, u);
        yaw = THREE.MathUtils.lerp(-0.04, -0.08, u);
      }

      this.playerBody.solveArm('right', this.fpRightPos, { roll, pitch, yaw });
      return;
    }

    if (this.fpHandAction.kind === 'slap') {
      poseRealSkinnedHand(rh, 'slap', dt, t);

      this.fpHandAction.t += dt / 0.62;
      const k = this.fpHandAction.t;
      if (k >= 1) {
        this.fpHandAction = { kind: 'idle' };
        return;
      }
      const restPos = new THREE.Vector3(0.78, 0.88, 2.28);
      const windupPos = new THREE.Vector3(1.72, 1.32, 1.98);
      const strikeEndPos = new THREE.Vector3(-0.78, 1.32, 0.62);

      if (k < 0.3) {
        const w = easeInOutCubic(k / 0.3);
        this.fpRightPos.lerpVectors(restPos, windupPos, w);
        this.playerBody.solveArm('right', this.fpRightPos, {
          roll: THREE.MathUtils.lerp(-0.48, 0.25, w),
          pitch: THREE.MathUtils.lerp(0.08, -0.10, w),
          yaw: THREE.MathUtils.lerp(-0.18, -0.55, w),
        });
      } else if (k < 0.62) {
        const s = easeOutCubic((k - 0.3) / 0.32);
        if (k >= 0.44 && !this.fpHandAction.impacted) {
          this.fpHandAction.impacted = true;
          soundManager.play('trick_slap');
          window.setTimeout(() => soundManager.play('glass_rattle'), 120);
          this.shakeTimer = 0.48;
          this.propBounceTimer = 0.62;
          // Detach Kolya's 3D tweed flat cap RIGHT ON IMPACT!
          if (this.kolya.capState === 'on_head') {
            this.scene.attach(this.kolya.cap);
          }
          this.kolya.cap.visible = true;
          this.kolya.capVel.set(1.05, 2.25, 1.45);
          this.kolya.capAngVel.set(6.8, 4.6, -8.4);
          this.kolya.capState = 'flying';
        }
        this.fpRightPos.lerpVectors(windupPos, strikeEndPos, s);
        this.fpRightPos.z -= Math.sin(s * Math.PI) * 0.45;
        this.playerBody.solveArm('right', this.fpRightPos, {
          roll: THREE.MathUtils.lerp(0.25, -0.55, s),
          pitch: -0.08,
          yaw: THREE.MathUtils.lerp(-0.55, 0.65, s),
        });
      } else {
        const u = easeInOutCubic((k - 0.62) / 0.38);
        this.fpRightPos.lerpVectors(strikeEndPos, restPos, u);
        this.playerBody.solveArm('right', this.fpRightPos, {
          roll: THREE.MathUtils.lerp(-0.55, -0.48, u),
          pitch: THREE.MathUtils.lerp(-0.08, 0.08, u),
          yaw: THREE.MathUtils.lerp(0.65, -0.18, u),
        });
      }
    }
  }

  private animateKolyaV3(dt: number, t: number) {
    const kState = this.currentState?.seats[0];
    if (!kState) return;
    const k = this.kolya;

    // 1. Smooth Eyelid Blinking
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) this.blinkTimer = 2.6 + Math.random() * 2.4;
    const targetBlink = this.blinkTimer < 0.14 ? 1 : 0;
    this.blinkAmount = damp(this.blinkAmount, targetBlink, 26, dt);
    const lidRot = THREE.MathUtils.lerp(-0.68, 0.48, this.blinkAmount);
    k.leftEyelid.rotation.x = lidRot;
    k.rightEyelid.rotation.x = lidRot;

    // 2. Eye-Tracking
    const eyeYaw = Math.sin(t * 0.7) * 0.08 + this.mouseNorm.x * 0.16;
    const eyePitch = -0.06 + this.mouseNorm.y * 0.08;
    k.leftEye.rotation.set(eyePitch, eyeYaw, 0);
    k.rightEye.rotation.set(eyePitch, eyeYaw, 0);

    // 3. Hinged Talking Jaw synced to voiceManager
    const talking = voiceManager.isSpeaking();
    const targetJawRot = talking ? 0.16 + Math.abs(Math.sin(t * 18)) * 0.22 : 0;
    k.jawPivot.rotation.x = damp(k.jawPivot.rotation.x, targetJawRot, 22, dt);

    // 4. Eyebrows
    const targetBrowTilt =
      kState.mood === 'angry' || this.kolyaBotSlapTimer > 0
        ? 0.38
        : kState.mood === 'stunned'
          ? -0.32
          : this.kolyaImpatient
            ? 0.2
            : 0.05;
    k.leftBrow.rotation.z = damp(k.leftBrow.rotation.z, -targetBrowTilt, 10, dt);
    k.rightBrow.rotation.z = damp(k.rightBrow.rotation.z, targetBrowTilt, 10, dt);

    // 5. Left Gloved Arm (flared wide & behind card fan -> ZERO card clipping even when 4+ peeked cards spread!)
    const cardsSpreadWide = (this.currentState?.peekCardIds.length ?? 0) > 0;
    const armOutSpread = cardsSpreadWide ? 0.44 : 0.34;
    let targetLeftShoulderX = 0.18 + Math.sin(t * 1.4) * 0.03;
    let targetLeftShoulderZ = -armOutSpread;
    let targetLeftElbowX = -0.32;
    let targetLeftElbowY = -0.06;
    let targetLeftWristZ = 0.08;

    if (kState.mood === 'normal') {
      this.kolyaSmokeCycle -= dt;
      if (this.kolyaSmokeCycle <= -3.2) {
        this.kolyaSmokeCycle = 5.5 + Math.random() * 3.5;
        this.kolyaSmokeExhaled = false;
      }
      if (this.kolyaSmokeCycle < 0 && this.kolyaSmokeCycle > -2.2) {
        const phase = -this.kolyaSmokeCycle / 2.2;
        const lift = Math.sin(Math.min(1, phase) * Math.PI);
        targetLeftShoulderX = THREE.MathUtils.lerp(0.06, -0.84, lift);
        targetLeftShoulderZ = THREE.MathUtils.lerp(-0.26, 0.28, lift);
        targetLeftElbowX = THREE.MathUtils.lerp(-0.22, -1.28, lift);
        targetLeftElbowY = THREE.MathUtils.lerp(0.06, 0.64, lift);
        targetLeftWristZ = 0.14 * lift;
        k.cigLight.intensity = 0.4 + lift * 1.15;
        (k.cigEmber.material as THREE.MeshBasicMaterial).color.setHex(
          lift > 0.65 ? 0xffbb33 : 0xff5a18
        );
        if (phase > 0.68 && !this.kolyaSmokeExhaled) {
          this.kolyaSmokeExhaled = true;
          this.spawnSmokeCloud(new THREE.Vector3(0, 1.26, -1.82), 4, true, false);
        }
      } else {
        k.cigLight.intensity = 0.35;
        (k.cigEmber.material as THREE.MeshBasicMaterial).color.setHex(0xff5a18);
      }
    }

    k.leftShoulder.rotation.x = damp(k.leftShoulder.rotation.x, targetLeftShoulderX, 6.5, dt);
    k.leftShoulder.rotation.z = damp(k.leftShoulder.rotation.z, targetLeftShoulderZ, 6.5, dt);
    k.leftElbow.rotation.x = damp(k.leftElbow.rotation.x, targetLeftElbowX, 6.5, dt);
    k.leftElbow.rotation.y = damp(k.leftElbow.rotation.y, targetLeftElbowY, 6.5, dt);
    k.leftWrist.rotation.z = damp(k.leftWrist.rotation.z, targetLeftWristZ, 8, dt);

    // 6. Right Gloved Arm (flared wide & behind card fan -> ZERO card clipping; ARCS HIGH OVER CARDS when placing!)
    let targetRightShoulderX = 0.18 + Math.cos(t * 1.3) * 0.03;
    let targetRightShoulderY = 0;
    let targetRightShoulderZ = armOutSpread;
    let targetRightElbowX = -0.32;
    let targetRightElbowY = 0.06;
    let targetRightWristX = 0;
    let playTorsoLean = 0;

    if (this.kolyaBotSlapTimer > 0) {
      // KOLYA SLAPS THE PLAYER ("Ты чё, охуел?!")
      this.kolyaBotSlapTimer = Math.max(0, this.kolyaBotSlapTimer - dt);
      const p = 1 - this.kolyaBotSlapTimer / 0.72;
      if (p < 0.35) {
        const u = easeOutCubic(p / 0.35);
        playTorsoLean = 0.32 * u;
        targetRightShoulderX = THREE.MathUtils.lerp(0.06, -1.65, u);
        targetRightShoulderZ = THREE.MathUtils.lerp(0.26, 0.75, u);
        targetRightElbowX = THREE.MathUtils.lerp(-0.22, -0.2, u);
      } else if (p < 0.65) {
        const u = easeOutCubic((p - 0.35) / 0.3);
        playTorsoLean = 0.38;
        targetRightShoulderX = -1.58;
        targetRightShoulderZ = THREE.MathUtils.lerp(0.75, -0.65, u);
        targetRightElbowX = 0.08;
        targetRightWristX = 0.35;
      } else {
        const u = easeInOutCubic((p - 0.65) / 0.35);
        playTorsoLean = 0.38 * (1 - u);
        targetRightShoulderX = THREE.MathUtils.lerp(-1.58, 0.06, u);
        targetRightShoulderZ = THREE.MathUtils.lerp(-0.65, 0.26, u);
        targetRightElbowX = THREE.MathUtils.lerp(0.08, -0.22, u);
      }
    } else if (this.kolyaPlayAnim.active) {
      this.kolyaPlayAnim.t += dt / 0.76;
      const p = this.kolyaPlayAnim.t;
      if (p >= 1) {
        if (!this.kolyaPlayAnim.released && this.kolyaPlayAnim.targetMesh) {
          this.kolyaPlayAnim.targetMesh.visible = true;
        }
        this.clearSlot(k.heldCardSlot);
        this.kolyaPlayAnim.active = false;
      } else if (p < 0.26) {
        // Lift elbow smoothly UP & OVER the right edge of his card fan (ZERO card clipping!)
        const u = easeInOutCubic(p / 0.26);
        targetRightShoulderX = THREE.MathUtils.lerp(0.06, -0.78, u);
        targetRightShoulderZ = THREE.MathUtils.lerp(0.26, 0.42, u);
        targetRightElbowX = THREE.MathUtils.lerp(-0.22, -0.72, u);
        targetRightElbowY = THREE.MathUtils.lerp(-0.06, -0.35, u);
      } else if (p < 0.62) {
        // Arc high OVER the card fan and lay card down onto the green felt!
        const u = easeInOutCubic((p - 0.26) / 0.36);
        const aimYaw = THREE.MathUtils.clamp(-this.kolyaPlayAnim.targetPos.x * 0.32, -0.38, 0.38);
        playTorsoLean = 0.16 * u;
        targetRightShoulderX = THREE.MathUtils.lerp(-0.78, -1.02, u);
        targetRightShoulderY = aimYaw * u;
        targetRightShoulderZ = THREE.MathUtils.lerp(0.42, 0.08, u);
        targetRightElbowX = THREE.MathUtils.lerp(-0.72, 0.28, u);
        targetRightElbowY = THREE.MathUtils.lerp(-0.35, -0.14, u);
        targetRightWristX = THREE.MathUtils.lerp(-0.1, 0.35, u);
      } else {
        if (!this.kolyaPlayAnim.released) {
          this.kolyaPlayAnim.released = true;
          this.clearSlot(k.heldCardSlot);
          if (this.kolyaPlayAnim.targetMesh) {
            const tm = this.kolyaPlayAnim.targetMesh;
            const endPos = tm.position.clone();
            const endRot = tm.rotation.clone();
            tm.position.copy(endPos).add(new THREE.Vector3(0, 0.18, -0.22));
            tm.visible = true;
            this.flyingCards.push({
              mesh: tm,
              startPos: tm.position.clone(),
              endPos,
              startRot: new THREE.Euler(-0.18, endRot.y, 0),
              endRot,
              progress: 0,
              duration: 0.16,
              arcHeight: 0.08,
            });
          }
        }
        // Return along a high clean arc back outside the card fan!
        const u = easeInOutCubic((p - 0.62) / 0.38);
        playTorsoLean = 0.16 * (1 - u);
        targetRightShoulderX = THREE.MathUtils.lerp(-1.02, 0.06, u);
        targetRightShoulderZ = THREE.MathUtils.lerp(0.08, 0.26, u);
        targetRightElbowX = THREE.MathUtils.lerp(0.28, -0.22, u);
        targetRightElbowY = THREE.MathUtils.lerp(-0.14, -0.06, u);
        targetRightWristX = THREE.MathUtils.lerp(0.35, 0, u);
      }
    } else if (kState.mood === 'bent_down') {
      // Reaching right arm down toward the floor behind the table rail!
      targetRightShoulderX = 0.45;
      targetRightShoulderZ = 0.38;
      targetRightElbowX = 0.2;
    } else if (kState.mood === 'on_phone') {
      targetRightShoulderX = -0.62;
      targetRightShoulderZ = 0.12;
      targetRightElbowX = -1.28;
      targetRightElbowY = -0.38;
    } else if (this.kolyaImpatient && kState.mood === 'normal') {
      targetRightShoulderX = -0.24;
      targetRightShoulderZ = 0.34;
      targetRightElbowX = Math.sin(t * 14) * 0.16;
      targetRightWristX = Math.sin(t * 14) * 0.22;
    }

    k.rightShoulder.rotation.x = damp(k.rightShoulder.rotation.x, targetRightShoulderX, 10, dt);
    k.rightShoulder.rotation.y = damp(k.rightShoulder.rotation.y, targetRightShoulderY, 10, dt);
    k.rightShoulder.rotation.z = damp(k.rightShoulder.rotation.z, targetRightShoulderZ, 10, dt);
    k.rightElbow.rotation.x = damp(k.rightElbow.rotation.x, targetRightElbowX, 10, dt);
    k.rightElbow.rotation.y = damp(k.rightElbow.rotation.y, targetRightElbowY, 10, dt);
    k.rightWrist.rotation.x = damp(k.rightWrist.rotation.x, targetRightWristX, 12, dt);

    // 7. UNMISTAKABLY DISTINCT POSES: `bent_down` (chair upright, leans forward-right!) vs `fallen` (CHAIR + BODY topple sideways left together — ZERO clipping!)
    let targetTorsoX = 0;
    let targetTorsoY = 0.18 + Math.sin(t * 2.0) * 0.022;
    let targetTorsoZ = playTorsoLean * 0.5;
    let targetTorsoRotX = playTorsoLean + Math.sin(t * 1.2) * 0.02;
    let targetTorsoRotZ = Math.sin(t * 0.85) * 0.024;

    let targetChairX = 0;
    let targetChairY = 0.52;
    let targetChairRotZ = 0;
    let targetChairRotX = 0;

    if (kState.mood === 'fallen') {
      // TOPPLES SIDEWAYS LEFT TOGETHER WITH THE WOODEN CHAIR! (Zero backrest clipping!)
      targetChairX = -0.52;
      targetChairY = 0.16;
      targetChairRotZ = 1.08;
      targetChairRotX = -0.18;

      targetTorsoX = -0.58;
      targetTorsoY = -0.34;
      targetTorsoZ = -0.05;
      targetTorsoRotZ = 1.12;
      targetTorsoRotX = -0.15;
    } else if (kState.mood === 'bent_down') {
      // CHAIR STAYS UPRIGHT — Kolya leans SIDEWAYS-DOWN BEHIND THE TABLE RAIL to his right (NEVER clips into table felt!)
      targetTorsoX = 0.56;
      targetTorsoY = -0.06;
      targetTorsoZ = -0.26;
      targetTorsoRotX = 0.14;
      targetTorsoRotZ = -0.46;
    } else if (kState.mood === 'peeking') {
      // Stretches NECK forward OVER the table without chest clipping through the wooden rim!
      targetTorsoRotX = 0.24;
      targetTorsoZ = 0.16;
      targetTorsoY = 0.28;
    } else if (kState.mood === 'stunned') {
      targetTorsoRotX = -0.24;
      targetTorsoRotZ = Math.sin(t * 5.8) * 0.15;
      k.starsGroup.rotation.y += dt * 4.5;
    } else if (kState.mood === 'on_phone') {
      targetTorsoRotZ = -0.12;
    } else if (kState.mood === 'angry') {
      targetTorsoRotX = 0.22;
      targetTorsoZ = 0.26;
    }

    k.chairGroup.position.x = damp(k.chairGroup.position.x, targetChairX, 6.5, dt);
    k.chairGroup.position.y = damp(k.chairGroup.position.y, targetChairY, 6.5, dt);
    k.chairGroup.rotation.z = damp(k.chairGroup.rotation.z, targetChairRotZ, 6.5, dt);
    k.chairGroup.rotation.x = damp(k.chairGroup.rotation.x, targetChairRotX, 6.5, dt);

    k.torso.position.x = damp(k.torso.position.x, targetTorsoX, 6.5, dt);
    k.torso.position.y = damp(k.torso.position.y, targetTorsoY, 6.5, dt);
    k.torso.position.z = damp(k.torso.position.z, targetTorsoZ, 6.5, dt);
    k.torso.rotation.x = damp(k.torso.rotation.x, targetTorsoRotX, 6.5, dt);
    k.torso.rotation.z = damp(k.torso.rotation.z, targetTorsoRotZ, 6.5, dt);

    // Keep Kolya's hand cards upright & cleanly ABOVE the green felt when he leans sideways for 20₽!
    const cardTargetZ = kState.mood === 'bent_down' ? -k.torso.rotation.z : 0;
    const cardTargetY = kState.mood === 'bent_down' ? 0.54 : 0.34;
    k.handCardsGroup.rotation.z = damp(k.handCardsGroup.rotation.z, cardTargetZ, 10, dt);
    k.handCardsGroup.position.y = damp(k.handCardsGroup.position.y, cardTargetY, 10, dt);

    const targetHeadY = Math.sin(t * 0.85) * 0.1 + this.mouseNorm.x * 0.14;
    const targetHeadX = Math.sin(t * 1.15) * 0.04 + (playTorsoLean > 0 ? 0.12 : 0);
    k.head.rotation.y = damp(k.head.rotation.y, targetHeadY, 6, dt);
    k.head.rotation.x = damp(k.head.rotation.x, targetHeadX, 6, dt);
    k.neck.position.z = damp(k.neck.position.z, kState.mood === 'peeking' ? 0.34 : 0.04, 7, dt);

    // 8. SILKY-SMOOTH FLYING, BOUNCING, SETTLING & RETURNING 3D CAP ANIMATION!
    if (k.capState === 'flying') {
      k.cap.position.addScaledVector(k.capVel, dt);
      k.capVel.y -= 8.8 * dt;
      k.cap.rotation.x += k.capAngVel.x * dt;
      k.cap.rotation.y += k.capAngVel.y * dt;
      k.cap.rotation.z += k.capAngVel.z * dt;

      if (k.cap.position.y <= 0.175) {
        k.cap.position.y = 0.175;
        if (Math.abs(k.capVel.y) > 0.55) {
          k.capVel.y = -k.capVel.y * 0.38;
          k.capVel.x *= 0.45;
          k.capVel.z *= 0.45;
          k.capAngVel.multiplyScalar(0.45);
        } else {
          // Enter smooth damped rolling/settling phase instead of snapping!
          k.capState = 'settling';
          k.capSettleT = 0;
          this.capSettleStartQuat.copy(k.cap.quaternion);
        }
      }
    } else if (k.capState === 'settling') {
      k.capSettleT = Math.min(1, k.capSettleT + dt / 0.42);
      const u = easeOutCubic(k.capSettleT);
      k.cap.position.x = damp(k.cap.position.x, THREE.MathUtils.clamp(k.cap.position.x, 0.65, 1.15), 8, dt);
      k.cap.position.z = damp(k.cap.position.z, THREE.MathUtils.clamp(k.cap.position.z, -0.9, -0.18), 8, dt);
      k.cap.position.y = damp(k.cap.position.y, 0.175, 10, dt);
      k.cap.quaternion.slerpQuaternions(this.capSettleStartQuat, this.capSettleTargetQuat, u);
      if (k.capSettleT >= 1) {
        k.capState = 'on_table';
      }
    } else if (k.capState === 'returning') {
      // Smoothly arcs back onto Kolya's head when he recovers!
      k.capSettleT = Math.min(1, k.capSettleT + dt / 0.48);
      const u = easeInOutCubic(k.capSettleT);
      const anchorWorldPos = new THREE.Vector3();
      const anchorWorldQuat = new THREE.Quaternion();
      k.capAnchor.getWorldPosition(anchorWorldPos);
      k.capAnchor.getWorldQuaternion(anchorWorldQuat);

      k.cap.position.lerpVectors(this.capReturnStartPos, anchorWorldPos, u);
      k.cap.position.y += Math.sin(u * Math.PI) * 0.45;
      k.cap.quaternion.slerpQuaternions(this.capReturnStartQuat, anchorWorldQuat, u);

      if (k.capSettleT >= 1) {
        k.capAnchor.add(k.cap);
        k.cap.position.set(0, 0, 0);
        k.cap.rotation.set(0, 0, 0);
        k.capState = 'on_head';
      }
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.container.removeEventListener('pointermove', this.handlePointerMove);
    this.container.removeEventListener('pointerleave', this.handlePointerLeave);
    this.container.removeEventListener('click', this.handleClick);
    this.renderer.dispose();
  }
}
