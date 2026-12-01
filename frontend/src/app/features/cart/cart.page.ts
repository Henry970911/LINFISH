import { CurrencyPipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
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
        @if (store.cart().length) {
          <div class="cart-layout">
            <div class="cart-list">
              <div class="cart-list__head">
                <span>商品資料</span><span>數量</span><span>小計</span>
              </div>
              @for (item of store.cart(); track item.product.skuId) {
                <article class="cart-item">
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
                    ><button type="button" (click)="store.removeFromCart(item.product.skuId!)">
                      移除
                    </button>
                  </div>
                  <div class="quantity">
                    <button
                      type="button"
                      (click)="store.updateQuantity(item.product.skuId!, item.quantity - 1)"
                    >
                      −</button
                    ><span>{{ item.quantity }}</span
                    ><button
                      type="button"
                      (click)="store.updateQuantity(item.product.skuId!, item.quantity + 1)"
                      [disabled]="item.quantity >= item.product.stock"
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
                <span>商品小計</span
                ><b>{{ store.cartSubtotal() | currency: 'TWD' : 'NT$' : '1.0-2' }}</b>
              </div>
              @if(store.cartStockValid()){<button type="button" class="btn btn--coral btn--block" (click)="checkoutDialog.showModal()">前往結帳</button>} @else {<p role="alert">商品庫存已變更，請先調整購物車。</p>}
            </aside>
          </div>
        } @else {
          <div class="empty-state">
            <span>▱</span>
            <h2>購物車還是空的</h2>
            <p>去看看這週有哪些新朋友和實用器材。</p>
            <a class="btn btn--dark" routerLink="/catalog">開始逛逛</a>
          </div>
        }
      </div>
    </section>
    <dialog #checkoutDialog class="checkout-dialog" aria-labelledby="checkout-dialog-title" aria-describedby="checkout-dialog-description">
      <h2 id="checkout-dialog-title">確認前往結帳</h2>
      <p id="checkout-dialog-description">運費與稅額將依商品規格與配送方式在結帳時計算。</p>
      <p>🔒 下一步填寫收件與付款資料</p>
      <div class="checkout-dialog__buttons">
        <button type="button" class="btn btn--dark" (click)="checkoutDialog.close()">取消</button>
        <button type="button" class="btn btn--coral" [disabled]="!store.cart().length || !store.cartStockValid()" (click)="checkoutDialog.close()" routerLink="/checkout">確認</button>
      </div>
    </dialog>
  `,
  styles: [`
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
}
