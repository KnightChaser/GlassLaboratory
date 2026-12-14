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
