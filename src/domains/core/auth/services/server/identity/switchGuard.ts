// src/domains/core/auth/services/server/identity/switchGuard.ts
//
// 認証の切り替えの守りの目印(D61 (2) D103)。守り(切り替えの成功の記録が無い間の 503、02-9 の T85)が入った版は /api/health の
// guards.authSwitch にこの番号を出す。切り替えの命令(./switchCommand.ts)は開始の前に配備先ごとに読み、この番号以上でなければ始めない
// (守りの入っていない版が動いたまま写すと、写した後に古い版が書く行を守りが止められない)。
// 守りの形を変えて古い版では足りなくなった時だけ番号を上げる

/** 守りの版の番号(配備した版が /api/health の guards.authSwitch に出す) */
export const AUTH_SWITCH_GUARD = 1;

export type DeployedGuard = { url: string; guard: number | null; error?: string };

/** 配備先 1 つの守りの番号を読む(読めない・出していない = null と理由) */
export async function readDeployedGuard(baseUrl: string, fetchFn: typeof fetch = fetch): Promise<DeployedGuard> {
  const url = new URL("/api/health", baseUrl).toString();
  try {
    const response = await fetchFn(url, { cache: "no-store", headers: { accept: "application/json" } });
    if (!response.ok) return { url, guard: null, error: `HTTP ${response.status}` };
    const body = (await response.json()) as { guards?: { authSwitch?: unknown } };
    const guard = body.guards?.authSwitch;
    return typeof guard === "number" ? { url, guard } : { url, guard: null, error: "guards.authSwitch が無い(守りの入っていない版)" };
  } catch (error) {
    return { url, guard: null, error: error instanceof Error ? error.message : String(error) };
  }
}
