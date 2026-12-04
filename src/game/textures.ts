import * as THREE from 'three';

export interface WorldTextures {
  grassColor: THREE.CanvasTexture;
  grassBump: THREE.CanvasTexture;
  stoneColor: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function seededRand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function createWorldTextures(maxAnisotropy: number): WorldTextures {
  // 1. Rich Painterly Sage-Emerald Meadow Albedo + Bump (wrapped seamlessly)
  const [grassCanvas, gCtx] = makeCanvas(256);
  gCtx.fillStyle = '#478b44';
  gCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 200; i++) {
    const x = seededRand(i * 3 + 1) * 256;
    const y = seededRand(i * 3 + 2) * 256;
    const r = 16 + seededRand(i * 3 + 3) * 26;
    const shade =
      i % 3 === 0
        ? 'rgba(94, 162, 74, 0.16)'
        : i % 3 === 1
        ? 'rgba(46, 108, 49, 0.18)'
        : 'rgba(116, 174, 82, 0.11)';
    gCtx.fillStyle = shade;
    for (const ox of [-256, 0, 256]) {
      for (const oy of [-256, 0, 256]) {
        if (x + ox + r < 0 || x + ox - r > 256 || y + oy + r < 0 || y + oy - r > 256) continue;
        gCtx.beginPath();
        gCtx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        gCtx.fill();
      }
    }
  }

  for (let i = 0; i < 480; i++) {
    const x = seededRand(i * 5 + 101) * 256;
    const y = seededRand(i * 5 + 102) * 256;
    const h = 3 + seededRand(i * 5 + 103) * 4;
    gCtx.fillStyle =
      i % 31 === 0
        ? 'rgba(252, 232, 162, 0.48)'
        : i % 2 === 0
        ? 'rgba(112, 178, 86, 0.34)'
        : 'rgba(38, 88, 42, 0.35)';
    gCtx.fillRect(x, y, 1.4, h);
  }

  const grassColor = new THREE.CanvasTexture(grassCanvas);
  grassColor.colorSpace = THREE.SRGBColorSpace;
  grassColor.wrapS = THREE.RepeatWrapping;
  grassColor.wrapT = THREE.RepeatWrapping;
  grassColor.repeat.set(24, 24);
  grassColor.anisotropy = maxAnisotropy;

  const [grassBumpCanvas, gbCtx] = makeCanvas(128);
  gbCtx.fillStyle = '#808080';
  gbCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 380; i++) {
    const x = seededRand(i * 7 + 11) * 128;
    const y = seededRand(i * 7 + 12) * 128;
    gbCtx.fillStyle = i % 2 === 0 ? '#9c9c9c' : '#636363';
    gbCtx.fillRect(x, y, 2, 3);
  }
  const grassBump = new THREE.CanvasTexture(grassBumpCanvas);
  grassBump.wrapS = THREE.RepeatWrapping;
  grassBump.wrapT = THREE.RepeatWrapping;
  grassBump.repeat.set(24, 24);

  // 2. Weathered Warm Travertine / Mondstadt Limestone Masonry
  const [stoneCanvas, sCtx] = makeCanvas(256);
  sCtx.fillStyle = '#9b9487';
  sCtx.fillRect(0, 0, 256, 256);
  const rows = 4;
  const cols = 4;
  const cellW = 256 / cols;
  const cellH = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cellW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * cellW + offset;
      const by = r * cellH;
      const base = 152 + Math.floor(seededRand(r * 13 + c * 7 + 3) * 28);
      sCtx.fillStyle = `rgb(${base}, ${base - 6}, ${base - 17})`;
      sCtx.fillRect(bx + 2, by + 2, cellW - 4, cellH - 4);
      // Subtle bevel highlight & weathered mortar seam
      sCtx.strokeStyle = 'rgba(232, 224, 206, 0.35)';
      sCtx.lineWidth = 1.5;
      sCtx.strokeRect(bx + 3, by + 3, cellW - 6, cellH - 6);
      sCtx.strokeStyle = '#5c564b';
      sCtx.lineWidth = 2.5;
      sCtx.strokeRect(bx + 1, by + 1, cellW - 2, cellH - 2);
    }
  }
  // Organic stone pitting & moss speckles
  for (let i = 0; i < 220; i++) {
    const x = seededRand(i * 9 + 1) * 256;
    const y = seededRand(i * 9 + 2) * 256;
    sCtx.fillStyle = i % 7 === 0 ? 'rgba(84, 106, 72, 0.25)' : 'rgba(62, 56, 48, 0.16)';
    sCtx.fillRect(x, y, 2 + (i % 3), 2);
  }

  const stoneColor = new THREE.CanvasTexture(stoneCanvas);
  stoneColor.colorSpace = THREE.SRGBColorSpace;
  stoneColor.wrapS = THREE.RepeatWrapping;
  stoneColor.wrapT = THREE.RepeatWrapping;
  stoneColor.repeat.set(3, 3);
  stoneColor.anisotropy = maxAnisotropy;

  const [stoneBumpCanvas, sbCtx] = makeCanvas(256);
  sbCtx.fillStyle = '#b8b8b8';
  sbCtx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cellW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * cellW + offset;
      const by = r * cellH;
      sbCtx.strokeStyle = '#323232';
      sbCtx.lineWidth = 4.5;
      sbCtx.strokeRect(bx + 1, by + 1, cellW - 2, cellH - 2);
    }
  }
  const stoneBump = new THREE.CanvasTexture(stoneBumpCanvas);
  stoneBump.wrapS = THREE.RepeatWrapping;
  stoneBump.wrapT = THREE.RepeatWrapping;
  stoneBump.repeat.set(3, 3);

  // 3. Soft Radial Contact Shadow Disc
  const [shadowCanvas, shCtx] = makeCanvas(128);
  const grad = shCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(8, 14, 24, 0.78)');
  grad.addColorStop(0.55, 'rgba(8, 14, 24, 0.35)');
  grad.addColorStop(1, 'rgba(8, 14, 24, 0)');
  shCtx.fillStyle = grad;
  shCtx.fillRect(0, 0, 128, 128);

  const contactShadow = new THREE.CanvasTexture(shadowCanvas);

  return {
    grassColor,
    grassBump,
    stoneColor,
    stoneBump,
    contactShadow,
    dispose: () => {
      grassColor.dispose();
      grassBump.dispose();
      stoneColor.dispose();
      stoneBump.dispose();
      contactShadow.dispose();
    },
  };
}
