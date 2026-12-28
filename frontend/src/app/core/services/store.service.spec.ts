import { signal } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { StoreService } from './store.service';
import { of, throwError } from 'rxjs';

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

describe('會員購物車', () => {
  it('從後端恢復數量並使用目前商品價格與庫存', async () => {
    const service = Object.create(StoreService.prototype) as StoreService;
    const product = {id:1, skuId:undefined, image:'main', skus:[{id:7,skuName:'規格',price:120,stockQty:2,imageKey:null}]};
    Object.assign(service, {cartMember:'member',cartGeneration:0,cartBusy:signal(false),cartLoaded:signal(false),cartError:signal(''),cart:signal([]),selectedCartIds:signal(new Set<number>()),http:{get:vi.fn(()=>of([{skuId:7,productId:1,quantity:3,skuName:'規格',productName:'商品'}]))},fetchProducts:vi.fn(async()=>[product])});
    await service.loadCart();
    expect(service.cart()[0]).toMatchObject({quantity:3,product:{skuId:7,price:120,stock:2}});
    expect(service.cartLoaded()).toBe(true);
  });

  it('寫入失敗時不顯示成功或更新購物車', async () => {
    const service = Object.create(StoreService.prototype) as StoreService;
    Object.assign(service, {cartMember:'member',cartGeneration:0,cartBusy:signal(false),cartLoaded:signal(true),cartError:signal(''),cart:signal([]),isMember:signal(true),http:{post:vi.fn(()=>throwError(()=>new Error('offline')))}});
    const result = await service.addToCart({skuId:7,stock:4} as any, 1);
    expect(result).toBe(false);
    expect(service.cart()).toEqual([]);
    expect(service.cartError()).toBeTruthy();
  });

  it('完成結帳只清除本次勾選的商品並重新同步', () => {
    const service = Object.create(StoreService.prototype) as StoreService;
    Object.assign(service, {cart:signal([{product:{skuId:1},quantity:2},{product:{skuId:2},quantity:1}]),selectedCartIds:signal(new Set([1])),loadCart:vi.fn()});
    service.completeCartItems([{skuId:1,quantity:2}]);
    expect(service.cart()).toEqual([{product:{skuId:2},quantity:1}]);
    expect(service.selectedCartIds().size).toBe(0);
    expect(service.loadCart).toHaveBeenCalled();
  });
});
