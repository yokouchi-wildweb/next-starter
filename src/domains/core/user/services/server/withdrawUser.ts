// src/domains/core/user/services/server/withdrawUser.ts
//
// 利用者を退会済み(withdrawn)にする user の 1 つの入口(本人の退会 accountLifecycle の withdraw・管理のソフトデリート)。
// 状態の書き込み・状態の履歴(節目 statusChanged)・節目 cleanup(他ドメインの後片付け、受け口 userLifecycle)を呼び手の TX で行う。
// 呼び手の一番外の TX は withUserLifecycleTransaction で開いてあること

import { eq } from "drizzle-orm";

import type { User, UserStatusTransitionTrigger } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import type { UserStatus } from "@/domains/core/user/types";
import { getPublicColumns, type DbTransaction } from "@/lib/crud/server";

import { lifecycleBaseOf, runUserLifecycle } from "./lifecycle";
import { recordStatusTransition } from "./statusHistory";
import { userBase } from "./userBase";

export type WithdrawUserInput = {
  userId: string;
  /** 書く前の状態(すでに withdrawn なら履歴と statusChanged は no-op、cleanup は走る) */
  fromStatus: UserStatus;
  trigger: UserStatusTransitionTrigger;
  tx: DbTransaction;
};

/** 退会済みにして後片付けまで行い、書いた後の行を返す */
export async function withdrawUser({ userId, fromStatus, trigger, tx }: WithdrawUserInput): Promise<User> {
  const [user] = (await tx
    .update(UserTable)
    .set({ status: "withdrawn", updatedAt: new Date() })
    .where(eq(UserTable.id, userId))
    .returning(getPublicColumns(UserTable))) as User[];
  userBase.invalidateRequestMemo();

  await recordStatusTransition({ userId, fromStatus, toStatus: "withdrawn", trigger, tx });
  await runUserLifecycle("cleanup", lifecycleBaseOf(user), tx);

  return user;
}
