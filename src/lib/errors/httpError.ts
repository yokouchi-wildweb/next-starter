// src/lib/errors/httpError.ts

import { isDevelopment } from "@/lib/appEnv";
import axios from "axios";

export type HttpErrorParams = {
  message: string;
  status?: number;
  responseData?: unknown;
  cause?: unknown;
  /** message が「文を得られなかった時の代わりの文」か。normalizeHttpError だけが付ける（既定 false = 見せる文） */
  isFallbackMessage?: boolean;
};

export class HttpError extends Error {
  status?: number;
  responseData?: unknown;
  cause?: unknown;
  /**
   * true = サーバーの文が無く、message は normalizeHttpError に渡した代わりの文（元の失敗は cause）。
   * err は、この印のある時に画面の代わりの文を優先する
   */
  readonly isFallbackMessage: boolean;

  constructor({ message, status, responseData, cause, isFallbackMessage = false }: HttpErrorParams) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.responseData = responseData;
    this.cause = cause;
    this.isFallbackMessage = isFallbackMessage;
  }
}

/** 見せる文を持つ失敗を作る（この文は err でそのまま画面に出る） */
export function createHttpError({
  message,
  status,
  responseData,
  cause,
}: Omit<HttpErrorParams, "isFallbackMessage">): HttpError {
  const normalizedMessage = message.trim().length > 0 ? message : DEFAULT_FALLBACK_MESSAGE;

  return new HttpError({
    message: normalizedMessage,
    status,
    responseData,
    cause,
  });
}

export function isHttpError(error: unknown): error is HttpError {
  return error instanceof HttpError;
}

/** サーバーの文 = JSON の本文の message だけ。文字列の本文（ホスティングのエラーページ・"Not Found" など）は数えない */
function extractAxiosMessage(data: unknown): string | undefined {
  if (typeof data === "object" && data !== null) {
    if ("message" in data) {
      const value = (data as { message?: unknown }).message;
      if (typeof value === "string" && value.trim().length > 0) {
        return value;
      }
    }
  }

  return undefined;
}

const DEFAULT_FALLBACK_MESSAGE = "リクエストに失敗しました";

/** routeFactory の認可の拒否が付ける code（src/lib/routeFactory/enforceAccess.ts accessDenialResponse） */
const ACCESS_DENIAL_CODES: readonly string[] = ["unauthenticated", "forbidden"];

/**
 * 開発中のブラウザに限り 401/403 をコンソールへ警告する。
 * 認可の拒否は SWR 経由で「データ 0 件」として描画され、気づかず壊れたままになりやすい。
 * サーバーがボディに載せる domain / operation があれば併記する（ドメインルートのみ）。
 * ボディの code が認可の拒否のもの以外（withdrawn_refused など、サービスが理由を付けた断り）は期待どおりの断りとして info に出す
 * （権限の設定の誤りと読ませない）。
 */
function warnAuthDenialInDev(status: number, url: string | undefined, responseData: unknown): void {
  if (!isDevelopment()) return;
  if (typeof window === "undefined") return;

  const info =
    typeof responseData === "object" && responseData !== null
      ? (responseData as { domain?: unknown; operation?: unknown; code?: unknown })
      : {};
  if (typeof info.code === "string" && !ACCESS_DENIAL_CODES.includes(info.code)) {
    console.info(`[authz] ${status} ${info.code}: ${url ?? "(unknown url)"} — サーバーが理由を付けた断り(期待どおり。権限の設定の誤りではない)`);
    return;
  }
  const domain = typeof info.domain === "string" ? ` | domain: ${info.domain}` : "";
  const operation = typeof info.operation === "string" ? ` | operation: ${info.operation}` : "";

  console.warn(
    `[authz] ${status} denied: ${url ?? "(unknown url)"}${domain}${operation}` +
      " — 登録表の access(ドメインの entity.json の API の権限の欄)とこの画面の利用権限が食い違っていないか確認してください" +
      "（src/lib/routeFactory/README.md）",
  );
}

/**
 * normalizeHttpError のオプション
 */
export type NormalizeHttpErrorOptions = {
  /**
   * 指定したステータスコードの場合は normalize せずに元のエラーを再スローする。
   * 呼び出し元で特定のステータスコードを個別にハンドリングしたい場合に使用。
   *
   * @example
   * ```ts
   * try {
   *   await api.post("/endpoint", data);
   * } catch (error) {
   *   // 428 (Precondition Required) は呼び出し元でハンドリング
   *   throw normalizeHttpError(error, "エラー", { rethrowStatuses: [428] });
   * }
   * ```
   */
  rethrowStatuses?: number[];
};

/**
 * エラーを HttpError に正規化する。
 *
 * - HttpError: そのまま返却
 * - AxiosError: ステータス・レスポンスデータを抽出して HttpError に変換。message はサーバーの JSON の message、無ければフォールバック
 * - その他（素の Error・SDK のエラーも）: フォールバックメッセージで HttpError を生成
 *
 * axios・SDK の生の message（"Network Error" など）は画面に出さない。元のエラーは cause に残り、フォールバックを使った時は
 * isFallbackMessage が true になる。クライアント側で見せたい文は createHttpError で作る
 *
 * @param error - 正規化するエラー
 * @param fallbackMessage - メッセージが取得できない場合のフォールバック
 * @param options - オプション
 * @returns 正規化された HttpError
 * @throws rethrowStatuses に含まれるステータスコードの場合は元のエラーを再スロー
 */
