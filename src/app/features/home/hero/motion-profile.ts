/**
 * Decides how much motion a visitor gets. The 3D scene and the GSAP effects are an enhancement: when the
 * device is weak, the person asked for less motion, or WebGL is missing, the page keeps a CSS-only hero
 * that carries the same content.
 */
export interface MotionEnvironment {
  reducedMotion: boolean;
  saveData: boolean;
  /** navigator.hardwareConcurrency, when the browser reports it. */
  cores?: number;
  /** navigator.deviceMemory in GB, when the browser reports it. */
  memoryGb?: number;
  webgl: boolean;
  /** The visitor switched the animation off (localStorage fs-motion=off). */
  userOff?: boolean;
}

export type MotionTier = 'full' | 'static';

export interface MotionProfile {
  tier: MotionTier;
  /** Why the page is static, or "ok". Shown in a data attribute to make support and tests easy. */
  reason: 'ok' | 'user-off' | 'reduced-motion' | 'save-data' | 'low-power' | 'no-webgl' | 'server';
}

export function decideMotionProfile(env: MotionEnvironment): MotionProfile {
  if (env.userOff) return { tier: 'static', reason: 'user-off' };
  if (env.reducedMotion) return { tier: 'static', reason: 'reduced-motion' };
  if (env.saveData) return { tier: 'static', reason: 'save-data' };
  if ((env.cores !== undefined && env.cores <= 2) || (env.memoryGb !== undefined && env.memoryGb <= 2)) {
    return { tier: 'static', reason: 'low-power' };
  }
  if (!env.webgl) return { tier: 'static', reason: 'no-webgl' };
  return { tier: 'full', reason: 'ok' };
}

export const SERVER_PROFILE: MotionProfile = { tier: 'static', reason: 'server' };

/** True when the browser can create a WebGL context. The probe canvas is released straight away. */
export function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

export function readMotionEnvironment(): MotionEnvironment {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return {
    reducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
    saveData: nav.connection?.saveData === true,
    cores: nav.hardwareConcurrency,
    memoryGb: nav.deviceMemory,
    webgl: hasWebGL(),
    userOff: safeStorage('fs-motion') === 'off',
  };
}

/** localStorage can throw (private mode, blocked cookies); the preference is optional, so fail quietly. */
export function safeStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
