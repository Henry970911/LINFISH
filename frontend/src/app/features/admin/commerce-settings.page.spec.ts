import { signal } from '@angular/core';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { CommerceSettingsPageComponent } from './commerce-settings.page';

describe('固定金額優惠碼設定', () => {
  function setup(amount: number | null) {
    const page = Object.create(CommerceSettingsPageComponent.prototype) as any;
    Object.assign(page, { fixedDiscount: amount, fixedExpiry: '2099-01-31', fixedMaxUses: 3, fixedResetUses: false, fixedCoupon: signal(null), busy: signal(false), message: signal(''), base: '/api/admin/settings', http: { post: vi.fn().mockReturnValue(of({code:'AB12CD'})) }, loadFixedCoupon: vi.fn().mockResolvedValue(undefined), fail: vi.fn() });
    return page;
  }
  it.each([50, 100, 500])('金額 %s 傳給固定折扣 API', async amount => {
    const page = setup(amount);
    await page.generateFixedCoupon();
    expect(page.http.post).toHaveBeenCalledWith('/api/admin/settings/fixed-coupon', { discountAmount: amount, expiresOn:'2099-01-31', maxUses:3, resetUses:false });
    expect(page.loadFixedCoupon).toHaveBeenCalledOnce();
  });
  it('可設定新碼重置使用次數', async () => {
    const page = setup(50); page.fixedResetUses = true;
    await page.generateFixedCoupon();
    expect(page.http.post.mock.calls[0][1].resetUses).toBe(true);
  });
  it.each([null, 0, -1, 1.5, 1000001])('拒絕無效次數 %s', async max => {
    const page = setup(50); page.fixedMaxUses = max;
    await page.generateFixedCoupon();
    expect(page.http.post).not.toHaveBeenCalled();
  });
  it('不更換代碼即可儲存期限與次數', async () => {
    const page = setup(50);
    page.fixedCoupon.set({code:'AB12CD',campaignId:'campaign',expiresOn:'2099-01-01',maxUses:1,isActive:true});
    page.http.patch=vi.fn().mockReturnValue(of(null));
    await page.saveCouponRules(true);
    expect(page.http.patch).toHaveBeenCalledWith('/api/admin/settings/fixed-coupon/rules',{expectedCode:'AB12CD',expectedCampaignId:'campaign',expiresOn:'2099-01-31',maxUses:3});
  });
  it.each([null, 0, -1, 0.001])('拒絕無效金額 %s', async amount => {
    const page = setup(amount);
    await page.generateFixedCoupon();
    expect(page.http.post).not.toHaveBeenCalled();
  });
});
