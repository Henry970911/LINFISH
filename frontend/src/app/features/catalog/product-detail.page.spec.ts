import { describe, expect, it } from 'vitest';
import { vi } from 'vitest';
import { ProductDetailPageComponent, youtubeVideoId } from './product-detail.page';

describe('商品規格顯示', () => {
  it('混合容量與重量時只顯示有值的選項，並依已選條件限制組合', () => {
    const page = Object.create(ProductDetailPageComponent.prototype) as ProductDetailPageComponent;
    Object.assign(page, {
      product: () => ({ skus: [
        { id: 1, attributes: { ml: 120, pellet: '小顆粒' } },
        { id: 2, attributes: { ml: 250, pellet: '大顆粒' } },
        { id: 3, attributes: { g: 350, pellet: '小顆粒' } },
      ] }),
      selectedAttributes: { ml: '120' },
      videoSelected: { set: vi.fn() }, selectedImage: { set: vi.fn() }, message: { set: vi.fn() },
    });
    expect(page.attributeValues('ml')).toEqual(['120', '250']);
    expect(page.attributeValues('g')).toEqual(['350']);
    expect(page.attributeAvailable('pellet', '小顆粒')).toBe(true);
    expect(page.attributeAvailable('pellet', '大顆粒')).toBe(false);
    expect(page.attributeAvailable('g', '350')).toBe(false);
    expect(page.matchingSkus()).toEqual([]);
    page.selectAttribute('pellet', '小顆粒');
    expect(page.matchingSkus().map(s => s.id)).toEqual([1]);
    page.selectAttribute('ml', '120');
    expect(page.attributeAvailable('g', '350')).toBe(true);
    page.selectAttribute('g', '350');
    expect(page.matchingSkus().map(s => s.id)).toEqual([3]);
  });
  it('加入購物車時優先使用所選規格圖片，沒有時使用商品主圖', () => {
    const page = Object.create(ProductDetailPageComponent.prototype) as ProductDetailPageComponent;
    const addToCart = vi.fn().mockResolvedValue(true);
    const product = { image: 'main.jpg', skus: [{ id: 1, price: 10, stockQty: 5, skuName: 'A', imageKey: 'sku.jpg' }, { id: 2, price: 10, stockQty: 5, skuName: 'B', imageKey: null }] };
    Object.assign(page, { product: () => product, skuId: 1, quantity: 1, store: { addToCart }, message: { set: vi.fn() } });
    page.add();
    expect(addToCart.mock.calls[0][0].image).toBe('sku.jpg');
    page.skuId = 2; page.add();
    expect(addToCart.mock.calls[1][0].image).toBe('main.jpg');
  });
  it('合併舊型號欄位並選到正確的商品規格', () => {
    const page = Object.create(ProductDetailPageComponent.prototype) as ProductDetailPageComponent;
    Object.assign(page, { product: () => ({ skus: [{ id: 1, attributes: { singleHole: 1000 } }, { id: 2, attributes: { doubleHole: 3500 } }] }), selectedAttributes: { modelChoice: 'doubleHole|3500' } });
    expect(page.attributeKeys()).toEqual(['modelChoice']);
    expect(page.attributeValues('modelChoice').map(v => page.attributeValue('modelChoice', v))).toEqual(['1000型', '3500型']);
    expect(page.matchingSkus().map(s => s.id)).toEqual([2]);
  });
  it('合併公克與公斤選項，保留原本規格', () => {
    const page = Object.create(ProductDetailPageComponent.prototype) as ProductDetailPageComponent;
    Object.assign(page, { product: () => ({ skus: [{ id: 1, attributes: { g: 50 } }, { id: 2, attributes: { kg: 1 } }] }), selectedAttributes: { weightChoice: 'kg|1' } });
    expect(page.attributeKeys()).toEqual(['weightChoice']);
    expect(page.attributeValues('weightChoice').map(v => page.attributeValue('weightChoice', v))).toEqual(['50g', '1kg']);
    expect(page.matchingSkus().map(s => s.id)).toEqual([2]);
  });
});

describe('商品影片連結', () => {
  it('辨識 YouTube 分享、觀看及短影片網址', () => {
    expect(youtubeVideoId('https://youtu.be/wxGvbY3i5ck')).toBe('wxGvbY3i5ck');
    expect(youtubeVideoId('https://www.youtube.com/watch?v=wxGvbY3i5ck&t=2')).toBe('wxGvbY3i5ck');
    expect(youtubeVideoId('https://youtube.com/shorts/wxGvbY3i5ck')).toBe('wxGvbY3i5ck');
  });
  it('拒絕非 YouTube 網址及無效影片編號', () => {
    expect(youtubeVideoId('https://youtube.com.example.com/watch?v=wxGvbY3i5ck')).toBeNull();
    expect(youtubeVideoId('http://youtu.be/wxGvbY3i5ck')).toBeNull();
    expect(youtubeVideoId('https://youtu.be/invalid')).toBeNull();
  });
});
