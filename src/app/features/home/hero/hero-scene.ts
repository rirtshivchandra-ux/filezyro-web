import {
  AmbientLight,
  CanvasTexture,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PointLight,
  Raycaster,
  SRGBColorSpace,
  Scene,
  Shape,
  Vector2,
  WebGLRenderer,
} from 'three';

/**
 * The hero's 3D scene: a PDF, an image and an Excel sheet fanned out like paper on a desk. It is plain
 * TypeScript on purpose. The Angular component loads this file with a dynamic import, so Three.js never
 * reaches the main bundle and is never evaluated on the server.
 */
export type SheetKey = 'pdf' | 'image' | 'excel';

export interface HeroSceneOptions {
  dark: boolean;
  onHover: (key: SheetKey | null) => void;
  onSelect: (key: SheetKey) => void;
  /** Called when frames stay slow even at the lowest quality, so the page can switch to its static hero. */
  onSlow: () => void;
  /** Called when the GPU context is lost and cannot be used any more. */
  onLost: () => void;
  /** When true, the slow-device guard is skipped (used by tests and by people who force the full scene). */
  forceFull: boolean;
}

export interface HeroSceneController {
  setDragging(on: boolean): void;
  setFocus(key: SheetKey | null): void;
  /** 0 when the hero is fully in view, 1 when it has scrolled out. */
  setProgress(p: number): void;
  setVisible(on: boolean): void;
  setPaused(on: boolean): void;
  setDark(on: boolean): void;
  dispose(): void;
}

const TEX_W = 768;
const TEX_H = 1024;
const SHEET_W = 1.5;
const SHEET_H = 2;
const FONT = '"Segoe UI", Inter, system-ui, -apple-system, Roboto, sans-serif';

// ───────────────────────────── paper textures, drawn in code ─────────────────────────────

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function paper(ctx: CanvasRenderingContext2D): void {
  const g = ctx.createLinearGradient(0, 0, 0, TEX_H);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(1, '#f1f3f9');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, TEX_W, TEX_H);
}

function drawPdf(ctx: CanvasRenderingContext2D): void {
  paper(ctx);
  ctx.fillStyle = '#e5484d';
  roundRect(ctx, 56, 56, 150, 62, 16);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = `700 34px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillText('PDF', 92, 88);

  ctx.fillStyle = '#1e2433';
  roundRect(ctx, 56, 170, 430, 30, 10);
  ctx.fill();
  ctx.fillStyle = '#c3c9d8';
  roundRect(ctx, 56, 214, 290, 20, 8);
  ctx.fill();

  const widths = [640, 610, 640, 520, 640, 600, 380];
  widths.forEach((w, i) => {
    ctx.fillStyle = i === 3 ? '#f9c9cb' : '#dfe3ee';
    roundRect(ctx, 56, 290 + i * 44, w, 18, 8);
    ctx.fill();
  });

  ctx.strokeStyle = '#4f46e5';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(60, 786);
  ctx.bezierCurveTo(120, 700, 150, 860, 210, 770);
  ctx.bezierCurveTo(250, 720, 270, 830, 330, 776);
  ctx.stroke();
  ctx.strokeStyle = '#c3c9d8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(56, 850);
  ctx.lineTo(360, 850);
  ctx.stroke();

  ctx.fillStyle = '#7b8397';
  ctx.font = `600 28px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('Page 1 of 2', TEX_W / 2, 960);
  ctx.textAlign = 'left';
}

