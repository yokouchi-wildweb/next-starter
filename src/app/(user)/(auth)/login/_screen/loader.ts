// src/app/(user)/(auth)/login/_screen/loader.ts
// /login の loader。上流所有。下流は編集せず、既定 Screen も差し替え Screen もこれを呼ぶ。
// 規則と差し替え手順: src/lib/screens/README.md §4
//
// 仕様: 範囲 root(src/app/guard.ts)の createLoader(access public)。
// searchParams.returnTo を内部パスに限定して(open redirect 対策、外部 URL は "/" に倒す)ログイン後の遷移先にする。
// 利用可能な status(USER_AVAILABLE_STATUSES = active)でログイン済み(public の getUser() が非 null)ならその遷移先へ redirect する。
// active 以外(suspended / inactive / pending 等)のセッションは getUser() が null になり、ログイン済み扱いにせずフォームを見せる
// (別アカウントでログインし直せるようにする)。
// 外部のログインの入口を listLoginEntries(項目の読み手は @/wiring/authBackend)で作り、遷移先を載せて返す。
// searchParams.login_error(外部ログインの失敗の戻り)は決まったコード(LOGIN_ERROR_CODES)の時だけ返す(知らない値は落とす)。
// login_error = already_registered(外部ログインのメールが本登録済みの人の物、券の Cookie が置かれている)で門番の mypageConnections が開いていれば、
// ログインの後の遷移先(フォームと入口の両方)を CLAIM_PATH?next=<遷移先> にする: いつもの方法でログインした後に『つなぐ』を 1 回押す画面(D91 (c))。

import "server-only";

import { redirect } from "next/navigation";

import { listLoginEntries, type LoginEntry } from "@/domains/core/auth/services/server/loginEntries";
import { LOGIN_ERROR_CODES, type LoginErrorCode } from "@/domains/core/auth/services/server/connections/flow/errors";
import { gate } from "@/featureGate";
import { sanitizeRedirectPath } from "@/lib/url";
import { connectionProviderRegistry } from "@/wiring/authBackend";
import type { ScreenProps } from "@/lib/screens";
import { createLoader } from "@/app/guard";

/** returnTo 未指定・不正時のログイン後の遷移先 */
const DEFAULT_REDIRECT_PATH = "/";

/** ログインしてつなぐ画面(already_registered のログインの後) */
const CLAIM_PATH = "/mypage/connections/claim";

export type LoginScreenSearchParams = {
  /** ログイン後に戻る内部パス(未解釈) */
  returnTo?: string | string[];
  /** 外部ログインの失敗のコード(未解釈) */
  login_error?: string | string[];
};

export type LoginScreenData = {
  /** ログイン後の遷移先(内部パスに限定済み) */
  redirectTo: string;
  /** 外部のログインの入口(設定 loginEntries の順、出せない物は除いた) */
  loginEntries: LoginEntry[];
  /** 外部ログインの失敗のコード(決まったコードの時だけ) */
  loginError: LoginErrorCode | null;
};

const toLoginError = (value: string | undefined): LoginErrorCode | null =>
  (LOGIN_ERROR_CODES as readonly string[]).includes(value ?? "") ? (value as LoginErrorCode) : null;

export const loadLoginScreen = createLoader({
  access: "public",
  key: async (props: ScreenProps<Record<string, never>, LoginScreenSearchParams>): Promise<[string | undefined, string | undefined]> => {
    const { returnTo, login_error } = await props.searchParams;
    return [typeof returnTo === "string" ? returnTo : undefined, typeof login_error === "string" ? login_error : undefined];
  },
  load: async ({ getUser }, rawReturnTo, rawLoginError): Promise<LoginScreenData> => {
    const user = await getUser();
    const redirectTo = sanitizeRedirectPath(rawReturnTo, DEFAULT_REDIRECT_PATH);
    if (user) {
      redirect(redirectTo);
    }
    const loginError = toLoginError(rawLoginError);
    const afterLogin =
      loginError === "already_registered" && gate.enabled("mypageConnections")
        ? `${CLAIM_PATH}?${new URLSearchParams({ next: redirectTo }).toString()}`
        : redirectTo;
    return {
      redirectTo: afterLogin,
      loginEntries: listLoginEntries(connectionProviderRegistry, { redirectTo: afterLogin }),
      loginError,
    };
  },
});
