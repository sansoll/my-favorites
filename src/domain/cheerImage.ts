import type { SongExtra, SongMark } from '../data/types';

/**
 * 응원법 이미지 읽기(U8-8): 글자 읽기(OCR)에 넣을 그림을 다듬고, 색이 다르거나 하이라이트된 글자를 골라냅니다.
 * 화면이나 브라우저 기능을 쓰지 않는 순수 계산만 둡니다. 글자 읽기는 services/ocr.ts가 합니다.
 */

export interface Pixels { data: Uint8ClampedArray; width: number; height: number }
export interface Box { x0: number; y0: number; x1: number; y1: number }
type Rgb = [number, number, number];

/** OCR이 읽은 낱말. symbols는 글자별 위치(괄호 구호를 떼어 낼 때 씀) */
export interface OcrWord { text: string; conf: number; box: Box; symbols?: { text: string; box: Box }[]; /** [ ] 안의 말 */ boxed?: boolean }

// ───────────── 색 ─────────────

function lab([r, g, b]: Rgb): Rgb {
  const f = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const R = f(r), G = f(g), B = f(b);
  const t = (v: number) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const x = t((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.9505), y = t(0.2126 * R + 0.7152 * G + 0.0722 * B), z = t((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** 색 차이. 명암보다 색조 차이를 크게 봅니다(얇은 글자는 번져서 명암이 흔들림). */
export function colorGap(a: Rgb, b: Rgb): number {
  const p = lab(a), q = lab(b);
  return Math.hypot((p[0] - q[0]) * 0.5, p[1] - q[1], p[2] - q[2]);
}

const rgbGap = (a: Rgb, b: Rgb) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));

/** 영역에서 가장 많이 나온 색(비슷한 색끼리 묶어서 평균). 글자보다 바탕이 넓으므로 바탕색이 됩니다. */
function commonColor(px: Pixels, b: Box, step = 1, skip?: Box): Rgb | null {
  const bins = new Map<number, [number, number, number, number]>();
  const x0 = Math.max(0, Math.floor(b.x0)), y0 = Math.max(0, Math.floor(b.y0));
  const x1 = Math.min(px.width, Math.ceil(b.x1)), y1 = Math.min(px.height, Math.ceil(b.y1));
  for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) {
    if (skip && x >= skip.x0 && x < skip.x1 && y >= skip.y0 && y < skip.y1) continue;
    const i = (y * px.width + x) * 4;
    const r = px.data[i], g = px.data[i + 1], bl = px.data[i + 2];
    const k = ((r >> 5) << 6) | ((g >> 5) << 3) | (bl >> 5);
    const v = bins.get(k);
    if (v) { v[0] += r; v[1] += g; v[2] += bl; v[3]++; } else bins.set(k, [r, g, bl, 1]);
  }
  let best: [number, number, number, number] | null = null;
  for (const v of bins.values()) if (!best || v[3] > best[3]) best = v;
  return best && [best[0] / best[3], best[1] / best[3], best[2] / best[3]];
}

// ───────────── OCR에 넣을 그림 다듬기 ─────────────

/**
 * 바탕이 어둡거나 그러데이션·사진이거나 하이라이트가 있어도 읽히게, 둘레 바탕색과 다른 정도만 남긴
 * 흰 바탕·검은 글자 그림을 만듭니다.
 */
export function flattenBackground(px: Pixels, tile = 16): Pixels {
  const { width: w, height: h, data } = px;
  const tw = Math.ceil(w / tile), th = Math.ceil(h / tile);
  const bg: Rgb[] = [];
  for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
    const cx = (tx + 0.5) * tile, cy = (ty + 0.5) * tile;
    bg.push(commonColor(px, { x0: cx - tile * 2, y0: cy - tile, x1: cx + tile * 2, y1: cy + tile }, 2) ?? [255, 255, 255]);
  }
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < h; y++) {
    const ty = Math.floor(y / tile);
    for (let x = 0; x < w; x++) {
      const tx = Math.floor(x / tile);
      const i = (y * w + x) * 4;
      const c: Rgb = [data[i], data[i + 1], data[i + 2]];
      // 하이라이트 상자의 가장자리가 글자로 남지 않게, 이웃 칸의 바탕과 같아도 바탕으로 봅니다.
      let d = 255;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = tx + dx, Y = ty + dy;
        if (X < 0 || Y < 0 || X >= tw || Y >= th) continue;
        d = Math.min(d, rgbGap(c, bg[Y * tw + X]));
      }
      const v = 255 - Math.min(255, Math.max(0, d - 24) * 2);
      out[i] = out[i + 1] = out[i + 2] = v;
      out[i + 3] = 255;
    }
  }
  return { data: out, width: w, height: h };
}

