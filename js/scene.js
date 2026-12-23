// The stage: renderer, walnut desk, 1940s writer's study backdrop, banker's lamp, rotary phone,
// archival dossier folder, mug, pens, rubber stamp, dust motes, camera views and lighting moods.
import * as THREE from 'three';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
import { rng, clamp, lerp } from './util.js';

export const MOODS = [
  { id: 'morning', name: 'Morning' },
  { id: 'lamp', name: 'Lamplight' },
  { id: 'midnight', name: 'Midnight' },
];

export const VIEWS = [
  { id: 'desk', name: 'Desk' },
  { id: 'type', name: 'Type' },
  { id: 'paper', name: 'Paper' },
];

export const FOV = 22;
// distances were tuned at a 26 degree lens; this keeps framing when the lens changes
export const LENS_K = Math.tan(THREE.MathUtils.degToRad(13)) / Math.tan(THREE.MathUtils.degToRad(FOV / 2));

const MOOD = {
  morning: {
    bg: '#b0a696', fog: [130, 340], exposure: 1.0, env: 1.05,
    dome: ['#ede7da', '#b9ae9c', '#4a3f34'],
    boxes: [
      { c: '#fff5e6', i: 3.4, w: 50, h: 36, p: [-54, 30, 12] },
      { c: '#ffffff', i: 1.1, w: 66, h: 22, p: [0, 48, 36] },
      { c: '#d8e3f0', i: 0.75, w: 32, h: 28, p: [56, 22, 10] },
    ],
    key: { c: '#fff2de', i: 2.35, p: [-68, 92, 48], angle: 0.78, pen: 0.95 },
    fill: { c: '#d2deec', i: 0.52 }, hemi: ['#f2ebdf', '#3d332a', 0.6],
    lampLight: { c: '#ffdca8', i: 0.0, d: 72 },
    shadeGlow: 0.14, bulbGlow: 0.25, dustOpacity: 0.22,
  },
  lamp: {
    bg: '#130e0a', fog: [108, 290], exposure: 1.06, env: 1.0,
    dome: ['#403024', '#1d1510', '#0a0706'],
    boxes: [
      { c: '#ffdfba', i: 4.8, w: 28, h: 16, p: [-34, 38, 24] },
      { c: '#2e7d53', i: 1.25, w: 18, h: 12, p: [-36, 26, 4] },
      { c: '#fff0d8', i: 0.85, w: 78, h: 16, p: [0, 50, -28] },
      { c: '#9eb4d4', i: 0.55, w: 28, h: 24, p: [52, 20, 20] },
    ],
    key: { c: '#ffe7c9', i: 3.15, p: [-36, 82, 46], angle: 0.62, pen: 0.95 },
    fill: { c: '#8ca4c8', i: 0.30 }, hemi: ['#7a6149', '#0e0906', 0.48],
    lampLight: { c: '#ffc982', i: 26, d: 88 },
    shadeGlow: 0.95, bulbGlow: 3.2, dustOpacity: 0.42,
  },
  midnight: {
    bg: '#080a0f', fog: [88, 240], exposure: 1.12, env: 0.82,
    dome: ['#181c28', '#0d0f15', '#040507'],
    boxes: [
      { c: '#ffd4a0', i: 4.2, w: 22, h: 12, p: [-30, 34, 18] },
      { c: '#1c6d45', i: 1.1, w: 14, h: 10, p: [-34, 24, 2] },
      { c: '#6e8ec8', i: 0.85, w: 34, h: 26, p: [54, 24, -4] },
    ],
    key: { c: '#ffd8ae', i: 2.8, p: [-38, 76, 30], angle: 0.52, pen: 0.95 },
    fill: { c: '#6886c4', i: 0.42 }, hemi: ['#2d3246', '#040507', 0.28],
    lampLight: { c: '#ffbe70', i: 32, d: 82 },
    shadeGlow: 1.15, bulbGlow: 3.8, dustOpacity: 0.5,
  },
};

function noise2(seed) {
  const r = rng(seed), P = new Float32Array(256 * 256);
  for (let i = 0; i < P.length; i++) P[i] = r();
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const g = (i, j) => P[((j & 255) << 8) | (i & 255)];
    const a = g(xi, yi) + (g(xi + 1, yi) - g(xi, yi)) * sx;
    const b = g(xi, yi + 1) + (g(xi + 1, yi + 1) - g(xi, yi + 1)) * sx;
    return a + (b - a) * sy;
  };
}

function texFrom(canvas, srgb = true, wrap = THREE.MirroredRepeatWrapping) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = wrap;
  t.anisotropy = 8;
  return t;
}

function woodTextures(size = 1024) {
  // rich oil-rubbed walnut planks with subtle grain pores and plank seams
  const n1 = noise2(11), n2 = noise2(23), n3 = noise2(37);
  const col = document.createElement('canvas'), rough = document.createElement('canvas'), bump = document.createElement('canvas');
  col.width = col.height = rough.width = rough.height = bump.width = bump.height = size;
  const cc = col.getContext('2d'), rc = rough.getContext('2d'), bc = bump.getContext('2d');
  const ci = cc.createImageData(size, size), ri = rc.createImageData(size, size), bi = bc.createImageData(size, size);
  const dark = [26, 17, 12], mid = [56, 39, 27], light = [84, 60, 42];
  const plankH = size / 4;
  for (let y = 0; y < size; y++) {
    const plank = Math.floor(y / plankH);
    const pOff = (plank * 37.3) % 100;
    const pShift = (plank % 2 ? 0.04 : -0.03);
    const seamD = Math.min(y % plankH, plankH - (y % plankH));
    const seam = seamD < 2.2 ? 0.58 + 0.42 * (seamD / 2.2) : 1.0;
    for (let x = 0; x < size; x++) {
      const u = x / size + pOff * 0.01, v = y / size;
      const warp = n1(u * 2.2, v * 4.8) * 2.4 + n2(u * 8.5, v * 22) * 0.34;
      const g = (v + plank * 0.13) * 10 + warp;
      const band = Math.pow(0.5 + 0.5 * Math.sin(g * Math.PI * 2), 2.8);
      const streak = n3(u * 90, v * 1400) * 0.62 + n3(u * 28, v * 440) * 0.38;
      const pore = n3(u * 140, v * 1800);
      const figure = n1(u * 1.5 + 7, v * 2.8) * 0.22;
      const t = clamp(0.32 + pShift + band * 0.24 + streak * 0.26 + figure, 0, 1);
      const c = t < 0.5
        ? dark.map((d, i) => (d + (mid[i] - d) * (t / 0.5)) * seam)
        : mid.map((m, i) => (m + (light[i] - m) * ((t - 0.5) / 0.5)) * seam);
      const k = (y * size + x) * 4;
      ci.data[k] = c[0]; ci.data[k + 1] = c[1]; ci.data[k + 2] = c[2]; ci.data[k + 3] = 255;
      const rv = clamp((105 + streak * 55 + band * 24 + (1 - seam) * 90), 55, 235);
      ri.data[k] = ri.data[k + 1] = ri.data[k + 2] = rv; ri.data[k + 3] = 255;
      const bv = clamp((128 + (band - 0.5) * 42 + (pore - 0.5) * 70 - (1 - seam) * 95), 0, 255);
      bi.data[k] = bi.data[k + 1] = bi.data[k + 2] = bv; bi.data[k + 3] = 255;
    }
  }
  cc.putImageData(ci, 0, 0); rc.putImageData(ri, 0, 0); bc.putImageData(bi, 0, 0);
  return { map: texFrom(col), rmap: texFrom(rough, false), bmap: texFrom(bump, false) };
}

