import { DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

interface AdminMember {
  id: string; userNo: string; userName: string; userPhone: string | null;
  email: string | null; tier: string; status: number; createdAt: string; deleteRequested: boolean;
}
interface MemberPage { items: AdminMember[]; total: number; page: number; pageSize: number; }
interface PendingChange { member: AdminMember; kind: 'tier' | 'status'; }

@Component({
  selector: 'app-admin-members-page', standalone: true, imports: [DatePipe, FormsModule],
  template: `
    <div class="admin-page-head"><div><h1>會員管理</h1></div></div>
    <section class="admin-card members-card">
      <p class="members-description">查看會員資料，管理會員等級與帳號狀態。</p>
      <form class="members-filters" (ngSubmit)="search()">
        <label>搜尋會員<input name="keyword" [(ngModel)]="keyword" maxlength="100" placeholder="姓名、會員編號、Email 或電話" /></label>
        <label>會員等級<select name="tier" [(ngModel)]="tier"><option value="">全部等級</option><option value="Regular">一般會員</option><option value="VIP">VIP 會員</option></select></label>
        <label>帳號狀態<select name="status" [(ngModel)]="status"><option value="">全部狀態</option><option value="1">啟用</option><option value="0">不啟用</option></select></label>
        <button class="admin-primary-btn" type="submit" [disabled]="loading()">搜尋</button>
      </form>
      @if (message()) { <p class="members-message" role="status">{{ message() }}</p> }
      @if (error()) { <p class="members-error" role="alert">{{ error() }}</p> }
      <p class="members-count">共 {{ total() }} 位會員</p>
      @if (loading()) { <p>正在讀取會員資料…</p> }
      @else if (!members().length && !error()) { <p class="members-empty">沒有符合條件的會員。</p> }
      @else if (members().length) {
        <div class="members-table-wrap"><table class="members-table">
          <thead><tr><th>會員編號</th><th>姓名</th><th>Email</th><th>電話</th><th>會員等級</th><th>帳號狀態</th><th>加入日期</th><th>操作</th></tr></thead>
          <tbody>
            @for (member of members(); track member.id) {
              <tr>
                <td>{{ member.userNo }}</td><td>{{ member.userName }}</td><td>{{ member.email || '—' }}</td><td>{{ member.userPhone || '—' }}</td>
                <td><span class="member-tier" [class.tier-admin]="member.tier.toLowerCase() === 'admin'" [class.tier-regular]="member.tier.toLowerCase() === 'regular'" [class.tier-vip]="member.tier.toLowerCase() === 'vip'">{{ tierLabel(member.tier) }}</span></td>
                <td><span class="member-status" [class.is-inactive]="member.status !== 1 || member.deleteRequested">{{ statusLabel(member) }}</span></td>
                <td>{{ member.createdAt | date:'yyyy/MM/dd' }}</td>
                <td><div class="members-actions">
                  @if (canManageTier(member)) {
                  <button type="button" [disabled]="busy() || member.deleteRequested" (click)="prepare(member, 'tier', confirmDialog)">{{ member.tier === 'VIP' ? '設為一般' : '設為 VIP' }}</button>
                  <button type="button" [disabled]="busy() || member.deleteRequested || !canManageTier(member) || (member.status !== 0 && member.status !== 1)" (click)="prepare(member, 'status', confirmDialog)">{{ member.status === 1 ? '停用' : '啟用' }}</button>
                  } @else { <span>—</span> }
                </div></td>
              </tr>
            }
          </tbody>
        </table></div>
        <div class="members-pagination">
          <button type="button" [disabled]="page() <= 1 || loading()" (click)="changePage(-1)">上一頁</button>
          <span>第 {{ page() }} / {{ totalPages() }} 頁</span>
          <button type="button" [disabled]="page() >= totalPages() || loading()" (click)="changePage(1)">下一頁</button>
        </div>
      }
    </section>
    <dialog #confirmDialog class="members-dialog" aria-labelledby="members-dialog-title" aria-describedby="members-dialog-text">
      <h2 id="members-dialog-title">確認修改會員</h2>
      <p id="members-dialog-text">{{ confirmationText() }}</p>
      <div><button type="button" class="admin-secondary-btn" [disabled]="busy()" (click)="confirmDialog.close()">取消</button><button type="button" class="admin-primary-btn" [disabled]="busy()" (click)="confirm(confirmDialog)">{{ busy() ? '處理中…' : '確認' }}</button></div>
    </dialog>
  `,
  styles: [`
    .members-card { display:grid; gap:16px; }
    .members-description { margin: 0; color: #6d7d7d; font-size: 12px; }
    .members-filters { display:grid; grid-template-columns:minmax(220px,2fr) 1fr 1fr auto; gap:12px; align-items:end; }
    .members-filters label { display:grid; gap:7px; font-size:12px; font-weight:700; }
    .members-filters input, .members-filters select { min-height:42px; width:100%; padding:8px 10px; border:1px solid #d9e2dd; border-radius:8px; background:#fff; }
    .members-count, .members-message, .members-error { margin:0; font-size:13px; }
    .members-message { color:#26774d; } .members-error { color:#a73535; }
    .members-table-wrap { overflow-x:auto; }
    .members-table { width:100%; min-width:1050px; border-collapse:collapse; text-align:left; font-size:13px; }
    .members-table th, .members-table td { padding:14px 10px; border-bottom:1px solid #e5ebe8; vertical-align:middle; }
    .members-table th { color:#647c75; font-weight:700; background:#f7faf8; }
    .member-tier { display:inline-flex; align-items:center; padding:4px 10px; border:1px solid #d7e1dc; border-radius:999px; background:#f7faf8; color:#506d62; font-weight:700; white-space:nowrap; }
    .tier-admin { color:#a83c39; border-color:#e8b8b1; background:#fff4f2; }
    .tier-regular { color:#26784c; border-color:#a8d9bc; background:#eff9f2; }
    .tier-vip { color:#a75b16; border-color:#ecc28d; background:#fff7ea; }
    .member-status { display:inline-block; padding:4px 9px; border:1px solid #bde2ca; border-radius:999px; background:#e6f5eb; color:#26784c; white-space:nowrap; }
    .member-status.is-inactive { border-color:#e8b8b1; background:#fff4f2; color:#a83c39; }
    .members-actions { display:flex; gap:8px; white-space:nowrap; }
    .members-actions button, .members-pagination button { padding:7px 10px; border:1px solid #d1dfd8; border-radius:7px; background:#fff; color:#164d4e; cursor:pointer; }
    button:disabled { opacity:.5; cursor:not-allowed; }
    .members-pagination { display:flex; justify-content:flex-end; align-items:center; gap:14px; font-size:12px; }
    .members-empty { color:#647c75; }
    .members-dialog { width:min(440px,calc(100% - 32px)); padding:28px; border:0; border-radius:16px; box-shadow:0 24px 70px #17231e40; }
    .members-dialog::backdrop { background:#17231e99; backdrop-filter:blur(4px); }
    .members-dialog h2 { margin:0 0 14px; font-size:20px; }
    .members-dialog p { line-height:1.7; }
    .members-dialog > div { display:flex; justify-content:flex-end; gap:10px; margin-top:22px; }
    @media(max-width:800px) { .members-filters { grid-template-columns:1fr 1fr; } .members-filters label:first-child { grid-column:1/-1; } }
    @media(max-width:480px) { .members-filters { grid-template-columns:1fr; } .members-filters label:first-child { grid-column:auto; } }
  `],
})
export class AdminMembersPageComponent {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/admin/members`;
  private loadVersion = 0;
  readonly members = signal<AdminMember[]>([]);
  readonly total = signal(0); readonly page = signal(1); readonly pageSize = 20;
  readonly loading = signal(false); readonly busy = signal(false);
  readonly message = signal(''); readonly error = signal('');
  readonly pending = signal<PendingChange | null>(null);
  keyword = ''; tier = ''; status = '';

  constructor() { void this.load(); }
  totalPages(): number { return Math.max(1, Math.ceil(this.total() / this.pageSize)); }
  tierLabel(tier: string): string { switch (tier?.toLowerCase()) { case 'admin': return '管理員'; case 'vip': return 'VIP 會員'; case 'regular': return '一般會員'; default: return tier || '未設定'; } }
  statusLabel(member: AdminMember): string { return member.deleteRequested ? '申請刪除中' : member.status === 1 ? '啟用' : member.status === 0 ? '不啟用' : `狀態 ${member.status}`; }
  canManageTier(member: AdminMember): boolean { return member.tier === 'Regular' || member.tier === 'VIP'; }
  search(): void { this.page.set(1); this.message.set(''); void this.load(); }
  changePage(delta: number): void { this.page.update(page => Math.min(this.totalPages(), Math.max(1, page + delta))); void this.load(); }
  async load(): Promise<void> {
    const version = ++this.loadVersion; this.loading.set(true); this.error.set('');
    const params: Record<string, string> = { page: String(this.page()) };
    if (this.keyword.trim()) params['q'] = this.keyword.trim();
    if (this.tier) params['tier'] = this.tier;
    if (this.status) params['status'] = this.status;
    try {
      const result = await firstValueFrom(this.http.get<MemberPage>(this.base, {params}));
      if (version !== this.loadVersion) return;
      this.total.set(result.total);
      if (result.page > this.totalPages()) { this.page.set(this.totalPages()); await this.load(); return; }
      this.members.set(result.items);
    } catch {
      if (version === this.loadVersion) { this.members.set([]); this.error.set('會員資料無法載入，請稍後重試。'); }
    } finally { if (version === this.loadVersion) this.loading.set(false); }
  }
  prepare(member: AdminMember, kind: PendingChange['kind'], dialog: HTMLDialogElement): void { this.pending.set({member, kind}); dialog.showModal(); }
  confirmationText(): string {
    const change = this.pending(); if (!change) return '';
    const name = change.member.userName || change.member.userNo;
    if (change.kind === 'tier') return `確定將「${name}」設為${change.member.tier === 'VIP' ? '一般會員' : 'VIP 會員'}？`;
    return change.member.status === 1 ? `確定停用「${name}」？停用後該會員將無法登入，現有登入也會失效。` : `確定重新啟用「${name}」？`;
  }
  async confirm(dialog: HTMLDialogElement): Promise<void> {
    const change = this.pending(); if (!change || this.busy()) return;
    this.busy.set(true); this.error.set(''); this.message.set('');
    const { member, kind } = change;
    const body = kind === 'tier' ? {tier: member.tier === 'VIP' ? 'Regular' : 'VIP', expectedTier: member.tier}
      : {status: member.status === 1 ? 0 : 1, expectedStatus: member.status};
    try {
      await firstValueFrom(this.http.patch(`${this.base}/${member.id}/${kind}`, body));
      dialog.close(); this.pending.set(null); this.message.set('會員資料已更新。');
      if (kind === 'status' && this.status) this.status = '';
      await this.load();
    } catch (error) {
      dialog.close(); this.pending.set(null);
      await this.load();
      this.error.set(error instanceof HttpErrorResponse && error.error?.message ? error.error.message : '會員資料更新失敗，請稍後重試。');
    } finally { this.busy.set(false); }
  }
}
