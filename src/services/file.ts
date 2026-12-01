/** 글자를 파일로 내려받게 합니다(안드로이드 크롬은 `다운로드` 폴더에 저장). */
export type FileSaver = (name: string, text: string, type?: string) => void;

export const downloadText: FileSaver = (name, text, type = 'application/json') => {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

let saver: FileSaver = downloadText;
export function saveTextFile(name: string, text: string, type?: string): void { saver(name, text, type); }
/** 테스트에서 바꿔 끼웁니다. */
export function setFileSaver(s: FileSaver | null): void { saver = s ?? downloadText; }

/**
 * 폰 공유 창(카카오톡·구글 드라이브·메일 등)으로 파일을 보냅니다.
 * 크롬은 공유할 수 있는 파일 형식이 정해져 있어 .json이 안 되면 같은 내용을 .txt로 보냅니다(불러오기는 둘 다 받음).
 * 공유를 못 하는 기기면 'unsupported'.
 */
export type FileSharer = (name: string, text: string) => Promise<'shared' | 'cancelled' | 'unsupported'>;

export const shareTextFile: FileSharer = async (name, text) => {
  if (typeof navigator === 'undefined' || !navigator.canShare || !navigator.share) return 'unsupported';
  const candidates = [new File([text], name, { type: 'application/json' }), new File([text], name.replace(/\.json$/, '.txt'), { type: 'text/plain' })];
  const file = candidates.find((f) => navigator.canShare({ files: [f] }));
  if (!file) return 'unsupported';
  try {
    await navigator.share({ files: [file], title: file.name });
    return 'shared';
  } catch (e) {
    return (e as Error).name === 'AbortError' ? 'cancelled' : 'unsupported';
  }
};

let sharer: FileSharer = shareTextFile;
export function shareFile(name: string, text: string) { return sharer(name, text); }
/** 공유 창을 쓸 수 있는 기기인지(버튼을 보여 줄지) */
let canShareFn = () => typeof navigator !== 'undefined' && typeof navigator.canShare === 'function';
export function canShareFiles(): boolean { return canShareFn(); }
/** 테스트에서 바꿔 끼웁니다. */
export function setFileSharer(s: FileSharer | null, can?: () => boolean): void {
  sharer = s ?? shareTextFile;
  canShareFn = can ?? (() => typeof navigator !== 'undefined' && typeof navigator.canShare === 'function');
}
