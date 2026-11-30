// src/lib/cron/types.ts
// 定期タスク定義の型。
//
// 1 タスク = 1 フォルダ src/app/api/cron/<name>/ に route.ts と task.ts を置く（一覧ファイルは持たない）。
// task.ts がこの型の値 `cronTask` を export し、route.ts・CLI（pnpm task）・vercel.json の生成が同じ定義を読む。

import type { extensionPoints } from "./extensionPoints";
import type { CronMaintenanceDeclaration } from "./maintenance";

export type CronTaskResult = Record<string, unknown>;

export type CronTaskDefinition<T extends CronTaskResult = CronTaskResult> = {
  /** タスク名 = フォルダ名 = `/api/cron/<name>` と `pnpm task <name>` の名前（ケバブケース） */
  name: string;
  /** 何をするタスクか（`pnpm task --list` に表示される） */
  description: string;
  /**
   * 実行時刻の cron 式（5 フィールド・UTC。例: "* * * * *" = 毎分、"55 14 * * *" = 毎日 JST 23:55）。
   * vercel.json にはこの式がそのまま入る。fork が upstream のタスクの時刻を変える・外すときは同じフォルダの
   * task.override.ts（CronTaskOverride）を使う（task.ts は編集しない）。
   * Vercel Hobby では 1 日 1 回より細かい式を生成時に 1 日 1 回へ直す（src/lib/cron/README.md）。
   */
  schedule: string;
  /**
   * 機能以外の追加の実行条件。false ならルートと `pnpm task` は本体を呼ばずに skipped を返す（vercel.json には載る）。
   * 機能の入切は書かない: タスクの住所 `/api/cron/<name>` を規則の pathPatterns に載せれば、門番が閉じた機能のタスクを
   * route・`pnpm task` で飛ばし、pnpm generate cron が vercel.json から外す（src/lib/cron/README.md）。
   * config だけを見る同期関数にする（DB・外部 I/O に触れない = 無効なときのコストをほぼゼロにするため）。
   * 省略時は常に有効。
   */
  enabled?: () => boolean;
  /**
   * メンテナンス中も走らせる宣言（省略 = メンテナンス中は飛ばす）。
   * 期間中、route と `pnpm task --due` は本体を呼ばずに skipped（reason "maintenance"）を返す。
   * - "pass": 通常の段では走る、厳しい段では飛ばす。飛ばすと取りこぼすタスクが書く（API ルートの maintenance: "pass" と同じ語）
   * - "always": 厳しい段（切り替えの凍結）でも走る。凍結の間も止められないタスクだけ（上流には無い）
   * task.override.ts では変えられない（上書きは配備・CLI の時にだけ読まれ、route は読まない）。fork が上流のタスクを
   * 期間中も走らせたいときは、上流のタスクを task.override.ts の disabled で外し、同じ公開のサービスを呼ぶ自分のタスクに "pass" を書く
   */
  maintenance?: CronMaintenanceDeclaration;
  /**
   * 実行本体。処理はドメイン側に置き、ここでは動的 import で呼ぶだけにする
   * （task.ts を読むだけで DB などの依存を読み込まないため。vercel.json の生成は task.ts を読む）
   */
  run: () => Promise<T>;
};

/**
 * 上書きできる属性ごとの値の型（読み手 ./discover.ts の値の検査の型の側）。どの属性を書けるかは宣言 ./extensionPoints.ts の
 * cronTasks の overrideOf が決める（宣言にあってここに無い鍵は CronTaskOverride の Pick で型エラーになる）
 */
export type CronTaskOverrideValues = {
  /** task.ts の schedule の代わりに使う cron 式（5 フィールド・UTC） */
  schedule: string;
  /** true なら定期実行しない（vercel.json に載らず、pnpm task --due でも動かない。pnpm task <name> の手動実行は可） */
  disabled: boolean;
};

/**
 * fork によるタスクの上書き。src/app/api/cron/<name>/task.override.ts が `cronOverride` として export する。
 * task.override.ts は fork 所有で、upstream は作らない（upstream の task.ts を編集せずに済ませるため）。
 * 書ける鍵は宣言 ./extensionPoints.ts の cronTasks の overrideOf から引く
 */
export type CronTaskOverride = Partial<Pick<CronTaskOverrideValues, (typeof extensionPoints.cronTasks.overrideOf)[number]>>;
