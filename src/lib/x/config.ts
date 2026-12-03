// src/lib/x/config.ts
//
// X の設定(既定 + 上書き)。上書きは src/config/lib/x.config.ts(@lib-config/x)の 1 ファイル。
// 置き方: src/lib/README.md「設定の届け方」。合成: @/lib/defineConfig
// - X の提供元の項目(plugs/connectionProviders/x.ts)の OAuth 2.0 のクライアント: ID と秘密は呼んだ時に読む関数で受ける(読み込み時には読まない)
// - 空・undefined = 未設定(項目は出ない)。投稿・メディアなどの古い入口の値は今は ./env.ts(process.env を直に読む古い形)

import { defineConfig, type OverrideOf } from "@/lib/defineConfig";
import override from "@lib-config/x";

export type XConfig = {
  /** OAuth 2.0 のクライアント ID を返す。空・undefined = 未設定 */
  oauthClientId: () => string | undefined;
  /** OAuth 2.0 のクライアントシークレット(コードの交換・取り消しに使う)を返す。空・undefined = 未設定 */
  oauthClientSecret: () => string | undefined;
};

const defaults: XConfig = {
  oauthClientId: () => undefined,
  oauthClientSecret: () => undefined,
};

export const xConfigDef = defineConfig(defaults, { label: "x" });

/** 上書きのファイルの型(`export default { ... } satisfies XOverride`) */
export type XOverride<E extends object = Record<never, never>> = OverrideOf<typeof xConfigDef, E>;

/** 合成済みの設定(読み込み時に 1 回作る。鍵の関数はここでは呼ばない) */
export const xConfig: XConfig = xConfigDef.compose(override);
