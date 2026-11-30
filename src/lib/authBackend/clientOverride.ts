// src/lib/authBackend/clientOverride.ts
// 口 auth の画面の側(選ぶ点 authClient)の差し替え口: 呼び手は getAuthClientAdapter() で選んだ実装を得る。テストは setAuthClientAdapterOverride で fake を入れる(null で戻す)

import { createBackendOverride } from "@/lib/backends";

import type { AuthClientAdapter } from "./clientAdapter";
import { adapter } from "./extensions/authClient";

const slot = createBackendOverride<AuthClientAdapter>(() => adapter);

/** 選択表が選んだ実装(差し替え中はそれ)。操作は .bind(app) で得る */
export const getAuthClientAdapter = slot.get;
/** テスト用。null で既定に戻す */
export const setAuthClientAdapterOverride = slot.set;
