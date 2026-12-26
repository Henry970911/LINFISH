import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { CATALOG_FILTER_GROUPS, CATEGORIES } from '../data/mock-store.data';
import { CartItem, Product } from '../models/store.models';
import { AuthService } from './auth.service';
import { InventoryUpdatesService } from './inventory-updates.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Injectable({ providedIn: 'root' })
export class StoreService {
  private readonly authService = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly inventoryUpdates = inject(InventoryUpdatesService);
  private loadGeneration = 0;
  private detailGeneration = 0;
  private cartGeneration = 0;
  private cartRefreshGeneration = 0;
  private cartMember: string | null = null;
  private query: { group?: string; category?: string; q?: string; featuredOnly?: string; saleOnly?: string } = {};
  private featuredGeneration = 0;
  private featuredActive = false;
  private readonly pageSize = 8;
  readonly catalogPage = signal(1);
  readonly catalogSort = signal<'newest' | 'price_asc' | 'price_desc'>('newest');
  readonly catalogTotal = signal(0);
  get catalogPageCount(): number { return Math.max(1, Math.ceil(this.catalogTotal() / this.pageSize)); }
  readonly hasMore = signal(false);
  readonly loading = signal(false);
  readonly counts = signal<{group:string;category:string;count:number}[]>([]);
  readonly detailProduct = signal<Product | undefined>(undefined);
  private detailId: string | null = null;
  private readonly groupCodes: Record<string,string> = { fish: 'FISI', equipment: 'AQUI', food: 'FEEI' };

  readonly categories = computed(() => CATEGORIES.map(category => ({ ...category, itemCount: this.counts().filter(x => x.group === this.groupCodes[category.slug]).reduce((n,x) => n+x.count,0) })));
  readonly catalogFilterGroups = computed(() => CATALOG_FILTER_GROUPS.map(group => ({ ...group, itemCount: this.counts().filter(x => x.group === this.groupCodes[group.slug]).reduce((n,x) => n+x.count,0), options: group.options.map((option,index) => ({ ...option, itemCount: this.counts().filter(x => x.group === this.groupCodes[group.slug] && Number(x.category.slice(4)) === index).reduce((n,x) => n+x.count,0) })) })));
  readonly products = signal<Product[]>([]);
  readonly orders = signal<import('../models/store.models').OrderSummary[]>([]);
  readonly cart = signal<CartItem[]>([]);
  readonly selectedCartIds = signal<Set<number>>(new Set());
  readonly selectedCart = computed(() => this.cart().filter(item => item.product.skuId != null && this.selectedCartIds().has(item.product.skuId)));
  readonly selectedCartSubtotal = computed(() => this.selectedCart().reduce((sum, item) => sum + item.product.price * item.quantity, 0));
  readonly selectedCartStockValid = computed(() => this.selectedCart().every(item => item.quantity <= item.product.stock));
  readonly cartBusy = signal(false);
  readonly cartLoaded = signal(false);
  readonly cartError = signal('');
  readonly catalogError = signal('');
  
  // 會員狀態直接連結真實登入 session，不再使用 demo 帳號狀態。
  readonly isMember = this.authService.isAuthenticated;

  readonly featuredProducts = signal<Product[]>([]);
  readonly featuredLoading = signal(false);
  readonly featuredError = signal(false);
  readonly newProducts = computed(() => this.products().filter((item) => item.isNew));
  // 2026-11-27：購物車數量不可超過最新可售庫存。
  readonly cartStockValid = computed(() => this.cart().every(item => item.quantity <= item.product.stock));
  readonly cartCount = computed(() => this.cart().reduce((sum, item) => sum + item.quantity, 0));
  readonly cartSubtotal = computed(() =>
    this.cart().reduce((sum, item) => sum + item.product.price * item.quantity, 0),
  );
  readonly shippingFee = computed(() => (this.cartSubtotal() >= 1200 ? 0 : 120));
  readonly cartTotal = computed(() => this.cartSubtotal() + this.shippingFee());

