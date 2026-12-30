import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

/**
 * GSAP effects for the home page. Loaded with a dynamic import after hydration, so none of it is in the
 * main bundle. Everything is created inside gsap.matchMedia(), which removes every tween, ScrollTrigger and
 * (through the returned cleanups) every listener when the visitor turns on "reduce motion" or the page is
 * destroyed.
 *
 * Markup contract (data attributes on the page):
 *   [data-hero]       the hero section: pointer spotlight and the scroll scrub
 *   [data-reveal]     fades and lifts into view once, in staggered batches
 *   [data-tilt]       a card that leans a few degrees toward the pointer
 *   [data-magnetic]   a button that drifts toward the pointer
 */
export interface HomeMotionOptions {
  /** Receives 0..1 while the hero scrolls out of view; drives the 3D scene. */
  onHeroProgress: (progress: number) => void;
}

export function initHomeMotion(root: HTMLElement, opts: HomeMotionOptions): () => void {
  gsap.registerPlugin(ScrollTrigger);
  const mm = gsap.matchMedia();

  mm.add(
    { motion: '(prefers-reduced-motion: no-preference)', fine: '(hover: hover) and (pointer: fine)' },
    (context) => {
      const cond = context.conditions as { motion: boolean; fine: boolean };
      const cleanups: Array<() => void> = [];
      const hero = root.querySelector<HTMLElement>('[data-hero]');

      // ── scroll reveal: only things below the fold are hidden, so nothing visible ever blinks ──
      const items = Array.from(root.querySelectorAll<HTMLElement>('[data-reveal]'));
      const below = items.filter((el) => el.getBoundingClientRect().top > window.innerHeight * 0.92);
      if (below.length) {
        // opacity only (never visibility): the text stays in the accessibility tree and in find-in-page until it is revealed
        gsap.set(below, { opacity: 0, y: 34 });
        ScrollTrigger.batch(below, {
          start: 'top bottom-=24',
          once: true,
          onEnter: (batch) =>
            gsap.to(batch, { opacity: 1, y: 0, duration: 0.75, ease: 'power3.out', stagger: 0.09, overwrite: true, clearProps: 'transform' }),
        });
      }

      // ── hero: tell the 3D scene how far the hero has scrolled away ──
      if (hero) {
        ScrollTrigger.create({
          trigger: hero,
          start: 'top top',
          end: 'bottom top',
          onUpdate: (self) => opts.onHeroProgress(self.progress),
          onLeave: () => opts.onHeroProgress(1),
          onEnterBack: () => opts.onHeroProgress(0.99),
        });
        cleanups.push(() => opts.onHeroProgress(0));
      }

      if (cond.fine) {
        // ── pointer spotlight in the hero background ──
        if (hero) {
          const pos = { x: 72, y: 28 };
          const apply = (): void => {
            hero.style.setProperty('--mx', pos.x + '%');
            hero.style.setProperty('--my', pos.y + '%');
          };
          apply();
          const qx = gsap.quickTo(pos, 'x', { duration: 0.9, ease: 'power3.out', onUpdate: apply });
          const qy = gsap.quickTo(pos, 'y', { duration: 0.9, ease: 'power3.out', onUpdate: apply });
          const onMove = (e: PointerEvent): void => {
            const r = hero.getBoundingClientRect();
            qx(clamp(((e.clientX - r.left) / r.width) * 100, 0, 100));
            qy(clamp(((e.clientY - r.top) / r.height) * 100, 0, 100));
          };
          hero.addEventListener('pointermove', onMove, { passive: true });
          cleanups.push(() => hero.removeEventListener('pointermove', onMove));
        }

        // ── magnetic buttons ──
        for (const el of root.querySelectorAll<HTMLElement>('[data-magnetic]')) {
          const xTo = gsap.quickTo(el, 'x', { duration: 0.5, ease: 'power3.out' });
          const yTo = gsap.quickTo(el, 'y', { duration: 0.5, ease: 'power3.out' });
          const onMove = (e: PointerEvent): void => {
            const r = el.getBoundingClientRect();
            xTo(clamp((e.clientX - (r.left + r.width / 2)) * 0.28, -10, 10));
            yTo(clamp((e.clientY - (r.top + r.height / 2)) * 0.34, -8, 8));
          };
          const reset = (): void => {
            xTo(0);
            yTo(0);
          };
          el.addEventListener('pointermove', onMove, { passive: true });
          el.addEventListener('pointerleave', reset);
          el.addEventListener('blur', reset);
          cleanups.push(() => {
            el.removeEventListener('pointermove', onMove);
            el.removeEventListener('pointerleave', reset);
            el.removeEventListener('blur', reset);
            gsap.set(el, { clearProps: 'x,y' });
          });
        }

        // ── card tilt ──
        for (const el of root.querySelectorAll<HTMLElement>('[data-tilt]')) {
          gsap.set(el, { transformPerspective: 900 });
          const rx = gsap.quickTo(el, 'rotationX', { duration: 0.45, ease: 'power3.out' });
          const ry = gsap.quickTo(el, 'rotationY', { duration: 0.45, ease: 'power3.out' });
          const onMove = (e: PointerEvent): void => {
            const r = el.getBoundingClientRect();
            const px = (e.clientX - r.left) / r.width - 0.5;
            const py = (e.clientY - r.top) / r.height - 0.5;
            ry(px * 5);
            rx(-py * 4);
            el.style.setProperty('--gx', (px + 0.5) * 100 + '%');
            el.style.setProperty('--gy', (py + 0.5) * 100 + '%');
          };
          const reset = (): void => {
            rx(0);
            ry(0);
          };
          el.addEventListener('pointermove', onMove, { passive: true });
          el.addEventListener('pointerleave', reset);
          cleanups.push(() => {
            el.removeEventListener('pointermove', onMove);
            el.removeEventListener('pointerleave', reset);
            gsap.set(el, { clearProps: 'transform,transformPerspective' });
          });
        }
      }

      // fonts and images can move things after the first layout
      const refresh = (): void => ScrollTrigger.refresh();
      window.addEventListener('load', refresh, { once: true });
      void document.fonts?.ready.then(refresh);
      cleanups.push(() => window.removeEventListener('load', refresh));

      return () => cleanups.forEach((fn) => fn());
    },
  );

  return () => mm.revert();
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
