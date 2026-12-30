import * as THREE from 'three';

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function noise(ctx: CanvasRenderingContext2D, size: number, alpha: number, scale = 1): void {
  const img = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() * 2 - 1) * alpha * scale;
    img.data[i] = Math.max(0, Math.min(255, img.data[i] + n));
    img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + n));
    img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
}

function toTex(c: HTMLCanvasElement, repeat = 8, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export function makeAlbedo(hex: string, size = 256, variance = 18, repeat = 8): THREE.CanvasTexture {
  const [c, ctx] = canvas(size);
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, size, size);
  noise(ctx, size, variance);
  return toTex(c, repeat, true);
}

export function makeRoadTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = canvas(size);
  ctx.fillStyle = '#3a3d42';
  ctx.fillRect(0, 0, size, size);
  noise(ctx, size, 14);
  ctx.strokeStyle = 'rgba(236,236,220,0.72)';
  ctx.lineWidth = 5;
  ctx.setLineDash([26, 20]);
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(230,230,210,0.45)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(18, size);
  ctx.moveTo(size - 18, 0);
  ctx.lineTo(size - 18, size);
  ctx.stroke();
  return toTex(c, 1, true);
}

export function makeMudTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = canvas(size);
  ctx.fillStyle = '#4a3724';
  ctx.fillRect(0, 0, size, size);
  noise(ctx, size, 28);
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(30,22,12,${0.15 + Math.random() * 0.25})`;
    ctx.beginPath();
    ctx.ellipse(Math.random() * size, Math.random() * size, 8 + Math.random() * 18, 5 + Math.random() * 10, Math.random(), 0, Math.PI * 2);
    ctx.fill();
  }
  return toTex(c, 10, true);
}

export function makeNormalFromNoise(size = 128, strength = 12): THREE.CanvasTexture {
  const [c, ctx] = canvas(size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const nx = 128 + (Math.random() * 2 - 1) * strength;
      const ny = 128 + (Math.random() * 2 - 1) * strength;
      img.data[i] = nx;
      img.data[i + 1] = ny;
      img.data[i + 2] = 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return toTex(c, 8, false);
}

export function makeRoughness(base: number, variance: number, size = 128): THREE.CanvasTexture {
  const [c, ctx] = canvas(size);
  const v = Math.round(base * 255);
  ctx.fillStyle = `rgb(${v},${v},${v})`;
  ctx.fillRect(0, 0, size, size);
  noise(ctx, size, variance);
  return toTex(c, 8, false);
}

export function makeMetalTexture(): THREE.CanvasTexture {
  return makeAlbedo('#8b9198', 128, 10, 2);
}
