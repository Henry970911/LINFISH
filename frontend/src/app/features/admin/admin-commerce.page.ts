import { CurrencyPipe } from '@angular/common';
import { Component, OnDestroy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, Subscription } from 'rxjs';
import { InventoryUpdatesService } from '../../core/services/inventory-updates.service';
import { environment } from '../../../environments/environment';
import { InventoryDraft, ProductSpecificationsComponent } from './product-specifications.component';

interface Category {
  id: number;
  proNo: string;
  categoryNo: string;
  categoryName: string;
}
interface MainCategory {
  proNo: string;
  name: string;
}
interface Product {
  id: number;
  productNo: string;
  categoryId: number;
  productName: string;
  categoryName: string;
  description: string | null;
  status: string;
  proNo: string;
  image: string | null;
  minimumPrice: number | null;
  maximumPrice: number | null;
  stock: number;
  videoUrl: string | null;
  variationName: string | null;
  variationMode: string;
  usesSharedInventory: boolean;
  isWeeklyFeatured?: boolean;
  isSaleFeatured?: boolean;
}
interface Sku {
  id: number;
  skuNo: string;
  skuName: string;
  price: number;
  stockQty: number;
  isActive: boolean;
  originalPrice: number | null;
  barcode: string | null;
  imageKey: string | null;
  imageUrl: string | null;
  taxTypeId: number | null;
  temperatureZone: string;
  shippingMethodIds: number[];
}
interface TaxOption {
  id: number;
  name: string;
  ratePercent: number;
  priceIncludesTax: boolean;
  allowMixed: boolean;
  isActive: boolean;
}
interface ShippingOption {
  id: number;
  name: string;
  temperatureZone: string;
  baseFee: number;
  freeThreshold: number | null;
  isActive: boolean;
}
interface BatchRow {
  clientId: string;
  skuName: string;
  price: number;
  originalPrice: number | null;
  stockQty: number;
  barcode: string;
  taxTypeId: number | null;
  temperatureZone: string;
  shippingMethodIds: number[];
  isActive: boolean;
}
interface SkuPriceRow {
  id: number;
  name: string;
  price: number;
  originalPrice: number | null;
  stockQty: number;
  expectedStockQty: number;
  isActive: boolean;
}
interface ProductImage {
  id: number;
  objectKey: string;
  url: string | null;
  sortOrder: number;
  isMain: boolean;
  altText: string | null;
}
interface PendingImage {
  id: string;
  file: File;
  preview: string;
}

