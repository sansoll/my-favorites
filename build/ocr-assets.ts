import { createReadStream, existsSync, readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

/**
 * 이미지에서 글자를 읽는 데 필요한 파일(tesseract.js)을 앱과 같은 곳(/ocr/)에 둡니다.
 * 다른 사이트에서 받지 않으므로 보안 정책(CSP)을 넓히지 않아도 됩니다. 저장소에는 올리지 않고 빌드할 때 복사합니다.
 */
export const OCR_DIR = 'ocr/7';
const MODEL = '4.0.0_best_int';
const FILES: Record<string, string> = {
  'worker.min.js': 'tesseract.js/dist/worker.min.js',
  'tesseract-core-lstm.wasm.js': 'tesseract.js-core/tesseract-core-lstm.wasm.js',
  'tesseract-core-simd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'tesseract-core-relaxedsimd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js',
  'kor.traineddata.gz': `@tesseract.js-data/kor/${MODEL}/kor.traineddata.gz`,
  'eng.traineddata.gz': `@tesseract.js-data/eng/${MODEL}/eng.traineddata.gz`,
  'LICENSE.txt': 'tesseract.js-core/LICENSE',
};
const from = (name: string) => new URL(`../node_modules/${FILES[name]}`, import.meta.url);

export function ocrAssets(): Plugin {
  return {
    name: 'ocr-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = new RegExp(`/${OCR_DIR}/([^/?]+)`).exec(req.url ?? '')?.[1];
        if (!name || !(name in FILES) || !existsSync(from(name))) { next(); return; }
        res.setHeader('Content-Type', name.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
        createReadStream(from(name)).pipe(res);
      });
    },
    generateBundle() {
      for (const name of Object.keys(FILES)) this.emitFile({ type: 'asset', fileName: `${OCR_DIR}/${name}`, source: readFileSync(from(name)) });
    },
  };
}
