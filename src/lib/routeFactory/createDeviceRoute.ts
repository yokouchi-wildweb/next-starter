// src/lib/routeFactory/createDeviceRoute.ts
//
// 登録端末（pairedDevice）を主体にするルートのファクトリー。
//
// createApiRoute をラップし、端末の認証を強制した上で「認証済みの端末」をハンドラに渡す。
// 端末の所属（店舗・テーブル等）は device.scope から取る。クライアントが送る id は信用しない。
//
// orUser を指定すると「端末、またはルールに合うログインユーザー」のどちらでも通る
// （例: 店舗タブレットとスタッフ本人のスマホの両方から使う API）。ハンドラは ctx.principal で分岐する。
//
// 端末の Cookie はユーザーの認可に影響しない（端末で /api/me/** や createApiRoute の
// "authenticated" ルートは通らない）。端末に権限を与えるのはこのファクトリーのルートだけ。

import { NextRequest, NextResponse } from "next/server";

import { getAuditContext, runWithAuditContext } from "@/lib/audit/server";
import { isDomainError, toDomainErrorBody } from "@/lib/errors";
import { runWithUserDirtyTracking } from "@/lib/userDirty/server";
import { runWithCacheTags } from "@/lib/cacheTags/server";
import { runWithEntryKicks } from "@/lib/drizzle";

import type { ApiRouteBaseConfig, NextRouteHandler, RouteAccess, RouteCore } from "./createApiRoute";
import type { RouteAuthenticatedDevice, RouteDeviceDeps, RouteUserBase, RouteUserDeps } from "./deps";
import { accessDenialResponse } from "./enforceAccess";
import { resolveRouteUser } from "./routeUser";

/** 端末として通ったときのコンテキスト */
export type DevicePrincipalContext<TDevice, TParams> = {
  params: TParams;
  principal: "device";
  device: TDevice;
  user: null;
  /**
   * 共有端末で操作者（スタッフ）を選ぶ機能のための予約枠。現在は常に null。
   * 将来「端末 + PIN で選んだ操作者」を渡すときもハンドラの形を変えずに済むように置いている
   */
  operator: null;
};

/** orUser のルールでユーザーとして通ったときのコンテキスト */
export type UserPrincipalContext<TParams, TUser = RouteUserBase> = {
  params: TParams;
  principal: "user";
  device: null;
  user: TUser;
  operator: null;
};

type BaseDeviceRouteConfig<K extends string, TCategory extends string = string> = Omit<
  ApiRouteBaseConfig<TCategory>,
  "rateLimit" | "rateLimitSubnet" | "recaptcha"
> & {
  /** 通す端末の種類。省略時は登録済みのすべての種類 */
  kinds?: readonly K[];
  /**
   * 主体（端末 id またはユーザー id）単位のレート制限。
   * 店舗の端末は同じ回線（同じ IP）から来るため、IP 単位の制限は使わない
   */
  rateLimit?: TCategory;
};

export type DeviceRouteConfig<K extends string, TCategory extends string = string> = BaseDeviceRouteConfig<K, TCategory> & {
  /** 端末専用（orUser を付けるとハンドラに user が渡るので DeviceOrUserRouteHandler の形になる） */
  orUser?: never;
};

export type DeviceOrUserRouteConfig<K extends string, TStatus extends string = string, TCategory extends string = string> = BaseDeviceRouteConfig<K, TCategory> & {
  /** 端末でない場合に、このルールに合うログインユーザーを通す（"authenticated" またはロール指定） */
  orUser: Exclude<RouteAccess, "public">;
  /**
   * orUser の user 枝で通過を許可するユーザーステータス（省略時は利用可能な status だけ）。
   * createApiRoute と同じ語彙・fail-closed
   */
  allowStatuses?: readonly TStatus[];
};

export type DeviceRouteHandler<TDevice, TParams, TResult> = (
  req: NextRequest,
  ctx: DevicePrincipalContext<TDevice, TParams>,
) => Promise<TResult>;

