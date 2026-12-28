import { CurrencyPipe } from '@angular/common';
import { Component, Input, OnChanges, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Product } from '../../core/models/store.models';
import { StoreService } from '../../core/services/store.service';
import { AuthService } from '../../core/services/auth.service';
import { FavoritesService } from '../../core/services/favorites.service';
import { RetryImageDirective } from './retry-image.directive';

@Component({
  selector: 'app-product-card',
  standalone: true,
  imports: [CurrencyPipe, RouterLink, RetryImageDirective],
  styleUrl: '../../css/shared/product-card.component.scss',
  template: `
    <article class="product-card">
      <div
        class="product-card__visual"
        [style.background]="product.gradient"
      >
        @if (product.isSaleFeatured) {
          <span class="sale-badge" aria-label="特價中">SALE <span aria-hidden="true">✦</span></span>
        } @else if (product.badge) {
          <span class="product-card__badge">{{ product.badge }}</span>
        }
        <a class="product-card__image-link" [routerLink]="['/product', product.slug]" [attr.aria-label]="'查看' + product.name">
          @if (product.image && !imageUnavailable()) { <img [appRetryImage]="product.image" (imageUnavailable)="imageUnavailable.set(true)" [alt]="product.name" class="product-card__image" loading="lazy" decoding="async" /> } @else { <span class="product-emoji" aria-hidden="true">{{ product.emoji }}</span><span class="visual-caption">{{product.image ? '圖片暫時無法載入' : '圖片待提供'}}</span> }
        </a>
        <button
          class="favorite"
          [class.is-favorite]="favorites.has(product.id)"
          type="button"
          [attr.aria-label]="(favorites.has(product.id) ? '取消收藏' : '收藏') + product.name"
          [attr.aria-pressed]="favorites.has(product.id)"
          [disabled]="favorites.isPending(product.id) || favorites.loading()"
          (click)="toggleFavorite()"
        >
          {{ favorites.has(product.id) ? '♥' : '♡' }}
        </button>
      </div>
      <div class="product-card__body">
        <span class="product-card__meta">{{ categoryName }}</span>
        <a class="product-card__title" [routerLink]="['/product', product.slug]">{{
          product.name
        }}</a>
        @if (store.isMember()) {
          <div class="price-row">
            @if(product.skus?.length || product.hasPurchasableOptions) { <strong>{{ product.price | currency: 'TWD' : 'NT$' : '1.0-2' }} 起</strong> } @else { <span>尚無可購買規格</span> }
            @if (product.compareAtPrice) {
              <del>{{ product.compareAtPrice | currency: 'TWD' : 'NT$' : '1.0-2' }}</del>
            }
          </div>
          <a class="add-cart" [routerLink]="['/product', product.slug]">選擇規格 <span>→</span></a>
        } @else {
          <a class="member-price" routerLink="/login">登入查看會員價 <span>→</span></a>
        }
        @if (favoriteError()) { <p class="favorite-error" role="alert">{{ favoriteError() }}</p> }
      </div>
    </article>
  `,
})
export class ProductCardComponent implements OnChanges {
  @Input({ required: true }) product!: Product;
  readonly imageUnavailable = signal(false);
  ngOnChanges(): void { this.imageUnavailable.set(false); }
  readonly store = inject(StoreService);
  readonly favorites = inject(FavoritesService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly favoriteError = signal('');


  async toggleFavorite(): Promise<void> {
    this.favoriteError.set('');
    const session = await this.auth.getSession();
    if (!session) { await this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } }); return; }
    if (session.member.memberTier.toLowerCase() === 'admin') { this.favoriteError.set('請使用會員帳號收藏商品。'); return; }
    if (!this.favorites.loaded()) await this.favorites.load();
    if (!this.favorites.loaded()) { this.favoriteError.set('收藏清單暫時無法載入，請稍後重試。'); return; }
    try { await this.favorites.toggle(this.product.id); }
    catch { this.favoriteError.set('收藏操作未完成，請稍後重試。'); }
  }

  get categoryName(): string {
    return (
      this.store.categories().find((item) => item.slug === this.product.categorySlug)?.name ??
      '精選商品'
    );
  }

  add(): void {
    this.store.addToCart(this.product);
  }
}
