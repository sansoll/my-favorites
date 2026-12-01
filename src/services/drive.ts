/**
 * 구글 드라이브 백업(앱 전용 숨김 폴더 appDataFolder).
 * 서버 없이 폰에서 바로 구글로 보냅니다. 범위는 drive.appdata 하나뿐이라 사용자의 다른 드라이브 파일은 볼 수 없습니다.
 * 로그인은 Google Identity Services(토큰 방식)이며 토큰은 1시간짜리로 메모리에만 둡니다.
 * 클라이언트 ID는 .env.production의 VITE_GOOGLE_CLIENT_ID(비어 있으면 이 기능을 숨김).
 */
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
export const BACKUP_NAME = 'my-favorites-backup.json';
const GIS_SRC = 'https://accounts.google.com/gsi/client';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

export interface RemoteBackup { id: string; modifiedTime: string; size: number }

export class DriveError extends Error {
  constructor(message: string, readonly code: 'cancelled' | 'auth' | 'network' | 'other' = 'other') { super(message); }
}

export interface DriveApi {
  /** 클라이언트 ID가 있어 쓸 수 있는지 */
  available(): boolean;
  /** 토큰 받기. consent면 계정 고르기·동의 창, 아니면 이미 허락한 계정으로 바로(창이 잠깐 열렸다 닫힘) */
  authorize(mode: 'consent' | 'quiet'): Promise<{ token: string; expiresIn: number }>;
  find(token: string): Promise<RemoteBackup | null>;
  upload(token: string, text: string, id?: string): Promise<RemoteBackup>;
  download(token: string, id: string): Promise<string>;
  revoke(token: string): Promise<void>;
}

// ───────── Google Identity Services ─────────

interface TokenResponse { access_token?: string; expires_in?: number; error?: string }
interface TokenClient { requestAccessToken(o?: { prompt?: string }): void }
interface Gis {
  accounts: { oauth2: {
    initTokenClient(c: { client_id: string; scope: string; callback: (r: TokenResponse) => void; error_callback?: (e: { type?: string }) => void }): TokenClient;
    revoke(token: string, done?: () => void): void;
  } };
}
declare global { interface Window { google?: Gis } }

const clientId = (): string => (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '';

let gisLoading: Promise<Gis> | null = null;
function loadGis(): Promise<Gis> {
  if (window.google?.accounts?.oauth2) return Promise.resolve(window.google);
  gisLoading ??= new Promise<Gis>((res, rej) => {
    const s = document.createElement('script');
    s.src = GIS_SRC;
    s.async = true;
    s.onload = () => (window.google ? res(window.google) : rej(new DriveError('구글 로그인을 불러오지 못했어요.', 'network')));
    s.onerror = () => { gisLoading = null; rej(new DriveError('구글 로그인을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.', 'network')); };
    document.head.appendChild(s);
  });
  return gisLoading;
}

/** 버튼을 누르기 전에 미리 불러 두면 누를 때 바로 창이 열려 팝업 차단을 피합니다. */
export function preloadDrive(): void {
  if (clientId()) void loadGis().catch(() => undefined);
}

async function call<T>(token: string, url: string, init: RequestInit = {}, as: 'json' | 'text' = 'json'): Promise<T> {
  let r: Response;
  try {
    r = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` } });
  } catch {
    throw new DriveError('인터넷 연결을 확인해 주세요.', 'network');
  }
  if (r.status === 401 || r.status === 403) throw new DriveError('구글 연결이 끊겼어요. 다시 연결해 주세요.', 'auth');
  if (!r.ok) throw new DriveError(`구글 드라이브가 응답하지 않아요(${r.status}).`, 'other');
  return (as === 'json' ? r.json() : r.text()) as Promise<T>;
}

const FIELDS = 'id,modifiedTime,size';
const toRemote = (f: { id: string; modifiedTime: string; size?: string | number }): RemoteBackup => ({ id: f.id, modifiedTime: f.modifiedTime, size: Number(f.size ?? 0) });

export const googleDrive: DriveApi = {
  available: () => clientId() !== '',
  async authorize(mode) {
    const gis = await loadGis();
    return new Promise((res, rej) => {
      const client = gis.accounts.oauth2.initTokenClient({
        client_id: clientId(),
        scope: DRIVE_SCOPE,
        callback: (r) => {
          if (r.access_token) res({ token: r.access_token, expiresIn: r.expires_in ?? 3600 });
          else rej(new DriveError(r.error === 'access_denied' ? '구글 드라이브 사용을 허락하지 않았어요.' : '구글 로그인에 실패했어요.', r.error === 'access_denied' ? 'cancelled' : 'auth'));
        },
        error_callback: (e) => rej(new DriveError(e.type === 'popup_failed_to_open' ? '로그인 창이 열리지 않았어요. 다시 눌러 주세요.' : '로그인 창을 닫았어요.', e.type === 'popup_closed' ? 'cancelled' : 'auth')),
      });
      client.requestAccessToken({ prompt: mode === 'consent' ? 'select_account consent' : '' });
    });
  },
  async find(token) {
    const q = encodeURIComponent(`name='${BACKUP_NAME}' and trashed=false`);
    const r = await call<{ files: { id: string; modifiedTime: string; size?: string }[] }>(token, `${API}/files?spaces=appDataFolder&q=${q}&orderBy=modifiedTime desc&pageSize=1&fields=files(${FIELDS})`);
    return r.files[0] ? toRemote(r.files[0]) : null;
  },
  async upload(token, text, id) {
    const meta = id ? {} : { name: BACKUP_NAME, parents: ['appDataFolder'], mimeType: 'application/json' };
    const boundary = `mf${Math.random().toString(36).slice(2)}`;
    const body = new Blob([
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n`,
      `--${boundary}\r\nContent-Type: application/json\r\n\r\n`, text, `\r\n--${boundary}--`,
    ]);
    const url = id ? `${UPLOAD}/files/${encodeURIComponent(id)}?uploadType=multipart&fields=${FIELDS}` : `${UPLOAD}/files?uploadType=multipart&fields=${FIELDS}`;
    const f = await call<{ id: string; modifiedTime: string; size?: string }>(token, url, { method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body });
    return toRemote(f);
  },
  download: (token, id) => call<string>(token, `${API}/files/${encodeURIComponent(id)}?alt=media`, {}, 'text'),
  async revoke(token) {
    const gis = await loadGis().catch(() => null);
    await new Promise<void>((res) => (gis ? gis.accounts.oauth2.revoke(token, res) : res()));
  },
};

let api: DriveApi = googleDrive;
export function driveApi(): DriveApi { return api; }
/** 테스트에서 바꿔 끼웁니다. */
export function setDriveApi(a: DriveApi | null): void { api = a ?? googleDrive; }
