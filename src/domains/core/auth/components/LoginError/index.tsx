// src/domains/core/auth/components/LoginError/index.tsx
// /login に戻った外部ログインの失敗(?login_error=<code>、auth の completeLoginMethod が付ける)の知らせの部品。
// 中身はサーバーの記録だけにあり、画面はコードごとの決まった文言を出す。コードが無ければ何も描かない

import { Para } from "@/components/TextBlocks/Para";
import type { LoginMethodErrorCode } from "@/domains/core/auth/services/server/loginMethods/completeLoginMethod";

export type LoginErrorMessageProps = {
  /** loader が検めた login_error の値(知らない値は loader が落とす) */
  code?: LoginMethodErrorCode | null;
};

/** コードごとの文言 */
const LOGIN_ERROR_MESSAGES: Record<LoginMethodErrorCode, string> = {
  invalid_state: "ログインの手続きの有効期限が切れたか、正しくありません。もう一度お試しください。",
  provider_error: "ログイン先のサービスで問題が起きました。しばらくしてからお試しください。",
  rejected: "ログイン先のサービスで確認できませんでした。もう一度お試しください。",
  forbidden: "このアカウントではログインできません。",
  failed: "ログインに失敗しました。しばらくしてからお試しください。",
  linked_account: "このアカウントは別のログイン方法で登録されています。登録した方法でログインしてください。",
  withdrawn: "退会済みのアカウントのため、ログインできません。",
};

export function LoginErrorMessage({ code }: LoginErrorMessageProps) {
  if (!code) return null;
  return (
    <Para tone="destructive" size="sm" align="center" className="my-0" role="alert">
      {LOGIN_ERROR_MESSAGES[code]}
    </Para>
  );
}
