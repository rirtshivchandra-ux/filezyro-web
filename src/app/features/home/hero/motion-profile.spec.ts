import { describe, expect, it } from 'vitest';
import { decideMotionProfile, type MotionEnvironment } from './motion-profile';

const capable: MotionEnvironment = { reducedMotion: false, saveData: false, cores: 8, memoryGb: 8, webgl: true };

describe('decideMotionProfile', () => {
  it('gives the full experience to a capable device', () => {
    expect(decideMotionProfile(capable)).toEqual({ tier: 'full', reason: 'ok' });
  });

  it('honours the visitor switching animation off', () => {
    expect(decideMotionProfile({ ...capable, userOff: true })).toEqual({ tier: 'static', reason: 'user-off' });
  });

  it('respects prefers-reduced-motion above everything else', () => {
    expect(decideMotionProfile({ ...capable, reducedMotion: true })).toEqual({ tier: 'static', reason: 'reduced-motion' });
  });

  it('stays static on data saver', () => {
    expect(decideMotionProfile({ ...capable, saveData: true }).reason).toBe('save-data');
  });

  it('stays static on low-powered devices', () => {
    expect(decideMotionProfile({ ...capable, cores: 2 }).reason).toBe('low-power');
    expect(decideMotionProfile({ ...capable, memoryGb: 1 }).reason).toBe('low-power');
  });

  it('does not penalise browsers that hide core count and memory', () => {
    expect(decideMotionProfile({ ...capable, cores: undefined, memoryGb: undefined }).tier).toBe('full');
  });

  it('falls back without WebGL', () => {
    expect(decideMotionProfile({ ...capable, webgl: false })).toEqual({ tier: 'static', reason: 'no-webgl' });
  });
});
