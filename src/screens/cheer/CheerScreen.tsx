import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getDb, newId } from '../../data/db';
import { listTargets } from '../../data/repo/lists';
import { addSong, listSongs, openCounts, type SongInput } from '../../data/repo/songs';
import { getSetting } from '../../data/settings';
import { CHEER_COLOR_KEY, DEFAULT_CHEER_COLOR, groupColors, matchTitle, searchUrl } from '../../domain/cheer';
import { buildSong, draftFrom } from '../../domain/cheerImage';
import { scanCheerImages, ScanError, type ScanProgress } from '../../services/ocr';
import { Screen } from '../../components/Screen';
import { Sheet } from '../../components/Sheet';
import { useToast } from '../../components/Toast';
import u from '../../components/ui.module.css';
import { ScanReview, type ScanDraft } from './ScanReview';
import s from './Cheer.module.css';

/** 곡 목록(STORYBOARD 7-1, U8-5): 대상별로 모아 보고 제목으로 검색합니다. */
export function CheerScreen() {
  const toast = useToast();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const data = useLiveQuery(async () => {
    const db = getDb();
    const [targets, songs, counts] = await Promise.all([listTargets(db), listSongs(db), openCounts(db)]);
    return { targets, songs, counts };
  }, []);
  if (!data) return null;
  const shown = data.songs.filter((x) => !q.trim() || matchTitle(x.title, q));
  const groups = data.targets.map((t) => ({ t, songs: shown.filter((x) => x.targetId === t.id) })).filter((g) => g.songs.length);

  return (
    <Screen title="응원법" actions={<button type="button" className={s.addBtn} onClick={() => setAdding(true)}>+ 곡 추가</button>}>
      {data.songs.length > 0 && (
        <input className={s.search} type="search" aria-label="곡 제목 검색" placeholder="곡 제목 검색" value={q} onChange={(e) => setQ(e.target.value)} />
      )}
      {data.songs.length === 0 ? (
        <p className={u.hint}>아직 곡이 없어요. 「+ 곡 추가」로 응원법 이미지를 고르거나 가사를 붙여넣어 보세요.</p>
      ) : groups.length === 0 ? (
        <p className={u.hint}>찾는 곡이 없어요.</p>
      ) : (
        groups.map(({ t, songs }) => (
          <section key={t.id} className={s.group} aria-label={`${t.name} 곡`}>
            <h2 className={s.groupTitle}><span className={s.dot} style={{ background: t.color }} aria-hidden="true" />{t.name}</h2>
            {songs.map((x) => (
              <Link key={x.id} to={`/cheer/${x.id}`} className={s.songRow}>
                <span className={s.songTitle}>{x.title}</span>
                <span className={s.views}>펼침 {data.counts.get(x.id) ?? 0}번 ›</span>
              </Link>
            ))}
          </section>
        ))
      )}
      <NewSongSheet
        open={adding}
        targets={data.targets}
        onClose={() => setAdding(false)}
        onSave={async (input) => {
          const song = await addSong(getDb(), input);
          setAdding(false);
          toast(input.layer ? '이미지에서 읽은 응원법으로 곡을 추가했어요' : '곡을 추가했어요. 함께 부를 단어를 눌러 색칠해 보세요');
          navigate(`/cheer/${song.id}?edit=1`);
        }}
      />
    </Screen>
  );
}

