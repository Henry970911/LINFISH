import { signal } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { AdminOrdersPageComponent } from './admin-orders.page';
import { isEzShipMethod } from '../../core/services/order.service';

describe('物流編號', () => {
  function pageWith(ezshipNumber: string) {
    const page = Object.create(AdminOrdersPageComponent.prototype) as any;
    Object.assign(page, {
      ezshipNumber, trackingNumber: '', detail: signal({order:{stat:'DD'}}),
      message: signal(''), busy: signal(false), askConfirm: vi.fn().mockResolvedValue(true),
      service: { recordShipment: vi.fn().mockResolvedValue(undefined) },
      load: vi.fn().mockResolvedValue(undefined), show: vi.fn().mockResolvedValue(undefined),
    });
    return page;
  }
  it('辨識全家與萊爾富，黑貓仍使用原本流程', () => {
    expect(isEzShipMethod('全家店到店')).toBe(true);
    expect(isEzShipMethod('萊爾富店到店')).toBe(true);
    expect(isEzShipMethod('黑貓常溫宅配')).toBe(false);
  });
  it('送出有效的 ezShip 編號與物流類型', async () => {
    const page = pageWith('012345678');
    await page.saveShipment(7, 'ezship');
    expect(page.service.recordShipment).toHaveBeenCalledWith(7, '012345678', 'ezship');
    expect(page.askConfirm).toHaveBeenCalledWith(expect.stringContaining('已交寄'));
  });
  it.each(['00000000', '1234567', '1234567890', '12345a678'])('拒絕不符格式的 ezShip 編號 %s', async number => {
    const page = pageWith(number);
    await page.saveShipment(7, 'ezship');
    expect(page.service.recordShipment).not.toHaveBeenCalled();
    expect(page.message()).toContain('店到店編號');
  });
});
