import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RetryImageDirective } from './retry-image.directive';

@Component({standalone:true,imports:[RetryImageDirective],template:'<img [appRetryImage]="url()" (imageUnavailable)="failed = true" />'})
class TestImageComponent { url=signal('/test.webp'); failed=false; }

describe('商品圖片載入失敗', () => {
  afterEach(() => { vi.useRealTimers(); TestBed.resetTestingModule(); });
  it('重試兩次後顯示替代畫面', () => {
    vi.useFakeTimers();
    const fixture=TestBed.createComponent(TestImageComponent); fixture.detectChanges();
    const image=fixture.nativeElement.querySelector('img') as HTMLImageElement;
    image.dispatchEvent(new Event('error')); vi.advanceTimersByTime(1500);
    expect(image.getAttribute('src')).toBe('/test.webp');
    image.dispatchEvent(new Event('error')); vi.advanceTimersByTime(3000);
    expect(fixture.componentInstance.failed).toBe(false);
    image.dispatchEvent(new Event('error'));
    expect(fixture.componentInstance.failed).toBe(true);
    fixture.destroy();
  });
  it('圖片網址變更時不再重試舊網址', () => {
    vi.useFakeTimers();
    const fixture=TestBed.createComponent(TestImageComponent); fixture.detectChanges();
    const image=fixture.nativeElement.querySelector('img') as HTMLImageElement;
    image.dispatchEvent(new Event('error'));
    fixture.componentInstance.url.set('/new.webp'); fixture.detectChanges();
    vi.advanceTimersByTime(1500);
    expect(image.getAttribute('src')).toBe('/new.webp');
    fixture.destroy();
  });
});
