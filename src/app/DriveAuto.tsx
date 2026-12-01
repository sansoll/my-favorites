import { useEffect } from 'react';
import { getDb } from '../data/db';
import { autoBackupIfDue, driveState } from '../data/driveSync';
import { preloadDrive } from '../services/drive';

/** 구글 드라이브 자동 백업: 앱을 열 때와 화면을 떠날 때, 하루가 지났고 로그인이 살아 있으면 조용히 백업합니다. */
export function DriveAuto() {
  useEffect(() => {
    void autoBackupIfDue(getDb());
    // 연결돼 있으면 구글 로그인을 미리 불러 둬서 `백업`을 누르자마자 창이 열리게 합니다.
    void driveState(getDb()).then((st) => { if (st.connected) preloadDrive(); });
    const onHide = () => { if (document.visibilityState === 'hidden') void autoBackupIfDue(getDb()); };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, []);
  return null;
}
