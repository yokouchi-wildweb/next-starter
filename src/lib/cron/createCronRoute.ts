// src/lib/cron/createCronRoute.ts
// cron エンドポイントを作るための共通ファクトリ
//
// 全ての /api/cron/* ルートはこのファクトリを使うことで、
// 認証・ログ・エラーハンドリング・レスポンス形式を統一する。
//
// 定期タスクは同じフォルダの task.ts に定義を置き、route.ts は wiring の createCronTaskRoute で 1 行にする
// （wiring が門番の判定を gate に結ぶ。route.ts からこのファイルの値を直接 import しない: lint cron-route-via-wiring）:
// ```ts
// // src/app/api/cron/expire-pending-purchases/route.ts
// import { createCronTaskRoute } from "@/wiring/cronRoute";
// import { cronTask } from "./task";
//
// export const GET = createCronTaskRoute(cronTask);
// ```

import { NextResponse, connection } from "next/server";
import { runAsSystem } from "@/lib/audit/server";
import { runWithCacheTags } from "@/lib/cacheTags/server";
import { allowFrozenWrites, runWithEntryKicks, runWithWriteFreeze, WriteFrozenError } from "@/lib/drizzle";
import { verifyCronRequest } from "./auth";
import { skipsForMaintenance, type CronMaintenanceDeclaration, type CronMaintenanceLevel } from "./maintenance";
import type { CronTaskDefinition } from "./types";
import { cronTaskPath } from "./vercelCrons";

export type CronHandler<T extends Record<string, unknown> = Record<string, unknown>> = () => Promise<T>;

/**
 * 機能の門の判定（省略可の依存）。lib は門番を読まないので、wiring（src/wiring/cronRoute.ts）が門番の gate.path で結ぶ。
 * 住所はタスクの名前から組んだ `/api/cron/<name>`（門番が task の読むドメインの開閉で閉じる）
 */
export type CronRouteGate = {
  /** その住所の機能が閉じているか */
  isClosed: (pathname: string) => boolean;
};

/** 失敗したタスクの記録の文脈。headers は送り先へだけ(既定の記録には書かない) */
export type CronServerErrorInput = {
  path: string;
  method: string;
  headers: Record<string, string>;
  requestId: string;
  /** タスク名 */
  name: string;
  durationMs: number;
};

/**
 * メンテナンスの判定（省略可の依存）。lib は設定を読まないので、点 cronMaintenance の項目(上流は setting が差す)を wiring（src/wiring/cronRoute.ts）が結ぶ
 */
export type CronRouteMaintenance = {
  /** 今のメンテナンスの段。期間の外なら null（飛ばすかを決める時だけ読む。"always" のタスクでは読まない） */
  activeLevel: () => Promise<CronMaintenanceLevel | null>;
};

/** 点 cronMaintenance の項目(./extensionPoints.ts。上流は setting が差す) */
export type CronMaintenancePlug = {
  deps: CronRouteMaintenance;
};

export type CreateCronRouteDeps = {
  gate?: CronRouteGate;
  /** メンテナンスの口。省略時 = メンテナンスで飛ばさない */
  maintenance?: CronRouteMaintenance;
  /** 失敗の記録の口(結ぶのは src/wiring。throw しない Promise)。省略時 = 下の JSON の error 行 */
  onServerError?: (error: unknown, input: CronServerErrorInput) => Promise<void>;
};

export type CreateCronRouteOptions<T extends Record<string, unknown>> = {
  /**
   * タスク名。ログ出力と運用観察に利用される。
   * 例: "expire-pending-purchases"
   */
  name: string;
  /**
   * 実行本体。成功時にはレスポンス JSON にマージされる。
   * throw した場合は 500 で返される（スケジューラ側でリトライ可能）。
   */
  handler: CronHandler<T>;
  /**
   * 機能以外の追加の実行条件（機能の入切は gate が住所から判定する）。false なら handler を呼ばずに
   * 200 { ok: true, skipped: true, reason: "disabled" } を返す。省略時は常に有効。
   */
  enabled?: () => boolean;
  /** メンテナンス中も走らせる宣言（CronTaskDefinition の maintenance と同じ）。省略時 = 期間中は飛ばす */
  maintenance?: CronMaintenanceDeclaration;
};

/**
 * cron API ルートハンドラを生成する
 *
 * - GET メソッドハンドラとして export できる形を返す
 * - 最初の文で connection() を待つ（cacheComponents の build で早期 return が焼き付かないため。off では何も変えない）
 * - 認証失敗: 401
 * - 機能が閉じている（deps.gate が `/api/cron/<name>` を閉と答えた）: 200 { ok: true, skipped: true, reason: "closed" }
 * - 追加の条件が false: 200 { ok: true, skipped: true, reason: "disabled" }
 * - メンテナンスの期間（deps.maintenance が段を答え、宣言がその段で走らない: 通常は "pass" / "always" だけ、厳しいは "always" だけ走る）:
 *   200 { ok: true, skipped: true, reason: "maintenance" }
 * - 実行成功: 200 { ok: true, ...result }
 * - 実行失敗: 500 { ok: false, error }。記録は口（deps.onServerError）があればその 1 行、無ければ JSON の error 行
 *
 * ログは常に stdout に JSON で出す（Vercel / Datadog 等でパース可能）。
 */
