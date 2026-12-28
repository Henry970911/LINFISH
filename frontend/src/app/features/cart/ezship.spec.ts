import { describe, expect, it, vi } from 'vitest';
import { signal } from '@angular/core';
import { CheckoutPageComponent } from './checkout.page';

describe('ezShip 選店回傳', () => {
  function setup() {
    const popup = {};
    const page = Object.create(CheckoutPageComponent.prototype) as any;
    Object.assign(page, { mapNonce: '0123456789abcdef', mapCategory: 'TFM', selectedStoreCategory: null, mapWindow: popup, shippingId: 1, quote: signal({ options: [{ id: 1, name: '全家店到店' }, { id: 2, name: '萊爾富店到店' }] }), form: { storeId: '', storeName: '', storeAddress: '' }, showError: vi.fn(), storeStatus: signal(''), storeStatusKind: signal('info') });
    const data = { type: 'ezship-store', webPara: '0123456789abcdef', processID: '0123456789', stCate: 'TFM', stCode: '123456', stName: '測試店', stAddr: '台北市測試路' };
    return { page, popup, data };
  }
  it('接受符合視窗及驗證碼的全家門市', () => {
    const { page, popup, data } = setup();
    page.receiveStore({ origin: location.origin, source: popup, data });
    expect(page.form).toEqual({ storeId: '123456', storeName: '測試店', storeAddress: '台北市測試路' });
  });
  it('接受實際回傳的全家門市代碼', () => {
    const { page, popup, data } = setup();
    page.receiveStore({ origin: location.origin, source: popup, data: { ...data, stCode: '0038' } });
    expect(page.form.storeId).toBe('0038');
  });
  it('拒絕其他視窗或通路的回傳', () => {
    const { page, popup, data } = setup();
    page.receiveStore({ origin: location.origin, source: {}, data });
    expect(page.form.storeId).toBe('');
    page.receiveStore({ origin: location.origin, source: popup, data: { ...data, stCate: 'TOK' } });
    expect(page.form.storeId).toBe('');
    expect(page.storeStatus()).toContain('通路與配送方式不符');
  });
  it('萊爾富配送接受萊爾富門市並保留通路代碼', () => {
    const { page, popup, data } = setup();
    page.shippingId = 2; page.mapCategory = 'TLF';
    page.receiveStore({ origin: location.origin, source: popup, data: { ...data, stCate: 'TLF', stCode: '5345', stName: '萊爾富測試店' } });
    expect(page.form.storeName).toBe('萊爾富測試店');
    expect(page.selectedStoreCategory).toBe('TLF');
  });
  it('配送方式切換會清除先前門市與未完成的選店', () => {
    const { page } = setup();
    page.form.storeId = '0038'; page.selectedStoreCategory = 'TFM';
    page.refreshQuote = vi.fn(); page.shippingId = 2; page.shippingChanged();
    expect(page.form.storeId).toBe('');
    expect(page.selectedStoreCategory).toBeNull();
    expect(page.mapNonce).toBe('');
  });
  it('開啟地圖時清空舊門市，並以空門市資料開始新選擇', () => {
    const { page, popup } = setup();
    page.form = { storeId: '0038', storeName: '舊門市', storeAddress: '舊地址' };
    page.selectedStoreCategory = 'TFM';
    const open = vi.spyOn(window, 'open').mockReturnValue(popup as Window);
    const submit = vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(function (this: HTMLFormElement) {
      expect((this.elements.namedItem('stCate') as HTMLInputElement).value).toBe('');
      expect((this.elements.namedItem('stCode') as HTMLInputElement).value).toBe('');
    });
    try {
      page.selectStore();
      expect(page.form).toEqual({ storeId: '', storeName: '', storeAddress: '' });
      expect(page.selectedStoreCategory).toBeNull();
      expect(submit).toHaveBeenCalledOnce();
    } finally { open.mockRestore(); submit.mockRestore(); }
  });
});
