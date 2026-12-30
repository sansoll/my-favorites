import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState, type ChangeEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getDb } from '../../data/db';
import { listPresets } from '../../data/repo/presets';
import { listRecurrings } from '../../data/repo/recurring';
import { BackupError, exportFileName, exportText, filesSize, importData, lastExportAt, readBackupFile, wipeAll, type BackupFile } from '../../data/backup';
import { canShareFiles, saveTextFile, shareFile } from '../../services/file';
import { Switch } from '../../components/Switch';
import { DriveSection } from './DriveSection';
import { copyText, deviceInfo, FEEDBACK_KINDS, kindOf, lastScreenPath, reportBody, reportTitle, screenName, sendReport, type BugReport, type FeedbackKind, MAX_WHAT } from '../../services/bugReport';
import { activeTheme } from '../../data/repo/theme';
import { getSetting, setSetting } from '../../data/settings';
import { CHEER_COLOR_KEY, CHEER_COLORS, DEFAULT_CHEER_COLOR } from '../../domain/cheer';
import { Screen } from '../../components/Screen';
import { Sheet } from '../../components/Sheet';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useToast } from '../../components/Toast';
import u from '../../components/ui.module.css';
import s from './Settings.module.css';

/** 개인정보 처리방침 페이지(public/privacy.html). 스토어에 내는 주소와 같습니다. */
export const PRIVACY_URL = `${import.meta.env.BASE_URL}privacy.html`;

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))}KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

