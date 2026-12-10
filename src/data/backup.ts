import { STORE_NAMES, type FavoritesDB } from './db';
import type { Blob_ } from './types';
import { ensureInitialData } from './repo/lists';
import { getSetting, setSetting } from './settings';

/**
 * 내보내기·불러오기(U7-1, U7-2)와 모든 데이터 지우기(U7-3).
 * 파일 하나(JSON)에 버전 번호를 넣습니다. 사진(대상 사진·달력 표지)과 글꼴(`blobs`)은 고르면
 * `files`에 base64로 함께 넣습니다(폰 바꿀 때 옮기기). `files`는 없어도 되는 칸이라 버전 1 그대로이고,
 * 예전 앱은 이 칸을 무시합니다.
 */

export const BACKUP_APP = 'my-favorites';
/** 내보내기 파일 구조 버전. 구조를 바꾸면 올리고 MIGRATIONS에 변환을 더합니다. 이미 낸 버전은 고치지 않습니다. */
export const BACKUP_VERSION = 1;
/** 불러오기 파일 크기 상한(사진·글꼴 포함 백업 기준) */
export const MAX_IMPORT_BYTES = 150 * 1024 * 1024;
const MAX_MB = MAX_IMPORT_BYTES / 1024 / 1024;

/** 내보내기에 들어가는 저장소(blobs 제외) */
export const EXPORT_STORES = STORE_NAMES.filter((n) => n !== 'blobs');
export type ExportStore = (typeof EXPORT_STORES)[number];

export interface BackupFile {
  app: typeof BACKUP_APP;
  version: number;
  exportedAt: string;
  data: Record<ExportStore, Record<string, unknown>[]>;
  /** 사진·글꼴. 없으면 불러올 때 이 폰의 사진·글꼴을 그대로 둡니다. */
  files?: BackupBlob[];
}

/** 파일에 들어가는 사진·글꼴 한 개 */
export interface BackupBlob {
  id: string;
  kind: 'photo' | 'font';
  name: string;
  type: string;
  width?: number;
  height?: number;
  base64: string;
}

export const LAST_EXPORT_KEY = 'lastExportAt';
/** 이 폰에만 의미가 있어 백업에 넣지 않고, 불러올 때도 이 폰 값을 지키는 설정 */
export const LOCAL_KEYS = [LAST_EXPORT_KEY, 'drive', 'androidApp'];

export interface ExportOptions { withFiles?: boolean }

export async function exportData(db: FavoritesDB, now = new Date(), opts: ExportOptions = {}): Promise<BackupFile> {
  const data = {} as BackupFile['data'];
  let blobs: Blob_[] = [];
  await db.transaction('r', [...EXPORT_STORES, 'blobs'].map((n) => db.table(n)), async () => {
    for (const n of EXPORT_STORES) data[n] = (await db.table(n).toArray()).filter((row) => !(n === 'settings' && LOCAL_KEYS.includes(row.key)));
    if (opts.withFiles) blobs = await db.blobs.toArray();
  });
  const out: BackupFile = { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: now.toISOString(), data };
  if (opts.withFiles) {
    out.files = [];
    for (const b of blobs) {
      const f: BackupBlob = { id: b.id, kind: b.kind, name: b.name, type: b.data?.type || '', base64: await blobToBase64(b.data) };
      if (b.width !== undefined) f.width = b.width;
      if (b.height !== undefined) f.height = b.height;
      out.files.push(f);
    }
  }
  return out;
}

/** 사진·글꼴을 모두 합친 크기(바이트). 내보내기 창에서 보여 줍니다. */
export async function filesSize(db: FavoritesDB): Promise<{ count: number; bytes: number }> {
  const rows = await db.blobs.toArray();
  return { count: rows.length, bytes: rows.reduce((n, r) => n + (r.data?.size ?? 0), 0) };
}

