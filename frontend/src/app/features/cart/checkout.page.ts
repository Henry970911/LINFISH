import { CurrencyPipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { StoreService } from '../../core/services/store.service';
import { DeliveryNoticeComponent } from '../../shared/components/delivery-notice.component';

@Component({
 selector:'app-checkout-page', standalone:true, imports:[CurrencyPipe,FormsModule,RouterLink,DeliveryNoticeComponent],
 template:`
<section class="page-hero page-hero--compact checkout-flow-hero">
 <div class="container"><div><span class="eyebrow">CHECKOUT</span><h1>填寫資料</h1></div>
  <div class="checkout-steps" aria-label="結帳進度"><b>1 購物車</b><span></span><b class="active" aria-current="step">2 填寫資料</b><span></span><b>3 完成訂單</b></div>
 </div>
</section>
<section class="section"><form class="container checkout-layout" (ngSubmit)="submit()" #formRef="ngForm">
 <div class="checkout-form"><section class="form-section"><h1>填寫訂單資料</h1><div class="form-grid">
 <label>收件人<input name="name" [(ngModel)]="form.name" maxlength="100" required /></label>
 <label>電話<input name="phone" [(ngModel)]="form.phone" maxlength="30" required /></label>
 @if(storeChannel(); as channel) {
 <div class="full store-help"><button type="button" class="store-button" (click)="selectStore()">選擇門市</button><p>請在電子地圖選擇{{channel.name}}門市並完成確認，回到此頁後核對門市資料。</p></div>
 <label>門市名稱<input name="storeNameDisplay" [value]="form.storeName" readonly placeholder="請先選擇門市" /></label>
 <label>ezShip 門市代碼<input name="storeIdDisplay" [value]="form.storeId" readonly placeholder="選擇後自動帶入" /></label>
 <label class="full">門市地址<input name="storeAddressDisplay" [value]="form.storeAddress" readonly placeholder="選擇後自動帶入" /></label>
 <p class="full store-status" [class.store-status--error]="storeStatusKind() === 'error'" aria-live="polite">{{storeStatus() || (form.storeId ? '請確認門市資料是否正確。' : '尚未選擇' + channel.name + '門市。')}}</p>
 } @else { <label class="full">收件地址<input name="address" [(ngModel)]="form.address" maxlength="500" required /></label> }
 </div><p class="payment-notice">訂單成立後可查看轉帳帳戶並提交轉出帳號後四碼，管理員核對後確認付款。</p></section><app-delivery-notice /></div>
 <aside class="order-summary checkout-order-summary">
  <h2>訂單摘要</h2>
  @if(!store.selectedCart().length && store.cartLoaded()){<p role="alert">請返回購物車勾選要結帳的商品。</p>}
  <div class="summary-items" tabindex="0" role="region" aria-label="訂單商品清單，可上下捲動">
   @for(item of store.selectedCart();track item.product.skuId){<div class="summary-row"><span>@if(item.product.image){<img [src]="item.product.image" [alt]="item.product.name + ' ' + (item.product.skuName || '')" style="width:40px;height:40px;object-fit:cover;border-radius:6px;vertical-align:middle;margin-right:8px" />}{{item.product.name}} · {{item.product.skuName}} × {{item.quantity}}</span><strong>{{item.product.price * item.quantity | currency:'TWD':'NT$' : '1.0-2'}}</strong></div>}
  </div>
  <div class="coupon-entry"><label for="coupon-code">優惠碼</label><div><input id="coupon-code" name="couponCode" [(ngModel)]="couponInput" maxlength="6" autocomplete="off" placeholder="輸入六碼優惠碼" /><button type="button" [disabled]="quoting() || !store.selectedCart().length" (click)="applyCoupon()">啟用</button></div>@if(appliedCoupon()){<p>已套用 {{appliedCoupon()}} <button type="button" [disabled]="quoting()" (click)="removeCoupon()">移除</button></p>}</div>
  @if(quote();as q){
   <label class="shipping-select">配送方式<select name="shipping" [(ngModel)]="shippingId" [disabled]="quoting()" (ngModelChange)="shippingChanged()">@for(option of q.options;track option.id){<option [ngValue]="option.id">{{option.name}}</option>}</select></label>
   <div class="summary-amounts">
    <div class="summary-row"><span>商品小計</span><span>{{q.subtotal | currency:'TWD':'NT$' : '1.0-2'}}</span></div>
    @if(q.discountAmount > 0){<div class="summary-row"><span>優惠折扣</span><span>−{{q.discountAmount | currency:'TWD':'NT$' : '1.0-2'}}</span></div>}
    <div class="summary-row"><span>稅額合計<small>含已包含於售價的稅額</small></span><span>{{q.taxAmount | currency:'TWD':'NT$' : '1.0-2'}}</span></div>
    <div class="summary-row"><span>額外加計稅額</span><span>{{q.additionalTax | currency:'TWD':'NT$' : '1.0-2'}}</span></div>
    <div class="summary-row"><span>運費</span><span>{{q.shippingFee | currency:'TWD':'NT$' : '1.0-2'}}</span></div>
    <div class="summary-row summary-grand-total"><strong>合計</strong><strong>{{q.total | currency:'TWD':'NT$' : '1.0-2'}}</strong></div>
   </div>
  } @else if (!quoting() && store.selectedCart().length) {<button type="button" class="retry-quote" (click)="refreshQuote()">重新計算訂單金額</button>}
  <p class="summary-notice">送出時將再次確認商品價格、稅別、物流與庫存；訂單成立不保留庫存，確認收款時才會扣除。</p>
  @if(!store.selectedCartStockValid()){<p class="stock-warning" role="alert">商品庫存已變更，請返回購物車調整數量。</p>}
  <div class="summary-actions"><button class="btn btn--coral btn--block" type="submit" [disabled]="busy() || quoting() || !quote() || formRef.invalid || !store.selectedCart().length || !store.selectedCartStockValid() || (storeChannel() && (!form.storeId || selectedStoreCategory!==storeChannel()?.code))">{{busy() ? '送出中…' : '確認成立訂單'}}</button><a class="btn btn--block back-to-cart" routerLink="/cart">返回購物車</a></div>
 </aside>
 @if(error()){<div class="error-toast" role="alert">{{error()}}</div>}
</form></section>`,
 styles: [`
 .checkout-form .form-grid label { font-size: 14px; }
 .payment-notice { margin-top: 1em; }
 .store-button { padding: 10px 16px; border: 1px solid #2878a7; border-radius: 8px; background: #2878a7; color: white; cursor: pointer; font-weight: 700; }
 .store-help p { margin: 8px 0 0; color: #617a75; font-size: 13px; }
 .store-status { margin: 0; color: #617a75; font-size: 13px; line-height: 1.5; }
 .store-status--error { color: #a93830; }
 .checkout-form .form-grid input[readonly] { background: #f7faf9; color: var(--ink); cursor: default; }
 @media (min-width: 821px) {
  .checkout-form { align-self: stretch; grid-template-rows: auto 1fr; }
 }
 .checkout-order-summary > h2 { margin-bottom: 20px; }
 .checkout-order-summary > div.summary-items, .checkout-order-summary > div.summary-amounts, .checkout-order-summary > div.summary-actions { display: grid; grid-template-columns: minmax(0, 1fr); justify-content: stretch; padding: 0; font-size: 14px; }
 .summary-items { gap: 12px; height: 88px; box-sizing: border-box; overflow-y: auto; overscroll-behavior: contain; align-content: start; padding-bottom: 18px !important; border-bottom: 1px solid #e4eae7; scroll-snap-type: y proximity; }
 .summary-items > .summary-row { min-height: 70px; scroll-snap-align: start; }
 .summary-row { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; line-height: 1.5; }
 .summary-row > :first-child { min-width: 0; }
 .summary-row > :last-child { flex-shrink: 0; text-align: right; }
 .summary-row small { display: block; color: #718783; font-size: 11px; }
 .shipping-select { display: grid; gap: 8px; margin: 18px 0; font-weight: 700; font-size: 14px; }
 .shipping-select select { width: 100%; padding: 10px; border: 1px solid #d5dfdb; border-radius: 9px; background: #fff; color: inherit; }
 .coupon-entry { display:grid !important; gap:8px; margin:16px 0; font-size:14px; }
 .coupon-entry > div { display:flex; gap:8px; }
 .coupon-entry input { width:100%; min-width:0; padding:10px; border:1px solid #d5dfdb; border-radius:9px; text-transform:uppercase; }
 .coupon-entry button { flex-shrink:0; white-space:nowrap; padding:8px 12px; border:1px solid #a7bdb5; border-radius:8px; background:#fff; color:#0d5652; cursor:pointer; }
 .coupon-entry p { margin:0; color:#617a75; font-size:12px; }
 .summary-amounts { gap: 12px; }
 .summary-grand-total { border-top: 1px solid #e4eae7; padding-top: 14px; font-size: 17px; }
 .summary-notice { margin: 20px 0; color: #617a75; font-size: 13px; line-height: 1.6; }
 .stock-warning { color: #a93830; font-size: 13px; }
 .summary-actions { gap: 10px; }
 .back-to-cart { background: #2878a7; color: white; text-align: center; }
 .back-to-cart:hover { background: #20658e; }
 .retry-quote { margin-top: 16px; border: 0; background: transparent; color: #20658e; text-decoration: underline; cursor: pointer; }
 .error-toast { position: fixed; z-index: 1000; top: 20px; right: 20px; width: min(360px, calc(100vw - 40px)); padding: 15px 18px; border: 1px solid #f1b9b2; border-radius: 12px; color: #8d2f28; background: rgba(255, 245, 243, .92); backdrop-filter: blur(10px); box-shadow: 0 10px 30px #233b3b26; line-height: 1.5; }
 `]
})
export class CheckoutPageComponent {
 readonly storeStatus=signal('');
 readonly storeStatusKind=signal<'info'|'error'>('info');
 selectedStoreCategory: 'TFM' | 'TLF' | null = null;
 private mapCategory: 'TFM' | 'TLF' | null = null;
 private mapNonce = '';
 private mapWindow: Window | null = null;
 private mapListener = (event: MessageEvent) => this.receiveStore(event);
 private toastTimer: ReturnType<typeof setTimeout> | undefined;
 private destroyRef=inject(DestroyRef);
 readonly store=inject(StoreService); private http=inject(HttpClient); private router=inject(Router); busy=signal(false); quoting=signal(false); error=signal('');
 quote=signal<{options:{id:number;name:string}[];selectedShippingId:number;subtotal:number;taxAmount:number;additionalTax:number;shippingFee:number;total:number;discountAmount:number;couponCode:string|null}|null>(null);shippingId:number|null=null;
 couponInput='';appliedCoupon=signal<string|null>(null);
 form={name:'',phone:'',address:'',storeName:'',storeId:'',storeAddress:''};
 // 物流設定目前僅有名稱，須與後端使用相同的判斷方式。
 storeChannel(): { code: 'TFM' | 'TLF'; name: string } | null {const name=this.quote()?.options.find(x=>x.id===this.shippingId)?.name ?? '';if(/全家|family\s*mart/i.test(name))return {code:'TFM',name:'全家'};if(/萊爾富|hi[ -]?life/i.test(name))return {code:'TLF',name:'萊爾富'};return null;}
 private clearStore(){this.form.storeId='';this.form.storeName='';this.form.storeAddress='';this.selectedStoreCategory=null;}
 shippingChanged(){this.clearStore();this.mapNonce='';this.storeStatus.set('');this.storeStatusKind.set('info');void this.refreshQuote();}
 constructor(){window.addEventListener('message', this.mapListener);this.destroyRef.onDestroy(()=>{clearTimeout(this.toastTimer);window.removeEventListener('message', this.mapListener);});if(this.store.selectedCart().length)void this.refreshQuote();}
 selectStore(){
  const channel=this.storeChannel();if(!channel)return;
  const popup=window.open('', 'ezship-map', 'width=1000,height=800');
  if(!popup){this.showError('請允許開啟新視窗後再選擇門市。');return;}
  this.clearStore();this.storeStatusKind.set('info');this.storeStatus.set('請在電子地圖確認門市並按「下一步」，完成後才會回填。');
  this.mapCategory=channel.code;this.mapWindow=popup;const bytes=crypto.getRandomValues(new Uint8Array(16));this.mapNonce=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  const form=document.createElement('form');form.method='POST';form.action='https://map.ezship.com.tw/ezship_map_web.jsp';form.target='ezship-map';
  const fields:Record<string,string>={suID:environment.ezshipAccount,processID:this.mapNonce.slice(0,10),stCate:'',stCode:'',webPara:this.mapNonce,rtURL:location.origin+'/ezship/callback'};
  for(const [name,value] of Object.entries(fields)){const input=document.createElement('input');input.type='hidden';input.name=name;input.value=value;form.appendChild(input);}
  document.body.appendChild(form);form.submit();form.remove();
 }
 private receiveStore(event:MessageEvent){
  if(event.origin!==location.origin || event.source!==this.mapWindow || !event.data || event.data.type!=='ezship-store' || !this.mapNonce || event.data.webPara!==this.mapNonce || event.data.processID!==this.mapNonce.slice(0,10))return;
  this.mapNonce='';const {stCate,stCode,stName,stAddr}=event.data;
  const channel=this.storeChannel();
  if(!channel || channel.code!==this.mapCategory || stCate!==channel.code) {this.clearStore();this.storeStatusKind.set('error');this.storeStatus.set(channel ? '您選擇的門市通路與配送方式不符，請重新選擇'+channel.name+'門市。' : '配送方式已變更，請重新選擇門市。');return;}
  if(typeof stCode!=='string' || !/^[a-zA-Z0-9]{1,6}$/.test(stCode) || typeof stName!=='string' || !stName.trim() || stName.length>60 || typeof stAddr!=='string' || !stAddr.trim() || stAddr.length>120 || /[\r\n]/.test(stName+stAddr)) {this.clearStore();this.storeStatusKind.set('error');this.storeStatus.set('門市資料不完整，請重新選擇'+channel.name+'門市。');return;}
  this.form.storeId=stCode;this.form.storeName=stName.trim();this.form.storeAddress=stAddr.trim();this.selectedStoreCategory=channel.code;this.storeStatusKind.set('info');this.storeStatus.set('請確認門市名稱、門市代碼及地址是否正確。');
 }
 private showError(message:string){clearTimeout(this.toastTimer);this.error.set(message);this.toastTimer=setTimeout(()=>this.error.set(''),6000);}
 private items(){return this.store.selectedCart().map(x=>({skuId:x.product.skuId,quantity:x.quantity,expectedUnitPrice:x.product.price}));}
 async applyCoupon(){const code=this.couponInput.trim().toUpperCase();if(!/^[A-Z0-9]{6}$/.test(code)){this.showError('請輸入六碼英數優惠碼。');return;}await this.refreshQuote(code);}
 async removeCoupon(){this.couponInput='';this.appliedCoupon.set(null);await this.refreshQuote(null);}
 async refreshQuote(code:string|null=this.appliedCoupon()){if(this.quoting())return;this.quoting.set(true);this.error.set('');try{const q=await firstValueFrom(this.http.post<NonNullable<ReturnType<typeof this.quote>>>(`${environment.apiBaseUrl}/orders/quote`,{items:this.items(),shippingMethodId:this.shippingId,couponCode:code}));this.shippingId=q.selectedShippingId;this.appliedCoupon.set(q.couponCode);this.quote.set(q);}catch(e){this.quote.set(null);this.appliedCoupon.set(null);this.showError(e instanceof HttpErrorResponse && e.error?.message ? e.error.message : '無法計算訂單金額，請稍後再試。');}finally{this.quoting.set(false);}}
 async submit(){const quote=this.quote();if(this.busy() || !this.store.selectedCart().length || !this.store.selectedCartStockValid() || !quote || (this.storeChannel() && (!this.form.storeId || this.selectedStoreCategory!==this.storeChannel()?.code)))return;const selectedItems=this.items();this.busy.set(true);this.error.set('');try{const result=await firstValueFrom(this.http.post<{id:number;orderNo:string}>(`${environment.apiBaseUrl}/orders`,{recipientName:this.form.name,recipientPhone:this.form.phone,shippingAddress:this.storeChannel()?null:this.form.address,storeCategory:this.storeChannel()?this.selectedStoreCategory:null,storeName:this.storeChannel()?this.form.storeName:null,storeId:this.storeChannel()?this.form.storeId:null,storeAddress:this.storeChannel()?this.form.storeAddress:null,items:selectedItems,shippingMethodId:this.shippingId,expectedTotal:quote.total,couponCode:quote.couponCode}));this.store.completeCartItems(selectedItems);await this.router.navigate(['/account/orders', result.id], {state:{checkoutComplete:true}});}catch(e){this.showError(e instanceof HttpErrorResponse && e.error?.message ? e.error.message : '訂單送出結果無法確認，請先查看訂單紀錄再重試。');if(e instanceof HttpErrorResponse && e.status===409)this.quote.set(null);}finally{this.busy.set(false);}}
}