  // 2026-11-27：庫存變更時重讀商品，並同步購物車中規格的庫存數。
  constructor() {
    effect(() => {
      const member = this.isMember() && this.authService.currentMember()?.memberTier.toLowerCase() !== 'admin' ? this.authService.currentMember()?.userNo ?? null : null;
      if (member !== this.cartMember) {
        this.cartMember = member; this.cartGeneration++; this.cart.set([]); this.selectedCartIds.set(new Set()); this.cartLoaded.set(false); this.cartBusy.set(false); this.cartError.set('');
        if (member) untracked(() => void this.loadCart());
      }
      void this.loadCatalog(); void this.loadCounts(); if(this.detailId) void this.loadProduct(this.detailId); if(this.featuredActive) void this.loadFeatured();
    });
    this.inventoryUpdates.changes.pipe(takeUntilDestroyed()).subscribe(() => { void this.loadCatalog(true); void this.loadCounts(); if(this.detailId) void this.loadProduct(this.detailId); if(this.featuredActive) void this.loadFeatured(); void this.refreshCart(); });
  }

  async loadCounts(): Promise<void> {
    try { this.counts.set(await firstValueFrom(this.http.get<{group:string;category:string;count:number}[]>(`${environment.apiBaseUrl}/catalog/counts`))); } catch { /* Keep the last known counts. */ }
  }

  setCatalogFilter(group: string | null, subcategory: string, q: string, view: 'sale' | 'featured' | null = null): void {
    const code = group ? this.groupCodes[group] : undefined;
    const index = CATALOG_FILTER_GROUPS.find(x => x.slug === group)?.options.findIndex(x => x.slug === subcategory) ?? -1;
    this.query = { group: code, category: code && index >= 0 ? code + String(index).padStart(4,'0') : undefined, q: q.trim() || undefined, featuredOnly: view === 'featured' ? 'true' : undefined, saleOnly: view === 'sale' ? 'true' : undefined };
    this.catalogPage.set(1);
    void this.loadCatalog();
  }

  async goToCatalogPage(page: number): Promise<void> {
    if (this.loading() || page < 1 || page === this.catalogPage() || (page > this.catalogPage() && !this.hasMore())) return;
    this.catalogPage.set(page);
    await this.loadCatalog();
  }

  setCatalogSort(sort: string): void {
    if (sort !== 'newest' && sort !== 'price_asc' && sort !== 'price_desc') return;
    if (sort === this.catalogSort()) return;
    this.catalogSort.set(sort);
    this.catalogPage.set(1);
    void this.loadCatalog();
  }

  async loadCatalog(background = false): Promise<void> {
    if (background && this.loading()) return;
    const generation = ++this.loadGeneration;
    const offset = (this.catalogPage() - 1) * this.pageSize;
    if (!background) this.loading.set(true);
    try {
      const [items, count] = await Promise.all([
        this.fetchProducts({ ...this.query, sort: untracked(this.catalogSort), limit: this.pageSize + 1, offset }),
        this.fetchCatalogCount(this.query),
      ]);
      if (generation !== this.loadGeneration) return;
      this.catalogTotal.set(count);
      if (!items.length && this.catalogPage() > 1) {
        this.catalogPage.set(Math.min(this.catalogPage() - 1, this.catalogPageCount));
        await this.loadCatalog(background);
        return;
      }
      this.hasMore.set(items.length > this.pageSize);
      this.products.set(items.slice(0, this.pageSize));
      this.catalogError.set('');
    } catch { if (generation === this.loadGeneration) { if (!background) this.products.set([]); this.catalogError.set('商品資料無法載入，請稍後再試。'); } }
    finally { if(generation === this.loadGeneration) this.loading.set(false); }
  }

  private async fetchCatalogCount(params: Record<string, string | undefined>): Promise<number> {
    const query: Record<string, string> = {};
    for (const [key, value] of Object.entries(params)) if (value !== undefined) query[key] = value;
    const result = await firstValueFrom(this.http.get<{ count: number }>(`${environment.apiBaseUrl}/catalog/products/count`, { params: query }));
    return result.count;
  }

  private async fetchProducts(params: Record<string, string | number | undefined>): Promise<Product[]> {
    const query: Record<string,string> = {};
    for(const [key,value] of Object.entries(params)) if(value !== undefined) query[key] = String(value);
    const items = await firstValueFrom(this.http.get<Array<{ id:number;productName:string;description:string;proNo:string;categoryNo:string;image:string|null;images:string[];videoUrl:string|null;variationName:string|null;totalStock:number;inventoryUnit:string;isWeeklyFeatured:boolean;isSaleFeatured:boolean;skus:NonNullable<Product['skus']> }>>(`${environment.apiBaseUrl}/catalog/products`, {params:query}));
    const groupMap: Record<string,string> = {FISI:'fish',AQUI:'equipment',FEEI:'food'};
    return items.map(p => { const group=groupMap[p.proNo] ?? ''; const option=CATALOG_FILTER_GROUPS.find(g=>g.slug===group)?.options[Number(p.categoryNo.slice(4))]; const prices=p.skus.flatMap(s=>s.price===null?[]:[s.price]); return {id:p.id,slug:String(p.id),name:p.productName,categorySlug:group,groupSlug:group,subcategorySlug:option?.slug ?? p.categoryNo,price:prices.length?Math.min(...prices):0,emoji:'🐠',gradient:'#edf5f1',description:p.description,careLevel:'入門',size:'',temperature:'',stock:p.totalStock,inventoryUnit:p.inventoryUnit,image:p.image,images:p.images,videoUrl:p.videoUrl,variationName:p.variationName,featured:p.isWeeklyFeatured,isNew:p.isWeeklyFeatured,isSaleFeatured:p.isSaleFeatured,skus:p.skus} satisfies Product; });
  }

