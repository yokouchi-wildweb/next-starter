// src/lib/routeFactory/createApiRoute.ts

import { NextRequest, NextResponse, connection } from "next/server";

import { routeFactoryConfig } from "./config";
import { runWithAuditContext } from "@/lib/audit/server";
import type { AuditActorType, AuditContext } from "@/lib/audit";
import type { RecaptchaAction } from "@/lib/recaptcha";
import { RECAPTCHA_DEBUG, RECAPTCHA_V2_INTERNALS, RECAPTCHA_V3_INTERNALS, verifyRecaptcha, verifyRecaptchaV2 } from "@/lib/recaptcha/server";
import { BackendNoneSelectedError } from "@/lib/backends";
import { BACKEND_NOT_CONFIGURED_CODE, BACKEND_NOT_SELECTED_CODE, isBackendNotConfiguredError, isDomainError, toDomainErrorBody } from "@/lib/errors";
import { readClientIp, subnetOf } from "@/lib/request";
import { runWithUserDirtyTracking } from "@/lib/userDirty/server";
import { runWithCacheTags } from "@/lib/cacheTags/server";
import { runWithEntryKicks, WriteFrozenError } from "@/lib/drizzle";

import type { RouteGateDeps, RouteMaintenanceDeclaration, RouteRateLimitDeps, RouteServerErrorDeps, RouteUserBase, RouteUserDeps } from "./deps";
import { accessDenialResponse } from "./enforceAccess";
import { maintenanceOutcome, maintenanceStopResponse, runInMaintenanceScope, type RouteMaintenanceCheck } from "./maintenance";
import { resolveRouteUser } from "./routeUser";

/** DomainError 以外の例外で返す汎用メッセージ（内部情報をクライアントへ出さない） */
const INTERNAL_ERROR_MESSAGE = "サーバーでエラーが発生しました";
/** 使わないと選んだ口(選択表の "none")を呼んだ時に返す文言（口の名前は出さない） */
const NOT_SELECTED_MESSAGE = "この機能は利用できません";

/**
 * リクエストヘッダ + session から AuditContext を組み立てる。
 *
 * - actorType:
 *   - session 無し → "system"（未認証経由のサインアップ等）
 *   - session.role に "admin" を含む → "admin"
 *   - それ以外 → "user"
 * - requestId: x-request-id ヘッダ優先、無ければ UUID 発番
 * - ip: readClientIp（@/lib/request。x-vercel-forwarded-for → cf-connecting-ip → x-forwarded-for の先頭 → x-real-ip）
 *
 * 派生ロールが増えた場合の actorType 判定は後方互換性のため寛容（小文字 includes）。
 */
function buildAuditContext(req: NextRequest, session: RouteUserBase | null): AuditContext {
  const ip = readClientIp(req.headers);
  const userAgent = req.headers.get("user-agent") ?? null;
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();

  let actorType: AuditActorType;
  if (!session) {
    actorType = "system";
  } else if (typeof session.role === "string" && session.role.toLowerCase().includes("admin")) {
    actorType = "admin";
  } else {
    actorType = "user";
  }

  return {
    actorId: session?.userId ?? null,
    actorType,
    ip,
    userAgent,
    sessionId: null,
    requestId,
  };
}

/**
 * 操作の種類
 * - read: 読み取り操作（list, get, search）
 * - write: 書き込み操作（create, update, delete）
 */
export type OperationType = "read" | "write";

/**
 * カスタムルート（createApiRoute）のアクセスポリシー（3 語。ページの guard と同じ）。
 * - "public": 未認証でもアクセス可（ctx.user は利用可能なログイン中の利用者か null）
 * - "authenticated": ログイン必須（未認証→401 / 利用停止→403）
 * - { roles?, roleCategories? }: 指定ロール / ロールカテゴリのみ（未認証→401 / 権限不足→403）
 * 「ハンドラで自前に認可する」口は無い。主体はいつも Factory が解き、ハンドラは ctx.user を使う
 * （署名検証の webhook も "public" + ハンドラで署名を確かめる）。
 */