function drawImage(ctx: CanvasRenderingContext2D): void {
  paper(ctx);
  ctx.save();
  roundRect(ctx, 44, 44, TEX_W - 88, 600, 30);
  ctx.clip();
  const sky = ctx.createLinearGradient(0, 44, 0, 644);
  sky.addColorStop(0, '#4f46e5');
  sky.addColorStop(0.5, '#c084fc');
  sky.addColorStop(1, '#fdba74');
  ctx.fillStyle = sky;
  ctx.fillRect(44, 44, TEX_W - 88, 600);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.arc(512, 250, 74, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(49,46,129,0.92)';
  ctx.beginPath();
  ctx.moveTo(44, 600);
  ctx.lineTo(210, 380);
  ctx.lineTo(330, 520);
  ctx.lineTo(470, 330);
  ctx.lineTo(660, 600);
  ctx.lineTo(724, 560);
  ctx.lineTo(724, 644);
  ctx.lineTo(44, 644);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1e1b4b';
  ctx.beginPath();
  ctx.moveTo(44, 644);
  ctx.lineTo(44, 540);
  ctx.lineTo(250, 610);
  ctx.lineTo(430, 560);
  ctx.lineTo(724, 644);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#e8f7ee';
  roundRect(ctx, 44, 690, 250, 62, 31);
  ctx.fill();
  ctx.fillStyle = '#16a34a';
  ctx.font = `700 30px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillText('JPG · 48 KB', 76, 722);

  ctx.fillStyle = '#7b8397';
  ctx.font = `500 26px ${FONT}`;
  ctx.fillText('1920×1080  →  600×800', 44, 810);
  ctx.fillStyle = '#dfe3ee';
  roundRect(ctx, 44, 850, TEX_W - 88, 22, 11);
  ctx.fill();
  ctx.fillStyle = '#4f46e5';
  roundRect(ctx, 44, 850, 190, 22, 11);
  ctx.fill();
}

function drawExcel(ctx: CanvasRenderingContext2D): void {
  paper(ctx);
  const head = ctx.createLinearGradient(0, 0, TEX_W, 0);
  head.addColorStop(0, '#16a34a');
  head.addColorStop(1, '#0f766e');
  ctx.fillStyle = head;
  ctx.fillRect(0, 0, TEX_W, 150);
  ctx.fillStyle = '#fff';
  ctx.font = `700 46px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillText('XLSX', 56, 76);
  ctx.font = `600 46px ui-monospace, Consolas, monospace`;
  ctx.textAlign = 'right';
  ctx.fillText('{ }', TEX_W - 56, 76);
  ctx.textAlign = 'left';

  const cols = 4;
  const rows = 8;
  const gx = 40;
  const gy = 190;
  const cw = (TEX_W - gx * 2) / cols;
  const ch = 54;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = gx + c * cw;
      const y = gy + r * ch;
      ctx.fillStyle = r === 0 ? '#e9edf5' : c === 2 ? '#e8f7ee' : '#ffffff';
      ctx.fillRect(x, y, cw, ch);
      ctx.strokeStyle = '#d9deea';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, cw, ch);
      ctx.fillStyle = r === 0 ? '#4b5563' : '#6b7280';
      ctx.font = `${r === 0 ? 700 : 500} 24px ${FONT}`;
      const label = r === 0 ? ['id', 'name', 'qty', 'total'][c] : c === 0 ? String(100 + r) : c === 1 ? ['Asha', 'Ravi', 'Zoë', 'Kabir', 'Mira', 'Dev', 'Isha'][r - 1] : String(((r * 37 + c * 11) % 90) + 10);
      ctx.fillText(label, x + 14, y + ch / 2);
    }
  }
  const bars = [0.4, 0.62, 0.5, 0.86, 0.7];
  bars.forEach((v, i) => {
    const bx = 70 + i * 120;
    const bh = 210 * v;
    const g = ctx.createLinearGradient(0, 960 - bh, 0, 960);
    g.addColorStop(0, '#34d399');
    g.addColorStop(1, '#16a34a');
    ctx.fillStyle = g;
    roundRect(ctx, bx, 960 - bh, 76, bh, 12);
    ctx.fill();
  });
}

function sheetTexture(draw: (ctx: CanvasRenderingContext2D) => void, maxAniso: number): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = TEX_W;
  c.height = TEX_H;
  draw(c.getContext('2d')!);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = Math.min(4, maxAniso);
  return t;
}

/** A thin rounded slab. The caps carry the texture, the edge is plain paper so the bevel catches light. */
function sheetGeometry(): ExtrudeGeometry {
  const w = SHEET_W;
  const h = SHEET_H;
  const r = 0.1;
  const s = new Shape();
  s.moveTo(-w / 2 + r, -h / 2);
  s.lineTo(w / 2 - r, -h / 2);
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  s.lineTo(w / 2, h / 2 - r);
  s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  s.lineTo(-w / 2 + r, h / 2);
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  s.lineTo(-w / 2, -h / 2 + r);
  s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  const g = new ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 10 });
  // Map the texture over the face: the extruded UVs are in world units.
  const pos = g.attributes['position'];
  const uv = g.attributes['uv'];
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (pos.getX(i) + w / 2) / w, (pos.getY(i) + h / 2) / h);
  }
  uv.needsUpdate = true;
  g.translate(0, 0, -0.0175);
  return g;
}

// ───────────────────────────── the scene ─────────────────────────────

interface Sheet {
  key: SheetKey;
  mesh: Mesh;
  mats: MeshStandardMaterial[];
  x: number;
  y: number;
  z: number;
  ry: number;
  rz: number;
  /** How strongly the sheet follows the pointer. Sheets further forward move more. */
  depth: number;
  phase: number;
  lift: number;
  focusT: number;
}

