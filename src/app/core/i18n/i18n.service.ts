import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { EN, type TranslationKey } from './en';

export type Lang = 'en' | 'hi';

const STORAGE_KEY = 'filezyro-lang';
type Dictionary = Record<TranslationKey, string>;
const LOCALES: Record<Lang, { bcp47: string; og: string }> = {
  en: { bcp47: 'en-IN', og: 'en_US' },
  hi: { bcp47: 'hi-IN', og: 'hi_IN' },
};

export type TranslateParams = Record<string, string | number>;

/**
 * Interface language. English is the default and is what the static pages are prerendered in, so a
 * visitor's saved choice is applied only after the first browser render (see `restore`), which keeps
 * hydration identical to the server HTML. Page guides, tool names and descriptions stay in English.
 */
@Injectable({ providedIn: 'root' })
export class I18nService {
  private readonly doc = inject(DOCUMENT);
  private readonly meta = inject(Meta);

  readonly lang = signal<Lang>('en');
  /** Hindi strings are a separate chunk, fetched the first time Hindi is chosen. */
  private readonly hindi = signal<Dictionary | null>(null);
  readonly locale = computed(() => LOCALES[this.lang()].bcp47);
  readonly isHindi = computed(() => this.lang() === 'hi');

  /** Translate a key; `{name}` placeholders are filled from `params`. Reading `lang` makes templates update on switch. */
  t(key: TranslationKey, params?: TranslateParams): string {
    const dict: Dictionary = this.lang() === 'hi' ? (this.hindi() ?? EN) : EN;
    const text: string = dict[key] ?? (EN as Record<string, string>)[key] ?? key;
    return params ? text.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m)) : text;
  }

  /** Reads the saved choice. Call once after the first render in the browser. */
  restore(): void {
    let saved: string | null = null;
    try {
      saved = this.doc.defaultView?.localStorage.getItem(STORAGE_KEY) ?? null;
    } catch {
      saved = null;
    }
    if (saved === 'hi' || saved === 'en') void this.apply(saved);
  }

  async setLang(lang: Lang): Promise<void> {
    await this.apply(lang);
    try {
      this.doc.defaultView?.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* storage blocked: the choice still applies for this visit */
    }
  }

  toggle(): void {
    void this.setLang(this.lang() === 'en' ? 'hi' : 'en');
  }

  private async apply(lang: Lang): Promise<void> {
    if (lang === 'hi' && !this.hindi()) {
      try {
        this.hindi.set((await import('./hi')).HI);
      } catch {
        return; // offline or chunk blocked: stay on the current language rather than show blanks
      }
    }
    this.lang.set(lang);
    this.doc.documentElement.lang = lang;
    this.meta.updateTag({ property: 'og:locale', content: LOCALES[lang].og });
  }
}
