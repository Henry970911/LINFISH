import { signal } from '@angular/core';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { CommerceSettingsPageComponent } from './commerce-settings.page';

describe('固定金額優惠碼設定', () => {
  function setup(amount: number | null) {
    const page = Object.create(CommerceSettingsPageComponent.prototype) as any;
    Object.assign(page, { fixedDiscount: amount, fixedCoupon: signal(null), busy: signal(false), message: signal(''), base: '/api/admin/settings', http: { post: vi.fn().mockReturnValue(of({code:'AB12CD'})) }, loadFixedCoupon: vi.fn().mockResolvedValue(undefined), fail: vi.fn() });
    return page;
  }
  it.each([50, 100, 500])('金額 %s 傳給固定折扣 API', async amount => {
    const page = setup(amount);
    await page.generateFixedCoupon();
    expect(page.http.post).toHaveBeenCalledWith('/api/admin/settings/fixed-coupon', { discountAmount: amount });
    expect(page.loadFixedCoupon).toHaveBeenCalledOnce();
  });
  it.each([null, 0, -1, 0.001])('拒絕無效金額 %s', async amount => {
    const page = setup(amount);
    await page.generateFixedCoupon();
    expect(page.http.post).not.toHaveBeenCalled();
  });
});