export function normalizeHttpError(
  error: unknown,
  fallbackMessage: string = DEFAULT_FALLBACK_MESSAGE,
  options?: NormalizeHttpErrorOptions,
): HttpError {
  if (error instanceof HttpError) {
    return error;
  }

  if (axios.isAxiosError(error)) {
    const status = error.response?.status;

    // rethrowStatuses に含まれるステータスコードの場合は元のエラーを再スロー
    if (status !== undefined && options?.rethrowStatuses?.includes(status)) {
      throw error;
    }

    const responseData = error.response?.data;
    const messageFromResponse = extractAxiosMessage(responseData);
    const message = messageFromResponse ?? fallbackMessage;

    if (status === 401 || status === 403) {
      warnAuthDenialInDev(status, error.config?.url, responseData);
    }

    return new HttpError({
      message,
      status,
      responseData,
      cause: error,
      isFallbackMessage: messageFromResponse === undefined,
    });
  }

  return new HttpError({
    message: fallbackMessage,
    cause: error,
    isFallbackMessage: true,
  });
}

/**
 * UI 向けに `HttpError` から表示文言を取得します。
 * サーバーの文か createHttpError の文があればそれを、無ければ（素の Error・通信の失敗・正規化でフォールバックになった物）
 * ここに渡した fallbackMessage を返します。
 */
export function resolveErrorMessage(error: unknown, fallbackMessage: string): string {
  const normalized = normalizeHttpError(error, fallbackMessage);
  return normalized.isFallbackMessage ? fallbackMessage : normalized.message || fallbackMessage;
}

/**
 * `resolveErrorMessage` の短縮エイリアス。
 */
export function err(error: unknown, fallbackMessage: string): string {
  return resolveErrorMessage(error, fallbackMessage);
}

/**
 * `HttpError` の `responseData` からサーバー側 DomainError の `code` を取り出します。
 * `status` だけでは区別できないエラーを分岐するときに使います。
 *
 * @returns 文字列の code があればその値、なければ null
 */
export function getErrorCode(error: unknown): string | null {
  if (!(error instanceof HttpError)) return null;
  const data = error.responseData;
  if (typeof data !== "object" || data === null) return null;
  const code = (data as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}

/**
 * メンテナンス中に止められた応答の `code`（routeFactory が書き込みのメソッドを 503 で止めた時に載せる）。
 * サーバー（src/lib/routeFactory/maintenance.ts）とクライアントがこの 1 つを読む
 */
export const MAINTENANCE_CODE = "maintenance";

/**
 * メンテナンス中に止められたエラーか。`code` で見分ける（503 は利用者を確かめられない障害
 * `route_user_unavailable` も使うので `status` では分けない）。表示文言は `err(error, fallback)` でサーバーの文言が出る
 */
export function isMaintenanceError(error: unknown): boolean {
  return getErrorCode(error) === MAINTENANCE_CODE;
}

/**
 * 選んだ実装に設定(env の鍵)が無い応答の `code`（routeFactory が BackendNotConfiguredError を 500 に写す時に載せる）。
 * 口の名前・足りない名前は応答に載らない
 */
export const BACKEND_NOT_CONFIGURED_CODE = "backend_not_configured";

/**
 * 選択表で "none"(使わない)を選んだ口を呼んだ応答の `code`（routeFactory が BackendNoneSelectedError を 501 に写す時に載せる）
 */
export const BACKEND_NOT_SELECTED_CODE = "backend_not_selected";

/**
 * 外部の口の設定が無くて失敗した応答か（500 + `code` "backend_not_configured"）。`code` で見分ける（500 は想定外の失敗と同じ番号）
 */
export function isBackendNotConfiguredResponse(error: unknown): boolean {
  return getErrorCode(error) === BACKEND_NOT_CONFIGURED_CODE;
}

/**
 * 使わないと選んだ口の機能を呼んだ応答か（501 + `code` "backend_not_selected"）。画面はその機能を出さない・案内に替える
 */
export function isBackendNotSelectedResponse(error: unknown): boolean {
  return getErrorCode(error) === BACKEND_NOT_SELECTED_CODE;
}

/**
 * `HttpError` の `responseData` からサーバー側 DomainError の `details` を取り出します。
 * 中身の型は保証しないので、呼び出し側で検証してください。
 *
 * @returns オブジェクトの details があればその値、なければ null
 */
export function getErrorDetails(error: unknown): Record<string, unknown> | null {
  if (!(error instanceof HttpError)) return null;
  const data = error.responseData;
  if (typeof data !== "object" || data === null) return null;
  const details = (data as { details?: unknown }).details;
  return typeof details === "object" && details !== null
    ? (details as Record<string, unknown>)
    : null;
}
