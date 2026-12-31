import { searchUrl, groupColors, DEFAULT_CHEER_COLOR } from './cheer';
import {
  buildSong, draftFrom, editWord, findColumns, flattenBackground, groupByColor, groupRole, joinByLine, pickLines, removeLine, setGroupRole, tidyWords,
  type Box, type DraftLine, type DraftWord, type OcrWord, type Pixels, type Role,
} from './cheerImage';

type C = [number, number, number];
const WHITE: C = [255, 255, 255], BLACK: C = [20, 20, 20], PINK: C = [230, 0, 126], YELLOW: C = [255, 240, 106], NAVY: C = [20, 18, 43];

function page(w: number, h: number, bg: C): Pixels {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([...bg, 255], i * 4);
  return { data, width: w, height: h };
}
function fill(px: Pixels, b: Box, c: C) {
  for (let y = b.y0; y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) px.data.set([...c, 255], (y * px.width + x) * 4);
}
/** 세로줄 무늬를 글자처럼 그립니다. thick이 크면 굵은 글자 */
function word(px: Pixels, text: string, x: number, y: number, ink: C, hl?: C, thick = 3): OcrWord {
  const box = { x0: x, y0: y, x1: x + 60, y1: y + 30 };
  if (hl) fill(px, { x0: x - 1, y0: y + 2, x1: x + 61, y1: y + 28 }, hl);
  for (let k = 0; k < 6; k++) fill(px, { x0: x + 2 + k * 10, y0: y + 4, x1: x + 2 + k * 10 + thick, y1: y + 26 }, ink);
  return { text, conf: 95, box };
}
const w = (text: string, conf = 95, y = 0): OcrWord => ({ text, conf, box: { x0: 0, y0: y, x1: 10, y1: y + 10 } });
const d = (text: string, role: Role = 'plain', group: number | null = role === 'plain' ? null : 0): DraftWord => ({ text, role, group, low: false });
let n = 0;
const id = () => `x${++n}`;

describe('응원법 이미지: 색 찾기 (U8-8)', () => {
  it('글자색이 다른 단어를 묶음', () => {
    const px = page(400, 200, WHITE);
    const lines = [[word(px, '가', 20, 20, BLACK), word(px, '나', 120, 20, PINK)], [word(px, '다', 20, 100, BLACK), word(px, '라', 120, 100, PINK)]];
    const r = groupByColor([{ px, lines }]);
    expect(r.groups).toHaveLength(1);
    expect(r.groups[0].count).toBe(2);
    expect(r.lines.map((l) => l.map((x) => x.group))).toEqual([[null, 0], [null, 0]]);
  });

  it('하이라이트된 단어를 묶음 (밝은 바탕·어두운 바탕)', () => {
    for (const [bg, ink, hl] of [[WHITE, BLACK, YELLOW], [NAVY, WHITE, [122, 44, 255] as C]] as const) {
      const px = page(400, 100, bg);
      const r = groupByColor([{ px, lines: [[word(px, '가', 20, 30, ink), word(px, '나', 120, 30, ink, hl), word(px, '다', 220, 30, ink)]] }]);
      expect(r.lines[0].map((x) => x.group)).toEqual([null, 0, null]);
    }
  });

  it('색이 같으면 굵기가 달라도 응원법으로 보지 않음', () => {
    const px = page(400, 100, WHITE);
    const r = groupByColor([{ px, lines: [[word(px, '가', 20, 30, BLACK), word(px, '나', 120, 30, BLACK, undefined, 6)]] }]);
    expect(r.groups).toEqual([]);
  });

  it('여러 장이면 같은 색은 한 묶음으로', () => {
    const mk = () => { const px = page(400, 100, WHITE); return { px, lines: [[word(px, '가', 20, 30, BLACK), word(px, '하하', 120, 30, BLACK), word(px, '나', 220, 30, PINK)]] }; };
    expect(groupByColor([mk(), mk()]).groups).toMatchObject([{ count: 2 }]);
  });

  it('어두운 바탕도 흰 바탕·검은 글자로 다듬고, 두 단이면 나눔', () => {
    const px = page(600, 200, NAVY);
    for (const x of [20, 100, 400, 480]) for (const y of [20, 80, 140]) word(px, '가', x, y, WHITE);
    const flat = flattenBackground(px);
    expect(flat.data[0]).toBe(255);
    expect(flat.data[(30 * 600 + 23) * 4]).toBeLessThan(50);
    const cols = findColumns(flat);
    expect(cols).toHaveLength(2);
    expect(cols[0].x1).toBeGreaterThan(160);
    expect(cols[0].x1).toBeLessThan(400);
  });
});