export type RouteAccess = "public" | "authenticated" | { roles?: string[]; roleCategories?: string[] };

/**
 * access ごとの ctx.user の型。
 * "public" は未ログイン・利用できない status なら null、それ以外は必ずいる。
 */
export type ApiRouteUser<A extends RouteAccess = RouteAccess, TUser = RouteUserBase> = A extends "public"
  ? TUser | null
  : TUser;

/**
 * reCAPTCHA検証設定
 */
export type RecaptchaConfig = {
  /** reCAPTCHAアクション名 */
  action: RecaptchaAction;
  /** v3スコア閾値（デフォルト: 設定値） */
  threshold?: number;
  /** v2チャレンジ閾値（デフォルト: 設定値）。v2が有効な場合のみ使用 */
  v2Threshold?: number;
};

/** 認可を除いた共通の設定（Factory どうしで共有する） */
/**
 * 全 Factory 共通の設定。TCategory = レート制限のカテゴリの名前(lib は名前を知らない。wiring がレート制限の持ち主
 * domains/core/rateLimit の RateLimitCategory を渡す、設定の議会 L1.25。既定 string)
 */
export type ApiRouteBaseConfig<TCategory extends string = string> = {
  /** 操作名（ログ・デバッグ用） */
  operation: string;
  /** 操作の種類 */
  operationType: OperationType;
  /**
   * デモユーザーの場合にDB操作をスキップするか
   * - undefined: operationType === "write" の場合に自動スキップ
   * - true: 強制的にスキップ
   * - false: スキップしない（デモでも実行を許可）
   */
  skipForDemo?: boolean;
  /**
   * レート制限カテゴリ
   * 指定するとIPベースのレート制限が適用される
   * カテゴリはレート制限の持ち主 src/domains/core/rateLimit/config.ts が定義する(型は wiring が TCategory で渡す)
   */
  rateLimit?: TCategory;
  /**
   * サブネット単位（IPv4 /24・IPv6 /64）のレート制限カテゴリ
   * 指定すると lib request の subnetOf の値を鍵にレート制限が適用される
   * iCloud Private Relay 等でIPが分散する攻撃に有効
   */
  rateLimitSubnet?: TCategory;
  /**
   * reCAPTCHA v3 検証設定
   * 指定するとリクエストボディのrecaptchaTokenを検証する
   */
  recaptcha?: RecaptchaConfig;
  /**
   * メンテナンスの宣言(D61。HTTP の方法ではなくこの宣言で決まる。方法との組み合わせは lint route-http-export が確かめる)。
   * - 省略: POST・PUT・PATCH・DELETE = 書く経路(期間中 503 + code "maintenance")、GET・HEAD・OPTIONS = 読む経路(止めない)
   * - "pass"(POST 等だけ): 通常の段では通す(バイパスできる利用者も通常の段だけ通る)。厳しい段では止まる。止めると困る経路(ログイン・ログアウト等)
   * - "always": 厳しい段でも通す(DB の凍結の許しの中)。止めると取りこぼす決済の完了・支払いの webhook だけ
   * - { write: "pass" | "stop", display: "page" | "json" }(GET だけ): DB を書く・提供元へ送り出す GET。write = 通常の段で通すか、
   *   display = 止める時にメンテナンスの画面へ 303 か 503 か。厳しい段ではいつも止まる
   * 通常の段ではリポの設定(deps の routeSetting)がこの宣言より先に効く("always" は外せない)。
   * 厳しい段では通した要求も DB の凍結の中で走り、書けば 503(display "page" なら画面へ)。詳細: src/lib/routeFactory/README.md
   */
  maintenance?: RouteMaintenanceDeclaration;
  /**
   * Factory 自身が断った時(回数制限の 429・reCAPTCHA の 403 / 428)に呼ぶ口(省略可)。答えが決まった後・返す前に、
   * 監査の文脈(IP・UA・requestId)の中で待って呼ぶ。口の誤りは記録して飲み込み、答えは変えない(bestEffort)。
   * 例: 登録の API が失敗の理由を audit_logs に残す(auth の signupRejectionRecorder)。lib はドメインを知らない
   */
  onRejected?: (rejection: RouteRejection<TCategory>, req: NextRequest) => Promise<void> | void;
};

