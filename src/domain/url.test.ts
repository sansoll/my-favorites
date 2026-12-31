import { describe, expect, it } from 'vitest';
import { linkFromInput } from './url';

describe('적은 글에서 링크 주소 찾기', () => {
  it('앞이 빠진 주소와 공유 문구에서 주소를 찾음', () => {
    expect(linkFromInput('youtu.be/abc?si=1')).toBe('https://youtu.be/abc?si=1');
    expect(linkFromInput(' https://youtu.be/abc ')).toBe('https://youtu.be/abc');
    expect(linkFromInput('응원법 영상 https://youtu.be/abc')).toBe('https://youtu.be/abc');
  });
  it('위험하거나 주소가 아닌 글은 받지 않음', () => {
    for (const bad of ['', '그냥 글', '영상', 'javascript:alert(1)', 'data:text/html,<b>', 'file:///etc/passwd', 'vbscript:x']) expect(linkFromInput(bad)).toBeNull();
  });
});
