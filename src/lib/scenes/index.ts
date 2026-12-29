// src/lib/scenes/index.ts
// 場面(scene、D250)の型: 場面を起こすドメインが自分の受け口として宣言する形と、差す側の項目の形。走らせ手は ./server
// 場面 = 業務の処理の中の起きる所(例 残高の変更)。項目 = 条件・確定の中の段・確定の後の段・required(D251: 既定なしの必須の鍵)

/** 場面の段: tx = 確定の中(呼び手の取引で書く)/ afterCommit = 一番外の確定の後(失ってよい処理) */
export type SceneStage = "tx" | "afterCommit";

/** 場面の宣言(起こすドメインの受け口が持つ): 名前と、項目が持ってよい段 */
export type SceneDeclaration<E> = {
  /** 場面の名前(within に積む。例 "wallet.balanceChanged") */
  readonly name: string;
  /** 項目が持ってよい段(宣言に無い段を持つ項目は走らせ手が投げる) */
  readonly stages: readonly SceneStage[];
  /** 型だけの印(渡す値の型) */
  readonly __event?: E;
};

/** 項目に走らせ手が渡す付きの値 */
export type SceneMeta = {
  /** 外側で走っている場面の名前の並び(外 → 内)。場面の中から起きた場面を項目が絞る(入れ子は止めない) */
  readonly within: readonly string[];
};

/** 差す側の項目(<ドメイン>/plugs/<場面の点>/<名前>.ts) */
export type SceneItem<E, Tx = unknown> = {
  /** true = tx の段が投げれば元の操作ごと戻す / false = その項目だけ戻して記録し続ける。既定は無い(必ず書く、D251) */
  readonly required: boolean;
  /** 項目の入切(省略 = 入) */
  readonly enabled?: () => boolean;
  /** この出来事で走らせるか(省略 = いつも) */
  readonly when?: (event: E, meta: SceneMeta) => boolean;
  /** 確定の中の段: 呼び手の取引 tx で書く。外への呼び出しは送り箱(enqueueOutbox(tx, …))か sendMessage に tx を渡す */
  readonly tx?: (event: E, tx: Tx, meta: SceneMeta) => Promise<void>;
  /** 確定の後の段: 一番外の確定の後に走る(失敗は記録して続ける、失ってよい処理だけ) */
  readonly afterCommit?: (event: E, meta: SceneMeta) => Promise<void>;
};

/** 走らせ手に渡す一覧の 1 行(label = 記録・印に出す名前。例 "<ドメイン>/<名前>") */
export type SceneEntry<E, Tx = unknown> = { readonly label: string; readonly item: SceneItem<E, Tx> };

/** 場面の宣言を作る(型の印を付けるだけ) */
export function defineScene<E>(declaration: { name: string; stages: readonly SceneStage[] }): SceneDeclaration<E> {
  return declaration;
}
