// 일본어·한자 글꼴은 그 글자가 있는 문서에서만 불러온다(1316 · 1318 F-3·F-4).
// 글꼴 파일과 sha256이 고정되기 전까지 CJK_FONTS는 비어 있고, 그동안 앱 동작은 그대로다.

export interface FontAsset {
  /** 같은 출처의 /fonts/ 경로만 허용한다 */
  url: string;
  /** 배포 파일의 sha256(소문자 16진수 64자) */
  sha256: string;
}

export const CJK_FONTS: ReadonlyArray<FontAsset> = [];

// 가나 · 한자 · 전각 가운데 기본 글꼴(font-coverage.ts)에 없는 구간
const CJK_ONLY =
  /[\u3003-\u3007\u3012-\u303F\u3040-\u30FF\u31F0-\u31FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF01-\uFF07\uFF0A-\uFF5D\uFF61-\uFF9F\uFFE0-\uFFE6]/u;

export function needsCjk(source: string, fonts: ReadonlyArray<FontAsset> = CJK_FONTS): boolean {
  return fonts.length > 0 && CJK_ONLY.test(source);
}

/** 경로나 해시가 맞지 않으면 null. 그 글꼴은 쓰지 않고 기본 글꼴로 조판을 계속한다. */
export async function fetchVerifiedFont(asset: FontAsset, doFetch: typeof fetch = fetch): Promise<Uint8Array | null> {
  if (!/^\/fonts\/[A-Za-z0-9._-]+\.(otf|ttf)$/.test(asset.url) || !/^[0-9a-f]{64}$/.test(asset.sha256)) return null;
  try {
    const res = await doFetch(asset.url, { cache: 'force-cache' });
    if (!res.ok) return null;
    const bytes = await res.arrayBuffer();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const hex = Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
    return hex === asset.sha256 ? new Uint8Array(bytes) : null;
  } catch {
    return null;
  }
}
