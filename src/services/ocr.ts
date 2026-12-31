import {
  findColumns, flattenBackground, groupByColor, joinByLine, lineScore, pickLines, tidyWords, type Box, type OcrWord, type Pixels, type Scan,
} from '../domain/cheerImage';

/**
 * 응원법 이미지 읽기(U8-8). 이미지는 폰 안에서만 읽고 어디에도 보내지 않으며 저장하지도 않습니다.
 * 글자 읽기는 tesseract.js(무료, 기기 안에서 실행)를 씁니다.
 */
export class ScanError extends Error {
  constructor(public reason: 'image' | 'load' | 'empty' | 'aborted') { super(reason); }
}

export interface ScanProgress { page: number; pages: number; ready: boolean }

const MAX_PIXELS = 10_000_000;
/** 원래 그림에서 이보다 자신 없게 읽은 낱말이 있으면 다듬은 그림으로 한 번 더 읽습니다. */
const RETRY_CONF = 75;
const RETRY_SCALES = [0.72, 1.35];

/** 글자가 너무 작거나 크지 않게 맞출 크기 */
export function scanSize(w: number, h: number): { w: number; h: number } {
  const want = (w > h ? 2000 : 1400) / w;
  const k = Math.min(3, want, Math.sqrt(MAX_PIXELS / (w * h)));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

async function toPixels(file: Blob): Promise<Pixels> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const { w, h } = scanSize(bmp.width, bmp.height);
    const ctx = canvasOf(w, h);
    // 투명한 바탕은 흰색으로 봅니다.
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h);
  } finally {
    bmp.close();
  }
}

function canvasOf(w: number, h: number): CanvasRenderingContext2D {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new ScanError('image');
  return ctx;
}

function toCanvas(px: Pixels): HTMLCanvasElement {
  const ctx = canvasOf(px.width, px.height);
  const img = ctx.createImageData(px.width, px.height);
  img.data.set(px.data);
  ctx.putImageData(img, 0, 0);
  return ctx.canvas;
}

export async function scanCheerImages(files: Blob[], opts: { signal?: AbortSignal; onProgress?: (p: ScanProgress) => void } = {}): Promise<Scan> {
  const { signal, onProgress } = opts;
  const stop = () => { if (signal?.aborted) throw new ScanError('aborted'); };
  onProgress?.({ page: 1, pages: files.length, ready: false });
  const base = new URL(`${import.meta.env.BASE_URL}${__OCR_DIR__}`, location.href).href;
  let worker: import('tesseract.js').Worker;
  try {
    const { createWorker, OEM, PSM } = await import('tesseract.js');
    stop();
    // createWorker는 준비하다 실패해도 끝나지 않고 멈춰 있어서, errorHandler로 실패를 받습니다.
    worker = await new Promise((resolve, reject) => {
      createWorker(['kor', 'eng'], OEM.LSTM_ONLY, {
        workerPath: `${base}/worker.min.js`, corePath: base, langPath: base, workerBlobURL: false, cacheMethod: 'none', errorHandler: reject,
      }).then(resolve, reject);
    });
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
  } catch (e) {
    throw e instanceof ScanError ? e : new ScanError('load');
  }
  try {
    const read = async (src: HTMLCanvasElement, c: Box): Promise<OcrWord[][]> => {
      stop();
      const r = await worker.recognize(src, { rectangle: { left: c.x0, top: c.y0, width: c.x1 - c.x0, height: c.y1 - c.y0 } }, { blocks: true });
      const lines = (r.data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
      return lines
        .map((l) => tidyWords(joinByLine(l.words.map((w) => ({ text: w.text, conf: w.confidence, box: w.bbox, symbols: w.symbols?.map((x) => ({ text: x.text, box: x.bbox })) })), l.text)))
        .filter((l) => l.length > 0);
    };
    /** 흐리게 읽은 줄만 크기를 바꿔 다시 읽고, 가장 또렷한 결과를 고릅니다. */
    const rereadLine = async (src: HTMLCanvasElement, line: OcrWord[]): Promise<OcrWord[]> => {
      const y0 = Math.min(...line.map((w) => w.box.y0)), y1 = Math.max(...line.map((w) => w.box.y1));
      const x0 = Math.min(...line.map((w) => w.box.x0)), x1 = Math.max(...line.map((w) => w.box.x1));
      const pad = (y1 - y0) * 0.35;
      const left = Math.max(0, x0 - pad * 4), top = Math.max(0, y0 - pad);
      const w = Math.min(src.width, x1 + pad * 4) - left, h = Math.min(src.height, y1 + pad) - top;
      let best = line;
      for (const k of RETRY_SCALES) {
        const ctx = canvasOf(Math.round(w * k), Math.round(h * k));
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(src, left, top, w, h, 0, 0, ctx.canvas.width, ctx.canvas.height);
        const got = await read(ctx.canvas, { x0: 0, y0: 0, x1: ctx.canvas.width, y1: ctx.canvas.height });
        if (got.length !== 1 || lineScore(got[0]) <= lineScore(best)) continue;
        best = got[0].map((o) => ({ ...o, box: { x0: o.box.x0 / k + left, x1: o.box.x1 / k + left, y0: o.box.y0 / k + top, y1: o.box.y1 / k + top } }));
      }
      return best;
    };
    const pages: { px: Pixels; lines: OcrWord[][] }[] = [];
    for (const [i, file] of files.entries()) {
      stop();
      onProgress?.({ page: i + 1, pages: files.length, ready: true });
      let px: Pixels;
      try { px = await toPixels(file); } catch { throw new ScanError('image'); }
      const flat = flattenBackground(px);
      const lines: OcrWord[][] = [];
      const raw = toCanvas(px);
      const clean = toCanvas(flat);
      for (const c of findColumns(flat)) {
        let got = await read(raw, c);
        if (!got.length || got.flat().some((w) => w.conf < RETRY_CONF)) got = pickLines(got, await read(clean, c));
        for (const l of got) lines.push(l.some((w) => w.conf < RETRY_CONF) ? await rereadLine(raw, l) : l);
      }
      pages.push({ px, lines });
    }
    stop();
    const scan = groupByColor(pages);
    if (!scan.lines.length) throw new ScanError('empty');
    return scan;
  } finally {
    void worker.terminate();
  }
}
