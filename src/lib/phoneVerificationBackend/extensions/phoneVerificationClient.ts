// 生成物・編集不可: pnpm generate extensions が src/lib/phoneVerificationBackend/extensionPoints.ts・backend-selection.json から生成する
// phoneVerificationClient: 口 phoneVerification の選んだ実装 "firebase"(backend-selection.json)。選ばない実装は読まない

export { adapter } from "../plugs/phoneVerificationClient/firebase";

/** 選択表が選んだ実装の名前 */
export const selected = "firebase" as const;
/** 今の設定の読み方(宣言の select.compat の写し) */
export const compat = {"from":"fixed","value":"firebase"} as const;
