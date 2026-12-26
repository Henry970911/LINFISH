import { Component, DestroyRef, ElementRef, NgZone, ViewChild, computed, effect, inject, input, signal } from '@angular/core';
import { Product } from '../../core/models/store.models';
import { StoreService } from '../../core/services/store.service';
import { ProductCardComponent } from '../../shared/components/product-card.component';

export function recommendationGroups(group: string): string[] {
  const groups = ['fish', 'equipment', 'food'];
  return groups.includes(group) ? groups.filter(item => item !== group) : [];
}

@Component({
  selector: 'app-recommended-products',
  standalone: true,
  imports: [ProductCardComponent],
  template: `
    <section class="recommendations" aria-labelledby="recommendations-title">
      <div class="container">
        <h2 id="recommendations-title">推薦商品</h2>
        @if (products().length) {
          <div #track class="recommendations__list" tabindex="0" role="region" aria-label="推薦商品" (mouseenter)="pause('hover')" (mouseleave)="leave()" (focusin)="focusIn($event)" (focusout)="focusOut($event)" (pointerdown)="startDrag($event)" (pointerup)="endDrag($event)" (pointercancel)="endDrag($event)" (lostpointercapture)="endDrag($event)" (dragstart)="$event.preventDefault()">
            <div class="recommendations__items">
              @for (item of products(); track item.id) { <div class="recommendations__item"><app-product-card [product]="item" /></div> }
            </div>
            <div class="recommendations__items recommendations__items--copy" aria-hidden="true">
              @for (item of products(); track item.id) { <div class="recommendations__item"><app-product-card [product]="item" /></div> }
            </div>
          </div>
          @if (error()) { <p class="recommendations__notice">部分推薦商品暫時無法載入。</p> }
        } @else if (loading()) { <p class="recommendations__notice">商品載入中…</p> }
        @else { <p class="recommendations__notice">{{error() ? '推薦商品暫時無法載入，請稍後再試。' : '目前暫無推薦商品。'}}</p> }
      </div>
    </section>
  `,
  styles: [`
    .recommendations { padding: 36px 0 44px; background: #f7f4ee; }
    .recommendations > .container { width: calc(100% - 48px); max-width: none; }
    h2 { margin: 0 0 18px; color: #173b3c; font-size: 24px; }
    .recommendations__list { display: flex; overflow-x: auto; padding: 4px 2px 14px; scrollbar-width: none; cursor: grab; }
    .recommendations__list.is-dragging { cursor: grabbing; user-select: none; }
    .recommendations__list::-webkit-scrollbar { display: none; }
    .recommendations__items { display: flex; flex: 0 0 auto; align-items: stretch; gap: 18px; padding-right: 18px; }
    .recommendations__items--copy { display: none; }
    .recommendations__list.is-looping .recommendations__items--copy { display: flex; }
    .recommendations__item { flex: 0 0 220px; min-width: 0; }
    .recommendations__item app-product-card { display: block; height: 100%; }
    .recommendations__notice { color: #617a75; font-size: 14px; }
    @media (max-width: 600px) { .recommendations { padding: 28px 0 34px; } .recommendations > .container { width: calc(100% - 28px); } h2 { font-size: 21px; } .recommendations__items { gap: 12px; padding-right: 12px; } .recommendations__item { flex-basis: max(145px, calc((100vw - 40px) / 2)); } }
  `],
})
export class RecommendedProductsComponent {
  readonly product = input.required<Product>();
  private readonly store = inject(StoreService);
  private readonly zone = inject(NgZone);
  private generation = 0;
  private animation?: number;
  private observer?: ResizeObserver;
  private track?: HTMLElement;
  private loopWidth = 0;
  private position = 0;
  private lastFrame = 0;
  private drag?: { pointerId: number; startX: number; startScroll: number; moved: boolean };
  private suppressClick = false;
  private readonly paused = new Set<string>();
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly productKey = computed(() => `${this.product().id}:${this.product().groupSlug}`);
  private loadedKey = '';
  readonly products = signal<Product[]>([]);
  readonly loading = signal(false);
  readonly error = signal(false);

  constructor() {
    inject(DestroyRef).onDestroy(() => { this.generation++; this.stopAnimation(); });
    effect(() => {
      const key = this.productKey();
      this.store.isMember(); // 登入狀態變更時重新取得有權限的價格。
      void this.load(key);
    });
  }

