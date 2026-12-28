import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { OrderService, OrderStats, OrderSummary } from '../../core/services/order.service';
import { orderStatusName } from '../account/order-status';

interface InventoryProduct { id: number; productNo: string; productName: string; categoryName: string; proNo: string; status: string; stock: number; usesSharedInventory: boolean; }

@Component({
  selector: 'app-admin-module-page', standalone: true, imports: [CurrencyPipe, DatePipe, FormsModule, RouterLink],
  template: `
    <section class="module-page">
      <header class="module-head"><h1>{{ isFinance() ? '財務管理' : '倉儲管理' }}</h1><button type="button" class="admin-secondary-btn" (click)="load()" [disabled]="loading()">重新整理</button></header>
      @if (loading()) { <p class="module-message" role="status">資料載入中…</p> }
      @else if (error()) { <div class="module-error" role="alert">{{ error() }} <button type="button" (click)="load()">再試一次</button></div> }
      @else if (isFinance()) {
        @if (stats(); as s) {
          <p class="module-intro">顯示系統現有訂單及退款資料，統計範圍為所有訂單。</p>
          <div class="module-stats">
            <article><span>訂單金額合計</span><strong>{{ s.totalAmount | currency:'TWD':'NT$':'1.0-2' }}</strong><small>{{ s.totalOrders }} 筆訂單，包含已取消</small></article>
            <article><span>已付款訂單金額</span><strong>{{ s.paidAmount | currency:'TWD':'NT$':'1.0-2' }}</strong><small>{{ s.paidOrders }} 筆，依訂單狀態統計</small></article>
            <article><span>已取消訂單金額</span><strong>{{ s.cancelledAmount | currency:'TWD':'NT$':'1.0-2' }}</strong><small>{{ s.cancelled }} 筆已取消訂單</small></article>
            <article><span>已確認退款</span><strong>{{ s.refundedAmount | currency:'TWD':'NT$':'1.0-2' }}</strong><small>售後完成退款的金額</small></article>
          </div>
          <p class="module-note">已付款金額依「已付款、已出貨、已完成」訂單狀態統計，尚未扣除退款；本頁不含成本、支出及利潤資料。</p>
          <div class="module-card"><div class="module-card__head"><div><h2>近期訂單</h2><p>依訂單建立順序顯示最近 10 筆。</p></div><a routerLink="/admin/orders">查看會員訂單 →</a></div>
            <div class="module-table-wrap"><table><thead><tr><th>訂單編號</th><th>訂購日期</th><th>訂單狀態</th><th>付款紀錄</th><th class="number">訂單金額</th></tr></thead><tbody>
              @for (order of orders().slice(0,10); track order.id) { <tr><td>{{ order.orderNo }}</td><td>{{ order.orderedAt | date:'yyyy/MM/dd HH:mm' }}</td><td>{{ statusName(order.stat) }}</td><td>{{ order.isPaid ? '已付款' : '未確認付款' }}</td><td class="number">{{ order.total | currency:'TWD':'NT$':'1.0-2' }}</td></tr> }
              @empty { <tr><td colspan="5" class="empty">目前沒有訂單資料。</td></tr> }
            </tbody></table></div>
          </div>
        }
      } @else {
        <p class="module-intro">依商品資料顯示目前庫存，庫存異動請至商品管理操作。</p>
        <div class="module-stats module-stats--three">
          <article><span>商品總數</span><strong>{{ products().length }}</strong><small>未刪除商品</small></article>
          <article><span>有庫存商品</span><strong>{{ stockedCount() }}</strong><small>共用庫存大於 0</small></article>
          <article><span>零庫存商品</span><strong>{{ zeroCount() }}</strong><small>包含上下架商品，限共用庫存</small></article>
        </div>
        <p class="module-note">數量依各商品設定的庫存單位計算，非共用庫存商品暫不支援統計；目前沒有入庫、出庫紀錄及自訂低庫存警戒值。</p>
        <div class="module-card"><div class="module-card__head"><div><h2>商品庫存列表</h2><p>搜尋商品或篩選零庫存。</p></div><a routerLink="/admin/products">前往商品管理 →</a></div>
          <div class="module-filters"><label>搜尋商品 <input type="search" [(ngModel)]="keyword" (ngModelChange)="page.set(1)" placeholder="商品名稱、編號或分類" /></label><label>庫存狀態 <select [(ngModel)]="stockFilter" (ngModelChange)="page.set(1)"><option value="all">全部</option><option value="available">有庫存</option><option value="zero">零庫存</option></select></label></div>
          <div class="module-table-wrap"><table><thead><tr><th>商品編號</th><th>商品名稱</th><th>商品分類</th><th>商品狀態</th><th class="number">目前庫存</th></tr></thead><tbody>
            @for (p of pagedProducts(); track p.id) { <tr><td>{{ p.productNo }}</td><td>{{ p.productName }}</td><td>{{ p.categoryName }}</td><td>{{ productStatus(p.status) }}</td><td class="number" [class.stock-zero]="p.usesSharedInventory && p.stock === 0">{{ p.usesSharedInventory ? p.stock : '未支援' }}</td></tr> }
            @empty { <tr><td colspan="5" class="empty">沒有符合條件的商品。</td></tr> }
          </tbody></table></div>
          <div class="module-pagination"><span>共 {{ filteredProducts().length }} 項 · 第 {{ page() }} / {{ pageCount() }} 頁</span><div><button type="button" (click)="page.set(page()-1)" [disabled]="page() <= 1">上一頁</button><button type="button" (click)="page.set(page()+1)" [disabled]="page() >= pageCount()">下一頁</button></div></div>
        </div>
      }
    </section>
  `,
  styleUrl: '../../css/admin/admin-module.page.scss',
})
export class AdminModulePageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly http = inject(HttpClient);
  private readonly orderService = inject(OrderService);
  private requestId = 0;
  readonly isFinance = signal(false);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly stats = signal<OrderStats | null>(null);
  readonly orders = signal<OrderSummary[]>([]);
  readonly products = signal<InventoryProduct[]>([]);
  readonly page = signal(1);
  keyword = '';
  stockFilter = 'all';
  readonly statusName = orderStatusName;
  readonly stockedCount = computed(() => this.products().filter(p => p.usesSharedInventory && p.stock > 0).length);
  readonly zeroCount = computed(() => this.products().filter(p => p.usesSharedInventory && p.stock === 0).length);
  filteredProducts(): InventoryProduct[] {
    const term = this.keyword.trim().toLowerCase();
    return this.products().filter(p => (!term || [p.productNo, p.productName, p.categoryName].some(x => x.toLowerCase().includes(term))) && (this.stockFilter === 'all' || (p.usesSharedInventory && (this.stockFilter === 'zero' ? p.stock === 0 : p.stock > 0))));
  }
  pageCount(): number { return Math.max(1, Math.ceil(this.filteredProducts().length / 10)); }
  pagedProducts(): InventoryProduct[] { return this.filteredProducts().slice((this.page() - 1) * 10, this.page() * 10); }
  productStatus(status: string): string { return ({ ACTIVE: '上架', INACTIVE: '下架', DRAFT: '草稿' } as Record<string, string>)[status] ?? status; }
  constructor() { this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(data => { this.isFinance.set(data['title'] === '財務管理'); this.page.set(1); this.keyword = ''; this.stockFilter = 'all'; void this.load(); }); }
  async load(): Promise<void> {
    const id = ++this.requestId; const finance = this.isFinance(); this.loading.set(true); this.error.set('');
    try {
      if (finance) { const [stats, orders] = await Promise.all([this.orderService.stats(), this.orderService.admin()]); if (id !== this.requestId) return; this.stats.set(stats); this.orders.set(orders); }
      else { const products = await firstValueFrom(this.http.get<InventoryProduct[]>(`${environment.apiBaseUrl}/admin/commerce/products`)); if (id !== this.requestId) return; this.products.set(products); this.page.set(1); }
    } catch { if (id === this.requestId) this.error.set('無法載入資料，請檢查後端連線後重試。'); }
    finally { if (id === this.requestId) this.loading.set(false); }
  }
}
