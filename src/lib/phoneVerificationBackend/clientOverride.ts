// src/lib/phoneVerificationBackend/clientOverride.ts
// 画面の側の差し替え口: 呼び手は getPhoneVerificationClientAdapter() で選んだ実装を得る。テストは setPhoneVerificationClientAdapterOverride で fake を入れる(null で戻す)

import { createBackendOverride } from "@/lib/backends";

import type { PhoneVerificationClientAdapter } from "./adapter";
import { adapter } from "./extensions/phoneVerificationClient";

const slot = createBackendOverride<PhoneVerificationClientAdapter>(() => adapter);

/** 選択表が選んだ実装(差し替え中はそれ)。操作は .bind(server) で得る */
export const getPhoneVerificationClientAdapter = slot.get;
/** テスト用。null で既定に戻す */
export const setPhoneVerificationClientAdapterOverride = slot.set;
