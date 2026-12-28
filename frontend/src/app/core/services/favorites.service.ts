import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';

export interface FavoriteItem {
  productId: number;
  name: string;
  group: string;
  available: boolean;
  image: string | null;
  price: number | null;
  hasOptions: boolean;
}

@Injectable({ providedIn: 'root' })
export class FavoritesService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private generation = 0;
  private identityVersion = 0;
  readonly items = signal<FavoriteItem[]>([]);
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly error = signal('');
  readonly pending = signal<Set<number>>(new Set());
  readonly count = computed(() => this.items().length);

  constructor() {
    effect(() => {
      const member = this.auth.currentMember();
      const loggedIn = this.auth.isAuthenticated();
      this.identityVersion++;
      this.generation++;
      this.items.set([]);
      this.pending.set(new Set());
      this.error.set('');
      this.loaded.set(false);
      this.loading.set(false);
      if (loggedIn && member && member.memberTier.toLowerCase() !== 'admin') void this.load();
    });
  }

  has(id: number): boolean { return this.items().some(item => item.productId === id); }
  isPending(id: number): boolean { return this.pending().has(id); }

  async load(): Promise<void> {
    const memberNo = this.auth.currentMember()?.userNo;
    if (!this.auth.isAuthenticated() || !memberNo) return;
    const generation = ++this.generation;
    this.loading.set(true);
    this.error.set('');
    try {
      const items = await firstValueFrom(this.http.get<FavoriteItem[]>(`${environment.apiBaseUrl}/favorites`));
      if (generation !== this.generation || this.auth.currentMember()?.userNo !== memberNo) return;
      this.items.set(items);
      this.loaded.set(true);
    } catch {
      if (generation === this.generation) this.error.set('收藏清單暫時無法載入，請稍後重試。');
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }

  async toggle(id: number): Promise<void> {
    if (this.isPending(id) || this.loading() || !this.loaded()) return;
    const memberNo = this.auth.currentMember()?.userNo;
    const identityVersion = this.identityVersion;
    if (!this.auth.isAuthenticated() || !memberNo) throw new Error('請先登入會員。');
    const removing = this.has(id);
    this.pending.update(ids => new Set(ids).add(id));
    try {
      const url = `${environment.apiBaseUrl}/favorites/${id}`;
      await firstValueFrom(removing ? this.http.delete(url) : this.http.put(url, {}));
      if (identityVersion !== this.identityVersion || !this.auth.isAuthenticated() || this.auth.currentMember()?.userNo !== memberNo) return;
      await this.load();
    } catch {
      if (identityVersion === this.identityVersion && this.auth.currentMember()?.userNo === memberNo) throw new Error('收藏操作未完成，請稍後重試。');
    } finally {
      if (identityVersion === this.identityVersion && this.auth.currentMember()?.userNo === memberNo)
        this.pending.update(ids => { const next = new Set(ids); next.delete(id); return next; });
    }
  }
}
