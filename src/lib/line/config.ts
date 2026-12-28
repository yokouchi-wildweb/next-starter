// src/lib/line/config.ts
//
// LINE の設定(既定 + 上書き)。上書きは src/config/lib/line.config.ts(@lib-config/line)の 1 ファイル。
// 置き方: src/lib/README.md「設定の届け方」。合成: @/lib/defineConfig
// - 値は呼んだ時に読む関数で受ける(読み込み時には読まない。友だち追加の URL だけはそのままの値): LINE ログインのチャネル(提供元の項目 plugs/connectionProviders/line.ts が使う)の
//   ID と秘密・提供者の ID、Messaging API のチャネルのアクセストークンと秘密、LIFF ID、公式アカウントの友だち追加の URL。読み口は ./channels.ts
// - lib の中では env を読まない(読むのは上書きのファイルだけ)。空・undefined = 未設定

import { defineConfig, type OverrideOf } from "@/lib/defineConfig";
import override from "@lib-config/line";

export type LineConfig = {
  /** LINE ログインのチャネル ID(ID トークンの aud)を返す。空・undefined = 未設定 */
  loginChannelId: () => string | undefined;
  /** LINE ログインのチャネルシークレット(コードの交換に使う)を返す。空・undefined = 未設定 */
  loginChannelSecret: () => string | undefined;
  /**
   * LINE の提供者(プロバイダー)の ID を返す。空・undefined = 未設定(ログインの項目は出ない)。
   * LINE の利用者 ID(sub)は提供者ごとに違うので、身元の発行元の字面に入れて範囲を示す(D97 D106、lineIssuer)
   */
  providerId: () => string | undefined;
  /** Messaging API のチャネルのアクセストークン(push・reply・multicast・broadcast)を返す。空・undefined = 未設定(送ると投げる) */
  messagingChannelAccessToken: () => string | undefined;
  /** Messaging API のチャネルの秘密(webhook の署名)を返す。空・undefined = 未設定(webhook は受けない) */
  messagingChannelSecret: () => string | undefined;
  /** LIFF アプリの ID を返す(任意)。空・undefined = 未設定 */
  liffId: () => string | undefined;
  /**
   * 公式アカウント(Messaging API のチャネル)の友だち追加の URL(例 https://line.me/R/ti/p/@<ベーシック ID>)。秘密ではないので値をそのまま書く(関数ではない:
   * 上書きのファイルの関数は env を読む物だけ)。空・undefined = 未設定(通知設定の LINE の欄で友だちでない人に案内の文だけを出し、ボタンを出さない)
   */
  friendAddUrl: string | undefined;
};

const defaults: LineConfig = {
  loginChannelId: () => undefined,
  loginChannelSecret: () => undefined,
  providerId: () => undefined,
  messagingChannelAccessToken: () => undefined,
  messagingChannelSecret: () => undefined,
  liffId: () => undefined,
  friendAddUrl: undefined,
};

export const lineConfigDef = defineConfig(defaults, { label: "line" });

/** 上書きのファイルの型(`export default { ... } satisfies LineOverride`) */
export type LineOverride<E extends object = Record<never, never>> = OverrideOf<typeof lineConfigDef, E>;

/** 合成済みの設定(読み込み時に 1 回作る。鍵の関数はここでは呼ばない) */
export const lineConfig: LineConfig = lineConfigDef.compose(override);
