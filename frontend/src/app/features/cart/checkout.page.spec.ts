import { describe, expect, it, vi } from 'vitest';
import { CheckoutPageComponent } from './checkout.page';

describe('結帳優惠碼', () => {
  it('六碼英數轉成大寫並重新計算', async () => {
    const page = Object.create(CheckoutPageComponent.prototype) as any;
    Object.assign(page, {couponInput:'ab12cd',refreshQuote:vi.fn().mockResolvedValue(undefined),showError:vi.fn()});
    await page.applyCoupon();
    expect(page.refreshQuote).toHaveBeenCalledWith('AB12CD');
    expect(page.showError).not.toHaveBeenCalled();
  });

  it('格式不符時不送出優惠碼', async () => {
    const page = Object.create(CheckoutPageComponent.prototype) as any;
    Object.assign(page, {couponInput:'abc',refreshQuote:vi.fn(),showError:vi.fn()});
    await page.applyCoupon();
    expect(page.refreshQuote).not.toHaveBeenCalled();
    expect(page.showError).toHaveBeenCalledWith('請輸入六碼英數優惠碼。');
  });
});
