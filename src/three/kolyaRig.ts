import * as THREE from 'three';

export interface KolyaV2Rig {
  root: THREE.Group;
  chairGroup: THREE.Group;
  torso: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  jawPivot: THREE.Group;
  leftEye: THREE.Group;
  rightEye: THREE.Group;
  leftEyelid: THREE.Mesh;
  rightEyelid: THREE.Mesh;
  leftBrow: THREE.Mesh;
  rightBrow: THREE.Mesh;
  cap: THREE.Group;
  capAnchor: THREE.Group; // Attached to head; cap re-parents to scene when flying!
  capState: 'on_head' | 'flying' | 'settling' | 'on_table' | 'returning';
  capVel: THREE.Vector3;
  capAngVel: THREE.Vector3;
  capSettleT: number;
  // Articulated Left Arm (Gloved hand smokes cigarette!)
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  leftWrist: THREE.Group;
  cigEmber: THREE.Mesh;
  cigLight: THREE.PointLight;
  // Articulated Right Arm (Gloved hand picks & places 3D cards over fan, holds phone, taps, slaps player!)
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  rightWrist: THREE.Group;
  heldCardSlot: THREE.Group;
  phoneMesh: THREE.Mesh;
  starsGroup: THREE.Group;
  handCardsGroup: THREE.Group;
  basePos: THREE.Vector3;
}

export interface SculptedFPHand {
  root: THREE.Group;
  wrist: THREE.Group;
  fingers: { base: THREE.Group; tip: THREE.Group }[];
  thumb: THREE.Group;
  heldCardSlot: THREE.Group;
  heldGlassSlot: THREE.Group;
  cigSlot: THREE.Group;
  cigEmber: THREE.Mesh;
  cigLight: THREE.PointLight;
}

function makeCanvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createKolyaSkinTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    // Warm weathered skin gradient
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#dba27c');
    g.addColorStop(0.55, '#d2936b');
    g.addColorStop(1, '#ba7c58');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Subtle PS1 organic skin grain
    for (let i = 0; i < 1800; i++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,220,190,0.06)' : 'rgba(70,35,20,0.07)';
      ctx.fillRect(x, y, 2, 2);
    }

    // Rosy cheekbones & nose warmth
    const cheek = ctx.createRadialGradient(w * 0.5, h * 0.52, 6, w * 0.5, h * 0.52, 62);
    cheek.addColorStop(0, 'rgba(195, 86, 68, 0.24)');
    cheek.addColorStop(1, 'rgba(195, 86, 68, 0)');
    ctx.fillStyle = cheek;
    ctx.fillRect(0, 0, w, h);

    // 5-o'clock stubble around lower face / jaw
    ctx.fillStyle = 'rgba(38, 28, 24, 0.28)';
    for (let i = 0; i < 1100; i++) {
      const x = w * 0.2 + Math.random() * w * 0.6;
      const y = h * 0.62 + Math.random() * h * 0.34;
      ctx.fillRect(x, y, 1.5, 1.5);
    }

    // Subtle forehead creases
    ctx.strokeStyle = 'rgba(110, 62, 42, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w * 0.34, h * 0.28);
    ctx.quadraticCurveTo(w * 0.5, h * 0.25, w * 0.66, h * 0.28);
    ctx.moveTo(w * 0.38, h * 0.33);
    ctx.quadraticCurveTo(w * 0.5, h * 0.31, w * 0.62, h * 0.33);
    ctx.stroke();
  });
}

function createTracksuitTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#1b2230';
    ctx.fillRect(0, 0, w, h);

    // Fabric diagonal micro-weave
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 1;
    for (let i = -h; i < w + h; i += 6) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + h, h);
      ctx.stroke();
    }

    // Subtle chest fold shading
    const fold = ctx.createLinearGradient(0, 0, w, 0);
    fold.addColorStop(0, 'rgba(0,0,0,0.35)');
    fold.addColorStop(0.5, 'rgba(255,255,255,0.06)');
    fold.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = fold;
    ctx.fillRect(0, 0, w, h);

    // Vintage chest stripes + dark burgundy trim band
    ctx.fillStyle = '#5c1d24';
    ctx.fillRect(0, h * 0.42, w, 16);
    ctx.fillStyle = '#e5e7eb';
    ctx.fillRect(0, h * 0.41, w, 4);
    ctx.fillRect(0, h * 0.49, w, 4);
  });
}

/**
 * Builds a single unified 3D cigarette where filter, white paper, and glowing ember
 * are strictly collinear along local +Y (mathematically impossible to drift apart!).
 */
