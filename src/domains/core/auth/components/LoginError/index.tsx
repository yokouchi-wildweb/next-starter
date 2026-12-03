// src/domains/core/auth/components/LoginError/index.tsx
// /login に戻った外部ログインの失敗(?login_error=<code>、auth の提供元の流れ completeConnection が付ける)の知らせの部品。
// 中身はサーバーの記録だけにあり、画面はコードごとの決まった文言を出す。コードが無ければ何も描かない

import { Para } from "@/components/TextBlocks/Para";
import type { LoginErrorCode } from "@/domains/core/auth/services/server/connections/flow/errors";

export type LoginErrorMessageProps = {
  /** loader が検めた login_error の値(知らない値は loader が落とす) */
  code?: LoginErrorCode | null;
};

/** コードごとの文言 */
const LOGIN_ERROR_MESSAGES: Record<LoginErrorCode, string> = {
  invalid_state: "ログインの手続きの有効期限が切れたか、正しくありません。もう一度お試しください。",
  provider_error: "ログイン先のサービスで問題が起きました。しばらくしてからお試しください。",
  rejected: "ログイン先のサービスで確認できませんでした。もう一度お試しください。",
  forbidden: "このアカウントではログインできません。",
  failed: "ログインに失敗しました。しばらくしてからお試しください。",
  linked_account: "このアカウントは別のログイン方法で登録されています。登録した方法でログインしてください。",
  withdrawn: "退会済みのアカウントのため、ログインできません。",
  no_login_grant: "このアカウントはログインの方法に設定されていません。別の方法でログインしてから、設定でログインの方法として追加してください。",
  email_required: "ログイン先のサービスからメールアドレスを受け取れませんでした。メールアドレスの提供を許可するか、別の方法で登録してください。",
  already_registered: "このメールアドレスは登録済みです。登録した方法でログインすると、さきほどの外部のアカウントをつなげます。",
};

export function LoginErrorMessage({ code }: LoginErrorMessageProps) {
  if (!code) return null;
  return (
    <Para tone="destructive" size="sm" align="center" className="my-0" role="alert">
      {LOGIN_ERROR_MESSAGES[code]}
    </Para>
  );
}
