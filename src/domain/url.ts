/**
 * 링크는 `http`·`https` 주소만 저장하고 엽니다(DESIGN 10장, U7-4).
 * 앞뒤 공백을 빼고, 다른 형식(`javascript:`, `data:` 등)이면 null.
 */
export function safeUrl(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  let u: URL;
  try { u = new URL(text); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  return u.href;
}

/**
 * 사람이 적거나 붙여넣은 글에서 링크 주소를 찾습니다.
 * `youtu.be/abc`처럼 앞이 빠진 주소는 https로 보고, 공유하기로 복사한 "제목 https://…"에서는 주소만 씁니다.
 */
export function linkFromInput(raw: string): string | null {
  const text = raw.trim();
  const direct = safeUrl(text);
  if (direct) return direct;
  const inside = /(?:^|\s)(https?:\/\/\S+)/i.exec(text);
  if (inside) return safeUrl(inside[1]);
  return /^[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+(:\d+)?([/?#]\S*)?$/u.test(text) ? safeUrl(`https://${text}`) : null;
}