function leatherTextures(w = 1024, h = 768) {
  // deep racing-oxblood/dark saddle leather desk blotter with pebble bump & gold blind-tooling
  const n1 = noise2(71), n2 = noise2(83);
  const col = document.createElement('canvas'), rough = document.createElement('canvas'), bump = document.createElement('canvas');
  col.width = rough.width = bump.width = w; col.height = rough.height = bump.height = h;
  const cc = col.getContext('2d'), rc = rough.getContext('2d'), bc = bump.getContext('2d');
  const ci = cc.createImageData(w, h), ri = rc.createImageData(w, h), bi = bc.createImageData(w, h);
  const border = 0.068;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w, v = y / h;
    const p = n1(x / 2.8, y / 2.8), q = n2(x / 8.5, y / 8.5);
    const pebble = Math.pow(Math.abs(p - 0.5) * 2, 0.58);
    const mottled = n2(x / 95, y / 95) * 0.52 + n1(x / 260 + 3, y / 260) * 0.48;
    const edge = Math.min(u, v, 1 - u, 1 - v);
    const inBorder = edge < border ? 1 : 0;
    // gentle worn gloss in the central typing area
    const center = Math.exp(-(((u - 0.5) / 0.42) ** 2 + ((v - 0.52) / 0.36) ** 2));
    let lum = 0.85 + mottled * 0.2 - pebble * 0.12 + q * 0.05 + center * 0.05;
    if (inBorder) lum *= 0.76;
    const base = [58, 36, 24];
    const k = (y * w + x) * 4;
    ci.data[k] = base[0] * lum; ci.data[k + 1] = base[1] * lum; ci.data[k + 2] = base[2] * lum; ci.data[k + 3] = 255;
    const rv = 152 + pebble * 62 - mottled * 34 - center * 24 + (inBorder ? -18 : 0);
    ri.data[k] = ri.data[k + 1] = ri.data[k + 2] = clamp(rv, 60, 235); ri.data[k + 3] = 255;
    bi.data[k] = bi.data[k + 1] = bi.data[k + 2] = clamp(128 - pebble * 85 + q * 45, 0, 255); bi.data[k + 3] = 255;
  }
  cc.putImageData(ci, 0, 0); rc.putImageData(ri, 0, 0); bc.putImageData(bi, 0, 0);
  // gold blind-tooled double pinstripe + fine cream stitching
  const inset = border * Math.min(w, h) * 0.52;
  const inset2 = border * Math.min(w, h) + 6;
  cc.strokeStyle = 'rgba(202, 165, 102, 0.52)';
  cc.lineWidth = 2.0;
  cc.setLineDash([]);
  cc.strokeRect(inset + 8, inset + 8, w - 2 * (inset + 8), h - 2 * (inset + 8));
  cc.strokeStyle = 'rgba(216, 182, 128, 0.55)';
  cc.lineWidth = 2.2;
  cc.setLineDash([8, 6]);
  for (const s of [inset, inset2]) cc.strokeRect(s, s, w - 2 * s, h - 2 * s);
  return {
    map: texFrom(col, true, THREE.ClampToEdgeWrapping),
    rmap: texFrom(rough, false, THREE.ClampToEdgeWrapping),
    bmap: texFrom(bump, false, THREE.ClampToEdgeWrapping),
  };
}

function rotaryDialTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ede3c8';
  ctx.beginPath(); ctx.arc(256, 256, 250, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(40,30,20,0.28)'; ctx.lineWidth = 6; ctx.stroke();
  // center card
  ctx.fillStyle = '#f6efd9';
  ctx.beginPath(); ctx.arc(256, 256, 104, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#6a5640'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#2d241d';
  ctx.font = '700 22px "Courier Prime", monospace';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('WHITEHALL', 256, 240);
  ctx.font = '700 28px "Courier Prime", monospace';
  ctx.fillText('4-1942', 256, 272);
  // dial digits around the ring
  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
  const start = -0.32;
  digits.forEach((d, i) => {
    const a = start + i * 0.49;
    const x = 256 + Math.cos(a) * 176, y = 256 + Math.sin(a) * 176;
    ctx.fillStyle = '#181410';
    ctx.beginPath(); ctx.arc(x, y, 28, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d4cbb5';
    ctx.font = '700 24px "Courier Prime", monospace';
    ctx.fillText(d, 256 + Math.cos(a) * 126, 256 + Math.sin(a) * 126);
  });
  return texFrom(c, true, THREE.ClampToEdgeWrapping);
}

function dossierCoverTexture() {
  const c = document.createElement('canvas');
  c.width = 640; c.height = 820;
  const ctx = c.getContext('2d');
  // warm manila card stock
  const g = ctx.createLinearGradient(0, 0, 640, 820);
  g.addColorStop(0, '#c9ab7a'); g.addColorStop(0.5, '#bfa06e'); g.addColorStop(1, '#a98a5b');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 640, 820);
  // subtle grain speckles
  const r = rng(42);
  for (let i = 0; i < 6500; i++) {
    ctx.fillStyle = r() > 0.5 ? 'rgba(60,40,20,0.05)' : 'rgba(255,245,220,0.05)';
    ctx.fillRect(r() * 640, r() * 820, 2, 2);
  }
  ctx.fillStyle = '#2e241b';
  ctx.textAlign = 'center';
  // seal circle
  ctx.strokeStyle = 'rgba(46,36,27,0.68)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(320, 118, 28, 0, Math.PI * 2); ctx.stroke();
  ctx.font = '700 22px "Courier Prime", monospace';
  ctx.fillText('I', 320, 126);
  ctx.font = '700 28px "Courier Prime", monospace';
  ctx.fillText('DEPARTMENT OF RECORDS', 320, 186);
  ctx.font = '18px "Courier Prime", monospace';
  ctx.fillText('Room 14, Lower Basement', 320, 214);
  ctx.strokeStyle = 'rgba(46,36,27,0.45)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(86, 248); ctx.lineTo(554, 248); ctx.stroke();
  ctx.textAlign = 'left';
  ctx.font = '700 22px "Courier Prime", monospace';
  ctx.fillText('FILE NO.   0001', 96, 304);
  ctx.fillText('STATUS     ACTIVE', 96, 342);
  // crimson SECRET rubber stamp tilted in upper right
  ctx.save();
  ctx.translate(476, 112); ctx.rotate(0.18);
  ctx.strokeStyle = 'rgba(138, 30, 24, 0.72)'; ctx.lineWidth = 5;
  ctx.strokeRect(-92, -30, 184, 60);
  ctx.strokeRect(-86, -24, 172, 48);
  ctx.fillStyle = 'rgba(138, 30, 24, 0.78)';
  ctx.font = '700 34px "Courier Prime", monospace';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('SECRET', 0, 2);
  ctx.restore();
  return texFrom(c, true, THREE.ClampToEdgeWrapping);
}

function mapTexture() {
  const c = document.createElement('canvas');
  c.width = 768; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#c8b691'; ctx.fillRect(0, 0, 768, 512);
  // subtle grid & sepia contour lines
  ctx.strokeStyle = 'rgba(82,62,38,0.22)'; ctx.lineWidth = 1;
  for (let x = 32; x < 768; x += 48) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke(); }
  for (let y = 32; y < 512; y += 48) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(768, y); ctx.stroke(); }
  // stylized archipelago / coastline rings
  ctx.strokeStyle = 'rgba(72,50,28,0.45)'; ctx.lineWidth = 2;
  for (const [cx, cy, rx, ry] of [[240, 220, 120, 80], [490, 290, 145, 95], [370, 140, 70, 48]]) {
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      for (let a = 0; a <= Math.PI * 2 + 0.1; a += 0.18) {
        const j = 1 + Math.sin(a * 3 + k * 0.7 + cx) * 0.16 + Math.cos(a * 5 + cy) * 0.08;
        const px = cx + Math.cos(a) * rx * (1 - k * 0.18) * j;
        const py = cy + Math.sin(a) * ry * (1 - k * 0.18) * j;
        if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  }
  ctx.strokeStyle = 'rgba(130, 38, 28, 0.35)'; ctx.setLineDash([8, 6]); ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(140, 340); ctx.quadraticCurveTo(360, 180, 610, 240); ctx.stroke();
  return texFrom(c, true, THREE.ClampToEdgeWrapping);
}

