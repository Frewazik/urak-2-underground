import * as THREE from 'three';
import { CARD_SKIN_MAP, isRedSuit, RANK_LABEL, SUIT_SYMBOL } from '../engine/catalog';
import { Card, CardSkinId, Suit } from '../engine/types';

const faceCache = new Map<string, THREE.CanvasTexture>();
const backCache = new Map<string, THREE.Texture>();
const textureLoader = new THREE.TextureLoader();

export function getCardBackTexture(skinId: CardSkinId): THREE.Texture {
  const existing = backCache.get(skinId);
  if (existing) return existing;
  const cfg = CARD_SKIN_MAP[skinId] ?? CARD_SKIN_MAP.classic;
  const tex = textureLoader.load(cfg.image);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  backCache.set(skinId, tex);
  return tex;
}

export function getCardFaceTexture(card: Card, trumpSuit: Suit): THREE.CanvasTexture {
  const isTrump = card.suit === trumpSuit;
  const key = `${card.suit}_${card.rank}_${isTrump ? 'T' : 'N'}_${card.special ?? ''}_${card.isMarked ? 'M' : ''}`;
  const cached = faceCache.get(key);
  if (cached) return cached;

  const w = 256;
  const h = 360;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Gritty vintage underground ivory paper
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  if (card.special === 'sticky') {
    grad.addColorStop(0, '#ecfdf5');
    grad.addColorStop(1, '#bbf7d0');
  } else if (card.special === 'explosive') {
    grad.addColorStop(0, '#fef2f2');
    grad.addColorStop(1, '#fecaca');
  } else if (card.special === 'mirror') {
    grad.addColorStop(0, '#f0f9ff');
    grad.addColorStop(1, '#bae6fd');
  } else if (isTrump) {
    grad.addColorStop(0, '#fffef2');
    grad.addColorStop(1, '#fde68a');
  } else {
    grad.addColorStop(0, '#f8f5ea');
    grad.addColorStop(1, '#e7e0cc');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Crisp border
  ctx.strokeStyle =
    card.special === 'sticky'
      ? '#059669'
      : card.special === 'explosive'
        ? '#dc2626'
        : card.special === 'mirror'
          ? '#0284c7'
          : isTrump
            ? '#d97706'
            : '#475569';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, w - 10, h - 10);

  const red = isRedSuit(card.suit);
  const ink = red ? '#dc2626' : '#111827';
  const rank = RANK_LABEL[card.rank];
  const suit = SUIT_SYMBOL[card.suit];

  // Top-left corner rank + suit
  ctx.fillStyle = ink;
  ctx.font = '800 56px Rubik, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(rank, 20, 16);
  ctx.font = '800 44px Rubik, sans-serif';
  ctx.fillText(suit, 22, 72);

  // Bottom-right corner rank + suit (mirrored)
  ctx.save();
  ctx.translate(w - 20, h - 16);
  ctx.rotate(Math.PI);
  ctx.font = '800 44px Rubik, sans-serif';
  ctx.fillText(rank, 0, 0);
  ctx.restore();

  // Trump star top-right
  if (isTrump) {
    ctx.fillStyle = '#d97706';
    ctx.font = '800 44px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('★', w - 18, 16);
  }

  // Large center suit / court emblem
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = card.rank >= 11 ? '800 112px Rubik, sans-serif' : '800 132px Rubik, sans-serif';
  ctx.fillText(card.rank >= 11 ? `${rank}${suit}` : suit, w / 2, h / 2 + 6);

  // Special / Marked stamp at bottom
  const stampText = card.isMarked
    ? 'КРАПЛ.'
    : card.special === 'sticky'
      ? 'ЛИПКАЯ'
      : card.special === 'explosive'
        ? 'ВЗРЫВ!'
        : card.special === 'mirror'
          ? 'ЗЕРКАЛО'
          : null;

  if (stampText) {
    ctx.save();
    ctx.translate(w / 2, h - 42);
    ctx.rotate(-0.08);
    ctx.fillStyle = card.isMarked
      ? '#7c3aed'
      : card.special === 'sticky'
        ? '#059669'
        : card.special === 'explosive'
          ? '#dc2626'
          : '#0284c7';
    ctx.fillRect(-74, -20, 148, 40);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 24px Rubik, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(stampText, 0, 1);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  faceCache.set(key, tex);
  return tex;
}

export function createFeltTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const g = ctx.createRadialGradient(size / 2, size / 2, 30, size / 2, size / 2, size / 2);
  g.addColorStop(0, '#1c6349');
  g.addColorStop(0.65, '#114734');
  g.addColorStop(1, '#092b1f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Subtle gritty cloth grain (Buckshot / PS1 tactile felt)
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = Math.random() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},0.035)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle inner gold ring inlay
  ctx.strokeStyle = 'rgba(217, 175, 72, 0.28)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.44, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWoodTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#3b2114';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 3) {
    const shade = Math.floor(Math.sin(y * 0.14) * 14 + Math.random() * 10);
    ctx.fillStyle = `rgb(${58 + shade}, ${31 + Math.floor(shade * 0.6)}, ${18 + Math.floor(shade * 0.4)})`;
    ctx.fillRect(0, y, size, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBrickTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#12100e';
  ctx.fillRect(0, 0, size, size);

  const bh = 28;
  const bw = 60;
  for (let row = 0; row < 10; row++) {
    const off = (row % 2) * (bw / 2);
    for (let col = -1; col < 6; col++) {
      const shade = Math.floor(Math.random() * 18);
      ctx.fillStyle = `rgb(${42 + shade}, ${24 + Math.floor(shade * 0.5)}, ${20 + Math.floor(shade * 0.4)})`;
      ctx.fillRect(col * bw + off + 2, row * bh + 2, bw - 4, bh - 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
