import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service';

describe('登入工作階段', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
  });
  afterEach(() => { TestBed.inject(HttpTestingController).verify(); TestBed.resetTestingModule(); sessionStorage.clear(); });

  const response = () => ({
    accessToken: 'test-token',
    expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    sessionExpiresAt: new Date(Date.now() + 8 * 60 * 60_000).toISOString(),
    idleTimeoutMinutes: 60,
    member: { memberTier: 'member', userNo: 'LF0001' },
  });

  it('沒有分頁登入標記時不使用 Cookie 自動登入', async () => {
    const auth = TestBed.inject(AuthService);
    await Promise.resolve();
    expect(await auth.getSession()).toBeNull();
    TestBed.inject(HttpTestingController).expectNone(r => r.url.endsWith('/auth/refresh'));
  });

  it('登入後保留重新整理所需標記，登出立即清除', async () => {
    const auth = TestBed.inject(AuthService);
    await Promise.resolve();
    const http = TestBed.inject(HttpTestingController);
    const login = auth.signIn('a@example.com', 'password');
    http.expectOne(r => r.url.endsWith('/auth/login')).flush(response());
    await login;
    expect(auth.isAuthenticated()).toBe(true);
    expect(sessionStorage.getItem('linfish.auth.tab')).toBe('1');
    const logout = auth.signOut();
    expect(auth.isAuthenticated()).toBe(false);
    expect(sessionStorage.getItem('linfish.auth.tab')).toBeNull();
    http.expectOne(r => r.url.endsWith('/auth/logout')).flush(null);
    await logout;
    expect(await auth.getSession()).toBeNull();
  });

  it('登出期間完成的更新請求不會恢復登入', async () => {
    const auth = TestBed.inject(AuthService);
    await Promise.resolve();
    const http = TestBed.inject(HttpTestingController);
    const login = auth.signIn('a@example.com', 'password');
    http.expectOne(r => r.url.endsWith('/auth/login')).flush(response());
    await login;
    const refresh = auth.refreshSession();
    const refreshRequest = http.expectOne(r => r.url.endsWith('/auth/refresh'));
    const logout = auth.signOut();
    refreshRequest.flush(response());
    expect(await refresh).toBeNull();
    await Promise.resolve();
    http.expectOne(r => r.url.endsWith('/auth/logout')).flush(null);
    await logout;
    expect(auth.isAuthenticated()).toBe(false);
    expect(await auth.getSession()).toBeNull();
  });

  it('同一分頁重新整理時可透過 Cookie 恢復登入', async () => {
    sessionStorage.setItem('linfish.auth.tab', '1');
    sessionStorage.setItem('linfish.auth.member', 'LF0001');
    sessionStorage.setItem('linfish.auth.activity', String(Date.now()));
    const auth = TestBed.inject(AuthService);
    await Promise.resolve();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(r => r.url.endsWith('/auth/refresh')).flush(response());
    await auth.refreshSession();
    expect(auth.isAuthenticated()).toBe(true);
    const logout = auth.signOut();
    http.expectOne(r => r.url.endsWith('/auth/logout')).flush(null);
    await logout;
  });

  it('閒置超過一小時後不再提供憑證', async () => {
    const auth = TestBed.inject(AuthService);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await Promise.resolve();
    const http = TestBed.inject(HttpTestingController);
    const login = auth.signIn('a@example.com', 'password');
    http.expectOne(r => r.url.endsWith('/auth/login')).flush(response());
    await login;
    sessionStorage.setItem('linfish.auth.activity', String(Date.now() - 60 * 60_000 - 1));
    const result = auth.getSession();
    expect(auth.isAuthenticated()).toBe(false);
    http.expectOne(r => r.url.endsWith('/auth/logout')).flush(null);
    expect(await result).toBeNull();
  });
});