function formatDateTime(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** 설정(U7-5). 테마(M9)와 튜토리얼(M10)은 각 단계에서 더합니다. */
export function SettingsScreen() {
  const toast = useToast();
  const navigate = useNavigate();
  const presets = useLiveQuery(() => listPresets(getDb()), []) ?? [];
  const recurrings = useLiveQuery(() => listRecurrings(getDb()), []) ?? [];
  const lastExport = useLiveQuery(() => lastExportAt(getDb()), []);
  const themeName = useLiveQuery(async () => (await activeTheme(getDb())).name, []) ?? '';
  const cheerColor = useLiveQuery(() => getSetting<string>(getDb(), CHEER_COLOR_KEY, DEFAULT_CHEER_COLOR), []) ?? DEFAULT_CHEER_COLOR;
  const fileRef = useRef<HTMLInputElement>(null);
  const files = useLiveQuery(() => filesSize(getDb()), []);
  const [withFiles, setWithFiles] = useState(true);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<'export' | 'move' | 'info' | 'bug' | 'privacy' | null>(null);
  // 처리방침을 닫으면 돌아갈 창(앱 정보 또는 의견 보내기)
  const [privacyFrom, setPrivacyFrom] = useState<'info' | 'bug'>('info');
  const [pending, setPending] = useState<BackupFile | null>(null);
  const [importErr, setImportErr] = useState<string | null>(null);
  const [wipe, setWipe] = useState(false);
  const [bugKind, setBugKind] = useState<FeedbackKind>('bug');
  const [bugWhat, setBugWhat] = useState('');
  const [bugScreen, setBugScreen] = useState('');
  const [bugState, setBugState] = useState<'idle' | 'sending' | 'failed'>('idle');

  const openBug = () => {
    setBugScreen(screenName(lastScreenPath()));
    setBugState('idle');
    setSheet('bug');
  };
  const bugReport = (): BugReport => ({ kind: bugKind, what: bugWhat, screen: bugScreen, info: deviceInfo() });
  const sendBug = async () => {
    setBugState('sending');
    if ((await sendReport(bugReport())) === 'sent') {
      setSheet(null);
      setBugWhat('');
      setBugState('idle');
      toast('보냈어요. 알려 주셔서 고마워요');
    } else {
      setBugState('failed');
    }
  };
  const copyBug = async () => {
    const r = bugReport();
    const ok = await copyText(`${reportTitle(r)}\n\n${reportBody(r)}`);
    toast(ok ? '복사했어요. 개발자에게 메시지로 보내 주세요' : '복사하지 못했어요');
  };

  const makeBackup = async () => {
    const now = new Date();
    const text = await exportText(getDb(), now, { withFiles: withFiles && (files?.count ?? 0) > 0 });
    return { name: exportFileName(now), text };
  };
  const doSave = async () => {
    setBusy(true);
    try {
      const { name, text } = await makeBackup();
      saveTextFile(name, text);
      setSheet(null);
      toast('저장했어요. 다운로드 폴더를 확인해 주세요');
    } finally { setBusy(false); }
  };
  const doShare = async () => {
    setBusy(true);
    try {
      const { name, text } = await makeBackup();
      const r = await shareFile(name, text);
      if (r === 'cancelled') return;
      if (r === 'unsupported') {
        saveTextFile(name, text);
        toast('보내기를 쓸 수 없어 다운로드 폴더에 저장했어요');
      } else toast('백업 파일을 보냈어요');
      setSheet(null);
    } finally { setBusy(false); }
  };

  const pickFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setPending(await readBackupFile(file));
      setImportErr(null);
    } catch (err) {
      setImportErr(err instanceof BackupError ? err.message : '파일을 읽을 수 없어요.');
    }
  };

  const doImport = async () => {
    if (!pending) return;
    const backup = pending;
    setPending(null);
    try {
      await importData(getDb(), backup);
      toast(`불러왔어요. 기록 ${backup.data.records.length}건`);
    } catch {
      setImportErr('불러오지 못했어요. 지금 데이터는 그대로예요.');
    }
  };

  const doWipe = async () => {
    setWipe(false);
    await wipeAll(getDb());
    toast('모든 데이터를 지웠어요');
    navigate('/');
  };

  return (
    <div className={s.page}>
    <Screen title="설정">
      <section className={s.group}>
        <h2 className={s.groupTitle}>목록과 꾸미기</h2>
        <Link to="/settings/presets" className={s.row}><span>프리셋</span><span className={s.meta}>{presets.length ? presets.map((p) => p.name).join(' · ') : '없음'} ›</span></Link>
        <Link to="/settings/theme" className={s.row}><span>테마와 꾸미기</span><span className={s.meta}>{themeName} ›</span></Link>
        <Link to="/settings/recurring" className={s.row}><span>정기 결제</span><span className={s.meta}>{recurrings.length ? `${recurrings.filter((x) => x.enabled).length}개 켜짐` : '없음'} ›</span></Link>
        <Link to="/tutorial" className={s.row}><span>튜토리얼 다시 보기</span><span className={s.meta}>›</span></Link>
      </section>

      <section className={s.group}>
        <h2 className={s.groupTitle}>응원법</h2>
        <div className={s.row}>
          <span>칠하는 색</span>
          <span className={s.swatches} role="radiogroup" aria-label="응원법 칠하는 색">
            {CHEER_COLORS.map((c) => (
              <button key={c.key} type="button" role="radio" aria-checked={cheerColor === c.color} aria-label={c.name} className={`${s.swatch} ${cheerColor === c.color ? s.swatchOn : ''}`} style={{ background: c.color }} onClick={() => void setSetting(getDb(), CHEER_COLOR_KEY, c.color)} />
            ))}
          </span>
        </div>
      </section>

      <section className={s.group}>
        <h2 className={s.groupTitle}>데이터</h2>
        <button type="button" className={s.row} onClick={() => setSheet('move')}>
          <span>폰 바꿀 때 데이터 옮기기</span><span className={s.meta}>방법 보기 ›</span>
        </button>
        <button type="button" className={s.row} onClick={() => setSheet('export')}>
          <span>백업 내보내기</span><span className={s.meta}>{lastExport ? `마지막 ${formatDateTime(lastExport)}` : '아직 안 함'} ›</span>
        </button>
        <button type="button" className={s.row} onClick={() => fileRef.current?.click()}>
          <span>백업 불러오기</span><span className={s.meta}>파일 고르기 ›</span>
        </button>
        {/* 드라이브·카톡에서 받은 파일은 형식이 제각각이라 고르는 창에서 거르지 않고, 내용으로 검사합니다. */}
        <input ref={fileRef} type="file" className={s.hidden} aria-label="불러올 파일" tabIndex={-1} onChange={(e) => void pickFile(e)} />
        {importErr && <p className={u.error} role="alert">{importErr}</p>}
        <button type="button" className={`${s.row} ${s.danger}`} onClick={() => setWipe(true)}>
          <span>모든 데이터 지우기</span><span className={s.meta}>›</span>
        </button>
      </section>

      <section className={s.group}>
        <h2 className={s.groupTitle}>구글 드라이브</h2>
        <DriveSection />
      </section>

      <section className={s.group}>
        <h2 className={s.groupTitle}>정보</h2>
        <button type="button" className={s.row} onClick={openBug}>
          <span>의견 보내기</span><span className={s.meta}>오류 · 제안 ›</span>
        </button>
        <button type="button" className={s.row} onClick={() => setSheet('info')}>
          <span>앱 정보</span><span className={s.meta}>{__APP_VERSION__} ›</span>
        </button>
      </section>

      <Sheet open={sheet === 'export'} onClose={() => setSheet(null)} title="백업 내보내기">
        <p className={s.text}>기록, 목록, 정기 결제, 체크 달력, 장소, 응원법, 테마, 설정을 백업 파일 하나로 만들어요.</p>
        {(files?.count ?? 0) > 0 && (
          <div className={s.row}>
            <span>사진·글꼴도 넣기<span className={s.sub}>{files!.count}개, 약 {formatSize(files!.bytes)}</span></span>
            <Switch checked={withFiles} onChange={setWithFiles} label="사진·글꼴도 넣기" />
          </div>
        )}
        <div className={s.bugActions}>
          {canShareFiles() && <button type="button" className={u.primary} disabled={busy} onClick={() => void doShare()}>보내기 (카카오톡·드라이브 등)</button>}
          <button type="button" className={canShareFiles() ? u.ghost : u.primary} disabled={busy} onClick={() => void doSave()}>이 폰에 저장</button>
        </div>
        <p className={s.small}>폰을 바꾸거나 잃어버려도 되찾을 수 있게, 카카오톡 나와의 채팅이나 구글 드라이브처럼 폰 밖으로 보내 두세요. 새 폰에서는 설정 › 백업 불러오기로 이 파일을 고르면 돼요.</p>
      </Sheet>

      <Sheet open={sheet === 'move'} onClose={() => setSheet(null)} title="폰 바꿀 때 데이터 옮기기">
        <p className={s.text}>데이터는 이 폰에만 있어서, 구글 드라이브나 백업 파일로 옮겨요.</p>
        <h3 className={s.stepTitle}>구글 드라이브로 (쉬움)</h3>
        <ol className={s.steps}>
          <li><b>지금 폰</b>에서 설정 › 구글 드라이브 자동 백업을 연결해요. 연결하면 바로 백업되고, 그 뒤로 하루 한 번 백업돼요.</li>
          <li><b>새 폰</b>에서 앱을 설치하고 같은 구글 계정으로 연결하면 "드라이브에 백업이 있어요"가 떠요. 불러오기를 누르면 끝이에요.</li>
        </ol>
        <h3 className={s.stepTitle}>백업 파일로</h3>
        <ol className={s.steps}>
          <li><b>지금 폰</b>에서 설정 › 백업 내보내기 › 보내기를 눌러 카카오톡 나와의 채팅이나 구글 드라이브로 보내요. 사진·글꼴도 넣기를 켜 두면 사진도 같이 가요.</li>
          <li><b>새 폰</b>에 앱을 설치하고, 카카오톡이나 드라이브에서 그 파일을 내려받아요.</li>
          <li>새 폰 앱에서 설정 › 백업 불러오기를 누르고 받은 파일을 고르면 끝이에요.</li>
        </ol>
        <p className={s.small}>불러오면 새 폰에 있던 데이터는 백업 내용으로 바뀌어요. 파일 이름은 my-favorites-날짜로 시작해요(.json 또는 .txt).</p>
        <p className={s.small}>같은 폰에서 크롬으로 쓰던 앱과 Play 스토어 앱은 보통 데이터를 같이 써요. 스토어 앱이 비어 보이면 같은 방법으로 옮겨 주세요.</p>
        <button type="button" className={u.primary} onClick={() => setSheet('export')}>지금 백업 내보내기</button>
      </Sheet>

      <Sheet open={sheet === 'info'} onClose={() => setSheet(null)} title="앱 정보">
        <dl className={s.info}>
          <dt>이름</dt><dd>내가 좋아하는 것들</dd>
          <dt>버전</dt><dd>{__APP_VERSION__}{__PREVIEW__ ? ' (미리보기)' : ''}</dd>
        </dl>
        <p className={s.small}>데이터는 이 폰 안에 저장돼요. 구글 드라이브 백업을 연결하면 내 구글 드라이브의 앱 전용 숨김 폴더에도 백업돼요. 개발자 서버는 없어요.</p>
        <p className={s.small}>장소를 찾을 때만 검색어가 카카오(국내)나 OpenStreetMap(해외)으로 보내져요. 의견을 보내면 적은 내용과 기기 정보가 개발자만 볼 수 있는 비공개 저장소로 가요.</p>
        <p className={s.small}>장소 검색: 카카오 / © OpenStreetMap 기여자</p>
        <button type="button" className={s.row} onClick={() => { setPrivacyFrom('info'); setSheet('privacy'); }}><span>개인정보 처리방침</span><span className={s.meta}>›</span></button>
      </Sheet>

      {/* 새 창으로 열면 안드로이드 앱(TWA)이 처음부터 다시 열려 꺼진 것처럼 보여서, 앱 안에서 보여 줍니다. */}
      <Sheet open={sheet === 'privacy'} onClose={() => setSheet(privacyFrom)} title="개인정보 처리방침">
        <iframe className={s.policyFrame} src={PRIVACY_URL} title="개인정보 처리방침 내용" />
      </Sheet>

      <Sheet open={sheet === 'bug'} onClose={() => setSheet(null)} title="의견 보내기">
        <p className={s.text}>불편한 점, 안 되는 것, 있으면 좋겠는 기능 무엇이든 알려 주세요.</p>
        <div className={u.chips} role="radiogroup" aria-label="종류">
          {FEEDBACK_KINDS.map((k) => (
            <button key={k.key} type="button" role="radio" aria-checked={bugKind === k.key} className={`${u.chip} ${bugKind === k.key ? u.chipOn : ''}`} onClick={() => setBugKind(k.key)}>{k.name}</button>
          ))}
        </div>
        <label className={u.field}>
          <span className={u.label}>{kindOf(bugKind).ask}</span>
          <textarea className={s.textarea} rows={5} maxLength={MAX_WHAT} value={bugWhat} onChange={(e) => setBugWhat(e.target.value)} placeholder={kindOf(bugKind).hint} />
        </label>
        {bugKind === 'bug' && (
          <label className={u.field}>
            <span className={u.label}>어느 화면에서</span>
            <input className={u.input} value={bugScreen} onChange={(e) => setBugScreen(e.target.value)} />
          </label>
        )}
        <p className={s.small}>앱 버전, 폰·브라우저 종류, 화면 크기가 함께 적혀요. 기록한 내용은 보내지 않아요. 이름·연락처 같은 개인정보는 적지 마세요.</p>
        <p className={s.small}>보낸 내용은 개발자만 볼 수 있는 곳에 저장돼요. <button type="button" className={s.linkButton} onClick={() => { setPrivacyFrom('bug'); setSheet('privacy'); }}>개인정보 처리방침</button></p>
        {bugState === 'failed' && <p className={u.error} role="alert">보내지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요. 계속 안 되면 내용을 복사해 개발자에게 보내 주세요.</p>}
        <div className={s.bugActions}>
          <button type="button" className={u.primary} disabled={!bugWhat.trim() || bugState === 'sending'} onClick={() => void sendBug()}>{bugState === 'sending' ? '보내는 중…' : '보내기'}</button>
          <button type="button" className={u.ghost} disabled={!bugWhat.trim()} onClick={() => void copyBug()}>내용 복사하기</button>
        </div>
      </Sheet>

      <ConfirmDialog
        open={pending !== null}
        title="지금 데이터를 덮어쓸까요?"
        body={`지금 폰에 있는 기록은 모두 바뀌어요. 파일의 기록 ${pending?.data.records.length ?? 0}건을 불러와요.`}
        confirmLabel="덮어쓰기"
        onConfirm={() => void doImport()}
        onCancel={() => setPending(null)}
      />
      <ConfirmDialog
        open={wipe}
        title="모든 데이터를 지울까요?"
        body="기록, 목록, 체크 달력, 응원법, 테마가 모두 지워지고 처음 상태가 돼요. 백업 파일이 없으면 되돌릴 수 없어요."
        confirmLabel="모두 지우기"
        onConfirm={() => void doWipe()}
        onCancel={() => setWipe(false)}
      />
    </Screen>
    </div>
  );
}
