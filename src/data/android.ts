import { ANDROID_KEY, type AndroidFeed, type AndroidState } from '../services/android';
import type { FavoritesDB } from './db';
import { applyAutoCounts } from './repo/checks';
import { getSetting, setSetting } from './settings';

/** 안드로이드 앱이 아니면 null. */
export async function getAndroidState(db: FavoritesDB): Promise<AndroidState | null> {
  return getSetting<AndroidState | null>(db, ANDROID_KEY, null);
}

/** 앱을 열 때 받은 소식을 남기고, 알림 횟수를 달력에 채웁니다. 새로 체크된 날 수를 돌려줍니다. */
export async function receiveFeed(db: FavoritesDB, feed: AndroidFeed, now = Date.now()): Promise<number> {
  await setSetting(db, ANDROID_KEY, { access: feed.access, seen: feed.seen, rules: feed.rules, at: now } satisfies AndroidState);
  return applyAutoCounts(db, feed.counts);
}

/** 앱에 규칙을 보낸 뒤: 다음에 앱을 열 때까지 보낸 규칙을 앱이 가진 것으로 봅니다. */
export async function markRulesSent(db: FavoritesDB, rules: string[]): Promise<void> {
  const st = await getAndroidState(db);
  if (st) await setSetting(db, ANDROID_KEY, { ...st, rules });
}