/** Factory 自身が断った理由(onRejected に渡す)。identifier = 数えた鍵(IP か、subnetOf のサブネット "a.b.c.0/24"・"a:b:c:d::/64") */
export type RouteRejection<TCategory extends string = string> =
  | { kind: "rateLimit"; scope: "ip" | "subnet"; category: TCategory; identifier: string }
  | { kind: "recaptcha"; version: "v2" | "v3"; outcome: "failed" | "challenge"; error?: string; score?: number };

/**
 * APIルートの設定
 */
export type ApiRouteConfig<A extends RouteAccess = RouteAccess, TStatus extends string = string, TCategory extends string = string> = ApiRouteBaseConfig<TCategory> &
  ApiRouteUserResolutionConfig<A> & {
  /**
   * アクセスポリシー（必須）。createApiRoute が認可を強制する。
   * 型必須のため、宣言し忘れるとコンパイルが通らない（fail-closed by construction）。
   * 詳細: src/lib/routeFactory/README.md
   */
  access: A;
  /**
   * 通過を許可するユーザーステータス。省略時は利用可能な status（USER_AVAILABLE_STATUSES = active のみ）。
   * 「利用制限中でも本人が完了すべき手続き」のルートでのみ明示列挙する。
   * fail-closed: 列挙していないステータスは常に 403（"public" では ctx.user が null）。
   * createMeRoute・ページの守り(guard.ts)の allowStatuses と同じ語彙。
   */
  allowStatuses?: readonly TStatus[];
};

/**
 * 利用者の DB 引きを省く宣言（access "public" のときだけ型で書ける）。
 * - user: "skip": 利用者を解かない（users を読まない）。ctx.user はいつも null
 * - 省略: 今まで通り Factory が 1 回だけ DB 同期で解く
 * 監査の actor とデモ判定は skip でも JWT だけ（DB を引かない）で今まで通り。
 * "authenticated" / roles は書けない（実行時に届いても無視せず 500 route_access_invalid）
 */
export type ApiRouteUserResolutionConfig<A extends RouteAccess> = A extends "public"
  ? { user?: "skip" }
  : { user?: never };

/**
 * APIルートハンドラーのコンテキスト
 */
export type ApiRouteContext<TParams = Record<string, string>, TUser = RouteUserBase | null> = {
  params: TParams;
  /**
   * Factory が 1 回だけ DB 同期で解いた利用者。
   * access "public" では Cookie があり利用可能な status（または allowStatuses）のときだけ非 null。
   * "authenticated" / { roles, roleCategories } では必ずいる。
   */
  user: TUser;
};

/**
 * APIルートハンドラーの型
 */
export type ApiRouteHandler<
  TParams = Record<string, string>,
  TResult = unknown,
  TUser = RouteUserBase | null,
> = (req: NextRequest, ctx: ApiRouteContext<TParams, TUser>) => Promise<TResult>;

/**
 * Next.js App Routerのルートハンドラー型
 */
export type NextRouteHandler<TParams = Record<string, string>> = (
  req: NextRequest,
  context: { params: Promise<TParams> },
) => Promise<Response>;

/**
 * 共通処理の前段で行う認可。拒否なら応答を、許可ならハンドラに渡す値を返す。
 * デモスキップより前に評価し、権限の無いユーザーにデモ成功を返さないようにする。
 */
