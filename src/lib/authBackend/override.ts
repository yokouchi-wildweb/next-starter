// src/lib/authBackend/override.ts
// 口 auth の差し替え口: 呼び手は getAuthAdapter() で選んだ実装を得る。テストは setAuthAdapterOverride で fake を入れる(null で戻す)

import { createBackendOverride } from "@/lib/backends";

import type { AuthAdapter } from "./adapter";
import { adapter } from "./extensions/auth";

const slot = createBackendOverride<AuthAdapter>(() => adapter);

/** 選択表が選んだ実装(差し替え中はそれ)。操作は .bind(store) で得る */
export const getAuthAdapter = slot.get;
/** テスト用。null で既定に戻す */
export const setAuthAdapterOverride = slot.set;
