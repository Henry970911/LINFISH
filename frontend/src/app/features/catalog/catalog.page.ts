import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { StoreService } from '../../core/services/store.service';
import { ProductCardComponent } from '../../shared/components/product-card.component';

@Component({
  selector: 'app-catalog-page',
  standalone: true,
  imports: [ProductCardComponent, RouterLink],
  template: `
    <section class="page-hero page-hero--catalog" [class.page-hero--new]="newOnly() || featuredOnly()">
      <div class="container">
        <div>
          <span class="eyebrow">ONLINE SHOP</span>
          <h1>{{ pageTitle() }}</h1>
          <p>{{ pageDescription() }}</p>
        </div>
      </div>
    </section>

    <div class="container catalog-layout">
      <aside class="catalog-sidebar">
        <nav class="catalog-filter-panel" aria-label="商品分類">
          <button
            class="all-products-filter"
            [class.active]="selectedGroup() === null && !newOnly() && !featuredOnly()"
            type="button"
            (click)="selectAllProducts()"
          >
            <span>全部商品</span>
            @if (!newOnly() && !featuredOnly()) {<small>{{ totalProducts() }}</small>}
          </button>

          <button
            class="all-products-filter"
            [class.active]="newOnly()"
            type="button"
            (click)="selectSaleProducts()"
          >
            <span>特價專區</span>
          </button>

          @for (group of store.catalogFilterGroups(); track group.slug) {
            <section
              class="filter-group"
              [class.filter-group--open]="expandedGroup() === group.slug"
            >
              <button
                class="filter-group__trigger"
                type="button"
                [attr.aria-expanded]="expandedGroup() === group.slug"
                [attr.aria-controls]="'filter-options-' + group.slug"
                (click)="toggleGroup(group.slug)"
              >
                <span>{{ group.name }}</span>
                <i aria-hidden="true"></i>
              </button>

              @if (expandedGroup() === group.slug) {
                <div class="filter-options" [id]="'filter-options-' + group.slug">
                  <button
                    class="filter-option"
                    [class.active]="
                      selectedGroup() === group.slug && selectedSubcategory() === 'all'
                    "
                    type="button"
                    (click)="selectSubcategory(group.slug, 'all')"
                  >
                    <span class="filter-check"></span>
                    <span>全部 @if (!newOnly() && !featuredOnly()) {({{ group.itemCount }})}</span>
                  </button>

                  @for (option of group.options; track option.slug) {
                    <button
                      class="filter-option"
                      [class.active]="
                        selectedGroup() === group.slug && selectedSubcategory() === option.slug
                      "
                      type="button"
                      (click)="selectSubcategory(group.slug, option.slug)"
                    >
                      <span class="filter-check"></span>
                      <span>{{ option.name }} @if (!newOnly() && !featuredOnly()) {({{ option.itemCount }})}</span>
                    </button>
                  }
                </div>
              }
            </section>
          }
        </nav>

        <div class="sidebar-help">
          <span>？</span>
          <h3>不知道怎麼選？</h3>
          <p>告訴我們魚缸尺寸與現有魚種，客服會協助建議。</p>
          <a routerLink="/contact">詢問客服 →</a>
        </div>
      </aside>

      <section class="catalog-main">
        <div class="catalog-toolbar">
          <p>
            已顯示 <b>{{ filteredProducts().length }}</b> 件商品
            @if (keyword()) {
              · 搜尋「{{ keyword() }}」
            }
          </p>
          <label
            >排序<select [value]="store.catalogSort()" (change)="store.setCatalogSort($any($event.target).value)">
              <option value="newest">最新上架</option>
              <!-- 熱門程度排序尚未實作，暫時隱藏，待排序依據確認後再啟用。
              <option disabled>熱門程度（尚未開放）</option> -->
              <option value="price_asc">價格低至高</option>
              <option value="price_desc">價格高至低</option>
            </select></label
          >
        </div>

        @if (store.loading()) {
          <p>商品資料載入中…</p>
        } @else if (filteredProducts().length) {
          <div class="product-grid product-grid--catalog">
            @for (product of filteredProducts(); track product.id) {
              <app-product-card [product]="product" />
            }
          </div>
          <nav class="catalog-pagination" aria-label="商品列表分頁">
            <button type="button" (click)="store.goToCatalogPage(store.catalogPage() - 1)" [disabled]="store.catalogPage() === 1">← 上一頁</button>
            <span aria-live="polite">第 {{ store.catalogPage() }} / {{ store.catalogPageCount }} 頁</span>
            <button type="button" (click)="store.goToCatalogPage(store.catalogPage() + 1)" [disabled]="!store.hasMore()">下一頁 →</button>
          </nav>
        } @else if (store.catalogError()) {
          <div class="empty-state"><p role="alert">{{ store.catalogError() }}</p><button class="btn btn--dark" type="button" (click)="store.loadCatalog()">重新載入</button></div>
        } @else {
          <div class="empty-state">
            <span>⌕</span>
            <h2>這個分類目前沒有展示商品</h2>
            <p>分類結構已建立，之後可從管理後台加入商品。</p>
            <button class="btn btn--dark" type="button" (click)="reset()">查看全部商品</button>
          </div>
        }
      </section>
    </div>
  `,
  styles: [`
    .catalog-pagination { display: flex; align-items: center; justify-content: center; gap: 14px; margin: 30px 0; }
    .catalog-pagination button { padding: 10px 16px; border: 1px solid #cbded4; border-radius: 10px; background: #f7fbf8; color: #245d49; font-weight: 600; cursor: pointer; }
    .catalog-pagination button:not(:disabled):hover { background: #e8f5ed; }
    .catalog-pagination button:disabled { opacity: .45; cursor: not-allowed; }
    .catalog-pagination button:focus-visible { outline: 2px solid #28845c; outline-offset: 3px; }
    .catalog-pagination span { color: #536e65; font-size: 13px; }
  `],
})
export class CatalogPageComponent {
  readonly store = inject(StoreService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly expandedGroup = signal<string | null>(null);
  readonly selectedGroup = signal<string | null>(null);
  readonly selectedSubcategory = signal('all');
  readonly keyword = signal('');
  readonly newOnly = signal(false);
  readonly featuredOnly = signal(false);
  readonly totalProducts = computed(() => this.store.counts().reduce((n, item) => n + item.count, 0));

  readonly filteredProducts = computed(() => {
    const term = this.keyword().toLowerCase();
    return this.store.products().filter((product) => {
      const matchesGroup =
        this.selectedGroup() === null || product.groupSlug === this.selectedGroup();
      const matchesSubcategory =
        this.selectedSubcategory() === 'all' ||
        product.subcategorySlug === this.selectedSubcategory();
      const matchesKeyword =
        !term ||
        `${product.name} ${product.scientificName ?? ''} ${product.description}`
          .toLowerCase()
          .includes(term);
      return matchesGroup && matchesSubcategory && matchesKeyword;
    });
  });

  readonly pageTitle = computed(() => {
    if (this.newOnly()) return '特價專區';
    if (this.featuredOnly()) return '熱門商品';
    const group = this.store
      .catalogFilterGroups()
      .find((item) => item.slug === this.selectedGroup());
    if (!group) return '全部商品';
    if (this.selectedSubcategory() === 'all') return group.name;
    return (
      group.options.find((item) => item.slug === this.selectedSubcategory())?.name ?? group.name
    );
  });

  readonly pageDescription = computed(() => {
    if (this.newOnly()) return '看看精選的魚隻、水族用品與飼料，找到適合你的商品。';
    const group = this.store
      .catalogFilterGroups()
      .find((item) => item.slug === this.selectedGroup());
    return group?.description ?? '挑選適合你魚缸的生命與風景。';
  });

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const legacySelection = this.mapLegacyCategory(params.get('category'));
      const group = params.get('group') ?? legacySelection.group;
      const subcategory = params.get('subcategory') ?? legacySelection.subcategory;

      this.selectedGroup.set(group);
      this.selectedSubcategory.set(group ? subcategory : 'all');
      this.expandedGroup.set(group);
      this.keyword.set(params.get('q') ?? '');
      this.newOnly.set(params.get('view') === 'new');
      this.featuredOnly.set(params.get('view') === 'featured');
      this.store.setCatalogFilter(group, group ? subcategory : 'all', params.get('q') ?? '', params.get('view') === 'new' ? 'sale' : params.get('view') === 'featured' ? 'featured' : null);
    });
  }

  toggleGroup(groupSlug: string): void {
    if (this.expandedGroup() === groupSlug) {
      this.expandedGroup.set(null);
      return;
    }

    this.navigateToFilter(groupSlug, 'all');
  }

  selectSubcategory(groupSlug: string, subcategorySlug: string): void {
    this.navigateToFilter(groupSlug, subcategorySlug);
  }

  selectAllProducts(): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { group: null, subcategory: null, category: null, view: null },
      queryParamsHandling: 'merge',
    });
  }

  selectSaleProducts(): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { group: null, subcategory: null, category: null, view: 'new' },
      queryParamsHandling: 'merge',
    });
  }

  reset(): void {
    this.router.navigate(['/catalog']);
  }

  private navigateToFilter(groupSlug: string, subcategorySlug: string): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        group: groupSlug,
        subcategory: subcategorySlug === 'all' ? null : subcategorySlug,
        category: null,
        view: null,
      },
      queryParamsHandling: 'merge',
    });
  }

  private mapLegacyCategory(category: string | null): {
    group: string | null;
    subcategory: string;
  } {
    const mapping: Record<string, { group: string; subcategory: string }> = {
      'tropical-fish': { group: 'fish', subcategory: 'all' },
      shrimp: { group: 'fish', subcategory: 'bottom-dwellers' },
      plants: { group: 'equipment', subcategory: 'equipment-other' },
      equipment: { group: 'equipment', subcategory: 'all' },
      aquascape: { group: 'equipment', subcategory: 'equipment-other' },
      food: { group: 'food', subcategory: 'all' },
    };

    return category && mapping[category] ? mapping[category] : { group: null, subcategory: 'all' };
  }
}