export function buildUnifiedCigarette(length = 0.24): {
  group: THREE.Group;
  ember: THREE.Mesh;
  light: THREE.PointLight;
} {
  const group = new THREE.Group();
  const filterLen = length * 0.28;
  const paperLen = length * 0.72;

  const filter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0135, 0.0135, filterLen, 10),
    new THREE.MeshStandardMaterial({ color: 0xd98a3c, roughness: 0.85 })
  );
  filter.position.y = -paperLen * 0.5 - filterLen * 0.5;

  const paper = new THREE.Mesh(
    new THREE.CylinderGeometry(0.013, 0.013, paperLen, 10),
    new THREE.MeshStandardMaterial({ color: 0xf7f2e4, roughness: 0.88 })
  );
  paper.position.y = 0;

  const ashBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0128, 0.013, 0.014, 10),
    new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.95 })
  );
  ashBand.position.y = paperLen * 0.5 + 0.007;

  const ember = new THREE.Mesh(
    new THREE.SphereGeometry(0.0135, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xff5a18 })
  );
  ember.position.y = paperLen * 0.5 + 0.015;

  const light = new THREE.PointLight(0xff6b22, 0.0, 1.5);
  light.position.copy(ember.position);

  group.add(filter, paper, ashBand, ember, light);
  return { group, ember, light };
}

function createTweedCapTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#4e5663';
    ctx.fillRect(0, 0, w, h);
    // Crisp visible Herringbone wool tweed pattern
    for (let y = 0; y < h; y += 4) {
      for (let x = 0; x < w; x += 8) {
        ctx.fillStyle = (x + y) % 16 === 0 ? '#687382' : '#3a414c';
        ctx.fillRect(x, y, 4, 2);
        ctx.fillStyle = '#2d323b';
        ctx.fillRect(x + 4, y + 2, 4, 2);
      }
    }
    // Stitched panel seams
    ctx.strokeStyle = 'rgba(20,24,32,0.7)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < w; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, h);
      ctx.stroke();
    }
  });
}

function createLeatherGloveTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#22262e');
    g.addColorStop(0.5, '#17191f');
    g.addColorStop(1, '#101216');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Fine leather grain
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.12)';
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }

    // Decorative back-of-hand glove seams
    ctx.strokeStyle = 'rgba(95, 105, 125, 0.35)';
    ctx.lineWidth = 1.5;
    for (const x of [w * 0.32, w * 0.5, w * 0.68]) {
      ctx.beginPath();
      ctx.moveTo(x, h * 0.15);
      ctx.lineTo(x, h * 0.85);
      ctx.stroke();
    }
  });
}

/**
 * Builds an organic sculpted PS1 cranium geometry by gently shaping a sphere
 * into a believable human head (narrower jaw, subtle cheekbones, brow ridge).
 */
function createSculptedHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.32, 16, 14);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Elongate vertically into ovoid skull
    y *= 1.18;
    // Slightly narrower temples
    if (y > 0.08) {
      x *= 0.94;
      z *= 1.02;
    }
    // Cheekbone fullness
    if (y > -0.08 && y < 0.1 && z > 0.06) {
      x *= 1.06;
      z *= 1.04;
    }
    // Taper lower jaw / chin gracefully
    if (y < -0.05) {
      const k = Math.min(1, (-y - 0.05) / 0.32);
      x *= 1 - k * 0.28;
      z *= 1 - k * 0.12;
      if (z > 0.1) z += k * 0.04; // Chin definition
    }
    // Subtle brow ridge
    if (y > 0.07 && y < 0.17 && z > 0.18) {
      z += 0.028;
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an articulated 2-segment human arm with stylish dark leather card-shark gloves
 * (wrist cuff, contoured palm, knuckle pad, 2-segment curved articulated fingers + opposed thumb!).
 */
function buildKolyaArm(
  side: -1 | 1,
  jacketMat: THREE.Material,
  stripeMat: THREE.Material,
  gloveMat: THREE.Material,
  skinMat: THREE.Material
) {
  const shoulder = new THREE.Group();
  shoulder.position.set(side * 0.58, 0.82, 0.04);

  // Rounded deltoid shoulder cap
  const delt = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 8), jacketMat);
  delt.scale.set(1.0, 1.05, 1.05);
  delt.castShadow = true;
  shoulder.add(delt);

  // Upper arm sleeve
  const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.122, 0.102, 0.46, 10), jacketMat);
  upperArm.position.set(0, -0.22, 0.06);
  upperArm.rotation.x = -0.22;
  upperArm.castShadow = true;
  shoulder.add(upperArm);

  // 2 crisp white sleeve stripes down outer upper arm
  for (const dz of [-0.032, 0.032]) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.42, 0.02), stripeMat);
    st.position.set(side * 0.115, -0.21, 0.06 + dz);
    st.rotation.x = -0.22;
    shoulder.add(st);
  }

  // Elbow joint pivot
  const elbow = new THREE.Group();
  elbow.position.set(0, -0.43, 0.12);
  shoulder.add(elbow);

  const elbowCap = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), jacketMat);
  elbow.add(elbowCap);

  // Forearm sleeve (pointing forward along +Z)
  const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.084, 0.1, 0.44, 10), jacketMat);
  forearm.rotation.x = Math.PI / 2;
  forearm.position.set(0, -0.02, 0.22);
  forearm.castShadow = true;
  elbow.add(forearm);

  // Elastic tracksuit cuff + Leather Glove Wristband w/ snap strap!
  const cuff = new THREE.Mesh(
    new THREE.CylinderGeometry(0.082, 0.086, 0.075, 10),
    new THREE.MeshStandardMaterial({ color: 0x0e1015, roughness: 0.78 })
  );
  cuff.rotation.x = Math.PI / 2;
  cuff.position.set(0, -0.02, 0.43);
  elbow.add(cuff);

  // Wrist + Detailed Leather Gloved Hand (fingerless leather card-shark gloves!)
  const wrist = new THREE.Group();
  wrist.position.set(0, -0.02, 0.49);
  elbow.add(wrist);

  const gloveCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.084, 0.07, 10), gloveMat);
  gloveCuff.rotation.x = Math.PI / 2;
  gloveCuff.position.set(0, 0, 0.01);
  wrist.add(gloveCuff);

  // Contoured leather glove palm + raised knuckle ridge
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.092, 12, 10), gloveMat);
  palm.scale.set(1.08, 0.56, 1.24);
  palm.position.set(0, 0, 0.08);
  palm.castShadow = true;
  wrist.add(palm);

  const knuckleBar = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.13, 4, 8), gloveMat);
  knuckleBar.rotation.z = Math.PI / 2;
  knuckleBar.position.set(0, 0.022, 0.155);
  wrist.add(knuckleBar);

  // 4 organic 2-segment curved fingers (leather base + skin fingertips like stylish fingerless gloves!)
  const fLengths = [0.095, 0.11, 0.1, 0.078];
  for (let i = 0; i < 4; i++) {
    const fx = (i - 1.5) * 0.044;
    const fBase = new THREE.Mesh(new THREE.CapsuleGeometry(0.017, fLengths[i] * 0.55, 4, 8), gloveMat);
    fBase.rotation.x = Math.PI / 2 + 0.25;
    fBase.position.set(fx, -0.005, 0.18 + fLengths[i] * 0.22);
    wrist.add(fBase);

    const fTip = new THREE.Mesh(new THREE.CapsuleGeometry(0.0145, fLengths[i] * 0.45, 4, 8), skinMat);
    fTip.rotation.x = Math.PI / 2 + 0.62;
    fTip.position.set(fx, -0.032, 0.18 + fLengths[i] * 0.72);
    wrist.add(fTip);
  }

  // Opposed articulated 2-segment thumb
  const tBase = new THREE.Mesh(new THREE.CapsuleGeometry(0.019, 0.055, 4, 8), gloveMat);
  tBase.position.set(-side * 0.088, -0.002, 0.095);
  tBase.rotation.set(Math.PI / 2 - 0.1, 0, side * 0.58);
  wrist.add(tBase);

  const tTip = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.042, 4, 8), skinMat);
  tTip.position.set(-side * 0.115, -0.016, 0.145);
  tTip.rotation.set(Math.PI / 2 + 0.22, 0, side * 0.35);
  wrist.add(tTip);

  return { shoulder, elbow, wrist };
}

/**
 * True Sculpted, Detailed Organic Low-Poly PS1 3D Kolya-Kepka v2!
 * Features painted PS1 skin texture with stubble, smooth tapered cranium, animated eyelids,
 * hinged talking jaw, layered hair under a wool tweed flat-cap, gold chain, Adidas-style jacket,
 * and fully articulated shoulder+elbow+wrist arms!
 */
