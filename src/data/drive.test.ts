import { exportText, importData, parseBackup } from './backup';
import { addTarget, ensureInitialData, listCategories, listTargets } from './repo/lists';
import { saveRecord } from './repo/records';
import { AUTO_EVERY_MS, autoBackupIfDue, backupDue, backupToDrive, connectDrive, disconnectDrive, driveState, fetchDriveBackup, forgetToken, hasToken, markSynced, setAutoBackup } from './driveSync';
import { DriveError, setDriveApi, type DriveApi, type RemoteBackup } from '../services/drive';
import { freshDb } from '../test/db';
import type { FavoritesDB } from './db';

/** 메모리에 파일 하나를 두는 가짜 드라이브 */
function fakeDrive() {
  const s = { file: null as (RemoteBackup & { text: string }) | null, auths: [] as string[], revoked: [] as string[], uploads: 0, expireNext: false, deny: false };
  const api: DriveApi = {
    available: () => true,
    async authorize(mode) {
      if (s.deny) throw new DriveError('닫음', 'cancelled');
      s.auths.push(mode);
      return { token: `t${s.auths.length}`, expiresIn: 3600 };
    },
    async find() { return s.file ? { id: s.file.id, modifiedTime: s.file.modifiedTime, size: s.file.size } : null; },
    async upload(_token, text, id) {
      if (s.expireNext) { s.expireNext = false; throw new DriveError('만료', 'auth'); }
      if (id && s.file?.id !== id) throw new DriveError('없음', 'other');
      s.uploads++;
      s.file = { id: id ?? 'f1', modifiedTime: '2026-12-01T03:00:00Z', size: text.length, text };
      return { id: s.file.id, modifiedTime: s.file.modifiedTime, size: s.file.size };
    },
    async download(_t, id) { if (s.file?.id !== id) throw new DriveError('없음'); return s.file.text; },
    async revoke(t) { s.revoked.push(t); },
  };
  return { s, api };
}

let db: FavoritesDB;
let drive: ReturnType<typeof fakeDrive>;
beforeEach(async () => {
  db = freshDb();
  await ensureInitialData(db);
  drive = fakeDrive();
  setDriveApi(drive.api);
  forgetToken();
});
afterEach(() => setDriveApi(null));

async function seed(name = '가수 A') {
  const a = await addTarget(db, name);
  const c = (await listCategories(db, a.id))[0];
  await saveRecord(db, { targetId: a.id, categoryId: c.id, paid: 5000, memo: '' });
}

describe('구글 드라이브 백업', () => {
  it('처음 연결: 드라이브가 비어 있으면 null → 백업하면 파일 생성, 다음엔 같은 파일을 덮어씀', async () => {
    await seed();
    expect(await connectDrive(db)).toBeNull();
    expect(drive.s.auths).toEqual(['consent']);
    await backupToDrive(db, 'quiet', new Date(2026, 11, 1, 9));
    expect(drive.s.auths).toEqual(['consent']); // 토큰을 다시 받지 않음
    const st = await driveState(db);
    expect(st).toMatchObject({ connected: true, auto: true, fileId: 'f1', lastBackupAt: new Date(2026, 11, 1, 9).getTime() });
    expect(JSON.parse(drive.s.file!.text).data.records).toHaveLength(1);
    expect(JSON.parse(drive.s.file!.text)).toHaveProperty('files');
    await backupToDrive(db);
    expect(drive.s.uploads).toBe(2);
    expect(drive.s.file!.id).toBe('f1');
  });

  it('새 폰: 연결하면 드라이브 백업을 찾고, 불러오면 데이터가 그대로, 이 폰의 드라이브 연결 정보는 유지', async () => {
    await seed('가수 B');
    await connectDrive(db);
    await backupToDrive(db);
    // 새 폰
    db = freshDb();
    await ensureInitialData(db);
    forgetToken();
    const found = await connectDrive(db);
    expect(found?.id).toBe('f1');
    const b = await fetchDriveBackup(db);
    await importData(db, b!);
    await markSynced(db, 123);
    expect((await listTargets(db)).map((t) => t.name)).toContain('가수 B');
    expect(await driveState(db)).toMatchObject({ connected: true, fileId: 'f1', lastBackupAt: 123 });
  });

  it('드라이브 연결 정보는 백업 파일에 들어가지 않고, 파일을 불러와도 이 폰 연결은 그대로', async () => {
    await connectDrive(db);
    await backupToDrive(db);
    const text = await exportText(db);
    expect(JSON.parse(text).data.settings.find((r: { key: string }) => r.key === 'drive')).toBeUndefined();
    await disconnectDrive(db);
    await importData(db, parseBackup(drive.s.file!.text));
    expect((await driveState(db)).connected).toBe(false);
  });

  it('토큰이 만료돼 거부되면 한 번 다시 받아 성공', async () => {
    await connectDrive(db);
    drive.s.expireNext = true;
    await backupToDrive(db);
    expect(drive.s.auths).toEqual(['consent', 'quiet']);
    expect(drive.s.uploads).toBe(1);
  });

  it('드라이브에서 파일이 지워졌으면 새로 만듦', async () => {
    await connectDrive(db);
    await backupToDrive(db);
    drive.s.file = null;
    await backupToDrive(db);
    expect(drive.s.file).not.toBeNull();
  });

  it('자동 백업: 하루가 지났고 토큰이 있을 때만, 로그인 창 없이', async () => {
    const t0 = new Date(2026, 11, 1, 9);
    expect(await autoBackupIfDue(db, t0)).toBe(false); // 연결 전
    await connectDrive(db);
    await backupToDrive(db, 'quiet', t0);
    expect(await autoBackupIfDue(db, new Date(t0.getTime() + 60_000))).toBe(false); // 아직 하루 안 됨
    expect(backupDue(await driveState(db), t0.getTime() + AUTO_EVERY_MS)).toBe(true);
    forgetToken();
    expect(hasToken()).toBe(false);
    expect(await autoBackupIfDue(db, new Date(t0.getTime() + AUTO_EVERY_MS))).toBe(false); // 토큰 없으면 안 함(창을 띄우지 않음)
    expect(drive.s.auths).toEqual(['consent']);
    await backupToDrive(db, 'quiet', t0); // 버튼으로 다시 로그인
    const later = new Date(Date.now() + 1000);
    await db.settings.put({ key: 'drive', value: { ...(await driveState(db)), lastBackupAt: later.getTime() - AUTO_EVERY_MS } });
    expect(await autoBackupIfDue(db, later)).toBe(true);
    await setAutoBackup(db, false);
    expect(backupDue(await driveState(db), later.getTime() + AUTO_EVERY_MS)).toBe(false);
  });

  it('로그인 창을 닫으면 cancelled, 연결 끊기는 토큰을 돌려주고 연결 정보만 지움', async () => {
    drive.s.deny = true;
    await expect(connectDrive(db)).rejects.toMatchObject({ code: 'cancelled' });
    expect((await driveState(db)).connected).toBe(false);
    drive.s.deny = false;
    await connectDrive(db);
    await backupToDrive(db);
    await disconnectDrive(db);
    expect(drive.s.revoked).toEqual(['t1']);
    expect(await driveState(db)).toMatchObject({ connected: false, lastBackupAt: null });
    expect(drive.s.file).not.toBeNull();
  });
});