  async recommendationProducts(group: string, limit = 4): Promise<Product[]> {
    const code = this.groupCodes[group];
    return code ? this.fetchProducts({group:code,limit,offset:0}) : [];
  }

  startFeatured(): void { this.featuredActive = true; void this.loadFeatured(); }
  stopFeatured(): void { this.featuredActive = false; this.featuredGeneration++; }
  private async loadFeatured(): Promise<void> {
    const generation = ++this.featuredGeneration;
    this.featuredLoading.set(true);
    try {
      const all: Product[] = [];
      for (;;) {
        const page = await this.fetchProducts({ featuredOnly: 'true', limit: 100, offset: all.length });
        if (generation !== this.featuredGeneration || !this.featuredActive) return;
        all.push(...page);
        if (page.length < 100) break;
      }
      this.featuredProducts.set(all);
      this.featuredError.set(false);
    } catch { if (generation === this.featuredGeneration) this.featuredError.set(true); }
    finally { if (generation === this.featuredGeneration) this.featuredLoading.set(false); }
  }

  async loadProduct(id: string): Promise<void> {
    this.detailId=id; const generation=++this.detailGeneration;
    try { const products=await this.fetchProducts({productId:id,limit:1}); if(generation===this.detailGeneration)this.detailProduct.set(products[0]); }
    catch { if(generation===this.detailGeneration)this.catalogError.set('商品資料無法載入，請稍後再試。'); }
  }
  clearProduct(): void { this.detailId=null; this.detailGeneration++; this.detailProduct.set(undefined); }
  async loadCart(): Promise<void> {
    const member = this.cartMember;
    if (!member || this.cartBusy()) return;
    const generation = ++this.cartGeneration;
    this.cartBusy.set(true); this.cartError.set('');
    try {
      const rows = await firstValueFrom(this.http.get<{skuId:number;productId:number;quantity:number;skuName:string;productName:string}[]>(`${environment.apiBaseUrl}/cart`));
      const ids = [...new Set(rows.map(row => row.productId))];
      const products = (await Promise.all(ids.map(id => this.fetchProducts({productId:id,limit:1})))).flat();
      if (generation !== this.cartGeneration || member !== this.cartMember) return;
      this.cart.set(rows.map(row => {
        const product = products.find(item => item.id === row.productId);
        const sku = product?.skus?.find(item => item.id === row.skuId);
        const base: Product = product ?? {id:row.productId,slug:String(row.productId),name:row.productName,categorySlug:'',groupSlug:'',subcategorySlug:'',price:0,emoji:'🐠',gradient:'#edf5f1',description:'',careLevel:'入門',size:'',temperature:'',stock:0};
        return {product:{...base,skuId:row.skuId,skuName:row.skuName,price:sku?.price ?? 0,stock:sku?.price == null ? 0 : sku.stockQty,image:sku?.imageKey || base.image},quantity:row.quantity};
      }));
      const availableIds = new Set(rows.map(row => row.skuId));
      this.selectedCartIds.update(ids => new Set([...ids].filter(id => availableIds.has(id))));
      this.cartLoaded.set(true);
    } catch { if (generation === this.cartGeneration && member === this.cartMember) this.cartError.set('購物車無法載入，請稍後重試。'); }
    finally { if (generation === this.cartGeneration && member === this.cartMember) this.cartBusy.set(false); }
  }
  async refreshCart(): Promise<void> {
    const generation=++this.cartRefreshGeneration; const member=this.cartMember; const ids=[...new Set(this.cart().map(item=>item.product.id))];
    if(!ids.length)return;
    try {
      const results=await Promise.all(ids.map(id=>this.fetchProducts({productId:id,limit:1})));
      if(generation!==this.cartRefreshGeneration || member!==this.cartMember)return;
      const products=results.flat();
      this.cart.update(items=>items.map(item=>{const product=products.find(p=>p.id===item.product.id);const sku=product?.skus?.find(s=>s.id===item.product.skuId);return {...item,product:{...item.product,image:sku?.imageKey || product?.image || item.product.image,price:sku?.price ?? item.product.price,stock:sku?.price == null ? 0 : sku.stockQty}};}));
    } catch { this.catalogError.set('商品庫存無法更新，請稍後再試。'); }
  }