export function buildKolyaV2Rig(scene: THREE.Scene): KolyaV2Rig {
  const basePos = new THREE.Vector3(0, -0.34, -2.35);
  const root = new THREE.Group();
  root.position.copy(basePos);
  root.userData = { seat: 'center' };

  const skinMat = new THREE.MeshStandardMaterial({
    map: createKolyaSkinTexture(),
    roughness: 0.72,
    metalness: 0.02,
  });
  const jacketMat = new THREE.MeshStandardMaterial({
    map: createTracksuitTexture(),
    roughness: 0.82,
  });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xe8edf5, roughness: 0.65 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x261a12, roughness: 0.92 });
  const capMat = new THREE.MeshStandardMaterial({
    map: createTweedCapTexture(),
    roughness: 0.88,
    side: THREE.DoubleSide, // 100% solid inside & outside when flipped upside-down on the table!
  });
  const kolyaGloveMat = new THREE.MeshStandardMaterial({
    map: createLeatherGloveTexture(),
    roughness: 0.42,
    metalness: 0.18,
  });
  const woodChairMat = new THREE.MeshStandardMaterial({ color: 0x2a170c, roughness: 0.85 });

  // Detailed wooden bar chair backrest (slatted, not a flat slab)
  const chairGroup = new THREE.Group();
  chairGroup.position.set(0, 0.52, -0.46);
  for (const sx of [-0.46, 0.46]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 1.48, 8), woodChairMat);
    post.position.set(sx, 0, 0);
    chairGroup.add(post);
  }
  const topRail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.96, 8), woodChairMat);
  topRail.rotation.z = Math.PI / 2;
  topRail.position.set(0, 0.68, 0);
  chairGroup.add(topRail);
  for (let i = -2; i <= 2; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.1, 0.03), woodChairMat);
    slat.position.set(i * 0.16, 0.1, 0);
    chairGroup.add(slat);
  }
  root.add(chairGroup);

  const torso = new THREE.Group();
  torso.position.set(0, 0.18, 0);
  root.add(torso);

  // Organic tapered chest/torso (Cylinder + rounded shoulder bulk, NOT a rectangular cube!)
  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.37, 0.94, 14), jacketMat);
  chest.scale.set(1.12, 1, 0.66);
  chest.position.set(0, 0.48, 0);
  chest.castShadow = true;
  chest.userData = { seat: 'center' };
  torso.add(chest);

  // Sloped trapezius / upper chest swell
  const shouldersSwell = new THREE.Mesh(new THREE.SphereGeometry(0.44, 12, 10), jacketMat);
  shouldersSwell.scale.set(1.22, 0.45, 0.68);
  shouldersSwell.position.set(0, 0.84, 0);
  shouldersSwell.userData = { seat: 'center' };
  torso.add(shouldersSwell);

  // Raised Olympic tracksuit collar (split open in front)
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.25, 0.18, 12, 1, true, Math.PI * 0.25, Math.PI * 1.5),
    jacketMat
  );
  collar.position.set(0, 0.98, -0.02);
  collar.rotation.y = Math.PI;
  torso.add(collar);

  // Inner heather t-shirt V-patch + thin glinting gold chain!
  const undershirt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.19, 0.16, 0.34, 10),
    new THREE.MeshStandardMaterial({ color: 0x8a877d, roughness: 0.92 })
  );
  undershirt.position.set(0, 0.86, 0.14);
  undershirt.scale.set(1.0, 1, 0.6);
  torso.add(undershirt);

  const goldChain = new THREE.Mesh(
    new THREE.TorusGeometry(0.155, 0.011, 6, 18, Math.PI * 1.1),
    new THREE.MeshStandardMaterial({ color: 0xf5c451, metalness: 0.9, roughness: 0.25 })
  );
  goldChain.position.set(0, 0.92, 0.14);
  goldChain.rotation.set(0.85, 0, Math.PI);
  torso.add(goldChain);

  // Silver zipper line down the front
  const zipper = new THREE.Mesh(
    new THREE.BoxGeometry(0.022, 0.66, 0.02),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8, roughness: 0.3 })
  );
  zipper.position.set(0, 0.44, 0.295);
  torso.add(zipper);

  // 3 classic white stripes running across shoulders
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.024, 0.032), stripeMat);
      st.position.set(side * 0.36, 0.955, -0.055 + i * 0.055);
      st.rotation.z = side * -0.18;
      torso.add(st);
    }
  }

  // Neck + Head group
  const neck = new THREE.Group();
  neck.position.set(0, 0.96, 0.04);
  torso.add(neck);

  const neckCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.155, 0.26, 10), skinMat);
  neckCyl.position.y = 0.1;
  neck.add(neckCyl);

  const head = new THREE.Group();
  head.position.set(0, 0.45, 0.04);
  neck.add(head);

  // Sculpted organic cranium
  const skull = new THREE.Mesh(createSculptedHeadGeometry(), skinMat);
  skull.castShadow = true;
  skull.userData = { seat: 'center' };
  head.add(skull);

  // Layered sculpted messy hair underneath the cap (looks awesome when cap flies off!)
  const hairBase = new THREE.Mesh(new THREE.SphereGeometry(0.325, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
  hairBase.scale.set(0.98, 1.12, 1.04);
  hairBase.position.set(0, 0.03, -0.02);
  head.add(hairBase);

  // Sculpted hair tufts/fringe & sideburns
  const tufts: [number, number, number, number, number, number][] = [
    [-0.14, 0.24, 0.2, 0.12, 0.08, 0.11],
    [0.0, 0.27, 0.22, 0.13, 0.075, 0.12],
    [0.15, 0.23, 0.19, 0.11, 0.08, 0.1],
    [-0.27, 0.06, 0.07, 0.05, 0.16, 0.09], // left sideburn
    [0.27, 0.06, 0.07, 0.05, 0.16, 0.09],  // right sideburn
  ];
  for (const [tx, ty, tz, sx, sy, sz] of tufts) {
    const tuft = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), hairMat);
    tuft.position.set(tx, ty, tz);
    tuft.scale.set(sx, sy, sz);
    head.add(tuft);
  }

  // Sculpted ears (curved outer helix + inner shadow)
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), skinMat);
    ear.scale.set(0.45, 1.2, 0.72);
    ear.position.set(side * 0.305, 0.0, -0.02);
    ear.rotation.z = side * -0.18;
    ear.rotation.y = side * 0.25;
    head.add(ear);
  }

  // Sculpted nose (bridge + bulbous tip + nostrils)
  const noseGroup = new THREE.Group();
  noseGroup.position.set(0, -0.02, 0.325);
  const noseBridge = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.042, 0.15, 8), skinMat);
  noseBridge.rotation.x = 0.28;
  noseBridge.position.set(0, 0.038, 0.02);
  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.046, 8, 8), skinMat);
  noseTip.scale.set(1.15, 0.85, 1.0);
  noseTip.position.set(0, -0.032, 0.062);
  noseGroup.add(noseBridge, noseTip);
  head.add(noseGroup);

  // Expressive Detailed 3D Eyes (Protruding cleanly IN FRONT of sculpted skull!)
  const makeDetailedEye = (x: number) => {
    const eyePivot = new THREE.Group();
    eyePivot.position.set(x, 0.075, 0.308);

    // Subtle dark eye-socket rim behind sclera
    const socket = new THREE.Mesh(
      new THREE.SphereGeometry(0.074, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0x7c503a, roughness: 0.9 })
    );
    socket.scale.set(1.16, 0.96, 0.45);
    socket.position.z = -0.018;
    eyePivot.add(socket);

    const eyeball = new THREE.Group();
    const sclera = new THREE.Mesh(
      new THREE.SphereGeometry(0.062, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.18 })
    );
    sclera.scale.set(1.08, 0.92, 0.72);

    const iris = new THREE.Mesh(
      new THREE.SphereGeometry(0.036, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0x5c3d22, roughness: 0.22 })
    );
    iris.scale.set(1, 1, 0.52);
    iris.position.z = 0.034;

    const pupil = new THREE.Mesh(
      new THREE.SphereGeometry(0.021, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x090b10 })
    );
    pupil.position.z = 0.045;

    const glint = new THREE.Mesh(
      new THREE.SphereGeometry(0.009, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    glint.position.set(0.013, 0.013, 0.054);

    eyeball.add(sclera, iris, pupil, glint);
    eyePivot.add(eyeball);

    // Smooth upper eyelid dome that rotates down when blinking!
    const eyelid = new THREE.Mesh(
      new THREE.SphereGeometry(0.068, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
      skinMat
    );
    eyelid.scale.set(1.12, 0.96, 0.8);
    eyelid.rotation.x = -0.68; // Open cleanly above iris (tilts to +0.48 when closed!)
    eyePivot.add(eyelid);

    head.add(eyePivot);
    return { eyeball, eyelid };
  };
  const lEye = makeDetailedEye(-0.118);
  const rEye = makeDetailedEye(0.118);

  // Sculpted arched eyebrows clearly visible above eyes
  const browGeo = new THREE.CapsuleGeometry(0.02, 0.125, 4, 8);
  browGeo.rotateZ(Math.PI / 2);
  const leftBrow = new THREE.Mesh(browGeo, hairMat);
  leftBrow.position.set(-0.12, 0.165, 0.335);
  head.add(leftBrow);

  const rightBrow = new THREE.Mesh(browGeo, hairMat);
  rightBrow.position.set(0.12, 0.165, 0.335);
  head.add(rightBrow);

  // Natural slim upper lip + dark mouth slit (NO protruding bread-bun chin!)
  const mouthCavity = new THREE.Mesh(
    new THREE.BoxGeometry(0.15, 0.036, 0.04),
    new THREE.MeshBasicMaterial({ color: 0x241010 })
  );
  mouthCavity.position.set(0, -0.145, 0.285);
  head.add(mouthCavity);

  const upperLip = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.105, 4, 8), skinMat);
  upperLip.rotation.z = Math.PI / 2;
  upperLip.position.set(0, -0.128, 0.305);
  head.add(upperLip);

  // Slim hinged lower lip + subtle teeth (tucked flush into the sculpted skull jawline!)
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.135, 0.22);
  const lowerLip = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.095, 4, 8), skinMat);
  lowerLip.rotation.z = Math.PI / 2;
  lowerLip.position.set(0, -0.025, 0.085);
  const teeth = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.022, 0.025),
    new THREE.MeshStandardMaterial({ color: 0xf7f1df, roughness: 0.35 })
  );
  teeth.position.set(0, -0.014, 0.072);
  jawPivot.add(lowerLip, teeth);
  head.add(jawPivot);

  // DETAILED 3D WOOL FLAT CAP («Кепка-восьмиклинка») angled slightly back so eyes & brows shine!
  const capAnchor = new THREE.Group();
  capAnchor.position.set(0, 0.355, 0.01);
  capAnchor.rotation.set(-0.18, 0, -0.04);
  head.add(capAnchor);

  const cap = new THREE.Group();
  const capDome = new THREE.Mesh(new THREE.SphereGeometry(0.365, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), capMat);
  capDome.scale.set(1.04, 0.52, 1.18);
  capDome.position.set(0, -0.02, 0.02);
  capDome.castShadow = true;

  // Inner warm burgundy lining flush inside the band (visible when cap rests upside-down!)
  const capLining = new THREE.Mesh(
    new THREE.SphereGeometry(0.352, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
    new THREE.MeshStandardMaterial({ color: 0x6b1f24, roughness: 0.92, side: THREE.BackSide })
  );
  capLining.scale.set(1.01, 0.49, 1.15);
  capLining.position.set(0, -0.02, 0.02);

  const capBand = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.325, 0.068, 16, 1, true), capMat);
  capBand.scale.set(1.0, 1, 1.06);
  capBand.position.set(0, -0.045, 0);

  // Curved visor brim
  const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.29, 0.024, 12, 1, false, -Math.PI * 0.45, Math.PI * 0.9), capMat);
  visor.scale.set(1.15, 1, 1.25);
  visor.position.set(0, -0.06, 0.21);
  visor.rotation.x = 0.14;
  visor.castShadow = true;

  const capButton = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 8), capMat);
  capButton.position.set(0, 0.17, 0.02);

  cap.add(capDome, capLining, capBand, visor, capButton);
  capAnchor.add(cap);

  // 5 Real 3D Golden Orbiting Dizzy Stars above Kolya's head
  const starsGroup = new THREE.Group();
  starsGroup.position.set(0, 0.56, 0);
  starsGroup.visible = false;
  const starMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2;
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.088, 0), starMat);
    star.position.set(Math.cos(ang) * 0.43, 0, Math.sin(ang) * 0.43);
    starsGroup.add(star);
  }
  head.add(starsGroup);

  // Articulated Left Arm with leather glove (holds unified 3D cigarette: FILTER points inward +X to mouth, EMBER points outward -X!)
  const left = buildKolyaArm(-1, jacketMat, stripeMat, kolyaGloveMat, skinMat);
  const kCigObj = buildUnifiedCigarette(0.22);
  kCigObj.group.rotation.z = Math.PI / 2;
  kCigObj.group.rotation.y = 0.22;
  kCigObj.group.position.set(0.04, 0.03, 0.20);
  kCigObj.light.intensity = 0.35;
  left.wrist.add(kCigObj.group);
  torso.add(left.shoulder);

  // Articulated Right Arm with leather glove (arcs OVER cards to place on felt, holds phone, taps, slaps!)
  const right = buildKolyaArm(1, jacketMat, stripeMat, kolyaGloveMat, skinMat);
  const heldCardSlot = new THREE.Group();
  heldCardSlot.position.set(-0.04, -0.04, 0.28);
  right.wrist.add(heldCardSlot);

  const phoneMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.095, 0.21, 0.036),
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.85,
      roughness: 0.35,
    })
  );
  phoneMesh.position.set(-0.08, 0.08, 0.12);
  phoneMesh.visible = false;
  right.wrist.add(phoneMesh);
  torso.add(right.shoulder);

  // Kolya's 3D Hand of Cards — cleanly IN FRONT of resting hands (z = 1.12 vs hands z <= 0.80 -> ZERO clipping!)
  const handCardsGroup = new THREE.Group();
  handCardsGroup.position.set(0, 0.34, 1.12);
  torso.add(handCardsGroup);

  scene.add(root);

  return {
    root,
    chairGroup,
    torso,
    neck,
    head,
    jawPivot,
    leftEye: lEye.eyeball,
    rightEye: rEye.eyeball,
    leftEyelid: lEye.eyelid,
    rightEyelid: rEye.eyelid,
    leftBrow,
    rightBrow,
    cap,
    capAnchor,
    capState: 'on_head',
    capVel: new THREE.Vector3(),
    capAngVel: new THREE.Vector3(),
    capSettleT: 0,
    leftShoulder: left.shoulder,
    leftElbow: left.elbow,
    leftWrist: left.wrist,
    cigEmber: kCigObj.ember,
    cigLight: kCigObj.light,
    rightShoulder: right.shoulder,
    rightElbow: right.elbow,
    rightWrist: right.wrist,
    heldCardSlot,
    phoneMesh,
    starsGroup,
    handCardsGroup,
    basePos,
  };
}

