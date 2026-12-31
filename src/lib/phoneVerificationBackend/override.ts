// src/lib/phoneVerificationBackend/override.ts
// サーバーの側の差し替え口: 呼び手は getPhoneVerificationAdapter() で選んだ実装を得る。テストは setPhoneVerificationAdapterOverride で fake を入れる(null で戻す)

import { createBackendOverride } from "@/lib/backends";

import type { PhoneVerificationAdapter } from "./adapter";
import { adapter } from "./extensions/phoneVerification";

const slot = createBackendOverride<PhoneVerificationAdapter>(() => adapter);

/** 選択表が選んだ実装(差し替え中はそれ)。操作は .bind(store) で得る */
export const getPhoneVerificationAdapter = slot.get;
/** テスト用。null で既定に戻す */
export const setPhoneVerificationAdapterOverride = slot.set;
