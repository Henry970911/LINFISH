import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import type { MemberProfile } from './member.service';

export interface AuthResponse {
  accessToken: string;
  expiresAt: string;
  sessionExpiresAt: string;
  idleTimeoutMinutes: number;
  member: MemberProfile;
}

export interface RegisterResponse {
  message: string;
  member: MemberProfile;
}

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  // Access Token 只保存在記憶體，不寫入 localStorage，降低 XSS 竊取風險。
  private session: AuthResponse | null = null;
  private refreshPromise: Promise<AuthResponse | null> | null = null;
  private sessionVersion = 0;
  private readonly tabKey = 'linfish.auth.tab';
  private readonly activityKey = 'linfish.auth.activity';
  private readonly idleKey = 'linfish.auth.idle';
  private readonly memberKey = 'linfish.auth.member';
  private readonly logoutKey = 'linfish.auth.logout';
  private lastServerActivityAt = 0;

  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private absoluteTimer: ReturnType<typeof setTimeout> | null = null;
  private lastActivityResetAt = 0;
  private redirectingAfterExpiry = false;

  private idleTimeoutMs = Number(sessionStorage.getItem('linfish.auth.idle')) || 60 * 60 * 1000;
  private readonly activityEvents = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;

  readonly isAuthenticated = signal(false);
  readonly currentMember = signal<MemberProfile | null>(null);

  updateMemberProfile(member: MemberProfile): void {
    if (!this.session || !this.isAuthenticated() || this.session.member.userNo !== member.userNo) return;
    this.session = { ...this.session, member };
    this.currentMember.set(member);
  }

  constructor() {
    // 清除舊版曾寫入 localStorage 的 JWT；正式流程不再使用該資料。
    localStorage.removeItem('linfish.auth.session');

    for (const eventName of this.activityEvents) {
      window.addEventListener(eventName, this.handleActivity, { passive: true });
    }
    window.addEventListener('storage', (event) => {
      if (event.key === this.logoutKey) {
        this.sessionVersion++;
        sessionStorage.removeItem(this.tabKey);
        sessionStorage.removeItem(this.activityKey);
        sessionStorage.removeItem(this.idleKey);
        sessionStorage.removeItem(this.memberKey);
        this.clearSession();
        if (this.isProtectedPage()) void this.router.navigate(['/login'], { replaceUrl: true });
      }
    });
    window.addEventListener('pageshow', (event) => {
      if (event.persisted && this.isProtectedPage()) {
        if (!this.hasTabSession() || this.idleExpired()) {
          this.sessionVersion++;
          this.clearSession();
          window.location.replace('/login');
        } else {
          // 從瀏覽器快取返回時重新載入，由路由守衛重新驗證。
          window.location.reload();
        }
      }
    });

    // 延後到服務建構完成後再恢復 Session，避免 HttpClient 攔截器循環注入。
    queueMicrotask(() => void this.restoreSession());
  }

  async forgotPassword(email: string): Promise<void> { await firstValueFrom(this.http.post(`${environment.apiBaseUrl}/auth/forgot-password`, { email })); }
  async resetPassword(token: string, password: string): Promise<void> { await firstValueFrom(this.http.post(`${environment.apiBaseUrl}/auth/reset-password`, { token, password })); }

  async signUp(name: string, email: string, password: string, phone = ''): Promise<RegisterResponse> {
    const response = await firstValueFrom(
      this.http.post<RegisterResponse>(
        `${environment.apiBaseUrl}/auth/register`,
        {
          name: name.trim(),
          email: email.trim().toLowerCase(),
          password,
          phone: phone.trim(),
        },
        { withCredentials: true },
      ),
    );

    // 註冊不等於登入；若瀏覽器留有舊 Session，註冊成功後一併撤銷。
    await this.signOut();
    return response;
  }

  async signIn(email: string, password: string): Promise<AuthResponse> {
    const version = ++this.sessionVersion;
    const response = await firstValueFrom(
      this.http.post<AuthResponse>(
        `${environment.apiBaseUrl}/auth/login`,
        {
          email: email.trim().toLowerCase(),
          password,
        },
        { withCredentials: true },
      ),
    );

    if (version !== this.sessionVersion) throw new Error('登入狀態已變更，請重新登入。');
    sessionStorage.setItem(this.tabKey, '1');
    sessionStorage.setItem(this.memberKey, response.member.userNo);
    sessionStorage.setItem(this.activityKey, String(Date.now()));
    this.lastServerActivityAt = Date.now();
    this.saveSession(response);
    return response;
  }

  async getSession(): Promise<AuthResponse | null> {
    if (!this.hasTabSession()) return null;
    if (this.idleExpired()) {
      await this.handleExpiredSession();
      return null;
    }
    if (this.session && !this.isExpired(this.session.expiresAt)) {
      return this.session;
    }

    return this.refreshSession();
  }

  async getAccessToken(): Promise<string | null> {
    const currentSession = await this.getSession();
    return currentSession?.accessToken ?? null;
  }

  async refreshSession(): Promise<AuthResponse | null> {
    if (!this.hasTabSession() || this.idleExpired()) return null;
    // 多個 API 同時收到 401 時只允許一個 Refresh 請求，避免 Token 輪替競爭。
    if (this.refreshPromise) {
      return this.refreshPromise;
    }

    this.refreshPromise = this.requestRefresh().finally(() => {
      this.refreshPromise = null;
    });

    return this.refreshPromise;
  }

  async signOut(): Promise<void> {
    const pendingRefresh = this.refreshPromise;
    this.sessionVersion++;
    sessionStorage.removeItem(this.tabKey);
    sessionStorage.removeItem(this.activityKey);
    sessionStorage.removeItem(this.idleKey);
    sessionStorage.removeItem(this.memberKey);
    this.clearSession();
    localStorage.setItem(this.logoutKey, String(Date.now()) + Math.random().toString(36));
    try {
      if (pendingRefresh) await pendingRefresh;
      await firstValueFrom(
        this.http.post(`${environment.apiBaseUrl}/auth/logout`, {}, { withCredentials: true }),
      );
    } catch {
      // 即使網路中斷，前端仍必須立即清除記憶體中的 Access Token。
    }
  }

  async handleExpiredSession(): Promise<void> {
    if (this.redirectingAfterExpiry) {
      return;
    }

    this.redirectingAfterExpiry = true;
    if (this.hasTabSession()) await this.signOut();
    else this.clearSession();
    await this.router.navigate(['/login'], {
      queryParams: { expired: '1' },
    });
    this.redirectingAfterExpiry = false;
  }

  private async restoreSession(): Promise<void> {
    if (!this.hasTabSession()) return;
    if (this.idleExpired()) { await this.handleExpiredSession(); return; }
    await this.refreshSession();
  }

  private async requestRefresh(): Promise<AuthResponse | null> {
    const version = this.sessionVersion;
    try {
      const response = await firstValueFrom(
        this.http.post<AuthResponse>(
          `${environment.apiBaseUrl}/auth/refresh`,
          {},
          { withCredentials: true },
        ),
      );

      if (version !== this.sessionVersion || !this.hasTabSession()) return null;
      if (!response.member.userNo || response.member.userNo !== sessionStorage.getItem(this.memberKey)) {
        this.sessionVersion++;
        sessionStorage.removeItem(this.tabKey);
        sessionStorage.removeItem(this.activityKey);
        sessionStorage.removeItem(this.idleKey);
        sessionStorage.removeItem(this.memberKey);
        this.clearSession();
        return null;
      }
      this.lastServerActivityAt = Date.now();
      this.saveSession(response);
      return response;
    } catch {
      if (version === this.sessionVersion) this.clearSession();
      return null;
    }
  }

  private saveSession(response: AuthResponse): void {
    this.session = response;
    this.isAuthenticated.set(true);
    this.currentMember.set(response.member);
    if (Number.isFinite(response.idleTimeoutMinutes) && response.idleTimeoutMinutes > 0) {
      this.idleTimeoutMs = response.idleTimeoutMinutes * 60 * 1000;
      sessionStorage.setItem(this.idleKey, String(this.idleTimeoutMs));
    }
    this.redirectingAfterExpiry = false;
    this.scheduleIdleLogout();
    this.scheduleAbsoluteLogout(response.sessionExpiresAt);
  }

  private clearSession(): void {
    this.session = null;
    this.isAuthenticated.set(false);
    this.currentMember.set(null);
    this.clearTimer('idle');
    this.clearTimer('absolute');
  }

  private readonly handleActivity = (): void => {
    if (!this.session) {
      return;
    }
    if (this.idleExpired()) { void this.handleExpiredSession(); return; }

    // scroll 等事件可能高頻觸發，每秒最多重設一次計時器。
    const now = Date.now();
    if (now - this.lastActivityResetAt < 1000) {
      return;
    }

    this.lastActivityResetAt = now;
    sessionStorage.setItem(this.activityKey, String(now));
    this.scheduleIdleLogout();
    if (now - this.lastServerActivityAt >= 5 * 60 * 1000) void this.refreshSession();
  };

  private scheduleIdleLogout(): void {
    this.clearTimer('idle');
    const lastActivity = Number(sessionStorage.getItem(this.activityKey));
    const remaining = Math.max(0, lastActivity + this.idleTimeoutMs - Date.now());
    this.idleTimer = setTimeout(() => {
      void this.handleExpiredSession();
    }, remaining);
  }

  private scheduleAbsoluteLogout(sessionExpiresAt: string): void {
    this.clearTimer('absolute');

    const remainingMs = new Date(sessionExpiresAt).getTime() - Date.now();
    if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
      void this.handleExpiredSession();
      return;
    }

    this.absoluteTimer = setTimeout(() => {
      void this.handleExpiredSession();
    }, remainingMs);
  }

  private clearTimer(timer: 'idle' | 'absolute'): void {
    const timerId = timer === 'idle' ? this.idleTimer : this.absoluteTimer;

    if (timerId) {
      clearTimeout(timerId);
    }

    if (timer === 'idle') {
      this.idleTimer = null;
    } else {
      this.absoluteTimer = null;
    }
  }

  private isExpired(expiresAt: string): boolean {
    const expiresAtMs = new Date(expiresAt).getTime();
    return !Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now();
  }

  private hasTabSession(): boolean { return sessionStorage.getItem(this.tabKey) === '1'; }
  private idleExpired(): boolean {
    const last = Number(sessionStorage.getItem(this.activityKey));
    return !Number.isFinite(last) || last <= 0 || Date.now() - last >= this.idleTimeoutMs;
  }
  private isProtectedPage(): boolean {
    return /^\/(account|admin)(\/|$)/.test(window.location.pathname) || window.location.pathname === '/checkout';
  }
}
