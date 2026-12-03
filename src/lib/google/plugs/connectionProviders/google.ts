// src/lib/google/plugs/connectionProviders/google.ts
// 増設点 connectionProviders(lib authBackend)の Google の項目(名前 google)。用途 login。
// クライアントの値は lib の設定(src/config/lib/google.config.ts の oauthClientId / oauthClientSecret)。揃わなければ項目は出ない

import type { ConnectionProviderItem } from "@/lib/authBackend/points";

import { googleConfig } from "../../config";
import { createGoogleConnectionProvider } from "../../connectionProvider";

export const provider: ConnectionProviderItem = createGoogleConnectionProvider({
  client: { clientId: () => googleConfig.oauthClientId(), clientSecret: () => googleConfig.oauthClientSecret() },
});