async function blobToBase64(b: Blob): Promise<string> {
  if (!(b instanceof Blob)) return '';
  const bytes = new Uint8Array(await b.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function base64ToBytes(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function exportFileName(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `my-favorites-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.json`;
}

export async function exportText(db: FavoritesDB, now = new Date(), opts: ExportOptions = {}): Promise<string> {
  const text = JSON.stringify(await exportData(db, now, opts));
  await setSetting(db, LAST_EXPORT_KEY, now.getTime());
  return text;
}

export async function lastExportAt(db: FavoritesDB): Promise<number | null> {
  return getSetting<number | null>(db, LAST_EXPORT_KEY, null);
}

// ───────────── 불러오기 검사 ─────────────

export class BackupError extends Error {}

type Kind = 'str' | 'num' | 'int' | 'bool' | 'obj' | 'arr' | 'any';
/** 필드 이름 끝의 `?`는 없어도 되는 필드 */
type Shape = Record<string, Kind>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const SHAPES: Record<ExportStore, Shape> = {
  targets: { id: 'str', name: 'str', color: 'str', 'photoId?': 'str', order: 'num', 'presetId?': 'str', isEtc: 'bool' },
  categories: { id: 'str', targetId: 'str', name: 'str', order: 'num', isEtc: 'bool' },
  details: { id: 'str', categoryId: 'str', name: 'str', order: 'num', isEtc: 'bool' },
  records: {
    id: 'str', date: 'str', targetId: 'str', categoryId: 'str', detailId: 'str', etcText: 'str', paid: 'int', refund: 'int', memo: 'str',
    'placeId?': 'str', 'recurringId?': 'str', createdAt: 'num', updatedAt: 'num',
  },
  recurrings: { id: 'str', targetId: 'str', categoryId: 'str', detailId: 'str', amount: 'int', day: 'int', enabled: 'bool', lastMonth: 'str' },
  places: { id: 'str', source: 'str', externalId: 'str', name: 'str', 'displayName?': 'str' },
  presets: { id: 'str', name: 'str', items: 'arr', order: 'num' },
  songs: { id: 'str', targetId: 'str', title: 'str', lyrics: 'str', layer: 'obj', links: 'arr', createdAt: 'num' },
  songOpens: { id: 'str', songId: 'str', at: 'num' },
  checkItems: { id: 'str', targetId: 'str', name: 'str', 'color?': 'str', on: 'bool', order: 'num', 'cover?': 'obj', 'notifyApp?': 'str', 'notifyLabel?': 'str', 'notifyWho?': 'str' },
  checkDays: { id: 'str', itemId: 'str', date: 'str', 'count?': 'int', source: 'str', 'dismissed?': 'bool' },
  themes: { id: 'str', name: 'str', bg: 'str', surface: 'str', accent: 'str', accent2: 'str', text: 'str' },
  categoryColors: { name: 'str', color: 'str' },
  settings: { key: 'str', value: 'any' },
};

const KEY_OF: Partial<Record<ExportStore, string>> = { categoryColors: 'name', settings: 'key' };

function isKind(v: unknown, k: Kind): boolean {
  switch (k) {
    case 'str': return typeof v === 'string' && v.length <= 100_000;
    case 'num': return typeof v === 'number' && Number.isFinite(v);
    case 'int': return Number.isSafeInteger(v);
    case 'bool': return typeof v === 'boolean';
    case 'obj': return typeof v === 'object' && v !== null && !Array.isArray(v);
    case 'arr': return Array.isArray(v);
    case 'any': return v !== undefined;
  }
}

function checkRow(store: ExportStore, row: unknown, i: number): Record<string, unknown> {
  const where = `${store} ${i + 1}번째`;
  if (typeof row !== 'object' || row === null || Array.isArray(row)) throw new BackupError(`${where} 항목이 올바르지 않아요.`);
  const r = row as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [raw, kind] of Object.entries(SHAPES[store])) {
    const optional = raw.endsWith('?');
    const f = optional ? raw.slice(0, -1) : raw;
    const v = r[f];
    if (v === undefined || (optional && v === null)) {
      if (optional) continue;
      throw new BackupError(`${where} 항목에 ${f}가 없어요.`);
    }
    if (!isKind(v, kind)) throw new BackupError(`${where} 항목의 ${f}가 올바르지 않아요.`);
    out[f] = v;
  }
  // 알 수 없는 필드는 버립니다(필요한 것만 저장).
  return out;
}

function fail(msg: string): never { throw new BackupError(msg); }

/** 구조를 하나하나 검사합니다. 틀리면 BackupError를 던지고, 통과하면 저장할 데이터만 돌려줍니다. */
export function validateBackup(raw: unknown, migrations: Migrations = MIGRATIONS, current = BACKUP_VERSION): BackupFile {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) fail('이 앱에서 내보낸 파일이 아니에요.');
  const f = raw as Record<string, unknown>;
  if (f.app !== BACKUP_APP) fail('이 앱에서 내보낸 파일이 아니에요.');
  if (!Number.isInteger(f.version) || (f.version as number) < 1) fail('파일 버전을 알 수 없어요.');
  if ((f.version as number) > current) fail('더 새 버전의 앱에서 내보낸 파일이에요. 앱을 업데이트한 뒤 불러와 주세요.');
  if (typeof f.data !== 'object' || f.data === null || Array.isArray(f.data)) fail('파일 안에 데이터가 없어요.');

  // 예전 버전 파일은 지금 버전으로 바꿉니다.
  let data = f.data as Record<string, unknown>;
  for (let v = f.version as number; v < current; v++) {
    const m = migrations[v];
    if (!m) fail('파일 버전을 바꿀 수 없어요.');
    data = m(data);
  }

  const out = {} as BackupFile['data'];
  for (const store of EXPORT_STORES) {
    const rows = data[store] ?? [];
    if (!Array.isArray(rows)) fail(`${store} 데이터가 올바르지 않아요.`);
    out[store] = rows.map((row, i) => checkRow(store, row, i));
    const key = KEY_OF[store] ?? 'id';
    const seen = new Set<unknown>();
    for (const r of out[store]) {
      if (seen.has(r[key])) fail(`${store}에 같은 번호가 두 번 있어요.`);
      seen.add(r[key]);
    }
  }
  checkLinks(out);
  const result: BackupFile = { app: BACKUP_APP, version: current, exportedAt: typeof f.exportedAt === 'string' ? f.exportedAt : '', data: out };
  if (f.files !== undefined) result.files = checkFiles(f.files);
  return result;
}

/** 사진·글꼴 목록 검사 */
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const FONT_TYPE = /^(font\/|application\/(font|x-font))/;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

function checkFiles(raw: unknown): BackupBlob[] {
  if (!Array.isArray(raw)) fail('사진 데이터가 올바르지 않아요.');
  const seen = new Set<string>();
  return raw.map((r, i) => {
    const where = `사진·글꼴 ${i + 1}번째`;
    if (typeof r !== 'object' || r === null || Array.isArray(r)) fail(`${where} 항목이 올바르지 않아요.`);
    const x = r as Record<string, unknown>;
    if (typeof x.id !== 'string' || !x.id || x.id.length > 200) fail(`${where} 항목의 id가 올바르지 않아요.`);
    if (seen.has(x.id)) fail('사진·글꼴에 같은 번호가 두 번 있어요.');
    seen.add(x.id);
    if (x.kind !== 'photo' && x.kind !== 'font') fail(`${where} 항목의 종류가 올바르지 않아요.`);
    // 형식이 낯설면 거부하지 않고 형식만 비웁니다(브라우저가 SVG 같은 것으로 다루지 않게).
    const raw = typeof x.type === 'string' ? x.type.toLowerCase() : '';
    const type = (x.kind === 'photo' ? PHOTO_TYPES.includes(raw) : FONT_TYPE.test(raw)) ? raw : '';
    if (typeof x.base64 !== 'string' || x.base64.length % 4 !== 0 || !BASE64.test(x.base64)) fail(`${where} 파일 내용이 올바르지 않아요.`);
    const out: BackupBlob = { id: x.id, kind: x.kind, name: typeof x.name === 'string' ? x.name.slice(0, 200) : '', type, base64: x.base64 };
    for (const k of ['width', 'height'] as const) {
      const v = x[k];
      if (v === undefined || v === null) continue;
      if (!Number.isSafeInteger(v) || (v as number) < 1) fail(`${where} 항목의 ${k}가 올바르지 않아요.`);
      out[k] = v as number;
    }
    return out;
  });
}

/** 기록과 목록이 서로 가리키는 대상이 실제로 있는지 봅니다. */
function checkLinks(d: BackupFile['data']): void {
  const ids = (s: ExportStore) => new Set(d[s].map((r) => r.id));
  const targets = ids('targets');
  const categories = ids('categories');
  const details = ids('details');
  const places = ids('places');
  const items = ids('checkItems');
  const songs = ids('songs');
  const need = (ok: boolean, msg: string) => { if (!ok) fail(msg); };
  for (const c of d.categories) need(targets.has(c.targetId), '분류가 가리키는 대상이 없어요.');
  for (const x of d.details) need(categories.has(x.categoryId), '세부가 가리키는 분류가 없어요.');
  for (const r of d.records) {
    need(DATE.test(r.date as string), '기록 날짜가 올바르지 않아요.');
    need(targets.has(r.targetId) && categories.has(r.categoryId) && details.has(r.detailId), '기록이 가리키는 목록이 없어요.');
    need(r.placeId === undefined || places.has(r.placeId), '기록이 가리키는 장소가 없어요.');
  }
  for (const r of d.recurrings) need(targets.has(r.targetId) && categories.has(r.categoryId) && details.has(r.detailId), '정기 결제가 가리키는 목록이 없어요.');
  for (const c of d.checkItems) need(targets.has(c.targetId), '체크 항목이 가리키는 대상이 없어요.');
  for (const c of d.checkDays) {
    need(items.has(c.itemId), '체크 기록이 가리키는 항목이 없어요.');
    need(DATE.test(c.date as string), '체크 날짜가 올바르지 않아요.');
  }
  for (const s of d.songs) need(targets.has(s.targetId), '곡이 가리키는 대상이 없어요.');
  for (const o of d.songOpens) need(songs.has(o.songId), '곡 열기 기록이 가리키는 곡이 없어요.');
  for (const p of d.places) need(['kakao', 'osm', 'name'].includes(p.source as string), '장소 출처가 올바르지 않아요.');
}

export type Migration = (data: Record<string, unknown>) => Record<string, unknown>;
/** MIGRATIONS[v]: 버전 v 파일을 v+1로 바꿉니다. */
export type Migrations = Record<number, Migration>;
export const MIGRATIONS: Migrations = {};

/** 파일 글자를 읽어 검사합니다. 크기 상한을 넘거나 JSON이 아니면 BackupError. */
export function parseBackup(text: string, migrations?: Migrations): BackupFile {
  if (text.length > MAX_IMPORT_BYTES) throw new BackupError(`파일이 너무 커요. ${MAX_MB}MB 이하만 불러올 수 있어요.`);
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new BackupError('파일을 읽을 수 없어요. 내보낸 JSON 파일을 골라 주세요.'); }
  return validateBackup(raw, migrations);
}

