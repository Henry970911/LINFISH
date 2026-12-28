import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuthService } from './auth.service';
import { FavoritesService } from './favorites.service';

describe('會員商品收藏', () => {
  const member = signal<{userNo:string;memberTier:string} | null>(null);
  const authenticated = signal(false);
  beforeEach(() => {
    member.set(null); authenticated.set(false);
    TestBed.configureTestingModule({providers:[
      provideHttpClient(), provideHttpClientTesting(),
      {provide:AuthService, useValue:{currentMember:member,isAuthenticated:authenticated}},
    ]});
  });
  afterEach(() => { TestBed.inject(HttpTestingController).verify(); TestBed.resetTestingModule(); });

  it('會員可加入及取消收藏，並以後端結果更新清單', async () => {
    const favorites = TestBed.inject(FavoritesService);
    const http = TestBed.inject(HttpTestingController);
    member.set({userNo:'LF1',memberTier:'Regular'}); authenticated.set(true); TestBed.tick();
    http.expectOne(r=>r.method==='GET' && r.url.endsWith('/favorites')).flush([]);
    await Promise.resolve();
    const added = favorites.toggle(12);
    http.expectOne(r=>r.method==='PUT' && r.url.endsWith('/favorites/12')).flush(null);
    await Promise.resolve();
    http.expectOne(r=>r.method==='GET' && r.url.endsWith('/favorites')).flush([{productId:12,name:'魚',group:'FISI',available:true,image:null,price:100,hasOptions:true}]);
    await added;
    expect(favorites.has(12)).toBe(true);
    const removed = favorites.toggle(12);
    http.expectOne(r=>r.method==='DELETE' && r.url.endsWith('/favorites/12')).flush(null);
    await Promise.resolve();
    http.expectOne(r=>r.method==='GET' && r.url.endsWith('/favorites')).flush([]);
    await removed;
    expect(favorites.count()).toBe(0);
  });

  it('登出時清除收藏，舊請求不能把資料寫回', async () => {
    const favorites = TestBed.inject(FavoritesService);
    const http = TestBed.inject(HttpTestingController);
    member.set({userNo:'LF1',memberTier:'Regular'}); authenticated.set(true); TestBed.tick();
    const request = http.expectOne(r=>r.url.endsWith('/favorites'));
    authenticated.set(false); member.set(null); TestBed.tick();
    request.flush([{productId:12,name:'魚',group:'FISI',available:true,image:null,price:100,hasOptions:true}]);
    await Promise.resolve();
    expect(favorites.items()).toEqual([]);
  });

  it('同一會員重新登入後重新載入後端收藏', async () => {
    const favorites = TestBed.inject(FavoritesService);
    const http = TestBed.inject(HttpTestingController);
    const saved = [{productId:12,name:'魚',group:'FISI',available:true,image:null,price:100,hasOptions:true}];
    member.set({userNo:'LF1',memberTier:'Regular'}); authenticated.set(true); TestBed.tick();
    http.expectOne(r=>r.method==='GET' && r.url.endsWith('/favorites')).flush(saved);
    await Promise.resolve();
    authenticated.set(false); member.set(null); TestBed.tick();
    expect(favorites.items()).toEqual([]);
    member.set({userNo:'LF1',memberTier:'Regular'}); authenticated.set(true); TestBed.tick();
    http.expectOne(r=>r.method==='GET' && r.url.endsWith('/favorites')).flush(saved);
    await Promise.resolve();
    expect(favorites.has(12)).toBe(true);
  });

  it('收藏失敗時不會顯示為已收藏', async () => {
    const favorites = TestBed.inject(FavoritesService);
    const http = TestBed.inject(HttpTestingController);
    member.set({userNo:'LF1',memberTier:'Regular'}); authenticated.set(true); TestBed.tick();
    http.expectOne(r=>r.method==='GET' && r.url.endsWith('/favorites')).flush([]);
    await Promise.resolve();
    const result = favorites.toggle(99);
    http.expectOne(r=>r.method==='PUT' && r.url.endsWith('/favorites/99')).flush({}, {status:404,statusText:'Not Found'});
    await expect(result).rejects.toThrow();
    expect(favorites.has(99)).toBe(false);
    expect(favorites.isPending(99)).toBe(false);
  });
});
