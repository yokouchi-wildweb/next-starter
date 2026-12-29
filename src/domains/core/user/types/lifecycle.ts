// src/domains/core/user/types/lifecycle.ts
// 利用者の節目の受け口 userLifecycle の項目と出来事の型(D30・D31)。項目 = <ドメイン>/plugs/userLifecycle/<名前>.ts の export const item。
// 節目 1 つ = 場面 1 つ(lib/scenes、名前 "user.<節目>")。走らせ手: services/server/lifecycle/(runUserLifecycle → runSceneItems、一番外の TX は withAfterCommit(@/lib/drizzle))

import type { DbTransaction } from "@/lib/crud/server";

/** 利用者を作った道(D111 (b): メールも外部ログインも本登録フォームの送信 = signup の 1 か所で作る) */
export type UserLifecycleVia = "signup" | "demo" | "seed" | "admin";

/** 本登録フォームで作った時の入口と本人確認の方法(登録の券から。via signup の時だけ) */
export type UserLifecycleSignup = {
  /** 入口(signup・entry・login …、auth の登録の券の entry) */
  entry: string;
  /** 本人確認の方法(email = 確かめのリンク / 外部の提供元の項目の名前) */
  method: string;
};

/** どの節目の出来事にもある欄(作った道 via は作った時だけ分かるので created の出来事だけが持つ) */
export type UserLifecycleEventBase = {
  userId: string;
  isDemo: boolean;
};

/** 変わったことを知らせる属性 */
export type UserLifecycleAttribute = "name" | "email" | "phoneNumber" | "role";

/** 節目ごとの出来事 */
export type UserLifecycleEvents = {
  /** 作られた後(via = 作った道) */
  created: UserLifecycleEventBase & { via: UserLifecycleVia; signup?: UserLifecycleSignup };
  /** 状態の遷移の後(recordStatusTransition と同じ単位: 退会・休会・復帰・ロック・BAN・本登録) */
  statusChanged: UserLifecycleEventBase & { from: string | null; to: string; trigger: string };
  /** 名前・メール・電話・ロールの変更の後 */
  attributesChanged: UserLifecycleEventBase & { changed: UserLifecycleAttribute[] };
  /** 退会・ソフトデリートの後片付け */
  cleanup: UserLifecycleEventBase;
  /** 物理削除の直前(FK の cascade の前) */
  hardDeleting: UserLifecycleEventBase;
};

export type UserLifecycleMilestone = keyof UserLifecycleEvents;

/**
 * 1 つの節目での処理の 2 段
 * - tx: 同じ TX の中(派生の行・同じ DB の付帯データ。外部への副作用は enqueueOutbox に積むだけ)
 * - afterCommit: 一番外のコミットの後、tx なし(失ってよい物だけ: キャッシュのタグ・印・計測)。失敗は記録して続ける
 */
export type UserLifecycleStage<E> = {
  tx?: (event: E, tx: DbTransaction) => Promise<void>;
  afterCommit?: (event: E) => Promise<void>;
};

/** 受け口 userLifecycle の項目 */
export type UserLifecycleItem = {
  /**
   * 必須(既定なし): true = tx の段で投げると TX ごと戻る。false = 項目ごとの savepoint で包み、失敗はそこだけ戻して記録し続ける
   * (その項目の afterCommit の段と中で積んだ確定の後の処理は捨てる)
   */
  required: boolean;
  /** 閉じたドメインの項目は false を返す(省略 = 常に走る。受け口は門番を掛けずに読む) */
  enabled?: () => boolean;
} & { [M in UserLifecycleMilestone]?: UserLifecycleStage<UserLifecycleEvents[M]> };
