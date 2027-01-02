// src/lib/routeFactory/maintenance.ts
//
// メンテナンス中に書く経路を止める判定（全 Factory の土台 makeRouteCore が使う）。
// 期間の判定とバイパスの判定は lib が持たない: wiring が RouteMaintenanceDeps で渡す（src/wiring/apiRoute.ts）。
// 判定は HTTP の方法ではなくルートの宣言(config.maintenance)で決まる:
// - 書く経路 = POST・PUT・PATCH・DELETE(宣言 "pass" | 無し)と、GET で書く宣言 { write, display } の経路
// - 読む経路 = 宣言の無い GET・HEAD・OPTIONS(どの段でも止めない。厳しい段では DB の層が書き込みを断る)
// - "always" = どの段でも通す(厳しい段では DB の凍結の許し allowFrozenWrites("always-route") の中で走る)
// 通す物は段で変わる:
// - 通常(normal): "pass" / { write: "pass" } / "always" の宣言と、canBypass が true の利用者。
//   住所ごとの設定(routeSetting)があれば宣言より先に効く("always" は設定で外せない)
// - 厳しい(strict): "always" だけ。加えて要求の全体を runWithWriteFreeze({ strict: true }) の中で走らせる(@/lib/drizzle)
// 止めた時の見せ方: 宣言 { display: "page" } の GET はメンテナンスの画面へ 303、ほかは 503 + code "maintenance"。
// DB の層が断った誤り(WriteFrozenError)も同じ見せ方に写す(./createApiRoute.ts の catch)

import { NextResponse } from "next/server";

import { allowFrozenWrites, runWithWriteFreeze } from "@/lib/drizzle";
import { MAINTENANCE_CODE } from "@/lib/errors";

import type { RouteMaintenanceDeclaration, RouteMaintenanceDeps, RouteMaintenanceLevel, RouteUserBase, RouteUserDeps } from "./deps";
import { resolveRouteUser } from "./routeUser";

/** 止めた応答の message */
const MAINTENANCE_MESSAGE = "メンテナンス中のため、この操作は現在できません。";

/** 宣言が無ければ読む経路になるメソッド */
const READ_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD", "OPTIONS"]);

/** 土台が使う形: 今の段（期間の外は null）・この要求の利用者が通るか（利用者は要るときだけ解く）・画面の行き先 */
export type RouteMaintenanceCheck = {
  activeLevel: () => Promise<RouteMaintenanceLevel | null>;
  canBypass: () => Promise<boolean>;
  pagePath: string;
  routeSetting?: RouteMaintenanceDeps<never>["routeSetting"];
};

/** 段の判定の結果: 止めた応答か、通す時の走らせ方(厳しい段なら凍結、"always" なら凍結の許し) */
export type RouteMaintenanceOutcome =
  | { stopped: Response }
  | { stopped: null; strict: boolean; always: boolean };

/**
 * 口と利用者の束を結ぶ。利用者は authorize と同じ resolveUser（持ち主がリクエスト内で 1 回にする）で解く。
 * 解けない（DB 障害）ときは RouteUserUnavailableError（503 route_user_unavailable）になる
 */
export function bindMaintenance<TUser extends RouteUserBase<TStatus>, TStatus extends string>(
  maintenance: RouteMaintenanceDeps<TUser> | undefined,
  userDeps: RouteUserDeps<TUser, TStatus>,
): RouteMaintenanceCheck | undefined {
  if (!maintenance) return undefined;
  return {
    activeLevel: () => maintenance.activeLevel(),
    canBypass: async () => {
      const resolved = await resolveRouteUser(userDeps);
      // ページの守り（proxy）と同じく、利用できない status の利用者はバイパスに使わない
      const user = resolved && userDeps.availableStatuses.includes(resolved.status) ? resolved : null;
      return maintenance.canBypass(user);
    },
    pagePath: maintenance.pagePath,
    routeSetting: maintenance.routeSetting,
  };
}

/** 書く経路か(宣言 { write, display }、または読むメソッドの外) */
function isWriteRoute(req: Request, declaration: RouteMaintenanceDeclaration | undefined): boolean {
  if (typeof declaration === "object") return true;
  return !READ_METHODS.has(req.method.toUpperCase());
}

/** 通常の段で通す宣言か */
function passesNormal(declaration: RouteMaintenanceDeclaration | undefined): boolean {
  if (typeof declaration === "object") return declaration.write === "pass";
  return declaration === "pass";
}

/**
 * 止めた時の応答。宣言 { display: "page" } の GET はメンテナンスの画面へ 303(pagePath が無ければ 503)、ほかは 503 + code "maintenance"。
 * POST 等に { display } があっても(lint route-http-export が止める形)503 にする
 */
export function maintenanceStopResponse(
  req: Request,
  declaration: RouteMaintenanceDeclaration | undefined,
  pagePath: string | undefined,
): Response {
  if (typeof declaration === "object" && declaration.display === "page" && pagePath && req.method.toUpperCase() === "GET") {
    return NextResponse.redirect(new URL(pagePath, req.url), 303);
  }
  return NextResponse.json({ message: MAINTENANCE_MESSAGE, code: MAINTENANCE_CODE }, { status: 503 });
}

/**
 * この要求を止めるか、通すならどう走らせるか。段は要求ごとに 1 回読む(厳しい段の凍結に要る)。
 * - check 無し・期間の外: 通す(凍結なし)
 * - "always": 通す(厳しい段なら凍結の許しの中)
 * - 読む経路: 通す(厳しい段なら凍結の中。書けば DB の層が断る)
 * - 書く経路・厳しい段: 止める("pass" の宣言も設定もバイパスも効かない)
 * - 書く経路・通常の段: 設定(routeSetting)の答え、無ければ宣言("pass" / { write: "pass" } は通す)。userResolution "skip" のルートは利用者を解かない（バイパス無し）
 */
export async function maintenanceOutcome(
  check: RouteMaintenanceCheck | undefined,
  req: Request,
  declaration: RouteMaintenanceDeclaration | undefined,
  userResolution: "skip" | undefined,
): Promise<RouteMaintenanceOutcome> {
  if (!check) return { stopped: null, strict: false, always: false };
  const always = declaration === "always";
  const level = await check.activeLevel();
  if (level === null) return { stopped: null, strict: false, always };
  const strict = level === "strict";
  if (always || !isWriteRoute(req, declaration)) return { stopped: null, strict, always };
  if (!strict) {
    const setting = check.routeSetting?.({ method: req.method, pathname: new URL(req.url).pathname }) ?? null;
    if (setting === null ? passesNormal(declaration) : setting === "pass") return { stopped: null, strict, always };
    if (userResolution !== "skip" && (await check.canBypass())) return { stopped: null, strict, always };
  }
  return { stopped: maintenanceStopResponse(req, declaration, check.pagePath) };
}

/** 通す要求を走らせる。厳しい段は DB の凍結の中("always" は凍結の許しの中)、ほかはそのまま */
export function runInMaintenanceScope<T>(outcome: { strict: boolean; always: boolean }, fn: () => Promise<T>): Promise<T> {
  if (!outcome.strict) return fn();
  return runWithWriteFreeze({ strict: true }, () => (outcome.always ? allowFrozenWrites("always-route", fn) : fn()));
}
