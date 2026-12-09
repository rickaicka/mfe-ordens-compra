import { Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { ButtonComponent, HubIconComponent } from '@daruix/hub-ui';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

/** Nome único para título da impressão e arquivo PDF, aceitando código completo ou número legado. */
export function ocPdfName(number: string): string {
  const code = number.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, '-');
  if (!code) return 'OC';
  return /^OC/i.test(code) ? 'OC' + code.slice(2) : 'OC' + code;
}

@Component({
  selector: 'app-oc-pdf-viewer',
  standalone: true,
  imports: [ButtonComponent, HubIconComponent],
  template: `
    <dialog #dialog aria-labelledby="oc-pdf-title" (close)="release()">
      <header class="pdf-header">
        <strong id="oc-pdf-title" class="pdf-title">{{ pdfName() }}</strong>
        <div class="pdf-actions" role="group" aria-label="Ações do PDF">
          <drx-button variant="secondary" size="small" [disabled]="!hasBlob()" (click)="download()"><app-hub-icon name="download" /> Baixar PDF</drx-button>
          <drx-button size="small" [disabled]="!hasBlob()" (click)="openNativePrint()"><app-hub-icon name="printer" /> Imprimir</drx-button>
        </div>
        <button type="button" class="pdf-close" aria-label="Fechar visualizador" title="Fechar" (click)="dialog.close()"><app-hub-icon name="x" /></button>
      </header>
      @if (status()) {
        <p class="pdf-status" role="status">{{ status() }}</p>
      }
      <main><canvas #canvas aria-label="Página da ordem de compra"></canvas></main>
      <footer>
        <button [disabled]="busy() || page() <= 1" (click)="draw(page()-1)">Anterior</button>
        <span>{{ page() }} / {{ total() }}</span>
        <button [disabled]="busy() || page() >= total()" (click)="draw(page()+1)">Próxima</button>
      </footer>
    </dialog>`,
  styles: [`
    dialog { box-sizing:border-box; width:min(96vw,960px); max-width:96vw; height:88dvh; border:0; border-radius:12px; padding:0; color:#182038; background:white }
    dialog[open] { display:flex; flex-direction:column }
    dialog::backdrop { background:#0009 }
    .pdf-header { display:grid; grid-template-columns:minmax(0,1fr) auto auto; align-items:center; gap:.75rem; padding:.75rem 1rem; flex:none; border-bottom:1px solid #e5e7eb; }
    .pdf-title { min-width:0; overflow-wrap:anywhere; font-size:1rem; line-height:1.3; }
    .pdf-actions { display:flex; align-items:center; justify-content:flex-end; gap:.5rem; min-width:0; }
    .pdf-actions drx-button { flex:none; white-space:nowrap; }
    .pdf-close { display:grid; place-items:center; flex:none; width:36px; height:36px; padding:0; border:0; border-radius:8px; background:transparent; color:#667085; cursor:pointer; }
    .pdf-close app-hub-icon { font-size:1.25rem; }
    .pdf-close:hover { background:#f2f3f5; color:#182038; }
    .pdf-close:focus-visible { outline:2px solid #c00d0e; outline-offset:2px; }
    .pdf-status { margin:0; padding:.4rem 1rem; flex:none; background:#f8f9fb; border-bottom:1px solid #e5e7eb; font-size:.8125rem; line-height:1.35; color:#475467; text-align:left; overflow-wrap:anywhere; }
    footer { display:flex; align-items:center; justify-content:space-between; padding:.75rem; gap:.5rem; flex:none; }
    main { flex:1; min-height:0; overflow:auto; background:#eee; text-align:center }
    canvas { display:block; width:100%; height:auto; background:white }
    footer button { padding:.6rem; cursor:pointer }
    @media(max-width:560px) {
      .pdf-header { grid-template-columns:minmax(0,1fr) auto; gap:.5rem; padding:.625rem .75rem; }
      .pdf-title { grid-column:1; grid-row:1; }
      .pdf-close { grid-column:2; grid-row:1; }
      .pdf-actions { grid-column:1/-1; grid-row:2; justify-content:flex-start; flex-wrap:wrap; }
      .pdf-status { padding:.4rem .75rem; }
    }
  `],
})
export class OcPdfViewer {
  private dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private loading?: PDFDocumentLoadingTask;
  private document?: PDFDocumentProxy;
  private rendering?: RenderTask;
  private generation = 0;
  private sourceBlob?: Blob;
  readonly hasBlob = signal(false);
  readonly number = signal('');
  readonly pdfName = () => ocPdfName(this.number());
  readonly page = signal(0);
  readonly total = signal(0);
  readonly busy = signal(false);
  readonly status = signal('');

