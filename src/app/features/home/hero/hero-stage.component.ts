import {
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MotionService } from '../../../core/services/motion.service';
import { ThemeService } from '../../../core/services/theme.service';
import type { HeroSceneController, SheetKey } from './hero-scene';
import { safeStorage } from './motion-profile';

type StageMode = 'static' | 'loading' | 'webgl';

/**
 * The hero's visual. It always renders three CSS paper sheets, so the prerendered page, crawlers, slow
 * devices and people who prefer less motion see the same picture. In the browser, on capable devices, a
 * Three.js scene is loaded on top of them and the CSS sheets fade out once its first frame is drawn.
 */
@Component({
  selector: 'app-hero-stage',
  standalone: true,
  template: `
    <div #host class="hero-stage" [attr.data-motion]="mode()" [attr.data-reason]="reason()">
      <div class="hero-stage-glow" aria-hidden="true"></div>
      <div class="hero-fan" aria-hidden="true" [class.hero-fan--hidden]="mode() === 'webgl'">
        <div class="hs hs--pdf" [class.is-focus]="focused() === 'pdf'">
          <span class="hs-tag hs-tag--red">PDF</span>
          <i class="hs-bar hs-bar--title"></i><i class="hs-bar hs-bar--sub"></i>
          <i class="hs-bar"></i><i class="hs-bar"></i><i class="hs-bar hs-bar--hl"></i><i class="hs-bar"></i><i class="hs-bar hs-bar--short"></i>
          <span class="hs-foot">Page 1 of 2</span>
        </div>
        <div class="hs hs--excel" [class.is-focus]="focused() === 'excel'">
          <span class="hs-head"><b>XLSX</b><b class="hs-mono">{{ '{ }' }}</b></span>
          <span class="hs-grid"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>
          <span class="hs-bars"><i style="height: 38%"></i><i style="height: 60%"></i><i style="height: 48%"></i><i style="height: 84%"></i></span>
        </div>
        <div class="hs hs--image" [class.is-focus]="focused() === 'image'">
          <span class="hs-photo"><i class="hs-sun"></i><i class="hs-hill"></i></span>
          <span class="hs-pill">JPG · 48 KB</span>
          <i class="hs-bar hs-bar--short"></i>
        </div>
      </div>
      @if (mode() === 'webgl') {
        <button type="button" class="hero-pause" [attr.aria-pressed]="paused()" (click)="togglePause()">
          {{ paused() ? 'Play animation' : 'Pause animation' }}
        </button>
      }
    </div>
  `,
})
export class HeroStageComponent implements OnDestroy {
  private readonly motion = inject(MotionService);
  private readonly theme = inject(ThemeService);
  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');

  /** True while the visitor drags a file over the hero; the sheets lean toward the drop box. */
  readonly dragging = input(false);
  readonly sheetSelect = output<SheetKey>();
  readonly sheetHover = output<SheetKey | null>();

  readonly mode = signal<StageMode>('static');
  /** Same value on the server and during hydration; the real reason is set after the first render. */
  readonly reason = signal<string>('server');
  readonly paused = signal(false);
  readonly focused = signal<SheetKey | null>(null);
  private readonly ctrl = signal<HeroSceneController | null>(null);
  private io: IntersectionObserver | null = null;
  private motionQuery: MediaQueryList | null = null;
  private destroyed = false;
  private readonly onMotionChange = (e: MediaQueryListEvent): void => {
    if (e.matches) this.fallback('reduced-motion');
  };

  constructor() {
    afterNextRender(() => this.init());
    effect(() => this.ctrl()?.setDragging(this.dragging()));
    effect(() => this.ctrl()?.setDark(this.theme.theme() === 'dark'));
  }

  /** Called by the page: hovering a headline word brings the matching sheet forward. */
  focusSheet(key: SheetKey | null): void {
    this.focused.set(key);
    this.ctrl()?.setFocus(key);
  }

  /** Called by the page's ScrollTrigger as the hero scrolls out of view. */
  setProgress(p: number): void {
    this.ctrl()?.setProgress(p);
  }

  togglePause(): void {
    const next = !this.paused();
    this.paused.set(next);
    this.ctrl()?.setPaused(next);
    try {
      localStorage.setItem('fs-hero-paused', next ? '1' : '0');
    } catch {
      /* the choice just is not remembered */
    }
  }

  private init(): void {
    const profile = this.motion.profile;
    this.reason.set(profile.reason);
    if (profile.tier !== 'full') return;
    this.paused.set(safeStorage('fs-hero-paused') === '1');
    this.mode.set('loading');
    const run = (): void => void this.load();
    if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 1200 });
    else setTimeout(run, 250);
    this.motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;
    this.motionQuery?.addEventListener('change', this.onMotionChange);
  }

  private async load(): Promise<void> {
    if (this.destroyed) return;
    try {
      const { createHeroScene } = await import('./hero-scene');
      if (this.destroyed) return;
      const ctrl = createHeroScene(this.host().nativeElement, {
        dark: this.theme.theme() === 'dark',
        forceFull: safeStorage('fs-motion') === 'full',
        onHover: (k) => {
          this.focused.set(k);
          this.sheetHover.emit(k);
        },
        onSelect: (k) => this.sheetSelect.emit(k),
        onSlow: () => this.fallback('low-power'),
        onLost: () => this.fallback('no-webgl'),
      });
      this.ctrl.set(ctrl);
      if (this.paused()) ctrl.setPaused(true);
      this.io = new IntersectionObserver((entries) => ctrl.setVisible(entries.some((e) => e.isIntersecting)), { threshold: 0.02 });
      this.io.observe(this.host().nativeElement);
      // the first frame is already drawn; let the CSS sheets fade out behind it
      requestAnimationFrame(() => {
        if (!this.destroyed && this.ctrl()) this.mode.set('webgl');
      });
    } catch {
      this.fallback('no-webgl');
    }
  }

  private fallback(reason: 'reduced-motion' | 'low-power' | 'no-webgl'): void {
    this.teardown();
    this.mode.set('static');
    this.reason.set(reason);
  }

  private teardown(): void {
    this.io?.disconnect();
    this.io = null;
    this.ctrl()?.dispose();
    this.ctrl.set(null);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.motionQuery?.removeEventListener('change', this.onMotionChange);
    this.teardown();
  }
}
