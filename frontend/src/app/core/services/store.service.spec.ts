import { signal } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { StoreService } from './store.service';

describe('商品列表分頁', () => {
  it('特價專區與首頁熱門商品使用不同的篩選條件', () => {
    const service = Object.create(StoreService.prototype) as StoreService;
    Object.assign(service, { groupCodes: { fish: 'FISI' }, catalogPage: signal(1), loadCatalog: vi.fn() });
    service.setCatalogFilter('fish', 'all', '', 'sale');
    expect((service as any).query).toMatchObject({ group: 'FISI', saleOnly: 'true', featuredOnly: undefined });
    service.setCatalogFilter('fish', 'all', '', 'featured');
    expect((service as any).query).toMatchObject({ group: 'FISI', featuredOnly: 'true', saleOnly: undefined });
  });
  it('每次只顯示八項並使用正確的後端偏移量', async () => {
    const service = Object.create(StoreService.prototype) as StoreService;
    const fetchProducts = vi.fn(async ({ offset }: { offset: number }) =>
      Array.from({ length: Math.min(9, Math.max(0, 19 - offset)) }, (_, i) => ({ id: offset + i + 1 })));
    Object.assign(service, {
      pageSize: 8, catalogPage: signal(1), catalogSort: signal('newest'), catalogTotal: signal(0), hasMore: signal(false), loading: signal(false),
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
