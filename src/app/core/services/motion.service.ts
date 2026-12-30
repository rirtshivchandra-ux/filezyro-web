import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  SERVER_PROFILE,
  decideMotionProfile,
  readMotionEnvironment,
  type MotionProfile,
} from '../../features/home/hero/motion-profile';

/** One answer, per page load, to "should this visitor get the 3D and GSAP motion?". */
@Injectable({ providedIn: 'root' })
export class MotionService {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private cached: MotionProfile | null = null;

  get profile(): MotionProfile {
    if (!this.browser) return SERVER_PROFILE;
    return (this.cached ??= decideMotionProfile(readMotionEnvironment()));
  }
}