describe('응원법 이미지: 공식 응원법 모양', () => {
  it('굵은 색 글자가 칸을 거의 다 채워도 하이라이트가 아니라 글자색으로 봄', () => {
    const px = page(400, 100, NAVY);
    const r = groupByColor([{ px, lines: [[word(px, '가나', 20, 30, WHITE), word(px, '다', 120, 30, PINK), word(px, '라', 220, 30, PINK, undefined, 9)]] }]);
    expect(r.lines[0].map((x) => x.group)).toEqual([null, 0, 0]);
    expect(r.groups).toMatchObject([{ ink: '#E6007E' }]);
  });

  it('맨 위 큰 제목은 빼고, 연이 나뉜 곳에는 빈 줄을 둠', () => {
    const px = page(400, 700, WHITE);
    const lines = [100, 140, 180, 280, 320, 360, 400].map((y) => [word(px, `줄${y}`, 20, y, BLACK)]);
    const title: OcrWord = { text: '제목', conf: 90, box: { x0: 20, y0: 5, x1: 200, y1: 75 } };
    expect(groupByColor([{ px, lines: [[title], ...lines] }]).lines.map((l) => l.map((x) => x.text).join(' '))).toEqual(['줄100', '줄140', '줄180', '', '줄280', '줄320', '줄360', '줄400']);
  });

  it('[ 구호 ]는 추가 응원으로, 그 색의 나머지도 거의 다 구호면 함께', () => {
    const l = tidyWords(['하나', '나', '[', '에이', '/', '비', ']'].map((t) => w(t)));
    expect(l.map((x) => [x.text, !!x.boxed])).toEqual([['하나', false], ['나', false], ['에이', true], ['비', true]]);
    const g = (text: string, group: number | null, boxed = false) => ({ text, conf: 95, group, boxed });
    const lines = draftFrom({ groups: [{ ink: '', bg: '', count: 5 }, { ink: '', bg: '', count: 1 }], lines: [[g('셋', 0), g('에이', 0, true), g('비', 0, true), g('씨', 0, true)], [], [g('가', null), g('나', 1)]] });
    expect(lines.map((x) => x.map((y) => y.role))).toEqual([['extra', 'extra', 'extra', 'extra'], [], ['plain', 'mark']]);
    const built = buildSong([[d('가')], [], [d('하', 'extra')], [d('나', 'mark')], []], () => '#C', id);
    expect(built.lyrics).toBe('가\n\n나');
    expect(built.layer.marks).toMatchObject([{ line: 2, word: 0 }]);
    expect(built.layer.extras).toMatchObject([{ line: 0, position: 'below' }]);
  });

  it('홀로 선 I가 세로줄로 읽혀도 살림', () => {
    expect(tidyWords([w('|'), w('hate')]).map((x) => x.text)).toEqual(['I', 'hate']);
  });
});

