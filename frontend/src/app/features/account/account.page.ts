import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { MemberProfile, MemberService, VipProgress } from '../../core/services/member.service';
import { OrderService, OrderSummary } from '../../core/services/order.service';
import { orderStatusName } from './order-status';
import { FavoritesService } from '../../core/services/favorites.service';
import { ProductCardComponent } from '../../shared/components/product-card.component';
import { Product } from '../../core/models/store.models';

@Component({
  selector: 'app-account-page',
  standalone: true,
  imports: [CurrencyPipe, DatePipe, FormsModule, RouterLink, RouterLinkActive, ProductCardComponent],
  template: `
    <section class="account-hero">
      <div class="container">
        <div>
          <span class="eyebrow eyebrow--light">我的會員中心</span>
          <h1>{{ sectionTitle }}</h1>
          <p>照顧好魚缸，也照顧好每一次選擇。</p>
        </div>
        <div class="member-card">
          <small>MEMBER SINCE {{ memberSince }}</small>
          <b>{{ tierLabel }}</b>
          <span>會員編號：{{ member?.userNo || '讀取中' }}</span>
          @if (member && (member.memberTier === 'Regular' || member.memberTier === 'VIP')) {
            <div class="member-progress">
              @if (vipProgress; as progress) {
                <div class="member-progress__heading"><span>{{ progress.year }} 年度消費</span><strong>{{ progress.amount | currency: 'TWD' : 'NT$' : '1.0-2' }}</strong></div>
                <div class="member-progress__track" role="progressbar" aria-label="年度 VIP 消費進度" [attr.aria-valuenow]="progressPercent" aria-valuemin="0" aria-valuemax="100" [attr.aria-valuetext]="progress.amount + ' 元，VIP 門檻 ' + progress.threshold + ' 元'">
                  <div class="member-progress__fill" [style.width.%]="progressPercent"></div>
                </div>
                @if (member.memberTier === 'Regular') {
                  <p>距離 VIP 還差 {{ remainingToVip | currency: 'TWD' : 'NT$' : '1.0-2' }}</p>
                } @else {
                  <p>VIP 會員年度累計消費</p>
                }
                <small>已付款商品金額，扣除退款，不含運費</small>
              } @else if (vipProgressError) {
                <p role="status">年度消費暫時無法讀取。 <button type="button" (click)="loadVipProgress()">重新載入</button></p>
              } @else {
                <p>正在讀取年度消費…</p>
              }
            </div>
          }
        </div>
      </div>
    </section>

    <div class="container account-layout">
      <aside class="account-sidebar">
        <div class="account-person">
          <span>{{ memberInitial }}</span>
          <div>
            <b>{{ displayName }}</b>
            <small>{{ member?.email || '正在讀取會員資料…' }}</small>
          </div>
        </div>
        <nav>
          <a
            routerLink="/account"
            routerLinkActive="active"
            [routerLinkActiveOptions]="{ exact: true }"
            >帳戶總覽</a
          >
          <a routerLink="/account/orders" routerLinkActive="active">訂單紀錄</a>
          <a routerLink="/account/profile" routerLinkActive="active">個人資料</a>
          <a routerLink="/account/favorites" routerLinkActive="active">收藏清單</a>
          <button type="button" (click)="logout()">登出帳戶</button>
        </nav>
      </aside>

      <main class="account-main">
        @if (loading) {
          <div class="account-panel"><p>正在讀取會員資料…</p></div>
        } @else if (errorMessage) {
          <div class="account-panel">
            <p class="account-error">{{ errorMessage }}</p>
          </div>
        } @else if (section === 'overview') {
          <div class="account-heading">
            <span class="eyebrow">OVERVIEW</span>
            <h2>帳戶總覽</h2>
          </div>
          <div class="account-stats">
            <div>
              <span>進行中訂單</span><b>{{ activeOrderCount }}</b
              ><a routerLink="/account/orders">查看訂單 →</a>
            </div>
            <div>
              <span>收藏商品</span><b>{{ favorites.loaded() ? favorites.count() : '—' }}</b><a routerLink="/account/favorites">查看收藏 →</a>
            </div>
            <div>
              <span>會員狀態</span><b>{{ member?.status === 1 ? '正常' : '停用' }}</b
              ><small>{{ tierLabel }}</small>
            </div>
          </div>
          <!-- 最近訂單使用 API 回傳的實際資料。 -->
          <div class="account-panel recent-orders">
            <div class="panel-head">
              <div>
                <h3>最近訂單</h3>
              </div>
              <a routerLink="/account/orders">訂單紀錄 →</a>
            </div>
            @if (recentPendingOrders.length) {
              <div class="order-table-wrap">
                <table class="order-table">
                  <thead>
                    <tr><th scope="col">訂單編號</th><th scope="col">狀態</th><th scope="col">金額</th></tr>
                  </thead>
                  <tbody>
                    @for (order of recentPendingOrders; track order.id) {
                      <tr>
                        <td><a [routerLink]="['/account/orders', order.id]">{{ order.orderNo }}</a></td>
                        <td><span class="order-status" [class.is-cancelled]="order.stat === 'ZZ'">{{ statusName(order.stat) }}</span></td>
                        <td>{{ order.total | currency: 'TWD' : 'NT$' : '1.0-2' }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            } @else {
              <div class="empty-state empty-state--small"><p>目前沒有進行中的訂單。</p></div>
            }
          </div>
        } @else if (section === 'orders') {
          <div class="account-heading">
            <span class="eyebrow">ORDER HISTORY</span>
            <h2>訂單紀錄</h2>
          </div>
          <div class="account-panel order-list-panel">
            @if (orderHistory.length) {
              <div class="order-table-wrap">
                <table class="order-table">
                  <thead>
                    <tr>
                      <th>訂單編號</th>
                      <th>日期</th>
                      <th>狀態</th>
                      <th>金額</th>
                      <th><span class="visually-hidden">訂單明細</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (order of orderHistory; track order.id) {
                      <tr>
                        <td>
                          <a class="order-number" [routerLink]="['/account/orders', order.id]">{{
                            order.orderNo
                          }}</a>
                        </td>
                        <td>{{ order.orderedAt | date: 'yyyy/MM/dd HH:mm' }}</td>
                        <td>
                          <span
                            class="order-status"
                            [class.is-cancelled]="order.stat === 'ZZ'"
                            >{{ statusName(order.stat) }}</span
                          >
                        </td>
                        <td>{{ order.total | currency: 'TWD' : 'NT$' : '1.0-2' }}</td>
                        <td>
                          <a
                            [routerLink]="['/account/orders', order.id]"
                            [attr.aria-label]="'查看訂單 ' + order.orderNo"
                            >查看 →</a
                          >
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            } @else {
              <div class="empty-state empty-state--small"><p>尚無訂單紀錄。</p></div>
            }
          </div>
        } @else if (section === 'profile') {
          <div class="account-heading">
            <span class="eyebrow">PROFILE</span>
            <h2>個人資料</h2>
            <p>可以修改姓名與手機，其他帳號資料請聯繫客服。</p>
          </div>
          <form class="account-panel profile-form" (ngSubmit)="saveProfile()">
            <div class="form-grid">
              <label>會員編號<input name="userNo" [ngModel]="member?.userNo" readonly /></label>
              <label>會員等級<input name="memberTier" [ngModel]="tierLabel" readonly /></label>
              <label>姓名<input name="name" [(ngModel)]="profile.name" required maxlength="100" autocomplete="name" [disabled]="profileSaving" /></label>
              <label
                >手機<input
                  name="phone"
                  [(ngModel)]="profile.phone"
                  type="tel"
                  maxlength="30"
                  autocomplete="tel"
                  [disabled]="profileSaving"
                  placeholder="尚未設定"
              /></label>
              <label class="full"
                >Email<input name="email" [(ngModel)]="profile.email" type="email" readonly
              /></label>
              <label class="full"
                >加入日期<input
                  name="createdAt"
                  [ngModel]="member?.createdAt | date: 'yyyy/MM/dd HH:mm'"
                  readonly
              /></label>
            </div>
            @if (profileError) { <p class="account-error" role="alert">{{ profileError }}</p> }
            @if (profileSuccess) { <p class="profile-success" role="status">{{ profileSuccess }}</p> }
            <div class="profile-actions">
              <button class="btn btn--dark" type="submit" [disabled]="profileSaving">{{ profileSaving ? '儲存中…' : '儲存變更' }}</button>
            </div>
          </form>
        } @else {
          <div class="account-heading">
            <span class="eyebrow">FAVORITES</span>
            <h2>收藏清單</h2>
          </div>
          @if (favorites.loading() && !favorites.loaded()) {
            <div class="account-panel"><p>正在讀取收藏商品…</p></div>
          } @else if (favorites.error()) {
            <div class="account-panel"><p role="alert">{{ favorites.error() }}</p><button class="btn btn--dark" type="button" (click)="favorites.load()">重新載入</button></div>
          } @else if (favorites.count()) {
            @if (favoriteActionError()) { <p role="alert" class="account-error">{{ favoriteActionError() }}</p> }
            <div class="favorites-grid">
              @for (item of favoriteCards(); track item.item.productId) {
                @if (item.item.available) {
                  <app-product-card [product]="item.product" />
                } @else {
                  <article class="favorite-unavailable">
                    <div class="favorite-unavailable__image">@if (item.item.image) { <img [src]="item.item.image" [alt]="item.item.name" loading="lazy" /> } @else { <span>♡</span> }</div>
                    <div><strong>{{ item.item.name }}</strong><p>商品目前已下架</p><button type="button" [disabled]="favorites.isPending(item.item.productId) || favorites.loading()" (click)="removeUnavailable(item.item.productId)">移除收藏</button></div>
                  </article>
                }
              }
            </div>
          } @else {
          <div class="empty-state empty-state--small">
            <span>♡</span>
            <h2>尚無收藏商品</h2>
            <p>點選商品上的愛心，將喜歡的商品加入收藏。</p>
            <a class="btn btn--dark" routerLink="/catalog">瀏覽商品</a>
          </div>
          }
        }
      </main>
    </div>
  `,
  styleUrl: '../../css/account/account.page.scss',
})
export class AccountPageComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly memberService = inject(MemberService);
  private readonly orderService = inject(OrderService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly changeDetector = inject(ChangeDetectorRef);
  readonly favorites = inject(FavoritesService);
  readonly favoriteActionError = signal('');
  readonly favoriteCards = computed(() => this.favorites.items().map(item => {
    const group = ({ FISI: 'fish', AQUI: 'equipment', FEEI: 'food' } as Record<string, string>)[item.group] ?? '';
    const product: Product = { id: item.productId, slug: String(item.productId), name: item.name, categorySlug: group, groupSlug: group, subcategorySlug: '', price: item.price ?? 0, emoji: '🐠', gradient: '#edf5f1', description: '', careLevel: '入門', size: '', temperature: '', stock: 0, image: item.image, hasPurchasableOptions: item.hasOptions };
    return { item, product };
  }));

  async removeUnavailable(id: number): Promise<void> {
    this.favoriteActionError.set('');
    try { await this.favorites.toggle(id); }
    catch { this.favoriteActionError.set('無法移除收藏，請稍後重試。'); }
  }

  readonly section = (this.route.snapshot.data['section'] ?? 'overview') as string;
  get sectionTitle(): string {
    return ({ overview: '帳戶總覽', orders: '訂單紀錄', profile: '個人資料', favorites: '收藏清單' } as Record<string, string>)[this.section] ?? '會員中心';
  }

  // 2026-11-27：列表及進行中訂單包含 20 核對中。
  readonly statusName = orderStatusName;

  member: MemberProfile | null = null;
  orders: OrderSummary[] = [];
  profile = { name: '', phone: '', email: '' };
  loading = true;
  errorMessage = '';
  profileSaving = false;
  profileError = '';
  profileSuccess = '';
  vipProgress: VipProgress | null = null;
  vipProgressError = false;

  get progressPercent(): number {
    return this.vipProgress ? Math.min(100, Math.max(0, this.vipProgress.amount / this.vipProgress.threshold * 100)) : 0;
  }

  get remainingToVip(): number {
    return this.vipProgress ? Math.max(0, this.vipProgress.threshold - this.vipProgress.amount) : 0;
  }

  async loadVipProgress(): Promise<void> {
    this.vipProgressError = false;
    try { this.vipProgress = await this.memberService.getVipProgress(); }
    catch { this.vipProgressError = true; }
    finally { this.changeDetector.detectChanges(); }
  }

  async saveProfile(): Promise<void> {
    if (this.profileSaving || !this.member) return;
    this.profileError = '';
    this.profileSuccess = '';
    const name = this.profile.name.trim();
    const phone = this.profile.phone.trim();
    if (!name || name.length > 100 || /[\x00-\x1f\x7f]/.test(name)) {
      this.profileError = '請輸入有效的姓名，最多 100 個字元。';
      return;
    }
    if (phone.length > 30 || /[\x00-\x1f\x7f]/.test(phone)) {
      this.profileError = '請輸入有效的手機號碼，最多 30 個字元。';
      return;
    }
    this.profileSaving = true;
    try {
      const member = await this.memberService.updateMe(name, phone);
      if (this.authService.currentMember()?.userNo !== member.userNo) return;
      this.member = member;
      this.profile = { name: member.userName, phone: member.userPhone ?? '', email: member.email };
      this.authService.updateMemberProfile(member);
      this.profileSuccess = '個人資料已儲存。';
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        await this.authService.handleExpiredSession();
      } else {
        this.profileError = error instanceof HttpErrorResponse && error.status === 400 && typeof error.error?.message === 'string'
          ? error.error.message : '儲存失敗，請稍後再試。';
      }
    } finally {
      this.profileSaving = false;
      this.changeDetector.detectChanges();
    }
  }

  get displayName(): string {
    return this.member?.userName || this.member?.email.split('@')[0] || '會員';
  }

  get activeOrderCount(): number {
    return this.recentPendingOrders.length;
  }

  // 2026-11-27：待付款至已出貨皆為進行中，已完成及已取消的訂單保留於訂單紀錄。
  get recentPendingOrders(): OrderSummary[] {
    return this.orders.filter((order) => order.stat === '10' || order.stat === '20' || order.stat === 'DD' || order.stat === '30');
  }

  get orderHistory(): OrderSummary[] {
    return this.orders.filter((order) => order.stat !== '10' && order.stat !== '20' && order.stat !== 'DD' && order.stat !== '30');
  }

  get memberInitial(): string {
    return this.displayName.trim().charAt(0).toUpperCase() || '會';
  }

  get memberSince(): string {
    return this.member ? new Date(this.member.createdAt).getFullYear().toString() : '—';
  }

  get tierLabel(): string {
    const labels: Record<string, string> = {
      Regular: '一般會員',
      VIP: 'VIP 會員',
    };

    return this.member ? (labels[this.member.memberTier] ?? this.member.memberTier) : '讀取中';
  }

  async ngOnInit(): Promise<void> {
    try {
      if (this.section === 'favorites' && this.favorites.loaded()) void this.favorites.load();
      this.member = await this.memberService.getMe();
      if (this.member.memberTier === 'Regular' || this.member.memberTier === 'VIP') void this.loadVipProgress();
      this.profile = {
        name: this.member.userName,
        phone: this.member.userPhone ?? '',
        email: this.member.email,
      };
      if (this.section === 'orders' || this.section === 'overview')
        this.orders = await this.orderService.mine();
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        await this.authService.signOut();
        await this.router.navigate(['/login'], {
          queryParams: { expired: '1' },
        });
        return;
      }

      if (error instanceof HttpErrorResponse && error.status === 404) {
        this.errorMessage = '已登入，但資料庫中找不到對應的會員資料，請確認該帳號仍存在。';
      } else {
        this.errorMessage =
          error instanceof Error
            ? `會員資料讀取失敗：${error.message}`
            : '會員資料讀取失敗，請確認後端 API 已啟動。';
      }
    } finally {
      this.loading = false;
      this.changeDetector.detectChanges();
    }
  }

  async logout(): Promise<void> {
    await this.authService.signOut();
    await this.router.navigate(['/login']);
  }
}