export function createHeroScene(host: HTMLElement, opts: HeroSceneOptions): HeroSceneController {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  let dpr = Math.min(window.devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(dpr);
  const canvas = renderer.domElement;
  canvas.className = 'hero-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  host.appendChild(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1, 0.1, 50);
  const stage = new Group();
  scene.add(stage);

  const disposables: Array<{ dispose(): void }> = [];
  const track = <T extends { dispose(): void }>(o: T): T => (disposables.push(o), o);

  // lights: a soft key, two coloured rims that follow the pointer
  const ambient = new AmbientLight(0xffffff, 1.15);
  const key = new DirectionalLight(0xffffff, 1.9);
  key.position.set(-2.5, 4, 5);
  const rimA = new PointLight(0x6366f1, 26, 12, 2);
  const rimB = new PointLight(0x22d3ee, 20, 12, 2);
  scene.add(ambient, key, rimA, rimB);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const geo = track(sheetGeometry());
  const defs: Array<{ key: SheetKey; draw: (c: CanvasRenderingContext2D) => void; x: number; y: number; z: number; ry: number; rz: number; depth: number; phase: number; lift: number }> = [
    { key: 'pdf', draw: drawPdf, x: -1.12, y: -0.02, z: -0.45, ry: 0.42, rz: 0.07, depth: 0.6, phase: 0.0, lift: 0.9 },
    { key: 'excel', draw: drawExcel, x: 1.12, y: -0.1, z: -0.3, ry: -0.42, rz: -0.07, depth: 0.8, phase: 2.1, lift: 1.1 },
    { key: 'image', draw: drawImage, x: 0, y: 0.1, z: 0.4, ry: 0, rz: -0.02, depth: 1.2, phase: 4.2, lift: 0.5 },
  ];
  const sheets: Sheet[] = defs.map((d) => {
    const map = track(sheetTexture(d.draw, maxAniso));
    const face = track(new MeshStandardMaterial({ map, roughness: 0.6, metalness: 0 }));
    const edge = track(new MeshStandardMaterial({ color: 0xe6e9f2, roughness: 0.55, metalness: 0 }));
    const mesh = new Mesh(geo, [face, edge]);
    stage.add(mesh);
    return { key: d.key, mesh, mats: [face, edge], x: d.x, y: d.y, z: d.z, ry: d.ry, rz: d.rz, depth: d.depth, phase: d.phase, lift: d.lift, focusT: 0 };
  });

  // state that the page drives
  let width = 1;
  let height = 1;
  let dragT = 0;
  let dragTarget = 0;
  let progress = 0;
  let progressT = 0;
  let focusKey: SheetKey | null = null;
  let hoverKey: SheetKey | null = null;
  let dark = opts.dark;
  let visible = true;
  let paused = false;
  let disposed = false;
  const pointer = new Vector2(0, 0);
  const pointerT = new Vector2(0, 0);
  const ndc = new Vector2(2, 2);
  let ndcDirty = false;
  const raycaster = new Raycaster();

  function applyTheme(): void {
    ambient.intensity = dark ? 0.9 : 1.15;
    key.intensity = dark ? 1.5 : 1.9;
    rimA.intensity = dark ? 34 : 22;
    rimB.intensity = dark ? 26 : 16;
  }
  applyTheme();

  function resize(): void {
    width = Math.max(1, host.clientWidth);
    height = Math.max(1, host.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // keep the whole fan in frame on narrow stages
    const halfH = Math.tan(MathUtils.degToRad(camera.fov / 2));
    const needZ = 2.75 / (halfH * camera.aspect);
    const needZh = 1.75 / halfH;
    camera.position.set(0, 0, Math.max(7, needZ, needZh));
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  // pointer: parallax follows the whole window, hover and click only the canvas
  const onWindowPointer = (e: PointerEvent): void => {
    pointerT.set((e.clientX / window.innerWidth - 0.5) * 2, (e.clientY / window.innerHeight - 0.5) * 2);
  };
  const onCanvasPointer = (e: PointerEvent): void => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
    ndcDirty = true;
  };
  const onCanvasLeave = (): void => {
    ndc.set(2, 2);
    ndcDirty = true;
  };
  let downX = 0;
  let downY = 0;
  const onDown = (e: PointerEvent): void => {
    downX = e.clientX;
    downY = e.clientY;
    onCanvasPointer(e);
    pick();
  };
  const onUp = (e: PointerEvent): void => {
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
    if (hoverKey) opts.onSelect(hoverKey);
  };
  window.addEventListener('pointermove', onWindowPointer, { passive: true });
  canvas.addEventListener('pointermove', onCanvasPointer, { passive: true });
  canvas.addEventListener('pointerleave', onCanvasLeave);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);

  function pick(): void {
    ndcDirty = false;
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(sheets.map((s) => s.mesh), false)[0];
    const next = hit ? (sheets.find((s) => s.mesh === hit.object)?.key ?? null) : null;
    if (next !== hoverKey) {
      hoverKey = next;
      canvas.style.cursor = next ? 'pointer' : '';
      opts.onHover(next);
    }
  }

  const onContextLost = (e: Event): void => {
    e.preventDefault();
    opts.onLost();
  };
  canvas.addEventListener('webglcontextlost', onContextLost);

  // frame loop with an adaptive quality guard
  let raf = 0;
  let last = 0;
  let elapsed = 0;
  let sampleFrames = 0;
  let sampleTime = 0;
  let warm = 0;
  let downgraded = false;

  function update(dt: number): void {
    elapsed += dt;
    const k = 1 - Math.exp(-dt * 5);
    pointer.lerp(pointerT, k * 0.6);
    dragT += (dragTarget - dragT) * k;
    progressT += (progress - progressT) * k;
    const p = progressT;

    stage.rotation.y += (pointer.x * 0.2 - stage.rotation.y) * k;
    stage.rotation.x += (-pointer.y * 0.1 + p * 0.5 - stage.rotation.x) * k;
    stage.position.y = p * 1.5;

    const activeFocus = focusKey ?? hoverKey;
    const spread = 1 + p * 0.55;
    for (const s of sheets) {
      s.focusT += ((activeFocus === s.key ? 1 : 0) - s.focusT) * k;
      const f = s.focusT;
      const bob = Math.sin(elapsed * 0.8 + s.phase) * 0.05;
      s.mesh.position.set(
        s.x * spread + pointer.x * s.depth * 0.16 - dragT * s.x * 0.12,
        s.y + bob + p * s.lift * 0.5 - pointer.y * s.depth * 0.06 - dragT * 0.14,
        s.z + f * 0.75 + dragT * 0.3,
      );
      s.mesh.rotation.set(Math.sin(elapsed * 0.6 + s.phase) * 0.015, s.ry * (1 - f * 0.75) + pointer.x * 0.05, s.rz * (1 - f * 0.6));
      s.mesh.scale.setScalar(1 + f * 0.05 + dragT * 0.03);
      const lift = f * 0.1 + dragT * 0.06;
      for (const m of s.mats) m.emissive.setScalar(lift);
    }

    rimA.position.set(-2.8 + pointer.x * 2.2, 2.4 - pointer.y * 1.6, 3.4);
    rimB.position.set(3 - pointer.x * 1.6, -2.2 + pointer.y * 1.2, 3.2);
    canvas.style.opacity = String(1 - Math.min(1, p) * 0.85);
  }

  function frame(now: number): void {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    const rawMs = now - last;
    last = now;
    if (ndcDirty) pick();
    update(dt);
    renderer.render(scene, camera);

    // adaptive quality: skip the first frames (shader compile), then watch the average frame time
    if (warm < 20) {
      warm++;
      return;
    }
    if (opts.forceFull || rawMs > 250) return; // a long gap is a hidden tab, not a slow GPU
    sampleFrames++;
    sampleTime += rawMs;
    if (sampleFrames >= 70) {
      const avg = sampleTime / sampleFrames;
      sampleFrames = 0;
      sampleTime = 0;
      if (avg > 36) {
        if (!downgraded && dpr > 1) {
          downgraded = true;
          dpr = 1;
          renderer.setPixelRatio(1);
          resize();
        } else {
          opts.onSlow();
        }
      }
    }
  }

  function start(): void {
    if (disposed || raf || paused || !visible) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop(): void {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }
  const onVisibility = (): void => (document.hidden ? stop() : start());
  document.addEventListener('visibilitychange', onVisibility);
  // draw one frame immediately so the canvas is never blank
  update(0.016);
  renderer.render(scene, camera);
  start();

  return {
    setDragging(on) {
      dragTarget = on ? 1 : 0;
    },
    setFocus(k) {
      focusKey = k;
    },
    setProgress(p) {
      progress = MathUtils.clamp(p, 0, 1);
    },
    setVisible(on) {
      visible = on;
      if (on) start();
      else stop();
    },
    setPaused(on) {
      paused = on;
      if (on) stop();
      else start();
    },
    setDark(on) {
      dark = on;
      applyTheme();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      ro.disconnect();
      window.removeEventListener('pointermove', onWindowPointer);
      canvas.removeEventListener('pointermove', onCanvasPointer);
      canvas.removeEventListener('pointerleave', onCanvasLeave);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      document.removeEventListener('visibilitychange', onVisibility);
      for (const d of disposables) d.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
