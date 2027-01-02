// src/domains/core/messaging/services/server/sweep/types.ts
//
// 送信の掃き出し・続きを送る・保持の掃除の DB の読み書きの形(テストはメモリの偽物を渡す)。

import type { SQL } from "drizzle-orm";

import type {
  MessageDelivery,
  MessageDeliveryInsert,
  MessageDispatch,
  MessageDispatchInsert,
  MessageEventRowInsert,
  MessageInboxItemInsert,
} from "../../../entities/model";
import type { MessageSendDeps } from "../sendMessage/types";

/** 展開の 1 束の書き込み */
export type ExpansionWrite = {
  rows: MessageDeliveryInsert[];
  patch: Partial<MessageDispatchInsert>;
  /** 入った配達の行から同じ取引で書く内部の事件(delivery.suppressed など) */
  eventsFor?: (created: readonly MessageDelivery[]) => MessageEventRowInsert[];
  /** 全員・ロール宛てのお知らせの共有の 1 行(送信の最初の束で 1 度だけ、D32) */
  inboxItem?: MessageInboxItemInsert;
  /**
   * グループ宛ての固定(D58): 同じ取引で 1 文の INSERT INTO message_dispatch_recipients SELECT … FROM users WHERE
   * (where ∧ 利用できる利用者 ∧ created_at <= createdBefore)。時間の上限(timeoutMs)を超えたら patch の代わりに timeoutPatch
   */
  freeze?: {
    groupId: string;
    where: SQL;
    createdBefore: Date;
    timeoutMs: number;
    timeoutPatch: Partial<MessageDispatchInsert>;
  };
};

/** 送信チャンネルごと・状態ごと・理由ごとの配達の行の数 */
export type DeliveryAggregate = { channel: string; status: string; reason: string | null; count: number }[];

/** 送る時刻を過ぎて残っている配達の行(送信チャンネルごと) */
export type DeliveryBacklog = { channel: string; overdue: number; oldestDueAt: Date }[];

export type MessageSweepStore = {
  /** 予約の時刻が来た送信を processing にする(返値 = 動かした数) */
  activateScheduled: (now: Date, limit: number) => Promise<number>;
  /**
   * 展開の続きがある送信を 1 つ排他で取り(FOR UPDATE SKIP LOCKED)、step の書き込みを同じ取引で入れる。
   * dispatchId を渡すとその送信だけ。取れなければ false
   */
  expandOne: (
    dispatchId: string | null,
    step: (dispatch: MessageDispatch) => Promise<ExpansionWrite>,
  ) => Promise<boolean>;
  /**
   * 送る時刻が来た配達の行を lease で取る(status → sending、locked_until、lock_token)。
   * 取る行 = next_attempt_at <= now かつ status queued | sent かつ lease が無いか切れた行
   */
  claimDue: (params: {
    now: Date;
    limit: number;
    leaseUntil: Date;
    lockToken: string;
    dispatchId?: string;
  }) => Promise<MessageDelivery[]>;
  /** claimDue がいま取れる行の数と一番古い送る時刻(送信チャンネルごと。行の無い送信チャンネルは出ない) */
  countOverdue: (now: Date) => Promise<DeliveryBacklog>;
  /** lock_token が合う時だけ行を書く(lease を失った処理の書き込みを捨てる) */
  /** lock_token が合う時だけ書く。events = その時だけ同じ取引で書く内部の事件 */
  updateClaimed: (
    id: string,
    lockToken: string,
    patch: Partial<MessageDeliveryInsert>,
    events?: readonly MessageEventRowInsert[],
  ) => Promise<void>;
  /** sending のまま lease が切れた行を unknown にする(自動で送り直さない) */
  markStaleSending: (now: Date, limit: number) => Promise<number>;
  findDispatches: (ids: readonly string[]) => Promise<MessageDispatch[]>;
  /** 終えられる送信(processing・展開済み・queued / sending の行が無い) */
  findCompletable: (limit: number, dispatchId?: string) => Promise<MessageDispatch[]>;
  aggregateDeliveries: (dispatchId: string) => Promise<DeliveryAggregate>;
  updateDispatch: (id: string, patch: Partial<MessageDispatchInsert>, events?: readonly MessageEventRowInsert[]) => Promise<void>;
};

/** 保持の掃除の DB の読み書き(1 呼び出し = 1 文・最大 limit 行。送信だけは画像を外すので 1 取引) */
export type MessageRetentionStore = {
  /** maxSeq = 購読の一番遅い印(null = 購読なし)。それより新しい事件は消さない */
  deleteEventsBefore: (cutoff: Date, limit: number, maxSeq: number | null) => Promise<number>;
  /** 配達の body・vars を null にする(行は残す。queued・sending ともう null の行は取らない)。返り値 = null にした行の数 */
  clearDeliveryContentBefore: (cutoff: Date, limit: number) => Promise<number>;
  deleteDeliveriesBefore: (cutoff: Date, limit: number) => Promise<number>;
  /**
   * お知らせが参照せず、processing / scheduled でない送信を消す。消す前に冪等の鍵を移し、送信に結んだお知らせの画像
   * (metadata.inboxImages の値)を台帳から外す(同じ取引。detachedImages = 外した数)
   */
  deleteDispatchesBefore: (cutoff: Date, limit: number) => Promise<{ deleted: number; movedKeys: number; detachedImages: number }>;
  deleteIdempotencyKeysBefore: (cutoff: Date, limit: number) => Promise<number>;
};

export type MessageSweepDeps = MessageSendDeps & { sweepStore: MessageSweepStore; newToken: () => string };