  productBySlug(slug: string | null): Product | undefined {
    return this.detailProduct()?.slug === slug ? this.detailProduct() : this.products().find((item) => item.slug === slug);
  }

  productsByCategory(categorySlug: string | null): Product[] {
    if (!categorySlug || categorySlug === 'all') return this.products();
    return this.products().filter((item) => item.categorySlug === categorySlug);
  }

  async addToCart(product: Product, quantity = 1): Promise<boolean> {
    if (!this.isMember() || !this.cartLoaded() || this.cartBusy() || !product.skuId || quantity < 1 || quantity > product.stock) return false;
    const member=this.cartMember; const generation=this.cartGeneration;
    this.cartBusy.set(true); this.cartError.set('');
    try {
      const result=await firstValueFrom(this.http.post<{quantity:number}>(`${environment.apiBaseUrl}/cart/${product.skuId}`,{quantity}));
      if(member!==this.cartMember || generation!==this.cartGeneration)return false;
      this.cart.update(items=>[...items.filter(item=>item.product.skuId!==product.skuId),{product,quantity:result.quantity}]);
      return true;
    } catch { if(member===this.cartMember) this.cartError.set('無法加入購物車，請確認庫存並稍後重試。'); return false; }
    finally { if(member===this.cartMember && generation===this.cartGeneration)this.cartBusy.set(false); }
  }

  async updateQuantity(productId: number, quantity: number): Promise<void> {
    if (quantity <= 0) return this.removeFromCart(productId);
    const item=this.cart().find(x=>x.product.skuId===productId);
    if (!item || this.cartBusy() || !this.cartLoaded()) return;
    const next=quantity > item.quantity ? Math.min(quantity, Math.max(item.quantity,item.product.stock)) : quantity;
    const member=this.cartMember; const generation=this.cartGeneration; this.cartBusy.set(true); this.cartError.set('');
    try { await firstValueFrom(this.http.put(`${environment.apiBaseUrl}/cart/${productId}`,{quantity:next})); if(member===this.cartMember && generation===this.cartGeneration)this.cart.update(items=>items.map(x=>x.product.skuId===productId?{...x,quantity:next}:x)); }
    catch { if(member===this.cartMember)this.cartError.set('無法更新購物車，請稍後重試。'); }
    finally { if(member===this.cartMember && generation===this.cartGeneration)this.cartBusy.set(false); }
  }

  async removeFromCart(productId: number): Promise<void> {
    if(this.cartBusy() || !this.cartLoaded())return;
    const member=this.cartMember; const generation=this.cartGeneration; this.cartBusy.set(true); this.cartError.set('');
    try { await firstValueFrom(this.http.delete(`${environment.apiBaseUrl}/cart/${productId}`)); if(member===this.cartMember && generation===this.cartGeneration){this.cart.update(items=>items.filter(item=>item.product.skuId!==productId));this.setCartSelected(productId,false);} }
    catch { if(member===this.cartMember)this.cartError.set('無法移除商品，請稍後重試。'); }
    finally { if(member===this.cartMember && generation===this.cartGeneration)this.cartBusy.set(false); }
  }

  clearCart(): void {
    this.cart.set([]);
    this.selectedCartIds.set(new Set());
  }

  setCartSelected(skuId: number, selected: boolean): void {
    this.selectedCartIds.update(ids => { const next = new Set(ids); if (selected) next.add(skuId); else next.delete(skuId); return next; });
  }
  selectAllCart(selected: boolean): void {
    this.selectedCartIds.set(new Set(selected ? this.cart().flatMap(item => item.product.skuId == null ? [] : [item.product.skuId]) : []));
  }
  completeCartItems(items: {skuId: number | undefined; quantity: number}[]): void {
    this.cart.update(current => current.filter(item => !items.some(done => done.skuId === item.product.skuId && done.quantity === item.quantity)));
    this.selectedCartIds.set(new Set());
    void this.loadCart();
  }

}
