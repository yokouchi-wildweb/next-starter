// src/lib/routeFactory/maintenance.ts
//
// メンテナンス中に書き込みの経路を止める判定（全 Factory の土台 makeRouteCore が使う）。
// 期間の判定とバイパスの判定は lib が持たない: wiring が RouteMaintenanceDeps で渡す（src/wiring/apiRoute.ts）。
// 止める物: 書き込みのメソッド（POST・PUT・PATCH・DELETE）。GET・HEAD・OPTIONS は期間を読まずに通す。
// 通す物は段で変わる:
// - 通常(normal): ルートの設定の maintenance: "pass" か "always"（持ち主が宣言する）と、canBypass が true の利用者
// - 厳しい(strict): maintenance: "always" だけ（決済の完了・支払いの webhook。"pass" のログイン等もバイパスの管理者も止まる）

import { NextResponse } from "next/server";

import { MAINTENANCE_CODE } from "@/lib/errors";

import type { RouteMaintenanceDeclaration, RouteMaintenanceDeps, RouteMaintenanceLevel, RouteUserBase, RouteUserDeps } from "./deps";
import { resolveRouteUser } from "./routeUser";

/** 止めた応答の message */
const MAINTENANCE_MESSAGE = "メンテナンス中のため、この操作は現在できません。";

/** メンテナンス中に止めるメソッド */
const WRITE_METHODS: ReadonlySet<string> = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** 土台が使う形: 今の段（期間の外は null）・この要求の利用者が通るか（利用者は要るときだけ解く） */
export type RouteMaintenanceCheck = {
  activeLevel: () => Promise<RouteMaintenanceLevel | null>;
  canBypass: () => Promise<boolean>;
};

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
  };
}

/**
 * この要求を止めるなら 503 の応答、通すなら null。
 * - check 無し・"always" の宣言・書き込み以外のメソッド: 段を読まずに null
 * - 期間の外: null
 * - 厳しい段: 止める（"pass" の宣言もバイパスも効かない）
 * - 通常の段: "pass" の宣言は null。userResolution "skip" のルートは利用者を解かない（バイパス無し）
 */
export async function maintenanceDenial(
  check: RouteMaintenanceCheck | undefined,
  req: Request,
  declaration: RouteMaintenanceDeclaration | undefined,
  userResolution: "skip" | undefined,
): Promise<Response | null> {
  if (!check || declaration === "always" || !WRITE_METHODS.has(req.method.toUpperCase())) return null;
  const level = await check.activeLevel();
  if (level === null) return null;
  if (level === "normal") {
    if (declaration === "pass") return null;
    if (userResolution !== "skip" && (await check.canBypass())) return null;
  }
  return NextResponse.json({ message: MAINTENANCE_MESSAGE, code: MAINTENANCE_CODE }, { status: 503 });
}
