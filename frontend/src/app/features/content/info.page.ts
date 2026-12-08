import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink, RouterLinkActive } from '@angular/router';
import { DeliveryNoticeComponent } from '../../shared/components/delivery-notice.component';

@Component({
  selector: 'app-info-page',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, DeliveryNoticeComponent],
  template: `<section class="page-hero page-hero--info">
      <div class="container">
        <div>
          <span class="eyebrow">{{ eyebrow }}</span>
          <h1>{{ title }}</h1>
          <p>{{ intro }}</p>
        </div>
      </div>
    </section>
    <section class="section">
      <div class="container info-layout">
        <aside class="info-nav" aria-label="資訊導覽">
          <b>資訊導覽</b>
          <a routerLink="/info/about" routerLinkActive="active" ariaCurrentWhenActive="page">關於 魚軒水族館</a>
          <a routerLink="/info/shipping" routerLinkActive="active" ariaCurrentWhenActive="page">付款與配送</a>
          <a routerLink="/info/returns" routerLinkActive="active" ariaCurrentWhenActive="page">到貨與售後</a>
          <a routerLink="/info/vip" routerLinkActive="active" ariaCurrentWhenActive="page">會員權益</a>
          <a routerLink="/contact">聯絡我們</a>
        </aside>
        <article class="prose">
          @if (kind === 'about') {
            <h2>讓每個人都能安心開始水族生活</h2>
            <p>
              魚軒水族館
              是為水族零售品牌準備的示範商城。我們把複雜的飼養資訊整理得清楚、可理解，讓選購不再只靠運氣。
            </p>
            <blockquote>好的水族店，不只是把商品放上架，而是把「適不適合」說清楚。</blockquote>
            <h3>我們在意的三件事</h3>
            <div class="value-grid">
              <div>
                <b>透明</b>
                <p>尺寸、難度、庫存與照護條件清楚呈現。</p>
              </div>
              <div>
                <b>穩定</b>
                <p>經過觀察再上架，依季節安排出貨。</p>
              </div>
              <div>
                <b>陪伴</b>
                <p>到貨不是結束，有問題都能找到人。</p>
              </div>
            </div>
          } @else if (kind === 'shipping') {
            <h2>付款與配送方式</h2>
            <p>以下內容為前端展示文字，正式營運前需依實際物流、金流與活體配送政策確認。</p>
            <h3>宅配時間</h3>
            <ol>
              <li><b>宅配日</b><span>週一至週五。</span></li>
              <li><b>六日訂單</b><span>順延到下週一配送。</span></li>
              <li><b>暫停宅配</b><span>颱風天、連假停止宅配服務。</span></li>
            </ol>
            <app-delivery-notice />
            <h3>付款方式</h3>
            <p>第一階段可提供 ATM 虛擬帳號；正式串接後再加入信用卡與第三方支付。</p>
          } @else if (kind === 'returns') {
            <h2>到貨檢查與售後協助</h2>
            <p>收到包裹後請先確認外箱與袋內狀況，活體商品請勿立即拆袋入缸。</p>
            <ol>
              <li><b>拍攝開箱</b><span>從未拆封外箱開始連續錄影。</span></li>
              <li><b>聯絡客服</b><span>發現異常請在收到貨一小時內聯絡官方 LINE 客服，並提供影片與訂單編號。</span></li>
              <li><b>保持原狀</b><span>等待客服協助判斷，再進行後續處理。</span></li>
            </ol>
            <app-delivery-notice />
            <div class="notice-box">
              活體並非一般商品，實際退換貨規範需依營業地區法規與物流條件制定。
            </div>
          } @else {
            <div class="membership-intro">
              <span class="membership-kicker">A LITTLE MORE FOR YOU</span>
              <h2>一起享受水族生活</h2>
              <p>加入魚軒會員，讓每一次選購都更方便。</p>
            </div>
            <div class="membership-highlights">
              <div><span class="highlight-number">01</span><b>安心選購</b><p>登入後查看會員價格，輕鬆挑選喜歡的商品。</p></div>
              <div><span class="highlight-number">02</span><b>收藏心儀商品</b><p>將喜歡的商品加入收藏，方便下次回來查看。</p></div>
              <div><span class="highlight-number">03</span><b>訂單一目了然</b><p>隨時查看訂單紀錄與收件資料。</p></div>
            </div>
            <div class="membership-tier-heading"><span>MEMBERSHIP</span><h3>專屬你的會員旅程</h3></div>
            <div class="membership-tiers">
              <div class="membership-tier"><small>LEVEL 01</small><h3>一般會員</h3><p>免費加入，開始你的水族生活。</p><b>會員基本權益</b><p>會員價格・商品收藏・訂單查詢</p></div>
              <div class="membership-tier membership-tier--vip"><small>LEVEL 02</small><h3>VIP 會員</h3><p>享有一般會員權益。</p><b>年度累計商品消費 NT$15,000</b><p>確認付款後計入，扣除退款，不含運費。</p></div>
            </div>
            <p class="membership-note">年度消費於每年 1 月 1 日重新計算；當年度達標升級，資格至 12 月 31 日。</p>
          }
        </article>
      </div>
    </section>`,
  styles: [`
    .info-layout > .info-nav { gap: 5px; }
    .info-layout > .info-nav > b { margin-bottom: 8px; padding: 0 12px 12px; border-bottom: 1px solid #d7e2dd; font-size: 15px; }
    .info-layout > .info-nav > a { padding: 12px; border: 0; border-radius: 8px; font-size: 13px; font-weight: 700; }
    .info-layout > .info-nav > a.active { color: #fff; background: var(--deep); }
    .info-layout > .info-nav > a:focus-visible { outline: 2px solid var(--deep); outline-offset: 2px; }
    .page-hero--info > .container { padding-block: 32px; }
    .page-hero--info h1 { margin: 12px 0; font-size: clamp(36px, 5vw, 64px); line-height: 1.2; letter-spacing: normal; }
    .page-hero--info p { line-height: 1.6; }
    .membership-intro h2 { margin: 10px 0; }
    .membership-kicker, .membership-tier-heading > span { color: #df6754; font-size: 11px; font-weight: 800; letter-spacing: .16em; }
    .membership-highlights { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin: 28px 0 42px; }
    .membership-highlights > div { padding: 20px; border-radius: 15px; background: #e8f3ef; }
    .membership-highlights > div:nth-child(2) { background: #fbefe3; }
    .membership-highlights > div:nth-child(3) { background: #edf2df; }
    .highlight-number { display: block; color: #db735e; font-size: 11px; font-weight: 800; margin-bottom: 12px; }
    .membership-highlights b { display: block; font-size: 16px; }
    .membership-highlights p, .membership-tier p { font-size: 13px; line-height: 1.7; }
    .membership-tier-heading h3 { margin: 8px 0 18px; font-size: 24px; }
    .membership-tiers { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .membership-tier { padding: 24px; border: 1px solid #dce8e1; border-radius: 15px; background: #f7f8f3; }
    .membership-tier h3 { margin: 12px 0 6px; font-size: 24px; }
    .membership-tier small { letter-spacing: .12em; }
    .membership-tier b { display: block; margin-top: 24px; }
    .membership-tier--vip { color: #fff; background: #10484a; border-color: #10484a; }
    .membership-tier--vip p { color: #d5e6df; }
    .membership-note { margin-top: 16px; font-size: 12px; line-height: 1.8; }
    @media (max-width: 640px) { .membership-highlights, .membership-tiers { grid-template-columns: 1fr; } }
  `],
})
export class InfoPageComponent {
  private readonly data = inject(ActivatedRoute).snapshot.data;
  readonly kind = this.data['kind'];
  readonly title = this.data['title'];
  readonly eyebrow = this.data['eyebrow'];
  readonly intro = this.data['intro'];
}