export type DeviceOrUserRouteHandler<TDevice, TParams, TResult, TUser = RouteUserBase> = (
  req: NextRequest,
  ctx: DevicePrincipalContext<TDevice, TParams> | UserPrincipalContext<TParams, TUser>,
) => Promise<TResult>;

const unauthenticated = () =>
  NextResponse.json({ message: "端末の認証が必要です。", reason: "not_found" }, { status: 401 });

const forbidden = () =>
  NextResponse.json(
    { message: "この端末ではこの操作を行えません。", reason: "forbidden" },
    { status: 403 },
  );

/** 端末への応答は Cookie を書き直すため NextResponse にそろえる（素の Response は中身を移す） */
function toNextResponse(body: unknown): NextResponse {
  if (body instanceof NextResponse) return body;
  if (body instanceof Response) {
    return new NextResponse(body.body, { status: body.status, statusText: body.statusText, headers: body.headers });
  }
  return NextResponse.json(body ?? null);
}

/**
 * 登録端末専用ルートのファクトリーを作る（利用者・端末の束と土台を結ぶ）。
 * TDevices = 端末の種類 → ハンドラに渡す端末の型（wiring が pairedDevice の型で結ぶ）。K はそのキー。
 *
 * 作られる createDeviceRoute:
 * - 端末の認証を強制（Cookie なし・失効・期限切れ → 401 / kind 違い → 403）
 * - ハンドラに認証済みの device（scope 検証済み）を渡す
 * - 監査ログの actor は端末（actorType "device"、actorId = 端末 id）
 * - 端末として通った応答では、毎回 Cookie の期限を DB の期限に合わせて書き直す（必要なら延長）
 * - デモユーザーの書き込みスキップ（skipForDemo）は orUser の user 枝だけに効く
 *
 * @example
 *   export const POST = createDeviceRoute(
 *     { operation: "POST /api/terminal/lending", operationType: "write", kinds: ["table_terminal"] },
 *     async (req, { device }) => lendingService.request({ tableId: device.scope.tableId, ... }),
 *   );
 */
export function makeCreateDeviceRoute<
  TDevices extends Record<string, unknown>,
  TUser extends RouteUserBase<TStatus>,
  TStatus extends string,
  TAuthenticated extends RouteAuthenticatedDevice,
  TCategory extends string = string,
