// src/lib/authBackend/backendStatus.ts
// 口 auth の状態(D49): 選択表が選んだ実装の名前と設定の揃い具合だけを出す(操作できる adapter は出さない)。
// 読み手 = 生成物 src/wiring/startup.ts の起動時の知らせの行(公開の入口 @/lib/authBackend/server から)

import type { BackendStatus } from "@/lib/backends";

import { adapter, selected } from "./extensions/auth";

export const authBackendStatus: BackendStatus = {
  port: "auth",
  selected,
  isConfigured: () => adapter.isConfigured(),
};