export async function readBackupFile(file: Blob, migrations?: Migrations): Promise<BackupFile> {
  if (file.size > MAX_IMPORT_BYTES) throw new BackupError(`파일이 너무 커요. ${MAX_MB}MB 이하만 불러올 수 있어요.`);
  return parseBackup(await file.text(), migrations);
}

/**
 * 검사를 통과한 데이터로 지금 데이터를 덮어씁니다(한 번에, 실패하면 그대로).
 * 파일에 사진·글꼴(files)이 있으면 그것으로 바꾸고, 없으면 이 폰의 사진·글꼴을 남겨 둡니다.
 * 어느 쪽이든 없는 사진을 가리키면 그 연결만 뺍니다.
 */
export async function importData(db: FavoritesDB, backup: BackupFile): Promise<void> {
  // 글자를 파일로 되돌리는 일은 트랜잭션 밖에서 먼저 합니다(트랜잭션 안에서 오래 기다리면 끊김).
  const files: Blob_[] | null = backup.files
    ? backup.files.map((f) => {
        const row: Blob_ = { id: f.id, kind: f.kind, name: f.name, data: new Blob([base64ToBytes(f.base64)], { type: f.type }) };
        if (f.width !== undefined) row.width = f.width;
        if (f.height !== undefined) row.height = f.height;
        return row;
      })
    : null;
  await db.transaction('rw', STORE_NAMES.map((n) => db.table(n)), async () => {
    if (files) {
      await db.blobs.clear();
      await db.blobs.bulkAdd(files);
    }
    const blobIds = new Set((await db.blobs.toCollection().primaryKeys()) as string[]);
    const local = (await db.settings.bulkGet(LOCAL_KEYS)).filter((r) => r !== undefined);
    for (const n of EXPORT_STORES) {
      await db.table(n).clear();
      let rows = backup.data[n];
      if (n === 'settings') rows = rows.filter((r) => !LOCAL_KEYS.includes(r.key as string));
      if (n === 'targets') rows = rows.map((t) => (t.photoId && !blobIds.has(t.photoId as string) ? { ...t, photoId: undefined } : t));
      if (n === 'checkItems') rows = rows.map((c) => (c.cover ? { ...c, cover: pruneCover(c.cover as CoverLike, blobIds) } : c));
      await db.table(n).bulkAdd(rows);
    }
    if (local.length) await db.settings.bulkPut(local);
  });
  await ensureInitialData(db);
}

interface CoverLike { all?: unknown; months?: unknown; bg?: unknown }

function pruneCover(c: CoverLike, blobIds: Set<string>) {
  const keep = (v: unknown) => (typeof v === 'string' && blobIds.has(v) ? v : null);
  const months: Record<string, string | null> = {};
  if (typeof c.months === 'object' && c.months !== null) {
    for (const [k, v] of Object.entries(c.months)) if (v === null || keep(v)) months[k] = keep(v);
  }
  return { all: keep(c.all), months, bg: c.bg !== false };
}

/** 모든 데이터 지우기: 모든 저장소(사진·글꼴 포함)를 비우고 처음 상태(`기타`만)로 돌립니다. */
export async function wipeAll(db: FavoritesDB): Promise<void> {
  await db.transaction('rw', STORE_NAMES.map((n) => db.table(n)), async () => {
    for (const n of STORE_NAMES) await db.table(n).clear();
  });
  await ensureInitialData(db);
}
