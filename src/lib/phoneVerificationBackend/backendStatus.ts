// src/lib/phoneVerificationBackend/backendStatus.ts
// 口 phoneVerification の状態(サーバーの側と画面の側): 選択表が選んだ実装の名前と設定の揃い具合だけを出す(操作できる adapter は出さない)。
// 読み手 = 生成物 src/wiring/startup.ts の起動時の知らせの行(公開の入口 ./server から。画面の側の項目は SDK を読まないので Node でも軽い)

import type { BackendStatus } from "@/lib/backends";

import { adapter, selected } from "./extensions/phoneVerification";
import { adapter as clientAdapter, selected as clientSelected } from "./extensions/phoneVerificationClient";

export const phoneVerificationBackendStatus: BackendStatus = {
  port: "phoneVerification",
  selected,
  isConfigured: () => adapter.isConfigured(),
};

export const phoneVerificationClientBackendStatus: BackendStatus = {
  port: "phoneVerification",
  selected: clientSelected,
  isConfigured: () => clientAdapter.isConfigured(),
};