>(
  userDeps: RouteUserDeps<TUser, TStatus>,
  deviceDeps: RouteDeviceDeps<TAuthenticated, TCategory>,
  runRoute: RouteCore<TCategory>,
) {
  type TKind = keyof TDevices & string;

  const rateLimited = async (category: TCategory | undefined, identifier: string) => {
    if (!category) return null;
    return deviceDeps.checkPairedDeviceRateLimit(category, identifier);
  };

  function createDeviceRoute<K extends TKind = TKind, TParams = Record<string, string>, TResult = unknown>(
    config: DeviceOrUserRouteConfig<K, TStatus, TCategory>,
    handler: DeviceOrUserRouteHandler<TDevices[K], TParams, TResult, TUser>,
  ): NextRouteHandler<TParams>;
  function createDeviceRoute<K extends TKind = TKind, TParams = Record<string, string>, TResult = unknown>(
    config: DeviceRouteConfig<K, TCategory>,
    handler: DeviceRouteHandler<TDevices[K], TParams, TResult>,
  ): NextRouteHandler<TParams>;
  function createDeviceRoute<K extends TKind, TParams, TResult>(
    config: DeviceRouteConfig<K, TCategory> | DeviceOrUserRouteConfig<K, TStatus, TCategory>,
    rawHandler:
      | DeviceRouteHandler<TDevices[K], TParams, TResult>
      | DeviceOrUserRouteHandler<TDevices[K], TParams, TResult, TUser>,
  ): NextRouteHandler<TParams> {
    // user のコンテキストは orUser 指定時（= DeviceOrUserRouteHandler のオーバーロード）にしか渡さない
    const handler = rawHandler as DeviceOrUserRouteHandler<TDevices[K], TParams, TResult, TUser>;
    const { kinds, rateLimit, orUser, allowStatuses, skipForDemo, ...apiConfig } = config as DeviceRouteConfig<K, TCategory> &
      Partial<Pick<DeviceOrUserRouteConfig<K, TStatus, TCategory>, "orUser" | "allowStatuses">>;
    // デモユーザーの書き込みスキップは user 枝だけに適用する（createApiRoute と同じ既定）
    const shouldSkipForDemo = skipForDemo ?? apiConfig.operationType === "write";

    // 土台のデモ分岐は主体の判定より前に返るため、ここでは無効にする。
    // そのままだと、デモユーザーの Cookie を持つブラウザ（公開の /api/demo-login で誰でも作れる）の
    // 端末で、端末の認証も処理も通らずに書き込みが 200 で捨てられる。
    // 主体（端末 / ユーザー）の判定はハンドラの段で行う（端末の応答は Cookie を書き直す必要があるため）
    return runRoute<TParams, null>(
      { ...apiConfig, skipForDemo: false },
      async () => null,
      async (req, { params }) => {
        const authenticated = await deviceDeps.authenticateRequestDevice(req);
        const kindMatches =
          !!authenticated && (!kinds || kinds.includes(authenticated.device.kind as K));

        if (authenticated && kindMatches) {
          const { device } = authenticated;
          // 認証済みの端末への応答は、エラー・429 を含めて毎回 Cookie の期限を DB に合わせる
          const respond = (body: unknown) =>
            deviceDeps.syncPairedDeviceCookie(toNextResponse(body), req, authenticated);

          const limited = await rateLimited(rateLimit, `device:${device.deviceId}`);
          if (limited) return respond(limited);

          const run = () =>
            handler(req, {
              params,
              principal: "device",
              device: device as TDevices[K],
              user: null,
              operator: null,
            });
          // 監査の主体を端末にする。userDirty の flush も端末の context の中で終わるよう、内側で敷き直す。
          // 共有の読みのキャッシュタグ(cacheTags)も同じ所で敷き、handler の後にまとめて消す
          const baseContext = getAuditContext();
          // 入口の合図(runWithEntryKicks、D252): 本体の中で積んだ合図を本体の後に出す
          const runAsDevice = () => runWithEntryKicks(() => runWithCacheTags(() => runWithUserDirtyTracking(run)));

          try {
            const result = baseContext
              ? await runWithAuditContext(
                  { ...baseContext, actorId: device.deviceId, actorType: "device" },
                  runAsDevice,
                )
              : await runAsDevice();
            return respond(result);
          } catch (error) {
            const response = deviceDeps.pairedDeviceErrorResponse(error);
            if (response) return respond(response);
            if (isDomainError(error)) {
              console.error(`${apiConfig.operation} failed:`, error);
              return respond(NextResponse.json(toDomainErrorBody(error), { status: error.status }));
            }
            throw error;
          }
        }

        if (orUser) {
          // 利用者はリクエストごとに 1 回だけ DB 同期で解く。DB 障害（束の throw）は RouteUserUnavailableError
          // （503）で、土台の try が応答にする（このハンドラは土台の try の中で動く）
          const user = await resolveRouteUser(userDeps);
          const denied = accessDenialResponse(userDeps.evaluateAccess(orUser, user, { allowStatuses }));
          if (denied) return denied;
          if (!user) return unauthenticated();
          if (shouldSkipForDemo && user.isDemo) {
            return NextResponse.json({ success: true, demo: true });
          }
          const limited = await rateLimited(rateLimit, `user:${user.userId}`);
          if (limited) return limited;
          try {
            return await handler(req, { params, principal: "user", device: null, user, operator: null });
          } catch (error) {
            const response = deviceDeps.pairedDeviceErrorResponse(error);
            if (response) return response;
            throw error;
          }
        }

        return authenticated ? forbidden() : unauthenticated();
      },
    );
  }

  return createDeviceRoute;
}
