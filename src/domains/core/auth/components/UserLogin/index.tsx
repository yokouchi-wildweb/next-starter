// src/domains/auth/components/UserLogin/index.tsx

// ログイン画面のセクションコンテナ。外部ログインの失敗の知らせ(LoginErrorMessage)・メールのフォーム(UserLoginEmailForm)・
// 外部のログインの手段(LoginEntries。入口は loader が listLoginEntries で作って渡す)を並べる。
// 並べ方を変える fork は自分の Screen(_components/)で UserLoginEmailForm と自分の手段を並べる

"use client";

import { Link } from "@/components/Navigation/Link";

import { Button } from "@/components/Button/Button";
import { Block } from "@/components/Layout/Block";
import { Section } from "@/components/Layout/Section";
import { Stack } from "@/components/Layout/Stack";
import { Span } from "@/components/TextBlocks/Span";

import { LoginEntries } from "@/domains/core/auth/components/LoginEntries";
import { LoginErrorMessage } from "@/domains/core/auth/components/LoginError";
import type { LoginEntry } from "@/domains/core/auth/services/server/loginEntries";
import type { LoginMethodErrorCode } from "@/domains/core/auth/services/server/loginMethods/completeLoginMethod";

import { UserLoginEmailForm } from "./UserLoginEmailForm";

export { UserLoginEmailForm, type UserLoginEmailFormProps } from "./UserLoginEmailForm";

export type UserLoginProps = {
  redirectTo?: string;
  /** 外部のログインの入口(loader が listLoginEntries で作る。無ければ []) */
  loginEntries: readonly LoginEntry[];
  /** 外部ログインの失敗で戻った時のコード(loader が ?login_error= を検めて渡す) */
  loginError?: LoginMethodErrorCode | null;
};

const DEFAULT_REDIRECT_PATH = "/";

export function UserLogin({ redirectTo = DEFAULT_REDIRECT_PATH, loginEntries, loginError }: UserLoginProps) {
  return (
    <Section id="user-login" className="w-full">
      <Stack gap="xl">

        <LoginErrorMessage code={loginError} />
        <UserLoginEmailForm redirectTo={redirectTo} />
        <LoginEntries entries={loginEntries} redirectTo={redirectTo} />
        <Block className="mt-8">
          <Button variant="outline" asChild className="w-full border-primary text-primary hover:bg-primary hover:text-primary-foreground">
            <Link href="/signup">
              新規での会員登録はこちら <Span size="xs" weight="inherit" className="ml-1">▶</Span>
            </Link>
          </Button>
        </Block>
      </Stack>
    </Section>
  );
}
