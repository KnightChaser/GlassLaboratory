import * as THREE from 'three';

function createCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

/**
 * Architectural smooth cast concrete with subtle formwork seams and micro-pitting.
 */
export function createConcreteTextures(repeatX = 2, repeatY = 2): PBRTextureSet {
  const size = 512;
  const [colorCanvas, cCtx] = createCanvas(size, size);
  const [roughCanvas, rCtx] = createCanvas(size, size);
  const [bumpCanvas, bCtx] = createCanvas(size, size);

  cCtx.fillStyle = '#d4d3ce';
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#c8c8c8';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Subtle blotches
  for (let i = 0; i < 450; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 8 + Math.random() * 38;
    const shade = 198 + Math.floor(Math.random() * 26);
    cCtx.fillStyle = `rgba(${shade}, ${shade - 1}, ${shade - 4}, 0.08)`;
    cCtx.beginPath();
    cCtx.arc(x, y, r, 0, Math.PI * 2);
    cCtx.fill();

    const rVal = 175 + Math.floor(Math.random() * 55);
    rCtx.fillStyle = `rgba(${rVal}, ${rVal}, ${rVal}, 0.12)`;
    rCtx.beginPath();
    rCtx.arc(x, y, r, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Fine aggregate grain
  for (let i = 0; i < 4000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const s = 1 + Math.random() * 1.5;
    const v = Math.random() > 0.5 ? 230 : 165;
    cCtx.fillStyle = `rgba(${v}, ${v}, ${v}, 0.12)`;
    cCtx.fillRect(x, y, s, s);
    bCtx.fillStyle = `rgba(${v}, ${v}, ${v}, 0.18)`;
    bCtx.fillRect(x, y, s, s);
  }

  // Architectural panel seam
  cCtx.strokeStyle = 'rgba(130, 128, 122, 0.32)';
  cCtx.lineWidth = 2;
  cCtx.strokeRect(1, 1, size - 2, size - 2);
  bCtx.strokeStyle = 'rgba(40, 40, 40, 0.55)';
  bCtx.lineWidth = 2;
  bCtx.strokeRect(1, 1, size - 2, size - 2);

  return {
    map: configureTexture(colorCanvas, repeatX, repeatY, true),
    roughnessMap: configureTexture(roughCanvas, repeatX, repeatY, false),
    bumpMap: configureTexture(bumpCanvas, repeatX, repeatY, false),
  };
}

/**
 * Warm architectural oak plank flooring.
 */
export function createOakFloorTextures(repeatX = 3, repeatY = 3): PBRTextureSet {
  const size = 512;
  const [colorCanvas, cCtx] = createCanvas(size, size);
  const [roughCanvas, rCtx] = createCanvas(size, size);
  const [bumpCanvas, bCtx] = createCanvas(size, size);

  const planks = 6;
  const plankH = size / planks;

  for (let p = 0; p < planks; p++) {
    const y0 = p * plankH;
    const baseR = 148 + Math.floor(Math.random() * 24);
    const baseG = 112 + Math.floor(Math.random() * 18);
    const baseB = 78 + Math.floor(Math.random() * 14);

    cCtx.fillStyle = `rgb(${baseR}, ${baseG}, ${baseB})`;
    cCtx.fillRect(0, y0, size, plankH);

    const roughBase = 105 + Math.floor(Math.random() * 35);
    rCtx.fillStyle = `rgb(${roughBase}, ${roughBase}, ${roughBase})`;
    rCtx.fillRect(0, y0, size, plankH);

    bCtx.fillStyle = '#848484';
    bCtx.fillRect(0, y0, size, plankH);

    // Wood grain lines
    for (let g = 0; g < 26; g++) {
      const gy = y0 + Math.random() * plankH;
      const alpha = 0.06 + Math.random() * 0.08;
      cCtx.strokeStyle = `rgba(62, 42, 24, ${alpha})`;
      cCtx.lineWidth = 0.8 + Math.random() * 1.4;
      cCtx.beginPath();
      cCtx.moveTo(0, gy);
      cCtx.bezierCurveTo(
        size * 0.33,
        gy + (Math.random() - 0.5) * 6,
        size * 0.66,
        gy + (Math.random() - 0.5) * 6,
        size,
        gy
      );
      cCtx.stroke();
    }

    // Plank seam
    cCtx.fillStyle = 'rgba(42, 28, 16, 0.55)';
    cCtx.fillRect(0, y0, size, 2);
    bCtx.fillStyle = '#303030';
    bCtx.fillRect(0, y0, size, 2);

    // Staggered vertical joint
    const jointX = ((p * 173 + 90) % (size - 60)) + 30;
    cCtx.fillRect(jointX, y0, 2, plankH);
    bCtx.fillRect(jointX, y0, 2, plankH);
  }

  return {
    map: configureTexture(colorCanvas, repeatX, repeatY, true),
    roughnessMap: configureTexture(roughCanvas, repeatX, repeatY, false),
    bumpMap: configureTexture(bumpCanvas, repeatX, repeatY, false),
  };
}

/**
 * High-resolution fire extinguisher technical label.
 */
export function createExtinguisherLabelTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(1024, 512);

  // Transparent/red-matched background
  ctx.fillStyle = '#b41616';
  ctx.fillRect(0, 0, 1024, 512);

  // Main white technical placard on front face (centered around u=0.5)
  const px = 272;
  const py = 56;
  const pw = 480;
  const ph = 400;

  ctx.fillStyle = '#f5f6f7';
  ctx.fillRect(px, py, pw, ph);
  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 4;
  ctx.strokeRect(px + 6, py + 6, pw - 12, ph - 12);

  // Header band
  ctx.fillStyle = '#111827';
  ctx.fillRect(px + 14, py + 14, pw - 28, 56);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('DRY CHEMICAL  •  ABC', px + pw / 2, py + 51);

  // Sub-header
  ctx.fillStyle = '#b41616';
  ctx.font = 'bold 20px Arial, sans-serif';
  ctx.fillText('FIRE EXTINGUISHER  5.5 KG', px + pw / 2, py + 104);

  // Instructions
  ctx.textAlign = 'left';
  ctx.fillStyle = '#1f2937';
  ctx.font = 'bold 17px Arial, sans-serif';
  const steps = [
    '1. PULL PIN  — Break tamper seal',
    '2. AIM LOW   — Point at base of fire',
    '3. SQUEEZE   — Press lever steadily',
    '4. SWEEP     — Move side to side',
  ];
  steps.forEach((line, idx) => {
    ctx.fillText(line, px + 34, py + 150 + idx * 36);
  });

  // Class icons
  const classes = [
    { label: 'A', sub: 'SOLIDS', color: '#16a34a' },
    { label: 'B', sub: 'LIQUIDS', color: '#dc2626' },
    { label: 'C', sub: 'ELEC', color: '#2563eb' },
  ];
  classes.forEach((c, idx) => {
    const bx = px + 62 + idx * 124;
    const by = py + 305;
    ctx.fillStyle = c.color;
    ctx.fillRect(bx, by, 108, 66);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(c.label, bx + 54, by + 35);
    ctx.font = 'bold 12px Arial, sans-serif';
    ctx.fillText(c.sub, bx + 54, by + 55);
  });

  const tex = configureTexture(canvas, 1, 1, true);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Crisp pressure gauge dial texture.
 */
export function createPressureGaugeTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(256, 256);
  const cx = 128;
  const cy = 128;

  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(cx, cy, 124, 0, Math.PI * 2);
  ctx.fill();

  // Red / Green / Red arc
  const drawArc = (start: number, end: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 24;
    ctx.beginPath();
    ctx.arc(cx, cy, 86, start, end);
    ctx.stroke();
  };
  drawArc(Math.PI * 0.8, Math.PI * 1.28, '#dc2626');
  drawArc(Math.PI * 1.28, Math.PI * 1.72, '#16a34a');
  drawArc(Math.PI * 1.72, Math.PI * 2.2, '#dc2626');

  // Needle pointing to green zone
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx, cy - 78);
  ctx.stroke();

  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.arc(cx, cy, 12, 0, Math.PI * 2);
  ctx.fill();

  return configureTexture(canvas, 1, 1, true);
}
