/**
 * Draws a photographic-style head-and-shoulders portrait on a canvas, for the background remover's sample
 * button. Everything is generated here from a seed: no photo of a real person is downloaded or embedded, and the
 * image says on its face that it is a generated sample. The look (soft window light, blurred room behind,
 * skin shading, hair texture, grain) is there so the AI model has a realistic subject to separate.
 */

type Rgb = readonly [number, number, number];

const SKIN: readonly Rgb[] = [
  [226, 180, 150],
  [201, 145, 108],
  [168, 112, 80],
  [122, 82, 58],
];
const HAIR: readonly Rgb[] = [
  [28, 22, 20],
  [64, 42, 30],
  [16, 14, 14],
  [98, 66, 40],
];
const IRIS: readonly Rgb[] = [
  [74, 48, 30],
  [52, 36, 24],
  [86, 96, 70],
  [40, 30, 24],
];
const SHIRT: readonly Rgb[] = [
  [48, 74, 120],
  [160, 60, 60],
  [60, 110, 90],
  [230, 230, 225],
  [70, 70, 78],
];
const WALL: ReadonlyArray<readonly [Rgb, Rgb]> = [
  [
    [196, 184, 166],
    [120, 108, 96],
  ],
  [
    [170, 182, 190],
    [86, 98, 110],
  ],
  [
    [200, 190, 176],
    [140, 122, 100],
  ],
];

