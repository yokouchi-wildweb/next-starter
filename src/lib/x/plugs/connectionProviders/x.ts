// src/lib/x/plugs/connectionProviders/x.ts
// 増設点 connectionProviders(lib authBackend)の X の項目(名前 x)。用途 login・api、鍵の枠 oauth2。
// クライアントの値は lib の設定(src/config/lib/x.config.ts の oauthClientId / oauthClientSecret)。揃わなければ項目は出ない

import type { ConnectionProviderItem } from "@/lib/authBackend/points";

import { xConfig } from "../../config";
import { createXConnectionProvider } from "../../connectionProvider";

export const provider: ConnectionProviderItem = createXConnectionProvider({
  client: { clientId: () => xConfig.oauthClientId(), clientSecret: () => xConfig.oauthClientSecret() },
});