export type RouteAuthorizer<TParams, TGrant> = (req: NextRequest, params: TParams) => Promise<Response | TGrant>;

/** 前段で返った値が拒否の応答か */
function isDenial(value: unknown): value is Response {
  return value instanceof Response;
}

/** ハンドラの戻り値を応答にする（Response は NextResponse 以外もそのまま返す。他は JSON） */
export function toRouteResponse(result: unknown): Response {
  if (result instanceof Response) return result;
  return NextResponse.json(result ?? null);
}

/** 土台の呼び出しごとの付け足し（Factory が config から外した物） */
export type RouteCoreOptions = {
  /** access "public" の user: "skip"（メンテナンスのバイパスにも利用者を解かない） */
  userResolution?: "skip";
};

/**
 * 全 Factory 共通の土台を作る（利用者の束を結ぶ）。
 * 認可（authorize）は各 Factory が渡す。土台が持つのは監査文脈・メンテナンスの停止・デモスキップ・レート制限・reCAPTCHA・
 * ハンドラ実行（監査文脈と userDirty の中）・応答の生成・エラー整形。
 * 最初の文で connection() を待つ（どの早期 return より前）。門番の口（gate、省略可）があれば次に要求の住所を聞き、
 * 閉なら not_found の 404（主体の解決・認可・ハンドラの前）。
 * メンテナンスの口（maintenance、省略可）があれば、認可の後・デモスキップの前に書く経路を宣言で止め、厳しい段では残りを DB の凍結の中で走らせる（./maintenance.ts）。
 * 想定外の失敗（DomainError 以外と status 500 以上の DomainError）は記録の口（serverError、省略可）へ渡して待つ。
 * 口があればその 1 行が記録（1 失敗 1 行）、無ければ console.error の行。400 番台の DomainError は口へ渡さない。
 */