/**
 * 가사가 여러 단으로 놓인 이미지를 단별로 나눕니다(왼쪽 단부터 읽게).
 * 글자가 하나도 없는 세로 띠가 넓고 양쪽 모두 글자가 충분할 때만 나눕니다.
 */
export function findColumns(flat: Pixels): Box[] {
  const { width: w, height: h, data } = flat;
  const ink = new Float64Array(w);
  for (let x = 0; x < w; x++) { let n = 0; for (let y = 0; y < h; y++) if (data[(y * w + x) * 4] < 128) n++; ink[x] = n; }
  const total = ink.reduce((a, b) => a + b, 0);
  const whole = [{ x0: 0, y0: 0, x1: w, y1: h }];
  if (total === 0) return whole;
  const noise = h * 0.002;
  const cuts: number[] = [];
  let sum = 0;
  let from = 0;
  let last = 0;
  for (let x = 0; x < w; x++) {
    if (ink[x] <= noise) continue;
    const gap = x - last - 1;
    // 앞뒤 단이 각각 전체 글자의 15% 이상
    if (last > from && gap >= w * 0.05 && sum >= total * 0.15) {
      let rest = 0;
      for (let k = x; k < w; k++) rest += ink[k];
      if (rest >= total * 0.15) { cuts.push(Math.round(last + gap / 2)); sum = 0; from = x; }
    }
    sum += ink[x];
    last = x;
  }
  if (!cuts.length || cuts.length > 3) return whole;
  const xs = [0, ...cuts, w];
  return xs.slice(1).map((x1, i) => ({ x0: xs[i], y0: 0, x1, y1: h }));
}

// ───────────── 낱말 정리 ─────────────

/**
 * OCR은 한글을 글자마다 낱말로 나누기도 합니다. 실제 띄어쓰기는 줄 전체 글(lineText)에만 있으므로 그에 맞춰 다시 붙입니다.
 */
export function joinByLine(words: OcrWord[], lineText: string): OcrWord[] {
  const out: OcrWord[] = [];
  let at = 0;
  let glue = false;
  for (const w of words) {
    const found = lineText.indexOf(w.text, at);
    const spaced = found < 0 || /\s/.test(lineText.slice(at, found));
    if (found >= 0) at = found + w.text.length;
    const last = out[out.length - 1];
    if (glue && !spaced && last) {
      const n = [...last.text].length, m = [...w.text].length;
      out[out.length - 1] = {
        text: last.text + w.text,
        conf: (last.conf * n + w.conf * m) / (n + m),
        box: { x0: Math.min(last.box.x0, w.box.x0), y0: Math.min(last.box.y0, w.box.y0), x1: Math.max(last.box.x1, w.box.x1), y1: Math.max(last.box.y1, w.box.y1) },
        symbols: last.symbols && w.symbols ? [...last.symbols, ...w.symbols] : undefined,
      };
    } else out.push(w);
    glue = true;
  }
  return out;
}

const meanY = (l: OcrWord[]) => l.reduce((a, w) => a + (w.box.y0 + w.box.y1) / 2, 0) / l.length;
const height = (l: OcrWord[]) => Math.max(...l.map((w) => w.box.y1)) - Math.min(...l.map((w) => w.box.y0));
const minConf = (l: OcrWord[]) => Math.min(...l.map((w) => w.conf));
/** 또렷하게 읽은 글자가 많을수록 높습니다. 빠뜨린 낱말은 0점, 엉뚱하게 읽은 낱말은 감점 */
export const lineScore = (l: OcrWord[]) => l.reduce((a, w) => a + [...w.text].length * (w.conf - 50), 0);