export function createCronRoute<T extends Record<string, unknown> = Record<string, unknown>>(
  options: CreateCronRouteOptions<T>,
  deps: CreateCronRouteDeps = {},
) {
  return async (req: Request): Promise<Response> => {
    // 本物のリクエストが来てから動く印。cacheComponents の build は request を読む前に返す 200（closed / disabled）を
    // 静的な応答に焼き付けるので、認証・門・追加の条件より前に置く。cacheComponents off では何も変えない
    await connection();
    if (!verifyCronRequest(req)) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    // 閉じた機能のタスクの住所は proxy が先に 404 にする。ここは proxy を通らない呼び出しの安全網
    if (deps.gate?.isClosed(cronTaskPath(options.name))) {
      console.log(JSON.stringify({ level: "info", scope: "cron", task: options.name, ok: true, skipped: true, reason: "closed" }));
      return NextResponse.json({ ok: true, skipped: true, reason: "closed" });
    }

    if (options.enabled && !options.enabled()) {
      console.log(JSON.stringify({ level: "info", scope: "cron", task: options.name, ok: true, skipped: true, reason: "disabled" }));
      return NextResponse.json({ ok: true, skipped: true, reason: "disabled" });
    }

    // メンテナンス中は飛ばす（段は閉・無効でない時に 1 回だけ読む）。止めてはいけないタスクは "pass" / "always" を宣言する。
    // 厳しい段で走る "always" のタスクは DB の凍結の中・凍結の許し("always-route")の中で走る(@/lib/drizzle)
    const level = deps.maintenance ? await deps.maintenance.activeLevel() : null;
    if (skipsForMaintenance(options.maintenance, level)) {
      console.log(JSON.stringify({ level: "info", scope: "cron", task: options.name, ok: true, skipped: true, reason: "maintenance" }));
      return NextResponse.json({ ok: true, skipped: true, reason: "maintenance" });
    }

    /** 厳しい段は凍結の中・凍結の許しの中で走らせる(失敗の記録も同じ範囲: 送り先の DB の書き込みは runLossyWrite の通り) */
    const inScope = <R>(fn: () => Promise<R>): Promise<R> =>
      level === "strict" ? runWithWriteFreeze({ strict: true }, () => allowFrozenWrites("always-route", fn)) : fn();
    const startedAt = Date.now();
    // 監査の文脈は入口が敷く(D211): 予定の cron はここ、pnpm task は runner、リクエストは routeFactory。
    // ドメインの関数は runAsSystem を呼ばない(入れ子でも安全だが、包む所を 1 つにする)
    const requestId = crypto.randomUUID();
    try {
      // 共有の読みのキャッシュタグ(cacheTags)の範囲も入口が敷く: タスクの書き込みが積んだキャッシュタグを終わりにまとめて消す
      const result = await inScope(() => runAsSystem(() => runWithEntryKicks(() => runWithCacheTags(() => options.handler())), { requestId }));
      const durationMs = Date.now() - startedAt;
      console.log(
        JSON.stringify({ level: "info", scope: "cron", task: options.name, ok: true, requestId, durationMs, ...result }),
      );
      return NextResponse.json({ ok: true, ...result });
    } catch (error) {
      const durationMs = Date.now() - startedAt;
      // 厳しい段で DB の層が断った書き込み(走り出した後に段が変わった時等): 失敗にせず、メンテナンスで止まったと答える
      if (error instanceof WriteFrozenError) {
        console.log(
          JSON.stringify({ level: "info", scope: "cron", task: options.name, ok: true, skipped: true, reason: "maintenance", stoppedMidRun: true, requestId, durationMs }),
        );
        return NextResponse.json({ ok: true, skipped: true, reason: "maintenance" });
      }
      const message = error instanceof Error ? error.message : String(error);
      if (deps.onServerError) {
        await inScope(() =>
          deps.onServerError!(error, {
            path: new URL(req.url).pathname,
            method: req.method,
            headers: Object.fromEntries(req.headers),
            requestId,
            name: options.name,
            durationMs,
          }),
        );
      } else {
        console.error(
          JSON.stringify({ level: "error", scope: "cron", task: options.name, ok: false, requestId, durationMs, error: message }),
        );
      }
      return NextResponse.json({ ok: false, error: message }, { status: 500 });
    }
  };
}

/**
 * task.ts のタスク定義から cron API ルートハンドラを生成する（createCronRoute の薄いラッパー）
 */
export function createCronTaskRoute<T extends Record<string, unknown>>(
  task: CronTaskDefinition<T>,
  deps: CreateCronRouteDeps = {},
) {
  return createCronRoute<T>({ name: task.name, handler: task.run, enabled: task.enabled, maintenance: task.maintenance }, deps);
}