export function makeRouteCore<TCategory extends string = string>(
  deps: { resolveTokenSession: () => Promise<RouteUserBase | null> },
  rateLimit: RouteRateLimitDeps<TCategory>,
  gate?: RouteGateDeps,
  serverError?: RouteServerErrorDeps,
  maintenance?: RouteMaintenanceCheck,
) {
  return function runRoute<TParams, TGrant>(
    config: ApiRouteBaseConfig<TCategory>,
    authorize: RouteAuthorizer<TParams, TGrant>,
    handler: (req: NextRequest, base: { params: TParams }, grant: TGrant) => Promise<unknown>,
    options: RouteCoreOptions = {},
  ): NextRouteHandler<TParams> {
    return async (req: NextRequest, context: { params: Promise<TParams> }) => {
      // 本物のリクエストが来てから動く印。cacheComponents の build は request を読まずに返す早期 return
      // （門番の 404 等）を静的な応答に焼き付けるので、どの return より前に置く。cacheComponents off では何も変えない
      await connection();
      // 門番: 閉じた機能の住所なら何も解かずに 404（proxy が先に止める。ここは通り抜けたときの安全網）
      if (gate?.isClosed(req.nextUrl.pathname)) {
        return accessDenialResponse("not_found") ?? new NextResponse("Not Found", { status: 404 });
      }
      const params = await context.params;
      // 監査ログの actor_id / actorType とデモユーザー判定にしか使わないため、
      // DB 同期が不要な JWT-only 取得を選択する（認可は authorize が DB 同期の利用者で行う）。
      // ハンドラには渡さない（ハンドラは ctx.user を使う）
      const session = await deps.resolveTokenSession();
      const auditContext = buildAuditContext(req, session);
      /** Factory 自身の断り: onRejected を監査の文脈の中で待って呼び(誤りは飲み込む)、決めた答えを返す */
      const reject = async (rejection: RouteRejection<TCategory>, response: NextResponse): Promise<NextResponse> => {
        if (config.onRejected) {
          try {
            await runWithAuditContext(auditContext, async () => config.onRejected?.(rejection, req));
          } catch (error) {
            console.error(`${config.operation} onRejected failed:`, error);
          }
        }
        return response;
      };

      /** 通した要求の凍結の範囲（失敗の記録も同じ範囲の中で呼ぶ: 送り先の DB の書き込みは runLossyWrite で飛ぶ） */
      let scope = { strict: false, always: false };
      try {
        // ===== 共通処理（前処理） =====

        // アクセス制御: デモスキップより前に評価し、権限の無いユーザーにデモ成功を返さないようにする。
        const grant = await authorize(req, params);
        if (isDenial(grant)) return grant;

        // メンテナンス: 期間中、書く経路を宣言と段で止める（"pass" の宣言・バイパスできる利用者は通常の段だけ通る）。
        // 認可の後（権限の無い要求は今まで通り 401 / 403）、デモスキップの前（デモの成功を返さない）。
        // 通す要求は、厳しい段なら回数制限の記録からハンドラまでを DB の凍結の中で走らせる（"always" は凍結の許しの中）
        const outcome = await maintenanceOutcome(maintenance, req, config.maintenance, options.userResolution);
        if (outcome.stopped) return outcome.stopped;
        scope = outcome;

        return await runInMaintenanceScope(outcome, async () => {
          // デモユーザーの書き込み操作をスキップ
          // skipForDemo が明示的に指定されていればその値を使用
          // 未指定の場合は operationType === "write" で自動スキップ
          const shouldSkipForDemo =
            config.skipForDemo ?? (config.operationType === "write");

          if (shouldSkipForDemo && session?.isDemo) {
            return NextResponse.json({ success: true, demo: true });
          }

          // レート制限チェック
          if (config.rateLimit) {
            // IP の読み方は監査・端末の記録と同じ readClientIp に揃える（ヘッダーごとに別の値を鍵にしない）
            const ip = readClientIp(req.headers) ?? "unknown";
            const limit = await rateLimit.checkRateLimit(config.rateLimit, ip);
            if (!limit.allowed) {
              const retryAfterSeconds = Math.max(1, Math.ceil((limit.resetAt.getTime() - Date.now()) / 1000));
              return reject({ kind: "rateLimit", scope: "ip", category: config.rateLimit, identifier: ip }, NextResponse.json(
                {
                  message: "リクエスト回数の上限に達しました。しばらく経ってから再度お試しください。",
                  resetAt: limit.resetAt,
                },
                {
                  status: 429,
                  headers: { "Retry-After": String(retryAfterSeconds) },
                }
              ));
            }
          }

          // サブネット単位（IPv4 /24・IPv6 /64）レート制限チェック
          if (config.rateLimitSubnet) {
            // IP の読み方は監査・端末の記録と同じ readClientIp に揃える（ヘッダーごとに別の値を鍵にしない）
            const ip = readClientIp(req.headers) ?? "unknown";
            const subnet = subnetOf(ip);
            const limit = await rateLimit.checkRateLimit(config.rateLimitSubnet, subnet);
            if (!limit.allowed) {
              const retryAfterSeconds = Math.max(1, Math.ceil((limit.resetAt.getTime() - Date.now()) / 1000));
              return reject({ kind: "rateLimit", scope: "subnet", category: config.rateLimitSubnet, identifier: subnet }, NextResponse.json(
                {
                  message: "リクエスト回数の上限に達しました。しばらく経ってから再度お試しください。",
                  resetAt: limit.resetAt,
                  silent: true,
                },
                {
                  status: 429,
                  headers: { "Retry-After": String(retryAfterSeconds) },
                }
              ));
            }
          }

          // reCAPTCHA 検証
          // v3トークン: X-Recaptcha-Token ヘッダー
          // v2トークン: X-Recaptcha-V2-Token ヘッダー
          if (config.recaptcha) {
            const threshold = config.recaptcha.threshold ?? routeFactoryConfig.recaptcha.threshold;
            const v2ThresholdConfig = config.recaptcha.v2Threshold ?? routeFactoryConfig.recaptcha.v2Threshold;

            if (RECAPTCHA_DEBUG.enabled) {
              console.log("[reCAPTCHA] Config:", {
                v3Enabled: RECAPTCHA_V3_INTERNALS.enabled,
                v2Enabled: RECAPTCHA_V2_INTERNALS.enabled,
                threshold,
                v2Threshold: v2ThresholdConfig,
                forceScore: RECAPTCHA_DEBUG.forceScore,
              });
            }

            const v2Token = req.headers.get("X-Recaptcha-V2-Token");

            // v2トークンがある場合はv2検証を実行（v2チャレンジ完了後のリトライ）
            if (v2Token) {
              const v2Result = await verifyRecaptchaV2(v2Token);
              if (RECAPTCHA_DEBUG.enabled) {
                console.log("[reCAPTCHA] v2 Result:", { valid: v2Result.valid, error: v2Result.error });
              }
              if (!v2Result.valid) {
                console.warn(`[reCAPTCHA] v2 verification failed: ${v2Result.error}`);
                return reject(
                  { kind: "recaptcha", version: "v2", outcome: "failed", error: v2Result.error },
                  NextResponse.json({ message: "現在は登録ができません。" }, { status: 403 }),
                );
              }
              // v2検証成功 → 続行
            } else {
              // v3検証を実行
              const token = req.headers.get("X-Recaptcha-Token") ?? "";
              // v2が有効な場合のみv2Thresholdを渡す
              const v2Threshold = RECAPTCHA_V2_INTERNALS.enabled ? v2ThresholdConfig : undefined;

              const result = await verifyRecaptcha(
                token,
                config.recaptcha.action,
                threshold,
                v2Threshold,
              );

              if (RECAPTCHA_DEBUG.enabled) {
                console.log("[reCAPTCHA] v3 Result:", {
                  valid: result.valid,
                  score: result.score,
                  requireV2Challenge: result.requireV2Challenge,
                  error: result.error,
                });
              }

              if (!result.valid) {
                console.warn(`[reCAPTCHA] v3 verification failed: ${result.error}, score: ${result.score}`);

                // v2チャレンジが必要な場合（中間スコア）
                if (result.requireV2Challenge && RECAPTCHA_V2_INTERNALS.enabled) {
                  return reject(
                    { kind: "recaptcha", version: "v3", outcome: "challenge", error: result.error, score: result.score },
                    NextResponse.json(
                      {
                        message: "追加の認証が必要です",
                        requireV2Challenge: true,
                        recaptchaV2SiteKey: RECAPTCHA_V2_INTERNALS.siteKey,
                      },
                      { status: 428 }, // Precondition Required
                    ),
                  );
                }

                // 完全なブロック
                return reject(
                  { kind: "recaptcha", version: "v3", outcome: "failed", error: result.error, score: result.score },
                  NextResponse.json({ message: "現在は登録ができません。" }, { status: 403 }),
                );
              }
            }
          }

          // 将来の拡張ポイント:
          // - 監査ログ（前処理）

          // ===== ハンドラー実行 =====
          // ALS で AuditContext をスコープに敷き、handler 内部の任意の深さから
          // getAuditContext() で actor / IP / UA / requestId を取得できるようにする。
          //
          // さらに userDirty トラッキングスコープを内側に敷く。handler 内の任意の深さで
          // markUserDirty(userId) された対象を、業務TXのコミット後（handler 完了後）に
          // flush する。flush の中身（再計算等）は下流が registerUserDirtyFlushHandler で差し込む。

          //
          // 共有の読みのキャッシュタグの範囲(cacheTags)も同じ所に敷く。handler の中の書き込みが積んだキャッシュタグを、
          // handler の後(成功でも throw でも)にまとめて revalidateTag(expire 0)する(src/lib/cacheTags)。
          //
          // 入口の合図(@/lib/drizzle runWithEntryKicks、D252): handler の中で積んだ合図(tx の道の送信・送り箱の行)を handler の後に出す。
          const result = await runWithAuditContext(auditContext, () =>
            runWithEntryKicks(() => runWithCacheTags(() => runWithUserDirtyTracking(() => handler(req, { params }, grant)))),
          );

          // 将来の拡張ポイント:
          // - 監査ログ（後処理）

          // ===== レスポンス生成 =====
          return toRouteResponse(result);
        });
      } catch (error) {
        // 厳しい段で DB の層が断った書き込み: 失敗の記録にせず、止めた時と同じ見せ方（画面へ 303 | 503）
        if (error instanceof WriteFrozenError) return maintenanceStopResponse(req, config.maintenance, maintenance?.pagePath);
        const unexpected = !isDomainError(error) || error.status >= 500;
        if (unexpected && serverError) {
          await runInMaintenanceScope(scope, () =>
            serverError.onServerError(error, {
              path: req.nextUrl.pathname,
              method: req.method,
              headers: Object.fromEntries(req.headers),
              requestId: auditContext.requestId,
              operation: config.operation,
            }),
          );
        } else {
          console.error(`${config.operation} failed:`, error);
        }

        if (isDomainError(error)) {
          return NextResponse.json(toDomainErrorBody(error), { status: error.status });
        }

        // 外部の口(D32): 使わないと選んだ口 → 501、選んだ実装に設定が無い → 500。本文は { message, code } だけで、
        // 口の名前・実装・足りない env の名前(誤りの port / implementation / missing)は載せない（サーバーの記録には上で残る）
        if (error instanceof BackendNoneSelectedError) {
          return NextResponse.json({ message: NOT_SELECTED_MESSAGE, code: BACKEND_NOT_SELECTED_CODE }, { status: 501 });
        }
        if (isBackendNotConfiguredError(error)) {
          return NextResponse.json({ message: INTERNAL_ERROR_MESSAGE, code: BACKEND_NOT_CONFIGURED_CODE }, { status: 500 });
        }

        // 想定外の例外（ライブラリ・DB・コードの不具合）の message は SQL やライブラリの内部情報を
        // 含み得るため、クライアントには汎用文言だけを返す（詳細は上の console.error でサーバーログへ）。
        // 方針: docs/!must-read/エラーハンドリング方針.md §3
        return NextResponse.json({ message: INTERNAL_ERROR_MESSAGE }, { status: 500 });
      }
    };
  };
}

