// src/domains/core/user/services/server/pauseResume.ts
//
// 休会(active → inactive)と復帰(inactive → active)の状態を書く user の入口(accountLifecycle の pause / reactivate が呼ぶ)。
// 状態・状態の履歴(節目 statusChanged)を節目の TX で書く。どの状態から休会・復帰できるかの判定と監査(user.paused /
// user.reactivated)は呼び手の業務の決まりなので呼び手に残す(同じ TX に載せるなら tx を渡す)

import type { User } from "@/domains/core/user/entities";
import type { UserStatus } from "@/domains/core/user/types";
import type { DbTransaction } from "@/lib/crud/server";

import { withUserLifecycleTransaction } from "./lifecycle";
import { writeStatusTransition } from "./statusTransition";

export type PauseResumeInput = {
  userId: string;
  /** 書く前の状態(呼び手が読んで判定した値) */
  fromStatus: UserStatus;
  /** 呼び手の TX(一番外は withUserLifecycleTransaction で開いてあること)。省略 = ここで節目の TX を開く */
  tx?: DbTransaction;
};

/** 休会にする(inactive、trigger self_pause)。書いた後の行を返す */
export async function pauseUser({ userId, fromStatus, tx }: PauseResumeInput): Promise<User> {
  return withUserLifecycleTransaction(tx, (trx) =>
    writeStatusTransition({ userId, fromStatus, toStatus: "inactive", trigger: "self_pause", tx: trx }),
  );
}

/** 復帰させる(active、trigger self_reactivate)。書いた後の行を返す */
export async function reactivateUser({ userId, fromStatus, tx }: PauseResumeInput): Promise<User> {
  return withUserLifecycleTransaction(tx, (trx) =>
    writeStatusTransition({ userId, fromStatus, toStatus: "active", trigger: "self_reactivate", tx: trx }),
  );
}
