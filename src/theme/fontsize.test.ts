import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** README "폰의 시스템 글자 크기를 따릅니다": 글자 크기는 모두 rem/em이라 폰 설정을 따라 커지고 작아집니다. */
function files(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) files(p, out);
    else if (/\.(css|tsx)$/.test(n) && !/\.test\./.test(n)) out.push(p);
  }
  return out;
}

describe('시스템 글자 크기 따르기', () => {
  const all = files(join(process.cwd(), 'src'));

  it('CSS와 화면 코드에 px로 고정한 글자 크기가 없음', () => {
    const bad = all.flatMap((f) => {
      const t = readFileSync(f, 'utf8');
      return [...t.matchAll(/font-size:\s*[\d.]+px|fontSize:\s*['"]?[\d.]+(px)?['"]?\s*[,}]/g)].map((m) => `${f}: ${m[0]}`);
    });
    expect(bad).toEqual([]);
  });

  it('html 기본 글자 크기를 바꾸지 않음', () => {
    const g = readFileSync(join(process.cwd(), 'src/theme/global.css'), 'utf8');
    expect(g).not.toMatch(/html[^{]*\{[^}]*font-size/);
  });
});
