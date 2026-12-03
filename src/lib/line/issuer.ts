// src/lib/line/issuer.ts
// LINE の身元の発行元(D97 D106)= "https://access.line.me#provider=<LINE の提供者の ID>"。LINE の sub は提供者ごとに違うので範囲を字面に入れる。
// 提供元の項目(plugs/connectionProviders/line.ts)と 02-4 の埋め戻し(ドメイン認証)が同じこの関数を読む。
// 提供者の ID は lib の設定(src/config/lib/line.config.ts の providerId、env LINE_PROVIDER_ID)を呼んだ時に読む

import { lineConfig } from "./config";
import { lineIssuerOf } from "./connectionProvider";

/** LINE の身元の発行元。提供者の ID が未設定なら null(LINE の項目は出ず、LINE の身元は作れない) */
export function lineIssuer(): string | null {
  const providerId = lineConfig.providerId();
  return providerId ? lineIssuerOf(providerId) : null;
}