/**
 * Builds a sleek, organic sculpted First-Person Hand with a detailed jacket sleeve,
 * ribbed wrist cuff, contoured leather glove palm, and TRUE 2-joint bendable fingers & thumb
 * that anatomically wrap AROUND the vodka glass (palm inward, thumb on top — NEVER on knuckles!).
 */
export function buildSculptedFPHand(isLeft: boolean): SculptedFPHand {
  const root = new THREE.Group();
  const gloveTex = createLeatherGloveTexture();
  const gloveMat = new THREE.MeshStandardMaterial({
    map: gloveTex,
    roughness: 0.44,
    metalness: 0.16,
  });
  const sleeveMat = new THREE.MeshStandardMaterial({
    map: createTracksuitTexture(),
    roughness: 0.85,
  });
  const ribCuffMat = new THREE.MeshStandardMaterial({ color: 0x101319, roughness: 0.92 });
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.55, metalness: 0.35 });

  // Sculpted jacket sleeve forearm (tapered organic cylinder + subtle fabric fold rings)
  const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.165, 1.18, 14), sleeveMat);
  forearm.scale.set(1.06, 1, 0.88);
  forearm.rotation.x = Math.PI / 2;
  forearm.position.set(0, -0.02, 0.62);
  forearm.castShadow = true;
  root.add(forearm);

  // Subtle cloth crease ring near wrist
  const sleeveFold = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.018, 8, 16), sleeveMat);
  sleeveFold.scale.set(1.04, 0.9, 1);
  sleeveFold.position.set(0, -0.01, 0.14);
  root.add(sleeveFold);

  // Ribbed elastic jacket cuff
  const jacketCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.116, 0.12, 14), ribCuffMat);
  jacketCuff.rotation.x = Math.PI / 2;
  jacketCuff.position.set(0, -0.005, 0.06);
  root.add(jacketCuff);

  // Leather glove wrist band + metallic snap strap
  const gloveCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.106, 0.1, 14), gloveMat);
  gloveCuff.rotation.x = Math.PI / 2;
  gloveCuff.position.set(0, 0, -0.01);
  root.add(gloveCuff);

  const wristStrap = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.025, 0.045), strapMat);
  wristStrap.position.set(0, 0.088, -0.01);
  root.add(wristStrap);

  // Wrist pivot for expressive natural tilts & pours!
  const wrist = new THREE.Group();
  wrist.position.set(0, 0, -0.06);
  root.add(wrist);

  // Contoured leather palm (slightly arched back, hollow underside for gripping!)
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 12), gloveMat);
  palm.scale.set(1.04, 0.38, 1.15);
  palm.position.set(0, 0.01, -0.16);
  palm.castShadow = true;
  wrist.add(palm);

  // Subtle knuckle ridge across top of palm
  const knuckles = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.25, 4, 10), gloveMat);
  knuckles.rotation.z = Math.PI / 2;
  knuckles.position.set(0, 0.035, -0.32);
  wrist.add(knuckles);

  // 4 TRUE 2-JOINT ARTICULATED FINGERS (base knuckle pivot + middle PIP joint pivot!)
  const fingers: { base: THREE.Group; tip: THREE.Group }[] = [];
  const lengths = [0.22, 0.25, 0.23, 0.18];
  const sideSign = isLeft ? 1 : -1;
  for (let i = 0; i < 4; i++) {
    const base = new THREE.Group();
    const xPos = (i - 1.5) * 0.084 * sideSign;
    base.position.set(xPos, 0.015, -0.33);
    base.rotation.y = (i - 1.5) * -0.055 * sideSign;

    const seg1Len = lengths[i] * 0.54;
    const seg2Len = lengths[i] * 0.48;

    const seg1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, seg1Len, 5, 8), gloveMat);
    seg1.rotation.x = Math.PI / 2;
    seg1.position.set(0, 0, -seg1Len * 0.55);
    base.add(seg1);

    // Middle PIP finger joint!
    const tip = new THREE.Group();
    tip.position.set(0, 0, -seg1Len * 1.05);
    const seg2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, seg2Len, 5, 8), gloveMat);
    seg2.rotation.x = Math.PI / 2;
    seg2.position.set(0, 0, -seg2Len * 0.52);
    tip.add(seg2);
    base.add(tip);

    wrist.add(base);
    fingers.push({ base, tip });
  }

  // Opposed articulated thumb (sits on inner side, wraps cleanly around glass or card!)
  const thumb = new THREE.Group();
  thumb.position.set(isLeft ? 0.175 : -0.175, -0.01, -0.15);
  thumb.rotation.set(0.1, isLeft ? -0.52 : 0.52, isLeft ? -0.22 : 0.22);
  const tSeg1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.115, 5, 8), gloveMat);
  tSeg1.rotation.x = Math.PI / 2;
  tSeg1.position.set(0, 0, -0.075);
  const tSeg2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.029, 0.09, 5, 8), gloveMat);
  tSeg2.rotation.x = Math.PI / 2 + 0.25;
  tSeg2.position.set(0, -0.018, -0.185);
  thumb.add(tSeg1, tSeg2);
  wrist.add(thumb);

  // Slot for held 3D playing card (pinched cleanly under fingertips!)
  const heldCardSlot = new THREE.Group();
  heldCardSlot.position.set(0, -0.06, -0.44);
  wrist.add(heldCardSlot);

  // Slot for held 3D faceted vodka shot glass — INSIDE THE PALM (y = -0.125),
  // rotated 90° so when the left hand turns palm-inward (thumb UP), the glass stands UPRIGHT
  // with all 4 curved fingers wrapped around its front and the thumb bracing the top!
  const heldGlassSlot = new THREE.Group();
  heldGlassSlot.position.set(isLeft ? 0.02 : -0.02, -0.135, -0.34);
  heldGlassSlot.rotation.set(0, 0, isLeft ? Math.PI / 2 : -Math.PI / 2);
  const gCup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.115, 0.088, 0.29, 12, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.44,
      roughness: 0.12,
      side: THREE.DoubleSide,
    })
  );
  const gBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.086, 0.088, 0.036, 12),
    new THREE.MeshStandardMaterial({ color: 0xcbe7ff, transparent: true, opacity: 0.55 })
  );
  gBase.position.y = -0.13;
  const gVodka = new THREE.Mesh(
    new THREE.CylinderGeometry(0.098, 0.08, 0.17, 12),
    new THREE.MeshStandardMaterial({ color: 0xcbe7ff, transparent: true, opacity: 0.68, roughness: 0.1 })
  );
  gVodka.position.y = -0.035;
  heldGlassSlot.add(gCup, gBase, gVodka);
  heldGlassSlot.visible = false;
  wrist.add(heldGlassSlot);

  // Slot for unified lit 3D cigarette held snugly between index & middle fingers!
  const cigSlot = new THREE.Group();
  cigSlot.position.set(isLeft ? 0.05 : -0.05, 0.045, -0.45);
  const fpCig = buildUnifiedCigarette(0.28);
  // Filter sits near index/middle fingers; glowing ember extends cleanly outward-left!
  fpCig.group.rotation.set(0, 0.18, Math.PI / 2);
  cigSlot.add(fpCig.group);
  cigSlot.visible = false;
  wrist.add(cigSlot);

  return {
    root,
    wrist,
    fingers,
    thumb,
    heldCardSlot,
    heldGlassSlot,
    cigSlot,
    cigEmber: fpCig.ember,
    cigLight: fpCig.light,
  };
}
