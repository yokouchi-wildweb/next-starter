// src/lib/routeFactory/deps.ts
//
// 汎用の Factory に差し込む値の型。lib/routeFactory は主体（ログイン中の利用者・登録端末）の解き方と
// access の評価、ドメイン名 → 登録行の表を自分で import せず、ここで決めた形で受け取る。
// 束を差すのは持ち主のドメインの plugs の項目（点の宣言 ./extensionPoints.ts、利用者 = domains/core/auth、端末 = domains/core/pairedDevice、
// レート制限 = domains/core/rateLimit）、結ぶのは src/wiring/apiRoute.ts（生成された一覧を門番で絞って渡す）。端末の束だけ省略できる（「端末なし」）。
// 主体の具体の型（利用者・status・端末）も lib は持たず、型引数で受ける（lib は features を import しない）。

import type { NextRequest, NextResponse } from "next/server";

import type { DomainRegistry } from "@/lib/domain";
import type { DomainApiAccessRule } from "@/lib/domainAccess";

/**
 * access の評価結果
 * - granted: 許可 / not_found: 存在しないものとして扱う（"none"）
 * - unauthenticated: 未認証（401） / forbidden: 権限不足・利用できない status（403）
 */
export type RouteAccessDecision = "granted" | "not_found" | "unauthenticated" | "forbidden";

/** Factory が中身まで見る利用者の項目（監査の actor・デモ判定・status の判定） */
export type RouteUserBase<TStatus extends string = string> = {
  userId: string;
  role: string;
  status: TStatus;
  isDemo: boolean;
};

/** 利用者の束（点 routeFactoryUser の項目の deps。上流は domains/core/auth） */
export type RouteUserDeps<TUser extends RouteUserBase<TStatus>, TStatus extends string> = {
  /**
   * Cookie から DB 同期の利用者を解く。
   * - null = 利用者がいないと分かった（未ログイン・失効・削除）→ access により 401 / public は ctx.user null
   * - throw = 確かめられない（DB 障害など）→ Factory が RouteUserUnavailableError（503、code "route_user_unavailable"）にする。
   *   障害を null に畳まないこと（401 になりクライアントが未ログインと読む）。JWT のクレームにも落とさない
   * Factory はリクエストごとに 1 回だけ呼ぶ（同じリクエストの重複は持ち主側の cache で 1 回に）
   */
  resolveUser: () => Promise<TUser | null>;
  /**
   * JWT のクレームだけの利用者（DB を引かない）。監査の actor とデモ判定の内部用で、認可には使わない
   */
  resolveTokenSession: () => Promise<TUser | null>;
  /** access を利用者と照合する。allowStatuses 省略時は availableStatuses だけを通す */
  evaluateAccess: (
    rule: DomainApiAccessRule,
    user: TUser | null,
    options: { allowStatuses?: readonly TStatus[] },
  ) => RouteAccessDecision;
  /** 既定で通す status（access "public" の ctx.user もこの status のときだけ非 null） */
  availableStatuses: readonly TStatus[];
};

/** 認証済みの登録端末（持ち主 domains/core/pairedDevice の形を Factory は中身まで見ない） */
export type RouteAuthenticatedDevice<TDevice = unknown> = { device: TDevice & { deviceId: string; kind: string } };

/** 登録端末の束（点 routeFactoryDevice の項目の deps。上流は domains/core/pairedDevice） */
export type RouteDeviceDeps<TAuthenticated extends RouteAuthenticatedDevice = RouteAuthenticatedDevice, TCategory extends string = string> = {
  /** リクエストの Cookie から端末を認証する（無い・失効・期限切れなら null） */
  authenticateRequestDevice: (req: NextRequest) => Promise<TAuthenticated | null>;
  /** 端末への応答の Cookie の期限を DB の期限に合わせて書き直す */
  syncPairedDeviceCookie: (response: NextResponse, req: NextRequest, authenticated: TAuthenticated) => NextResponse;
  /** 主体（端末 id / ユーザー id）単位のレート制限。超えていれば 429 の応答 */
  checkPairedDeviceRateLimit: (category: TCategory, identifier: string) => Promise<NextResponse | null>;
  /** 端末の領域のエラーを応答にする（該当しなければ null） */
  pairedDeviceErrorResponse: (error: unknown) => NextResponse | null;
};

