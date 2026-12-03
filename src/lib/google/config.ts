// src/lib/google/config.ts
//
// Google の設定(既定 + 上書き)。上書きは src/config/lib/google.config.ts(@lib-config/google)の 1 ファイル。
// 置き方: src/lib/README.md「設定の届け方」。合成: @/lib/defineConfig
// - Google の提供元の項目(plugs/connectionProviders/google.ts)の OAuth のクライアント: ID と秘密は呼んだ時に読む関数で受ける(読み込み時には読まない)
// - lib の中では env を読まない(読むのは上書きのファイルだけ)。空・undefined = 未設定(項目は出ない)

import { defineConfig, type OverrideOf } from "@/lib/defineConfig";
import override from "@lib-config/google";

export type GoogleConfig = {
  /** OAuth のクライアント ID(ID トークンの aud)を返す。空・undefined = 未設定 */
  oauthClientId: () => string | undefined;
  /** OAuth のクライアントシークレット(コードの交換に使う)を返す。空・undefined = 未設定 */
  oauthClientSecret: () => string | undefined;
};

const defaults: GoogleConfig = {
  oauthClientId: () => undefined,
  oauthClientSecret: () => undefined,
};

export const googleConfigDef = defineConfig(defaults, { label: "google" });

/** 上書きのファイルの型(`export default { ... } satisfies GoogleOverride`) */
export type GoogleOverride<E extends object = Record<never, never>> = OverrideOf<typeof googleConfigDef, E>;

/** 合成済みの設定(読み込み時に 1 回作る。鍵の関数はここでは呼ばない) */
export const googleConfig: GoogleConfig = googleConfigDef.compose(override);
