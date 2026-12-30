import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { AdminOrdersPageComponent } from './admin-orders.page';
import { isEzShipMethod, OrderService } from '../../core/services/order.service';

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

describe('訂單勾選', () => {
  it('列表呈現全選與個別方框，取消確認不送出刪除', async () => {
    const orders = [
      { id: 1, orderNo: 'TEST1', stat: '40', isPaid: true, total: 100, orderedAt: '2026-01-01', customerName: '甲', customerNo: '1' },
      { id: 2, orderNo: 'TEST2', stat: '10', isPaid: false, total: 200, orderedAt: '2026-01-01', customerName: '乙', customerNo: '2' },
    ];
    const service = { admin: vi.fn().mockResolvedValue(orders), stats: vi.fn().mockResolvedValue({ totalOrders: 2, paidOrders: 1, cancelled: 0, totalAmount: 300, paidAmount: 100, cancelledAmount: 0, refundedAmount: 0 }), deleteOrders: vi.fn() };
    await TestBed.configureTestingModule({ imports: [AdminOrdersPageComponent], providers: [{ provide: OrderService, useValue: service }] }).compileComponents();
    const fixture = TestBed.createComponent(AdminOrdersPageComponent);
    await fixture.whenStable(); fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const selectAll = root.querySelector<HTMLInputElement>('input[aria-label="全選訂單"]')!;
    const rows = [...root.querySelectorAll<HTMLInputElement>('tbody input[type="checkbox"]')];
    const deleteButton = root.querySelector<HTMLButtonElement>('.order-bulk-delete')!;
    expect(rows).toHaveLength(2);
    expect(deleteButton.disabled).toBe(true);
    selectAll.click(); fixture.detectChanges();
    expect(rows.every(input => input.checked)).toBe(true);
    expect(deleteButton.disabled).toBe(false);
    vi.spyOn(fixture.componentInstance as any, 'askConfirm').mockResolvedValue(false);
    deleteButton.click(); await fixture.whenStable();
    expect(service.deleteOrders).not.toHaveBeenCalled();
    fixture.destroy();
  });
  it('可全選、取消個別勾選及取消全選', () => {
    const page = Object.create(AdminOrdersPageComponent.prototype) as any;
    Object.assign(page, { orders: signal([{ id: 1 }, { id: 2 }, { id: 3 }]), selectedOrderIds: signal(new Set<number>()) });
    page.toggleAllOrders(true);
    expect([...page.selectedOrderIds()]).toEqual([1, 2, 3]);
    page.toggleOrder(2, false);
    expect([...page.selectedOrderIds()]).toEqual([1, 3]);
    page.toggleAllOrders(false);
    expect(page.selectedOrderIds().size).toBe(0);
  });
  it('已付款與未付款訂單一起選取時，以一次請求提交整批', async () => {
    const page = Object.create(AdminOrdersPageComponent.prototype) as any;
    Object.assign(page, {
      orders: signal([{ id: 1, stat: '10', isPaid: false }, { id: 2, stat: '40', isPaid: true }]),
      selectedOrderIds: signal(new Set([1, 2])), busy: signal(false), message: signal(''), deleteToast: signal(null), deleteToastSequence: 0,
      service: { deleteOrders: vi.fn().mockResolvedValue({ deletedCount: 2 }) },
      askConfirm: vi.fn().mockResolvedValue(true), load: vi.fn().mockResolvedValue(true),
    });
    await page.deleteSelectedOrders();
    expect(page.service.deleteOrders).toHaveBeenCalledOnce();
    expect(page.service.deleteOrders).toHaveBeenCalledWith([1, 2]);
    expect(page.askConfirm).toHaveBeenCalledWith(expect.stringContaining('無法復原'));
    expect(page.orders()).toEqual([]);
    expect(page.selectedOrderIds().size).toBe(0);
    expect(page.message()).toBe('');
    expect(page.deleteToast()?.message).toBe('已永久刪除 2 筆訂單。');
    clearTimeout(page.deleteToastTimer);
  });
  it('刪除成功的浮動提示會自動消失', () => {
    vi.useFakeTimers();
    try {
      const page = Object.create(AdminOrdersPageComponent.prototype) as any;
      Object.assign(page, { deleteToast: signal(null), deleteToastSequence: 0 });
      page.showDeleteToast('已永久刪除 2 筆訂單。');
      expect(page.deleteToast()?.message).toContain('已永久刪除');
      const firstId = page.deleteToast().id;
      page.showDeleteToast('已永久刪除 2 筆訂單。');
      expect(page.deleteToast().id).not.toBe(firstId);
      vi.advanceTimersByTime(6000);
      expect(page.deleteToast()).toBeNull();
    } finally { vi.useRealTimers(); }
  });
  it('取消確認時不送出刪除', async () => {
    const page = Object.create(AdminOrdersPageComponent.prototype) as any;
    Object.assign(page, { orders: signal([{ id: 1 }]), selectedOrderIds: signal(new Set([1])), busy: signal(false), service: { deleteOrders: vi.fn() }, askConfirm: vi.fn().mockResolvedValue(false) });
    await page.deleteSelectedOrders();
    expect(page.service.deleteOrders).not.toHaveBeenCalled();
    expect(page.selectedOrderIds().has(1)).toBe(true);
  });
  it('請求失敗時提示重新確認，並保留尚存在的勾選', async () => {
    const page = Object.create(AdminOrdersPageComponent.prototype) as any;
    Object.assign(page, { orders: signal([{ id: 1 }]), selectedOrderIds: signal(new Set([1])), busy: signal(false), message: signal(''), service: { deleteOrders: vi.fn().mockRejectedValue(new Error('network')) }, askConfirm: vi.fn().mockResolvedValue(true), load: vi.fn().mockResolvedValue(true) });
    await page.deleteSelectedOrders();
    expect(page.message()).toContain('刪除結果未能確認');
    expect(page.selectedOrderIds().has(1)).toBe(true);
  });
});
