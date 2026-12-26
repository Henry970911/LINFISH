import { Component, computed, inject } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { SiteFooterComponent } from '../shared/components/site-footer.component';
import { SiteHeaderComponent } from '../shared/components/site-header.component';

@Component({
  selector: 'app-store-layout',
  standalone: true,
  imports: [RouterOutlet, SiteFooterComponent, SiteHeaderComponent],
  template: `
    <app-site-header />
    <main><router-outlet /></main>
    <app-site-footer [showNewsletter]="!isProductPage()" />
    <a class="floating-line floating-line--community" href="https://line.me/ti/g2/Wxj8zypAWdvqmIbEoGOrczQ8_e3omN9UUdCuUQ?utm_source=invitation&amp;utm_medium=link_copy&amp;utm_campaign=default" target="_blank" rel="noopener noreferrer" aria-label="加入 LINE 社群"
      ><b>社群</b><span>加入 LINE 社群</span></a
    >
    <a class="floating-line" href="https://lin.ee/lXZexVN" target="_blank" rel="noopener noreferrer" aria-label="LINE 客服"
      ><b>LINE</b><span>有問題？問我們</span></a
    >
  `,
  styles: [`.floating-line--community { bottom: 88px; }`],
})
export class StoreLayoutComponent {
  private readonly router = inject(Router);
  private readonly navigation = toSignal(this.router.events.pipe(filter(event => event instanceof NavigationEnd)), { initialValue: null });
  readonly isProductPage = computed(() => { this.navigation(); return /^\/product\/[^/?]+\/?$/.test(this.router.url.split('?')[0].split('#')[0]); });
}
