import { Directive, ElementRef, EventEmitter, HostListener, Input, OnChanges, OnDestroy, Output, inject } from '@angular/core';

@Directive({ selector: 'img[appRetryImage]', standalone: true })
export class RetryImageDirective implements OnChanges, OnDestroy {
  @Input({ required: true }) appRetryImage = '';
  @Output() imageUnavailable = new EventEmitter<void>();
  private readonly image = inject<ElementRef<HTMLImageElement>>(ElementRef).nativeElement;
  private timer?: ReturnType<typeof setTimeout>;
  private attempts = 0;
  private generation = 0;

  ngOnChanges(): void {
    this.generation++;
    clearTimeout(this.timer);
    this.attempts = 0;
    this.image.src = this.appRetryImage;
  }

  @HostListener('error') onError(): void {
    clearTimeout(this.timer);
    if (this.attempts >= 2) { this.imageUnavailable.emit(); return; }
    const generation = this.generation;
    const delay = ++this.attempts * 1500;
    this.timer = setTimeout(() => {
      if (generation !== this.generation) return;
      // 清除失敗的圖片來源再重試，不改動可能帶有簽章的原始網址。
      this.image.removeAttribute('src');
      this.image.src = this.appRetryImage;
    }, delay);
  }

  ngOnDestroy(): void { this.generation++; clearTimeout(this.timer); }
}
