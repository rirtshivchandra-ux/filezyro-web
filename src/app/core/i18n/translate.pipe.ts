import { Pipe, PipeTransform, inject } from '@angular/core';
import type { TranslationKey } from './en';
import { I18nService, type TranslateParams } from './i18n.service';

/** `{{ 'nav.home' | t }}` or `{{ 'nav.toolsCount' | t: { n: 5 } }}`. Impure so it re-evaluates when the language signal changes. */
@Pipe({ name: 't', standalone: true, pure: false })
export class TranslatePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);
  transform(key: TranslationKey, params?: TranslateParams): string {
    return this.i18n.t(key, params);
  }
}
