// src/lib/webTracking/secretParams.ts
// URL に載った鍵(使い捨てのリンクの値など)を、送り先へ渡す前に消す(純関数)

/** 値の中に入った URL(戻り先など)が鍵を持つか。1 回余分に符号化された値も見る */
function hasNestedSecret(value: string, names: readonly string[]): boolean {
  const found = (text: string) => names.some((name) => text.includes(`?${name}=`) || text.includes(`&${name}=`));
  if (found(value)) return true;
  try {
    return found(decodeURIComponent(value));
  } catch {
    return false;
  }
}

/**
 * ? の後から、名前が names に在る引数と、値の中の URL が鍵を持つ引数を丸ごと消す。
 * 鍵が無ければ元の字をそのまま返す(ほかの引数の符号化を変えない)。相対・絶対のどちらの URL でもよい
 */
export function stripSecretParams(url: string, names: readonly string[]): { url: string; found: boolean } {
  const hash = url.indexOf("#");
  const start = url.indexOf("?");
  // # の後の ? は引数ではない
  if (start < 0 || (hash >= 0 && hash < start)) return { url, found: false };
  const query = url.slice(start + 1, hash < 0 ? undefined : hash);
  const params = new URLSearchParams(query);
  const secret = new Set<string>();
  for (const [name, value] of params) {
    if (names.includes(name) || hasNestedSecret(value, names)) secret.add(name);
  }
  if (secret.size === 0) return { url, found: false };
  for (const name of secret) params.delete(name);
  const rest = params.toString();
  return { url: url.slice(0, start) + (rest ? `?${rest}` : "") + (hash < 0 ? "" : url.slice(hash)), found: true };
}