function rng(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const css = (c: Rgb, a = 1): string => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const shade = (c: Rgb, f: number): Rgb => [Math.min(255, Math.round(c[0] * f)), Math.min(255, Math.round(c[1] * f)), Math.min(255, Math.round(c[2] * f))];

export function drawPortrait(ctx: CanvasRenderingContext2D, width: number, height: number, seed: number): void {
  const rand = rng(seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rand() * list.length) % list.length];
  const u = width / 900;
  const cx = width / 2 + (rand() - 0.5) * 40 * u;
  const skin = pick(SKIN);
  const hair = pick(HAIR);
  const iris = pick(IRIS);
  const shirt = pick(SHIRT);
  const [wallLight, wallDark] = pick(WALL);
  const longHair = seed % 2 === 0;
  const canBlur = 'filter' in ctx;

  ctx.save();
  ctx.scale(u, u);
  const W = 900;
  const H = height / u;
  const X = cx / u;

  // --- Room behind, out of focus ---
  const wall = ctx.createLinearGradient(0, 0, W, H);
  wall.addColorStop(0, css(wallLight));
  wall.addColorStop(1, css(wallDark));
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, W, H);
  if (canBlur) ctx.filter = 'blur(28px)';
  ctx.fillStyle = 'rgba(255,250,235,0.75)'; // window light
  ctx.fillRect(-40, 60, 260, 520);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(40, 90, 14, 470);
  for (let i = 0; i < 5; i++) {
    // shelf and books
    ctx.fillStyle = css(shade(wallDark, 0.55 + rand() * 0.5), 0.8);
    ctx.fillRect(660 + i * 46, 180 + (i % 2) * 20, 38, 150 - (i % 3) * 20);
  }
  ctx.fillStyle = css(shade(wallDark, 0.5), 0.9);
  ctx.fillRect(630, 330, 300, 22);
  for (let i = 0; i < 7; i++) {
    // plant
    ctx.fillStyle = `rgba(${50 + rand() * 30},${100 + rand() * 50},${50 + rand() * 30},0.85)`;
    ctx.beginPath();
    ctx.ellipse(120 + rand() * 90, 700 + rand() * 120, 50 + rand() * 30, 80 + rand() * 40, rand() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.filter = 'none';

  const headY = 450;
  const headRx = 160;
  const headRy = 205;

  // --- Hair behind the head ---
  ctx.fillStyle = css(hair);
  ctx.beginPath();
  if (longHair) {
    ctx.moveTo(X - 200, 800);
    ctx.bezierCurveTo(X - 250, 540, X - 230, 215, X, 200);
    ctx.bezierCurveTo(X + 230, 215, X + 250, 540, X + 200, 800);
    ctx.closePath();
  } else {
    ctx.ellipse(X, headY - 40, headRx + 26, headRy + 10, 0, Math.PI, 0);
    ctx.lineTo(X + headRx + 18, headY + 40);
    ctx.lineTo(X - headRx - 18, headY + 40);
    ctx.closePath();
  }
  ctx.fill();

  // --- Shoulders and shirt ---
  const torso = new Path2D();
  torso.moveTo(X - 430, H + 10);
  torso.bezierCurveTo(X - 425, 900, X - 340, 830, X - 160, 790);
  torso.lineTo(X - 72, 735);
  torso.lineTo(X + 72, 735);
  torso.lineTo(X + 160, 790);
  torso.bezierCurveTo(X + 340, 830, X + 425, 900, X + 430, H + 10);
  torso.closePath();
  const cloth = ctx.createLinearGradient(X - 400, 700, X + 400, H);
  cloth.addColorStop(0, css(shade(shirt, 1.18)));
  cloth.addColorStop(0.55, css(shirt));
  cloth.addColorStop(1, css(shade(shirt, 0.6)));
  ctx.fillStyle = cloth;
  ctx.fill(torso);
  ctx.save();
  ctx.clip(torso);
  ctx.strokeStyle = css(shade(shirt, 0.75), 0.22); // folds
  ctx.lineWidth = 9;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    const fx = X - 300 + i * 120 + rand() * 30;
    ctx.moveTo(fx, H);
    ctx.quadraticCurveTo(fx + 30, 960, fx + (rand() - 0.5) * 80, 880);
    ctx.stroke();
  }
  ctx.restore();

  // --- Neck ---
  const neck = ctx.createLinearGradient(X - 70, 0, X + 70, 0);
  neck.addColorStop(0, css(shade(skin, 0.98)));
  neck.addColorStop(1, css(shade(skin, 0.72)));
  ctx.fillStyle = neck;
  ctx.beginPath();
  ctx.moveTo(X - 66, 590);
  ctx.lineTo(X - 74, 740);
  ctx.quadraticCurveTo(X, 800, X + 74, 740);
  ctx.lineTo(X + 66, 590);
  ctx.closePath();
  ctx.fill();
  const chinShadow = ctx.createLinearGradient(0, 620, 0, 700);
  chinShadow.addColorStop(0, 'rgba(40,20,10,0.35)');
  chinShadow.addColorStop(1, 'rgba(40,20,10,0)');
  ctx.fillStyle = chinShadow;
  ctx.fillRect(X - 74, 620, 148, 80);

  // Collar
  ctx.fillStyle = css(shade(shirt, 1.1));
  ctx.beginPath();
  ctx.moveTo(X - 82, 735);
  ctx.lineTo(X, 830);
  ctx.lineTo(X - 20, 860);
  ctx.lineTo(X - 124, 775);
  ctx.closePath();
  ctx.moveTo(X + 82, 735);
  ctx.lineTo(X, 830);
  ctx.lineTo(X + 20, 860);
  ctx.lineTo(X + 124, 775);
  ctx.closePath();
  ctx.fill();

  // --- Ears ---
  for (const side of [-1, 1]) {
    ctx.fillStyle = css(shade(skin, side < 0 ? 0.92 : 0.78));
    ctx.beginPath();
    ctx.ellipse(X + side * (headRx - 4), headY + 10, 24, 44, side * 0.15, 0, Math.PI * 2);
    ctx.fill();
  }

  // --- Face, lit from the window on the left ---
  const face = new Path2D();
  face.moveTo(X, headY - headRy);
  face.bezierCurveTo(X + headRx * 1.02, headY - headRy, X + headRx * 1.05, headY + 40, X + headRx * 0.82, headY + 110);
  face.bezierCurveTo(X + headRx * 0.55, headY + headRy, X + 30, headY + headRy + 4, X, headY + headRy + 4);
  face.bezierCurveTo(X - 30, headY + headRy + 4, X - headRx * 0.55, headY + headRy, X - headRx * 0.82, headY + 110);
  face.bezierCurveTo(X - headRx * 1.05, headY + 40, X - headRx * 1.02, headY - headRy, X, headY - headRy);
  const faceFill = ctx.createRadialGradient(X - 50, headY - 40, 20, X, headY, headRy * 1.15);
  faceFill.addColorStop(0, css(shade(skin, 1.08)));
  faceFill.addColorStop(0.6, css(skin));
  faceFill.addColorStop(1, css(shade(skin, 0.74)));
  ctx.fillStyle = faceFill;
  ctx.fill(face);
  ctx.save();
  ctx.clip(face);
  const sideShade = ctx.createLinearGradient(X - headRx, 0, X + headRx, 0);
  sideShade.addColorStop(0, 'rgba(0,0,0,0)');
  sideShade.addColorStop(0.6, 'rgba(0,0,0,0)');
  sideShade.addColorStop(1, 'rgba(40,20,10,0.28)');
  ctx.fillStyle = sideShade;
  ctx.fillRect(X - headRx, headY - headRy, headRx * 2, headRy * 2 + 10);
  for (const side of [-1, 1]) {
    // cheeks
    const cheek = ctx.createRadialGradient(X + side * 78, headY + 70, 4, X + side * 78, headY + 70, 50);
    cheek.addColorStop(0, 'rgba(220,110,100,0.16)');
    cheek.addColorStop(1, 'rgba(220,110,100,0)');
    ctx.fillStyle = cheek;
    ctx.fillRect(X + side * 78 - 50, headY + 20, 100, 100);
  }
  ctx.restore();

  // --- Eyes ---
  const eyeY = headY - 6;
  for (const side of [-1, 1]) {
    const ex = X + side * 60;
    ctx.fillStyle = css(shade(skin, 0.8), 0.6); // socket shadow
    ctx.beginPath();
    ctx.ellipse(ex, eyeY - 6, 40, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    const eye = new Path2D();
    eye.moveTo(ex - 30, eyeY);
    eye.quadraticCurveTo(ex, eyeY - 20, ex + 30, eyeY);
    eye.quadraticCurveTo(ex, eyeY + 14, ex - 30, eyeY);
    ctx.fillStyle = '#efe9e3';
    ctx.fill(eye);
    ctx.save();
    ctx.clip(eye);
    const ir = ctx.createRadialGradient(ex, eyeY - 2, 2, ex, eyeY - 2, 13);
    ir.addColorStop(0, css(shade(iris, 1.4)));
    ir.addColorStop(1, css(shade(iris, 0.7)));
    ctx.fillStyle = ir;
    ctx.beginPath();
    ctx.arc(ex, eyeY - 2, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0c0a09';
    ctx.beginPath();
    ctx.arc(ex, eyeY - 2, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(ex - 4, eyeY - 6, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.18)'; // lid shadow on the eyeball
    ctx.fillRect(ex - 32, eyeY - 20, 64, 8);
    ctx.restore();
    ctx.strokeStyle = 'rgba(25,15,10,0.85)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - 31, eyeY + 1);
    ctx.quadraticCurveTo(ex, eyeY - 21, ex + 31, eyeY - 1);
    ctx.stroke();
    ctx.strokeStyle = css(shade(skin, 0.7), 0.7); // crease
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ex - 26, eyeY - 12);
    ctx.quadraticCurveTo(ex, eyeY - 30, ex + 28, eyeY - 12);
    ctx.stroke();
    // brow
    ctx.strokeStyle = css(shade(hair, 1.2), 0.88);
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(ex - side * 36, eyeY - 38);
    ctx.quadraticCurveTo(ex + side * 4, eyeY - 54, ex + side * 40, eyeY - 40);
    ctx.stroke();
  }

  // --- Nose ---
  const noseShade = ctx.createRadialGradient(X + 16, eyeY + 60, 2, X + 16, eyeY + 60, 34);
  noseShade.addColorStop(0, 'rgba(60,30,15,0.2)');
  noseShade.addColorStop(1, 'rgba(60,30,15,0)');
  ctx.fillStyle = noseShade;
  ctx.beginPath();
  ctx.ellipse(X + 16, eyeY + 60, 18, 40, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(50,25,15,0.4)';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(X + side * 14, eyeY + 92, 7, 4, side * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.ellipse(X - 4, eyeY + 78, 9, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // --- Mouth ---
  const my = headY + 118;
  const lipTone = shade([Math.min(255, skin[0] + 20), Math.round(skin[1] * 0.72), Math.round(skin[2] * 0.72)], 0.85);
  ctx.fillStyle = css(shade(lipTone, 0.85));
  ctx.beginPath();
  ctx.moveTo(X - 42, my);
  ctx.quadraticCurveTo(X - 16, my - 14, X, my - 8);
  ctx.quadraticCurveTo(X + 16, my - 14, X + 42, my);
  ctx.quadraticCurveTo(X, my + 4, X - 42, my);
  ctx.fill();
  ctx.fillStyle = css(lipTone);
  ctx.beginPath();
  ctx.moveTo(X - 40, my + 1);
  ctx.quadraticCurveTo(X, my + 30, X + 40, my + 1);
  ctx.quadraticCurveTo(X, my + 6, X - 40, my + 1);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.beginPath();
  ctx.ellipse(X - 6, my + 13, 14, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(70,30,25,0.7)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(X - 42, my);
  ctx.quadraticCurveTo(X, my + 6, X + 42, my);
  ctx.stroke();

  // --- Hair in front: fringe and texture ---
  const fringe = new Path2D();
  fringe.moveTo(X - headRx - 14, headY + (longHair ? 120 : 10));
  fringe.bezierCurveTo(X - headRx - 40, headY - 230, X - 90, headY - headRy - 70, X + 10, headY - headRy - 40);
  fringe.bezierCurveTo(X + 140, headY - headRy - 50, X + headRx + 44, headY - 180, X + headRx + 14, headY + (longHair ? 120 : 10));
  fringe.bezierCurveTo(X + headRx - 4, headY - 60, X + headRx - 30, headY - 150, X + 40, headY - 160);
  fringe.bezierCurveTo(X - 40, headY - 150, X - headRx + 6, headY - 60, X - headRx - 14, headY + (longHair ? 120 : 10));
  const hairFill = ctx.createLinearGradient(X - headRx, headY - headRy, X + headRx, headY);
  hairFill.addColorStop(0, css(shade(hair, 1.5)));
  hairFill.addColorStop(0.5, css(hair));
  hairFill.addColorStop(1, css(shade(hair, 0.8)));
  ctx.fillStyle = hairFill;
  ctx.fill(fringe);
  ctx.save();
  ctx.clip(fringe);
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 260; i++) {
    ctx.strokeStyle = rand() > 0.5 ? css(shade(hair, 1.9), 0.22) : css(shade(hair, 0.5), 0.3);
    const sx = X - headRx - 20 + rand() * (headRx * 2 + 40);
    ctx.beginPath();
    ctx.moveTo(sx, headY - headRy - 30);
    ctx.quadraticCurveTo(sx + (rand() - 0.5) * 80, headY - 120, sx + (sx < X ? -1 : 1) * (20 + rand() * 50), headY + 120);
    ctx.stroke();
  }
  ctx.restore();

  ctx.restore();

  // --- Camera: slight softness, vignette, sensor grain ---
  if (canBlur) {
    const copy = document.createElement('canvas');
    copy.width = width;
    copy.height = height;
    copy.getContext('2d')?.drawImage(ctx.canvas, 0, 0);
    ctx.filter = 'blur(0.6px)';
    ctx.drawImage(copy, 0, 0);
    ctx.filter = 'none';
  }
  const vignette = ctx.createRadialGradient(width / 2, height * 0.45, width * 0.35, width / 2, height / 2, width * 0.85);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
  const img = ctx.getImageData(0, 0, width, height);
  for (let p = 0; p < img.data.length; p += 4) {
    const n = (rand() - 0.5) * 14;
    img.data[p] += n;
    img.data[p + 1] += n;
    img.data[p + 2] += n;
  }
  ctx.putImageData(img, 0, 0);

  // Says what it is, in the corner (background area, so the cut-out usually removes it).
  ctx.font = `600 ${Math.round(17 * u)}px system-ui, sans-serif`;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(0, 0, Math.round(560 * u), Math.round(36 * u));
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';
  ctx.fillText('Generated sample portrait - not a real person', Math.round(14 * u), Math.round(18 * u));
}
