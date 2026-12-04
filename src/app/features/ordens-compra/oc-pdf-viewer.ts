import { Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

@Component({
  selector: 'app-oc-pdf-viewer',
  standalone: true,
  template: `
    <dialog #dialog aria-labelledby="oc-pdf-title" (close)="release()">
      <header><strong id="oc-pdf-title">OC {{ number() }}</strong>
        <button autofocus (click)="dialog.close()">Fechar</button></header>
      <main><span role="status">{{ status() }}</span><canvas #canvas aria-label="Página da ordem de compra"></canvas></main>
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
    header,footer { display:flex; align-items:center; justify-content:space-between; padding:.75rem; gap:.5rem }
    main { flex:1; min-height:0; overflow:auto; background:#eee; text-align:center }
    canvas { display:block; width:100%; height:auto; background:white }
    button { padding:.6rem; cursor:pointer }
  `],
})
export class OcPdfViewer {
  private dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private loading?: PDFDocumentLoadingTask;
  private document?: PDFDocumentProxy;
  private rendering?: RenderTask;
  private generation = 0;
  readonly number = signal('');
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

  release(): void {
    this.generation++;
    this.rendering?.cancel();
    this.rendering = undefined;
    void this.loading?.destroy().catch(() => undefined);
    this.loading = undefined;
    this.document = undefined;
    this.page.set(0);
    this.total.set(0);
    this.busy.set(false);
    const canvas = this.canvas()?.nativeElement;
    if (canvas) canvas.height = 0;
  }
}