@Component({
  selector: 'app-admin-commerce',
  standalone: true,
  imports: [FormsModule, CurrencyPipe, ProductSpecificationsComponent],
  template: `
    <!-- 2026-11-27：商品列表頁頂部間距比照訂單管理。 -->
    <div class="admin-page-head" [class.product-list-heading]="!editorOpen">
      <div>
        <h1>{{ editorOpen ? (editingId ? '編輯商品' : '新增商品') : '商品列表' }}</h1>
      </div>
      @if (!editorOpen) {
        <button type="button" class="admin-primary-btn" (click)="newProduct()">新增商品</button>
      } @else {
        <button type="button" class="admin-secondary-btn" (click)="closeEditor()">商品列表</button>
      }
    </div>
    @if (message()) {
      <p role="status">{{ message() }}</p>
    }
    <dialog #validationDialog class="validation-dialog" aria-labelledby="validation-title">
      <h2 id="validation-title">請確認商品資料</h2>
      <p>請先完成或修正以下項目，再儲存商品：</p>
      <ul>@for (issue of validationIssues; track $index) { <li>{{ issue }}</li> }</ul>
      <form method="dialog"><button class="admin-primary-btn" type="submit">返回修改</button></form>
    </dialog>
    <dialog #successDialog class="success-dialog" aria-labelledby="success-title" (cancel)="$event.preventDefault()">
      <div class="success-mark" aria-hidden="true">✓</div>
      <h2 id="success-title">商品儲存完成</h2>
      <p>{{ successMessage() }}</p>
      <p class="success-countdown" role="status">{{ transitionSeconds() }} 秒後回到商品列表</p>
      <div class="success-progress" aria-hidden="true"><span></span></div>
    </dialog>
    <dialog #previewDialog class="product-preview">
      <div class="preview-head">
        <div>
          <small>商品預覽</small>
          <h2>{{ form.productName || '尚未輸入商品名稱' }}</h2>

        </div>
        <form method="dialog"><button aria-label="關閉預覽">✕</button></form>
      </div>
      <p>
        {{ mainCategoryName(mainCategory) }}
        @if (form.categoryId) {
          › {{ categoryName(form.categoryId) }}
        }
      </p>
      <div class="image-grid">
        @for (image of images(); track image.id) {
          @if (image.url) {
            <img class="preview-image" [src]="image.url" [alt]="image.altText || '商品圖片'" />
          }
        }
        @for (image of pendingImages(); track image.id) {
          <img class="preview-image" [src]="image.preview" alt="待上傳商品圖片" />
        }
      </div>
      <p>{{ form.description || '尚未輸入商品說明。' }}</p>
      @if (form.videoUrl) {
        <p>已設定商品影片連結。</p>
      }
      <h3>商品規格與價格</h3>
      @for (s of skus(); track s.id) {
        <p>
          {{ s.skuName }} · {{ s.price | currency: 'TWD' : 'NT$' : '1.0-2' }} · 庫存 {{ s.stockQty }} ·
          {{ s.isActive ? '啟用' : '停用' }}
        </p>
      }
      @for (row of batchRows; track row.clientId) {
        <p>{{ row.skuName }} · {{ row.price | currency: 'TWD' : 'NT$' : '1.0-2' }} · 庫存 {{ row.stockQty }}（尚未儲存）</p>
      }
      @if (!selected()) {
        @for (row of inventoryRows; track row.id) {
          <p>{{ specLabel(row.attributes) }} · 庫存 {{ row.stock ?? '尚未設定' }}</p>
          @for (option of row.options; track $index) {
            <p>每次 {{ option.units }} · {{ option.price | currency: 'TWD' : 'NT$' : '1.0-2' }}</p>
          }
        }
      }
      <form method="dialog"><button class="admin-secondary-btn">關閉預覽</button></form>
    </dialog>
    @if (!editorOpen) {
      <section class="admin-card editor-card" [class.list-transition]="transitioning()">
        <h2>
          全部商品 <small>共 {{ products().length }} 件</small>
        </h2>

        <div class="editor-three">
          <label>搜尋商品<input [(ngModel)]="keyword" (ngModelChange)="productPage = 1" placeholder="輸入商品名稱" /></label>

          <label>主分類<select [(ngModel)]="filterMain" (ngModelChange)="productPage = 1">
              <option value="">全部分類</option>
              @for (c of mainCategories(); track c.proNo) {
                <option [value]="c.proNo">{{ c.name }}</option>
              }
            </select></label>

            <label>上架狀態<select [(ngModel)]="filterStatus" (ngModelChange)="productPage = 1">
              <option value="">全部狀態</option>
              <option value="ACTIVE">上架</option>
              <option value="DRAFT">草稿</option>
              <option value="INACTIVE">下架</option>
            </select></label>
        </div>
        @for (p of pagedProducts; track p.id) {
          <div class="admin-line-item listing-row">
            @if (p.image) {
              <img [src]="p.image" [alt]="p.productName" class="listing-image" />
            } @else {
              <span class="listing-image listing-image--empty">▧</span>
            }
            <p>
              <b>{{ p.productName }}</b><small>{{ mainCategoryName(p.proNo) }} › {{ p.categoryName }} · {{ statusName(p.status) }}</small>
            </p>
            <span class="listing-price">
              @if (p.minimumPrice !== null) {
                {{ p.minimumPrice | currency: 'TWD' : 'NT$' : '1.0-2' }}
                @if (p.maximumPrice !== p.minimumPrice) {
                  ～ {{ p.maximumPrice | currency: 'TWD' : 'NT$' : '1.0-2' }}
                }
              } @else {
                尚未設定價格
              }</span>

              <span>庫存 {{ p.stock }}</span><button type="button" (click)="edit(p)">編輯</button><button type="button" [disabled]="busy()" (click)="toggleStatus(p)">
              {{ p.status === 'ACTIVE' ? '下架' : '上架' }}</button>

              <button type="button" [disabled]="busy()" (click)="deleteProduct(p)">刪除</button>
              <span class="listing-feature-switch"><span>特價專區</span><button type="button" class="weekly-switch" [class.is-enabled]="p.isSaleFeatured" role="switch" [attr.aria-checked]="!!p.isSaleFeatured" [attr.aria-label]="p.productName + '特價專區'" [disabled]="busy()" (click)="toggleSaleFeatured(p)"><span class="weekly-current" aria-hidden="true">{{ p.isSaleFeatured ? '啟用' : '不啟用' }}</span><span class="weekly-next" aria-hidden="true">{{ p.isSaleFeatured ? '不啟用' : '啟用' }}</span><i aria-hidden="true"></i></button></span>
              <span class="listing-feature-switch"><span>首頁跑馬燈</span><button type="button" class="weekly-switch" [class.is-enabled]="p.isWeeklyFeatured" role="switch" [attr.aria-checked]="!!p.isWeeklyFeatured" [attr.aria-label]="p.productName + '首頁跑馬燈'" [disabled]="busy()" (click)="toggleWeeklyFeatured(p)"><span class="weekly-current" aria-hidden="true">{{ p.isWeeklyFeatured ? '啟用' : '不啟用' }}</span><span class="weekly-next" aria-hidden="true">{{ p.isWeeklyFeatured ? '不啟用' : '啟用' }}</span><i aria-hidden="true"></i></button></span>
          </div>
        } @empty {
          <p>沒有符合條件的商品。</p>
        }
        @if (productPageCount > 1) {
          <nav class="product-pagination" aria-label="商品列表分頁">
            <button type="button" (click)="productPage = currentProductPage - 1" [disabled]="currentProductPage === 1"><span aria-hidden="true">←</span> 上一頁</button>
            <span class="product-pagination__count" aria-live="polite">第 <strong>{{ currentProductPage }}</strong> / {{ productPageCount }} 頁</span>
            <button type="button" (click)="productPage = currentProductPage + 1" [disabled]="currentProductPage === productPageCount">下一頁 <span aria-hidden="true">→</span></button>
          </nav>
        }
      </section>

    } @else {
      <section class="admin-card editor-card">
        <h5 class="product-section-title">商品圖片 [格式 : JPG or PNG, 單張 5 MB, 商品最多 20 張。第一張上傳成功的圖片會作為主圖]</h5>
        <div class="image-grid">
          @for (image of images(); track image.id; let index = $index) {
            <div class="image-card">
              @if (image.url) {
                <img [src]="image.url" [alt]="image.altText || '商品圖片'" />
              } @else {
                <span>圖片無法顯示</span>
              }
              <div>
                <b>{{ image.isMain ? '主圖' : '商品圖' }}</b>
                @if (!image.isMain) {
                  <button type="button" [disabled]="busy()" (click)="setMain(image.id)">設為主圖</button>
                }
                <button type="button" [disabled]="busy() || index === 0" (click)="moveImage(index, -1)" aria-label="往前移動圖片">←</button>

                <button type="button" [disabled]="busy() || index === images().length - 1" (click)="moveImage(index, 1)" aria-label="往後移動圖片">→</button><button type="button" [disabled]="busy()" (click)="deleteImage(image.id)">移除</button>
              </div>
            </div>
          }
          @for (image of pendingImages(); track image.id) {
            <div class="image-card">
              <img [src]="image.preview" alt="待上傳的商品圖片" />
              <div><b>待上傳</b><button type="button" (click)="removePending(image.id)">移除</button></div>
            </div>
          }
          <label class="image-add">＋ 選擇圖片<input type="file" accept="image/jpeg,image/png" multiple (change)="queueImages($event)" /></label>

        </div>
        @if (pendingImages().length && selected()) {
          <button type="button" class="admin-secondary-btn" [disabled]="busy()" (click)="uploadPending()">上傳待處理圖片</button>
        } @else if (pendingImages().length) {
          <small>儲存商品資料後會開始上傳圖片。</small>
        }
      </section>

      <section class="admin-card editor-card">
        <h2 class="product-section-title">{{ editingId ? '編輯商品' : '新增商品' }}</h2>

        @if (categories().length === 0) {
          <p>尚無啟用的商品細分類，請先確認 product_category 資料。</p>
        }

        <form id="product-editor-form" (ngSubmit)="saveProduct(validationDialog, successDialog)" #productForm="ngForm">

            <label>商品名稱<input name="productName" [(ngModel)]="form.productName" maxlength="150" required /></label>

            <label>商品主分類
              <select name="mainCategory" [(ngModel)]="mainCategory" (ngModelChange)="changeMainCategory()" required [disabled]="!!editingId">
                <option value="">請選擇主分類</option>
                  @for (c of mainCategories(); track c.proNo) {
                    <option [value]="c.proNo">{{ c.name }}</option>
                  }
              </select>
            </label>

            <label>商品次分類
              <select name="categoryId" [(ngModel)]="form.categoryId" required [disabled]="!mainCategory || !!editingId">
                <option [ngValue]="0">請選擇次分類</option>
                  @for (c of categories(); track c.id) {
                    @if (c.proNo === mainCategory) {
                      <option [ngValue]="c.id">{{ c.categoryName }}</option>
                    }
                  }
              </select>
            </label>

            <label>商品狀態
              <select name="status" [(ngModel)]="form.status">
                <option value="DRAFT">商品草稿</option>
                <option value="ACTIVE">上架商品</option>
                <option value="INACTIVE">下架商品</option>
              </select>
            </label>
            <div class="weekly-form-control"><b>特價專區</b>
              <span><button type="button" class="weekly-switch" [class.is-enabled]="form.isSaleFeatured" role="switch" [attr.aria-checked]="form.isSaleFeatured" aria-label="特價專區" (click)="form.isSaleFeatured = !form.isSaleFeatured"><span class="weekly-current" aria-hidden="true">{{ form.isSaleFeatured ? '啟用' : '不啟用' }}</span><span class="weekly-next" aria-hidden="true">{{ form.isSaleFeatured ? '不啟用' : '啟用' }}</span><i aria-hidden="true"></i></button></span>
            </div>
            <div class="weekly-form-control"><b>首頁跑馬燈</b>
              <span><button type="button" class="weekly-switch" [class.is-enabled]="form.isWeeklyFeatured" role="switch" [attr.aria-checked]="form.isWeeklyFeatured" aria-label="首頁跑馬燈" (click)="form.isWeeklyFeatured = !form.isWeeklyFeatured"><span class="weekly-current" aria-hidden="true">{{ form.isWeeklyFeatured ? '啟用' : '不啟用' }}</span><span class="weekly-next" aria-hidden="true">{{ form.isWeeklyFeatured ? '不啟用' : '啟用' }}</span><i aria-hidden="true"></i></button></span>
            </div>

          @if (editingId) {
            <p>商品建立後分類不可變更；若需要其他分類，請重新建立商品。</p>
          }
          
          <label class="full-width">商品說明<textarea name="description" [(ngModel)]="form.description" maxlength="10000" required></textarea></label>

          <label class="full-width">影片連結(選填)<input name="videoUrl" [(ngModel)]="form.videoUrl" placeholder="https://" maxlength="2048" /></label>

        </form>
      </section>

      @if (!editingId || selected()?.usesSharedInventory) {
        @if (editingId && !inventoryReady()) {
          <section class="admin-card editor-card"><p>商品規格載入中或載入失敗，請確認上方訊息。</p></section>
        } @else {
        <app-product-specifications
          [category]="mainCategory"
          [rows]="inventoryRows"
          [total]="inventoryTotal"
          [taxes]="taxes()"
          [shipping]="shipping()"
          (draftChange)="inventoryRows = $event.rows; inventoryTotal = $event.total"
        />
        }
      }
      @if (editingId && !selected()?.usesSharedInventory) {
        <section class="admin-card editor-card">
          <h2>{{ selected()?.productName || form.productName || '商品' }}的規格</h2>

          @if (form.variationMode === 'MULTI') {
            @if (priceRows.length) {
              <div class="bulk-panel">
                <h3>價格與庫存</h3>
                <p>可逐項修改，或將批次設定套用至所有已儲存規格。</p>
                <div class="bulk-apply">
                  <label>批次售價<input type="number" min="0" step="0.01" [(ngModel)]="existingBatchPrice" /></label>

                  <button type="button" (click)="applyExisting('price')">套用售價</button><label>批次庫存<input type="number" min="0" step="1" [(ngModel)]="existingBatchStock" /></label><button type="button" (click)="applyExisting('stock')">套用庫存</button>
                </div>
                @for (row of priceRows; track row.id) {
                  <div class="bulk-row">
                    <b>{{ row.name }}</b><label>售價<input type="number" min="0" step="0.01" [(ngModel)]="row.price" /></label>

                    <label>原價<input type="number" min="0" step="0.01" [(ngModel)]="row.originalPrice" /></label><label>庫存<input type="number" min="0" step="1" [(ngModel)]="row.stockQty" /></label><label class="shipping-choice"><input type="checkbox" [(ngModel)]="row.isActive" />啟用</label>

                  </div>
                }
                <button type="button" class="admin-primary-btn" [disabled]="busy() || !priceRowsDirty" (click)="saveExistingPrices()">儲存價格與庫存</button>

                <button type="button" [disabled]="busy() || !priceRowsDirty" (click)="resetPriceRows()">取消變更</button>
              </div>
            }
            <div class="bulk-panel">
              <h3>新增多個規格</h3>
              <p>輸入一個規格後按 Enter，或以逗號分隔；可分別設定價格及庫存。</p>
              <div class="bulk-add">
                <input [(ngModel)]="batchInput" (keydown.enter)="$event.preventDefault(); addBatchRows()" placeholder="例如：10cm、15cm、20cm" /><button
                  type="button"
                  (click)="addBatchRows()">
                  新增選項
                </button>
              </div>
              @if (batchRows.length) {
                <div class="bulk-apply">
                  <label>批次售價<input type="number" min="0" step="0.01" [(ngModel)]="batchPrice" /></label>

                  <button type="button" (click)="applyBatch('price')">套用售價</button><label>批次庫存<input type="number" min="0" step="1" [(ngModel)]="batchStock" /></label><button type="button" (click)="applyBatch('stock')">套用庫存</button>
                </div>
                @for (row of batchRows; track row.clientId) {
                  <div class="bulk-row">
                    <b>{{ row.skuName }}</b><label>售價<input type="number" min="0" step="0.01" [(ngModel)]="row.price" /></label>

                    <label>原價<input type="number" min="0" step="0.01" [(ngModel)]="row.originalPrice" /></label><label>庫存<input type="number" min="0" step="1" [(ngModel)]="row.stockQty" /></label><label>條碼<input [(ngModel)]="row.barcode" maxlength="100" /></label><label>稅別<select [(ngModel)]="row.taxTypeId">
                        <option [ngValue]="null">請選擇</option>
                        @for (t of taxes(); track t.id) {
                          @if (t.isActive) {
                            <option [ngValue]="t.id">{{ t.name }}</option>
                          }
                        }
                      </select></label>

                      <label>溫層<select [(ngModel)]="row.temperatureZone" (ngModelChange)="row.shippingMethodIds = []">
                        <option value="AMBIENT">常溫</option>
                        <option value="CHILLED">冷藏</option>
                        <option value="FROZEN">冷凍</option>
                      </select></label>

                      <label class="shipping-choice"><input type="checkbox" [(ngModel)]="row.isActive" />啟用</label><button type="button" (click)="removeBatchRow(row.clientId)">移除</button>
                    <fieldset>
                      <legend>限用物流（不勾選代表不限制相同溫層物流）</legend>
                      @for (method of shipping(); track method.id) {
                        @if (method.isActive && method.temperatureZone === row.temperatureZone) {
                          <label class="shipping-choice"><input type="checkbox" [checked]="row.shippingMethodIds.includes(method.id)" (change)="setBatchShipping(row, method.id, $any($event.target).checked)" />{{
                              method.name
                            }}</label>
                        }
                      }
                    </fieldset>
                  </div>
                }
                @if (selected()) {
                  <button type="button" class="admin-primary-btn" [disabled]="busy()" (click)="saveBatch()">儲存新增規格</button>
                } @else {
                  <small>儲存商品時會一併儲存這些規格。</small>
                }
                <button type="button" (click)="batchRows = []">清除選項</button>
              }
            </div>
          }
          <form (ngSubmit)="saveSku()" #skuForm="ngForm">
            <h3>
              {{ form.variationMode === 'SINGLE' ? '價格與庫存' : editingSkuId ? '編輯規格' : '新增單筆規格' }}
            </h3>
            <div class="editor-two">
              @if (form.variationMode === 'MULTI') {
                <label>規格名稱<input name="skuName" [(ngModel)]="skuFormData.skuName" maxlength="100" required /></label>

              }
              <label>售價<input name="price" type="number" min="0" step="0.01" [(ngModel)]="skuFormData.price" required /></label>

              <label>原價（選填）<input name="originalPrice" type="number" min="0" step="0.01" [(ngModel)]="skuFormData.originalPrice" /></label>

              <label>庫存<input name="stockQty" type="number" min="0" step="1" [(ngModel)]="skuFormData.stockQty" required /></label>

              <label>商品條碼（選填）<input name="barcode" [(ngModel)]="skuFormData.barcode" maxlength="100" /></label>

              <label>稅別<select name="taxTypeId" [(ngModel)]="skuFormData.taxTypeId">
                  <option [ngValue]="null">請選擇稅別</option>
                  @for (t of taxes(); track t.id) {
                    @if (t.isActive) {
                      <option [ngValue]="t.id">{{ t.name }}</option>
                    }
                  }</select><small>商品需設定稅別才能結帳；請先至稅別設定新增。</small></label>
              <label>配送溫層<select name="temperatureZone" [(ngModel)]="skuFormData.temperatureZone" (ngModelChange)="skuFormData.shippingMethodIds = []">
                  <option value="AMBIENT">常溫</option>
                  <option value="CHILLED">冷藏</option>
                  <option value="FROZEN">冷凍</option>
                </select></label>
              <label class="shipping-choice"><input name="isActive" type="checkbox" [(ngModel)]="skuFormData.isActive" /> 啟用規格</label>

            </div>
            <fieldset>
              <legend>限用物流</legend>
              <small>未勾選時，允許所有相同溫層且啟用的物流。</small>
              @for (method of shipping(); track method.id) {
                @if (method.isActive && method.temperatureZone === skuFormData.temperatureZone) {
                  <label class="shipping-choice"><input type="checkbox" [checked]="skuFormData.shippingMethodIds.includes(method.id)" (change)="setShipping(method.id, $any($event.target).checked)" />{{
                      method.name
                    }}</label>
                }
              }
            </fieldset>
            @if (selected()) {
              <button class="admin-primary-btn" type="submit" [disabled]="skuForm.invalid || busy()">
                {{ editingSkuId ? '更新規格' : '新增規格' }}
              </button>
              @if (editingSkuId && form.variationMode === 'MULTI') {
                <button type="button" (click)="resetSku()">取消編輯</button>
              }
            } @else if (form.variationMode === 'SINGLE') {
              <small>儲存商品時會一併儲存單一規格。</small>
            }
          </form>
          @for (s of skus(); track s.id) {
            <div class="admin-line-item">
              @if (s.imageUrl) {
                <img [src]="s.imageUrl" [alt]="s.skuName" class="listing-image" />
              } @else {
                <span class="listing-image listing-image--empty">無圖片</span>
              }
              <p>
                <b>{{ s.skuName }}</b><small>庫存 {{ s.stockQty }} · {{ s.isActive ? '啟用' : '停用' }}</small><label>規格圖片<input type="file" accept="image/jpeg,image/png" [disabled]="busy()" (change)="uploadSkuImage(s, $event)" /></label>

              </p>
              <strong>{{ s.price | currency: 'TWD' : 'NT$' : '1.0-2' }}</strong><button type="button" (click)="editSku(s)">編輯</button>
            </div>
          }
        </section>

      }
      @if (editingId && selected()?.usesSharedInventory) {
        <section class="admin-card editor-card">
          <h2>規格圖片</h2>

          <div class="image-grid">
          @for (s of skus(); track s.id) {
            <div class="image-card sku-image-card">
              @if (s.imageUrl) {
                <img [src]="s.imageUrl" [alt]="s.skuName" />
              } @else {
                <span class="sku-image-placeholder">無圖片</span>
              }
              <div class="sku-image-details">
                <b>{{ s.skuName }}</b>
                <label class="sku-image-upload">{{ s.imageUrl ? '更換圖片' : '選擇圖片' }}<input type="file" accept="image/jpeg,image/png" [disabled]="busy()" [attr.aria-label]="s.skuName + '的規格圖片'" (change)="uploadSkuImage(s, $event)" /></label>
              </div>
            </div>
          }
          </div>
        </section>

      }
      <div class="editor-actions">
        <button class="admin-secondary-btn" type="button" (click)="previewDialog.showModal()">預覽商品</button>

        <button class="admin-primary-btn" type="submit" form="product-editor-form" [disabled]="busy() || (!!editingId && (productForm.invalid || !form.categoryId || (!!selected()?.usesSharedInventory && !inventoryReady())))">儲存商品</button>
      </div>
    }
  `,
  styleUrl: '../../css/admin/admin-commerce.page.scss',
})
export class AdminCommercePageComponent implements OnDestroy {
  private http = inject(HttpClient);
  private readonly inventoryUpdates = inject(InventoryUpdatesService);
  private inventorySubscription?: Subscription;
  private base = `${environment.apiBaseUrl}/admin/commerce`;
  mainCategories = signal<MainCategory[]>([]);
  categories = signal<Category[]>([]);
  products = signal<Product[]>([]);
  skus = signal<Sku[]>([]);
  images = signal<ProductImage[]>([]);
  taxes = signal<TaxOption[]>([]);
  shipping = signal<ShippingOption[]>([]);
  selected = signal<Product | null>(null);
  mainCategory = '';
  editorOpen = false;
  readonly transitioning = signal(false);
  readonly transitionSeconds = signal(3);
  readonly successMessage = signal('商品資料已儲存。');
  keyword = '';
  filterMain = '';
  filterStatus = '';
  productPage = 1;
  private readonly productPageSize = 7;
  message = signal('');
  busy = signal(false);
  editingId: number | null = null;
  editingSkuId: number | null = null;
  form = {
    productNo: '',
    categoryId: 0,
    productName: '',
    description: '',
    status: 'DRAFT',
    videoUrl: '',
    variationName: '',
    variationMode: 'SINGLE',
    isWeeklyFeatured: false,
    isSaleFeatured: false,
  };
  batchInput = '';
  batchRows: BatchRow[] = [];
  batchPrice: number | null = null;
  batchStock: number | null = null;
  priceRows: SkuPriceRow[] = [];
  existingBatchPrice: number | null = null;
  existingBatchStock: number | null = null;
  pendingImages = signal<PendingImage[]>([]);
  inventoryRows: InventoryDraft[] = [];
  inventoryTotal: number | null = null;
  validationIssues: string[] = [];
  inventoryReady = signal(false);
  private inventorySnapshot = '';
  get inventoryDirty() {
    return (
      this.inventoryRows.some((r) => r.options.some((o) => !!o.imageFile)) ||
      (this.selected()?.usesSharedInventory &&
        JSON.stringify({ rows: this.inventoryRows, total: this.inventoryTotal }) !==
        this.inventorySnapshot)
    );
  }
  skuFormData: {
    skuNo: string;
    skuName: string;
    price: number;
    stockQty: number;
    isActive: boolean;
    expectedStockQty: number | null;
    originalPrice: number | null;
    barcode: string;
    imageKey: string;
    taxTypeId: number | null;
    temperatureZone: string;
    shippingMethodIds: number[];
  } = {
      skuNo: '',
      skuName: '標準規格',
      price: 0,
      stockQty: 0,
      isActive: true,
      expectedStockQty: null,
      originalPrice: null,
      barcode: '',
      imageKey: '',
      taxTypeId: null,
      temperatureZone: 'AMBIENT',
      shippingMethodIds: [],
    };
  // 2026-11-27：付款庫存變更時更新列表，不覆蓋編輯中的表單。
  constructor() {
    void this.refresh();
    this.inventorySubscription = this.inventoryUpdates.changes.subscribe(() => void this.refreshInventoryList());
  }
  private async refreshInventoryList() {
    try { const products = await firstValueFrom(this.http.get<Product[]>(this.base + '/products')); this.products.set(products); }
    catch { /* 保留目前列表，下次通知或重新整理再更新。 */ }
  }
  async refresh() {
    try {
      const [m, c, p, t, s] = await Promise.all([
        firstValueFrom(this.http.get<MainCategory[]>(`${this.base}/main-categories`)),
        firstValueFrom(this.http.get<Category[]>(`${this.base}/categories`)),
        firstValueFrom(this.http.get<Product[]>(`${this.base}/products`)),
        firstValueFrom(
          this.http.get<TaxOption[]>(`${environment.apiBaseUrl}/admin/settings/taxes`),
        ),
        firstValueFrom(
          this.http.get<ShippingOption[]>(`${environment.apiBaseUrl}/admin/settings/shipping`),
        ),
      ]);
      this.mainCategories.set(m);
      this.categories.set(c);
      this.products.set(p);
      this.taxes.set(t);
      this.shipping.set(s);
    } catch (e) {
      this.fail(e);
    }
  }
  get filteredProducts() {
    const term = this.keyword.trim().toLocaleLowerCase();
    return this.products().filter(
      (p) =>
        (!term || p.productName.toLocaleLowerCase().includes(term)) &&
        (!this.filterMain || p.proNo === this.filterMain) &&
        (!this.filterStatus || p.status === this.filterStatus),
    );
  }
  get productPageCount() { return Math.max(1, Math.ceil(this.filteredProducts.length / this.productPageSize)); }
  get currentProductPage() { return Math.min(Math.max(1, this.productPage), this.productPageCount); }
  get pagedProducts() { const start = (this.currentProductPage - 1) * this.productPageSize; return this.filteredProducts.slice(start, start + this.productPageSize); }
  mainCategoryName(code: string) {
    return this.mainCategories().find((c) => c.proNo === code)?.name ?? '';
  }
  specLabel(attrs: Record<string, string | number | null>) {
    return (
      Object.entries(attrs)
        .filter(([, v]) => v !== null && v !== '')
        .map(
          ([key, value]) =>
            `${value}${({ lengthCm: ' cm', pairCount: ' 對', cc: ' cc', watt: ' W', litre: ' L', foot: ' 尺', g: ' g', kg: ' kg', ml: ' ml' } as Record<string, string>)[key] ?? ''}`,
        )
        .join(' / ') || '標準規格'
    );
  }
  categoryName(id: number) {
    return this.categories().find((c) => c.id === id)?.categoryName ?? '';
  }
  newProduct() {
    this.clearPending();
    this.images.set([]);
    this.skus.set([]);
    this.resetPriceRows();
    this.resetSku();
    this.reset();
    this.selected.set(null);
    this.batchRows = [];
    this.inventoryRows = [];
    this.inventoryTotal = null;
    this.editorOpen = true;
  }
  closeEditor() {
    if (
      (this.pendingImages().length ||
        this.batchRows.length ||
        this.priceRowsDirty ||
        this.inventoryDirty ||
        (!this.editingId && this.inventoryRows.length)) &&
      !confirm('仍有待上傳圖片或未儲存的規格，確定離開？')
    )
      return;
    this.clearPending();
    this.editorOpen = false;
    this.selected.set(null);
    this.batchRows = [];
    this.reset();
    void this.refresh();
  }
  edit(p: Product) {
    this.editorOpen = true;
    this.batchRows = [];
    this.editingId = p.id;
    this.mainCategory = this.categories().find((c) => c.id === p.categoryId)?.proNo ?? '';
    this.form = {
      productNo: p.productNo,
      categoryId: p.categoryId,
      productName: p.productName,
      description: p.description ?? '',
      status: p.status,
      videoUrl: p.videoUrl ?? '',
      variationName: p.variationName ?? '',
      variationMode: p.variationMode,
      isWeeklyFeatured: p.isWeeklyFeatured ?? false,
      isSaleFeatured: p.isSaleFeatured ?? false,
    };
    void this.selectProduct(p);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  changeMainCategory() {
    this.inventoryRows = [];
    this.inventoryTotal = null;
    this.form.categoryId = 0;
  }
  reset() {
    this.editingId = null;
    this.mainCategory = '';
    this.form = {
      productNo: '',
      categoryId: 0,
      productName: '',
      description: '',
      status: 'DRAFT',
      videoUrl: '',
      variationName: '',
      variationMode: 'SINGLE',
      isWeeklyFeatured: false,
      isSaleFeatured: false,
    };
  }
  statusName(status: string) {
    return (
      ({ DRAFT: '草稿', ACTIVE: '上架', INACTIVE: '下架' } as Record<string, string>)[status] ??
      status
    );
  }
  async toggleWeeklyFeatured(product: Product) {
    this.message.set('');
    this.busy.set(true);
    try {
      await firstValueFrom(this.http.patch(`${this.base}/products/${product.id}/weekly-featured`, { isWeeklyFeatured: !product.isWeeklyFeatured }));
      this.products.update(items => items.map(item => item.id === product.id ? { ...item, isWeeklyFeatured: !product.isWeeklyFeatured } : item));
    } catch (e) { this.fail(e); }
    finally { this.busy.set(false); }
  }
  async toggleSaleFeatured(product: Product) {
    this.message.set('');
    this.busy.set(true);
    try {
      await firstValueFrom(this.http.patch(`${this.base}/products/${product.id}/sale-featured`, { isSaleFeatured: !product.isSaleFeatured }));
      this.products.update(items => items.map(item => item.id === product.id ? { ...item, isSaleFeatured: !product.isSaleFeatured } : item));
    } catch (e) { this.fail(e); }
    finally { this.busy.set(false); }
  }
  async toggleStatus(product: Product) {
    this.busy.set(true);
    try {
      const status = product.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      await firstValueFrom(
        this.http.patch(`${this.base}/products/${product.id}/status`, { status }),
      );
      this.message.set(status === 'ACTIVE' ? '商品已上架。' : '商品已下架。');
      await this.refresh();
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy.set(false);
    }
  }
  async deleteProduct(product: Product) {
    if (
      !confirm(
        `確定刪除「${product.productName}」？若已有未取消的訂單，請先取消；歷史訂單紀錄會保留。`,
      )
    )
      return;
    this.busy.set(true);
    try {
      const result = await firstValueFrom(
        this.http.delete<{ cleanupFailed: boolean }>(`${this.base}/products/${product.id}`),
      );
      this.message.set(
        result.cleanupFailed
          ? '商品已刪除，但部分雲端圖片清理失敗，請檢查後端日誌。'
          : '商品已刪除。',
      );
      await this.refresh();
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy.set(false);
    }
  }
  private validateProduct(includeInventory: boolean): string[] {
    const issues: string[] = [];
    if (!this.form.productName.trim()) issues.push('請填寫商品名稱。');
    if (!this.mainCategory) issues.push('請選擇商品主分類。');
    if (!this.form.categoryId) issues.push('請選擇商品次分類。');
    if (!this.form.description.trim()) issues.push('請填寫商品說明。');
    if (this.form.videoUrl.trim()) {
      try { if (new URL(this.form.videoUrl.trim()).protocol !== 'https:') throw new Error(); }
      catch { issues.push('影片連結必須是有效的 HTTPS 網址。'); }
    }
    if (!includeInventory) return issues;
    if (this.inventoryTotal === null || !Number.isInteger(this.inventoryTotal) || this.inventoryTotal < 0)
      issues.push('商品總數須填寫 0 或以上的整數。');
    if (!this.inventoryRows.length) issues.push('請至少新增一筆商品規格。');
    let allocated = 0;
    this.inventoryRows.forEach((row, index) => {
      const prefix = `規格 ${index + 1}`;
      if (Object.values(row.attributes).some(value => typeof value === 'number' && (!Number.isFinite(value) || value <= 0))) issues.push(`${prefix}：已填寫的規格數值必須大於 0。`);
      if (row.attributes['pairCount'] != null && (!Number.isInteger(row.attributes['pairCount']) || Number(row.attributes['pairCount']) < 1)) issues.push(`${prefix}：對數必須是 1 或以上的整數。`);
      if (row.stock === null || !Number.isInteger(row.stock) || row.stock < 0) issues.push(`${prefix}：請填寫 0 或以上的整數庫存。`);
      else allocated += row.stock;
      if (new Set(row.options.map(o => o.units).filter(v => v !== null)).size !== row.options.filter(o => o.units !== null).length) issues.push(`${prefix}：購買數量不可重複。`);
      row.options.forEach((option, optionIndex) => {
        const label = `${prefix}，購買選項 ${optionIndex + 1}`;
        if (option.units === null || !Number.isInteger(option.units) || option.units < 1 || !option.unitKind) issues.push(`${label}：請填寫購買數量及單位。`);
        if (option.price === null || !Number.isFinite(option.price) || option.price < 0) issues.push(`${label}：請填寫 0 或以上的實際金額。`);
        if (option.imageFile && (!['image/jpeg', 'image/png'].includes(option.imageFile.type) || option.imageFile.size <= 0 || option.imageFile.size > 5 * 1024 * 1024)) issues.push(`${label}：規格圖片須為 5 MB 以內的 JPG 或 PNG。`);
        if (this.form.status === 'ACTIVE' && option.isActive) {
          if (!this.taxes().some(t => t.id === option.taxTypeId && t.isActive)) issues.push(`${label}：上架需選擇有效稅別。`);
          if (!this.shipping().some(s => s.isActive && s.temperatureZone === option.temperatureZone && (!option.shippingMethodIds.length || option.shippingMethodIds.includes(s.id)))) issues.push(`${label}：上架需有符合配送溫層的可用物流。`);
        }
      });
    });
    if (this.inventoryTotal !== null && Number.isInteger(this.inventoryTotal) && this.inventoryRows.length && this.inventoryRows.every(r => r.stock !== null && Number.isInteger(r.stock) && r.stock >= 0) && allocated !== this.inventoryTotal)
      issues.push(`規格庫存合計 ${allocated}，須等於商品總數 ${this.inventoryTotal}。`);
    if (this.form.status === 'ACTIVE' && this.inventoryRows.length && !this.inventoryRows.some(r => r.options.some(o => o.isActive))) issues.push('上架商品至少需啟用一個購買選項。');
    return issues;
  }
  async saveProduct(dialog?: HTMLDialogElement, successDialog?: HTMLDialogElement) {
    if (this.busy()) return;
    this.validationIssues = this.validateProduct(!this.editingId || !!this.selected()?.usesSharedInventory);
    if (this.validationIssues.length) { dialog?.showModal(); return; }
    if (this.priceRowsDirty) {
      this.message.set('請先儲存或取消價格與庫存的變更。');
      this.validationIssues = [this.message()];
      dialog?.showModal();
      return;
    }
    this.busy.set(true);
    const creating = !this.editingId;
    const wantedStatus = this.form.status;
    const deferActivation =
      !creating &&
      this.pendingImages().length > 0 &&
      wantedStatus === 'ACTIVE' &&
      this.selected()?.status !== 'ACTIVE';
    try {
      const pendingSpecRows = this.inventoryRows;
      if (
        (creating || this.selected()?.usesSharedInventory) &&
        pendingSpecRows.some((r) =>
          r.options.some(
            (o) =>
              o.imageFile &&
              (!['image/jpeg', 'image/png'].includes(o.imageFile.type) ||
                o.imageFile.size <= 0 ||
                o.imageFile.size > 5 * 1024 * 1024),
          ),
        )
      ) {
        this.message.set('規格圖片必須是 5 MB 以內的 JPG 或 PNG。');
        return;
      }
      let id: number;
      if (creating) {
        if (
          this.inventoryTotal === null ||
          !Number.isInteger(this.inventoryTotal) ||
          this.inventoryTotal < 0 ||
          !this.inventoryRows.length ||
          this.inventoryRows.some(
            (r) =>
              r.stock === null ||
              !Number.isInteger(r.stock) ||
              r.stock < 0 ||
              r.options.some(
                (o) =>
                  o.units === null ||
                  !Number.isInteger(o.units) ||
                  o.units < 1 ||
                  o.price === null ||
                  o.price < 0,
              ),
          ) ||
          this.inventoryRows.reduce((sum, r) => sum + (r.stock ?? 0), 0) !== this.inventoryTotal
        ) {
          this.message.set('請完整填寫商品總數、每個規格的庫存及購買選項，且分配庫存須等於總數。');
          return;
        }
        const result = await firstValueFrom(
          this.http.post<{ id: number }>(`${environment.apiBaseUrl}/admin/inventory-products`, {
            categoryId: this.form.categoryId,
            productName: this.form.productName,
            description: this.form.description,
            videoUrl: this.form.videoUrl,
            isWeeklyFeatured: this.form.isWeeklyFeatured,
            isSaleFeatured: this.form.isSaleFeatured,
            total: this.inventoryTotal,
            stocks: this.inventoryRows,
          }),
        );
        id = result.id;
        this.editingId = id;
        this.inventoryRows = [];
        this.inventoryTotal = null;
        this.form.status = 'DRAFT';
      } else {
        id = this.editingId!;
        const product = {
          ...this.form,
          status: deferActivation ? (this.selected()?.status ?? 'DRAFT') : this.form.status,
        };
        if (this.selected()?.usesSharedInventory) {
          if (
            this.inventoryTotal === null ||
            !Number.isInteger(this.inventoryTotal) ||
            this.inventoryRows.some(
              (r) =>
                r.stock === null ||
                !Number.isInteger(r.stock) ||
                r.stock < 0 ||
                r.options.some(
                  (o) =>
                    o.units === null ||
                    !Number.isInteger(o.units) ||
                    o.units < 1 ||
                    o.price === null ||
                    o.price < 0,
                ),
            ) ||
            this.inventoryRows.reduce((sum, r) => sum + (r.stock ?? 0), 0) !== this.inventoryTotal
          ) {
            this.message.set('請確認各規格庫存、價格及商品總數。');
            return;
          }
          const stocks = this.inventoryRows.map((r) => ({
            ...r,
            id: typeof r.id === 'number' ? r.id : null,
          }));
          await firstValueFrom(
            this.http.put(`${environment.apiBaseUrl}/admin/inventory-products/${id}`, {
              ...product,
              total: this.inventoryTotal,
              stocks,
            }),
          );
        } else if (this.form.variationMode === 'SINGLE' && this.editingSkuId) {
          await firstValueFrom(
            this.http.put(`${this.base}/products/${id}/single`, {
              product,
              skuId: this.editingSkuId,
              sku: this.skuFormData,
            }),
          );
        } else {
          await firstValueFrom(this.http.put(`${this.base}/products/${id}`, product));
        }
      }
      this.message.set('商品資料已儲存。');
      await this.refresh();
      const saved = this.products().find((p) => p.id === id);
      if (!saved) {
        this.message.set('商品已儲存，但重新載入失敗，請回到列表確認。');
        this.validationIssues = [this.message()]; dialog?.showModal();
        return;
      }
      this.form.productNo = saved.productNo;
      await this.selectProduct(saved);
      if (this.pendingImages().length && !(await this.processPending(id))) {
        if (creating || deferActivation) {
          this.form.status = saved.status;
          this.message.update((m) => `商品已儲存但尚未上架。${m}`);
        }
        this.validationIssues = [this.message()]; dialog?.showModal();
        return;
      }
      if (!(await this.processSpecImages(id, pendingSpecRows))) {
        this.form.status = saved.status;
        this.message.update((m) => `商品與規格已儲存，部分規格圖片尚未上傳。${m}`);
        this.validationIssues = [this.message()]; dialog?.showModal();
        return;
      }
      if ((creating && wantedStatus !== 'DRAFT') || deferActivation) {
        try {
          await firstValueFrom(
            this.http.patch(`${this.base}/products/${id}/status`, { status: wantedStatus }),
          );
          this.form.status = wantedStatus;
          await this.refresh();
          this.message.set(
            wantedStatus === 'ACTIVE' ? '商品與規格已儲存並上架。' : '商品與規格已儲存。',
          );
        } catch (e) {
          this.fail(e);
          this.form.status = saved.status;
          this.message.update((m) => `商品及規格已儲存，但上架未完成：${m}`);
          this.validationIssues = [this.message()]; dialog?.showModal();
          return;
        }
      } else if (creating) this.message.set('商品與規格已儲存為草稿。');
      if (successDialog) {
        this.successMessage.set(this.message());
        this.transitionSeconds.set(3);
        this.transitioning.set(true);
        successDialog.showModal();
      }
      this.clearPending();
      this.editorOpen = false;
      this.selected.set(null);
      this.batchRows = [];
      this.reset();
      this.message.set('');
      window.scrollTo({ top: 0, behavior: 'auto' });
      if (successDialog) {
        for (let seconds = 2; seconds >= 0; seconds--) {
          await new Promise<void>(resolve => setTimeout(resolve, 1000));
          this.transitionSeconds.set(seconds);
        }
        if (successDialog.open) successDialog.close();
        this.transitioning.set(false);
      }
    } catch (e) {
      this.fail(e);
      if (dialog) {
        this.validationIssues = [this.message()];
        dialog.showModal();
      }
    } finally {
      this.busy.set(false);
    }
  }
  async selectProduct(p: Product) {
    this.inventoryReady.set(false);
    this.selected.set(p);
    this.skus.set([]);
    this.images.set([]);
    this.resetSku();
    await Promise.all([this.loadSkus(p.id), this.loadImages(p.id)]);
    if (p.usesSharedInventory) {
      try {
        this.inventoryRows = await firstValueFrom(
          this.http.get<InventoryDraft[]>(
            `${environment.apiBaseUrl}/admin/inventory-products/${p.id}`,
          ),
        );
        this.inventoryTotal = p.stock;
        this.inventorySnapshot = JSON.stringify({
          rows: this.inventoryRows,
          total: this.inventoryTotal,
        });
        this.inventoryReady.set(true);
      } catch (e) {
        this.fail(e);
      }
    } else if (p.variationMode === 'SINGLE' && this.skus().length === 1)
      this.editSku(this.skus()[0]);
  }
  async loadSkus(id: number) {
    try {
      this.skus.set(await firstValueFrom(this.http.get<Sku[]>(`${this.base}/products/${id}/skus`)));
      this.resetPriceRows();
    } catch (e) {
      this.fail(e);
    }
  }
  resetPriceRows() {
    this.priceRows = this.skus().map((s) => ({
      id: s.id,
      name: s.skuName,
      price: s.price,
      originalPrice: s.originalPrice,
      stockQty: s.stockQty,
      expectedStockQty: s.stockQty,
      isActive: s.isActive,
    }));
  }
  get priceRowsDirty() {
    return this.priceRows.some((r) => {
      const s = this.skus().find((x) => x.id === r.id);
      return (
        !s ||
        s.price !== r.price ||
        s.originalPrice !== r.originalPrice ||
        s.stockQty !== r.stockQty ||
        s.isActive !== r.isActive
      );
    });
  }
  applyExisting(field: 'price' | 'stock') {
    const value = field === 'price' ? this.existingBatchPrice : this.existingBatchStock;
    if (
      value === null ||
      !Number.isFinite(value) ||
      value < 0 ||
      (field === 'stock' && !Number.isInteger(value))
    ) {
      this.message.set('請輸入有效的批次設定數值。');
      return;
    }
    for (const row of this.priceRows) {
      if (field === 'price') row.price = value;
      else row.stockQty = value;
    }
  }
  async saveExistingPrices() {
    const product = this.selected();
    if (!product || !this.priceRows.length) return;
    this.busy.set(true);
    try {
      await firstValueFrom(
        this.http.put(`${this.base}/products/${product.id}/skus/batch`, { items: this.priceRows }),
      );
      this.message.set('規格價格與庫存已儲存。');
      await this.loadSkus(product.id);
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy.set(false);
    }
  }
  editSku(s: Sku) {
    this.editingSkuId = s.id;
    this.skuFormData = {
      skuNo: s.skuNo,
      skuName: s.skuName,
      price: s.price,
      stockQty: s.stockQty,
      isActive: s.isActive,
      expectedStockQty: s.stockQty,
      originalPrice: s.originalPrice,
      barcode: s.barcode ?? '',
      imageKey: s.imageKey ?? '',
      taxTypeId: s.taxTypeId,
      temperatureZone: s.temperatureZone,
      shippingMethodIds: [...s.shippingMethodIds],
    };
  }
  resetSku() {
    this.editingSkuId = null;
    this.skuFormData = {
      skuNo: '',
      skuName: '標準規格',
      price: 0,
      stockQty: 0,
      isActive: true,
      expectedStockQty: null,
      originalPrice: null,
      barcode: '',
      imageKey: '',
      taxTypeId: null,
      temperatureZone: 'AMBIENT',
      shippingMethodIds: [],
    };
  }
  setShipping(id: number, checked: boolean) {
    this.skuFormData.shippingMethodIds = checked
      ? [...this.skuFormData.shippingMethodIds, id]
      : this.skuFormData.shippingMethodIds.filter((x) => x !== id);
  }
  addBatchRows() {
    const names = this.batchInput
      .split(/[,，、\n]+/)
      .map((x) => x.trim())
      .filter(Boolean);
    for (const name of names) {
      if (
        name.length > 100 ||
        this.batchRows.some((r) => r.skuName.toLocaleLowerCase() === name.toLocaleLowerCase())
      ) {
        this.message.set('規格名稱不可重複或超過 100 字。');
        continue;
      }
      this.batchRows.push({
        clientId: crypto.randomUUID(),
        skuName: name,
        price: 0,
        originalPrice: null,
        stockQty: 0,
        barcode: '',
        taxTypeId: null,
        temperatureZone: 'AMBIENT',
        shippingMethodIds: [],
        isActive: true,
      });
    }
    this.batchInput = '';
  }
  removeBatchRow(id: string) {
    this.batchRows = this.batchRows.filter((r) => r.clientId !== id);
  }
  setBatchShipping(row: BatchRow, id: number, checked: boolean) {
    row.shippingMethodIds = checked
      ? [...row.shippingMethodIds, id]
      : row.shippingMethodIds.filter((x) => x !== id);
  }
  applyBatch(field: 'price' | 'stock') {
    const value = field === 'price' ? this.batchPrice : this.batchStock;
    if (
      value === null ||
      !Number.isFinite(value) ||
      value < 0 ||
      (field === 'stock' && !Number.isInteger(value))
    ) {
      this.message.set('請輸入有效的批次設定數值。');
      return;
    }
    for (const row of this.batchRows) {
      if (field === 'price') row.price = value;
      else row.stockQty = value;
    }
  }
  async saveBatch() {
    const product = this.selected();
    if (!product || !this.batchRows.length) return;
    if (this.priceRowsDirty) {
      this.message.set('請先儲存或取消價格與庫存的變更。');
      return;
    }
    if (product.variationMode !== 'MULTI') {
      this.message.set('請先儲存商品資料，將規格設定為多規格。');
      return;
    }
    this.busy.set(true);
    try {
      await firstValueFrom(
        this.http.post(`${this.base}/products/${product.id}/skus/batch`, { items: this.batchRows }),
      );
      this.batchRows = [];
      this.message.set('多規格已儲存。');
      await this.loadSkus(product.id);
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy.set(false);
    }
  }
  async saveSku() {
    const product = this.selected();
    if (!product) return;
    if (this.priceRowsDirty) {
      this.message.set('請先儲存或取消價格與庫存的變更。');
      return;
    }
    this.busy.set(true);
    try {
      const url = `${this.base}/products/${product.id}/skus`;
      await firstValueFrom(
        this.editingSkuId
          ? this.http.put(`${url}/${this.editingSkuId}`, this.skuFormData)
          : this.http.post(url, this.skuFormData),
      );
      this.message.set('規格已儲存。');
      this.resetSku();
      await this.loadSkus(product.id);
      if (product.variationMode === 'SINGLE' && this.skus().length === 1)
        this.editSku(this.skus()[0]);
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy.set(false);
    }
  }
  async loadImages(id: number) {
    try {
      this.images.set(
        await firstValueFrom(this.http.get<ProductImage[]>(`${this.base}/products/${id}/images`)),
      );
    } catch (e) {
      this.fail(e);
    }
  }
  queueImages(event: Event) {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (this.images().length + this.pendingImages().length + files.length > 20) {
      this.message.set('每個商品最多可設定 20 張圖片。');
      return;
    }
    for (const file of files) {
      if (
        !['image/jpeg', 'image/png'].includes(file.type) ||
        file.size <= 0 ||
        file.size > 5 * 1024 * 1024
      ) {
        this.message.set('請選擇單張不超過 5 MB 的 JPG 或 PNG 圖片。');
        continue;
      }
      this.pendingImages.update((x) => [
        ...x,
        { id: crypto.randomUUID(), file, preview: URL.createObjectURL(file) },
      ]);
    }
  }
  removePending(id: string) {
    const item = this.pendingImages().find((x) => x.id === id);
    if (item) URL.revokeObjectURL(item.preview);
    this.pendingImages.update((x) => x.filter((i) => i.id !== id));
  }
  private clearPending() {
    for (const item of this.pendingImages()) URL.revokeObjectURL(item.preview);
    this.pendingImages.set([]);
  }
  ngOnDestroy() {
    this.inventorySubscription?.unsubscribe();
    this.clearPending();
  }
  private async processPending(productId: number): Promise<boolean> {
    for (const item of [...this.pendingImages()]) {
      const data = new FormData();
      data.append('file', item.file);
      try {
        await firstValueFrom(
          this.http.post(`${this.base}/products/${productId}/images/upload`, data),
        );
        this.removePending(item.id);
      } catch (e) {
        this.fail(e);
        this.message.update((m) => `部分圖片尚未上傳：${m}`);
        break;
      }
    }
    await this.loadImages(productId);
    if (!this.pendingImages().length) {
      this.message.set('商品與圖片已儲存。');
      return true;
    }
    return false;
  }
  async uploadPending() {
    const p = this.selected();
    if (!p) return;
    this.busy.set(true);
    try {
      await this.processPending(p.id);
    } finally {
      this.busy.set(false);
    }
  }
  async setMain(id: number) {
    const p = this.selected();
    if (!p) return;
    this.busy.set(true);
    try {
      await firstValueFrom(this.http.put(`${this.base}/products/${p.id}/images/${id}/main`, {}));
      this.message.set('主圖已更新。');
      await this.loadImages(p.id);
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy.set(false);
    }
  }
  async moveImage(index: number, delta: number) {
    const p = this.selected();
    if (!p) return;
    const ids = this.images().map((x) => x.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    this.busy.set(true);
    try {
      await firstValueFrom(
        this.http.put(`${this.base}/products/${p.id}/images/order`, { imageIds: ids }),
      );
      this.message.set('圖片順序已更新。');
      await this.loadImages(p.id);
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy.set(false);
    }
  }
  async deleteImage(id: number) {
    const p = this.selected();
    if (!p || !confirm('確定移除此圖片？')) return;
    this.busy.set(true);
    try {
      const result = await firstValueFrom(
        this.http.delete<{ cleanupFailed: boolean }>(`${this.base}/products/${p.id}/images/${id}`),
      );
      this.message.set(
        result.cleanupFailed
          ? '圖片紀錄已移除，但雲端圖片清理失敗，請檢查後端日誌。'
          : '圖片已移除。',
      );
      await this.loadImages(p.id);
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy.set(false);
    }
  }
  async uploadSkuImage(sku: Sku, event: Event) {
    const p = this.selected();
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!p || !file) return;
    if (this.priceRowsDirty) {
      this.message.set('請先儲存或取消價格與庫存的變更。');
      return;
    }
    const data = new FormData();
    data.append('file', file);
    this.busy.set(true);
    try {
      const result = await firstValueFrom(
        this.http.post<{ imageKey: string; cleanupFailed: boolean }>(
          `${this.base}/products/${p.id}/skus/${sku.id}/image`,
          data,
        ),
      );
      if (this.editingSkuId === sku.id) this.skuFormData.imageKey = result.imageKey;
      this.message.set(
        result.cleanupFailed
          ? '規格圖片已更新，但舊圖片清理失敗，請檢查後端日誌。'
          : '規格圖片已更新。',
      );
      await this.loadSkus(p.id);
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy.set(false);
    }
  }
  private async processSpecImages(productId: number, drafts: InventoryDraft[]): Promise<boolean> {
    if (!drafts.some((r) => r.options.some((o) => o.imageFile))) return true;
    let saved: InventoryDraft[] = [];
    try {
      saved = await firstValueFrom(
        this.http.get<InventoryDraft[]>(
          `${environment.apiBaseUrl}/admin/inventory-products/${productId}`,
        ),
      );
      const known = new Set(drafts.flatMap((r) => (typeof r.id === 'number' ? [r.id] : [])));
      const created = saved.filter((r) => typeof r.id === 'number' && !known.has(r.id));
      let next = 0;
      for (const draft of drafts) {
        const target =
          typeof draft.id === 'number' ? saved.find((r) => r.id === draft.id) : created[next++];
        if (!target) throw new Error('規格對應失敗');
        for (const option of draft.options) {
          if (!option.imageFile) continue;
          const match = target.options.find((x) => x.units === option.units);
          if (!match?.id) throw new Error('購買選項對應失敗');
          const data = new FormData();
          data.append('file', option.imageFile);
          await firstValueFrom(
            this.http.post(`${this.base}/products/${productId}/skus/${match.id}/image`, data),
          );
          option.imageFile = null;
        }
      }
      await this.loadSkus(productId);
      return true;
    } catch (e) {
      const known = new Set(drafts.flatMap((r) => (typeof r.id === 'number' ? [r.id] : [])));
      const created = saved.filter((r) => typeof r.id === 'number' && !known.has(r.id));
      let next = 0;
      for (const draft of drafts) {
        const target =
          typeof draft.id === 'number'
            ? this.inventoryRows.find((r) => r.id === draft.id)
            : this.inventoryRows.find((r) => r.id === created[next++]?.id);
        if (target)
          for (const option of draft.options) {
            const match = target.options.find((x) => x.units === option.units);
            if (match && option.imageFile) match.imageFile = option.imageFile;
          }
      }
      this.fail(e);
      return false;
    }
  }
  private fail(e: unknown) {
    this.message.set(
      e instanceof HttpErrorResponse && e.error?.message
        ? e.error.message
        : '資料載入或儲存失敗，請確認後端及資料庫設定。',
    );
  }
}
