// src/domains/core/auth/types/connectionEvent.ts
// 提供元の出来事の増設点 connectionEvents(auth.connectionEvents、D54 (6) D55 D61 (4))の項目の型。
// 項目 = <ドメイン>/plugs/connectionEvents/<名前>.ts の export const item(0 個以上)。出来事の概念を持つドメインに置く
// (友だちの状態 = 通知の許可の状態 = auth、グループの記録 = それを使うドメイン)。
// 受け口 /api/webhook/[provider] が署名を確かめ受け取りを記録した出来事を、提供元 × 種類が合う項目へ並びの順に渡す
// (読み手 services/server/connections/events/dispatch.ts。門番で閉じたドメインの項目は外す)。
// 1 つの出来事は 1 つの取引: 項目が投げたら取引ごと巻き戻り、受け取りは未処理のまま後で流し直す(上限まで)。外への副作用は enqueueOutbox(tx, …) だけ

import type { ConnectionEvent } from "@/lib/authBackend/points";
import type { DbTransaction } from "@/lib/crud/server";

/** 出来事の主の身元(subject が無い・知らない外部アカウントなら null) */
export type ConnectionEventIdentity = {
  /** auth_identities の id */
  id: string;
  userId: string;
  issuer: string;
  subject: string;
};

/** 項目へ渡す文脈 */
export type ConnectionEventContext = {
  /** 提供元の項目の名前(受け口の [provider]) */
  provider: string;
  /** 提供元の項目が解いた出来事(payload は提供元の形のまま) */
  event: ConnectionEvent;
  /** 出来事の主の身元。主の無い出来事(グループへの参加など)・この場に身元の無い外部アカウントは null */
  identity: ConnectionEventIdentity | null;
  /** identity の利用者(identity が null なら null) */
  userId: string | null;
  /** 受け取りの記録(provider_event_receipts)の id */
  receiptId: string;
};

/** 増設点 connectionEvents の項目 */
export type ConnectionEventHandler = {
  /** 提供元の項目の名前(line …) */
  provider: string;
  /** 受ける出来事の種類(提供元の語: LINE の follow・unfollow・message・join …) */
  kinds: readonly string[];
  /** 出来事 1 つを処理する(受け口・後で流す側の取引の中)。身元の無い出来事にも呼ばれる(要らなければ何もしない) */
  handle(ctx: ConnectionEventContext, tx: DbTransaction): Promise<void>;
};