  @ViewChild('track') set trackElement(ref: ElementRef<HTMLElement> | undefined) {
    this.stopAnimation();
    if (!ref) return;
    this.track = ref.nativeElement;
    this.position = 0; this.lastFrame = 0;
    this.zone.runOutsideAngular(() => {
      const track = this.track!;
      track.addEventListener('click', this.blockDraggedClick, true);
      track.addEventListener('pointermove', this.moveDrag);
      window.addEventListener('blur', this.cancelDrag);
      const update = () => {
        const items = track.firstElementChild as HTMLElement | null;
        this.loopWidth = items && items.offsetWidth > track.clientWidth + 1 ? items.offsetWidth : 0;
        track.classList.toggle('is-looping', this.loopWidth > 0);
        track.querySelectorAll<HTMLElement>('.recommendations__items--copy a, .recommendations__items--copy button').forEach(element => element.tabIndex = -1);
      };
      if (typeof ResizeObserver !== 'undefined') { this.observer = new ResizeObserver(update); this.observer.observe(track); if (track.firstElementChild) this.observer.observe(track.firstElementChild); }
      update();
      const frame = (time: number) => {
        const elapsed = this.lastFrame ? Math.min(time - this.lastFrame, 50) : 0;
        this.lastFrame = time;
        if (this.loopWidth && !this.reducedMotion.matches && !this.paused.size && !document.hidden) {
          if (Math.abs(track.scrollLeft - this.position) > 2) this.position = track.scrollLeft;
          this.position = (this.position + elapsed * 0.04) % this.loopWidth;
          track.scrollLeft = this.position;
        }
        this.animation = requestAnimationFrame(frame);
      };
      this.animation = requestAnimationFrame(frame);
    });
  }
  pause(reason: string): void { this.paused.add(reason); }
  resume(reason: string): void { this.paused.delete(reason); }
  leave(): void {
    this.resume('hover');
    if (this.drag && !this.drag.moved) this.drag = undefined;
  }
  startDrag(event: PointerEvent): void {
    if (event.pointerType !== 'mouse' || event.button !== 0 || !this.track || this.track.scrollWidth <= this.track.clientWidth) return;
    this.resume('focus');
    this.drag = { pointerId: event.pointerId, startX: event.clientX, startScroll: this.track.scrollLeft, moved: false };
  }
  private readonly moveDrag = (event: PointerEvent): void => {
    const drag = this.drag; const track = this.track;
    if (!drag || !track || drag.pointerId !== event.pointerId) return;
    const distance = event.clientX - drag.startX;
    if (!drag.moved && Math.abs(distance) < 5) return;
    if (!drag.moved) track.setPointerCapture(event.pointerId);
    drag.moved = true; this.pause('drag'); track.classList.add('is-dragging');
    const target = drag.startScroll - distance;
    track.scrollLeft = this.loopWidth ? ((target % this.loopWidth) + this.loopWidth) % this.loopWidth : target;
    this.position = track.scrollLeft;
    event.preventDefault();
  };
  endDrag(event: PointerEvent): void {
    const drag = this.drag; const track = this.track;
    if (!drag || !track || drag.pointerId !== event.pointerId) return;
    this.drag = undefined;
    track.classList.remove('is-dragging');
    if (track.hasPointerCapture(event.pointerId)) track.releasePointerCapture(event.pointerId);
    if (drag.moved && event.type === 'pointerup') {
      this.suppressClick = true;
      setTimeout(() => { this.suppressClick = false; }, 0);
    }
    this.position = track.scrollLeft; this.lastFrame = 0; this.resume('drag');
    if (!track.matches(':hover')) this.resume('hover');
  }
  private readonly cancelDrag = (): void => {
    const track = this.track;
    if (track) {
      track.classList.remove('is-dragging');
      if (this.drag && track.hasPointerCapture(this.drag.pointerId)) track.releasePointerCapture(this.drag.pointerId);
      this.position = track.scrollLeft;
    }
    this.drag = undefined; this.paused.clear(); this.lastFrame = 0;
  };
  private readonly blockDraggedClick = (event: MouseEvent): void => {
    if (this.suppressClick) { event.preventDefault(); event.stopPropagation(); this.suppressClick = false; }
  };
  focusIn(event: FocusEvent): void { if ((event.target as HTMLElement).matches(':focus-visible')) this.pause('focus'); }
  focusOut(event: FocusEvent): void { if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) this.resume('focus'); }
  private stopAnimation(): void { if (this.animation !== undefined) cancelAnimationFrame(this.animation); this.animation = undefined; this.observer?.disconnect(); this.observer = undefined; this.track?.removeEventListener('click', this.blockDraggedClick, true); this.track?.removeEventListener('pointermove', this.moveDrag); window.removeEventListener('blur', this.cancelDrag); this.track = undefined; this.drag = undefined; this.paused.clear(); }

  private async load(key: string): Promise<void> {
    const generation = ++this.generation;
    if (this.loadedKey !== key) this.products.set([]);
    this.loadedKey = key; this.error.set(false);
    const [productId, group] = key.split(':');
    const groups = recommendationGroups(group);
    if (!groups.length) { this.loading.set(false); return; }
    this.loading.set(true);
    const results = await Promise.allSettled(groups.map(group => this.store.recommendationProducts(group)));
    if (generation !== this.generation) return;
    const lists = results.map(result => result.status === 'fulfilled' ? result.value : []);
    const items: Product[] = [];
    for (let index = 0; index < 4; index++) for (const list of lists) {
      const item = list[index];
      if (item && item.id !== Number(productId) && !items.some(existing => existing.id === item.id)) items.push(item);
    }
    this.products.set(items); this.error.set(results.some(result => result.status === 'rejected')); this.loading.set(false);
  }
}
