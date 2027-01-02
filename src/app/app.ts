import { Component, afterNextRender, inject } from '@angular/core';
import { I18nService } from './core/i18n/i18n.service';
import { TranslatePipe } from './core/i18n/translate.pipe';
import { RouterOutlet } from '@angular/router';
import { FooterComponent } from './layouts/footer.component';
import { NavbarComponent } from './layouts/navbar.component';
import { SeoContentComponent } from './shared/components/seo-content.component';
import { ToastContainerComponent } from './shared/components/toast-container.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    RouterOutlet,
    NavbarComponent,
    FooterComponent,
    SeoContentComponent,
    ToastContainerComponent,
    TranslatePipe,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  private readonly i18n = inject(I18nService);

  constructor() {
    // Apply a saved language only after the first browser render, so hydration matches the English prerender.
    afterNextRender(() => this.i18n.restore());
  }
}