export type RouteCore<TCategory extends string = string> = ReturnType<typeof makeRouteCore<TCategory>>;

/**
 * access が RouteAccess の形か（実行時の確認）。
 * 型必須だが、JS の呼び出し・as any で形の外の値（undefined・null・未知の文字列・配列）が届きうる。
 */
export function isRouteAccess(value: unknown): value is RouteAccess {
  if (value === "public" || value === "authenticated") return true;
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 形の外の access の拒否（利用者の権限不足ではなくルートの書き誤りなので 500） */
function invalidAccessResponse(): Response {
  return NextResponse.json(
    { message: "このルートのアクセス設定が不正です。", code: "route_access_invalid" },
    { status: 500 },
  );
}

/**
 * Factory が 1 回だけ利用者を解き、access で認可する。許可なら ctx.user に渡す利用者を返す。
 * - "public": 認可しない。利用可能な status（または allowStatuses）のときだけ利用者、他は null
 * - それ以外: 評価して拒否なら 401 / 403（code 付き）
 * - 形の外の access・"public" 以外の user: "skip": 利用者を解かずに 500（fail-closed、code: "route_access_invalid"）
 * - user: "skip"（"public" だけ）: 利用者を解かず user は null
 * - 利用者を確認できない（束の throw = DB 障害）: RouteUserUnavailableError（503、code "route_user_unavailable"）
 */
export function authorizeRouteUser<TUser extends RouteUserBase<TStatus>, TStatus extends string>(
  deps: RouteUserDeps<TUser, TStatus>,
  access: RouteAccess,
  allowStatuses: readonly TStatus[] | undefined,
  userResolution?: unknown,
): () => Promise<Response | { user: TUser | null }> {
  if (!isRouteAccess(access)) return async () => invalidAccessResponse();
  // user: "skip" は "public" だけ。形の外（他の access・未知の値）は利用者を解かずに 500（設定の書き誤り）
  if (userResolution !== undefined && (userResolution !== "skip" || access !== "public")) {
    return async () => invalidAccessResponse();
  }
  if (userResolution === "skip") return async () => ({ user: null });
  return async () => {
    // DB 障害（束の throw）は RouteUserUnavailableError（503）。土台の try が応答にする
    const resolved = await resolveRouteUser(deps);
    if (access === "public") {
      const allowed = allowStatuses ?? deps.availableStatuses;
      return { user: resolved && allowed.includes(resolved.status) ? resolved : null };
    }
    const denied = accessDenialResponse(deps.evaluateAccess(access, resolved, { allowStatuses }));
    if (denied) return denied;
    return { user: resolved };
  };
}

/**
 * 全APIルート共通の基盤ファクトリーを作る（利用者の束と土台を結ぶ）。
 *
 * 共通処理を一元管理する。
 * - access の認可（主体はリクエストごとに 1 回だけ DB 同期で解き ctx.user で渡す）
 * - デモユーザーの書き込みスキップ・レート制限・reCAPTCHA
 * - エラーハンドリング（DomainError → { message, code?, details? } + status）
 * - ハンドラが返した Response はそのまま返す（NextResponse 以外も）
 */
export function makeCreateApiRoute<TUser extends RouteUserBase<TStatus>, TStatus extends string, TCategory extends string = string>(
  deps: RouteUserDeps<TUser, TStatus>,
  runRoute: RouteCore<TCategory>,
) {
  return function createApiRoute<
    TParams = Record<string, string>,
    TResult = unknown,
    A extends RouteAccess = RouteAccess,
  >(
    config: ApiRouteConfig<A, TStatus, TCategory>,
    handler: ApiRouteHandler<TParams, TResult, ApiRouteUser<A, TUser>>,
  ): NextRouteHandler<TParams> {
    const { access, allowStatuses, user: userResolution, ...baseConfig } = config;
    if (!isRouteAccess(access)) {
      // build は止めない（fork の route 1 本で全体が落ちないように）。実行時は毎回 500 で拒否する
      console.error(
        `${baseConfig.operation}: access が不正です（${access === null ? "null" : Array.isArray(access) ? "array" : typeof access === "string" ? JSON.stringify(access) : typeof access}）。全リクエストを 500 で拒否します`,
      );
    } else if (userResolution !== undefined && (userResolution !== "skip" || access !== "public")) {
      console.error(
        `${baseConfig.operation}: user: ${JSON.stringify(userResolution)} は access "public" でだけ "skip" と書けます。全リクエストを 500 で拒否します`,
      );
    }
    const authorize = authorizeRouteUser(deps, access, allowStatuses, userResolution);
    return runRoute<TParams, { user: TUser | null }>(
      baseConfig,
      () => authorize(),
      (req, base, grant) => handler(req, { ...base, user: grant.user as ApiRouteUser<A, TUser> }),
      { userResolution: userResolution === "skip" ? "skip" : undefined },
    );
  };
}

export type CreateApiRoute<TUser extends RouteUserBase<TStatus>, TStatus extends string, TCategory extends string = string> = ReturnType<
  typeof makeCreateApiRoute<TUser, TStatus, TCategory>
>;