/** 원래 그림과 다듬은 그림에서 읽은 결과를 줄마다 견줘, 더 자신 있게 읽은 쪽을 고릅니다. */
export function pickLines(first: OcrWord[][], second: OcrWord[][]): OcrWord[][] {
  const left = new Set(second);
  const out = first.map((l) => {
    const twin = [...left].find((o) => Math.abs(meanY(o) - meanY(l)) < height(l) * 0.5);
    if (!twin) return l;
    left.delete(twin);
    return lineScore(twin) > lineScore(l) ? twin : l;
  });
  // 한쪽에서만 읽힌 줄은 또렷할 때만 더합니다.
  for (const l of left) if (minConf(l) >= 80) out.push(l);
  return out.filter((l) => minConf(l) > 0 || l.length > 1).sort((a, b) => meanY(a) - meanY(b));
}

/** 「가사(구호)」처럼 붙어 있는 괄호 구호를 따로 떼고, 글자가 하나도 없는 얼룩은 뺍니다. */
export function tidyWords(words: OcrWord[]): OcrWord[] {
  // 홀로 선 I는 세로줄로 읽히기 쉽습니다.
  const fixed = words.map((w, i) => (/^[|l]$/.test(w.text) && /^[a-z']/i.test(words[i + 1]?.text ?? '') ? { ...w, text: 'I', symbols: undefined } : w));
  return markBrackets(fixed.flatMap((w) => splitParen(w))).filter((w) => /[\p{L}\p{N}]/u.test(w.text));
}

/** 「[ 구호 ]」처럼 대괄호 안에 든 낱말을 표시합니다. 한쪽 괄호만 읽혔으면 붙어 있는 낱말만 표시합니다. */
function markBrackets(words: OcrWord[]): OcrWord[] {
  const open = /[[［]/, shut = /[\]］]/;
  const out = words.map((w) => ({ ...w }));
  let from = -1;
  out.forEach((w, i) => {
    if (open.test(w.text)) from = i;
    if (!shut.test(w.text)) return;
    for (let k = from < 0 ? Math.max(0, w.text.length > 1 ? i : i - 1) : from; k <= i; k++) out[k].boxed = true;
    from = -1;
  });
  if (from >= 0) for (let k = from; k < Math.min(out.length, from + 2); k++) out[k].boxed = true;
  return out;
}

function splitParen(w: OcrWord): OcrWord[] {
  const syms = w.symbols;
  if (!syms || syms.map((x) => x.text).join('') !== w.text) return [w];
  const parts: (typeof syms)[] = [[]];
  syms.forEach((x, i) => {
    const cur = parts[parts.length - 1];
    if (cur.length && (/[([（［]/.test(x.text) || /[)\]）］]/.test(syms[i - 1].text)) && !/[.,!?~)\]）］]/.test(x.text)) parts.push([x]);
    else cur.push(x);
  });
  if (parts.length === 1) return [w];
  return parts.map((p) => ({
    text: p.map((x) => x.text).join(''),
    conf: w.conf,
    box: { x0: Math.min(...p.map((x) => x.box.x0)), y0: w.box.y0, x1: Math.max(...p.map((x) => x.box.x1)), y1: w.box.y1 },
    symbols: p,
  }));
}

// ───────────── 색으로 묶기 ─────────────

export interface WordStyle {
  /** 글자색 */
  ink: Rgb;
  /** 글자 바로 뒤 바탕색 */
  bg: Rgb;
  /** 둘레와 다른 바탕(하이라이트)이 깔렸는지 */
  boxed: boolean;
}

/** 영역에서 이 색과 비슷한 픽셀의 비율 */
function share(px: Pixels, b: Box, c: Rgb, step = 1): number {
  let n = 0, all = 0;
  for (let y = Math.max(0, Math.floor(b.y0)); y < Math.min(px.height, b.y1); y += step) for (let x = Math.max(0, Math.floor(b.x0)); x < Math.min(px.width, b.x1); x += step) {
    const i = (y * px.width + x) * 4;
    all++;
    if (rgbGap([px.data[i], px.data[i + 1], px.data[i + 2]], c) < 36) n++;
  }
  return all ? n / all : 0;
}

/** 그림 바탕이 거의 한 가지 색이면 그 색, 사진·그러데이션이면 null */
export function pageColor(px: Pixels): Rgb | null {
  const all = { x0: 0, y0: 0, x1: px.width, y1: px.height };
  const c = commonColor(px, all, 4);
  return c && share(px, all, c, 4) > 0.5 ? c : null;
}

export function wordStyle(px: Pixels, b: Box, page: Rgb | null = pageColor(px)): WordStyle {
  const h = b.y1 - b.y0;
  const m = Math.max(3, h * 0.35);
  const strip = (y0: number, y1: number) => commonColor(px, { x0: b.x0, x1: b.x1, y0, y1 });
  // 둘레 바탕: 한 가지 색 그림이면 그 색, 아니면 글자 위아래 바깥
  const outs = page ? [page] : [strip(b.y0 - m * 1.6, b.y0 - m), strip(b.y1 + m, b.y1 + m * 1.6)].filter((c): c is Rgb => !!c);
  // 하이라이트: 글자 가운데 띠에 둘레 바탕색이 거의 없고, 대신 다른 색이 깔려 있음
  const mid: Box = { x0: b.x0, x1: b.x1, y0: b.y0 + h * 0.3, y1: b.y0 + h * 0.7 };
  const inner = commonColor(px, mid) ?? [255, 255, 255];
  const boxed = outs.length > 0 && outs.every((c) => share(px, mid, c) < 0.12 && colorGap(c, inner) > 10);
  const bg = boxed || !outs.length ? inner : outs.reduce((x, y) => (share(px, mid, y) > share(px, mid, x) ? y : x));
  // 글자색: 바탕에서 가장 먼 쪽 픽셀들의 평균(번진 가장자리는 빼려고). 하이라이트 밖으로 나간 바깥 바탕은 셈하지 않습니다.
  const far: { d: number; c: Rgb }[] = [];
  for (let y = Math.max(0, Math.floor(b.y0)); y < Math.min(px.height, b.y1); y++) for (let x = Math.max(0, Math.floor(b.x0)); x < Math.min(px.width, b.x1); x++) {
    const i = (y * px.width + x) * 4;
    const c: Rgb = [px.data[i], px.data[i + 1], px.data[i + 2]];
    const d = rgbGap(c, bg);
    if (d > 40 && !(boxed && (y < mid.y0 || y > mid.y1))) far.push({ d, c });
  }
  far.sort((p, q) => q.d - p.d);
  const top = far.slice(0, Math.max(1, Math.floor(far.length * 0.3)));
  const ink: Rgb = top.length ? [0, 1, 2].map((k) => top.reduce((a, p) => a + p.c[k], 0) / top.length) as Rgb : bg;
  // 굵은 글자는 칸을 거의 다 채워 하이라이트처럼 보입니다. 그때는 '글자색'이 사실 둘레 바탕색입니다.
  if (boxed && outs.some((c) => rgbGap(c, ink) < 60)) return { ink: bg, bg: outs[0], boxed: false };
  return { ink, bg, boxed };
}

export type Role = 'plain' | 'mark' | 'extra';

export interface ColorGroup {
  /** 화면에 보여 줄 견본 색 */
  ink: string;
  bg: string;
  count: number;
}

export interface ScanWord { text: string; conf: number; group: number | null; /** [ ] 안의 말 */ boxed?: boolean }
/** 빈 줄은 빈 배열([]) */
export interface Scan { lines: ScanWord[][]; groups: ColorGroup[] }

const INK_GAP = 22;
const BG_GAP = 14;
const hex = (c: Rgb) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
const alike = (a: WordStyle, b: WordStyle) => a.boxed === b.boxed && colorGap(a.ink, b.ink) < INK_GAP && (!a.boxed || colorGap(a.bg, b.bg) < BG_GAP);

/**
 * 낱말을 색으로 묶습니다. 가장 많이 쓰인 모양을 보통 가사로 보고, 나머지 색은 응원법 후보(groups)입니다.
 * 이미지마다 보통 가사를 따로 정하고, 응원법 색은 이미지끼리 비슷하면 합칩니다.
 */
export function groupByColor(pages: { px: Pixels; lines: OcrWord[][] }[]): Scan {
  const groups: { style: WordStyle; count: number }[] = [];
  const out: ScanWord[][] = [];
  for (const { px, lines } of pages) {
    const page = pageColor(px);
    const styled = lines.map((l) => l.map((w) => ({ w, st: wordStyle(px, w.box, page) })));
    const kinds: { style: WordStyle; n: number }[] = [];
    const kindOf = new Map<OcrWord, number>();
    for (const { w, st } of styled.flat()) {
      let k = kinds.findIndex((g) => alike(g.style, st));
      if (k < 0) { kinds.push({ style: st, n: 0 }); k = kinds.length - 1; }
      kinds[k].n += [...w.text].length;
      kindOf.set(w, k);
    }
    // I처럼 가느다란 한 글자는 색이 번져 잘 안 보이므로 옆 낱말을 따릅니다.
    for (const l of lines) l.forEach((w, i) => {
      const by = l[i + 1] ?? l[i - 1];
      if (by && w.box.x1 - w.box.x0 < (w.box.y1 - w.box.y0) * 0.35) kindOf.set(w, kindOf.get(by)!);
    });
    // 하이라이트가 없는 쪽을 조금 더 보통 가사로 봅니다(응원이 더 많은 곡도 있어서).
    const score = (k: { style: WordStyle; n: number }) => k.n * (k.style.boxed ? 0.4 : 1) * (chroma(k.style.ink) > 30 ? 0.6 : 1);
    const plain = kinds.reduce((best, k, i) => (best < 0 || score(k) > score(kinds[best]) ? i : best), -1);
    const toGroup = kinds.map((k, i) => {
      if (i === plain) return null;
      let g = groups.findIndex((x) => alike(x.style, k.style));
      if (g < 0) { groups.push({ style: k.style, count: 0 }); g = groups.length - 1; }
      return g;
    });
    if (out.length) out.push([]);
    const tall = middle(styled.filter((l) => l.length).map((l) => height(l.map((x) => x.w))));
    const pitch = middle(lines.slice(1).map((l, i) => meanY(l) - meanY(lines[i])).filter((v) => v > 0));
    // 위아래 끝의 유난히 큰 글자는 제목이나 로고입니다. 맨 위 제목은 그 윗줄까지 뺍니다.
    const big = styled.map((l) => styled.length > 6 && l.length > 0 && height(l.map((x) => x.w)) > tall * 1.7);
    let start = big.lastIndexOf(true, 2) + 1;
    // 제목 글자의 일부가 따로 읽힌 부스러기(한두 글자)도 뺍니다.
    while (start > 0 && start < lines.length - 1 && lines[start].map((w) => w.text).join('').length <= 2 && meanY(lines[start + 1]) - meanY(lines[start]) > pitch * 1.5) start++;
    for (const [i, l] of styled.entries()) {
      if (!l.length || i < start || (big[i] && i >= styled.length - 3)) continue;
      const gap = i > 0 ? meanY(lines[i]) - meanY(lines[i - 1]) : 0;
      if (gap > pitch * 1.5 && out.length && out[out.length - 1].length) out.push([]);
      out.push(l.map(({ w }) => {
        const g = toGroup[kindOf.get(w)!];
        if (g !== null) groups[g].count++;
        return { text: w.text, conf: w.conf, group: g, ...(w.boxed && { boxed: true }) };
      }));
    }
  }
  return { lines: out, groups: groups.map((g) => ({ ink: hex(g.style.ink), bg: hex(g.style.bg), count: g.count })) };
}

function middle(v: number[]): number { const x = [...v].sort((a, b) => a - b); return x.length ? x[Math.floor(x.length / 2)] : 0; }

function chroma(c: Rgb): number { const l = lab(c); return Math.hypot(l[1], l[2]); }

// ───────────── 사용자가 확인하고 곡으로 만들기 ─────────────

export interface DraftWord { text: string; group: number | null; low: boolean; role: Role }
export type DraftLine = DraftWord[];

/** 이보다 자신 없게 읽은 낱말은 확인하라고 표시합니다. */
export const LOW_CONF = 70;
const PAREN = /^[([（［].*[)\]）］]$/;

/** 처음 제안: 색이 다르면 떼창, 그중 괄호로 묶인 말은 가사에 없는 추가 응원. 거의 다 괄호 속인 색은 모두 추가 응원 */
export function draftFrom(scan: Scan): DraftLine[] {
  const shout = (w: ScanWord) => !!w.boxed || PAREN.test(w.text);
  const all = scan.lines.flat();
  const shoutGroup = new Set(scan.groups.map((_, g) => g).filter((g) => {
    const ws = all.filter((w) => w.group === g);
    return ws.length > 0 && ws.filter(shout).length / ws.length >= 0.7;
  }));
  return scan.lines.map((l) => l.map((w) => ({
    text: w.text, group: w.group, low: w.conf < LOW_CONF, role: w.group === null ? 'plain' : shoutGroup.has(w.group) || shout(w) ? 'extra' : 'mark',
  })));
}

/** 같은 색 낱말의 역할을 한꺼번에 바꿉니다. */
export function setGroupRole(lines: DraftLine[], group: number, role: Role): DraftLine[] {
  return lines.map((l) => l.map((w) => (w.group === group ? { ...w, role } : w)));
}

/** 한 색의 낱말이 모두 같은 역할이면 그 역할, 섞여 있으면 null */
export function groupRole(lines: DraftLine[], group: number): Role | null {
  const roles = new Set(lines.flat().filter((w) => w.group === group).map((w) => w.role));
  return roles.size === 1 ? [...roles][0] : null;
}

/** 낱말 고치기. 비우면 빼고, 띄어 쓰면 나눕니다. 빈 줄은 없어집니다. */
export function editWord(lines: DraftLine[], line: number, word: number, text: string, role: Role): DraftLine[] {
  const parts = text.split(/\s+/).filter(Boolean);
  return lines
    .map((l, i) => (i !== line ? l : l.flatMap((w, j) => (j !== word ? [w] : parts.map((t) => ({ ...w, text: t, role, low: false }))))))
    .filter((l, i) => l.length > 0 || i !== line);
}

export function removeLine(lines: DraftLine[], line: number): DraftLine[] {
  return lines.filter((_, i) => i !== line);
}

const unparen = (t: string) => t.replace(/^[([（［]+/, '').replace(/[)\]）］]+$/, '').trim();

export interface BuiltSong { lyrics: string; layer: { marks: SongMark[]; extras: SongExtra[] } }

/**
 * 가사와 응원법 층을 만듭니다. 추가 응원은 가사에서 빼서 앞뒤 단어나 줄에 붙입니다.
 * 줄 전체가 추가 응원이면 바로 윗줄 아래(첫 줄이면 다음 줄 위)에 넣습니다.
 */
export function buildSong(lines: DraftLine[], colorOf: (group: number | null) => string, newId: () => string): BuiltSong {
  const lyrics: string[] = [];
  const marks: SongMark[] = [];
  const extras: SongExtra[] = [];
  /** 아직 붙일 가사 줄이 없는 맨 앞 구호 */
  let waiting: Omit<SongExtra, 'id' | 'line'>[] = [];
  /** 마지막 가사 줄 번호 */
  let prev = -1;
  for (const l of lines) {
    if (!l.length) { if (lyrics.length && lyrics[lyrics.length - 1]) lyrics.push(''); continue; }
    const no = lyrics.length;
    const runs: { from: number; words: DraftWord[] }[] = [];
    const kept: string[] = [];
    let prevExtra = false;
    for (const w of l) {
      if (w.role === 'extra') {
        const last = runs[runs.length - 1];
        if (prevExtra && last && last.words[0].group === w.group) last.words.push(w); else runs.push({ from: kept.length, words: [w] });
        prevExtra = true;
        continue;
      }
      prevExtra = false;
      if (w.role === 'mark') marks.push({ line: no, word: kept.length, color: colorOf(w.group) });
      kept.push(w.text);
    }
    const made = runs.map((r) => ({ from: r.from, text: unparen(r.words.map((w) => w.text).join(' ')), color: colorOf(r.words[0].group) })).filter((r) => r.text);
    if (!kept.length) {
      for (const r of made) {
        if (prev >= 0) extras.push({ id: newId(), line: prev, word: 0, position: 'below', text: r.text, color: r.color });
        else waiting.push({ word: 0, position: 'above', text: r.text, color: r.color });
      }
      continue;
    }
    for (const x of waiting) extras.push({ ...x, id: newId(), line: no });
    waiting = [];
    for (const r of made) {
      extras.push(r.from === 0
        ? { id: newId(), line: no, word: 0, position: 'before', text: r.text, color: r.color }
        : { id: newId(), line: no, word: r.from - 1, position: 'after', text: r.text, color: r.color });
    }
    lyrics.push(kept.join(' '));
    prev = no;
  }
  return { lyrics: lyrics.join('\n').replace(/\n+$/, ''), layer: { marks, extras } };
}
