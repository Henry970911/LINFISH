import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { CartPageComponent } from './cart.page';

function setup(result: unknown) {
  const page = Object.create(CartPageComponent.prototype) as any;
  const selectionKey = signal(JSON.stringify([{skuId: 1, quantity: 1, expectedUnitPrice: 100}]));
  Object.assign(page, {store:{cartBusy:signal(false), selectedCart:signal([{product:{skuId:1,price:100},quantity:1}]),selectedCartStockValid:signal(true)},http:{post:vi.fn(() => result)},selectionKey,checking:signal(false),confirmedKey:signal(''),checkoutFailure:signal(null)});
  return {page,selectionKey,dialog:{showModal:vi.fn()}};
}

describe('購物車結帳前檢查', () => {
  it('沒有共同物流時停留購物車並顯示後端訊息', async () => {
    const {page,dialog} = setup(throwError(() => new HttpErrorResponse({status:400,error:{message:'商品沒有共同可用的物流，請分開下單或聯絡管理員。'}})));
    await page.validateCheckout(dialog);
    expect(dialog.showModal).not.toHaveBeenCalled();
    expect(page.checkoutFailure().message).toContain('沒有共同可用的物流');
    expect(page.checking()).toBe(false);
  });

  it('檢查通過才顯示確認視窗', async () => {
    const {page,dialog,selectionKey} = setup(of({options:[{id:1}]}));
    await page.validateCheckout(dialog);
    expect(dialog.showModal).toHaveBeenCalledOnce();
    expect(page.confirmedKey()).toBe(selectionKey());
  });

  it('等待回應期間變更勾選時不採用舊結果', async () => {
    const response = new Subject<object>();
    const {page,dialog,selectionKey} = setup(response);
    const pending = page.validateCheckout(dialog);
    selectionKey.set('[]'); response.next({}); response.complete();
    await pending;
    expect(dialog.showModal).not.toHaveBeenCalled();
    expect(page.confirmedKey()).toBe('');
  });
});
