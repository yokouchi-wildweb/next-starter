// src/domains/core/auth/services/server/loginMethods/redirectUri.ts
// 提供元に渡す戻り先(開始とコードの交換で同じ値)。自分のオリジンは getAppBaseUrl だけ(Host ヘッダからは作らない)

import { getAppBaseUrl } from "@/lib/url";

export function loginMethodRedirectUri(methodName: string): string {
  return new URL(`/api/auth/methods/${encodeURIComponent(methodName)}/callback`, getAppBaseUrl()).toString();
}