function NewSongSheet({ open, targets, onClose, onSave }: {
  open: boolean;
  targets: { id: string; name: string; isEtc: boolean }[];
  onClose: () => void;
  onSave: (input: SongInput) => Promise<void>;
}) {
  const real = targets.filter((t) => !t.isEtc);
  const list = real.length ? real : targets;
  const [targetId, setTargetId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [lyrics, setLyrics] = useState('');
  const [draft, setDraft] = useState<ScanDraft | null>(null);
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = useRef<AbortController | null>(null);
  const color = useLiveQuery(() => getSetting<string>(getDb(), CHEER_COLOR_KEY, DEFAULT_CHEER_COLOR), []) ?? DEFAULT_CHEER_COLOR;
  const colors = groupColors(color);
  const colorOf = (g: number | null) => colors[(g ?? 0) % colors.length];
  const picked = targetId ?? list[0]?.id ?? null;
  const pickedTarget = list.find((t) => t.id === picked);
  const built = draft ? buildSong(draft.lines, colorOf, newId) : null;
  const ok = !!picked && !progress && title.trim() !== '' && (built ? built.lyrics : lyrics).trim() !== '';

  const dropDraft = () => { draft?.urls.forEach((x) => URL.revokeObjectURL(x)); setDraft(null); };
  const reset = () => { running.current?.abort(); running.current = null; dropDraft(); setProgress(null); setError(null); setTitle(''); setLyrics(''); setTargetId(null); };
  const close = () => { reset(); onClose(); };

  const read = async (files: File[]) => {
    if (!files.length) return;
    const run = new AbortController();
    running.current = run;
    setError(null);
    setProgress({ page: 1, pages: files.length, ready: false });
    try {
      const scan = await scanCheerImages(files, { signal: run.signal, onProgress: (p) => { if (!run.signal.aborted) setProgress(p); } });
      if (run.signal.aborted) return;
      dropDraft();
      setDraft({ lines: draftFrom(scan), groups: scan.groups, urls: files.map((f) => URL.createObjectURL(f)) });
    } catch (e) {
      if (!run.signal.aborted) setError(SCAN_ERRORS[e instanceof ScanError ? e.reason : 'image']);
    } finally {
      if (running.current === run) { running.current = null; setProgress(null); }
    }
  };

  return (
    <Sheet open={open} onClose={close} title="곡 추가" kicker="응원법">
      <div className={s.form}>
        <span className={u.label} id="song-target">대상</span>
        <div className={u.chips} role="radiogroup" aria-labelledby="song-target">
          {list.map((t) => (
            <button key={t.id} type="button" role="radio" aria-checked={picked === t.id} className={`${u.chip} ${picked === t.id ? u.chipOn : ''}`} onClick={() => setTargetId(t.id)}>{t.name}</button>
          ))}
        </div>
        <label className={u.field}>
          <span className={u.label}>제목</span>
          <input className={u.input} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="곡 제목" maxLength={100} />
        </label>
        {title.trim() !== '' && !draft && (
          <div className={s.findRow}>
            {(['image', 'lyrics'] as const).map((k) => (
              <a key={k} className={s.findLink} href={searchUrl(k, pickedTarget && !pickedTarget.isEtc ? pickedTarget.name : '', title)} target="_blank" rel="noopener noreferrer">{k === 'image' ? '응원법 이미지 찾기' : '가사 찾기'} ↗</a>
            ))}
          </div>
        )}
        {draft ? (
          <ScanReview draft={draft} colorOf={colorOf} onChange={(lines) => setDraft({ ...draft, lines })} onDiscard={dropDraft} />
        ) : (
          <>
            {progress ? (
              <div className={s.scanBusy} role="status">
                <span className={s.spinner} aria-hidden="true" />
                {progress.ready
                  ? `글자를 읽고 있어요. 긴 이미지는 조금 걸려요${progress.pages > 1 ? ` (${progress.page}/${progress.pages}장)` : ''}`
                  : '글자 읽기를 준비하고 있어요. 처음 한 번은 조금 걸려요(약 7MB)'}
              </div>
            ) : (
              <label className={s.scanPick}>
                응원법 이미지로 채우기
                <input type="file" accept="image/*" multiple className={s.fileInput} onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; void read(f); }} />
              </label>
            )}
            {error && <p className={u.error} role="alert">{error}</p>}
            <p className={u.hint}>색이 다르거나 하이라이트된 글자를 찾아 응원법으로 표시해요. 이미지는 폰 안에서만 읽어요.</p>
            <label className={u.field}>
              <span className={u.label}>가사 붙여넣기</span>
              <textarea className={s.textarea} rows={6} value={lyrics} onChange={(e) => setLyrics(e.target.value)} placeholder="음원 앱에서 복사한 가사를 붙여넣어요" />
            </label>
          </>
        )}
        <button type="button" className={u.primary} disabled={!ok} onClick={() => { if (ok) void onSave({ targetId: picked!, title, ...(built ?? { lyrics }) }).then(reset); }}>저장하고 응원법 표시하기</button>
      </div>
    </Sheet>
  );
}

const SCAN_ERRORS: Record<ScanError['reason'], string> = {
  image: '이 이미지는 열 수 없어요. 다른 이미지를 골라 주세요.',
  load: '글자 읽기를 준비하지 못했어요. 인터넷에 연결하고 다시 해 주세요.',
  empty: '이미지에서 글자를 찾지 못했어요. 글자가 더 크고 또렷한 이미지를 골라 주세요.',
  aborted: '',
};