  constructor() {
    inject(DestroyRef).onDestroy(() => this.release());
  }

  async open(blob: Blob, number: string): Promise<void> {
    this.release();
    const generation = this.generation;
    this.number.set(number);
    this.sourceBlob = blob;
    this.hasBlob.set(true);
    this.status.set('Abrindo PDF…');
    this.dialog().nativeElement.showModal();
    try {
      const [pdfjs, worker, data] = await Promise.all([
        import('./pdfjs-local/pdf.mjs'),
        import('./pdfjs-local/pdf.worker.min.mjs'),
        blob.arrayBuffer(),
      ]);
      if (generation !== this.generation) return;
      // Load the renderer from the MFE bundle, including inside a Capacitor WebView.
      Object.assign(globalThis, { pdfjsWorker: worker });
      this.loading = pdfjs.getDocument({ data, isEvalSupported: false, useSystemFonts: true });
      this.document = await this.loading.promise;
      if (generation !== this.generation) return;
      this.total.set(this.document.numPages);
      await this.draw(1);
    } catch (error) {
      if (generation !== this.generation) return;
      console.error('Falha ao abrir o PDF da OC', error);
      this.status.set('Não foi possível visualizar este PDF.');
    }
  }

  async draw(number: number): Promise<void> {
    if (!this.document || this.busy()) return;
    const generation = this.generation;
    this.busy.set(true);
    this.status.set('Carregando página…');
    try {
      const page = await this.document.getPage(number);
      if (generation !== this.generation) return;
      const canvas = this.canvas().nativeElement;
      const original = page.getViewport({ scale: 1 });
      const width = Math.min(2048, canvas.clientWidth * (window.devicePixelRatio || 1));
      const viewport = page.getViewport({ scale: width / original.width });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      this.rendering = page.render({ canvasContext: canvas.getContext('2d')!, viewport });
      await this.rendering.promise;
      if (generation !== this.generation) return;
      this.page.set(number);
      this.status.set('');
      page.cleanup();
    } catch {
      if (generation === this.generation) this.status.set('Não foi possível exibir esta página.');
    } finally {
      if (generation === this.generation) this.busy.set(false);
    }
  }

  download(): void {
    if (!this.sourceBlob) return;
    const url = URL.createObjectURL(this.sourceBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${this.pdfName()}.pdf`;
    document.body.appendChild(link);
    try { link.click(); }
    finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
  }

  /** Abre o PDF original no leitor do navegador; não rasteriza nem envia dados a terceiros. */
  openNativePrint(): void {
    const blob = this.sourceBlob;
    if (!blob) return;
    const file = new File([blob], `${this.pdfName()}.pdf`, { type: 'application/pdf' });
    const url = URL.createObjectURL(file);
    let tab: Window | null;
    try {
      // A chamada permanece síncrona ao clique, para evitar bloqueadores de pop-up.
      tab = window.open(url, '_blank');
    } catch {
      tab = null;
    }
    if (!tab) {
      URL.revokeObjectURL(url);
      this.status.set('Permita pop-ups ou baixe o PDF para imprimir.');
      return;
    }
    try { tab.opener = null; } catch { /* O leitor nativo pode isolar a janela. */ }
    // O PDF pode ser impresso várias vezes na nova aba, mesmo após fechar o modal.
    // Não revogar o Blob em release(): ele ainda pode estar em uso pelo leitor.
    const timer = window.setInterval(() => {
      if (tab.closed) {
        window.clearInterval(timer);
        URL.revokeObjectURL(url);
      }
    }, 5000);
    this.status.set('Na nova aba, use o ícone de impressão do leitor de PDF.');
  }

  release(): void {
    this.generation++;
    this.sourceBlob = undefined;
    this.hasBlob.set(false);
    this.rendering?.cancel();
    this.rendering = undefined;
    void this.loading?.destroy().catch(() => undefined);
    this.loading = undefined;
    this.document = undefined;
    this.page.set(0);
    this.total.set(0);
    this.busy.set(false);
    this.status.set('');
    const canvas = this.canvas()?.nativeElement;
    if (canvas) canvas.height = 0;
  }
}
