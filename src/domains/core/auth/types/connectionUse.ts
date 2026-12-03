// src/domains/core/auth/types/connectionUse.ts
// 用途の増設点 connectionUses(auth.connectionUses、D54 (2)(3))の項目の型。項目 = <ドメイン>/plugs/connectionUses/<名前>.ts の export const use(名前 = ファイル名)。
// 用途 = 外部の提供元とのつながりを何に使うか(login = auth、notify = messaging、api = userXProfile …)。項目は用途の概念を持つドメインに置く。
// 提供元の項目(lib authBackend の connectionProviders)と組になる: 提供元 × 用途の要求(範囲・提供元の値)を作るのはどちらか片方だけ
// (提供元の uses に並ぶ = 提供元の buildRequest、用途の requests[提供元] = 用途の側。両方・どちらも無い有効な組は読み手 catalog が投げる)。
// 再認証の欄は持たない(D112: 用途を足す = そのつなぐ認証そのもの、外すのはログイン中のセッションだけ)

import type { ConnectionRequest } from "@/lib/authBackend/points";
import type { DbTransaction } from "@/lib/crud/server";

/** 用途の許可を出した・外した時に項目へ渡す文脈 */
export type ConnectionUseContext = {
  userId: string;
  /** 提供元の項目の名前(項目のファイル名) */
  provider: string;
  /** 身元の発行元と subject(D4) */
  issuer: string;
  subject: string;
};

/** 許可を出した時の文脈: 提供元が届けた情報(received、鍵は提供元の項目が決める)と、その許可の提供元の状態を書く口(D55: 友だちの状態など) */
export type ConnectionUseGrantedContext = ConnectionUseContext & {
  /** つなぐ認証で提供元が届けた情報(求める情報に依らず全部。保存するのは auth の情報の入れ物の方) */
  received: Readonly<Record<string, unknown>>;
  /** この許可の行の provider_state を書く(同じ取引) */
  setProviderState(state: Record<string, unknown>): Promise<void>;
};

/** 用途の許可を外した理由 */
export type ConnectionUseRemovedReason = "user" | "admin" | "provider" | "withdrawn";

/** 増設点 connectionUses の項目 */
export type ConnectionUseItem = {
  /** 用途の名前(項目のファイル名と同じ。提供元の uses・設定 connections の鍵と同じ字面) */
  name: string;
  /** 画面に出す用途の名前(つないでいるアカウントの画面。省略 = name) */
  label?: string;
  /** 求める情報の既定(提供元が届けた情報 received の鍵: OIDC の標準の名前か「提供元:名前」)。設定 connections の info が上書く */
  infoAsked: readonly string[];
  /** 鍵の枠(提供元の keySlots の名前)。鍵を持たない用途は "none" */
  keyStorage: readonly string[] | "none";
  /** 1 人がこの用途でつなげる身元の数の上限(省略 = 上限なし) */
  perPersonLimit?: number;
  /**
   * 用途の側で作る提供元 × 用途の要求(鍵 = 提供元の項目の名前)。提供元が uses にこの用途を並べる組には書かない(片方だけ)。
   * 上流の用途の項目は書かない(上流の組は提供元の項目が作る)
   */
  requests?: Readonly<Record<string, ConnectionRequest>>;
  /** 許可を出した時(つなぐ道の本体の取引の中)。外への副作用は enqueueOutbox(tx, …) だけ。提供元の状態の種は ctx.setProviderState */
  granted(ctx: ConnectionUseGrantedContext, tx: DbTransaction): Promise<void>;
  /** 許可を外した時(外す道の本体の取引の中、許可の行と provider_state は消えた後)。外への副作用は enqueueOutbox(tx, …) だけ */
  removed(ctx: ConnectionUseContext, reason: ConnectionUseRemovedReason, tx: DbTransaction): Promise<void>;
};