function shadowBlob(opacity = 0.75) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 128);
  g.addColorStop(0, `rgba(0,0,0,${opacity})`);
  g.addColorStop(0.55, `rgba(0,0,0,${opacity * 0.45})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

function dustSpriteTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255, 232, 190, 0.9)');
  g.addColorStop(0.35, 'rgba(255, 222, 165, 0.35)');
  g.addColorStop(1, 'rgba(255, 210, 140, 0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function counterTagTexture(count) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 96;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  // vintage rounded ivory pill with subtle brass border
  const r = 34;
  ctx.beginPath();
  ctx.moveTo(10 + r, 10); ctx.lineTo(246 - r, 10);
  ctx.quadraticCurveTo(246, 10, 246, 10 + r); ctx.lineTo(246, 86 - r);
  ctx.quadraticCurveTo(246, 86, 246 - r, 86); ctx.lineTo(10 + r, 86);
  ctx.quadraticCurveTo(10, 86, 10, 86 - r); ctx.lineTo(10, 10 + r);
  ctx.quadraticCurveTo(10, 10, 10 + r, 10);
  ctx.closePath();
  ctx.fillStyle = '#efe5cf';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#b59155';
  ctx.stroke();
  ctx.fillStyle = '#2d2117';
  ctx.font = '700 40px "Courier Prime", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`(${count})`, 128, 50);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function shelfLabelTexture(year, count = 0) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 76;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#b89456';
  ctx.fillRect(0, 0, 256, 76);
  ctx.fillStyle = '#231910';
  ctx.fillRect(6, 6, 244, 64);
  ctx.strokeStyle = '#d3b277';
  ctx.lineWidth = 2;
  ctx.strokeRect(10, 10, 236, 56);
  ctx.fillStyle = '#f2dfb3';
  ctx.font = '700 32px "Courier Prime", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(count > 0 ? `${year} · ${count}` : `${year}`, 128, 40);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function paperBackTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e7dac0';
  ctx.fillRect(0, 0, 256, 256);
  const r = rng(419);
  for (let i = 0; i < 1800; i++) {
    ctx.fillStyle = r() > 0.5 ? 'rgba(130,104,68,0.05)' : 'rgba(255,250,238,0.06)';
    ctx.fillRect(r() * 256, r() * 256, 1 + r() * 3, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function studioEnv(renderer, m) {
  const sc = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(80, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { top: { value: new THREE.Color(m.dome[0]) }, mid: { value: new THREE.Color(m.dome[1]) }, bot: { value: new THREE.Color(m.dome[2]) } },
    vertexShader: 'varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying vec3 vP; void main() { float y = vP.y; vec3 c = y > 0.0 ? mix(mid, top, smoothstep(0.0, 0.85, y)) : mix(mid, bot, smoothstep(0.0, 0.45, -y)); gl_FragColor = vec4(c, 1.0); }',
  }));
  sc.add(dome);
  for (const b of m.boxes) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(b.w, b.h), new THREE.MeshBasicMaterial({ color: new THREE.Color(b.c).multiplyScalar(b.i), side: THREE.DoubleSide }));
    p.position.set(...b.p);
    p.lookAt(0, 8, 0);
    sc.add(p);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(sc, 0.04, 1, 300);
  pm.dispose();
  sc.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  return rt;
}

export class Stage {
  constructor(canvas, { clock } = {}) {
    this.canvas = canvas;
    this.clock = clock || (() => performance.now() / 1000);
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.06;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 2, 1200);
    this.target = new THREE.Vector3();
    this.look = 0;            // 0 = home; > 0 looks further up the sheet (cm)
    this.lookTarget = 0;
    this.zoom = 1;
    this.view = 'type';       // 'desk' | 'type' | 'paper'
    this.drift = new THREE.Vector2();
    this.driftTarget = new THREE.Vector2();
    this.dirty = true;
    this.deskPickables = [];
    this._foldAnim = null;
    this._filedSlips = [];
    this._paperBackTex = paperBackTexture();

    this._desk();
    this._props();
    this._dust();
    this._lights();
    this.setMood('lamp');
    this.resize();
  }

  _desk() {
    const { map, rmap, bmap } = woodTextures(1024);
    map.repeat.set(2.4, 1.6); rmap.repeat.set(2.4, 1.6); bmap.repeat.set(2.4, 1.6);
    const desk = new THREE.Mesh(new THREE.PlaneGeometry(520, 360), new THREE.MeshStandardMaterial({
      map, roughnessMap: rmap, bumpMap: bmap, bumpScale: 0.08, roughness: 0.66, metalness: 0.02, envMapIntensity: 0.72,
    }));
    desk.rotation.x = -Math.PI / 2;
    desk.position.z = 20;
    desk.receiveShadow = true;
    this.scene.add(desk);
    this.deskMat = desk.material;

    // soft dark paneled study wall behind the desk with wainscoting rail and framed archival map
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(420, 140), new THREE.MeshStandardMaterial({
      color: '#2b1f17', roughness: 0.9, metalness: 0.0,
    }));
    wall.position.set(0, 52, -48);
    wall.receiveShadow = true;
    this.scene.add(wall);
    const wainscot = new THREE.Mesh(new THREE.BoxGeometry(420, 1.4, 2.0), new THREE.MeshStandardMaterial({
      color: '#3f2b1e', roughness: 0.65, metalness: 0.04,
    }));
    wainscot.position.set(0, 18, -47);
    this.scene.add(wainscot);
    // vertical wall trim panels
    const panelMat = new THREE.MeshStandardMaterial({ color: '#332319', roughness: 0.72 });
    for (let x = -120; x <= 120; x += 36) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(1.3, 18, 0.8), panelMat);
      strip.position.set(x, 9, -47.4);
      this.scene.add(strip);
    }
    // framed archival sepia map softly visible behind the desk
    const frameGroup = new THREE.Group();
    const mapPlane = new THREE.Mesh(new THREE.PlaneGeometry(36, 22), new THREE.MeshStandardMaterial({
      map: mapTexture(), roughness: 0.92,
    }));
    mapPlane.position.z = 0.08;
    const frameMat = new THREE.MeshStandardMaterial({ color: '#2b1e14', roughness: 0.5, metalness: 0.1 });
    const frameBack = new THREE.Mesh(new THREE.BoxGeometry(39, 25, 1.0), frameMat);
    frameBack.position.z = -0.55;
    const brassFillet = new THREE.Mesh(new THREE.BoxGeometry(37, 23, 0.22), new THREE.MeshStandardMaterial({ color: '#b59257', metalness: 0.9, roughness: 0.38 }));
    brassFillet.position.z = -0.05;
    frameGroup.add(frameBack, brassFillet, mapPlane);
    frameGroup.position.set(25, 20.8, -45.7);
    frameGroup.scale.setScalar(0.86);
    frameGroup.rotation.z = -0.01;
    this.scene.add(frameGroup);

    // ---------- Back-Wall Yearly Filing Shelf (inspired by archival cubbies) ----------
    this.yearShelf = new THREE.Group();
    const shelfWood = new THREE.MeshStandardMaterial({ color: '#332216', roughness: 0.62, metalness: 0.04 });
    const shelfBack = new THREE.MeshStandardMaterial({ color: '#1b120c', roughness: 0.92 });
    const shelfBrass = new THREE.MeshStandardMaterial({ color: '#b89456', metalness: 0.92, roughness: 0.36 });
    const shW = 34, shH = 12.2, shD = 4.6;
    const back = new THREE.Mesh(new THREE.BoxGeometry(shW, shH, 0.5), shelfBack);
    back.position.z = -shD / 2;
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(shW + 1.2, 0.9, shD + 0.6), shelfWood);
    topBar.position.set(0, shH / 2 + 0.3, 0.2); topBar.castShadow = topBar.receiveShadow = true;
    const botBar = new THREE.Mesh(new THREE.BoxGeometry(shW + 1.2, 1.4, shD + 0.8), shelfWood);
    botBar.position.set(0, -shH / 2 - 0.5, 0.3); botBar.castShadow = botBar.receiveShadow = true;
    this.yearShelf.add(back, topBar, botBar);
    const curYear = new Date().getFullYear();
    const baseYears = [curYear - 2, curYear - 1, curYear, curYear + 1];
    this._shelfSlots = [];
    const slotW = shW / 4;
    for (let i = 0; i <= 4; i++) {
      const div = new THREE.Mesh(new THREE.BoxGeometry(0.65, shH, shD), shelfWood);
      div.position.set(-shW / 2 + i * slotW, 0, 0);
      this.yearShelf.add(div);
    }
    baseYears.forEach((yr, i) => {
      const cx = -shW / 2 + (i + 0.5) * slotW;
      const lblMat = new THREE.MeshStandardMaterial({ map: shelfLabelTexture(String(yr), 0), roughness: 0.42, metalness: 0.35 });
      const lbl = new THREE.Mesh(new THREE.PlaneGeometry(slotW - 1.2, 1.75), lblMat);
      lbl.position.set(cx, -shH / 2 - 0.48, shD / 2 + 0.72);
      this.yearShelf.add(lbl);
      // upright archival binders representing saved entries in this year
      const binderGroup = new THREE.Group();
      binderGroup.position.set(cx, -shH / 2 + 0.3, 0.1);
      const colors = ['#a88958', '#6b3329', '#2b4a3a', '#4a525f'];
      for (let b = 0; b < 5; b++) {
        const sp = new THREE.Mesh(new RoundedBoxGeometry(1.15, 7.8 + (b % 2) * 1.0, 3.3, 2, 0.12),
          new THREE.MeshStandardMaterial({ color: colors[(i + b) % colors.length], roughness: 0.85 }));
        sp.position.set(-2.5 + b * 1.25, 4.0 + (b % 2) * 0.5, 0);
        sp.rotation.z = (b === 4 ? -0.09 : (b % 2 ? 0.02 : -0.015));
        sp.visible = false;
        sp.castShadow = true;
        binderGroup.add(sp);
      }
      this.yearShelf.add(binderGroup);
      // invisible hitbox covering the cubby for clicking straight to Yearly Shelf
      const hit = new THREE.Mesh(new THREE.PlaneGeometry(slotW - 0.4, shH + 1.8), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.set(cx, -0.3, shD / 2 + 0.85);
      hit.userData = { part: 'archive', tab: 'years', year: String(yr) };
      this.yearShelf.add(hit);
      this.deskPickables.push(hit);
      this._shelfSlots.push({ year: String(yr), lblMat, binderGroup, hit });
    });
    // subtle brass plaque along the top rim
    const topTrim = new THREE.Mesh(new THREE.BoxGeometry(shW + 1.4, 0.18, 0.18), shelfBrass);
    topTrim.position.set(0, shH / 2 + 0.72, shD / 2 + 0.48);
    this.yearShelf.add(topTrim);
    this.yearShelf.position.set(-23, 21.0, -45.2);
    this.scene.add(this.yearShelf);

    // stitched leather desk blotter with brass corner guards
    const lt = leatherTextures();
    const padW = 68, padD = 48;
    const padGeo = new RoundedBoxGeometry(padW, 0.44, padD, 4, 0.45);
    const pp = padGeo.attributes.position, uv = padGeo.attributes.uv;
    for (let i = 0; i < pp.count; i++) uv.setXY(i, pp.getX(i) / padW + 0.5, 0.5 - pp.getZ(i) / padD);
    const pad = new THREE.Mesh(padGeo, new THREE.MeshPhysicalMaterial({
      map: lt.map, roughnessMap: lt.rmap, bumpMap: lt.bmap, bumpScale: 0.045,
      roughness: 0.78, sheen: 0.42, sheenColor: '#7b543a', sheenRoughness: 0.52, envMapIntensity: 0.78,
    }));
    pad.position.set(0, 0.0, 2.0);
    pad.receiveShadow = true;
    this.scene.add(pad);
    this.pad = pad;

    const brassCornerMat = new THREE.MeshStandardMaterial({ color: '#b89456', metalness: 0.95, roughness: 0.34 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const cg = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 3.4), brassCornerMat);
      cg.position.set(sx * (padW / 2 - 1.45), 0.21, 2.0 + sz * (padD / 2 - 1.45));
      cg.receiveShadow = true; cg.castShadow = true;
      this.scene.add(cg);
    }

    // soft contact shadow under the machine + four tighter foot AO pools
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(46, 42), new THREE.MeshBasicMaterial({ map: shadowBlob(0.75), transparent: true, depthWrite: false, opacity: 0.62 }));
    blob.rotation.x = -Math.PI / 2;
    blob.position.set(0, 0.23, 0.5);
    this.scene.add(blob);
    const footTex = shadowBlob(0.85);
    for (const [fx, fz] of [[-13.5, 12.5], [13.5, 12.5], [-13.5, -12.8], [13.5, -12.8]]) {
      const fb = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 5.6), new THREE.MeshBasicMaterial({ map: footTex, transparent: true, depthWrite: false, opacity: 0.7 }));
      fb.rotation.x = -Math.PI / 2;
      fb.position.set(fx, 0.235, fz);
      this.scene.add(fb);
    }
  }

  _props() {
    const brassMat = new THREE.MeshStandardMaterial({ color: '#c49d58', metalness: 0.94, roughness: 0.32 });
    const agedBrass = new THREE.MeshStandardMaterial({ color: '#8f703c', metalness: 0.92, roughness: 0.42 });
    const bakelite = new THREE.MeshPhysicalMaterial({ color: '#14100d', roughness: 0.28, clearcoat: 0.85, clearcoatRoughness: 0.18, envMapIntensity: 1.2 });

    // ---------- Green-Glass Banker's Lamp (back-left, hood arched DOWN over the bulb) ----------
    const lamp = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(5.0, 5.8, 1.3, 40), agedBrass);
    base.position.y = 0.65; base.castShadow = base.receiveShadow = true;
    const baseStep = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 4.4, 0.9, 36), brassMat);
    baseStep.position.y = 1.65; baseStep.castShadow = true;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.76, 15.5, 24), brassMat);
    stem.position.y = 9.8; stem.castShadow = true;
    const collar = new THREE.Mesh(new THREE.SphereGeometry(1.05, 20, 14), agedBrass);
    collar.position.y = 11.2; collar.scale.y = 0.65;
    // curved yoke arms cradling the emerald hood horizontally
    const armPts = [
      new THREE.Vector3(-7.4, 19.6, 0.2), new THREE.Vector3(-6.8, 18.2, -0.3),
      new THREE.Vector3(0, 17.5, -0.5), new THREE.Vector3(6.8, 18.2, -0.3), new THREE.Vector3(7.4, 19.6, 0.2),
    ];
    const yoke = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(armPts), 28, 0.25, 10, false), brassMat);
    yoke.castShadow = true;
    // arched half-cylinder emerald cased-glass hood (convex UP, opening DOWN toward desk)
    const hood = new THREE.Group();
    hood.position.set(0, 18.6, 0.4);
    hood.rotation.x = 0.26;
    const shadeGeo = new THREE.CylinderGeometry(4.3, 4.3, 14.4, 36, 1, true, 0, Math.PI);
    shadeGeo.rotateZ(Math.PI / 2);
    this.shadeMat = new THREE.MeshPhysicalMaterial({
      color: '#19693d', emissive: '#1d8a4b', emissiveIntensity: 0.72,
      roughness: 0.14, clearcoat: 1.0, clearcoatRoughness: 0.06, side: THREE.DoubleSide,
    });
    const shade = new THREE.Mesh(shadeGeo, this.shadeMat);
    shade.castShadow = true;
    hood.add(shade);
    // glossy brass end-caps and pivot knobs aligned to the exact hood arch
    for (const sx of [-7.22, 7.22]) {
      const cap = new THREE.Mesh(new THREE.CircleGeometry(4.3, 28, 0, Math.PI), brassMat);
      cap.material = cap.material.clone();
      cap.material.side = THREE.DoubleSide;
      cap.rotation.y = Math.PI / 2;
      cap.position.set(sx, 0, 0);
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.48, 20), brassMat);
      knob.rotation.z = Math.PI / 2;
      knob.position.set(sx * 1.04, 0.9, 0);
      hood.add(cap, knob);
    }
    // warm frosted bulb nested cleanly INSIDE the emerald shade
    this.bulbMat = new THREE.MeshStandardMaterial({ color: '#fff3d4', emissive: '#ffd28e', emissiveIntensity: 2.6, roughness: 0.3 });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(1.3, 18, 12), this.bulbMat);
    bulb.position.set(0, 1.35, 0);
    hood.add(bulb);
    // pull chain + brass acorn drop
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 5.2, 8), brassMat);
    chain.position.set(2.0, 15.0, 0.7);
    const acorn = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), brassMat);
    acorn.scale.y = 1.45; acorn.position.set(2.0, 12.2, 0.7);
    lamp.add(base, baseStep, stem, collar, yoke, hood, chain, acorn);
    lamp.position.set(-34, 0, -15);
    lamp.rotation.y = 0.54;
    this.scene.add(lamp);

    // ---------- Vintage Bakelite Rotary Telephone (left edge) ----------
    const phone = new THREE.Group();
    const pBodyGeo = new RoundedBoxGeometry(10.6, 5.0, 9.8, 5, 1.7);
    const pBody = new THREE.Mesh(pBodyGeo, bakelite);
    pBody.position.y = 2.5; pBody.castShadow = pBody.receiveShadow = true;
    const pTop = new THREE.Mesh(new RoundedBoxGeometry(8.2, 2.0, 7.0, 4, 0.85), bakelite);
    pTop.position.set(0, 5.2, -0.9); pTop.castShadow = true;
    const dialPlate = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.15, 0.42, 36), new THREE.MeshStandardMaterial({ map: rotaryDialTexture(), roughness: 0.35 }));
    dialPlate.rotation.x = Math.PI * 0.28;
    dialPlate.position.set(0, 4.05, 3.6);
    const dialRing = new THREE.Mesh(new THREE.TorusGeometry(3.12, 0.2, 12, 40), brassMat);
    dialRing.rotation.x = Math.PI * 0.28 + Math.PI / 2;
    dialRing.position.set(0, 4.15, 3.68);
    for (const sx of [-2.9, 2.9]) {
      const prong = new THREE.Mesh(new RoundedBoxGeometry(0.88, 2.1, 1.0, 2, 0.22), brassMat);
      prong.position.set(sx, 6.6, -1.1); prong.castShadow = true;
      phone.add(prong);
    }
    const handCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-5.8, 7.0, -0.7), new THREE.Vector3(-3.2, 8.6, -0.9),
      new THREE.Vector3(0, 8.9, -0.9), new THREE.Vector3(3.2, 8.6, -0.9), new THREE.Vector3(5.8, 7.0, -0.7),
    ]);
    const handset = new THREE.Mesh(new THREE.TubeGeometry(handCurve, 28, 0.98, 14, false), bakelite);
    handset.castShadow = true;
    for (const sx of [-6.0, 6.0]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.4, 1.65, 24), bakelite);
      cup.position.set(sx, 6.3, -0.6); cup.rotation.z = sx < 0 ? 0.38 : -0.38; cup.castShadow = true;
      phone.add(cup);
    }
    const cordPts = [];
    for (let i = 0; i <= 54; i++) {
      const t = i / 54;
      const cx = lerp(-5.8, -7.8, t) + Math.sin(t * Math.PI * 10) * 0.5;
      const cy = lerp(5.4, 0.5, Math.pow(t, 0.7)) + Math.cos(t * Math.PI * 10) * 0.38;
      const cz = lerp(-0.5, 5.2, t);
      cordPts.push(new THREE.Vector3(cx, Math.max(0.32, cy), cz));
    }
    const cord = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cordPts), 64, 0.15, 8, false), bakelite);
    cord.castShadow = true;
    phone.add(pBody, pTop, dialPlate, dialRing, handset, cord);
    phone.position.set(-36, 0, 5);
    phone.rotation.y = 0.58;
    this.scene.add(phone);

    // ---------- Right Side: SECRET Manila Dossier Folder + Stack of Paper ----------
    const dossierGroup = new THREE.Group();
    const folderBack = new THREE.Mesh(new THREE.BoxGeometry(21.4, 0.24, 27.6), new THREE.MeshStandardMaterial({ color: '#a88958', roughness: 0.92 }));
    folderBack.position.y = 0.12; folderBack.receiveShadow = folderBack.castShadow = true;
    const tab = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.2, 1.9), new THREE.MeshStandardMaterial({ color: '#b89763', roughness: 0.92 }));
    tab.position.set(5.2, 0.12, -14.5);
    const sheetMat = new THREE.MeshStandardMaterial({ color: '#efe5d0', roughness: 0.95 });
    for (let i = 0; i < 8; i++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(20.4, 0.05, 26.2), sheetMat);
      p.position.set(Math.sin(i * 2.1) * 0.35, 0.28 + i * 0.055, Math.cos(i * 1.7) * 0.3);
      p.rotation.y = Math.sin(i * 1.3) * 0.025;
      p.receiveShadow = true;
      dossierGroup.add(p);
    }
    const cover = new THREE.Mesh(new THREE.BoxGeometry(21.0, 0.14, 27.0), new THREE.MeshStandardMaterial({ map: dossierCoverTexture(), roughness: 0.9 }));
    cover.position.set(-0.2, 0.78, -0.15);
    cover.rotation.y = 0.035;
    cover.castShadow = cover.receiveShadow = true;
    const clip = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.08, 8, 24, Math.PI * 1.45), brassMat);
    clip.rotation.x = Math.PI / 2; clip.position.set(8.2, 0.88, -10.2);
    dossierGroup.add(folderBack, tab, cover, clip);
    dossierGroup.position.set(39, 0, 2);
    dossierGroup.rotation.y = -0.28;
    // clickable hitbox covering the dossier pile to open Archive & Records (Days)
    const dossierHit = new THREE.Mesh(new THREE.BoxGeometry(22.5, 2.2, 28.5), new THREE.MeshBasicMaterial({ visible: false }));
    dossierHit.position.y = 1.0;
    dossierHit.userData = { part: 'archive', tab: 'days' };
    dossierGroup.add(dossierHit);
    this.deskPickables.push(dossierHit);
    // stack of folded white/cream record slips perched neatly on the front half of the dossier
    this.filedPile = new THREE.Group();
    this.filedPile.position.set(-0.6, 0.88, 4.4);
    dossierGroup.add(this.filedPile);
    // crisp ivory/brass pill counter badge like the reel's (4) label
    this._filedBadgeMat = new THREE.MeshBasicMaterial({ map: counterTagTexture(0), transparent: true, depthWrite: false });
    this.filedBadge = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.1), this._filedBadgeMat);
    this.filedBadge.rotation.x = -Math.PI * 0.42;
    this.filedBadge.position.set(-1.2, 1.35, 11.8);
    this.filedBadge.userData = { part: 'archive', tab: 'days' };
    this.deskPickables.push(this.filedBadge);
    dossierGroup.add(this.filedBadge);
    this.dossierGroup = dossierGroup;
    this.scene.add(dossierGroup);

    // ---------- Warm Stoneware Coffee Mug on Cork Coaster (back-right) ----------
    const mugGroup = new THREE.Group();
    const coaster = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.3, 0.42, 32), new THREE.MeshStandardMaterial({ color: '#5c4129', roughness: 0.96 }));
    coaster.position.y = 0.21; coaster.castShadow = coaster.receiveShadow = true;
    const mugMat = new THREE.MeshPhysicalMaterial({ color: '#c4b59c', roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.22 });
    const mugOuter = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 2.95, 6.8, 32, 1, true), mugMat);
    mugOuter.position.y = 3.82; mugOuter.castShadow = mugOuter.receiveShadow = true;
    const mugBottom = new THREE.Mesh(new THREE.CylinderGeometry(2.95, 2.95, 0.55, 32), mugMat);
    mugBottom.position.y = 0.68;
    const mugRim = new THREE.Mesh(new THREE.TorusGeometry(3.28, 0.17, 12, 32), new THREE.MeshStandardMaterial({ color: '#263f32', roughness: 0.36 }));
    mugRim.rotation.x = Math.PI / 2; mugRim.position.y = 7.2;
    const coffee = new THREE.Mesh(new THREE.CircleGeometry(3.12, 28), new THREE.MeshPhysicalMaterial({ color: '#1b0f08', roughness: 0.08, clearcoat: 1.0 }));
    coffee.rotation.x = -Math.PI / 2; coffee.position.y = 6.55;
    const handle = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.3, 10, 24, Math.PI * 1.15), mugMat);
    handle.position.set(3.05, 4.0, 0); handle.rotation.z = -Math.PI * 0.56; handle.castShadow = true;
    mugGroup.add(coaster, mugOuter, mugBottom, mugRim, coffee, handle);
    mugGroup.position.set(32, 0, -21);
    mugGroup.rotation.y = -0.65;
    this.scene.add(mugGroup);

    // ---------- Walnut Pen Tray + Cedar Pencil + Burgundy Fountain Pen (front-right) ----------
    const tray = new THREE.Group();
    const trayBase = new THREE.Mesh(new RoundedBoxGeometry(20, 0.7, 4.4, 3, 0.25), new THREE.MeshStandardMaterial({ color: '#332216', roughness: 0.62 }));
    trayBase.position.y = 0.35; trayBase.castShadow = trayBase.receiveShadow = true;
    tray.add(trayBase);
    // hexagonal cedar pencil
    const pencil = new THREE.Group();
    const pencilBody = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 15.6, 6), new THREE.MeshStandardMaterial({ color: '#2d4b39', roughness: 0.46 }));
    pencilBody.rotation.z = Math.PI / 2;
    const pencilTip = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.8, 6), new THREE.MeshStandardMaterial({ color: '#d7b585', roughness: 0.8 }));
    pencilTip.rotation.z = -Math.PI / 2; pencilTip.position.x = 8.7;
    const lead = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.55, 6), new THREE.MeshStandardMaterial({ color: '#202020', roughness: 0.4 }));
    lead.rotation.z = -Math.PI / 2; lead.position.x = 9.4;
    const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.95, 14), brassMat);
    ferrule.rotation.z = Math.PI / 2; ferrule.position.x = -8.2;
    const eraser = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 0.7, 14), new THREE.MeshStandardMaterial({ color: '#b4746b', roughness: 0.88 }));
    eraser.rotation.z = Math.PI / 2; eraser.position.x = -8.95;
    for (const m of [pencilBody, pencilTip, lead, ferrule, eraser]) { m.castShadow = true; pencil.add(m); }
    pencil.position.set(0.2, 1.05, -0.8); pencil.rotation.y = 0.04;
    // burgundy & brass fountain pen
    const pen = new THREE.Group();
    const fBody = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.38, 12.2, 16), new THREE.MeshPhysicalMaterial({ color: '#4d1a1f', roughness: 0.25, clearcoat: 0.9 }));
    fBody.rotation.z = Math.PI / 2;
    const fBand = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.55, 16), brassMat);
    fBand.rotation.z = Math.PI / 2; fBand.position.x = 4.6;
    const fNib = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.4, 12), brassMat);
    fNib.rotation.z = -Math.PI / 2; fNib.position.x = 6.7;
    for (const m of [fBody, fBand, fNib]) { m.castShadow = true; pen.add(m); }
    pen.position.set(-0.5, 1.08, 0.95); pen.rotation.y = -0.05;
    tray.add(pencil, pen);
    tray.position.set(33, 0, 21);
    tray.rotation.y = 0.34;
    this.scene.add(tray);

    // ---------- Brass-Rimmed Ink Pad & Wooden Rubber Stamp (far front-left) ----------
    const stampGroup = new THREE.Group();
    const padBox = new THREE.Mesh(new RoundedBoxGeometry(9.2, 1.2, 6.2, 3, 0.22), agedBrass);
    padBox.position.y = 0.6; padBox.castShadow = padBox.receiveShadow = true;
    const inkFelt = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.2, 5.2), new THREE.MeshStandardMaterial({ color: '#5c1816', roughness: 0.95 }));
    inkFelt.position.y = 1.18;
    const stBase = new THREE.Mesh(new RoundedBoxGeometry(5.6, 0.7, 2.2, 2, 0.12), new THREE.MeshStandardMaterial({ color: '#4d331f', roughness: 0.7 }));
    stBase.position.set(-1.0, 0.35, -5.0); stBase.castShadow = true;
    const stStem = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.85, 3.6, 16), new THREE.MeshStandardMaterial({ color: '#3b2617', roughness: 0.62 }));
    stStem.position.set(-1.0, 2.4, -5.0); stStem.castShadow = true;
    const stKnob = new THREE.Mesh(new THREE.SphereGeometry(1.0, 18, 14), new THREE.MeshPhysicalMaterial({ color: '#362113', roughness: 0.45, clearcoat: 0.4 }));
    stKnob.position.set(-1.0, 4.4, -5.0); stKnob.castShadow = true;
    stampGroup.add(padBox, inkFelt, stBase, stStem, stKnob);
    stampGroup.position.set(-32, 0, 21);
    stampGroup.rotation.y = -0.32;
    this.scene.add(stampGroup);
  }

  _dust() {
    // tiny warm floating dust motes catching the banker's lamp pool
    const N = 48;
    const pos = new Float32Array(N * 3);
    const r = rng(107);
    this._dustSeeds = [];
    for (let i = 0; i < N; i++) {
      const bx = -46 + r() * 76, by = 6 + r() * 28, bz = -24 + r() * 44;
      pos[i * 3] = bx; pos[i * 3 + 1] = by; pos[i * 3 + 2] = bz;
      this._dustSeeds.push({ bx, by, bz, s: 0.25 + r() * 0.45, p: r() * Math.PI * 2 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dustMat = new THREE.PointsMaterial({
      map: dustSpriteTex(), size: 1.05, transparent: true, opacity: 0.4,
      depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
    });
    this.dust = new THREE.Points(geo, this.dustMat);
    this.scene.add(this.dust);
  }

  _lights() {
    const s = this.scene;
    this.hemi = new THREE.HemisphereLight('#fff', '#000', 0.4);
    s.add(this.hemi);
    const key = this.key = new THREE.SpotLight('#ffd2a0', 3, 0, 0.58, 0.95, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.06;
    key.shadow.radius = 5;
    key.shadow.camera.near = 25;
    key.shadow.camera.far = 300;
    s.add(key);
    s.add(key.target);
    key.target.position.set(0, 6, -2);

    // practical warm tungsten pool from directly under the green-glass banker's lamp hood
    this.lampLight = new THREE.PointLight('#ffc982', 26, 88, 1.45);
    this.lampLight.position.set(-30, 17, -12);
    s.add(this.lampLight);

    // subtle warm bounce illuminating the Yearly Filing Shelf and framed vintage map
    this.wallLight = new THREE.PointLight('#d8a872', 18, 130, 1.25);
    this.wallLight.position.set(0, 29, -27);
    s.add(this.wallLight);

    this.fill = new THREE.DirectionalLight('#9ab', 0.28);
    this.fill.position.set(62, 42, 48);
    s.add(this.fill);
  }

  setMood(id) {
    const m = MOOD[id] || MOOD.lamp;
    this.moodId = MOOD[id] ? id : 'lamp';
    const s = this.scene;
    s.background = new THREE.Color(m.bg);
    s.fog = new THREE.Fog(m.bg, m.fog[0], m.fog[1]);
    if (this.envRT) this.envRT.dispose();
    this.envRT = studioEnv(this.renderer, m);
    s.environment = this.envRT.texture;
    s.environmentIntensity = m.env;
    this.renderer.toneMappingExposure = m.exposure;
    this.key.color.set(m.key.c);
    this.key.intensity = m.key.i;
    this.key.position.set(...m.key.p);
    this.key.angle = m.key.angle;
    this.key.penumbra = m.key.pen;
    this.fill.color.set(m.fill.c);
    this.fill.intensity = m.fill.i;
    this.hemi.color.set(m.hemi[0]);
    this.hemi.groundColor.set(m.hemi[1]);
    this.hemi.intensity = m.hemi[2];
    this.lampLight.color.set(m.lampLight.c);
    this.lampLight.intensity = m.lampLight.i;
    this.lampLight.distance = m.lampLight.d;
    if (this.wallLight) this.wallLight.intensity = id === 'midnight' ? 10 : id === 'morning' ? 26 : 19;
    if (this.shadeMat) this.shadeMat.emissiveIntensity = m.shadeGlow;
    if (this.bulbMat) this.bulbMat.emissiveIntensity = m.bulbGlow;
    if (this.dustMat) this.dustMat.opacity = m.dustOpacity;
    this.dirty = true;
  }

  setView(id) {
    this.view = VIEWS.some(v => v.id === id) ? id : 'type';
    this.zoom = this.view === 'desk' ? 0.57 : this.view === 'paper' ? 1.72 : 1.0;
    this.dirty = true;
  }

  pickDesk(raycaster) {
    const hits = raycaster.intersectObjects(this.deskPickables, false);
    if (!hits.length) return null;
    const d = hits[0].object.userData;
    return d && d.part ? { ...d } : null;
  }

  // Update the physical (N) desk badge, folded paper stack height, and back-wall Yearly Shelf binders
  updateArchiveVisuals({ totalCount = 0, yearCounts = {}, topCanvas = null } = {}) {
    if (this._filedBadgeMat) {
      if (this._filedBadgeMat.map) this._filedBadgeMat.map.dispose();
      this._filedBadgeMat.map = counterTagTexture(totalCount);
      this._filedBadgeMat.needsUpdate = true;
    }
    if (this._shelfSlots) {
      for (const slot of this._shelfSlots) {
        const cnt = yearCounts[slot.year] || 0;
        if (slot.lblMat.map) slot.lblMat.map.dispose();
        slot.lblMat.map = shelfLabelTexture(slot.year, cnt);
        slot.lblMat.needsUpdate = true;
        const visibleBinders = cnt === 0 ? 0 : Math.min(5, Math.max(1, Math.ceil(cnt / 2)));
        slot.binderGroup.children.forEach((m, idx) => { m.visible = idx < visibleBinders; });
      }
    }
    if (this.filedPile) {
      // ensure visual stack count reflects total saved sheets (capped cleanly at 10 physical slips)
      const want = Math.min(10, Math.max(0, totalCount));
      while (this._filedSlips.length > want) {
        const m = this._filedSlips.pop();
        this.filedPile.remove(m);
        if (m.geometry) m.geometry.dispose();
        if (m.material) { if (m.material.map) m.material.map.dispose(); m.material.dispose(); }
      }
      while (this._filedSlips.length < want) {
        this._addDeskSlip(this._filedSlips.length === want - 1 ? topCanvas : null);
      }
      if (topCanvas && this._filedSlips.length) {
        this._paintSlipTop(this._filedSlips[this._filedSlips.length - 1], topCanvas);
      }
    }
    this.dirty = true;
  }

  _paintSlipTop(mesh, sourceCanvas) {
    const tex = new THREE.CanvasTexture(sourceCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;
    tex.needsUpdate = true;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    // show top half of sheet (DEPARTMENT OF RECORDS + SECRET stamp + title/opening lines)
    const uv = mesh.geometry.attributes.uv;
    if (uv) {
      uv.setXY(0, 0, 0.0);
      uv.setXY(1, 1, 0.0);
      uv.setXY(2, 0, 0.5);
      uv.setXY(3, 1, 0.5);
      uv.needsUpdate = true;
    }
    if (mesh.material.map) mesh.material.map.dispose();
    mesh.material.color.set('#ffffff');
    mesh.material.map = tex;
    mesh.material.needsUpdate = true;
  }

  _addDeskSlip(sourceCanvas = null) {
    const idx = this._filedSlips.length;
    const W = 15.2, H = 9.9;
    const geo = new THREE.PlaneGeometry(W, H);
    const mat = new THREE.MeshStandardMaterial({
      color: sourceCanvas ? '#ffffff' : '#efe3cc',
      roughness: 0.88,
      metalness: 0,
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = ((idx * 1.7) % 1 - 0.5) * 0.14;
    m.position.set(Math.sin(idx * 2.3) * 0.45, 0.12 + idx * 0.16, Math.cos(idx * 1.9) * 0.35);
    m.castShadow = m.receiveShadow = true;
    m.userData = { part: 'archive', tab: 'days' };
    if (sourceCanvas) this._paintSlipTop(m, sourceCanvas);
    this.filedPile.add(m);
    this._filedSlips.push(m);
  }

  // Reel-inspired 3D fold & file animation:
  // 1) Sheet stands upright out of the platen
  // 2) Bottom half folds cleanly behind the top half across a horizontal crease
  // 3) Folded dossier glides onto the right-hand manila records pile & stays there
  foldAndFile(sourceCanvas, { now, startPos = null, onFoldStart, onLand, onDone } = {}) {
    if (this._foldAnim) {
      this._cleanupFold();
    }
    const W = 21.59, HALF_H = 13.97;
    const tex = new THREE.CanvasTexture(sourceCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;
    tex.needsUpdate = true;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();

    const makeHalfGeo = (vTop, vBot) => {
      const g = new THREE.PlaneGeometry(W, HALF_H);
      const uv = g.attributes.uv;
      uv.setXY(0, 0, vTop);
      uv.setXY(1, 1, vTop);
      uv.setXY(2, 0, vBot);
      uv.setXY(3, 1, vBot);
      uv.needsUpdate = true;
      return g;
    };

    const frontMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88, metalness: 0, side: THREE.FrontSide });
    const backMat = new THREE.MeshStandardMaterial({ map: this._paperBackTex, roughness: 0.94, metalness: 0, side: THREE.FrontSide });

    const root = new THREE.Group();
    // stationary upper half (keeps DEPARTMENT OF RECORDS + SECRET stamp facing the camera!)
    const topFront = new THREE.Mesh(makeHalfGeo(0, 0.5), frontMat);
    topFront.position.set(0, HALF_H / 2, 0.02);
    topFront.castShadow = true;
    const topBack = new THREE.Mesh(makeHalfGeo(0, 0.5), backMat);
    topBack.position.set(0, HALF_H / 2, -0.02);
    topBack.rotation.y = Math.PI;
    // subtle horizontal crease shadow along the fold hinge
    const crease = new THREE.Mesh(new THREE.PlaneGeometry(W, 0.5),
      new THREE.MeshBasicMaterial({ color: '#3f2d1b', transparent: true, opacity: 0.0, depthWrite: false }));
    crease.position.set(0, -0.03, 0.05);
    root.add(topFront, topBack, crease);

    // hinged lower half (rotates backward around X: 0 -> +PI*0.96)
    const bottomPivot = new THREE.Group();
    const botFront = new THREE.Mesh(makeHalfGeo(0.5, 1.0), frontMat);
    botFront.position.set(0, -HALF_H / 2, 0.02);
    botFront.castShadow = true;
    const botBack = new THREE.Mesh(makeHalfGeo(0.5, 1.0), backMat);
    botBack.position.set(0, -HALF_H / 2, -0.02);
    botBack.rotation.y = Math.PI;
    bottomPivot.add(botFront, botBack);
    root.add(bottomPivot);

    const sx = startPos ? startPos.x : 0;
    const sy = startPos ? startPos.y : 20.5;
    const sz = startPos ? startPos.z : -7.2;
    root.position.set(sx, sy, sz);
    root.rotation.set(-0.08, 0, 0);
    this.scene.add(root);

    // compute world target on top of the right-hand desk records pile
    const stackH = Math.min(10, this._filedSlips.length) * 0.16 + 0.24;
    const localTarget = new THREE.Vector3(0, stackH, 0);
    this.filedPile.updateWorldMatrix(true, false);
    const endPos = localTarget.applyMatrix4(this.filedPile.matrixWorld);

    this._foldAnim = {
      root, bottomPivot, crease, tex, frontMat, backMat,
      t0: now ?? this.clock(),
      sx, sy, sz,
      endPos,
      sourceCanvas,
      foldFired: false,
      landFired: false,
      onFoldStart, onLand, onDone,
    };
    this.dirty = true;
  }

  _cleanupFold() {
    const a = this._foldAnim;
    if (!a) return;
    this.scene.remove(a.root);
    a.root.traverse(o => {
      if (o.geometry) o.geometry.dispose();
    });
    if (a.crease && a.crease.material) a.crease.material.dispose();
    a.frontMat.dispose();
    a.backMat.dispose();
    a.tex.dispose();
    this._foldAnim = null;
  }

  _tickFold(now) {
    const a = this._foldAnim;
    if (!a) return false;
    const e = Math.max(0, now - a.t0);
    const easeIO = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const easeOut = t => 1 - Math.pow(1 - t, 3);

    // Phase 1 (0..0.46s): lift sheet vertically clear of platen & hold facing camera
    if (e < 0.46) {
      const t = easeOut(clamp(e / 0.46, 0, 1));
      a.root.position.set(a.sx, lerp(a.sy, 22.8, t), lerp(a.sz, -3.5, t));
      a.root.rotation.set(lerp(-0.14, -0.02, t), 0, 0);
      a.root.scale.setScalar(0.86);
      a.bottomPivot.rotation.x = 0;
      a.crease.material.opacity = 0;
      return true;
    }

    // Phase 2 (0.46..1.14s): horizontal crease fold (bottom half tucks cleanly behind top half)
    if (e < 1.14) {
      if (!a.foldFired) { a.foldFired = true; a.onFoldStart && a.onFoldStart(); }
      const raw = clamp((e - 0.46) / 0.68, 0, 1);
      const t = easeIO(raw);
      a.root.position.set(a.sx, 22.8 - Math.sin(raw * Math.PI) * 0.9, lerp(-3.5, -2.5, t));
      a.root.rotation.set(lerp(-0.02, -0.08, t), lerp(0, -0.08, t), 0);
      a.root.scale.setScalar(0.86);
      // right-hand rule: +PI swings bottom (-Y) cleanly backward (-Z) behind top half
      a.bottomPivot.rotation.x = t * Math.PI * 0.96;
      a.crease.material.opacity = raw * 0.36;
      return true;
    }

    // Phase 3 (1.14..1.86s): glide along smooth arc to the desk's manila records pile & lay flat
    if (e < 1.86) {
      const raw = clamp((e - 1.14) / 0.72, 0, 1);
      const t = easeIO(raw);
      const midX = (a.sx + a.endPos.x) * 0.5 + 3.0;
      const midY = Math.max(22.0, a.endPos.y + 16.0);
      const midZ = (a.sz + a.endPos.z) * 0.5 + 6.5;
      const u = 1 - t;
      a.root.position.set(
        u * u * a.sx + 2 * u * t * midX + t * t * a.endPos.x,
        u * u * 22.8 + 2 * u * t * midY + t * t * a.endPos.y,
        u * u * -2.5 + 2 * u * t * midZ + t * t * a.endPos.z,
      );
      const scale = lerp(0.86, 0.70, t);
      a.root.scale.setScalar(scale);
      a.root.rotation.set(lerp(-0.08, -Math.PI / 2, t), lerp(-0.08, -0.28, t), 0);
      a.bottomPivot.rotation.x = Math.PI * 0.96;
      a.crease.material.opacity = lerp(0.36, 0.14, t);
      return true;
    }

    // done: land cleanly onto the physical stack
    const { onLand, onDone } = a;
    this._cleanupFold();
    onLand && onLand();
    onDone && onDone();
    this.dirty = true;
    return false;
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  frame(print, now) {
    const aspect = this.camera.aspect;
    const dt = this._lastFrame == null ? 1 / 60 : clamp(now - this._lastFrame, 0, 0.1);
    this._lastFrame = now;
    const k = 1 - Math.exp(-dt * 7);
    this.look = lerp(this.look, this.lookTarget, k);
    this._zoomNow = this._zoomNow == null ? this.zoom : lerp(this._zoomNow, this.zoom, 1 - Math.exp(-dt * 5.5));
    this.drift.lerp(this.driftTarget, 1 - Math.exp(-dt * 3));
    const folding = this._tickFold(now);
    const moving = folding
      || Math.abs(this.look - this.lookTarget) > 0.01
      || Math.abs(this._zoomNow - this.zoom) > 0.002
      || this.drift.distanceTo(this.driftTarget) > 0.0005;

    // animate soft dust motes subtly (always gentle, very light CPU cost)
    if (this.dust && this.dustMat.opacity > 0.01) {
      const pAttr = this.dust.geometry.attributes.position;
      for (let i = 0; i < this._dustSeeds.length; i++) {
        const d = this._dustSeeds[i];
        pAttr.setXYZ(i,
          d.bx + Math.sin(now * d.s * 0.45 + d.p) * 1.4,
          d.by + Math.cos(now * d.s * 0.35 + d.p * 1.3) * 0.9,
          d.bz + Math.sin(now * d.s * 0.3 + d.p * 0.7) * 1.1,
        );
      }
      pAttr.needsUpdate = true;
    }

    const portrait = aspect < 0.9;
    const cp = this.camParams || {};
    const tanH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    let baseDist = (70 - clamp(aspect - 1.6, 0, 1) * 4) * LENS_K;
    if (aspect < 1.4) {
      const want = lerp(17, 46, clamp((aspect - 0.45) / (1.4 - 0.45), 0, 1));
      baseDist = want / (2 * tanH * aspect);
    }
    const dist = (cp.dist != null ? cp.dist * LENS_K : baseDist) / this._zoomNow;
    const elev = cp.elev ?? (portrait ? 0.42 : lerp(0.38, 0.46, clamp((this._zoomNow - 0.65) / 0.4, 0, 1)));
    const up = this.look;
    const tUp = cp.tUp ?? (portrait ? -2.2 : -2.8);
    const zUp = (this._zoomNow - 1) * 5.0;
    this.target.set(cp.tx ?? 0, print.y + tUp + zUp + up * 0.89, print.z + 1.5 - zUp * 0.5 - up * 0.45);
    const az = this.drift.x * 0.055, el = elev + this.drift.y * 0.032 + up * 0.012;
    this.camera.position.set(
      this.target.x + dist * Math.cos(el) * Math.sin(az),
      this.target.y + dist * Math.sin(el),
      this.target.z + dist * Math.cos(el) * Math.cos(az),
    );
    this.camera.lookAt(this.target.x, this.target.y - (cp.down ?? 0), this.target.z);
    return moving;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
    this.dirty = false;
  }
}
