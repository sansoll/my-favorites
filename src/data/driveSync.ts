import { exportData, parseBackup, type BackupFile } from './backup';
import type { FavoritesDB } from './db';
import { getSetting, setSetting } from './settings';
import { DriveError, driveApi, type RemoteBackup } from '../services/drive';

/**
 * 구글 드라이브 자동 백업.
 * - 연결하면 사진·글꼴까지 넣은 백업을 드라이브 앱 전용 폴더에 한 파일로 덮어씁니다.
 * - 자동 백업: 하루가 지났으면 앱을 열 때(토큰이 살아 있으면) 바로, 아니면 기록 화면 알림의 `백업` 한 번으로.
 *   서버가 없어 로그인 토큰(1시간)을 오래 둘 수 없으므로 완전한 백그라운드 백업은 하지 않습니다.
 * - 새 폰: 연결하면 드라이브의 백업을 찾아 불러올지 묻습니다.
 */
export const DRIVE_KEY = 'drive';
export const AUTO_EVERY_MS = 24 * 60 * 60 * 1000;

export interface DriveState {
  connected: boolean;
  auto: boolean;
  lastBackupAt: number | null;
  fileId?: string;
}
export const DRIVE_OFF: DriveState = { connected: false, auto: true, lastBackupAt: null };

export async function driveState(db: FavoritesDB): Promise<DriveState> {
  return { ...DRIVE_OFF, ...(await getSetting<Partial<DriveState>>(db, DRIVE_KEY, {})) };
}
async function patch(db: FavoritesDB, p: Partial<DriveState>): Promise<DriveState> {
  const next = { ...(await driveState(db)), ...p };
  await setSetting(db, DRIVE_KEY, next);
  return next;
}

// 토큰은 메모리에만(앱을 닫으면 사라짐)
let cached: { token: string; until: number } | null = null;
export function hasToken(now = Date.now()): boolean { return cached !== null && cached.until > now; }
export function forgetToken(): void { cached = null; }

async function token(mode: 'consent' | 'quiet' | 'cached'): Promise<string> {
  if (mode !== 'consent' && cached && cached.until > Date.now()) return cached.token;
  if (mode === 'cached') throw new DriveError('로그인이 필요해요.', 'auth');
  const t = await driveApi().authorize(mode);
  cached = { token: t.token, until: Date.now() + (t.expiresIn - 60) * 1000 };
  return t.token;
}

/** 토큰이 만료되면 한 번만 다시 받아 재시도합니다. */
async function withToken<T>(mode: 'consent' | 'quiet' | 'cached', fn: (t: string) => Promise<T>): Promise<T> {
  const t = await token(mode);
  try {
    return await fn(t);
  } catch (e) {
    if (!(e instanceof DriveError) || e.code !== 'auth' || mode === 'cached') throw e;
    cached = null;
    return fn(await token('quiet'));
  }
}

/** 연결: 계정 고르기·동의 → 드라이브에 있는 백업을 돌려줌(없으면 null). 이 폰 데이터는 아직 안 올림. */
export async function connectDrive(db: FavoritesDB): Promise<RemoteBackup | null> {
  const remote = await withToken('consent', (t) => driveApi().find(t));
  await patch(db, { connected: true, fileId: remote?.id });
  return remote;
}

/** 지금 백업. mode가 cached면 로그인 창 없이(자동 백업용), 토큰이 없으면 DriveError(auth). */
export async function backupToDrive(db: FavoritesDB, mode: 'quiet' | 'cached' = 'quiet', now = new Date()): Promise<DriveState> {
  // 로그인 창은 누른 직후에만 열 수 있으므로 토큰부터 받고 나서 백업 파일을 만듭니다.
  await token(mode);
  const text = JSON.stringify(await exportData(db, now, { withFiles: true }));
  const st = await driveState(db);
  const saved = await withToken(mode === 'cached' ? 'cached' : 'quiet', async (t) => {
    try {
      return await driveApi().upload(t, text, st.fileId);
    } catch (e) {
      // 드라이브에서 파일이 지워졌으면 새로 만듭니다.
      if (st.fileId && e instanceof DriveError && e.code === 'other') return driveApi().upload(t, text);
      throw e;
    }
  });
  return patch(db, { connected: true, fileId: saved.id, lastBackupAt: now.getTime() });
}

/** 드라이브의 백업을 받아 검사까지(덮어쓰기는 확인 뒤 importData로). */
export async function fetchDriveBackup(db: FavoritesDB): Promise<BackupFile | null> {
  return withToken('quiet', async (t) => {
    const remote = await driveApi().find(t);
    if (!remote) return null;
    await patch(db, { fileId: remote.id });
    return parseBackup(await driveApi().download(t, remote.id));
  });
}

/** 드라이브에서 불러온 뒤: 지금 내용이 드라이브와 같으니 백업 시각을 지금으로. */
export async function markSynced(db: FavoritesDB, now = Date.now()): Promise<void> { await patch(db, { connected: true, lastBackupAt: now }); }

export async function setAutoBackup(db: FavoritesDB, auto: boolean): Promise<void> { await patch(db, { auto }); }

/** 연결 끊기: 토큰을 돌려주고 이 폰의 연결 정보만 지움(드라이브의 백업 파일은 남음). */
export async function disconnectDrive(db: FavoritesDB): Promise<void> {
  const t = cached?.token;
  cached = null;
  if (t) await driveApi().revoke(t).catch(() => undefined);
  await setSetting(db, DRIVE_KEY, { ...DRIVE_OFF });
}

/** 자동 백업할 때가 됐는지 */
export function backupDue(st: DriveState, now = Date.now()): boolean {
  return st.connected && st.auto && (st.lastBackupAt === null || now - st.lastBackupAt >= AUTO_EVERY_MS);
}

/** 앱을 열 때·화면을 떠날 때: 때가 됐고 토큰이 살아 있으면 조용히 백업. 했으면 true. */
export async function autoBackupIfDue(db: FavoritesDB, now = new Date()): Promise<boolean> {
  if (!driveApi().available() || !hasToken(now.getTime())) return false;
  if (!backupDue(await driveState(db), now.getTime())) return false;
  try {
    await backupToDrive(db, 'cached', now);
    return true;
  } catch {
    return false;
  }
}
