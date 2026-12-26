import { CurrencyPipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { StoreService } from '../../core/services/store.service';

@Component({
  selector: 'app-cart-page',
  standalone: true,
  imports: [CurrencyPipe, RouterLink],
  template: `
    <section class="page-hero page-hero--compact">
      <div class="container">
        <div>
          <span class="eyebrow">YOUR SELECTION</span>
          <h1>購物車</h1>
        </div>
        <div class="checkout-steps">
          <b class="active">1 購物車</b><span></span><b>2 填寫資料</b><span></span><b>3 完成訂單</b>
        </div>
      </div>
    </section>
    <section class="section section--cart">
      <div class="container">
        @if (store.cartError()) { <p role="alert">{{store.cartError()}} <button type="button" (click)="store.loadCart()" [disabled]="store.cartBusy()">重新載入</button></p> }
        @if (store.cartBusy() && !store.cartLoaded()) { <p>正在讀取購物車…</p> }
        @else if (store.cart().length) {
          <div class="cart-layout">
            <div class="cart-list">
              <label class="cart-select-all"><input type="checkbox" [checked]="store.selectedCart().length === store.cart().length" [indeterminate]="store.selectedCart().length > 0 && store.selectedCart().length < store.cart().length" (change)="store.selectAllCart($any($event.target).checked)" /> 全選商品</label>
              <div class="cart-list__head">
                <span>商品資料</span><span>數量</span><span>小計</span>
              </div>
              @for (item of store.cart(); track item.product.skuId) {
                <article class="cart-item">
                  <input class="cart-item__select" type="checkbox" [checked]="store.selectedCartIds().has(item.product.skuId!)" (change)="store.setCartSelected(item.product.skuId!, $any($event.target).checked)" [attr.aria-label]="'選擇 ' + item.product.name + ' ' + (item.product.skuName || '')" />
                  <a
                    class="cart-item__visual"
                    [routerLink]="['/product', item.product.slug]"
                    [style.background]="item.product.gradient"
                    >@if(item.product.image){<img [src]="item.product.image" [alt]="item.product.name + ' ' + (item.product.skuName || '')" />}@else{ {{ item.product.emoji }} }</a
                  >
                  <div class="cart-item__name">
                    <small>{{ item.product.skuName }}</small>@if(item.quantity > item.product.stock){<small role="alert">庫存已變更，剩餘 {{ item.product.stock }} 組，請調整數量。</small>}<a
                      [routerLink]="['/product', item.product.slug]"
                      >{{ item.product.name }}</a
                    ><b>{{ item.product.price | currency: 'TWD' : 'NT$' : '1.0-2' }}</b
                    ><button type="button" [disabled]="store.cartBusy()" (click)="store.removeFromCart(item.product.skuId!)">
                      移除
                    </button>
                  </div>
                  <div class="quantity">
                    <button
                      type="button"
                      [disabled]="store.cartBusy()"
                      (click)="store.updateQuantity(item.product.skuId!, item.quantity - 1)"
                    >
                      −</button
                    ><span>{{ item.quantity }}</span
                    ><button
                      type="button"
                      (click)="store.updateQuantity(item.product.skuId!, item.quantity + 1)"
                      [disabled]="store.cartBusy() || item.quantity >= item.product.stock"
                    >
                      ＋
                    </button>
                  </div>
                  <strong>{{
                    item.product.price * item.quantity | currency: 'TWD' : 'NT$' : '1.0-2'
                  }}</strong>
                </article>
              }
              <a class="text-link" routerLink="/catalog">← 繼續選購</a>
            </div>
            <aside class="order-summary">
              <span class="eyebrow">ORDER SUMMARY</span>
              <h2>訂單摘要</h2>
              <div>
                <span>已選商品小計（{{store.selectedCart().length}} 項）</span
                ><b>{{ store.selectedCartSubtotal() | currency: 'TWD' : 'NT$' : '1.0-2' }}</b>
              </div>
              @if(!store.selectedCartStockValid()){<p role="alert">已選商品庫存不足，請調整數量或取消勾選。</p>}
              <button type="button" class="btn btn--coral btn--block" [disabled]="checking() || store.cartBusy() || !store.selectedCart().length || !store.selectedCartStockValid()" (click)="validateCheckout(checkoutDialog)">{{checking() ? '確認中…' : '前往結帳'}}</button>
            </aside>
          </div>
        } @else if (store.cartLoaded() || !store.isMember()) {
          <div class="empty-state">
            <span>▱</span>
            <h2>購物車還是空的</h2>
            <p>去看看這週有哪些新朋友和實用器材。</p>
            <a class="btn btn--dark" routerLink="/catalog">開始逛逛</a>
          </div>
        }
      </div>
    </section>
    @if (checkoutError()) { <div class="checkout-error" role="alert">{{checkoutError()}}</div> }
    <dialog #checkoutDialog class="checkout-dialog" aria-labelledby="checkout-dialog-title" aria-describedby="checkout-dialog-description">
      <h2 id="checkout-dialog-title">確認前往結帳</h2>
      <p id="checkout-dialog-description">運費與稅額將依商品規格與配送方式在結帳時計算。</p>
      <p>🔒 下一步填寫收件與付款資料</p>
      <div class="checkout-dialog__buttons">
        <button type="button" class="btn btn--dark" (click)="checkoutDialog.close()">取消</button>
        <button type="button" class="btn btn--coral" [disabled]="store.cartBusy() || !store.selectedCart().length || !store.selectedCartStockValid() || confirmedKey() !== selectionKey()" (click)="checkoutDialog.close()" routerLink="/checkout">確認</button>
      </div>
    </dialog>
  `,
  styles: [`
    .cart-select-all { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; font-size: 14px; font-weight: 700; }
    .cart-select-all input, .cart-item__select { width: 18px; height: 18px; accent-color: #0d5652; cursor: pointer; }
    .checkout-error { position: fixed; z-index: 1000; top: 20px; right: 20px; width: min(360px, calc(100vw - 40px)); padding: 15px 18px; border: 1px solid #f1b9b2; border-radius: 12px; color: #8d2f28; background: rgba(255, 245, 243, .92); backdrop-filter: blur(10px); box-shadow: 0 10px 30px #233b3b26; line-height: 1.5; }
    .cart-item { grid-template-columns: 18px 110px minmax(0, 1fr) 120px 100px; gap: 18px; }
    .cart-list__head { padding-left: 146px; }
    @media (max-width: 600px) { .cart-item { grid-template-columns: 18px 75px minmax(0, 1fr) auto; gap: 10px; } .cart-item > .quantity { grid-column: 3; } .cart-item > strong { grid-column: 4; grid-row: 1; } }
    .cart-item__visual { position: relative; overflow: hidden; }
    .cart-item__visual img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
    .checkout-dialog { border: 0; border-radius: 20px; padding: 32px; width: min(440px, calc(100% - 32px)); color: #173b3c; box-shadow: 0 24px 70px #17231e40; }
    .checkout-dialog::backdrop { background: #17231e99; backdrop-filter: blur(4px); }
    .checkout-dialog h2 { margin: 0 0 16px; }
    .checkout-dialog p { line-height: 1.6; }
    .checkout-dialog__buttons { display: flex; justify-content: flex-end; gap: 12px; margin-top: 24px; }
  `],
})
export class CartPageComponent {
  readonly store = inject(StoreService);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private errorTimer?: ReturnType<typeof setTimeout>;
  readonly checking = signal(false);
  readonly confirmedKey = signal('');
  private readonly checkoutFailure = signal<{key: string; message: string} | null>(null);
  readonly selectionKey = computed(() => JSON.stringify(this.store.selectedCart().map(item => ({skuId:item.product.skuId,quantity:item.quantity,expectedUnitPrice:item.product.price})).sort((a,b) => (a.skuId ?? 0) - (b.skuId ?? 0))));
  readonly checkoutError = computed(() => { const failure = this.checkoutFailure(); return failure?.key === this.selectionKey() ? failure.message : ''; });

  constructor() { this.destroyRef.onDestroy(() => clearTimeout(this.errorTimer)); }

  async validateCheckout(dialog: HTMLDialogElement): Promise<void> {
    if (this.checking() || this.store.cartBusy() || !this.store.selectedCart().length || !this.store.selectedCartStockValid()) return;
    const key = this.selectionKey();
    clearTimeout(this.errorTimer); this.confirmedKey.set(''); this.checkoutFailure.set(null); this.checking.set(true);
    try {
      await firstValueFrom(this.http.post(`${environment.apiBaseUrl}/orders/quote`, {items: JSON.parse(key), shippingMethodId: null}));
      if (key !== this.selectionKey() || this.store.cartBusy() || !this.store.selectedCartStockValid()) return;
      this.confirmedKey.set(key);
      dialog.showModal();
    } catch (error) {
      if (key === this.selectionKey()) {
        this.checkoutFailure.set({key, message: error instanceof HttpErrorResponse && typeof error.error?.message === 'string' ? error.error.message : '無法確認配送方式，請稍後再試。'});
        this.errorTimer = setTimeout(() => this.checkoutFailure.set(null), 6000);
      }
    } finally { this.checking.set(false); }
  }
}
