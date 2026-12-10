import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { getDb } from '../../data/db';
import { getAndroidState, markRulesSent } from '../../data/android';
import { autoRules, setCheckAuto } from '../../data/repo/checks';
import type { CheckItem } from '../../data/types';
import { Sheet } from '../../components/Sheet';
import { useToast } from '../../components/Toast';
import { openAccessSettings, sameRules, sendRules, type AndroidState, type SeenApp } from '../../services/android';
import u from '../../components/ui.module.css';
import s from './Check.module.css';

/** 체크 달력 아래 「알림으로 자동 체크」 칸. 안드로이드 앱이면 설정 버튼, 웹이면 안내만. */
export function AutoCheckBox({ item, label, todayCount }: { item: CheckItem; label: string; todayCount: number }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const st = useLiveQuery(() => getAndroidState(getDb()), []);
  const rules = useLiveQuery(() => autoRules(getDb()), [item.notifyApp, item.notifyWho]);
  if (st === undefined || rules === undefined) return null;

  if (!st) {
    return (
      <div className={s.info}>
        <strong>알림으로 자동 체크 (안드로이드 앱)</strong>
        <span>Play 스토어에서 받은 안드로이드 앱에서는 항목마다 고른 앱(예: 버블, 위버스)의 알림이 오면 자동으로 체크하고, 하루에 몇 번 왔는지도 세요. 지금 열어 둔 웹 앱에서는 직접 체크해요.</span>
      </div>
    );
  }

  const out = !sameRules(rules, st.rules);
  const resend = async () => {
    sendRules(rules);
    await markRulesSent(getDb(), rules);
    toast('자동 체크 설정을 앱에 저장했어요');
  };

  return (
    <div className={s.info}>
      <strong>알림으로 자동 체크</strong>
      {item.notifyApp ? (
        <span>
          {item.notifyLabel ?? item.notifyApp} 알림{item.notifyWho ? ` 중 제목에 「${item.notifyWho}」이(가) 든 것` : ''}이 오면 체크해요.
          {todayCount > 0 && ` 오늘 ${todayCount}번 왔어요.`}
          {!st.access && ' 지금은 알림 접근이 꺼져 있어서 세지 못해요.'}
        </span>
      ) : <span>고른 앱의 알림이 오면 이 항목을 자동으로 체크하고, 하루에 몇 번 왔는지도 세요.</span>}
      {out && (
        <span className={u.error}>
          자동 체크 설정이 아직 앱에 저장되지 않았어요(백업을 불러왔거나 앱을 새로 깔았을 때).{' '}
          <button type="button" className={s.linkBtn} onClick={() => void resend()}>지금 저장</button>
        </span>
      )}
      <button type="button" className={u.ghost} style={{ alignSelf: 'flex-start' }} onClick={() => setOpen(true)}>
        {item.notifyApp ? '자동 체크 바꾸기' : '자동 체크 켜기'}
      </button>
      <AutoSheet open={open} onClose={() => setOpen(false)} item={item} label={label} st={st} />
    </div>
  );
}

function AutoSheet({ open, onClose, item, label, st }: { open: boolean; onClose: () => void; item: CheckItem; label: string; st: AndroidState }) {
  const toast = useToast();
  const [app, setApp] = useState<SeenApp | null>(null);
  const [who, setWho] = useState('');
  useEffect(() => {
    if (!open) return;
    setApp(item.notifyApp ? { pkg: item.notifyApp, label: item.notifyLabel ?? item.notifyApp } : null);
    setWho(item.notifyWho ?? '');
  }, [open, item.notifyApp, item.notifyLabel, item.notifyWho]);

  // 고른 앱이 최근 목록에 없어도(오래 알림이 없었음) 보여 줍니다.
  const apps = app && !st.seen.some((x) => x.pkg === app.pkg) ? [app, ...st.seen] : st.seen;

  const save = async () => {
    const db = getDb();
    await setCheckAuto(db, item.id, app ? { app: app.pkg, label: app.label, who } : null);
    const rules = await autoRules(db);
    sendRules(rules);
    await markRulesSent(db, rules);
    toast(app ? `${label} 자동 체크를 켰어요` : `${label} 자동 체크를 껐어요`);
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title="알림으로 자동 체크" kicker={label}>
      <div className={s.sheetBody}>
        {!st.access && (
          <div className={s.newBox} role="note" aria-label="알림 접근 안내">
            <strong className={s.newTitle}>알림 접근 허락이 필요해요</strong>
            <p className={u.hint}>
              자동 체크를 하려면 이 앱이 폰에 오는 알림을 읽을 수 있어야 해요. 고른 앱의 알림만 세고, 알림 제목은 고른 글자가 들었는지 확인하는 데만 써요.
              알림 내용은 저장하지 않고 폰 밖으로 보내지 않아요. 앱 목록을 보여 주려고 알림을 보낸 앱의 이름만 폰에 남겨요. 언제든 같은 설정에서 끌 수 있어요.
            </p>
            <button type="button" className={u.primary} onClick={openAccessSettings}>동의하고 알림 접근 설정 열기</button>
            <p className={u.hint}>설정에서 「내가 좋아하는 것들」을 켜고 돌아오면 반영돼요.</p>
          </div>
        )}
        <strong className={s.newTitle}>어느 앱의 알림으로 체크할까요?</strong>
        <div className={s.appList} role="radiogroup" aria-label="알림을 읽을 앱">
          <button type="button" role="radio" aria-checked={app === null} className={`${u.chip} ${app === null ? u.chipOn : ''}`} onClick={() => setApp(null)}>안 함</button>
          {apps.map((x) => (
            <button key={x.pkg} type="button" role="radio" aria-checked={app?.pkg === x.pkg} className={`${u.chip} ${app?.pkg === x.pkg ? u.chipOn : ''}`} onClick={() => setApp(x)}>
              {x.label}
            </button>
          ))}
        </div>
        {apps.length === 0 && <p className={u.hint}>{st.access ? '알림 접근을 켠 뒤 알림이 한 번이라도 온 앱이 여기에 나와요. 원하는 앱에서 알림이 오면 다시 열어 주세요.' : '알림 접근을 켜면 알림이 온 앱이 여기에 나와요.'}</p>}
        {app && (
          <label className={s.whoBox}>
            <span className={s.newTitle}>알림 제목에 든 글자 (선택)</span>
            <input className={u.input} aria-label="알림 제목에 든 글자" placeholder="예: 보낸 사람 이름. 비우면 이 앱 알림 전부" maxLength={50} value={who} onChange={(e) => setWho(e.target.value)} />
            <span className={u.hint}>한 앱에서 여러 사람의 알림이 오면, 이 글자가 든 알림만 이 항목으로 세요.</span>
          </label>
        )}
        <button type="button" className={u.primary} onClick={() => void save()}>저장</button>
        <p className={u.hint}>알림이 오면 앱이 횟수를 세어 두었다가, 앱을 열 때 달력에 채워요. 자동으로 체크된 날도 눌러서 지울 수 있고, 지운 날은 다시 채우지 않아요.</p>
      </div>
    </Sheet>
  );
}
