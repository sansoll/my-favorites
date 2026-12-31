import { useState } from 'react';
import { editWord, groupRole, removeLine, setGroupRole, type ColorGroup, type DraftLine, type Role } from '../../domain/cheerImage';
import u from '../../components/ui.module.css';
import s from './Cheer.module.css';

export interface ScanDraft { lines: DraftLine[]; groups: ColorGroup[]; /** 견주어 볼 원래 이미지(저장하지 않음) */ urls: string[] }

const ROLE_LABEL: Record<Role, string> = { plain: '일반 가사', mark: '떼창', extra: '추가 응원' };
const ROLES = Object.keys(ROLE_LABEL) as Role[];

/** 이미지에서 읽은 결과를 저장하기 전에 확인하고 고칩니다(U8-8). */
export function ScanReview({ draft, colorOf, onChange, onDiscard }: {
  draft: ScanDraft;
  colorOf: (group: number | null) => string;
  onChange: (lines: DraftLine[]) => void;
  onDiscard: () => void;
}) {
  const { lines, groups, urls } = draft;
  const [at, setAt] = useState<{ line: number; word: number; text: string; role: Role } | null>(null);
  const [showImage, setShowImage] = useState(true);
  const low = lines.flat().some((w) => w.low);
  const apply = () => { if (at) { onChange(editWord(lines, at.line, at.word, at.text, at.role)); setAt(null); } };

  return (
    <section className={s.scan} aria-label="이미지에서 읽은 응원법">
      <div className={s.scanHead}>
        <button type="button" className={s.pill} aria-expanded={showImage} onClick={() => setShowImage(!showImage)}>{showImage ? '이미지 접기' : '이미지 보기'}</button>
        <button type="button" className={s.pill} onClick={onDiscard}>이미지 빼기</button>
      </div>
      {showImage && <div className={s.scanImages}>{urls.map((x, i) => <img key={x} src={x} alt={`고른 응원법 이미지 ${i + 1}`} />)}</div>}

      {groups.length === 0 ? (
        <p className={u.hint}>색이 다른 글자를 찾지 못해서 가사만 넣었어요. 단어를 눌러 떼창이나 추가 응원으로 바꿀 수 있어요.</p>
      ) : (
        <>
          <span className={u.label}>찾은 색을 무엇으로 넣을까요?</span>
          {groups.map((g, i) => {
            if (!lines.flat().some((w) => w.group === i)) return null;
            const role = groupRole(lines, i);
            return (
              <div key={i} className={s.scanGroup}>
                <span className={s.swatch} style={{ color: g.ink, background: g.bg }} aria-hidden="true">가</span>
                <div className={`${s.seg} ${s.scanSeg}`} role="radiogroup" aria-label={`찾은 색 ${i + 1}`}>
                  {ROLES.map((r) => (
                    <button key={r} type="button" role="radio" aria-checked={role === r} className={`${s.segBtn} ${role === r ? s.segOn : ''}`} onClick={() => { onChange(setGroupRole(lines, i, r)); setAt(null); }}>{ROLE_LABEL[r]}</button>
                  ))}
                </div>
              </div>
            );
          })}
        </>
      )}

      <p className={u.hint}>틀린 글자는 눌러서 고쳐요.{low && ' 물결 밑줄은 흐리게 읽혀서 확인이 필요한 글자예요.'}</p>
      <div className={s.scanLines} aria-label="읽은 가사">
        {lines.map((l, li) => (
          <div key={li}>
            <div className={s.line}>
              {l.map((w, wi) => {
                const on = at?.line === li && at.word === wi;
                return (
                  <button
                    key={wi}
                    type="button"
                    className={`${w.role === 'extra' ? s.extra : s.word} ${w.low ? s.lowConf : ''} ${on ? s.scanOn : ''}`}
                    style={w.role === 'plain' ? undefined : { background: colorOf(w.group), color: '#1B1B1F' }}
                    aria-label={`${w.text}, ${ROLE_LABEL[w.role]}${w.low ? ', 확인 필요' : ''}`}
                    aria-expanded={on}
                    onClick={() => setAt(on ? null : { line: li, word: wi, text: w.text, role: w.role })}
                  >{w.role === 'extra' ? `「${w.text}」` : w.text}</button>
                );
              })}
            </div>
            {at?.line === li && (
              <div className={s.scanEdit} role="group" aria-label="단어 고치기">
                <input className={u.input} aria-label="고칠 단어" value={at.text} maxLength={200} onChange={(e) => setAt({ ...at, text: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) apply(); }} />
                <div className={s.seg} role="radiogroup" aria-label="단어 종류">
                  {ROLES.map((r) => (
                    <button key={r} type="button" role="radio" aria-checked={at.role === r} className={`${s.segBtn} ${at.role === r ? s.segOn : ''}`} onClick={() => setAt({ ...at, role: r })}>{ROLE_LABEL[r]}</button>
                  ))}
                </div>
                <div className={s.scanEditRow}>
                  <button type="button" className={s.pill} onClick={() => { onChange(removeLine(lines, li)); setAt(null); }}>이 줄 빼기</button>
                  <button type="button" className={`${s.pill} ${s.scanApply}`} onClick={apply}>{at.text.trim() ? '적용' : '단어 빼기'}</button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
