import { AfterViewInit, Component, DestroyRef, ElementRef, ViewChild, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StoreService } from '../../core/services/store.service';
import { ProductCardComponent } from '../../shared/components/product-card.component';

@Component({
  selector: 'app-home-page',
  standalone: true,
  imports: [ProductCardComponent, RouterLink],
  template: `
    <dialog #arrivalNotice class="arrival-notice" aria-labelledby="arrival-notice-title" aria-describedby="arrival-notice-intro">
      <header class="arrival-notice__header">
        <div><span>魚軒水族館 · 宅配須知</span><h2 id="arrival-notice-title">訂購前請先確認</h2><p id="arrival-notice-intro">收貨時的小提醒，讓我們更快協助您。</p></div>
        <button type="button" class="arrival-notice__close" aria-label="關閉公告" (click)="arrivalNotice.close()" autofocus>×</button>
      </header>
      <div class="arrival-notice__body">
        <ol>
          <li><b>1</b><div><strong>開箱全程錄影</strong><p>收到貨後，請從外箱未拆封開始連續錄影，記錄包裝及商品狀況。</p></div></li>
          <li><b>2</b><div><strong>確認商品與狀態</strong><p>請核對收到的商品、數量及狀態；若有異常，請保留相關影像。</p></div></li>
          <li><b>3</b><div><strong>有問題請聯繫客服</strong><p>請於收到貨一小時內聯繫官方 LINE 客服，並提供訂單編號與開箱影片。</p></div></li>
          <li><b>4</b><div><strong>魚軒線上商城正式開放</strong><p>魚軒水族館線上商城已於 12 月 8 日正式開放，歡迎隨時上線逛逛，挑選喜愛的水族商品！</p></div></li>
          <li><b>5</b><div><strong>歡迎提供使用建議</strong><p>使用網站時若遇到問題，或有任何改進建議，歡迎透過官方 LINE 或告知管理員。我們會用心聆聽，持續改善您的使用體驗。</p></div></li>
        </ol>
        <p class="arrival-notice__note">配送時間為週一至週四，六日訂單順延至下週一配送；颱風天及連假暫停宅配服務。</p>
        <div class="arrival-notice__actions"><a href="https://lin.ee/lXZexVN" target="_blank" rel="noopener noreferrer">聯繫 LINE 客服 ↗</a><button type="button" (click)="arrivalNotice.close()">我知道了</button></div>
      </div>
    </dialog>
    <section class="lobby-carousel" aria-label="門市照片輪播" aria-roledescription="輪播"
      (mouseenter)="pause()" (mouseleave)="resume()" (focusin)="pause()" (focusout)="onFocusOut($event)">
      @for (slide of slides; track slide; let i = $index) {
        <img class="lobby-carousel__image" [class.is-active]="activeSlide() === i"
          [src]="slide" [alt]="activeSlide() === i ? '魚軒水族門市照片 ' + (i + 1) : ''"
          [attr.aria-hidden]="activeSlide() !== i" [attr.fetchpriority]="i === 0 ? 'high' : 'low'" />
      }
      <div class="lobby-shade" aria-hidden="true"></div>
      <div class="lobby-connect">
        <div class="lobby-connect__intro"><span>STAY CONNECTED</span><h1>與魚軒保持聯繫</h1><p>掃描或點選加入，讓我們陪你探索水族世界。</p></div>
        <div class="lobby-connect__links">
          <a href="https://lin.ee/lXZexVN" target="_blank" rel="noopener noreferrer" aria-label="加入官方 LINE 客服">
            <img src="images/line-official-qr.jpg" alt="官方 LINE QR Code" />
            <span><b>官方 LINE</b><small>商品諮詢・售後服務</small><strong>加入好友 →</strong></span>
          </a>
          <a href="https://line.me/ti/g2/Wxj8zypAWdvqmIbEoGOrczQ8_e3omN9UUdCuUQ?utm_source=invitation&amp;utm_medium=link_copy&amp;utm_campaign=default" target="_blank" rel="noopener noreferrer" aria-label="加入魚軒水族社群">
            <img src="images/line-community-qr.jpg" alt="魚軒水族社群 QR Code" />
            <span><b>魚軒水族社群</b><small>新魚快報・活動優惠</small><strong>加入社群 →</strong></span>
          </a>
        </div>
      </div>
      <button class="lobby-carousel__arrow lobby-carousel__arrow--previous" type="button"
        aria-label="上一張照片" (click)="move(-1)">‹</button>
      <button class="lobby-carousel__arrow lobby-carousel__arrow--next" type="button"
        aria-label="下一張照片" (click)="move(1)">›</button>
      <div class="lobby-carousel__dots" aria-label="選擇照片">
        @for (slide of slides; track slide; let i = $index) {
          <button type="button" class="lobby-carousel__dot" [class.is-active]="activeSlide() === i"
            [attr.aria-label]="'顯示第 ' + (i + 1) + ' 張照片'"
            [attr.aria-current]="activeSlide() === i ? 'true' : null" (click)="activeSlide.set(i)"></button>
        }
      </div>
    </section>

    <section class="benefit-strip">
      <div class="container benefit-grid">
        <div>
          <p><b>狀態透明</b>每批商品清楚標示尺寸與照護難度</p>
        </div>
        <div>
          <p><b>細心包裝</b>依季節與路程調整保溫、含氧配置</p>
        </div>
        <div>
          <p><b>新手友善</b>選購前後都有清楚的飼養建議</p>
        </div>
      </div>
    </section>

    <section class="section categories-section">
      <div class="container">
        <div class="section-heading">
          <div>
            <span class="eyebrow">SHOP BY WORLD</span>
            <h2>從想打造的水中世界開始</h2>
          </div>
          <a class="text-link" routerLink="/catalog">查看所有分類 <span>→</span></a>
        </div>
        <div class="category-grid">
          @for (category of store.categories(); track category.id) {
            <a
              class="category-card"
              routerLink="/catalog"
              [queryParams]="{ category: category.slug }"
              [style.--accent]="category.accent"
            >
              <span class="category-card__icon" aria-hidden="true">
                @if (categoryImages[category.slug]; as image) {
                  <img [src]="image" alt="" />
                } @else { {{ category.icon }} }
              </span>
              <div>
                <small>{{ category.itemCount }} ITEMS</small>
                <h3>{{ category.name }}</h3>
                <p>{{ category.description }}</p>
              </div>
              <b>↗</b>
            </a>
          }
        </div>
      </div>
    </section>

    @for (group of featuredGroups(); track group.slug) {
    <section class="section section--tinted featured-section">
      <div class="container">
        <div class="section-heading">
          <div>
            <span class="eyebrow">POPULAR PRODUCTS</span>
            <h2>{{ group.title }}</h2>
          </div>
        </div>
        @if (group.products.length) {
          <div class="featured-carousel" [attr.aria-label]="group.title">
            <div class="featured-track" (mouseenter)="pauseFeatured($event)" (mouseleave)="resumeFeatured($event)" (focusin)="pauseFeatured($event)" (focusout)="resumeFeatured($event)" (pointerdown)="startFeaturedDrag($event)" (pointermove)="moveFeaturedDrag($event)" (pointerup)="endFeaturedDrag($event)" (pointercancel)="endFeaturedDrag($event)" (dragstart)="$event.preventDefault()">
              <div class="featured-items">
                @for (product of group.products; track product.id) {
                  <div class="featured-slide"><app-product-card [product]="product" /></div>
                }
              </div>
              <div class="featured-items featured-items--copy" aria-hidden="true">
                @for (product of group.products; track product.id) {
                  <div class="featured-slide"><app-product-card [product]="product" /></div>
                }
              </div>
            </div>
          </div>
        } @else if (store.featuredLoading()) { <p class="featured-empty">商品載入中…</p> }
        @else if (store.featuredError()) { <p class="featured-empty">商品暫時無法載入，請稍後再試。</p> }
        @else { <p class="featured-empty">目前暫無{{ group.title }}，歡迎逛逛其他商品。</p> }
        <div class="featured-footer">
          <a class="text-link" routerLink="/catalog" [queryParams]="{view:'featured', group: group.slug}">查看{{ group.title }} <span>→</span></a>
        </div>
      </div>
    </section>
    }

    <section class="store-location" aria-labelledby="store-location-title">
      <div class="container location-grid">
        <div class="location-copy">
          <span class="eyebrow eyebrow--light">VISIT OUR STORE</span>
          <h2 id="store-location-title">來魚軒走走</h2>
          <p class="location-intro">來店看看魚兒，聊聊你的水族世界。</p>
          <div class="location-details">
            <div class="location-detail"><span class="location-icon" aria-hidden="true">⌖</span><div><b>門市地址</b><p>台中市豐原區圓環東路 730 號</p></div></div>
            <div class="location-detail"><span class="location-icon" aria-hidden="true">◷</span><div><b>營業時間</b><p>週一至週六　11:00–21:00<br />週日　　　　11:00–18:00</p></div></div>
            <div class="location-detail"><span class="location-icon location-icon--parking" aria-hidden="true">P</span><div><b>停車資訊</b><p>若無停車位，可於紅綠燈右轉，搜尋「嘟嘟房豐原北陽站」。</p></div></div>
          </div>
          <a class="location-directions" href="https://www.google.com/maps/dir/?api=1&destination=%E5%8F%B0%E4%B8%AD%E5%B8%82%E8%B1%90%E5%8E%9F%E5%8D%80%E5%9C%93%E7%92%B0%E6%9D%B1%E8%B7%AF730%E8%99%9F" target="_blank" rel="noopener noreferrer">前往 Google 地圖 <span aria-hidden="true">↗</span></a>
        </div>
        <div class="location-map">
          <div class="location-map__header"><span><i></i> 魚軒水族館</span><small>台中・豐原</small></div>
          <iframe title="魚軒水族館門市地圖" src="https://maps.google.com/maps?q=%E5%8F%B0%E4%B8%AD%E5%B8%82%E8%B1%90%E5%8E%9F%E5%8D%80%E5%9C%93%E7%92%B0%E6%9D%B1%E8%B7%AF730%E8%99%9F&z=16&output=embed" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe>
        </div>
      </div>
    </section>

    <section class="section guide-preview">
      <div class="container">
        <div class="section-heading">
          <div>
            <span class="eyebrow">AQUARIUM NOTES</span>
            <h2>水族教室</h2>
          </div>
          <a class="text-link" routerLink="/guides">閱讀全部文章 <span>→</span></a>
        </div>
        <div class="article-grid">
          <a routerLink="/guides/first-tank"
            ><span class="article-index">GUIDE 01</span>
            <div class="article-art"><img src="/images/guide-first-tank.png" alt="設有水草與過濾設備的淡水魚缸" loading="lazy" /></div>
            <h3>第一個魚缸怎麼選？新手尺寸與設備指南</h3>
            <p>5 分鐘閱讀 · 新手入門</p></a
          ><a routerLink="/guides/water"
            ><span class="article-index">GUIDE 02</span>
            <div class="article-art"><img src="/images/guide-water.png" alt="魚缸過濾器與水流" loading="lazy" /></div>
            <h3>看懂養水：硝化系統不是越久越好</h3>
            <p>7 分鐘閱讀 · 水質管理</p></a
          ><a routerLink="/guides/mix"
            ><span class="article-index">GUIDE 03</span>
            <div class="article-art"><img src="/images/guide-mix.png" alt="水草魚缸中的多種小型觀賞魚" loading="lazy" /></div>
            <h3>混養之前，先確認這四個條件</h3>
            <p>4 分鐘閱讀 · 魚種搭配</p></a
          >
        </div>
      </div>
    </section>
  `,
  styles: [`
    .arrival-notice { width: min(520px, calc(100% - 32px)); max-height: min(740px, calc(100dvh - 32px)); padding: 0; border: 0; border-radius: 20px; overflow-y: auto; color: #123f3d; background: #fff; box-shadow: 0 24px 80px #062d2d66; }
    .arrival-notice::backdrop { background: rgba(4, 30, 31, .62); }
    .arrival-notice__header { display: flex; justify-content: space-between; gap: 20px; padding: 26px 28px; color: white; background: #0d4a48; }
    .arrival-notice__header span { color: #a5e4c8; font-size: 12px; font-weight: 700; letter-spacing: .08em; }
    .arrival-notice__header h2 { margin: 8px 0; color: white; font-size: 25px; }
    .arrival-notice__header p { margin: 0; color: #d7eae3; font-size: 13px; line-height: 1.6; }
    .arrival-notice__close { flex: 0 0 36px; width: 36px; height: 36px; border: 1px solid #ffffff70; border-radius: 50%; background: transparent; color: white; font-size: 25px; line-height: 1; cursor: pointer; }
    .arrival-notice__body { padding: 24px 28px 28px; }
    .arrival-notice ol { display: grid; gap: 12px; margin: 0; padding: 0; list-style: none; }
    .arrival-notice li { display: flex; gap: 13px; align-items: flex-start; padding: 14px; border: 1px solid #e2ede7; border-radius: 12px; background: #f8fbf9; }
    .arrival-notice li > b { flex: 0 0 26px; width: 26px; height: 26px; display: grid; place-items: center; border-radius: 50%; background: #d7efe2; color: #176b4c; font-size: 13px; }
    .arrival-notice li strong { font-size: 14px; }
    .arrival-notice li p, .arrival-notice__note { margin: 5px 0 0; color: #607b73; font-size: 12px; line-height: 1.7; }
    .arrival-notice__note { margin-top: 16px; }
    .arrival-notice__actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-top: 20px; }
    .arrival-notice__actions a { color: #16774c; font-size: 13px; font-weight: 700; }
    .arrival-notice__actions button { padding: 11px 22px; border: 0; border-radius: 999px; background: #0d4a48; color: white; font-weight: 700; cursor: pointer; }
    .arrival-notice button:focus-visible, .arrival-notice a:focus-visible { outline: 3px solid #73c9a2; outline-offset: 3px; }
    @media (max-width: 600px) { .arrival-notice__header, .arrival-notice__body { padding: 20px; } }
    .guide-preview .article-art { overflow: hidden; }
    .guide-preview .article-art img { display: block; width: 100%; height: 100%; object-fit: cover; }
    .category-card__icon img { width: 60px; height: 60px; object-fit: contain; }
    .lobby-shade { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(5, 37, 37, .32), rgba(5, 37, 37, .62)); pointer-events: none; }
    .lobby-connect { position: absolute; z-index: 1; top: 24px; right: 24px; width: min(520px, 43%); padding: 26px; border: 1px solid #ffffff45; border-radius: 20px; background: rgba(8, 57, 57, .86); box-shadow: 0 18px 55px #001f1d66; color: white; }
    .lobby-connect__intro > span { color: #ffac99; font-size: 11px; font-weight: 800; letter-spacing: .16em; }
    .lobby-connect h1 { margin: 8px 0; font-size: clamp(24px, 2.4vw, 34px); line-height: 1.25; }
    .lobby-connect p { margin: 0 0 18px; color: #c8e1da; font-size: 13px; line-height: 1.6; }
    .lobby-connect__links { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .lobby-connect__links a { display: flex; align-items: center; gap: 10px; min-width: 0; padding: 10px; border: 1px solid #ffffff35; border-radius: 12px; background: #ffffff10; color: white; }
    .lobby-connect__links a:hover, .lobby-connect__links a:focus-visible { background: #ffffff24; outline: 2px solid #9de3ba; outline-offset: 2px; }
    .lobby-connect__links img { flex: 0 0 78px; width: 78px; height: 78px; object-fit: contain; border-radius: 7px; background: white; }
    .lobby-connect__links span { min-width: 0; display: grid; gap: 5px; }
    .lobby-connect__links b { font-size: 14px; }
    .lobby-connect__links small { color: #d2e8df; font-size: 11px; line-height: 1.4; }
    .lobby-connect__links strong { color: #9de3ba; font-size: 11px; }
    @media (max-width: 900px) { .lobby-connect { width: min(480px, 75%); padding: 18px; } .lobby-connect__links img { width: 64px; height: 64px; flex-basis: 64px; } }
    @media (max-width: 600px) { .lobby-carousel { aspect-ratio: auto; min-height: 480px; } .lobby-connect { top: 20px; left: 48px; right: 48px; width: auto; padding: 18px; } .lobby-connect__links { grid-template-columns: 1fr; } .lobby-connect__links img { width: 72px; height: 72px; flex-basis: 72px; } }
    .featured-section { padding: 24px 0; }
    .featured-section > .container { width: calc(100% - 48px); }
    .featured-section .section-heading { margin: 0 0 8px 52px; }
    .featured-carousel { position: relative; }
    .featured-track { display: flex; overflow-x: auto; scroll-behavior: auto; padding: 10px 2px 12px; scrollbar-width: none; }
    .featured-items { flex: 0 0 auto; display: flex; gap: 16px; padding-right: 16px; }
    .featured-items--copy { display: none; }
    .featured-track.is-looping .featured-items--copy { display: flex; }
    .featured-track::-webkit-scrollbar { display: none; }
    .featured-track { cursor: grab; }
    .featured-track.is-dragging { cursor: grabbing; user-select: none; }
    .featured-slide { flex: 0 0 clamp(190px, 16vw, 230px); scroll-snap-align: start; min-width: 0; transform: scale(.97); transition: transform .25s; }
    .featured-slide.is-current { transform: scale(1); }
    .featured-footer { display: flex; justify-content: flex-end; margin-top: 4px; }
    .featured-arrow { position: absolute; top: 50%; transform: translateY(-50%); width: 40px; height: 40px; border-radius: 50%; border: 1px solid #bfd0ca; background: #fff; color: #0d4548; font-size: 26px; cursor: pointer; }
    .featured-arrow--previous { left: 0; }
    .featured-arrow--next { right: 0; }
    .featured-arrow:disabled { opacity: .35; cursor: default; }
    .featured-empty { color: #617a75; }
    .store-location { padding: 76px 0; color: #f2f8f5; background: #103f40; }
    .location-grid { display: grid; grid-template-columns: minmax(0, .9fr) minmax(0, 1.1fr); align-items: center; gap: 72px; }
    .location-copy h2 { margin: 12px 0; font-size: clamp(34px, 4vw, 48px); font-weight: 600; letter-spacing: -.03em; }
    .location-intro { margin: 0 0 24px; color: #b5d1ca; line-height: 1.7; }
    .location-details { border-top: 1px solid #ffffff20; }
    .location-detail { display: flex; align-items: flex-start; gap: 14px; padding: 16px 0; border-bottom: 1px solid #ffffff20; }
    .location-icon { flex: 0 0 34px; width: 34px; height: 34px; display: grid; place-items: center; border: 1px solid #6ca39759; border-radius: 10px; color: #95d2b7; background: #ffffff09; font-size: 20px; line-height: 1; }
    .location-icon--parking { font-size: 14px; font-weight: 800; }
    .location-detail b { display: block; margin-bottom: 4px; color: #f3faf6; font-size: 13px; }
    .location-detail p { margin: 0; color: #c2d8d2; font-size: 14px; line-height: 1.7; }
    .location-directions { display: inline-flex; align-items: center; gap: 18px; margin-top: 24px; padding: 12px 17px; border: 1px solid #a1c5b7; border-radius: 9px; color: #f7fcf9; font-weight: 700; font-size: 13px; transition: background .2s; }
    .location-directions:hover { background: #ffffff18; }
    .location-map { overflow: hidden; border: 1px solid #ffffff27; border-radius: 16px; background: #0c3435; box-shadow: 0 18px 45px #052b2d42; }
    .location-map__header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 15px 18px; font-size: 12px; font-weight: 700; }
    .location-map__header span { display: inline-flex; align-items: center; gap: 8px; }
    .location-map__header i { width: 7px; height: 7px; border-radius: 50%; background: #68d59b; }
    .location-map__header small { color: #9abdb3; font-weight: 400; }
    .location-map iframe { display: block; width: 100%; height: 390px; border: 0; background: #e4ebe7; }
    @media (max-width: 800px) { .store-location { padding: 55px 0; } .location-grid { grid-template-columns: 1fr; gap: 30px; } .location-map iframe { height: 320px; } }
    @media (max-width: 600px) { .featured-section { padding: 20px 0; } .featured-section > .container { width: calc(100% - 28px); } .featured-section .section-heading { margin-left: 0; } .featured-slide { flex-basis: max(135px, calc((100vw - 44px) / 2)); } }
    @media (prefers-reduced-motion: reduce) { .featured-track { scroll-behavior: auto; } .featured-slide { transition: none; } }
  `],
})
export class HomePageComponent implements AfterViewInit {
  readonly store = inject(StoreService);
  @ViewChild('arrivalNotice') private arrivalNotice!: ElementRef<HTMLDialogElement>;
  readonly categoryImages: Record<string, string> = { fish: '/images/categories/Index_1.png', equipment: '/images/categories/Index_2.png', food: '/images/categories/Index_3.png' };
  readonly slides = Array.from({ length: 5 }, (_, index) => `/images/lobby/Lobby_${index + 1}.jpg`);
  readonly activeSlide = signal(0);
  readonly featuredGroups = computed(() => [
    { slug: 'fish', title: '熱門觀賞魚' },
    { slug: 'equipment', title: '熱門用具' },
    { slug: 'food', title: '熱門飼料' },
  ].map(group => ({ ...group, products: this.store.featuredProducts().filter(product => product.groupSlug === group.slug) })));
  private timer?: ReturnType<typeof setInterval>;
  private featuredAnimation?: number;
  private featuredLastFrame = 0;
  private featuredPositions = new WeakMap<HTMLElement, number>();
  private featuredDrag?: { track: HTMLElement; pointerId: number; startX: number; startScroll: number; moved: boolean };
  private suppressFeaturedClick = false;
  private readonly blockDraggedClick = (event: MouseEvent) => {
    if (this.suppressFeaturedClick) { event.preventDefault(); event.stopPropagation(); this.suppressFeaturedClick = false; }
  };
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  constructor() {
    this.resume();
    this.store.startFeatured();
    this.host.nativeElement.addEventListener('click', this.blockDraggedClick, true);
    inject(DestroyRef).onDestroy(() => { this.pause(); if (this.featuredAnimation !== undefined) cancelAnimationFrame(this.featuredAnimation); this.host.nativeElement.removeEventListener('click', this.blockDraggedClick, true); this.store.stopFeatured(); });
  }
  ngAfterViewInit(): void {
    window.scrollTo({ top: 0, behavior: 'instant' });
    this.arrivalNotice.nativeElement.showModal();
    this.featuredAnimation = requestAnimationFrame(time => this.animateFeatured(time));
  }
  move(offset: number): void { this.activeSlide.update(index => (index + offset + this.slides.length) % this.slides.length); }
  pause(): void { clearInterval(this.timer); this.timer = undefined; }
  resume(): void { if (!this.timer && !this.reducedMotion.matches) this.timer = setInterval(() => this.move(1), 5000); }
  onFocusOut(event: FocusEvent): void {
    if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) this.resume();
  }
  pauseFeatured(event: Event): void {
    const track = event.currentTarget as HTMLElement;
    if (event.type === 'mouseenter') track.dataset['hovered'] = 'true';
    else if ((event.target as HTMLElement).matches(':focus-visible')) track.dataset['focused'] = 'true';
  }
  resumeFeatured(event: Event): void {
    const track = event.currentTarget as HTMLElement;
    if (event.type === 'mouseleave') {
      delete track.dataset['hovered'];
      if (this.featuredDrag?.track === track && !this.featuredDrag.moved) this.featuredDrag = undefined;
    }
    else if (!track.contains((event as FocusEvent).relatedTarget as Node | null)) delete track.dataset['focused'];
    this.featuredPositions.set(track, track.scrollLeft);
  }
  startFeaturedDrag(event: PointerEvent): void {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    const track = event.currentTarget as HTMLElement;
    if (track.scrollWidth <= track.clientWidth) return;
    this.featuredDrag = { track, pointerId: event.pointerId, startX: event.clientX, startScroll: track.scrollLeft, moved: false };
  }
  moveFeaturedDrag(event: PointerEvent): void {
    const drag = this.featuredDrag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const distance = event.clientX - drag.startX;
    if (!drag.moved && Math.abs(distance) < 5) return;
    if (!drag.moved) drag.track.setPointerCapture(event.pointerId);
    drag.moved = true;
    drag.track.classList.add('is-dragging');
    const width = (drag.track.firstElementChild as HTMLElement | null)?.offsetWidth ?? 0;
    const target = drag.startScroll - distance;
    drag.track.scrollLeft = width > 0 && drag.track.classList.contains('is-looping') ? ((target % width) + width) % width : target;
    this.featuredPositions.set(drag.track, drag.track.scrollLeft);
    event.preventDefault();
  }
  endFeaturedDrag(event: PointerEvent): void {
    const drag = this.featuredDrag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    drag.track.classList.remove('is-dragging');
    if (drag.track.hasPointerCapture(event.pointerId)) drag.track.releasePointerCapture(event.pointerId);
    if (drag.moved && event.type === 'pointerup') {
      this.suppressFeaturedClick = true;
      setTimeout(() => { this.suppressFeaturedClick = false; }, 0);
    }
    this.featuredPositions.set(drag.track, drag.track.scrollLeft);
    this.featuredDrag = undefined;
  }
  private animateFeatured(time: number): void {
    const elapsed = this.featuredLastFrame ? Math.min(time - this.featuredLastFrame, 50) : 0;
    this.featuredLastFrame = time;
    this.host.nativeElement.querySelectorAll<HTMLElement>('.featured-track').forEach(track => {
        const items = track.firstElementChild as HTMLElement | null;
        const copy = track.querySelector<HTMLElement>('.featured-items--copy');
        if (!items || !copy) return;
        const width = items.offsetWidth;
        const looping = width > track.clientWidth + 1;
        track.classList.toggle('is-looping', looping);
        if (!copy.dataset['initialized']) {
          copy.querySelectorAll<HTMLElement>('a, button, input, select, textarea, [tabindex]').forEach(element => element.tabIndex = -1);
          copy.dataset['initialized'] = 'true';
        }
        if (!looping || this.reducedMotion.matches || track.dataset['hovered'] || track.dataset['focused'] || this.featuredDrag?.track === track) return;
        const previous = this.featuredPositions.get(track) ?? track.scrollLeft;
        const position = Math.abs(track.scrollLeft - previous) > 2 ? track.scrollLeft : previous;
        const next = (position + elapsed * 0.04) % width;
        this.featuredPositions.set(track, next);
        track.scrollLeft = next;
      });
    this.featuredAnimation = requestAnimationFrame(next => this.animateFeatured(next));
  }
}
