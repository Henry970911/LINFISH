import { Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-site-footer',
  standalone: true,
  imports: [RouterLink],
  template: `
    @if (showNewsletter) { <section class="newsletter">
      <div class="container newsletter__inner">
        <div>
          <span class="eyebrow">魚軒水族館電子報</span>
          <h2>把新魚、新知和優惠送進信箱</h2>
          <p>每兩週一封，不打擾，只分享真正有用的水族內容。</p>
        </div>
        <form class="newsletter__form">
          <input type="email" placeholder="你的 Email" aria-label="訂閱 Email" /><button
            class="btn btn--light"
            type="button"
          >
            免費訂閱
          </button>
        </form>
      </div>
    </section> }
    <footer class="site-footer">
      <div class="container footer-grid">
        <div class="footer-brand">
          <a class="brand brand--footer" routerLink="/"
            ><img class="brand__mark" src="images/linfish-logo.jpg" alt="" width="42" height="42"
            ><span><b>魚軒水族館</b><small>讓水族生活更簡單</small></span></a
          >
          <p>以清楚的飼養資訊、穩定的個體狀態與細心包裝，陪你建立喜歡的水中風景。</p>
          <div class="social-row"><a href="https://lin.ee/lXZexVN" target="_blank" rel="noopener noreferrer" aria-label="官方 LINE">LINE</a><a href="https://www.facebook.com/profile.php?id=61561628631885&locale=zh_TW" target="_blank" rel="noopener noreferrer" aria-label="Facebook">FB</a><a href="https://www.instagram.com/yuxuan.aquarium/" target="_blank" rel="noopener noreferrer" aria-label="Instagram">IG</a></div>
        </div>
        <div>
          <h3>開始逛逛</h3>
          <a routerLink="/catalog">所有商品</a
          ><a routerLink="/catalog" [queryParams]="{ view: 'new' }">特價專區</a
          ><a routerLink="/catalog" [queryParams]="{ category: 'tropical-fish' }">觀賞魚</a>
        </div>
        <div>
          <h3>購物協助</h3>
          <a routerLink="/info/shipping">付款與配送</a><a routerLink="/info/returns">到貨與售後</a
          ><a routerLink="/info/vip">會員權益</a><a routerLink="/contact">聯絡我們</a>
        </div>
        <div class="footer-hours">
          <div class="footer-hours__columns">
            <div>
              <h3>營業時間</h3>
              <p>週一至週六<br />早上 11:00～晚上 9:00</p>
              <p>週日<br />早上 11:00～晚上 6:00</p>
            </div>
            <div>
              <h3>宅配時間</h3>
              <p>週一至週四<br />六日訂單順延到下週一配送</p>
              <p>颱風天、連假停止宅配服務</p>
            </div>
          </div>
        </div>
      </div>
      <div></div>
      <div class="container footer-bottom">
        <span>© 2026 魚軒水族館</span><span>隱私權政策 · 網站使用條款</span>
      </div>
    </footer>
  `,
  styles: [`
    footer .footer-grid { grid-template-columns: minmax(200px, 1.5fr) minmax(85px, .65fr) minmax(85px, .65fr) minmax(300px, 1.8fr); gap: clamp(24px, 3vw, 48px); align-items: start; }
    .footer-hours__columns { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px; }
    .footer-hours__columns h3 { margin-top: 0; }
    .footer-hours__columns p { margin: 0 0 12px; }
    @media (max-width: 1000px) { footer .footer-grid { grid-template-columns: 1fr 1fr 1fr; gap: 32px; } footer .footer-hours { grid-column: 1 / -1; } }
    @media (max-width: 600px) { footer .footer-grid { grid-template-columns: 1fr 1fr; gap: 32px 24px; } footer .footer-brand { grid-column: 1 / -1; } .footer-hours__columns { gap: 18px; } }
  `],
})
export class SiteFooterComponent { @Input() showNewsletter = true; }
