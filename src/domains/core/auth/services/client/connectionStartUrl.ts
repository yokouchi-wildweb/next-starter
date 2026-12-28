// src/domains/core/auth/services/client/connectionStartUrl.ts
//
// 提供元とつなぐ開始の URL を作る、ただ 1 つの関数(auth.connectionFlows、D146 D151 (3))。画面の部品・hook・loader・ほかのドメインの値(通知設定の LINE の欄)が読む。
// 中身は開始の route GET /api/auth/connections/<提供元>/start(画面を移す方式だけ、D64 (1))。頼む用途は route が決める(セッションが無い = 開いた用途の全部、
// ログイン中 = 本人にまだ無い物だけ)ので、ここに用途は無い。
// - redirectAfter = 終わった後に戻るサイト内のパス(省略 = 載せない = "/")。失敗はログイン = /login?login_error=、連携 = redirectAfter?connection_error=
// - intent = 入口(signup = 登録の画面から。省略 = login)
// 純関数("use client" を付けない: server の loader・ほかのドメインの値の file も読む)

export type ConnectionStartUrlOptions = {
  /** 終わった後に戻るサイト内のパス */
  redirectAfter?: string | null;
  /** 入口(登録の画面からは signup) */
  intent?: "login" | "signup";
};

/** 開始の URL(サイト内のパス) */
export function connectionStartUrl(provider: string, options: ConnectionStartUrlOptions = {}): string {
  const params = new URLSearchParams();
  if (options.intent === "signup") params.set("intent", "signup");
  if (options.redirectAfter) params.set("redirect_after", options.redirectAfter);
  const query = params.toString();
  return `/api/auth/connections/${encodeURIComponent(provider)}/start${query ? `?${query}` : ""}`;
}
