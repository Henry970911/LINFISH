import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

@Component({
  selector: 'app-guide-detail-page',
  standalone: true,
  imports: [RouterLink],
  template: `<article class="guide-article">
    <a class="guide-back" routerLink="/guides">← 水族小教室</a>
    <div class="guide-intro">
      <header>
        <span class="eyebrow">BEGINNER'S GUIDE</span>
        <h1>@if (title.includes('？')) { {{ title.split('？')[0] }}？<br />{{ title.split('？')[1] }} } @else { {{ title }} }</h1>
        <p>{{ lead }}</p>
      </header>
      <div class="guide-cover"><img [src]="coverImage" [alt]="coverAlt" /></div>
    </div>
    <div class="prose guide-body">
      <section class="guide-copy">
        <p class="lead-paragraph">養魚最常見的錯誤不是設備買得不夠，而是在還不了解魚缸條件之前，就先把喜歡的魚帶回家。</p>
        <h2>先從你能提供的環境開始</h2>
        <p>確認魚缸擺放位置、可用尺寸、日常換水是否方便，再決定設備與生物。穩定的日常維護，比一次買齊昂貴設備更重要。</p>
        <blockquote>先建立一個你照顧得來的系統，再選擇適合住進來的生物。</blockquote>
      </section>
      <section class="guide-checklist">
        <h2>新手的四項確認清單</h2>
        <ol>
          <li><b>空間與承重</b><span>一公升水接近一公斤，還需加上缸體、底砂與造景重量。</span></li>
          <li><b>換水動線</b><span>距離水源太遠，會讓日後每一次維護都變得困難。</span></li>
          <li><b>魚種成體尺寸</b><span>不要只看販售時的幼魚大小，要預留成長與活動空間。</span></li>
          <li><b>可投入時間</b><span>選擇與生活節奏相符的系統，才有機會長期穩定。</span></li>
        </ol>
      </section>
      <div class="article-cta">
        <span>還是不確定？</span>
        <h3>告訴我們你的空間與預算</h3>
        <p>客服可以協助整理第一份設備與魚種清單。</p>
        <a class="btn btn--coral" routerLink="/contact">詢問客服</a>
      </div>
    </div>
  </article>`,
  styles: [`
    .guide-article { width: min(1180px, calc(100% - 40px)); margin: 0 auto; }
    .guide-back { display: inline-block; margin: 42px 0 32px; color: #617a75; font-size: 13px; font-weight: 700; }
    .guide-back:hover { color: var(--deep); }
    .guide-intro { display: grid; grid-template-columns: minmax(0, .9fr) minmax(0, 1.1fr); gap: clamp(32px, 5vw, 72px); align-items: center; }
    .guide-intro header { min-width: 0; text-align: left; }
    .guide-intro h1 { font-size: clamp(34px, 3.5vw, 52px); letter-spacing: -.02em; }
    .guide-intro header > p { font-size: 16px; }
    .guide-intro .guide-cover { width: 100%; height: clamp(280px, 32vw, 420px); overflow: hidden; }
    .guide-cover img { display: block; width: 100%; height: 100%; object-fit: cover; }
    .guide-body { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 24px 60px; max-width: none; margin: 70px 0 100px; }
    .guide-body h2 { font-size: clamp(25px, 2.4vw, 34px); }
    .guide-copy .lead-paragraph { margin-top: 0; font-size: 20px; line-height: 1.8; }
    .guide-copy blockquote { font-size: 19px; line-height: 1.7; }
    .guide-checklist ol { margin-top: 0; }
    .guide-body .article-cta { grid-column: 1 / -1; margin-top: 12px; }
    @media (max-width: 800px) { .guide-intro, .guide-body { grid-template-columns: 1fr; } .guide-intro { gap: 28px; } .guide-body { gap: 30px; margin: 48px 0 70px; } .guide-body .article-cta { grid-column: auto; } }
    @media (max-width: 600px) { .guide-article { width: calc(100% - 28px); } .guide-back { margin: 26px 0; } .guide-intro .guide-cover { height: 260px; } }
  `],
})
export class GuideDetailPageComponent {
  private readonly slug = inject(ActivatedRoute).snapshot.paramMap.get('slug');
  readonly title =
    this.slug === 'water'
      ? '看懂養水：硝化系統不是越久越好'
      : this.slug === 'mix'
        ? '混養之前，先確認這四個條件'
        : '第一個魚缸怎麼選？新手尺寸與設備指南';
  readonly lead =
    this.slug === 'water'
      ? '用觀察與測試理解魚缸是否真的準備好了。'
      : this.slug === 'mix'
        ? '喜歡的魚不一定適合住在一起，先看懂關鍵條件。'
        : '先從空間、維護習慣與想養的魚開始，不讓設備清單帶著你走。';
  readonly coverImage = this.slug === 'water' ? '/images/article-water.png' : this.slug === 'mix' ? '/images/article-mix.png' : '/images/article-first-tank.png';
  readonly coverAlt = this.slug === 'water' ? '魚缸水質檢測與過濾設備' : this.slug === 'mix' ? '水草魚缸中不同水層的小型觀賞魚' : '準備魚缸空間與設備';
}
