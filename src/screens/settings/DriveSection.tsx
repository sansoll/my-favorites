import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { getDb } from '../../data/db';
import { importData, type BackupFile } from '../../data/backup';
import { backupToDrive, connectDrive, disconnectDrive, driveState, fetchDriveBackup, markSynced, setAutoBackup, DRIVE_OFF } from '../../data/driveSync';
import { DriveError, driveApi, preloadDrive, type RemoteBackup } from '../../services/drive';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Switch } from '../../components/Switch';
import { useToast } from '../../components/Toast';
import u from '../../components/ui.module.css';
import s from './Settings.module.css';

export function formatWhen(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const message = (e: unknown) => (e instanceof DriveError ? e.message : e instanceof Error && e.message ? e.message : '구글 드라이브와 연결하지 못했어요.');

/** 설정 › 데이터 안의 구글 드라이브 백업 줄들 */
export function DriveSection() {
  const toast = useToast();
  const st = useLiveQuery(() => driveState(getDb()), []) ?? DRIVE_OFF;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [found, setFound] = useState<RemoteBackup | null>(null);
  const [pending, setPending] = useState<BackupFile | null>(null);
  const [disc, setDisc] = useState(false);
  const available = driveApi().available();
  useEffect(() => { if (available) preloadDrive(); }, [available]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    try { await fn(); } catch (e) {
      if (!(e instanceof DriveError && e.code === 'cancelled')) setErr(message(e));
    } finally { setBusy(false); }
  };

  const connect = () => run(async () => {
    const remote = await connectDrive(getDb());
    if (remote) { setFound(remote); return; }
    await backupToDrive(getDb());
    toast('연결했어요. 구글 드라이브에 백업했어요');
  });
  const backupNow = () => run(async () => {
    await backupToDrive(getDb());
    toast('구글 드라이브에 백업했어요');
  });
  const loadFromDrive = () => run(async () => {
    const b = await fetchDriveBackup(getDb());
    if (!b) { setErr('구글 드라이브에 백업이 없어요.'); return; }
    setPending(b);
  });
  const apply = async (b: BackupFile) => {
    await importData(getDb(), b);
    await markSynced(getDb());
    toast(`불러왔어요. 기록 ${b.data.records.length}건`);
  };
  const doImport = (b: BackupFile) => run(() => apply(b));
  const restoreFound = () => run(async () => {
    const b = await fetchDriveBackup(getDb());
    if (b) await apply(b); else setErr('구글 드라이브에 백업이 없어요.');
  });

  if (!available) {
    return (
      <div className={`${s.row} ${s.off}`} aria-disabled="true">
        <span>구글 드라이브 자동 백업</span><span className={s.meta}>준비 중</span>
      </div>
    );
  }

  return (
    <>
      {!st.connected ? (
        <button type="button" className={s.row} disabled={busy} onClick={() => void connect()}>
          <span>구글 드라이브 자동 백업<span className={s.sub}>연결하면 하루 한 번 드라이브에 백업해요</span></span>
          <span className={`${s.meta} ${s.oneLine}`}>{busy ? '연결 중…' : '연결 ›'}</span>
        </button>
      ) : (
        <>
          <button type="button" className={s.row} disabled={busy} onClick={() => void backupNow()}>
            <span>구글 드라이브에 지금 백업</span>
            <span className={s.meta}>{busy ? '하는 중…' : st.lastBackupAt ? `마지막 ${formatWhen(st.lastBackupAt)}` : '아직 안 함'} ›</span>
          </button>
          <div className={s.row}>
            <span>구글 드라이브 자동 백업<span className={s.sub}>하루 한 번, 앱을 쓰는 동안</span></span>
            <Switch checked={st.auto} onChange={(on) => void setAutoBackup(getDb(), on)} label="구글 드라이브 자동 백업" />
          </div>
          <button type="button" className={s.row} disabled={busy} onClick={() => void loadFromDrive()}>
            <span>구글 드라이브에서 불러오기</span><span className={s.meta}>›</span>
          </button>
          <button type="button" className={s.row} disabled={busy} onClick={() => setDisc(true)}>
            <span>구글 드라이브 연결 끊기</span><span className={s.meta}>›</span>
          </button>
        </>
      )}
      {err && <p className={u.error} role="alert">{err}</p>}

      <ConfirmDialog
        open={found !== null}
        title="구글 드라이브에 백업이 있어요"
        body={found ? `${formatWhen(Date.parse(found.modifiedTime))}에 백업한 데이터예요. 이 폰으로 불러올까요? 이 폰에 있던 데이터는 백업 내용으로 바뀌어요.` : ''}
        confirmLabel="불러오기"
        cancelLabel="나중에"
        danger={false}
        onConfirm={() => { setFound(null); void restoreFound(); }}
        onCancel={() => {
          setFound(null);
          // 새 폰의 빈 데이터로 드라이브 백업을 덮어쓰지 않게 자동 백업은 꺼 둡니다.
          void setAutoBackup(getDb(), false);
          toast('드라이브 백업은 그대로 두었어요. 자동 백업은 꺼 두었어요');
        }}
      />
      <ConfirmDialog
        open={pending !== null}
        title="지금 데이터를 덮어쓸까요?"
        body={`지금 폰에 있는 기록은 모두 바뀌어요. 드라이브 백업의 기록 ${pending?.data.records.length ?? 0}건을 불러와요.`}
        confirmLabel="덮어쓰기"
        onConfirm={() => { const b = pending!; setPending(null); void doImport(b); }}
        onCancel={() => setPending(null)}
      />
      <ConfirmDialog
        open={disc}
        title="구글 드라이브 연결을 끊을까요?"
        body="자동 백업이 멈춰요. 드라이브에 있는 백업 파일은 지우지 않아요."
        confirmLabel="연결 끊기"
        onConfirm={() => { setDisc(false); void run(async () => { await disconnectDrive(getDb()); toast('연결을 끊었어요'); }); }}
        onCancel={() => setDisc(false)}
      />
    </>
  );
}
