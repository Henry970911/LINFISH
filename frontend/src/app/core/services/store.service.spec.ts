import { signal } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { StoreService } from './store.service';

describe('商品列表分頁', () => {
  it('每次只顯示八項並使用正確的後端偏移量', async () => {
    const service = Object.create(StoreService.prototype) as StoreService;
    const fetchProducts = vi.fn(async ({ offset }: { offset: number }) =>
      Array.from({ length: Math.min(9, Math.max(0, 19 - offset)) }, (_, i) => ({ id: offset + i + 1 })));
    Object.assign(service, {
      pageSize: 8, catalogPage: signal(1), catalogTotal: signal(0), hasMore: signal(false), loading: signal(false),
      products: signal([]), catalogError: signal(''), loadGeneration: 0, query: {}, fetchProducts, fetchCatalogCount: vi.fn(async () => 19),
    });
    await service.loadCatalog();
    expect(service.products()).toHaveLength(8);
    expect(service.catalogPageCount).toBe(3);
    expect(service.hasMore()).toBe(true);
    await service.goToCatalogPage(2);
    expect(fetchProducts).toHaveBeenLastCalledWith(expect.objectContaining({ limit: 9, offset: 8 }));
    expect(service.products().map(p => p.id)).toEqual([9, 10, 11, 12, 13, 14, 15, 16]);
    await service.goToCatalogPage(3);
    expect(service.products().map(p => p.id)).toEqual([17, 18, 19]);
    expect(service.hasMore()).toBe(false);
  });
});
