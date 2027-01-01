// src/domains/core/user/services/server/statusTransition.ts
//
// users.status を書く user の内部の道(changeStatus・pauseUser・reactivateUser が通る)。
// withdrawUser は論理削除の後の行も書くので(softDelete が先に deletedAt を入れる)、論理削除済みを外す userBase を通らず自分で書く。
// 状態(と一緒に書く列)を呼び手の TX で書き、状態の履歴と節目 statusChanged(recordStatusTransition)を同じ TX で行う。
// 呼び手の一番外の TX は withAfterCommit で開いてあること。userService には出さない(外の呼び手は名前のあるサービスを使う)

import type { User, UserStatusTransitionTrigger } from "@/domains/core/user/entities";
import type { UserStatus } from "@/domains/core/user/types";
import type { DbTransaction } from "@/lib/crud/server";

import { recordStatusTransition } from "./statusHistory";
import { userBase } from "./userBase";

export type WriteStatusTransitionInput = {
  userId: string;
  /** 書く前の状態(toStatus と同じなら履歴と statusChanged は no-op) */
  fromStatus: UserStatus;
  toStatus: UserStatus;
  trigger: UserStatusTransitionTrigger;
  /** 状態と一緒に書く列(例: ロック解除のカウンタのリセット) */
  columns?: Partial<User>;
  tx: DbTransaction;
};

/** 状態を書き、履歴と節目 statusChanged まで行って、書いた後の行を返す */
export async function writeStatusTransition({
  userId,
  fromStatus,
  toStatus,
  trigger,
  columns,
  tx,
}: WriteStatusTransitionInput): Promise<User> {
  const updated = await userBase.update(userId, { ...columns, status: toStatus } as Partial<User>, tx);
  const freed = await recordStatusTransition({ userId, fromStatus, toStatus, trigger, tx });
  return { ...updated, ...freed };
}
