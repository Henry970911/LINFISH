import { describe, expect, it, vi } from 'vitest';
import { RecommendedProductsComponent, recommendationGroups } from './recommended-products.component';

describe('推薦商品分類', () => {
  it('從目前商品以外的兩個主分類選取', () => {
    expect(recommendationGroups('fish')).toEqual(['equipment', 'food']);
    expect(recommendationGroups('equipment')).toEqual(['fish', 'food']);
    expect(recommendationGroups('food')).toEqual(['fish', 'equipment']);
    expect(recommendationGroups('unknown')).toEqual([]);
  });
});

describe('推薦商品跑馬燈', () => {
  it('拖曳後在區塊外放開會清除暫停狀態並保留位置', () => {
    const carousel = Object.create(RecommendedProductsComponent.prototype) as any;
    const track = { scrollWidth: 1000, clientWidth: 400, scrollLeft: 120, classList: { add: vi.fn(), remove: vi.fn() }, setPointerCapture: vi.fn(), hasPointerCapture: vi.fn(() => true), releasePointerCapture: vi.fn(), matches: vi.fn(() => false) };
    Object.assign(carousel, { track, loopWidth: 800, paused: new Set(['hover', 'focus']), position: 0, lastFrame: 100, suppressClick: false });
    carousel.startDrag({ pointerType: 'mouse', button: 0, pointerId: 1, clientX: 200 });
    carousel.drag.moved = true;
    carousel.paused.add('drag');
    track.scrollLeft = 160;
    carousel.endDrag({ pointerId: 1, type: 'pointerup' });
    expect(track.scrollLeft).toBe(160);
    expect(carousel.paused.size).toBe(0);
    expect(carousel.position).toBe(160);
    expect(carousel.lastFrame).toBe(0);
    expect(track.releasePointerCapture).toHaveBeenCalledWith(1);
  });
});
