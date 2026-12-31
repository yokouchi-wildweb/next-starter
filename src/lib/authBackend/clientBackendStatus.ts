// src/lib/authBackend/clientBackendStatus.ts
// 口 auth の画面の側(選ぶ点 authClient)の状態(D49): 選んだ実装の名前と公開の設定の揃い具合だけ(操作できる adapter は出さない)。
// 読み手 = 生成物 src/wiring/startup.ts の起動時の知らせの行(公開の入口 @/lib/authBackend/server から。項目は SDK を読まないので Node でも軽い)
// と、画面の側で選んだ実装の名前だけを知りたい所(公開の入口 @/lib/authBackend/client から。auth の useFirebaseAuthSync)

import type { BackendStatus } from "@/lib/backends";

import { adapter, selected } from "./extensions/authClient";

export const authClientBackendStatus: BackendStatus = {
  port: "auth",
  selected,
  isConfigured: () => adapter.isConfigured(),
};