describe('응원법 이미지: 읽은 글자 정리', () => {
  it('글자마다 나뉜 한글을 줄 글의 띄어쓰기대로 붙임', () => {
    expect(joinByLine(['너', '의', '손', '을'].map((t) => w(t)), '너의 손을\n').map((x) => x.text)).toEqual(['너의', '손을']);
  });

  it('붙은 괄호 구호를 떼고, 글자가 없는 얼룩은 뺌', () => {
    const syms = [...'불어(에이!)'].map((text, i) => ({ text, box: { x0: i * 10, y0: 0, x1: i * 10 + 9, y1: 10 } }));
    const out = tidyWords([{ ...w('불어(에이!)'), symbols: syms }, w('『_|')]);
    expect(out.map((x) => x.text)).toEqual(['불어', '(에이!)']);
    expect(out[1].box.x0).toBe(20);
  });

  it('두 번 읽은 줄 가운데 더 또렷한 쪽을 고름', () => {
    const out = pickLines([[w('가', 90, 0)], [w('Hof', 40, 50)]], [[w('가', 80, 0)], [w('밤에', 92, 50)], [w('빠진줄', 90, 100)], [w('얼룩', 30, 150)]]);
    expect(out.map((l) => l[0].text)).toEqual(['가', '밤에', '빠진줄']);
  });
});

describe('응원법 이미지: 확인하고 곡 만들기', () => {
  it('처음 제안: 색 → 떼창, 괄호 → 추가 응원, 흐리면 표시', () => {
    const [l] = draftFrom({ groups: [], lines: [[{ text: '가', conf: 95, group: null }, { text: '나', conf: 40, group: 0 }, { text: '(에이!)', conf: 95, group: 0 }]] });
    expect(l.map((x) => [x.role, x.low])).toEqual([['plain', false], ['mark', true], ['extra', false]]);
  });

  it('색마다 종류 바꾸기, 단어 고치기·나누기·빼기, 줄 빼기', () => {
    let ls: DraftLine[] = [[d('가'), d('나', 'mark')], [d('다', 'mark')]];
    expect(groupRole(ls, 0)).toBe('mark');
    ls = editWord(ls, 1, 0, '다', 'extra');
    expect(groupRole(ls, 0)).toBeNull();
    ls = setGroupRole(ls, 0, 'extra');
    expect(ls.flat().map((x) => x.role)).toEqual(['plain', 'extra', 'extra']);
    expect(editWord(ls, 0, 0, '하나 둘', 'mark')[0].map((x) => x.text)).toEqual(['하나', '둘', '나']);
    expect(editWord(ls, 1, 0, ' ', 'extra')).toHaveLength(1);
    expect(removeLine(ls, 0)).toHaveLength(1);
  });

  it('떼창은 단어 번호로, 추가 응원은 가사에서 빼서 앞·뒤·줄 위·줄 아래로', () => {
    const r = buildSong([
      [d('준비!', 'extra')],
      [d('(야!)', 'extra'), d('첫'), d('줄', 'mark'), d('하나', 'extra'), d('둘', 'extra')],
      [d('셋', 'extra'), d('넷', 'extra')],
      [d('둘째'), d('(에이)', 'extra'), d('줄', 'mark')],
    ], () => '#C', id);
    expect(r.lyrics).toBe('첫 줄\n둘째 줄');
    expect(r.layer.marks.map((m) => [m.line, m.word])).toEqual([[0, 1], [1, 1]]);
    expect(r.layer.extras.map((x) => [x.line, x.word, x.position, x.text])).toEqual([
      [0, 0, 'above', '준비!'], [0, 0, 'before', '야!'], [0, 1, 'after', '하나 둘'], [0, 0, 'below', '셋 넷'], [1, 0, 'after', '에이'],
    ]);
  });
});

it('웹 검색 주소와 묶음 색', () => {
  const x = new URL(searchUrl('image', '가수 A', '곡 & 1'));
  expect(x.searchParams.get('query')).toBe('가수 A 곡 & 1 응원법');
  expect(x.searchParams.get('where')).toBe('image');
  expect(new URL(searchUrl('lyrics', '', '곡')).searchParams.get('query')).toBe('곡 가사');
  expect(new Set(groupColors(DEFAULT_CHEER_COLOR)).size).toBe(4);
});