/** レート制限の判定の結果（Factory が使う項目だけ） */
export type RouteRateLimitResult = {
  allowed: boolean;
  resetAt: Date;
};

/** レート制限の束（点 routeFactoryRateLimit の項目の deps。上流は domains/core/rateLimit）。TCategory = カテゴリの名前(wiring が渡す、既定 string) */
export type RouteRateLimitDeps<TCategory extends string = string> = {
  /** IP・サブネット単位の判定。呼ぶとカウントが進む */
  checkRateLimit: (category: TCategory, identifier: string) => Promise<RouteRateLimitResult>;
};

/**
 * 機能を閉じる仕組み(門番)の口(省略可)。要求の住所が閉じた機能の物か。
 * lib は門番を知らない: wiring が門番の判定を結ぶ(src/wiring/apiRoute.ts)。閉なら Factory は not_found と同じ 404 を返す(proxy の 404 の安全網)
 */
export type RouteGateDeps = {
  isClosed: (pathname: string) => boolean;
};

/** 想定外の失敗(500)を受け止めた入口が渡す文脈。headers は送り先へだけ(既定の記録には書かない) */
export type RouteServerErrorInput = {
  path: string;
  method: string;
  headers: Record<string, string>;
  requestId: string;
  /** ルートの operation 名 */
  operation: string;
};

/** 想定外の失敗の記録の口(結ぶのは src/wiring。throw しない Promise を返す) */
export type RouteServerErrorDeps = {
  onServerError: (error: unknown, input: RouteServerErrorInput) => Promise<void>;
};

/**
 * メンテナンスの段(lib の語)。normal = 通常(書き込みは "pass" の宣言とバイパスできる利用者の外を止める)、
 * strict = 厳しい(書き込みは "always" の宣言の外を全部止める: "pass" もバイパスできる利用者も 503)
 */
export type RouteMaintenanceLevel = "normal" | "strict";

/** ルートの設定 maintenance の宣言: "pass" = 通常の段では通す、"always" = どちらの段でも通す */
export type RouteMaintenanceDeclaration = "pass" | "always";

/**
 * メンテナンスの口(省略可)。lib は設定も役割も知らない: wiring がメンテナンスの判定とバイパスの判定を結ぶ(src/wiring/apiRoute.ts)。
 * 期間中、書き込みのメソッド(POST・PUT・PATCH・DELETE)を段に応じて 503 で止める(./maintenance.ts)。
 * GET・HEAD・OPTIONS と "always" の宣言では activeLevel を呼ばない
 */
export type RouteMaintenanceDeps<TUser> = {
  /** 今のメンテナンスの段。期間の外なら null(書き込みの要求ごとに 1 回) */
  activeLevel: () => Promise<RouteMaintenanceLevel | null>;
  /** この利用者(DB 同期、利用できない status は null)は通常の段のメンテナンス中も通るか(厳しい段では読まない) */
  canBypass: (user: TUser | null) => boolean;
};

/** createRouteFactories に渡す束 */
export type RouteFactoryDeps<
  TUser extends RouteUserBase<TStatus>,
  TStatus extends string,
  TAuthenticated extends RouteAuthenticatedDevice = RouteAuthenticatedDevice,
  TCategory extends string = string,
> = {
  user: RouteUserDeps<TUser, TStatus>;
  /** 登録端末の束(省略時 = 「端末なし」: 端末を認証しない。端末だけのルートは 401、orUser のルートは利用者の枝だけ。./noDevice.ts) */
  device?: RouteDeviceDeps<TAuthenticated, TCategory>;
  rateLimit: RouteRateLimitDeps<TCategory>;
  /** 汎用 CRUD（/api/[domain]/**）がドメイン名から行（access・遅延 service）を引く登録表 */
  domains: DomainRegistry;
  /** 門番の口(省略時 = 住所では閉じない) */
  gate?: RouteGateDeps;
  /** 想定外の失敗の記録の口(省略時 = console.error の行だけ) */
  serverError?: RouteServerErrorDeps;
  /** メンテナンスの口(省略時 = メンテナンスで止めない) */
  maintenance?: RouteMaintenanceDeps<TUser>;
};
