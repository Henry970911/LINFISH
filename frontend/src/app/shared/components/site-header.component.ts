import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { StoreService } from '../../core/services/store.service';

@Component({
  selector: 'app-site-header',
  standalone: true,
  imports: [FormsModule, RouterLink, RouterLinkActive],
  template: `
    <div class="announcement">
      <div class="announcement__ticker" role="img" aria-label="週一至週四宅配，六日訂單順延至下週一配送">
        <div class="announcement__track" aria-hidden="true">
          <span>週一至週四宅配（六日訂單順延至下週一配送）</span>
          <span>週一至週四宅配（六日訂單順延至下週一配送）</span>
        </div>
      </div>
      <a routerLink="/info/shipping">配送須知 →</a>
    </div>

    <header class="site-header">
      <div class="container header-main">
        <button
          class="icon-btn mobile-only"
          type="button"
          aria-label="開啟選單"
          (click)="menuOpen.update((value) => !value)"
        >
          ☰
        </button>
        <a class="brand" routerLink="/" aria-label="魚軒水族館 首頁">
          <img class="brand__mark" src="images/linfish-logo.jpg" alt="" width="42" height="42">
          <span><b>魚軒水族館</b><small>讓水族生活更簡單</small></span>
        </a>

        <form class="search" (ngSubmit)="search()">
          <span aria-hidden="true">⌕</span>
          <input
            name="keyword"
            [(ngModel)]="keyword"
            placeholder="搜尋魚種、水草或器材"
            aria-label="搜尋商品"
          />
          <button type="submit">搜尋</button>
        </form>

        <div class="header-actions">
          @if (store.isMember()) {
            <a class="header-action" routerLink="/account"><span>◎</span><small>會員中心</small></a>
          } @else {
            <a class="header-action" routerLink="/login"><span>♙</span><small>登入</small></a>
          }
          <a class="header-action cart-action" routerLink="/cart">
            <span>▱</span><small>購物車</small><b>{{ store.cartCount() }}</b>
          </a>
        </div>
      </div>

      <nav class="main-nav" [class.main-nav--open]="menuOpen()">
        <div class="container nav-inner">
          <a routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" (click)="menuOpen.set(false)">首頁</a>
          <div class="nav-category" (mouseenter)="openForPointer('about')" (mouseleave)="onCategoryLeave($event)" (focusin)="openForKeyboard('about')" (focusout)="onCategoryBlur($event)" (keydown.escape)="openCategory.set(null)">
            <a class="nav-category__link" [class.nav-category__link--open]="openCategory() === 'about'" routerLink="/info/about" (click)="closeMenu()"><span>關於我們</span><span class="nav-category__arrow" aria-hidden="true"></span></a>
            <button class="nav-category__toggle" type="button" aria-label="展開或收合關於我們選單" [attr.aria-expanded]="openCategory() === 'about'" aria-controls="nav-about" (click)="toggleCategory('about')">{{ openCategory() === 'about' ? '收合' : '展開' }}</button>
            <div class="nav-subcategories" [class.nav-subcategories--open]="openCategory() === 'about'" id="nav-about">
              <div class="nav-subcategories__heading"><span>LINFISH INFORMATION</span><strong>關於我們</strong><small>認識魚軒與購物服務</small></div>
              <div class="nav-subcategories__list">
                @for (item of aboutLinks; track item.path; let index = $index) {
                  <a [routerLink]="item.path" (click)="closeMenu()"><span class="nav-subcategories__number">{{ (index + 1).toString().padStart(2, '0') }}</span><span>{{ item.name }}</span></a>
                }
              </div>
            </div>
          </div>
          <a routerLink="/catalog" [queryParams]="{ view: 'new' }" (click)="menuOpen.set(false)">特價專區 <em class="nav-new">NEW</em></a>
          <a routerLink="/catalog" (click)="menuOpen.set(false)">全部商品</a>
          @for (group of store.catalogFilterGroups(); track group.slug) {
            <div class="nav-category" (mouseenter)="openForPointer(group.slug)" (mouseleave)="onCategoryLeave($event)" (focusin)="openForKeyboard(group.slug)" (focusout)="onCategoryBlur($event)" (keydown.escape)="openCategory.set(null)">
              <a class="nav-category__link" [class.nav-category__link--open]="openCategory() === group.slug" routerLink="/catalog" [queryParams]="{ group: group.slug }" (click)="closeMenu()"><span>{{ group.name }}</span><span class="nav-category__arrow" aria-hidden="true"></span></a>
              <button class="nav-category__toggle" type="button" [attr.aria-label]="'展開或收合' + group.name + '副分類'" [attr.aria-expanded]="openCategory() === group.slug" [attr.aria-controls]="'nav-subcategories-' + group.slug" (click)="toggleCategory(group.slug)">{{ openCategory() === group.slug ? '收合' : '展開' }}</button>
              <div class="nav-subcategories" [class.nav-subcategories--open]="openCategory() === group.slug" [id]="'nav-subcategories-' + group.slug">
                <div class="nav-subcategories__heading"><span>LINFISH COLLECTION</span><strong>{{ group.name }}</strong><small>探索適合你的水族生活</small></div>
                <div class="nav-subcategories__list">
                  @for (option of group.options; track option.slug; let index = $index) {
                    <a routerLink="/catalog" [queryParams]="{ group: group.slug, subcategory: option.slug }" (click)="closeMenu()"><span class="nav-subcategories__number">{{ (index + 1).toString().padStart(2, '0') }}</span><span>{{ option.name }}</span></a>
                  }
                </div>
              </div>
            </div>
          }
          <a routerLink="/guides" (click)="menuOpen.set(false)">水族教室</a>
        </div>
      </nav>
    </header>
  `,
})
export class SiteHeaderComponent {
  readonly store = inject(StoreService);
  private readonly router = inject(Router);
  readonly menuOpen = signal(false);
  readonly openCategory = signal<string | null>(null);
  readonly aboutLinks = [
    { name: '關於魚軒水族館', path: '/info/about' },
    { name: '付款與配送', path: '/info/shipping' },
    { name: '到貨與售後', path: '/info/returns' },
    { name: '會員權益', path: '/info/vip' },
    { name: '聯絡我們', path: '/contact' },
  ];
  keyword = '';

  openForPointer(slug: string): void { if (window.matchMedia('(hover: hover)').matches) this.openCategory.set(slug); }
  openForKeyboard(slug: string): void { if (window.matchMedia('(min-width: 821px)').matches) this.openCategory.set(slug); }
  onCategoryLeave(event: MouseEvent): void { if (!(event.currentTarget as HTMLElement).contains(document.activeElement)) this.openCategory.set(null); }
  onCategoryBlur(event: FocusEvent): void { if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) this.openCategory.set(null); }
  toggleCategory(slug: string): void { this.openCategory.update(current => current === slug ? null : slug); }
  closeMenu(): void { this.menuOpen.set(false); this.openCategory.set(null); }

  search(): void {
    this.router.navigate(['/catalog'], { queryParams: { q: this.keyword.trim() || null } });
    this.menuOpen.set(false);
  }
}
