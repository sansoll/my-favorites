import { useSyncExternalStore } from 'react';
import { systemPrefersDark } from '../data/repo/theme';

function subscribe(onChange: () => void): () => void {
  const q = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  q?.addEventListener?.('change', onChange);
  return () => q?.removeEventListener?.('change', onChange);
}

/** 폰이 다크 모드인지. 앱을 켜 둔 채 폰 설정이 바뀌어도(예약 다크 모드) 따라갑니다. */
export function useSystemDark(): boolean {
  return useSyncExternalStore(subscribe, systemPrefersDark);
}
