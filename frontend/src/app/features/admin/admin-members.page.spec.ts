import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminMembersPageComponent } from './admin-members.page';

describe('後台會員管理', () => {
  afterEach(() => { TestBed.inject(HttpTestingController).verify(); TestBed.resetTestingModule(); });
  const member = { id:'00000000-0000-0000-0000-000000000001', userNo:'LF1', userName:'測試會員', email:'test@example.com', userPhone:null, tier:'Regular', status:1, createdAt:'2026-01-01T00:00:00Z', deleteRequested:false };
  const page = (items: unknown[]) => ({items, total:items.length, page:1, pageSize:20});

  it('讀取真實會員清單並傳送搜尋條件', async () => {
    TestBed.configureTestingModule({ imports:[AdminMembersPageComponent], providers:[provideHttpClient(), provideHttpClientTesting()] });
    const component = TestBed.createComponent(AdminMembersPageComponent).componentInstance;
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(r => r.method==='GET' && r.url.endsWith('/admin/members')).flush(page([member]));
    await Promise.resolve();
    expect(component.members()[0].userNo).toBe('LF1');
    component.keyword='魚'; component.tier='VIP'; component.status='1'; component.search();
    const query = http.expectOne(r => r.method==='GET' && r.url.endsWith('/admin/members'));
    expect(query.request.params.get('q')).toBe('魚');
    expect(query.request.params.get('tier')).toBe('VIP');
    expect(query.request.params.get('status')).toBe('1');
    query.flush(page([])); await Promise.resolve();
    expect(component.members()).toEqual([]);
  });

  it('停用前確認並傳送預期狀態，完成後重新讀取', async () => {
    TestBed.configureTestingModule({ imports:[AdminMembersPageComponent], providers:[provideHttpClient(), provideHttpClientTesting()] });
    const component = TestBed.createComponent(AdminMembersPageComponent).componentInstance;
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(r => r.method==='GET').flush(page([member])); await Promise.resolve();
    const dialog = {showModal:vi.fn(),close:vi.fn()} as unknown as HTMLDialogElement;
    component.prepare(member, 'status', dialog);
    expect(component.confirmationText()).toContain('現有登入也會失效');
    const change = component.confirm(dialog);
    const request = http.expectOne(r => r.method==='PATCH' && r.url.endsWith('/status'));
    expect(request.request.body).toEqual({status:0,expectedStatus:1});
    request.flush(null); await Promise.resolve();
    http.expectOne(r => r.method==='GET').flush(page([{...member,status:0}]));
    await change;
    expect(component.members()[0].status).toBe(0);
    expect(dialog.close).toHaveBeenCalledOnce();
  });
});
